"""Tests for table orders (build_order, resolve_menu and parse_price in server.py).

Run from the restaurant-studio folder:
    python -m unittest discover -s tests -v

Nothing leaves this computer: menus are put straight into the server's memory, no database is used.
"""
import os
import sys
import tempfile
import unittest

# Before importing the server: temporary data, no database (same setup as test_whatsapp.py)
os.environ.setdefault("DATA_DIR", tempfile.mkdtemp(prefix="gs-orders-test-"))
os.environ["MONGO_URL"] = ""
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
os.chdir(HERE)

import server      # noqa: E402


def menu(name, dishes):
    """A published menu with one section: dishes = [(name, price), ...]"""
    return {"brand": {"name": name}, "menu": {"currency": "Rs. ", "categories": [
        {"name": "Main Course", "items": [{"name": n, "price": p} for n, p in dishes]}]}}


class ParsePriceTests(unittest.TestCase):
    def test_reads_the_number_out_of_indian_price_text(self):
        for text, want in [("220", 220.0), ("Rs. 75", 75.0), ("180/-", 180.0), ("₹ 70", 70.0),
                           ("1,250", 1250.0), ("12.50", 12.5), (99, 99.0)]:
            with self.subTest(text=text):
                self.assertEqual(server.parse_price(text), want)

    def test_no_number_is_zero(self):
        for text in ["", None, "abc", "Market price"]:
            with self.subTest(text=text):
                self.assertEqual(server.parse_price(text), 0.0)


class OrderTests(unittest.TestCase):
    def setUp(self):
        # Two restaurants; Spice Garden published last, so it is the "latest menu"
        self.saved = (dict(server.PUBLISHED_BY_SLUG), server.PUBLISHED_MENU["data"], dict(server.MENU_OWNER))
        server.PUBLISHED_BY_SLUG.clear()
        server.MENU_OWNER.clear()
        server.PUBLISHED_BY_SLUG["cafe-mocha"] = menu("Cafe Mocha", [("Coffee", "120")])
        server.PUBLISHED_BY_SLUG["spice-garden"] = menu("Spice Garden", [("Paneer Tikka", "220"), ("Veg Manchurian", "180/-"),
                                                                          ("Butter Chicken", "")])
        server.PUBLISHED_MENU["data"] = server.PUBLISHED_BY_SLUG["spice-garden"]

    def tearDown(self):
        by_slug, latest, owners = self.saved
        server.PUBLISHED_BY_SLUG.clear(); server.PUBLISHED_BY_SLUG.update(by_slug)
        server.PUBLISHED_MENU["data"] = latest
        server.MENU_OWNER.clear(); server.MENU_OWNER.update(owners)

    def order(self, slug, *items):
        return server.build_order({"slug": slug, "table": "4", "items": [{"c": 0, "i": i, "qty": 1} for i in items]})

    def test_order_goes_to_its_own_restaurant(self):
        o = self.order("cafe-mocha", 0)
        self.assertEqual(o["slug"], "cafe-mocha")
        self.assertEqual(o["items"][0]["name"], "Coffee")

    def test_unknown_link_is_refused_not_given_to_the_latest_restaurant(self):
        with self.assertRaises(ValueError) as e:
            self.order("old-cafe", 0)
        self.assertIn("no longer available", str(e.exception))

    def test_m_html_still_orders_from_the_latest_menu(self):
        for slug in ["", "m"]:
            with self.subTest(slug=slug):
                self.assertEqual(self.order(slug, 0)["slug"], "spice-garden")

    def test_price_with_rupee_dash_is_charged(self):
        o = self.order("spice-garden", 0, 1)
        self.assertEqual(o["total"], 400.0)     # 220 + "180/-"

    def test_dish_without_a_price_is_refused(self):
        with self.assertRaises(ValueError) as e:
            self.order("spice-garden", 0, 2)
        self.assertIn("Butter Chicken has no price", str(e.exception))

    def test_unknown_link_menu_page_does_not_show_another_restaurant(self):
        self.assertEqual(server.resolve_menu("old-cafe"), (None, ""))
        self.assertIs(server.resolve_menu("cafe-mocha")[0], server.PUBLISHED_BY_SLUG["cafe-mocha"])


if __name__ == "__main__":
    unittest.main()
