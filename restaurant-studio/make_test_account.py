"""
Makes (or renews) the account Meta's reviewers use to try the Muse connection: email + password, no codes,
5 years of Premium so the free limit never stops a test, one sample logo and one sample menu card.

    python make_test_account.py reviewer@your-company.com          shows what would happen
    python make_test_account.py reviewer@your-company.com --yes    does it

It asks for the password (at least 8 characters). It uses the database in MONGO_URL; the first command says which one.
"""

import getpass
import os
import sys
from datetime import datetime, timedelta, timezone

import auth
import muse
import storage

YEARS = 5


def make(store, email, password):
    email = auth.normalize_email(email)
    error = auth.validate_signup(email, password)
    if error:
        raise SystemExit(error)
    owner = store.get_owner_by_email(email)
    if owner and not auth.check_password(password, owner["pw_hash"], owner["salt"]):
        raise SystemExit("This email already has an account with another password. Nothing was changed.")
    owner = store.get_owner(owner["id"] if owner else store.create_owner(email, *auth.hash_password(password)))
    store.set_owner_plan(owner["id"], (datetime.now(timezone.utc) + timedelta(days=365 * YEARS)).isoformat())
    if store.list_designs(owner["id"]):
        return
    # The samples are made by the same tools Muse uses, but without drawing a picture
    draw, muse.draw = muse.draw, lambda *a: None
    try:
        c = {"store": store, "owner": owner}
        logo = muse.create_logo_options(c, {"restaurant_name": "Sample Restaurant", "main_colour": "#15803d", "symbol": "leaf"})["structuredContent"]["design_id"]
        muse.update_logo(c, {"design_id": logo, "choice": 1})
        muse.create_menu_card(c, {"logo_design_id": logo, "design": "minimal_bistro", "sections": [
            {"name": "Drinks", "dishes": [{"name": "Tea", "price": "15", "diet": "veg"}, {"name": "Coffee", "price": "20", "diet": "veg"}]},
            {"name": "Meals", "dishes": [{"name": "Masala Dosa", "price": "60", "diet": "veg"}, {"name": "Chicken Curry", "price": "160", "diet": "non_veg"}]}]})
    finally:
        muse.draw = draw


if __name__ == "__main__":
    emails = [a for a in sys.argv[1:] if not a.startswith("-")]
    if len(emails) != 1:
        raise SystemExit(__doc__)
    storage.load_env_file()
    where = "the MongoDB database in MONGO_URL" if os.environ.get("MONGO_URL", "").strip() else "the local file on this computer"
    if "--yes" not in sys.argv:              # nothing is connected to or changed before this
        raise SystemExit(f"Would make or renew the test account {emails[0]} in {where}. Add --yes to do it.")
    make(storage.get_store(), emails[0], getpass.getpass("Password for the test account: "))
    print("Done. Give the email and password to Meta only in the submission form.")
