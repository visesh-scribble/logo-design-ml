"""Tests for "Connect D Menu" (oauth.py): login + consent page, tokens, disconnect and account deletion.

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

A real server is started on this computer only (localhost, a free port). No database is used.
"""
import base64
import hashlib
import http.client
import json
import os
import re
import socketserver
import sys
import tempfile
import threading
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest import mock
from urllib.parse import parse_qs, urlencode, urlsplit

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-oauth-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import oauth       # noqa: E402
import server      # noqa: E402

BACK = "https://muse.example/callback"
SECRET = "client-secret-1234567890"
VERIFIER = "v" * 50
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
PASSWORD = "long-enough-1"


class OAuthTests(unittest.TestCase):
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
        server.auth._FAILS.clear()
        self.base = f"http://127.0.0.1:{self.port}"
        env = {"MUSE_CLIENT_ID": "muse", "MUSE_CLIENT_SECRET": SECRET, "MUSE_REDIRECT_URIS": BACK, "PUBLIC_URL": self.base}
        p = mock.patch.dict(os.environ, env)
        p.start()
        self.addCleanup(p.stop)
        self.email = uuid.uuid4().hex + "@example.com"

    # ---- helpers ----
    def call(self, method, path, form=None, cookie="", js=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        h = {"Cookie": cookie, **(headers or {})}
        body = None
        if form is not None:
            body, h["Content-Type"] = urlencode(form), "application/x-www-form-urlencoded"
        elif js is not None:
            body, h["Content-Type"] = json.dumps(js), "application/json"
        conn.request(method, path, body, h)
        r = conn.getresponse()
        r.text = r.read().decode("utf-8")
        conn.close()
        return r

    def params(self, **change):
        p = {"client_id": "muse", "redirect_uri": BACK, "response_type": "code", "code_challenge": CHALLENGE,
             "code_challenge_method": "S256", "state": "xyz", "scope": "designs.read designs.write", **change}
        return {k: v for k, v in p.items() if v is not None}

    def login(self):
        r = self.call("POST", "/oauth/authorize", {**self.params(), "action": "signup", "email": self.email, "password": PASSWORD})
        self.assertEqual(r.status, 303, r.text)
        return r.getheader("Set-Cookie").split(";")[0]

    def decide(self, cookie, action="allow", access="full", **change):
        page = self.call("GET", "/oauth/authorize?" + urlencode(self.params(**change)), cookie=cookie)
        csrf = re.search(r'name="csrf" value="([^"]+)"', page.text).group(1)
        return self.call("POST", "/oauth/authorize", {**self.params(**change), "action": action, "access": access, "csrf": csrf}, cookie)

    def code(self, cookie, **kw):
        r = self.decide(cookie, **kw)
        self.assertEqual(r.status, 303, r.text)
        return parse_qs(urlsplit(r.getheader("Location")).query)["code"][0]

    def token(self, **form):
        r = self.call("POST", "/oauth/token", {"client_id": "muse", "client_secret": SECRET, **form})
        return r.status, json.loads(r.text)

    def exchange(self, code, **change):
        return self.token(**{"grant_type": "authorization_code", "code": code, "redirect_uri": BACK, "code_verifier": VERIFIER, **change})

    def connect(self):
        cookie = self.login()
        status, t = self.exchange(self.code(cookie))
        self.assertEqual(status, 200, t)
        return cookie, t

    def access(self, token, scope="designs.read"):
        return oauth.check_access(server.STORE, "Bearer " + token, scope)

    # ---- the normal way ----
    def test_log_in_allow_and_use(self):
        cookie, t = self.connect()
        self.assertEqual((t["token_type"], t["scope"]), ("Bearer", "designs.read designs.write"))
        self.assertEqual(self.access(t["access_token"], "designs.write")["owner"]["email"], self.email)
        raw = json.dumps([server.STORE.tokens, server.STORE.grants])
        self.assertNotIn(t["access_token"], raw)
        self.assertNotIn(t["refresh_token"], raw)

    def test_state_and_issuer_come_back(self):
        q = parse_qs(urlsplit(self.decide(self.login()).getheader("Location")).query)
        self.assertEqual((q["state"], q["iss"]), (["xyz"], [self.base]))

    def test_existing_owner_logs_in_and_wrong_password_is_refused(self):
        self.login()
        bad = self.call("POST", "/oauth/authorize", {**self.params(), "action": "login", "email": self.email, "password": "wrong-password"})
        self.assertIn("Wrong email or password", bad.text)
        self.assertIsNone(bad.getheader("Set-Cookie"))
        good = self.call("POST", "/oauth/authorize", {**self.params(), "action": "login", "email": self.email, "password": PASSWORD})
        self.assertEqual(good.status, 303)

    def test_cancel_gives_nothing(self):
        q = parse_qs(urlsplit(self.decide(self.login(), "cancel").getheader("Location")).query)
        self.assertEqual(q["error"], ["access_denied"])
        self.assertNotIn("code", q)

    def test_view_only(self):
        _, t = self.exchange(self.code(self.login(), access="read"))
        self.assertEqual(t["scope"], "designs.read")
        self.assertIsNotNone(self.access(t["access_token"]))
        with self.assertRaises(oauth.NotAllowed):
            self.access(t["access_token"], "designs.write")

    def test_asking_for_view_only_can_not_become_full(self):
        _, t = self.exchange(self.code(self.login(), scope="designs.read"))
        self.assertEqual(t["scope"], "designs.read")

    # ---- attacks and mistakes ----
    def test_unknown_app_or_return_address_never_redirects(self):
        for change in ({"client_id": "evil"}, {"redirect_uri": "https://evil.example/"}, {"redirect_uri": BACK + "/x"}, {"redirect_uri": None}):
            with self.subTest(change=change):
                r = self.call("GET", "/oauth/authorize?" + urlencode(self.params(**change)))
                self.assertEqual((r.status, r.getheader("Location")), (400, None))

    def test_a_field_given_twice_is_refused(self):
        r = self.call("GET", "/oauth/authorize?" + urlencode(self.params()) + "&redirect_uri=https%3A%2F%2Fevil.example")
        self.assertEqual((r.status, r.getheader("Location")), (400, None))

    def test_bad_requests_go_back_with_an_error(self):
        for change, want in (({"code_challenge": None}, "invalid_request"), ({"code_challenge_method": "plain"}, "invalid_request"),
                             ({"response_type": "token"}, "unsupported_response_type"), ({"scope": "everything"}, "invalid_scope"),
                             ({"resource": "https://other.example/mcp"}, "invalid_target")):
            with self.subTest(change=change):
                r = self.call("GET", "/oauth/authorize?" + urlencode(self.params(**change)))
                self.assertEqual(r.status, 303)
                self.assertEqual(parse_qs(urlsplit(r.getheader("Location")).query)["error"], [want])

    def test_another_website_can_not_press_allow(self):
        cookie = self.login()
        for csrf in ("", "nope"):
            r = self.call("POST", "/oauth/authorize", {**self.params(), "action": "allow", "access": "full", "csrf": csrf}, cookie)
            self.assertEqual((r.status, r.getheader("Location")), (400, None))
        r = self.call("POST", "/oauth/authorize", {**self.params(), "action": "login", "email": self.email, "password": PASSWORD},
                      headers={"Origin": "https://evil.example"})
        self.assertEqual(r.status, 400)

    def test_page_can_not_be_framed_and_shows_text_safely(self):
        r = self.call("GET", "/oauth/authorize?" + urlencode(self.params(state='"><script>alert(1)</script>')))
        self.assertIn("frame-ancestors 'none'", r.getheader("Content-Security-Policy"))
        self.assertEqual(r.headers.get_all("Cache-Control"), ["no-store"])
        self.assertNotIn("<script", r.text)

    def test_code_needs_the_secret_the_verifier_and_the_same_address(self):
        cookie = self.login()
        for change, want in (({"client_secret": "wrong"}, 401), ({"code_verifier": "w" * 50}, 400),
                             ({"redirect_uri": "https://evil.example/"}, 400), ({"code": "made-up"}, 400)):
            with self.subTest(change=change):
                status, t = self.exchange(self.code(cookie), **change) if "code" not in change else self.exchange("made-up")
                self.assertEqual(status, want)
                self.assertNotIn("access_token", t)

    def test_using_a_code_twice_cuts_the_connection(self):
        code = self.code(self.login())
        _, t = self.exchange(code)
        self.assertEqual(self.exchange(code)[0], 400)
        self.assertIsNone(self.access(t["access_token"]))

    def test_tokens_run_out(self):
        _, t = self.connect()
        later = datetime.now(timezone.utc) + timedelta(seconds=oauth.ACCESS_SECONDS + 5)
        with mock.patch.object(oauth.storage, "utc_now", return_value=later):
            self.assertIsNone(self.access(t["access_token"]))
            status, new = self.token(grant_type="refresh_token", refresh_token=t["refresh_token"])
            self.assertEqual(status, 200, new)
            self.assertIsNotNone(self.access(new["access_token"]))

    def test_refresh_token_is_not_an_access_token_and_the_other_way_round(self):
        _, t = self.connect()
        self.assertIsNone(self.access(t["refresh_token"]))
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=t["access_token"])[0], 400)

    def test_basic_login_for_the_app_works_too(self):
        code = self.code(self.login())
        basic = "Basic " + base64.b64encode(f"muse:{SECRET}".encode()).decode()
        r = self.call("POST", "/oauth/token", {"grant_type": "authorization_code", "code": code, "redirect_uri": BACK, "code_verifier": VERIFIER},
                      headers={"Authorization": basic})
        self.assertEqual(r.status, 200, r.text)

    def test_off_when_not_set_up(self):
        with mock.patch.dict(os.environ, {"MUSE_CLIENT_SECRET": ""}):
            for m, p in (("GET", "/oauth/authorize"), ("POST", "/oauth/token"), ("GET", "/.well-known/oauth-authorization-server")):
                self.assertEqual(self.call(m, p, {} if m == "POST" else None).status, 404)

    def test_addresses_are_published_for_muse(self):
        d = json.loads(self.call("GET", "/.well-known/oauth-authorization-server").text)
        self.assertEqual((d["issuer"], d["code_challenge_methods_supported"]), (self.base, ["S256"]))
        d = json.loads(self.call("GET", "/.well-known/oauth-protected-resource/mcp").text)
        self.assertEqual((d["resource"], d["authorization_servers"]), (self.base + "/mcp", [self.base]))

    # ---- leaving ----
    def test_owner_disconnects(self):
        cookie, t = self.connect()
        conns = json.loads(self.call("GET", "/api/connections", cookie=cookie).text)["connections"]
        self.assertEqual([c["name"] for c in conns], ["Muse"])
        self.email = uuid.uuid4().hex + "@example.com"
        other = self.login()
        self.assertEqual(self.call("POST", "/api/connections/remove", cookie=other, js={"id": conns[0]["id"]}).status, 404)
        self.assertIsNotNone(self.access(t["access_token"]))
        self.assertEqual(self.call("POST", "/api/connections/remove", cookie=cookie, js={"id": conns[0]["id"]}).status, 200)
        self.assertIsNone(self.access(t["access_token"]))
        self.assertEqual(self.token(grant_type="refresh_token", refresh_token=t["refresh_token"])[0], 400)

    def test_muse_disconnects(self):
        _, t = self.connect()
        r = self.call("POST", "/oauth/revoke", {"client_id": "muse", "client_secret": SECRET, "token": t["refresh_token"]})
        self.assertEqual(r.status, 200)
        self.assertIsNone(self.access(t["access_token"]))

    def test_delete_account_removes_everything_of_this_owner_only(self):
        cookie, t = self.connect()
        owner = self.access(t["access_token"])["owner"]["id"]
        data = {"brand": {"name": "Raju"}, "menu": {"ordering": False, "categories": []}}
        slug = json.loads(self.call("POST", "/api/publish-menu", cookie=cookie, js=data).text)["slug"]
        server.STORE.create_design(owner, "logo", {"brand": {"name": "Raju"}})
        other = server.STORE.create_design("someone-else", "logo", {"brand": {"name": "Anu"}})
        for js in ({"password": PASSWORD}, {"confirm": "DELETE", "password": "wrong-password"}):
            self.assertEqual(self.call("POST", "/api/account/delete", cookie=cookie, js=js).status, 400)
        self.assertIsNotNone(server.STORE.get_owner(owner))
        self.assertEqual(self.call("POST", "/api/account/delete", cookie=cookie, js={"confirm": "DELETE", "password": PASSWORD}).status, 200)
        self.assertIsNone(server.STORE.get_owner(owner))
        self.assertIsNone(self.access(t["access_token"]))
        self.assertEqual(server.STORE.list_designs(owner), [])
        self.assertEqual(self.call("GET", "/api/published-menu?slug=" + slug).status, 404)
        self.assertEqual(self.call("GET", "/api/auth/me", cookie=cookie).status, 401)
        self.assertIsNone(server.PUBLISHED_MENU["data"])
        self.assertIsNotNone(server.STORE.get_design(other["id"], "someone-else"))
        self.assertNotIn(owner, json.dumps([server.STORE.tokens, server.STORE.grants, server.STORE.menu_owner]))

    def test_owner_sees_and_deletes_saved_designs_after_disconnecting(self):
        import designs
        cookie, _ = self.connect()
        me = server.STORE.get_owner_by_email(self.email)["id"]
        grant = server.STORE.list_grants(me)[0]["id"]
        d = server.STORE.create_design(me, "logo", {"brand": {"name": "Raju's Hotel"}, "logo": {}})
        link = designs.save_file(d, b"x", "png")
        self.call("POST", "/api/connections/remove", js={"id": grant}, cookie=cookie)
        seen = json.loads(self.call("GET", "/api/connections", cookie=cookie).text)["designs"]
        self.assertEqual([(s["id"], s["type"], s["name"]) for s in seen], [(d["id"], "logo", "Raju's Hotel")])
        self.assertEqual(self.call("POST", "/api/designs/delete", js={"id": d["id"]}).status, 401)
        self.email = uuid.uuid4().hex + "@example.com"
        other, _ = self.connect()
        self.assertEqual(self.call("POST", "/api/designs/delete", js={"id": d["id"]}, cookie=other).status, 404)
        self.assertEqual(self.call("POST", "/api/designs/delete", js={"id": d["id"]}, cookie=cookie).status, 200)
        self.assertEqual(json.loads(self.call("GET", "/api/connections", cookie=cookie).text)["designs"], [])
        self.assertIsNone(designs.open_file(link.rsplit("/", 1)[1]))


if __name__ == "__main__":
    unittest.main()
