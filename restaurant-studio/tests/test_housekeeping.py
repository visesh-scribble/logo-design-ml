"""Tests for promises made in the privacy policy: temporary files go, private links stay out of the log, and Meta's test account works.

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v
"""
import io
import os
import sys
import tempfile
import time
import unittest
import uuid
from contextlib import redirect_stderr
from unittest import mock

os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-house-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import designs             # noqa: E402
import make_test_account   # noqa: E402
import server              # noqa: E402


class Housekeeping(unittest.TestCase):
    def setUp(self):
        server.load_state()

    def test_old_temporary_files_are_deleted_without_waiting_for_a_new_one(self):
        link = designs.save_file({"id": uuid.uuid4().hex, "type": "logo", "data": {"brand": {"name": "X"}}}, b"x", "png")
        ours = os.path.join(designs.FILES_DIR, link.rsplit("/", 1)[1])
        os.makedirs(server.WA_MEDIA_DIR, exist_ok=True)
        sent = os.path.join(server.WA_MEDIA_DIR, uuid.uuid4().hex + ".jpg")
        open(sent, "wb").close()
        server.delete_old_files()
        self.assertTrue(os.path.exists(ours) and os.path.exists(sent))
        for f, age in ((ours, designs.KEEP_SECONDS), (ours + ".json", designs.KEEP_SECONDS), (sent, server.WA_KEEP_SECONDS)):
            os.utime(f, (time.time() - age - 5,) * 2)
        server.delete_old_files()
        self.assertEqual([os.path.exists(f) for f in (ours, ours + ".json", sent)], [False] * 3)

    def test_private_links_are_not_written_to_the_log(self):
        h = server.RestaurantStudioHandler.__new__(server.RestaurantStudioHandler)
        h.client_address = ("127.0.0.1", 1)
        out = io.StringIO()
        with redirect_stderr(out):
            h.log_message('"%s" %s %s', "GET /design-file/abc-SECRET.png HTTP/1.1", "200", "-")
            h.log_message('"%s" %s %s', "GET /wa-media/SECRET.jpg HTTP/1.1", "200", "-")
            h.log_message('"%s" %s %s', "GET /oauth/authorize?state=SECRET HTTP/1.1", "200", "-")
            h.log_message('"%s" %s %s', "GET /api/status HTTP/1.1", "200", "-")
        self.assertNotIn("SECRET", out.getvalue())
        self.assertIn("GET /design-file/", out.getvalue())
        self.assertIn("GET /api/status HTTP/1.1", out.getvalue())

    def test_the_test_account(self):
        email, password = uuid.uuid4().hex + "@example.com", "a-long-password-1"
        make_test_account.make(server.STORE, email, password)
        owner, error, _ = server.email_login(email, password, False)
        self.assertFalse(error)
        self.assertTrue(server.owner_premium(owner))                       # reviewers never run into the free limit
        saved = server.STORE.list_designs(owner["id"])
        self.assertEqual(sorted(d["type"] for d in saved), ["logo", "menucard"])
        make_test_account.make(server.STORE, email, password)              # again: renewed, nothing doubled
        self.assertEqual(len(server.STORE.list_designs(owner["id"])), 2)
        with self.assertRaises(SystemExit):                                # someone else's account is never touched
            make_test_account.make(server.STORE, email, "another-password-1")


if __name__ == "__main__":
    unittest.main()
