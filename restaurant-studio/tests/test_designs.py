"""Tests for saved logos / menu cards (storage.py, designs.py) and their private download links.

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

Nothing leaves this computer: a stand-in drawing service is used and no real database is touched.
"""
import copy
import http.client
import http.server
import json
import os
import socketserver
import sys
import tempfile
import threading
import time
import unittest
from datetime import timedelta
from unittest import mock

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-designs-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import designs     # noqa: E402
import server      # noqa: E402
import storage     # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n fake picture"
DATA = {"brand": {"name": "Raju's Hotel", "primaryColor": "#16a34a"}, "logo": {"style": 4, "variant": 0}}
SECRET = "test-secret-1234567890"


class FakeCollection:
    """Just enough of a MongoDB collection for the design methods: matches on equal fields."""
    def __init__(self):
        self.docs = {}

    def _hits(self, q):
        return [d for d in self.docs.values() if all(d.get(k) in v["$in"] if isinstance(v, dict) else d.get(k) == v for k, v in q.items())]

    def insert_one(self, doc):
        self.docs[doc["_id"]] = copy.deepcopy(doc)

    def find_one(self, q):
        return next((copy.deepcopy(d) for d in self._hits(q)), None)

    def find_one_and_update(self, q, change, return_document=None):
        for d in self._hits(q):
            before = copy.deepcopy(d)
            d.update(change["$set"])
            return copy.deepcopy(d) if return_document else before

    def find(self, q):
        hits = [copy.deepcopy(d) for d in self._hits(q)]
        return mock.Mock(sort=lambda f, way: sorted(hits, key=lambda d: d[f], reverse=way < 0))

    def count_documents(self, q):
        return len(self._hits(q))

    def replace_one(self, q, doc, upsert=False):
        self.docs[doc["_id"]] = copy.deepcopy(doc)

    def delete_many(self, q):
        for d in self._hits(q):
            del self.docs[d["_id"]]

    def delete_one(self, q):
        hits = self._hits(q)[:1]
        for d in hits:
            del self.docs[d["_id"]]
        return mock.Mock(deleted_count=len(hits))


def json_store():
    with mock.patch.object(storage, "DATA_DIR", tempfile.mkdtemp()), mock.patch.object(storage, "_read_json_file", return_value=None):
        return storage.JsonStore()


def mongo_store():
    s = storage.MongoStore.__new__(storage.MongoStore)      # no connection is made
    s._after = True
    for name in ("designs", "grants", "tokens", "owners", "menus", "orders", "meta", "sessions"):
        setattr(s, name, FakeCollection())
    return s


class StoreTests(unittest.TestCase):
    def each(self):
        for make in (json_store, mongo_store):
            with self.subTest(store=make.__name__), mock.patch.object(storage.JsonStore, "_write"):
                yield make()

    def test_saved_and_read_back(self):
        for s in self.each():
            d = s.create_design("raju", "logo", DATA)
            self.assertEqual(s.get_design(d["id"], "raju")["data"], DATA)
            self.assertEqual(s.get_design(d["id"], "raju")["type"], "logo")

    def test_another_owner_can_not_see_change_or_delete_it(self):
        for s in self.each():
            d = s.create_design("raju", "logo", DATA)
            self.assertIsNone(s.get_design(d["id"], "anu"))
            self.assertIsNone(s.update_design(d["id"], "anu", {"brand": {}}))
            self.assertFalse(s.delete_design(d["id"], "anu"))
            self.assertEqual(s.list_designs("anu"), [])
            self.assertEqual(s.get_design(d["id"], "raju")["data"], DATA)

    def test_change_keeps_the_same_design(self):
        for s in self.each():
            d = s.create_design("raju", "logo", DATA)
            red = {**DATA, "brand": {"name": "Raju's Hotel", "primaryColor": "#dc2626"}}
            self.assertEqual(s.update_design(d["id"], "raju", red)["data"], red)
            self.assertEqual(len(s.list_designs("raju")), 1)

    def test_changing_a_returned_design_does_not_change_the_saved_one(self):
        for s in self.each():
            d = s.create_design("raju", "logo", DATA)
            s.get_design(d["id"], "raju")["data"]["brand"]["name"] = "Hacked"
            self.assertEqual(s.get_design(d["id"], "raju")["data"], DATA)

    def test_newest_first_then_deleted(self):
        for s in self.each():
            with mock.patch.object(storage, "now_iso", side_effect=["2026-01-01", "2026-01-02"]):
                a, b = s.create_design("raju", "logo", DATA), s.create_design("raju", "menucard", DATA)
            self.assertEqual([x["id"] for x in s.list_designs("raju")], [b["id"], a["id"]])
            self.assertTrue(s.delete_design(b["id"], "raju"))
            self.assertIsNone(s.get_design(b["id"], "raju"))

    def test_there_is_a_limit_per_owner(self):
        for s in self.each():
            with mock.patch.object(storage, "MAX_DESIGNS", 2):
                s.create_design("raju", "logo", DATA), s.create_design("raju", "logo", DATA)
                with self.assertRaises(ValueError):
                    s.create_design("raju", "logo", DATA)
                s.create_design("anu", "logo", DATA)

    def test_connected_apps_codes_and_tokens(self):
        soon, past = storage.utc_now() + timedelta(minutes=5), storage.utc_now() - timedelta(minutes=5)
        doc = {"owner_id": "raju", "grant_id": "g1", "client_id": "muse", "scope": "designs.read"}
        for s in self.each():
            s.create_grant({"id": "g1", "owner_id": "raju", "name": "Muse", "scope": "designs.read", "created_at": "2026"})
            s.save_token("c", {**doc, "kind": "code", "used": False}, soon)
            s.save_token("t", {**doc, "kind": "access"}, soon)
            s.save_token("old", {**doc, "kind": "access"}, past)
            self.assertEqual([s.use_code("c")["used"], s.use_code("c")["used"]], [False, True])
            self.assertIsNone(s.use_code("t"))
            self.assertIsNone(s.get_token("old"))
            self.assertEqual([g["id"] for g in s.list_grants("raju")], ["g1"])
            self.assertFalse(s.delete_grant("g1", "anu"))
            self.assertIsNotNone(s.get_token("t"))
            self.assertTrue(s.delete_grant("g1", "raju"))
            self.assertIsNone(s.get_token("t"))
            self.assertIsNone(s.get_grant("g1"))

    def test_mongo_deletes_an_account_and_nothing_else(self):
        s = mongo_store()
        for who in ("raju", "anu"):
            s.owners.insert_one({"_id": who})
            s.menus.insert_one({"_id": who + "-hotel", "owner_id": who})
            s.orders.insert_one({"_id": who, "slug": who + "-hotel"})
            s.sessions.insert_one({"_id": who, "owner_id": who})
            s.create_design(who, "logo", DATA)
        s.meta.insert_one({"_id": "latest", "slug": "anu-hotel"})
        s.delete_owner("raju", {"raju-hotel"})
        for c in (s.owners, s.menus, s.orders, s.sessions, s.designs, s.meta):
            self.assertEqual(len(c.docs), 1)
            self.assertNotIn("raju", repr(list(c.docs.values())).replace("Raju's", ""))

    def test_json_store_keeps_designs_after_a_restart(self):
        folder = tempfile.mkdtemp()
        with mock.patch.object(storage, "DATA_DIR", folder), mock.patch.object(storage, "DATA_FILE", os.path.join(folder, "state.json")):
            d = storage.JsonStore().create_design("raju", "logo", DATA)
            self.assertEqual(storage.JsonStore().get_design(d["id"], "raju")["data"], DATA)


class FakeRenderer(http.server.BaseHTTPRequestHandler):
    answer, seen = (200, PNG), None

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        FakeRenderer.seen = (self.path, self.headers.get("Authorization"), body)
        status, data = FakeRenderer.answer
        self.send_response(status)
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


class FileTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servers = [socketserver.ThreadingTCPServer(("127.0.0.1", 0), h) for h in (FakeRenderer, server.RestaurantStudioHandler)]
        for s in cls.servers:
            threading.Thread(target=s.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        for s in cls.servers:
            s.shutdown()
            s.server_close()

    def setUp(self):
        FakeRenderer.answer = (200, PNG)
        env = {"RENDER_URL": "http://127.0.0.1:%d" % self.servers[0].server_address[1], "RENDER_SECRET": SECRET}
        for p in (mock.patch.dict(os.environ, env), mock.patch.object(designs, "FILES_DIR", tempfile.mkdtemp())):
            p.start()
            self.addCleanup(p.stop)
        self.design = {"id": "a" * 32, "type": "logo", "data": DATA}

    def get(self, path):
        conn = http.client.HTTPConnection("127.0.0.1", self.servers[1].server_address[1], timeout=10)
        conn.request("GET", path)
        r = conn.getresponse()
        body = r.read()
        conn.close()
        return r, body

    def test_drawing_sends_the_design_and_the_password(self):
        self.assertEqual(designs.draw("logo", DATA, "png", size=512), PNG)
        path, password, body = FakeRenderer.seen
        self.assertEqual((path, password), ("/render", "Bearer " + SECRET))
        self.assertEqual(body, {"type": "logo", "format": "png", "size": 512, **DATA})

    def test_a_mistake_in_the_design_is_explained(self):
        FakeRenderer.answer = (400, b'{"error": "restaurant name is missing"}')
        with self.assertRaisesRegex(designs.BadDesign, "restaurant name is missing"):
            designs.draw("logo", DATA, "png")

    def test_other_problems_stay_private(self):
        for answer in [(401, b'{"error": "Wrong password"}'), (500, b"secret details")]:
            FakeRenderer.answer = answer
            with self.assertRaises(designs.DrawingDown) as e:
                designs.draw("logo", DATA, "png")
            self.assertNotIn("password", str(e.exception).lower())
            self.assertNotIn("secret", str(e.exception))

    def test_not_set_up_or_not_running(self):
        for env in ({"RENDER_SECRET": ""}, {"RENDER_URL": "http://127.0.0.1:1"}):
            with mock.patch.dict(os.environ, env), self.assertRaises(designs.DrawingDown):
                designs.draw("logo", DATA, "png")

    def test_private_link_works_then_expires(self):
        path = designs.save_file(self.design, PNG, "png")
        r, body = self.get(path)
        self.assertEqual((r.status, body, r.getheader("Content-Type")), (200, PNG, "image/png"))
        self.assertEqual(r.headers.get_all("Cache-Control"), ["private, no-store"])
        self.assertEqual(r.getheader("X-Content-Type-Options"), "nosniff")
        self.assertIn("raju_s_hotel_logo.png", r.getheader("Content-Disposition"))
        with mock.patch.object(designs.time, "time", return_value=time.time() + designs.KEEP_SECONDS + 5):
            self.assertEqual(self.get(path)[0].status, 404)

    def test_links_can_not_be_guessed_or_used_to_reach_other_files(self):
        path = designs.save_file(self.design, PNG, "png")
        self.assertNotEqual(path, designs.save_file(self.design, PNG, "png"))
        for bad in ("/design-file/" + "a" * 32 + ".png", path[:-5] + "x.png", "/design-file/../state.json", "/design-file/..%2Fstate.json", "/design-file/"):
            with self.subTest(bad=bad):
                self.assertEqual(self.get(bad)[0].status, 404)

    def test_deleting_a_design_stops_its_links_only(self):
        mine = designs.save_file(self.design, PNG, "png")
        other = designs.save_file({**self.design, "id": "b" * 32}, PNG, "png")
        designs.delete_files(self.design["id"])
        self.assertEqual(self.get(mine)[0].status, 404)
        self.assertEqual(self.get(other)[0].status, 200)

    def test_expired_files_are_removed_from_the_disk(self):
        designs.save_file(self.design, PNG, "png")
        with mock.patch.object(designs.time, "time", return_value=time.time() + designs.KEEP_SECONDS + 5):
            designs.save_file(self.design, PNG, "png")
        self.assertEqual(len([f for f in os.listdir(designs.FILES_DIR) if f.endswith(".png")]), 1)


if __name__ == "__main__":
    unittest.main()
