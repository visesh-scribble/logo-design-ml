"""
Builds loadtest/data/state.json: 20 fake restaurants (loadtest-1 ... loadtest-20) for the load test.

    python make_test_data.py

The menus have no owner, so ordering works without logins or Premium. Running it again starts
over: any orders from an earlier test run are wiped. The app's real data is never touched.
"""

import json
import os

RESTAURANTS = 20
HERE = os.path.dirname(os.path.abspath(__file__))
DATA_FILE = os.path.join(HERE, "data", "state.json")

CATEGORIES = {
    "Starters": [("Paneer Tikka", "180"), ("Veg Spring Roll", "120"), ("Chicken 65", "210")],
    "Mains": [("Dal Tadka", "150"), ("Butter Chicken", "260"), ("Veg Biryani", "190"), ("Masala Dosa", "90")],
    "Drinks": [("Masala Chai", "30"), ("Fresh Lime Soda", "60"), ("Mango Lassi", "80")],
}


def menu(n):
    return {
        "brand": {"name": f"Loadtest {n}", "tagline": "Test restaurant", "cuisine": "veg", "icon": "leaf",
                  "primaryColor": "#16a34a", "bgColor": "#052e16", "accentColor": "#f0fdf4"},
        "menu": {
            "currency": "₹",
            "ordering": True,
            "categories": [
                {"name": cat, "items": [{"name": name, "price": price, "dietary": []} for name, price in items]}
                for cat, items in CATEGORIES.items()
            ],
        },
    }


def main():
    menus = {f"loadtest-{n}": menu(n) for n in range(1, RESTAURANTS + 1)}
    state = {"latest": menus["loadtest-1"], "menus": menus, "orders": [], "menu_owner": {},
             "owners": {}, "sessions": {}, "designs": {}, "grants": {}, "tokens": {}, "payments": {}}
    os.makedirs(os.path.dirname(DATA_FILE), exist_ok=True)
    with open(DATA_FILE, "w", encoding="utf-8") as f:
        json.dump(state, f)
    print(f"Wrote {RESTAURANTS} test restaurants to {DATA_FILE}")


if __name__ == "__main__":
    main()
