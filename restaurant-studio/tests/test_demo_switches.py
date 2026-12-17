"""Tests for the demo switches: login code 1234 (DEMO_LOGIN) and free Premium (DEMO_PREMIUM) are off unless set to 1.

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
import uuid
from unittest import mock

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-demo-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import server      # noqa: E402

PHONE = "9876543210"


class DemoSwitchTests(unittest.TestCase):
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

    def switches(self, login="", premium=""):
        return mock.patch.dict(os.environ, {"DEMO_LOGIN": login, "DEMO_PREMIUM": premium})

    def call(self, method, path, body=None, cookie=""):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        conn.request(method, path, None if body is None else json.dumps(body), {"Content-Type": "application/json", "Cookie": cookie})
        r = conn.getresponse()
        data = json.loads(r.read() or b"{}")
        cookie = (r.getheader("Set-Cookie") or "").split(";")[0]
        conn.close()
        return r.status, data, cookie

    def email_login(self):
        status, data, cookie = self.call("POST", "/api/auth/signup", {"email": uuid.uuid4().hex + "@example.com", "password": "long-enough-1"})
        self.assertEqual(status, 200, data)
        return cookie

    def test_1234_is_refused_when_demo_login_is_off(self):
        for value in ("", "0", "true"):
            with self.subTest(value=value), self.switches(login=value):
                status, data, cookie = self.call("POST", "/api/auth/otp/verify", {"phone": PHONE, "otp": "1234"})
                self.assertEqual(status, 503, data)
                self.assertEqual(cookie, "")

    def test_no_code_is_promised_when_demo_login_is_off(self):
        with self.switches():
            self.assertEqual(self.call("POST", "/api/auth/otp/send", {"phone": PHONE})[0], 503)

    def test_1234_works_when_demo_login_is_on(self):
        with self.switches(login="1"):
            status, data, cookie = self.call("POST", "/api/auth/otp/verify", {"phone": PHONE, "otp": "1234"})
        self.assertEqual(status, 200, data)
        self.assertTrue(cookie.startswith("rs_session="))

    def test_email_login_works_when_demo_login_is_off(self):
        with self.switches():
            self.assertEqual(self.call("GET", "/api/auth/me", cookie=self.email_login())[0], 200)

    def test_premium_is_not_free_when_the_switch_is_off(self):
        with self.switches():
            cookie = self.email_login()
            status, data, _ = self.call("POST", "/api/plan/activate", {}, cookie)
            self.assertEqual(status, 503, data)
            self.assertFalse(self.call("GET", "/api/auth/me", cookie=cookie)[1]["premium"])

    def test_demo_premium_works_when_the_switch_is_on(self):
        with self.switches(premium="1"):
            status, data, _ = self.call("POST", "/api/plan/activate", {}, self.email_login())
        self.assertEqual(status, 200, data)
        self.assertTrue(data["premium"])

    def test_status_tells_the_website_what_is_on(self):
        with self.switches(login="1"):
            data = self.call("GET", "/api/status")[1]
        self.assertIs(data["phone_login"], True)
        self.assertIs(data["demo_premium"], False)


if __name__ == "__main__":
    unittest.main()
