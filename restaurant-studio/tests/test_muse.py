"""Tests for the tools Muse uses (muse.py, POST /mcp), in both versions of the connection standard (MCP).

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

A real server is started on this computer only (localhost, a free port). No database is used, and drawing is faked.
"""
import base64
import http.client
import json
import os
import socketserver
import sys
import tempfile
import threading
import unittest
import uuid
from datetime import timedelta
from unittest import mock

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-muse-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import designs     # noqa: E402
import muse        # noqa: E402
import oauth       # noqa: E402
import server      # noqa: E402
import storage     # noqa: E402

NEW = "2026-07-28"
META = {"io.modelcontextprotocol/protocolVersion": NEW, "io.modelcontextprotocol/clientCapabilities": {}}
MENU = {"restaurant_name": "Raju's Hotel", "design": "noir_gold", "sections": [
    {"name": "Drinks", "dishes": [{"name": "Tea", "price": "₹15", "diet": "veg"}, {"name": "Coffee", "price": 20, "diet": "veg"}]},
    {"name": "Meals", "dishes": [{"name": "Beef Curry", "price": "180/-", "diet": "non_veg"}]}]}


class MuseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        server.load_state()
        cls.httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), server.RestaurantStudioHandler)
        cls.port = cls.httpd.server_address[1]
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def setUp(self):
        server._HITS.clear()
        self.base = f"http://127.0.0.1:{self.port}"
        self.drawn = []

        def draw(kind, data, fmt, size=None):
            self.drawn.append((kind, data, fmt))
            return b"picture-" + fmt.encode()
        for p in (mock.patch.dict(os.environ, {"MUSE_CLIENT_ID": "muse", "MUSE_CLIENT_SECRET": "s" * 24, "PUBLIC_URL": self.base,
                                               "MUSE_REDIRECT_URIS": "https://muse.example/callback"}),
                  mock.patch.object(designs, "draw", draw)):
            p.start()
            self.addCleanup(p.stop)
        self.owner, self.token = self.connect()

    # ---- helpers ----
    def connect(self, scope="designs.read designs.write", seconds=3600):
        owner, error, _ = server.email_login(uuid.uuid4().hex + "@example.com", "long-enough-1", True)
        self.assertFalse(error)
        token, grant = uuid.uuid4().hex, uuid.uuid4().hex
        server.STORE.create_grant({"id": grant, "owner_id": owner["id"], "client_id": "muse", "name": "Muse", "scope": scope, "created_at": storage.now_iso()})
        server.STORE.save_token(oauth._hash(token), {"kind": "access", "owner_id": owner["id"], "grant_id": grant, "client_id": "muse", "scope": scope},
                                storage.utc_now() + timedelta(seconds=seconds))
        return owner, token

    def send(self, body, token=None, method="POST", **headers):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
             "Authorization": "Bearer " + (self.token if token is None else token)}
        h.update({k.replace("_", "-"): v for k, v in headers.items()})
        conn.request(method, "/mcp", body if isinstance(body, (bytes, type(None))) else json.dumps(body), {k: v for k, v in h.items() if v})
        r = conn.getresponse()
        raw = r.read()
        conn.close()
        r.js = json.loads(raw) if raw else None
        return r

    def old(self, method, params=None, token=None, **headers):
        return self.send({"jsonrpc": "2.0", "id": 1, "method": method, **({"params": params} if params is not None else {})}, token, **headers)

    def new(self, method, params=None, meta=META, token=None, **headers):
        params = {**(params or {}), **({"_meta": meta} if meta is not None else {})}
        h = {"MCP_Protocol_Version": NEW, "Mcp_Method": method, **({"Mcp_Name": params["name"]} if "name" in params else {}), **headers}
        return self.send({"jsonrpc": "2.0", "id": "a", "method": method, "params": params}, token, **h)

    def tool(self, name, token=None, **args):
        r = self.new("tools/call", {"name": name, "arguments": args}, token=token)
        self.assertEqual(r.status, 200, r.js)
        self.assertNotIn("error", r.js)
        return r.js["result"]

    def good(self, name, **args):
        res = self.tool(name, **args)
        self.assertFalse(res["isError"], res["content"])
        return res["structuredContent"]

    def bad(self, name, *words, **args):
        res = self.tool(name, **args)
        self.assertTrue(res["isError"], res)
        for w in words:
            self.assertIn(w.lower(), res["content"][0]["text"].lower())
        return res["content"][0]["text"]

    def logo(self, **args):
        return self.good("create_logo_options", restaurant_name="Raju's Hotel", **args)["design_id"]

    def saved(self, design_id):
        return server.STORE.get_design(design_id, self.owner["id"])["data"]

    # ---- the door ----
    def test_no_valid_login_gets_401_with_directions(self):
        _, expired = self.connect(seconds=-5)
        for token in ("", "wrong", expired):
            r = self.new("tools/list", token=token, **({"Authorization": None} if not token else {}))
            self.assertEqual(r.status, 401)
            www = r.getheader("WWW-Authenticate")
            self.assertTrue(www.startswith("Bearer "))
            self.assertIn(f'resource_metadata="{self.base}/.well-known/oauth-protected-resource', www)
            self.assertIn('scope="designs.read designs.write"', www)
        for grant in server.STORE.list_grants(self.owner["id"]):
            server.STORE.delete_grant(grant["id"], self.owner["id"])
        self.assertEqual(self.new("tools/list").status, 401)

    def test_view_only_can_look_but_not_change(self):
        _, token = self.connect("designs.read")
        self.assertFalse(self.tool("list_my_designs", token=token)["isError"])
        for name in muse.TOOLS:
            if name != "list_my_designs":
                r = self.new("tools/call", {"name": name, "arguments": {}}, token=token)
                self.assertEqual(r.status, 403, name)
                self.assertIn('error="insufficient_scope"', r.getheader("WWW-Authenticate"))
                self.assertIn("designs.write", r.getheader("WWW-Authenticate"))

    def test_other_methods_and_other_websites_are_refused(self):
        for method in ("GET", "DELETE"):
            r = self.send(None, method=method)
            self.assertEqual((r.status, r.getheader("Allow")), (405, "POST"))
        self.assertEqual(self.new("tools/list", Origin="https://evil.example").status, 403)
        self.assertEqual(self.new("tools/list", Origin="null").status, 403)
        self.assertEqual(self.new("tools/list", Origin="https://muse.example").status, 200)

    def test_off_until_muse_is_set_up(self):
        with mock.patch.dict(os.environ, {"MUSE_CLIENT_ID": ""}):
            self.assertEqual(self.new("tools/list").status, 404)

    def test_limit_is_per_owner_not_per_address(self):
        with mock.patch.dict(server.RATE_LIMITS, {"mcp": (3, 60)}):
            self.assertEqual([self.new("tools/list").status for _ in range(4)], [200, 200, 200, 429])
            _, other = self.connect()
            self.assertEqual(self.new("tools/list", token=other).status, 200)

    # ---- old way ----
    def test_old_way(self):
        for asked, answer in (("2025-06-18", "2025-06-18"), ("2025-11-25", "2025-11-25"), ("1999-01-01", "2025-11-25")):
            res = self.old("initialize", {"protocolVersion": asked, "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}).js["result"]
            self.assertEqual(res["protocolVersion"], answer)
            self.assertIn("tools", res["capabilities"])
            self.assertIn("name", res["serverInfo"])
        r = self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self.assertEqual((r.status, r.js), (202, None))
        self.assertEqual(self.old("ping").js, {"jsonrpc": "2.0", "id": 1, "result": {}})
        self.assertEqual(len(self.old("tools/list", MCP_Protocol_Version="2025-11-25").js["result"]["tools"]), 8)
        res = self.old("tools/call", {"name": "list_my_designs", "arguments": {}}, MCP_Protocol_Version="2025-06-18").js["result"]
        self.assertEqual(res["structuredContent"]["designs"], [])
        self.assertEqual(self.old("nope").js["error"]["code"], -32601)

    # ---- new way ----
    def test_new_way_discover_and_list(self):
        res = self.new("server/discover").js["result"]
        self.assertEqual((res["resultType"], res["supportedVersions"]), ("complete", [NEW]))
        self.assertIn("tools", res["capabilities"])
        res = self.new("tools/list").js["result"]
        self.assertEqual([t["name"] for t in res["tools"]], list(muse.TOOLS))
        self.assertIn("ttlMs", res)
        self.assertIn(res["cacheScope"], ("public", "private"))
        by = {t["name"]: t for t in res["tools"]}
        self.assertEqual([n for n, t in by.items() if t["annotations"]["readOnlyHint"]], ["list_my_designs"])
        self.assertEqual([n for n, t in by.items() if t["annotations"]["destructiveHint"]], ["update_logo", "update_menu_card", "put_menu_online", "delete_design"])
        self.assertEqual([n for n, t in by.items() if t["annotations"]["openWorldHint"]], ["put_menu_online"])

    def test_new_way_checks_every_request(self):
        def refused(r, status, code):
            self.assertEqual((r.status, r.js["error"]["code"]), (status, code))
        refused(self.new("tools/list", MCP_Protocol_Version=None), 400, -32020)
        refused(self.new("tools/list", MCP_Protocol_Version="2025-11-25"), 400, -32020)
        refused(self.new("tools/list", Mcp_Method=None), 400, -32020)
        refused(self.new("tools/list", Mcp_Method="tools/call"), 400, -32020)
        refused(self.new("tools/call", {"name": "list_my_designs"}, Mcp_Name="delete_design"), 400, -32020)
        refused(self.new("tools/list", meta=None), 400, -32602)
        refused(self.new("tools/list", meta={"io.modelcontextprotocol/protocolVersion": NEW}), 400, -32602)
        refused(self.new("nope"), 404, -32601)
        refused(self.new("ping"), 404, -32601)
        r = self.new("tools/list", meta={**META, "io.modelcontextprotocol/protocolVersion": "2030-01-01"}, MCP_Protocol_Version="2030-01-01")
        refused(r, 400, -32022)
        self.assertEqual((r.js["error"]["data"]["requested"], r.js["error"]["data"]["supported"][0]), ("2030-01-01", NEW))
        name = "=?base64?" + base64.b64encode(b"list_my_designs").decode() + "?="
        self.assertEqual(self.new("tools/call", {"name": "list_my_designs"}, Mcp_Name=name).status, 200)

    def test_broken_messages(self):
        for body in (b"{", b"[]", b'"x"', b'{"id":1,"method":"ping"}', b'{"jsonrpc":"2.0","id":null,"method":"ping"}',
                     b'{"jsonrpc":"2.0","id":1,"method":5}', b'{"jsonrpc":"2.0","id":1,"method":"ping","params":[]}', b"\xff\xfe"):
            r = self.send(body)
            self.assertEqual(r.status, 400, body)
            self.assertIn(r.js["error"]["code"], (-32700, -32600), body)
        self.assertEqual(self.send(b"x" * (server.MCP_BODY + 1)).status, 413)
        for params in ({"name": "nope"}, {}, {"name": ["x"]}, {"name": "list_my_designs", "arguments": []}):
            self.assertEqual(self.old("tools/call", params).js["error"]["code"], -32602)

    # ---- logos ----
    def test_logo_journey(self):
        res = self.tool("create_logo_options", restaurant_name="Raju's Hotel", main_colour="#16A34A", symbol="leaf")
        self.assertEqual([c["type"] for c in res["content"]], ["text", "image"])
        self.assertEqual(base64.b64decode(res["content"][1]["data"]), b"picture-png")
        self.assertEqual(json.loads(res["content"][0]["text"].split("\n", 1)[1]), res["structuredContent"])
        i = res["structuredContent"]["design_id"]
        self.assertEqual(self.drawn[-1][0], "logosheet")
        self.assertEqual(len(self.saved(i)["options"]), 4)
        second = self.saved(i)["options"][1]

        self.bad("get_design_file", "choose", design_id=i)               # nothing chosen yet: no free one used
        self.good("update_logo", design_id=i, main_colour="#dc2626")     # still 4 choices, now red
        self.assertEqual(self.drawn[-1][0], "logosheet")
        self.good("update_logo", design_id=i, choice=2)
        self.assertEqual((self.drawn[-1][0], self.saved(i)["logo"]), ("logo", second))
        self.assertEqual(self.saved(i)["brand"]["primaryColor"], "#dc2626")
        self.good("update_logo", design_id=i, style="mascot", tagline="Good food", year=1998)
        self.assertEqual(self.saved(i)["brand"]["estYear"], "EST. 1998")
        self.good("update_logo", design_id=i, tagline="", year=0)
        self.assertEqual((self.saved(i)["brand"]["tagline"], self.saved(i)["brand"]["estYear"]), ("", ""))

        before = self.saved(i)["options"]
        self.good("update_logo", design_id=i, more_choices=True)
        self.assertEqual(self.drawn[-1][0], "logosheet")
        self.assertNotEqual(self.saved(i)["options"], before)

    def test_every_page_of_choices_is_new(self):
        i, seen = self.logo(), []
        for _ in range(8):
            seen += [(o["style"], o["variant"]) for o in self.saved(i)["options"]]
            self.good("update_logo", design_id=i, more_choices=True)
        self.assertEqual(len(set(seen)), 32)

    def test_nothing_is_invented(self):
        res = self.good("create_logo_options", restaurant_name="Raju's Hotel")
        brand = self.saved(res["design_id"])["brand"]
        self.assertEqual((brand["tagline"], brand["estYear"], brand["plain"]), ("", "", True))
        menu = self.saved(self.good("create_menu_card", **MENU)["design_id"])["menu"]
        self.assertEqual(menu["shop"], {"address": "", "phone": "", "hours": ""})
        self.assertFalse(menu["showLogo"])                                # no logo was chosen, so none is made up

    def test_colours_that_cant_be_seen_or_read_are_refused(self):
        self.bad("create_logo_options", "colour", restaurant_name="X", main_colour="red")
        self.bad("create_logo_options", "colour", restaurant_name="X", main_colour='#fff"/><script>')
        self.bad("create_logo_options", "hard to see", restaurant_name="X", main_colour="#dc2626", background_colour="#d92525")
        i = self.logo()
        self.good("update_logo", design_id=i, background_colour="#111827")          # the text turns light by itself
        self.assertEqual(self.saved(i)["brand"]["accentColor"], "#ffffff")
        self.good("update_logo", design_id=i, background_colour="#ffffff")
        self.assertEqual(self.saved(i)["brand"]["accentColor"], "#1c1917")

    def test_wrong_input_is_explained(self):
        self.bad("create_logo_options", "restaurant_name")
        self.bad("create_logo_options", "restaurant_name", restaurant_name="   ")
        self.bad("create_logo_options", "symbol", "leaf", restaurant_name="X", symbol="elephant")
        self.bad("create_logo_options", "slogan", restaurant_name="X", slogan="?")
        self.bad("create_logo_options", "80", restaurant_name="X" * 81)
        self.bad("create_logo_options", "year", restaurant_name="X", year=3000)
        self.bad("create_logo_options", "year", restaurant_name="X", year=True)
        i = self.logo()
        self.bad("update_logo", "choice", design_id=i, choice=5)
        self.bad("update_logo", "what to change", design_id=i)
        self.bad("update_logo", "one of", design_id=i, choice=1, more_choices=True)
        self.bad("update_menu_card", "logo", design_id=i, tagline="x")

    # ---- menu cards ----
    def test_menu_journey(self):
        i = self.good("create_menu_card", **MENU, phone="98470 12345")["design_id"]
        menu = self.saved(i)["menu"]
        self.assertEqual([d["price"] for c in menu["categories"] for d in c["items"]], ["15", "20", "180"])
        self.assertEqual((self.drawn[-1][0], self.drawn[-1][1]["preview"], menu["template"]), ("menucard", True, "luxe"))
        self.assertTrue(menu["vegBadges"])

        self.good("update_menu_card", design_id=i, design="chalkboard", change_dishes=[{"name": "tea", "price": "18", "new_name": "Masala Tea"}],
                  remove_dishes=[{"name": "Beef Curry"}], add_dishes=[{"section": "drinks", "name": "Lime Juice", "price": "30", "diet": "veg"},
                                                                     {"section": "Snacks", "name": "Vada", "price": "12", "diet": "veg"}])
        menu = self.saved(i)["menu"]
        self.assertEqual([(c["name"], [(d["name"], d["price"]) for d in c["items"]]) for c in menu["categories"]],
                         [("Drinks", [("Masala Tea", "18"), ("Coffee", "20"), ("Lime Juice", "30")]), ("Snacks", [("Vada", "12")])])
        self.assertEqual((menu["template"], menu["shop"]["phone"]), ("chalkboard", "98470 12345"))

    def test_menu_uses_the_chosen_logo(self):
        logo = self.logo(main_colour="#dc2626")
        rest = {k: v for k, v in MENU.items() if k != "restaurant_name"}
        self.bad("create_menu_card", "choose", logo_design_id=logo, **rest)
        self.good("update_logo", design_id=logo, choice=1)
        data = self.saved(self.good("create_menu_card", logo_design_id=logo, **rest)["design_id"])
        self.assertEqual((data["brand"]["name"], data["brand"]["primaryColor"], data["menu"]["showLogo"]), ("Raju's Hotel", "#dc2626", True))
        self.bad("create_menu_card", "restaurant_name", **rest)

    def test_untagged_dishes_get_no_veg_mark(self):
        menu = json.loads(json.dumps(MENU))
        del menu["sections"][1]["dishes"][0]["diet"]
        res = self.tool("create_menu_card", **menu)
        self.assertFalse(self.saved(res["structuredContent"]["design_id"])["menu"]["vegBadges"])
        self.assertIn("Beef Curry", res["content"][0]["text"].split("\n")[0])

    def test_missing_prices_are_pointed_out_and_odd_ones_refused(self):
        res = self.tool("create_menu_card", restaurant_name="X", sections=[{"name": "A", "dishes": [{"name": "Fish Fry"}]}])
        self.assertIn("price", res["content"][0]["text"].split("\n")[0])
        for price, kept in (("Rs. 1,200", "1,200"), ("80/150", "80/150"), ("12.50", "12.50"), ("0", None), ("ask", None), ("$5", None), ("-5", None)):
            args = {"restaurant_name": "X", "sections": [{"name": "A", "dishes": [{"name": "Fish Fry", "price": price}]}]}
            if kept is None:
                self.bad("create_menu_card", "price", "Fish Fry", **args)
            else:
                self.assertEqual(self.saved(self.good("create_menu_card", **args)["design_id"])["menu"]["categories"][0]["items"][0]["price"], kept)

    def test_menu_mistakes_change_nothing(self):
        i = self.good("create_menu_card", **MENU)["design_id"]
        before = self.saved(i)
        self.bad("update_menu_card", "Beef Curry", design_id=i, tagline="new", change_dishes=[{"name": "Beef Cury", "price": "1"}])
        self.bad("update_menu_card", "at least one dish", design_id=i, remove_dishes=[{"name": n} for n in ("Tea", "Coffee", "Beef Curry")])
        self.bad("update_menu_card", "already", design_id=i, add_dishes=[{"section": "Drinks", "name": "TEA", "price": "1"}])
        self.bad("update_menu_card", "what to change", design_id=i, change_dishes=[{"name": "Tea"}])
        self.assertEqual(self.saved(i), before)
        self.good("update_menu_card", design_id=i, add_dishes=[{"section": "Meals", "name": "Tea", "price": "10", "diet": "veg"}])
        self.bad("update_menu_card", "section", design_id=i, change_dishes=[{"name": "Tea", "price": "1"}])
        self.good("update_menu_card", design_id=i, change_dishes=[{"name": "Tea", "section": "Meals", "price": "11"}])
        twice = {"restaurant_name": "X", "sections": [{"name": "A", "dishes": [{"name": "Tea"}, {"name": "tea "}]}]}
        self.bad("create_menu_card", "twice", **twice)
        self.bad("create_menu_card", "200", restaurant_name="X", sections=[{"name": str(s), "dishes": [{"name": str(n)} for n in range(101)]} for s in range(2)])

    # ---- files, the free limit, list and delete ----
    def test_file_and_free_limit(self):
        ids = []
        for n in range(4):
            ids.append(self.logo())
            self.good("update_logo", design_id=ids[-1], choice=1)
        self.assertEqual(server.owner_usage(server.STORE.get_owner(self.owner["id"]))["logo"], [])       # looking is free
        for n in range(3):
            res = self.good("get_design_file", design_id=ids[n], format="pdf")
            self.assertEqual(res["free_downloads_left"], 2 - n)
        self.assertTrue(res["url"].startswith(self.base + "/design-file/") and res["url"].endswith(".pdf"))
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("GET", res["url"][len(self.base):])
        self.assertEqual(conn.getresponse().read(), b"picture-pdf")
        conn.close()
        drawn = len(self.drawn)
        text = self.bad("get_design_file", "free plan", design_id=ids[3])
        self.assertNotIn("premium", text.lower())                         # nothing is sold inside Muse
        self.assertEqual(len(self.drawn), drawn)
        self.assertEqual(self.good("get_design_file", design_id=ids[0])["free_downloads_left"], 0)       # the same design again is free

    def test_a_failed_drawing_costs_and_saves_nothing(self):
        i = self.logo()
        self.good("update_logo", design_id=i, choice=1)
        before, count = self.saved(i), len(server.STORE.list_designs(self.owner["id"]))
        with mock.patch.object(designs, "draw", side_effect=designs.DrawingDown("Drawing isn't working right now.")):
            self.bad("get_design_file", "right now", design_id=i)
            self.bad("update_logo", "right now", design_id=i, main_colour="#16a34a")
            self.bad("create_menu_card", "right now", **MENU)
            self.assertFalse(self.tool("list_my_designs", design_id=i)["isError"])        # the details still work
        self.assertEqual((self.saved(i), len(server.STORE.list_designs(self.owner["id"]))), (before, count))
        self.assertEqual(server.owner_usage(server.STORE.get_owner(self.owner["id"]))["logo"], [])

    def test_bugs_stay_in_our_log(self):
        with mock.patch.object(designs, "draw", side_effect=RuntimeError("secret detail")), mock.patch("sys.stderr"):
            text = self.bad("create_menu_card", "went wrong", **MENU)
        self.assertNotIn("secret detail", text)

    def test_list_show_and_delete(self):
        i = self.good("create_menu_card", **MENU)["design_id"]
        self.assertEqual([(d["design_id"], d["type"], d["name"]) for d in self.good("list_my_designs")["designs"]], [(i, "menu_card", "Raju's Hotel")])
        res = self.tool("list_my_designs", design_id=i)
        self.assertEqual(res["content"][1]["type"], "image")
        self.assertEqual(res["structuredContent"]["sections"][1]["dishes"], [{"name": "Beef Curry", "price": "180", "diet": "non_veg"}])
        url = self.good("get_design_file", design_id=i)["url"]
        self.good("delete_design", design_id=i)
        self.assertIsNone(designs.open_file(url.rsplit("/", 1)[1]))
        self.bad("delete_design", "can't find", design_id=i)

    def test_another_owners_design_looks_like_it_doesnt_exist(self):
        i = self.logo()
        _, other = self.connect()
        for name, more in (("update_logo", {"choice": 1}), ("get_design_file", {}), ("list_my_designs", {}), ("delete_design", {}),
                           ("update_menu_card", {"tagline": "x"}), ("put_menu_online", {}), ("create_menu_card", {"sections": MENU["sections"], "logo_design_id": i})):
            args = {**({} if name == "create_menu_card" else {"design_id": i}), **more}
            res = self.tool(name, token=other, **args)
            self.assertTrue(res["isError"], name)
            self.assertIn("can't find", res["content"][0]["text"])
        self.assertTrue(self.saved(i))

    # ---- the online menu ----
    def card(self, dishes=None, **args):
        if dishes:
            args["sections"] = [{"name": "All", "dishes": [{"name": f"Dish {n}", "price": 10} for n in range(dishes)]}]
        return self.good("create_menu_card", **{**MENU, "restaurant_name": "Cafe " + uuid.uuid4().hex[:12], **args})["design_id"]

    def live(self):
        return server.online_menus(self.owner)

    def web(self, method, path, body=None, cookie=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request(method, path, body and json.dumps(body), {"Content-Type": "application/json", **({"Cookie": cookie} if cookie else {})})
        r = conn.getresponse()
        raw = r.read()
        conn.close()
        return r, json.loads(raw)

    def web_edit(self, slug):
        """Edit menu on the website: loads the live menu and publishes it again."""
        r, _ = self.web("POST", "/api/auth/login", {"email": self.owner["email"], "password": "long-enough-1"})
        data = self.web("GET", "/api/published-menu?slug=" + slug)[1]["data"]
        self.assertNotIn("design_id", data)
        r, js = self.web("POST", "/api/publish-menu", {**data, "slug": slug, "design_id": "fake"}, r.getheader("Set-Cookie").split(";")[0])
        self.assertEqual((r.status, js["slug"]), (200, slug))

    def test_online_menu_journey(self):
        i = self.good("create_menu_card", **{**MENU, "restaurant_name": "Journey Hotel"}, address="Beach Road")["design_id"]
        self.assertNotIn("online_url", self.good("list_my_designs")["designs"][0])
        self.assertEqual(self.live(), {})                                    # making a card puts nothing online
        out = self.good("put_menu_online", design_id=i)
        self.assertEqual(out["url"], self.base + "/journey-hotel")
        self.assertEqual(self.good("list_my_designs")["designs"][0]["online_url"], out["url"])
        data = self.web("GET", "/api/published-menu?slug=journey-hotel")[1]["data"]
        menu = data["menu"]
        self.assertEqual((data["brand"]["name"], menu["ordering"], menu["showVegBadges"], menu["shop"]["address"]), ("Journey Hotel", False, True, "Beach Road"))
        self.assertEqual(menu["headerSubtext"], "")                          # not the website's sample slogan
        self.assertEqual([(d["name"], d["price"], d["dietary"]) for s in menu["categories"] for d in s["items"]],
                         [("Tea", "15", ["Veg"]), ("Coffee", "20", ["Veg"]), ("Beef Curry", "180", ["Non-Veg"])])

        server.PUBLISHED_BY_SLUG["journey-hotel"]["menu"]["categories"][0]["items"][1]["available"] = False      # coffee is sold out today
        res = self.tool("update_menu_card", design_id=i, change_dishes=[{"name": "Tea", "price": "18"}])
        self.assertIn("put_menu_online", res["content"][0]["text"])
        price = lambda: self.live()["journey-hotel"]["menu"]["categories"][0]["items"][0]["price"]
        self.assertEqual(price(), "15")                                      # not until the owner asks
        self.assertEqual(self.good("put_menu_online", design_id=i, link="another-link")["url"], out["url"])      # the link never moves
        self.assertEqual((price(), list(self.live())), ("18", ["journey-hotel"]))
        self.assertIs(self.live()["journey-hotel"]["menu"]["categories"][0]["items"][1]["available"], False)

        res = self.tool("delete_design", design_id=i)
        self.assertIn(out["url"], res["content"][0]["text"])
        self.assertEqual(list(self.live()), ["journey-hotel"])

    def test_never_a_second_online_menu(self):
        first, second = self.card(), self.card()
        self.good("put_menu_online", design_id=first)
        before = json.dumps(self.live())
        self.bad("put_menu_online", "already has", "website", design_id=second)
        server.STORE.set_owner_plan(self.owner["id"], "2999-01-01T00:00:00+00:00")                                # Premium too
        self.bad("put_menu_online", "already has", design_id=second)
        self.assertEqual(json.dumps(self.live()), before)

    def test_a_menu_edited_on_the_website_is_left_alone(self):
        i = self.card()
        self.good("put_menu_online", design_id=i)
        slug = next(iter(self.live()))
        self.web_edit(slug)
        before = json.dumps(self.live())
        self.bad("put_menu_online", "already has", "website", design_id=i)
        self.assertEqual(json.dumps(self.live()), before)
        self.assertNotIn("online_url", self.good("list_my_designs")["designs"][0])

    def test_two_requests_at_once_make_one_menu(self):
        cards = [self.card() for _ in range(6)]
        threads = [threading.Thread(target=self.tool, args=("put_menu_online",), kwargs={"design_id": i}) for i in cards]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len(self.live()), 1)

    def test_online_dish_limit(self):
        many = self.card(21)
        said = self.bad("put_menu_online", "20 dishes", "21", design_id=many)
        self.assertNotIn("premium", said.lower())                            # no selling
        self.assertEqual(self.live(), {})
        server.STORE.set_owner_plan(self.owner["id"], "2999-01-01T00:00:00+00:00")
        self.good("put_menu_online", design_id=many)
        self.owner, self.token = self.connect()
        self.good("put_menu_online", design_id=self.card(20))

    def test_online_link(self):
        link = "taken-" + uuid.uuid4().hex[:8]
        self.assertTrue(self.good("put_menu_online", design_id=self.card(), link=link.upper())["url"].endswith("/" + link))
        self.owner, self.token = self.connect()
        i = self.card(restaurant_name="രാജു ഹോട്ടൽ")
        self.bad("put_menu_online", "english letters", design_id=i)
        self.bad("put_menu_online", "english letters", design_id=i, link="രാജു")
        self.bad("put_menu_online", link + "-2", design_id=i, link=link)
        self.assertEqual(self.live(), {})
        self.assertTrue(self.good("put_menu_online", design_id=i, link=link + "-2")["url"].endswith(link + "-2"))
        self.bad("put_menu_online", "logo, not a menu card", design_id=self.logo())


if __name__ == "__main__":
    unittest.main()
