"""Tests for sending to WhatsApp (whatsapp.py and POST /api/whatsapp/send in server.py).

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

Nothing leaves this computer: the CRM is replaced by a small fake server on 127.0.0.1, or the sender by
a stand-in. Data goes to a temporary folder (never data/ or MongoDB).
"""
import base64
import contextlib
import http.cookiejar
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer, ThreadingHTTPServer
from unittest import mock

# Before importing the server: temporary data, no database, no real CRM token
TMP = tempfile.mkdtemp(prefix="gs-wa-test-")
os.environ["DATA_DIR"] = TMP
os.environ["MONGO_URL"] = ""
os.environ["WHATSAPP_API_KEY"] = "test-token"
os.environ["DEMO_LOGIN"] = "1"          # these tests log in with the demo code
for k in ("WHATSAPP_TEMPLATE", "WHATSAPP_TEMPLATE_LANG", "WHATSAPP_TEMPLATE_FIELDS", "WHATSAPP_BRAND", "PUBLIC_URL"):
    os.environ.pop(k, None)
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import server      # noqa: E402
import whatsapp    # noqa: E402

# A tiny valid JPEG
JPG = base64.b64decode("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////"
                       "////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=")
IMAGE = "data:image/jpeg;base64," + base64.b64encode(JPG).decode()


class FakeCRM:
    """A fake chatbot API on 127.0.0.1: remembers what it got, answers with a set status and text."""

    def __init__(self):
        self.calls = []
        self.status, self.text = 200, '{"messages":[{"id":"wamid.TEST"}]}'
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def do_POST(self):
                body = self.rfile.read(int(self.headers["Content-Length"]))
                fake.calls.append({"headers": dict(self.headers), "body": json.loads(body)})
                out = fake.text.encode()
                self.send_response(fake.status)
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

            def log_message(self, *a):
                pass

        self.httpd = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}/api/v1/chatbot/message"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class MessageTests(unittest.TestCase):
    def test_template_and_blanks_in_order(self):
        msg = whatsapp.build_message("919000000002", "https://x/y.jpg",
                                     {"name": "Rahul", "kind": "Logo", "link": "https://x/m.html", "brand": "D Menu"})
        t = msg["template"]
        self.assertEqual((msg["to"], t["name"], t["language"]["code"]), ("919000000002", "restaurant_menu_test", "en"))
        self.assertEqual(t["components"][0]["parameters"][0]["image"]["link"], "https://x/y.jpg")
        self.assertEqual([p["text"] for p in t["components"][1]["parameters"]],
                         ["Rahul", "Logo", "https://x/m.html", "D Menu"])

    def test_text_is_cleaned_for_whatsapp(self):
        self.assertEqual(whatsapp.clean_text("  Rahul\n\tKumar      Jr \r\n"), "Rahul Kumar Jr")
        self.assertEqual(whatsapp.clean_text(""), "-")
        self.assertEqual(whatsapp.clean_text(None), "-")
        self.assertEqual(whatsapp.clean_text(" \n "), "-")
        self.assertEqual(len(whatsapp.clean_text("a" * 500)), 200)

    def test_brand_setting(self):
        self.assertEqual(whatsapp.brand_name(), "D Menu")
        with mock.patch.dict(os.environ, {"WHATSAPP_BRAND": "  Spice Co  "}):
            self.assertEqual(whatsapp.brand_name(), "Spice Co")


@unittest.skipUnless(whatsapp.shutil.which("curl"), "curl is not installed")
class CurlSenderTests(unittest.TestCase):
    def setUp(self):
        self.crm = FakeCRM()
        p = mock.patch.object(whatsapp, "API_URL", self.crm.url)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(self.crm.close)

    def test_sends_with_both_auth_headers(self):
        ok, why = whatsapp.send_template("919000000002", "https://x/y.jpg", {"name": "Rahul"})
        self.assertTrue(ok, why)
        h = self.crm.calls[0]["headers"]
        self.assertEqual(h.get("x-api-key"), "test-token")
        self.assertEqual(h.get("Authorization"), "Bearer test-token")
        self.assertEqual(self.crm.calls[0]["body"]["to"], "919000000002")

    def test_cloudflare_block_gets_a_hint(self):
        self.crm.status, self.crm.text = 403, "error code: 1010"
        ok, why = whatsapp.send_template("919000000002", "https://x/y.jpg", {})
        self.assertFalse(ok)
        self.assertIn("Cloudflare", why)

    def test_error_inside_a_200_answer_is_a_failure(self):
        self.crm.text = '{"success": false, "error": "template not found"}'
        ok, _ = whatsapp.send_template("919000000002", "https://x/y.jpg", {})
        self.assertFalse(ok)


class RetryTests(unittest.TestCase):
    """One retry only when nothing reached the CRM; never after a timeout (could send twice)."""

    def run_with(self, answers):
        tries = []

        def fake_curl(body, headers):
            tries.append(1)
            return answers[len(tries) - 1]
        with mock.patch.object(whatsapp, "_post_curl", fake_curl), mock.patch.object(whatsapp, "RETRY_WAIT", 0):
            ok, why = whatsapp.send_template("919000000002", "https://x/y.jpg", {})
        return ok, why, len(tries)

    def test_retries_once_when_not_reached(self):
        ok, _, tries = self.run_with([whatsapp.NotReached("curl: (7) Failed to connect"), (200, "{}")])
        self.assertTrue(ok)
        self.assertEqual(tries, 2)

    def test_gives_up_after_one_retry(self):
        down = whatsapp.NotReached("curl: (7) Failed to connect")
        ok, _, tries = self.run_with([down, down, down])
        self.assertFalse(ok)
        self.assertEqual(tries, 2)

    def test_no_retry_after_timeout(self):
        ok, _, tries = self.run_with(["curl: (28) Operation timed out after 60000 milliseconds", (200, "{}")])
        self.assertFalse(ok)
        self.assertEqual(tries, 1)

    def test_no_retry_after_an_http_answer(self):
        ok, _, tries = self.run_with([(500, "oops"), (200, "{}")])
        self.assertFalse(ok)
        self.assertEqual(tries, 1)


class EndpointTests(unittest.TestCase):
    """POST /api/whatsapp/send through the real server, with the sender replaced."""

    @classmethod
    def setUpClass(cls):
        server.load_state()
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.RestaurantStudioHandler)
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def setUp(self):
        server._WA_SENDS.clear()
        self.sent = []
        self.answer = (True, "")
        p = mock.patch.object(whatsapp, "send_template", self.fake_send)
        p.start()
        self.addCleanup(p.stop)
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def fake_send(self, phone, url, values):
        self.sent.append((phone, url, values))
        return self.answer

    def call(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers={"Content-Type": "application/json"})
        try:
            r = self.opener.open(req)
            return r.status, json.loads(r.read())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read() or b"{}")

    def login(self, phone):
        status, _ = self.call("POST", "/api/auth/otp/verify", {"phone": phone, "otp": "1234"})
        self.assertEqual(status, 200)

    def send(self, **body):
        return self.call("POST", "/api/whatsapp/send", {"kind": "qr", "image": IMAGE, "name": "Spice Garden", **body})

    def logos_used(self):
        return len(self.call("GET", "/api/auth/me")[1]["usage"]["logo"])

    def test_needs_login(self):
        self.assertEqual(self.send()[0], 401)

    def test_bad_picture(self):
        self.login("9000000101")
        self.assertEqual(self.send(image="data:image/jpeg;base64,AAAA")[0], 400)

    def test_values_reach_the_template(self):
        self.login("9000000102")
        with mock.patch.dict(os.environ, {"WHATSAPP_BRAND": "Spice Co"}):
            status, res = self.send(to="+91 90000 00002", to_name="Rahul", link="https://x/m.html")
        self.assertEqual(status, 200, res)
        phone, url, values = self.sent[0]
        self.assertEqual(phone, "919000000002")
        self.assertIn("/wa-media/", url)
        self.assertEqual(values, {"name": "Rahul", "kind": "QR code", "brand": "Spice Co", "link": "https://x/m.html"})

    def test_failed_send_keeps_the_free_logo(self):
        self.login("9000000103")
        self.answer = (False, "HTTP 403 (Cloudflare ...) [sent with curl]: error code: 1010")
        with contextlib.redirect_stderr(io.StringIO()):
            status, _ = self.send(kind="logo", id="run-1")
        self.assertEqual(status, 502)
        self.assertEqual(self.logos_used(), 0)
        self.answer = (True, "")
        self.assertEqual(self.send(kind="logo", id="run-1")[0], 200)
        self.assertEqual(self.logos_used(), 1)
        # the free plan has 3 logos: the 2nd and 3rd are fine, a 4th needs premium
        self.assertEqual(self.send(kind="logo", id="run-2", name="Other Cafe")[0], 200)
        self.assertEqual(self.send(kind="logo", id="run-3", name="Third Cafe")[0], 200)
        self.assertEqual(self.logos_used(), 3)
        status, res = self.send(kind="logo", id="run-4", name="Fourth Cafe")
        self.assertEqual(status, 402)
        self.assertIn("3 logos", res.get("error", ""))

    def test_friendly_error_and_masked_log(self):
        self.login("9000000104")
        self.answer = (False, "HTTP 403 (Cloudflare ...) [sent with curl]: error code: 1010")
        log = io.StringIO()
        with contextlib.redirect_stderr(log):
            status, res = self.send(to="9876543210")
        self.assertEqual(status, 502)
        self.assertNotIn("detail", res)
        self.assertNotIn("HTTP", res["error"])
        self.assertIn("try again in a few minutes", res["error"])
        self.assertIn("+91 98•••••210", log.getvalue())
        self.assertNotIn("9876543210", log.getvalue())

    def test_timeout_says_whatsapp_is_slow(self):
        self.login("9000000105")
        self.answer = (False, "Could not reach the WhatsApp service (curl): curl: (28) Operation timed out")
        with contextlib.redirect_stderr(io.StringIO()):
            _, res = self.send()
        self.assertIn("slow", res["error"])

    def test_failed_tries_do_not_use_up_the_hourly_limit(self):
        self.login("9000000106")
        self.answer = (False, "HTTP 500: oops")
        with contextlib.redirect_stderr(io.StringIO()):
            for _ in range(12):
                self.assertEqual(self.send()[0], 502)
        self.answer = (True, "")
        codes = [self.send()[0] for _ in range(11)]
        self.assertEqual(codes, [200] * 10 + [429])

    def test_too_many_tries_are_stopped(self):
        self.login("9000000107")
        self.answer = (False, "HTTP 500: oops")
        with contextlib.redirect_stderr(io.StringIO()):
            codes = [self.send()[0] for _ in range(server.WA_TRIES_PER_HOUR + 1)]
        self.assertEqual(codes[-1], 429)
        self.assertEqual(set(codes[:-1]), {502})


class MaskTests(unittest.TestCase):
    def test_mask_phone(self):
        self.assertEqual(server.mask_phone("919876543210"), "+91 98•••••210")
        self.assertEqual(server.mask_phone("9876543210"), "98•••••210")
        self.assertNotIn("4321", server.mask_phone("+1 415 555 4321"))


if __name__ == "__main__":
    unittest.main()
