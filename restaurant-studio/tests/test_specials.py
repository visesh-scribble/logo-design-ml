"""Tests for Today's Special (set_specials, keep_specials and POST /api/menu/specials in server.py).

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

A real server is started on this computer only (localhost, a free port). No database is used.
"""
import copy
import http.client
import json
import os
import socketserver
import sys
import tempfile
import threading
import unittest
import uuid

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-specials-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import server      # noqa: E402


def menu(name="Spice Garden"):
    return {"brand": {"name": name}, "menu": {"currency": "Rs. ", "ordering": False, "categories": [
        {"name": "Starters", "items": [{"name": "Paneer Tikka", "price": "220"}, {"name": "Spring Roll", "price": "120"}]},
        {"name": "Mains", "items": [{"name": "Dal", "price": "150"}, {"name": "Biryani", "price": "180"}]}]}}


def pick(c, i, name):
    return {"c": c, "i": i, "name": name}


PANEER, ROLL, DAL, BIRYANI = pick(0, 0, "Paneer Tikka"), pick(0, 1, "Spring Roll"), pick(1, 0, "Dal"), pick(1, 1, "Biryani")


def specials(data):
    return [it["name"] for c in data["menu"]["categories"] for it in c["items"] if it.get("special")]


class SetSpecialsTests(unittest.TestCase):
    def test_pick_replace_and_clear(self):
        data = menu()
        server.set_specials(data, [PANEER, DAL, BIRYANI])
        self.assertEqual(specials(data), ["Paneer Tikka", "Dal", "Biryani"])
        server.set_specials(data, [ROLL])
        self.assertEqual(specials(data), ["Spring Roll"])
        server.set_specials(data, [])
        self.assertEqual(data, menu())           # no leftovers in the menu

    def test_bad_picks_are_refused_and_change_nothing(self):
        for picks in ([PANEER, ROLL, DAL, BIRYANI], [PANEER, pick(0, 9, "Dal")], [pick(-1, -1, "Biryani")],
                      [pick(0, 0, "Dal")], [pick("x", 0, "Dal")], ["Dal"], "Dal", None):
            with self.subTest(picks=picks):
                data = menu()
                server.set_specials(data, [ROLL])
                before = copy.deepcopy(data)
                with self.assertRaises(ValueError):
                    server.set_specials(data, picks)
                self.assertEqual(data, before)

    def test_same_dish_twice_counts_once(self):
        data = menu()
        server.set_specials(data, [PANEER, PANEER, ROLL, DAL])
        self.assertEqual(len(specials(data)), 3)


class SpecialsServerTests(unittest.TestCase):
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
        self.cookie = self.signup()
        self.slug = "s" + uuid.uuid4().hex
        self.assertEqual(self.post("/api/publish-menu", {**menu(), "link": self.slug})[0], 200)

    def signup(self):
        self.cookie = ""
        status, _ = self.post("/api/auth/signup", {"email": uuid.uuid4().hex + "@example.com", "password": "long-enough-1"})
        self.assertEqual(status, 200)
        return self.new_cookie.split(";")[0]

    def post(self, path, body):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("POST", path, json.dumps(body), {"Content-Type": "application/json", "Cookie": self.cookie})
        r = conn.getresponse()
        data = json.loads(r.read() or b"{}")
        self.new_cookie = r.getheader("Set-Cookie") or ""
        conn.close()
        return r.status, data

    def save(self, *picks):
        return self.post("/api/menu/specials", {"slug": self.slug, "items": list(picks)})

    def republish(self, data):
        status, res = self.post("/api/publish-menu", {**data, "slug": self.slug})
        self.assertEqual(status, 200, res)

    def live(self):
        return server.PUBLISHED_BY_SLUG[self.slug]

    def test_owner_saves_specials(self):
        status, res = self.save(PANEER, DAL)
        self.assertEqual((status, res["success"]), (200, True))
        self.assertEqual(specials(self.live()), ["Paneer Tikka", "Dal"])

    def test_bad_pick_is_refused(self):
        self.save(DAL)
        status, res = self.save(pick(0, 0, "Old name"))
        self.assertEqual(status, 400)
        self.assertIn("reload", res["error"])
        self.assertEqual(specials(self.live()), ["Dal"])

    def test_logged_out_and_other_owner_are_refused(self):
        self.cookie = ""
        self.assertEqual(self.save(DAL)[0], 401)
        self.cookie = self.signup()
        self.assertEqual(self.save(DAL)[0], 403)
        self.assertEqual(specials(self.live()), [])

    def test_republishing_an_old_draft_keeps_live_specials(self):
        draft = menu()
        self.save(PANEER, DAL)
        draft["menu"]["categories"].reverse()
        self.republish(draft)
        self.assertEqual(specials(self.live()), ["Dal", "Paneer Tikka"])

    def test_cleared_special_does_not_come_back(self):
        self.save(PANEER)
        draft = copy.deepcopy(self.live())
        self.save()
        self.republish(draft)
        self.assertEqual(specials(self.live()), [])

    def test_renamed_special_stays_and_deleted_one_goes(self):
        self.save(PANEER, DAL)
        draft = copy.deepcopy(self.live())
        draft["menu"]["categories"][0]["items"][0]["name"] = "Paneer Tikka Large"
        del draft["menu"]["categories"][1]["items"][0]
        self.republish(draft)
        self.assertEqual(specials(self.live()), ["Paneer Tikka Large"])

    def test_never_more_than_three(self):
        self.save(PANEER, ROLL, DAL)
        draft = menu()
        draft["menu"]["categories"].insert(0, {"name": "New", "items": [{"name": "Soup", "price": "90", "special": True}]})
        self.republish(draft)
        self.assertEqual(specials(self.live()), ["Paneer Tikka", "Spring Roll", "Dal"])   # the live picks win


if __name__ == "__main__":
    unittest.main()
