"""Tests for request limits in server.py: too-big requests (413) and too many requests (429).

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

A real server is started on this computer only (localhost, a free port). No database is used.
"""
import http.client
import json
import os
import socketserver
import sys
import tempfile
import threading
import unittest
from unittest import mock

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-limits-test-"))
os.environ["MONGO_URL"] = ""
os.environ.pop("RENDER", None)
os.environ.pop("TRUST_PROXY", None)
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import server      # noqa: E402


class AllowTests(unittest.TestCase):
    def setUp(self):
        server._HITS.clear()
        server._HITS_SWEPT[0] = 0.0      # other test files use the real clock

    def test_limit_then_free_again_after_the_window(self):
        limit, window = server.RATE_LIMITS["order_min"]
        with mock.patch.object(server.time, "time", return_value=1000.0):
            for _ in range(limit):
                self.assertTrue(server.allow("order_min", "1.2.3.4"))
            self.assertFalse(server.allow("order_min", "1.2.3.4"))
            self.assertTrue(server.allow("order_min", "5.6.7.8"))     # someone else is not blocked
        with mock.patch.object(server.time, "time", return_value=1000.0 + window + 1):
            self.assertTrue(server.allow("order_min", "1.2.3.4"))

    def test_quiet_addresses_are_forgotten(self):
        with mock.patch.object(server.time, "time", return_value=1000.0):
            server.allow("post", "1.2.3.4")
        with mock.patch.object(server.time, "time", return_value=1000.0 + 2 * 3600):
            server.allow("post", "5.6.7.8")
        self.assertNotIn(("post", "1.2.3.4"), server._HITS)


class LiveServerTests(unittest.TestCase):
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
        self.saved = dict(server.PUBLISHED_BY_SLUG)
        server.PUBLISHED_BY_SLUG["cafe-mocha"] = {"brand": {"name": "Cafe Mocha"}, "menu": {"currency": "Rs. ", "categories": [
            {"name": "Drinks", "items": [{"name": "Coffee", "price": "120"}]}]}}

    def tearDown(self):
        server.PUBLISHED_BY_SLUG.clear()
        server.PUBLISHED_BY_SLUG.update(self.saved)

    def post(self, path, body=b"", headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.putrequest("POST", path)
        for k, v in {"Content-Type": "application/json", "Content-Length": str(len(body)), **(headers or {})}.items():
            conn.putheader(k, v)
        conn.endheaders()
        if body:
            conn.send(body)
        r = conn.getresponse()
        data = json.loads(r.read() or b"{}")
        conn.close()
        return r.status, data

    def order(self):
        return self.post("/api/orders", json.dumps({"slug": "cafe-mocha", "table": "4", "items": [{"c": 0, "i": 0, "qty": 1}]}).encode())

    def test_privacy_and_terms_pages_open_and_cannot_be_taken_by_a_menu(self):
        for path, title in (("/privacy", "Privacy Policy"), ("/terms", "Terms &amp; Conditions"),
                            ("/privacy/", "Privacy Policy"), ("/terms.html", "Terms &amp; Conditions"),
                            ("/muse-guide", "D Menu tools for Muse"), ("/muse-guide.html", "D Menu tools for Muse")):
            conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
            conn.request("GET", path)
            r = conn.getresponse()
            page = r.read().decode("utf-8")
            conn.close()
            self.assertEqual(r.status, 200)
            self.assertIn(f"<h1>{title}</h1>", page)
        self.assertEqual(server.slugify("Privacy"), "privacy-menu")
        self.assertEqual(server.slugify("Terms"), "terms-menu")
        self.assertEqual(server.slugify("Muse Guide"), "muse-guide-menu")

    def test_huge_request_is_refused_without_reading_it(self):
        status, data = self.post("/api/orders", b"{}", {"Content-Length": "999999999"})
        self.assertEqual(status, 413)
        self.assertIn("too big", data["error"])
        # The server is still alive and answering
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("GET", "/api/status")
        self.assertEqual(conn.getresponse().status, 200)
        conn.close()

    def test_bad_length_is_a_bad_request(self):
        status, _ = self.post("/api/orders", b"", {"Content-Length": "abc"})
        self.assertEqual(status, 400)

    def test_publish_menu_allows_a_big_logo_but_not_more(self):
        status, _ = self.post("/api/publish-menu", b"{}", {"Content-Length": str(server.MENU_BODY + 1)})
        self.assertEqual(status, 413)

    def test_too_many_orders_from_one_phone(self):
        limit = server.RATE_LIMITS["order_min"][0]
        for _ in range(limit):
            status, data = self.order()
            self.assertNotEqual(status, 429, data)
        status, data = self.order()
        self.assertEqual(status, 429)
        self.assertIn("Too many orders", data["error"])

    def test_too_many_orders_for_one_restaurant(self):
        limit = server.RATE_LIMITS["order_shop"][0]
        with mock.patch.dict(server.RATE_LIMITS, {"order_min": (10**6, 60), "order_hour": (10**6, 3600)}):
            for _ in range(limit):
                self.assertNotEqual(self.order()[0], 429)
            status, data = self.order()
        self.assertEqual(status, 429)
        self.assertIn("a lot of orders", data["error"])

    def test_free_plan_has_one_online_menu(self):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("POST", "/api/auth/signup", json.dumps({"email": "one-menu@example.com", "password": "long-enough-1"}),
                     {"Content-Type": "application/json"})
        r = conn.getresponse()
        r.read()
        self.assertEqual(r.status, 200)
        cookie = r.getheader("Set-Cookie").split(";")[0]
        conn.close()
        menu = lambda name, **kw: json.dumps({"brand": {"name": name}, "menu": {"ordering": False, "categories": []}, **kw}).encode()

        status, data = self.post("/api/publish-menu", menu("First Cafe"), {"Cookie": cookie})
        self.assertEqual(status, 200, data)
        slug = data["slug"]
        status, data = self.post("/api/publish-menu", menu("First Cafe", slug=slug), {"Cookie": cookie})   # editing it stays free
        self.assertEqual((status, data.get("slug")), (200, slug), data)
        status, data = self.post("/api/publish-menu", menu("Second Cafe"), {"Cookie": cookie})
        self.assertEqual(status, 409)
        self.assertTrue(data["one_menu"])
        self.assertEqual(data["menu"], "First Cafe")

        owner = server.STORE.get_owner(server.MENU_OWNER[slug])
        server.STORE.set_owner_plan(owner["id"], "2999-01-01T00:00:00+00:00")       # Premium: still one online menu
        status, data = self.post("/api/publish-menu", menu("Second Cafe"), {"Cookie": cookie})
        self.assertEqual(status, 409)
        self.assertTrue(data["one_menu"])
        status, data = self.post("/api/publish-menu", menu("First Cafe", slug=slug), {"Cookie": cookie})
        self.assertEqual((status, data.get("slug")), (200, slug), data)

    def test_publish_answers(self):
        """What the website gets back when a menu can't go online (its pop-ups depend on these)."""
        owner, _, _ = server.email_login("publish-answers@example.com", "long-enough-1", True)
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request("POST", "/api/auth/login", json.dumps({"email": "publish-answers@example.com", "password": "long-enough-1"}),
                     {"Content-Type": "application/json"})
        r = conn.getresponse()
        r.read()
        cookie = {"Cookie": r.getheader("Set-Cookie").split(";")[0]}
        conn.close()

        def publish(dishes=1, ordering=False, **kw):
            menu = {"categories": [{"name": "All", "items": [{"name": f"Dish {n}", "price": "10"} for n in range(dishes)]}]}
            if ordering is not None:
                menu["ordering"] = ordering
            return self.post("/api/publish-menu", json.dumps({"brand": {"name": "Answer Cafe"}, "menu": menu, **kw}).encode(), cookie)

        self.assertEqual(publish(21, None), (402, {"success": False, "premium_required": True, "reasons": ["dishes", "ordering"], "dishes": 21,
                                                   "used": [], "limit": 20, "error": "Premium plan needed to publish this menu."}))
        self.assertEqual(publish(link="cafe-mocha"), (409, {"success": False, "link_taken": True, "link": "cafe-mocha", "suggestion": "cafe-mocha-2",
                                                            "error": "The link 'cafe-mocha' is already used by another menu."}))
        self.assertEqual(server.owner_slugs(owner["id"]), set())
        status, data = publish(20, link="Answers!")
        self.assertEqual((status, data["success"], data["slug"]), (200, True, "answers"))
        self.assertTrue(data["url"].endswith("/answers"))
        self.assertEqual(publish(21, slug="answers")[1]["used"], ["Answer Cafe"])
        self.assertEqual(server.dish_count(server.PUBLISHED_BY_SLUG["answers"]), 20)

    def test_cart_lines_are_capped(self):
        order = server.build_order({"slug": "cafe-mocha", "table": "4", "items": [{"c": 0, "i": 0, "qty": 1}] * 500})
        self.assertEqual(len(order["items"]), server.MAX_CART_LINES)


if __name__ == "__main__":
    unittest.main()
