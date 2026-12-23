"""Tests for Razorpay payments (payments.py): ₹100 for 30 days of Premium, credited once per order.

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

A real server is started on this computer only (localhost, a free port). No database is used.
Razorpay is never called: creating an order is replaced by a stand-in, and signatures are made with test secrets.
"""
import hashlib
import hmac
import http.client
import json
import os
import socketserver
import sys
import tempfile
import threading
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest import mock

# Before importing the server: temporary data, no database (same setup as test_orders.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-pay-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import server      # noqa: E402
import payments    # noqa: E402

KEYS = {"RAZORPAY_KEY_ID": "rzp_test_abc", "RAZORPAY_KEY_SECRET": "test-key-secret",
        "RAZORPAY_WEBHOOK_SECRET": "test-webhook-secret", "DEMO_PREMIUM": ""}
NO_KEYS = {"RAZORPAY_KEY_ID": "", "RAZORPAY_KEY_SECRET": "", "RAZORPAY_WEBHOOK_SECRET": "", "DEMO_PREMIUM": ""}


def sign(secret, message):
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def fake_order(amount, receipt, notes=None):
    return {"id": "order_" + uuid.uuid4().hex[:14], "amount": amount, "currency": "INR", "status": "created"}


class PaymentTests(unittest.TestCase):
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
        env = mock.patch.dict(os.environ, KEYS)
        env.start()
        self.addCleanup(env.stop)
        orders = mock.patch.object(payments, "create_order", side_effect=fake_order)
        self.create_order = orders.start()
        self.addCleanup(orders.stop)

    def call(self, method, path, body=None, cookie="", raw=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        data = raw if raw is not None else (None if body is None else json.dumps(body))
        conn.request(method, path, data, {"Content-Type": "application/json", "Cookie": cookie, **(headers or {})})
        r = conn.getresponse()
        out = json.loads(r.read() or b"{}")
        cookie = (r.getheader("Set-Cookie") or "").split(";")[0]
        conn.close()
        return r.status, out, cookie

    def login(self):
        status, data, cookie = self.call("POST", "/api/auth/signup", {"email": uuid.uuid4().hex + "@example.com", "password": "long-enough-1"})
        self.assertEqual(status, 200, data)
        return cookie

    def plan_until(self, cookie):
        return self.call("GET", "/api/auth/me", cookie=cookie)[1]["plan_until"]

    def order(self, cookie):
        status, data, _ = self.call("POST", "/api/plan/order", {}, cookie)
        self.assertEqual(status, 200, data)
        return data["order_id"]

    def verify(self, cookie, order_id, payment_id="pay_1", signature=None):
        if signature is None:
            signature = sign(KEYS["RAZORPAY_KEY_SECRET"], f"{order_id}|{payment_id}".encode())
        return self.call("POST", "/api/plan/verify", {"razorpay_order_id": order_id, "razorpay_payment_id": payment_id,
                                                      "razorpay_signature": signature}, cookie)

    def webhook(self, order_id, payment_id="pay_hook", amount=payments.PLAN_PRICE_PAISE, secret=None, event="payment.captured"):
        raw = json.dumps({"event": event, "payload": {"payment": {"entity": {
            "id": payment_id, "order_id": order_id, "amount": amount, "status": "captured"}}}}).encode()
        sig = sign(secret or KEYS["RAZORPAY_WEBHOOK_SECRET"], raw)
        return self.call("POST", "/api/razorpay/webhook", raw=raw, headers={"X-Razorpay-Signature": sig})

    # ----- starting a payment -----
    def test_order_needs_a_login(self):
        self.assertEqual(self.call("POST", "/api/plan/order", {})[0], 401)

    def test_order_is_refused_without_keys(self):
        cookie = self.login()
        with mock.patch.dict(os.environ, NO_KEYS):
            status, data, _ = self.call("POST", "/api/plan/order", {}, cookie)
            self.assertEqual(status, 503, data)
            self.assertIs(self.call("GET", "/api/status")[1]["payments"], False)
        self.create_order.assert_not_called()

    def test_order_has_the_fixed_price_whatever_the_browser_sends(self):
        status, data, _ = self.call("POST", "/api/plan/order", {"amount": 1}, self.login())
        self.assertEqual(status, 200, data)
        self.assertEqual(data["amount"], 10000)
        self.assertEqual(data["key_id"], "rzp_test_abc")
        self.assertNotIn("test-key-secret", json.dumps(data))
        self.assertEqual(self.create_order.call_args[0][0], 10000)

    def test_razorpay_being_down_is_a_clear_error(self):
        self.create_order.side_effect = payments.PaymentError("Could not reach Razorpay.")
        status, data, _ = self.call("POST", "/api/plan/order", {}, self.login())
        self.assertEqual(status, 502, data)

    # ----- confirming from the browser -----
    def test_a_signed_payment_gives_30_days_once(self):
        cookie = self.login()
        order_id = self.order(cookie)
        status, data, _ = self.verify(cookie, order_id)
        self.assertEqual(status, 200, data)
        self.assertTrue(data["premium"])
        until = datetime.fromisoformat(data["plan_until"])
        self.assertAlmostEqual((until - datetime.now(timezone.utc)).total_seconds(), timedelta(days=30).total_seconds(), delta=60)
        status, again, _ = self.verify(cookie, order_id)
        self.assertEqual(status, 200, again)
        self.assertEqual(again["plan_until"], data["plan_until"])

    def test_paying_again_adds_30_more_days(self):
        cookie = self.login()
        first = self.verify(cookie, self.order(cookie))[1]["plan_until"]
        second = self.verify(cookie, self.order(cookie), payment_id="pay_2")[1]["plan_until"]
        gap = datetime.fromisoformat(second) - datetime.fromisoformat(first)
        self.assertAlmostEqual(gap.total_seconds(), timedelta(days=30).total_seconds(), delta=60)

    def test_a_wrong_signature_gives_nothing(self):
        cookie = self.login()
        status, data, _ = self.verify(cookie, self.order(cookie), signature="0" * 64)
        self.assertEqual(status, 400, data)
        self.assertEqual(self.plan_until(cookie), "")

    def test_another_owners_order_is_refused(self):
        mine, theirs = self.login(), self.login()
        status, data, _ = self.verify(theirs, self.order(mine))
        self.assertEqual(status, 403, data)
        self.assertEqual(self.plan_until(theirs), "")
        self.assertEqual(self.plan_until(mine), "")

    def test_an_unknown_order_is_refused(self):
        self.assertEqual(self.verify(self.login(), "order_made_up")[0], 403)

    # ----- Razorpay's webhook -----
    def test_the_webhook_turns_premium_on_and_the_browser_does_not_add_more(self):
        cookie = self.login()
        order_id = self.order(cookie)
        status, data, _ = self.webhook(order_id)
        self.assertEqual(status, 200, data)
        until = self.plan_until(cookie)
        self.assertNotEqual(until, "")
        self.assertEqual(self.verify(cookie, order_id)[0], 200)
        self.assertEqual(self.plan_until(cookie), until)

    def test_a_webhook_with_a_bad_signature_is_refused(self):
        cookie = self.login()
        status, data, _ = self.webhook(self.order(cookie), secret="not-the-secret")
        self.assertEqual(status, 400, data)
        self.assertEqual(self.plan_until(cookie), "")

    def test_the_webhook_is_off_without_its_secret(self):
        cookie = self.login()
        order_id = self.order(cookie)
        with mock.patch.dict(os.environ, {"RAZORPAY_WEBHOOK_SECRET": ""}):
            self.assertEqual(self.webhook(order_id, secret="anything")[0], 400)
        self.assertEqual(self.plan_until(cookie), "")

    def test_a_short_payment_in_the_webhook_gives_nothing(self):
        cookie = self.login()
        self.assertEqual(self.webhook(self.order(cookie), amount=100)[0], 200)
        self.assertEqual(self.plan_until(cookie), "")

    def test_other_webhook_events_are_accepted_and_ignored(self):
        cookie = self.login()
        self.assertEqual(self.webhook(self.order(cookie), event="payment.failed")[0], 200)
        self.assertEqual(self.plan_until(cookie), "")


if __name__ == "__main__":
    unittest.main()
