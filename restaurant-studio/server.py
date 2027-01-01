#!/usr/bin/env python3
"""
GourmetStudio Pro - Restaurant Brand & Menu Board Generator Server
A professional full-stack suite for generating restaurant logos and digital/print menu boards.
"""

import os
import sys
import json
import mimetypes
import urllib.parse
from http.server import HTTPServer, SimpleHTTPRequestHandler
import socketserver
import csv
import io
import socket
import threading
import time
import re
import base64
import secrets

import designs
import ml
import muse
import payments
import whatsapp
from datetime import datetime, timedelta, timezone
from storage import get_store, now_iso
import auth
import oauth

# Menu published for the QR code / phone page (kept in memory while the server runs)
PUBLISHED_MENU = {"data": None}
# Every published menu by its link name, e.g. "spice-garden" -> served at /spice-garden
# (one shared page, m.html, loads the menu for that name; old /spice-garden.html links redirect)
PUBLISHED_BY_SLUG = {}
# App pages, folders and routes a menu link must never take over
RESERVED_PAGES = {"index", "m", "orders", "api", "assets", "icons", "wa-media", "offline", "render", "design-file", "oauth", "mcp",
                  "privacy", "terms", "muse-guide"}


def slugify(name):
    """'Spice Garden & Co.' -> 'spice-garden-co'. Falls back to 'menu' for names with no latin letters."""
    out, dash = [], False
    for ch in str(name).lower():
        if ch.isascii() and ch.isalnum():
            out.append(ch)
            dash = False
        elif not dash and out:
            out.append("-")
            dash = True
    slug = "".join(out).strip("-")[:60] or "menu"
    return slug + "-menu" if slug in RESERVED_PAGES else slug

# Orders placed from the phone menu (kept in memory while the server runs)
ORDERS = []
ORDERS_LOCK = threading.Lock()


LATEST_MENU_SLUGS = ("", "m")   # m.html (no link name) shows the latest published menu
MENU_GONE = "This menu is no longer available. Please scan the QR code again."


def parse_price(p):
    """The first number in a price: "Rs. 75" -> 75.0, "180/-" -> 180.0, "1,250" -> 1250.0; no number -> 0.0."""
    m = re.search(r"\d+(?:\.\d+)?", str(p if p is not None else "").replace(",", ""))
    return float(m.group()) if m else 0.0


def resolve_menu(slug):
    """(published menu, its slug) for a page name, or (None, "") if no menu has that name.
    Only m.html (no name) falls back to the latest published menu: an unknown name must never
    reach another restaurant's menu or kitchen."""
    slug = str(slug or "")
    if slug in PUBLISHED_BY_SLUG:
        return PUBLISHED_BY_SLUG[slug], slug
    if slug not in LATEST_MENU_SLUGS:
        return None, ""
    data = PUBLISHED_MENU["data"]
    return data, slugify((data or {}).get("brand", {}).get("name", "")) if data else ""


def build_order(payload):
    """Validates a cart against the published menu and recomputes prices server-side."""
    published, slug = resolve_menu(payload.get("slug", ""))
    if not published:
        raise ValueError(MENU_GONE)
    cats = published.get("menu", {}).get("categories", [])
    lines = []
    for entry in (payload.get("items") or [])[:MAX_CART_LINES]:
        c, i, qty = int(entry.get("c", -1)), int(entry.get("i", -1)), int(entry.get("qty", 0))
        if qty <= 0 or qty > 99:
            continue
        if not (0 <= c < len(cats)) or not (0 <= i < len(cats[c].get("items", []))):
            raise ValueError("The menu has changed. Please refresh the page and try again.")
        item = cats[c]["items"][i]
        if item.get("available") is False:
            raise ValueError(f"{item.get('name', 'A dish')} is not available right now. Please remove it from your cart.")
        price = parse_price(item.get("price", 0))
        if price <= 0:
            raise ValueError(f"{item.get('name', 'A dish')} has no price yet. Please ask the staff, or remove it from your cart.")
        lines.append({"name": item.get("name", ""), "qty": qty, "price": price, "subtotal": round(price * qty, 2)})
    if not lines:
        raise ValueError("Your cart is empty")
    # Online ordering is a premium feature: stops working when the owner's plan runs out
    owner_id = MENU_OWNER.get(slug)
    if owner_id and not owner_premium(STORE.get_owner(owner_id)):
        raise ValueError("Online ordering is not active for this restaurant. Please order at the counter.")
    table = str(payload.get("table", "")).strip()[:20]
    if not table:
        raise ValueError("Please enter your table number")
    return {
        "slug": slug,
        "table": table,
        "name": str(payload.get("name", "")).strip()[:40],
        "note": str(payload.get("note", "")).strip()[:200],
        "items": lines,
        "total": round(sum(l["subtotal"] for l in lines), 2),
        "currency": published.get("menu", {}).get("currency", ""),
        "status": "new",
        "time": time.strftime("%H:%M"),
    }


# Menus and orders live in MongoDB when MONGO_URL is set, else in data/state.json (see storage.py).
# The dictionaries above are a fast in-memory copy; every change is written to the store first.
STORE = None
MENU_OWNER = {}          # slug -> owner id (menus published before logins existed have no owner yet)
PUBLISH_LOCK = threading.Lock()


def load_state():
    global STORE
    STORE = get_store()
    latest, menus, orders = STORE.load()
    PUBLISHED_MENU["data"] = latest
    PUBLISHED_BY_SLUG.update(menus)
    ORDERS.extend(orders)
    MENU_OWNER.update(STORE.menu_owners())
    print(f" Storage: {STORE.name}")
    print(f" Loaded {len(PUBLISHED_BY_SLUG)} published menu(s) and {len(ORDERS)} order(s)")


def owner_slugs(owner_id):
    return {slug for slug, oid in MENU_OWNER.items() if oid == owner_id}


def slug_taken(slug):
    """True when an online menu (anyone's, including your own other branch) or an app page already uses this link."""
    return (slug in MENU_OWNER or slug in PUBLISHED_BY_SLUG or slug in RESERVED_PAGES
            or os.path.exists(os.path.join(PUBLIC_DIR, slug + ".html"))
            or os.path.exists(os.path.join(PUBLIC_DIR, slug)))


def suggest_slug(base):
    """base, or base-2, base-3... — the first link nobody uses yet."""
    slug, n = base, 1
    while slug_taken(slug):
        n += 1
        slug = f"{base}-{n}"
    return slug


# Premium plan (₹100/month): needed for more than FREE_DISH_LIMIT dishes online, and for online ordering
FREE_DISH_LIMIT = 20
PLAN_DAYS = 30
# Every account (one email or phone number) has one online menu, on every plan
MENUS_PER_ACCOUNT = 1
# Free plan: 3 logos, 3 menu cards (each tied to a restaurant name), 3 menu photo readings
FREE_LIMITS = {"logo": 3, "menucard": 3, "onlinemenu": MENUS_PER_ACCOUNT, "ocr": 3}


def owner_usage(owner):
    """Free-plan counters per account. logo / menucard: [{id, name}] — id is the studio trip that made it.
    Older entries were plain restaurant names: they still count as used."""
    u = dict((owner or {}).get("usage") or {})
    made = lambda lst: [e if isinstance(e, dict) else {"id": "", "name": str(e)} for e in (lst or [])]
    return {"logo": made(u.get("logo")), "menucard": made(u.get("menucard")), "ocr": int(u.get("ocr") or 0)}


def demo_premium_on():
    """DEMO_PREMIUM=1: "Activate premium" works without paying. For testing only, never on the live site."""
    return os.environ.get("DEMO_PREMIUM", "").strip() == "1"


def owner_premium(owner):
    until = (owner or {}).get("plan_until") or ""
    return bool(until) and until > datetime.now(timezone.utc).isoformat()


PLAN_LOCK = threading.Lock()


def extend_plan(owner_id):
    """PLAN_DAYS more Premium: from today, or from the end of the time still left."""
    with PLAN_LOCK:
        owner = STORE.get_owner(owner_id)
        if not owner:
            return
        now = datetime.now(timezone.utc)
        start = max(now, datetime.fromisoformat(owner["plan_until"])) if owner_premium(owner) else now
        STORE.set_owner_plan(owner_id, (start + timedelta(days=PLAN_DAYS)).isoformat())


def credit_payment(order_id, payment_id):
    """A Razorpay payment for a Premium order went through: adds PLAN_DAYS, once per order however often it is
    confirmed (browser and webhook). Returns the order's owner id, or None when the order isn't ours."""
    pay = STORE.get_payment(order_id)
    if not pay:
        return None
    if STORE.mark_payment_paid(order_id, payment_id):
        extend_plan(pay["owner_id"])
        print(f" Premium paid: order {order_id}, payment {payment_id}")
    return pay["owner_id"]


def claim_made(owner, kind, name, run, check_only=False):
    """Free plan: FREE_LIMITS logos / menu cards per account (3 each). The same studio trip (run id) may download,
    send and edit it again. Returns None when allowed, else the 402 'premium needed' answer.
    check_only: only ask whether it is allowed, without using up a free one (WhatsApp checks first,
    then claims once the message has really gone out)."""
    if owner_premium(owner):
        return None
    name = str(name or "").strip()[:120] or "Restaurant"
    run = str(run or "").strip()[:64]
    with PUBLISH_LOCK:
        owner = STORE.get_owner(owner["id"])
        usage = owner_usage(owner)
        if kind == "menucard" and run.startswith("edit-") and run[5:] in owner_slugs(owner["id"]):
            return None      # their own published menu: not a new menu card
        if run and any(e["id"] == run for e in usage[kind]):
            return None
        if len(usage[kind]) >= FREE_LIMITS[kind]:
            return {"success": False, "premium_required": True, "reasons": [kind], "used": [e["name"] for e in usage[kind]],
                    "error": "The free plan includes %d %s." % (FREE_LIMITS[kind], "logos" if kind == "logo" else "menu cards")}
        if check_only:
            return None
        usage[kind].append({"id": run, "name": name})
        STORE.set_owner_usage(owner["id"], usage)
    return None


def free_left(owner, kind):
    """How many new logos / menu cards the free plan still allows; None with Premium."""
    owner = STORE.get_owner(owner["id"])
    return None if owner_premium(owner) else max(0, FREE_LIMITS[kind] - len(owner_usage(owner)[kind]))


# WhatsApp sending: pictures are kept for a day in data/wa-media so WhatsApp can fetch them by link
WA_MEDIA_DIR = os.path.join(os.environ.get("DATA_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"), "wa-media")
WA_MAX_BYTES = 5 * 1024 * 1024        # WhatsApp's image limit
WA_KEEP_SECONDS = 24 * 3600
WA_SENDS_PER_HOUR = 10               # messages that went out
WA_TRIES_PER_HOUR = 30               # all tries, failed ones too, so nobody can hammer the CRM
_WA_SENDS = {}                       # owner id -> [(time, sent?)]
_WA_LOCK = threading.Lock()


def wa_can_send(owner_id):
    now = time.time()
    with _WA_LOCK:
        recent = [(t, sent) for t, sent in _WA_SENDS.get(owner_id, []) if now - t < 3600]
        _WA_SENDS[owner_id] = recent
        return sum(1 for _, sent in recent if sent) < WA_SENDS_PER_HOUR and len(recent) < WA_TRIES_PER_HOUR


def wa_note_send(owner_id, sent):
    with _WA_LOCK:
        _WA_SENDS.setdefault(owner_id, []).append((time.time(), bool(sent)))


# Request size limits: anything bigger is refused (413) before it is read into memory
SMALL_BODY = 64 * 1024               # orders, logins, status changes: tiny JSON
MCP_BODY = 512 * 1024                # one message from Muse: at most a 200-dish menu
TEXT_BODY = 2 * 1024 * 1024          # pasted / uploaded menu text, menu tagging
MENU_BODY = 8 * 1024 * 1024          # publishing a menu (may carry an uploaded logo picture)
MAX_CART_LINES = 100

# Request count limits: (bucket, max requests, window seconds). Kept in memory, reset when the server restarts.
RATE_LIMITS = {
    "order_min":  (5, 60),           # one phone: 5 orders a minute ...
    "order_hour": (20, 3600),        # ... and 20 an hour
    "order_shop": (60, 60),          # one restaurant: 60 orders a minute, even if the sender keeps changing address
    "login":      (20, 15 * 60),     # logins / signups / codes from one address
    "heavy":      (30, 60),          # menu reading and ML: costly for the server
    "token":      (1200, 60),        # Muse's servers swapping codes for tokens: many owners behind one address
    "mcp":        (40, 60),          # one owner's requests through Muse (counted per owner, not per address)
    "pay":        (10, 60),          # starting / confirming a Premium payment (each start calls Razorpay)
    "post":       (120, 60),         # every other POST
}
_HITS = {}                           # (bucket, key) -> [times]
_HITS_LOCK = threading.Lock()
_HITS_SWEPT = [0.0]


def allow(bucket, key):
    """True and counts the request when `key` is still under the bucket's limit, else False."""
    limit, window = RATE_LIMITS[bucket]
    now = time.time()
    with _HITS_LOCK:
        if now - _HITS_SWEPT[0] > 300:        # every few minutes drop addresses that went quiet, so memory stays small
            longest = max(w for _, w in RATE_LIMITS.values())
            for k in [k for k, times in _HITS.items() if not times or now - times[-1] > longest]:
                del _HITS[k]
            _HITS_SWEPT[0] = now
        times = [t for t in _HITS.get((bucket, key), []) if now - t < window]
        if len(times) >= limit:
            _HITS[(bucket, key)] = times
            return False
        times.append(now)
        _HITS[(bucket, key)] = times
        return True


def client_ip(handler):
    """The sender's address. Behind Render's proxy (or TRUST_PROXY=1) that is the first X-Forwarded-For entry."""
    if os.environ.get("RENDER") or os.environ.get("TRUST_PROXY") == "1":
        forwarded = (handler.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
        if forwarded:
            return forwarded[:64]
    return handler.client_address[0]


def mask_phone(phone):
    """For logs: +91 98•••••210 (country code, first two and last three digits)."""
    d = "".join(ch for ch in str(phone) if ch.isdigit())
    if len(d) < 8:
        return "+" + "•" * len(d)
    cc, rest = (d[:-10], d[-10:]) if len(d) > 10 else ("", d)
    return ("+" + cc + " " if cc else "") + rest[:2] + "•" * (len(rest) - 5) + rest[-3:]


def wa_clean_old_media():
    try:
        for f in os.listdir(WA_MEDIA_DIR):
            p = os.path.join(WA_MEDIA_DIR, f)
            if time.time() - os.path.getmtime(p) > WA_KEEP_SECONDS:
                os.remove(p)
    except OSError:
        pass


def delete_old_files():
    """Temporary pictures: download links after an hour, WhatsApp pictures after a day."""
    designs.delete_old_files()
    wa_clean_old_media()


def keep_deleting_old_files():
    while True:
        delete_old_files()
        time.sleep(600)


def dish_count(data):
    return sum(len(c.get("items") or []) for c in ((data or {}).get("menu") or {}).get("categories") or [])


def online_menus(owner):
    """{link name: menu} of this owner's live online menus (one per account; older accounts may have more)."""
    return {s: PUBLISHED_BY_SLUG[s] for s in sorted(owner_slugs(owner["id"])) if s in PUBLISHED_BY_SLUG}


MAX_SPECIALS = 3         # Today's Special: dishes an owner can highlight at the top of their online menu


def mark_specials(data, chosen):
    """Marks exactly the dishes at these (section, dish) positions as today's specials."""
    for c, cat in enumerate(data["menu"]["categories"]):
        for i, item in enumerate(cat.get("items") or []):
            if (c, i) in chosen:
                item["special"] = True
            else:
                item.pop("special", None)


def set_specials(data, picks):
    """The owner's choice of today's specials: picks = [{c, i, name}], [] clears them. ValueError (and no change) if it can't be used.
    The name is checked too: if the menu was changed in the meantime, the position may be another dish by now."""
    if not isinstance(picks, list):
        raise ValueError("Please choose the dishes again.")
    cats, chosen = data["menu"]["categories"], set()
    for p in picks:
        try:
            c, i = int(p["c"]), int(p["i"])
            if c < 0 or i < 0 or cats[c]["items"][i].get("name") != p["name"]:
                raise IndexError
        except (KeyError, IndexError, TypeError, ValueError):
            raise ValueError("The menu has changed. Please reload.")
        chosen.add((c, i))
    if len(chosen) > MAX_SPECIALS:
        raise ValueError(f"Choose up to {MAX_SPECIALS} dishes.")
    mark_specials(data, chosen)


def keep_specials(live, data):
    """Before a live menu is replaced: its specials stay as they are now, because the new version may come from an older draft
    (or from Muse, which doesn't know about them). Dishes that are new or renamed keep the mark they came with."""
    def dishes(menu):
        seen = {}
        for c, cat in enumerate((menu.get("menu") or {}).get("categories") or []):
            for i, item in enumerate(cat.get("items") or []):
                name = (cat.get("name"), item.get("name"))
                seen[name] = seen.get(name, 0) + 1             # two dishes with the same name: 1st, 2nd
                yield (*name, seen[name]), (c, i), bool(item.get("special"))
    now = {key: special for key, _, special in dishes(live)}
    new = list(dishes(data))
    chosen = [pos for key, pos, _ in new if now.get(key)] + [pos for key, pos, special in new if key not in now and special]
    if new:
        mark_specials(data, set(chosen[:MAX_SPECIALS]))


def publish_menu(owner, data, design_id=""):
    """Puts a menu online, for the website and for Muse. Returns (HTTP status, answer); the answer has the slug, not the full link.
    data: brand, menu, selectedLogo and, for the website, slug (the live menu being edited) or link (the link chosen for a new one).
    design_id: Muse's menu card. It may only replace the online menu that came from the same card."""
    with PUBLISH_LOCK:
        mine = owner_slugs(owner["id"])
        name_of = lambda slug: ((PUBLISHED_BY_SLUG.get(slug) or {}).get("brand") or {}).get("name", slug)
        keep = str(data.pop("slug", "") or "")
        wanted = str(data.pop("link", "") or "")
        if design_id:
            keep = next((s for s in sorted(mine) if (PUBLISHED_BY_SLUG.get(s) or {}).get("design_id") == design_id), "")
            data["design_id"] = design_id
        # One online menu per account, Premium too: updating it is fine, a 2nd new link is refused
        if keep not in mine and len(mine) >= MENUS_PER_ACCOUNT:
            name = name_of(sorted(mine)[0])
            return 409, {"success": False, "one_menu": True, "menu": name,
                         "error": f"Your account already has its online menu ({name}). One account has one online menu: "
                                  "open Your online menus and choose Edit menu to change it."}
        # Free plan: up to FREE_DISH_LIMIT dishes and a view-only menu. More needs premium (402 = payment required).
        if not owner_premium(owner):
            n = dish_count(data)
            reasons = []
            if n > FREE_DISH_LIMIT:
                reasons.append("dishes")
            if ((data.get("menu") or {}).get("ordering")) is not False:   # the phone menu treats a missing flag as ordering on
                reasons.append("ordering")
            if reasons:
                return 402, {"success": False, "premium_required": True, "reasons": reasons, "dishes": n, "used": [name_of(s) for s in sorted(mine)],
                             "limit": FREE_DISH_LIMIT, "error": "Premium plan needed to publish this menu."}
        if keep in mine:
            slug = keep                      # editing a menu they already published: its link (and printed QR codes) stay the same
            keep_specials(PUBLISHED_BY_SLUG.get(slug) or {}, data)
        else:
            # A new menu gets the link the owner chose (or its name). Never reuse a link that is
            # already in use, not even the owner's own other branch, so nothing is overwritten.
            slug = slugify(wanted or (data.get("brand") or {}).get("name", ""))
            if slug_taken(slug):
                return 409, {"success": False, "link_taken": True, "link": slug, "suggestion": suggest_slug(slug),
                             "error": f"The link '{slug}' is already used by another menu."}
        STORE.save_menu(slug, data, owner["id"])
        MENU_OWNER[slug] = owner["id"]
        PUBLISHED_MENU["data"] = data
        PUBLISHED_BY_SLUG[slug] = data
    return 200, {"success": True, "slug": slug}


def email_login(email, password, signup):
    """(owner, "", 200), or (None, what went wrong, HTTP status). Used by the website and by "Connect D Menu"."""
    email, password = auth.normalize_email(email), str(password or "")
    if signup:
        problem = auth.validate_signup(email, password)
        if problem:
            return None, problem, 400
        try:
            return STORE.get_owner(STORE.create_owner(email, *auth.hash_password(password))), "", 200
        except ValueError:
            return None, "An account with this email already exists. Please log in.", 409
    if auth.too_many_fails(email):
        return None, "Too many attempts. Please wait 15 minutes and try again.", 429
    owner = STORE.get_owner_by_email(email)
    if not owner or not auth.check_password(password, owner["pw_hash"], owner["salt"]):
        auth.record_fail(email)
        return None, "Wrong email or password.", 401
    auth.clear_fails(email)
    return owner, "", 200


def owner_info(handler, owner):
    base = public_base_url(handler)
    rests = [{"slug": s, "name": ((PUBLISHED_BY_SLUG.get(s) or {}).get("brand") or {}).get("name", s), "url": f"{base}/{s}"}
             for s in sorted(owner_slugs(owner["id"]))]
    phone = owner.get("phone") or ""
    email = owner.get("email") or ""
    return {"email": email, "phone": phone, "label": auth.pretty_phone(phone) if phone else email, "restaurants": rests,
            "premium": owner_premium(owner), "plan_until": owner.get("plan_until") or "",
            "usage": {**owner_usage(owner), "onlinemenu": [{"id": r["slug"], "name": r["name"]} for r in rests]}, "limits": FREE_LIMITS}


def public_base_url(handler):
    """The address phones should use: PUBLIC_URL if set, else the host the browser used (cloud), else the LAN IP (local)."""
    configured = os.environ.get("PUBLIC_URL", "").strip().rstrip("/")
    if configured:
        return configured
    host = (handler.headers.get("X-Forwarded-Host") or handler.headers.get("Host") or "").split(",")[0].strip()
    hostname = host.rsplit(":", 1)[0] if not host.startswith("[") else host
    if host and hostname not in ("localhost", "127.0.0.1", "[::1]"):
        proto = (handler.headers.get("X-Forwarded-Proto") or "http").split(",")[0].strip()
        return f"{proto}://{host}"
    return f"http://{get_lan_ip()}:{handler.server.server_address[1]}"


def get_lan_ip():
    """Best-guess Wi-Fi/LAN address of this computer, so phones on the same network can reach it."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))  # UDP connect sends no packets; it just picks the outgoing interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()

# Optional pandas / openpyxl import with fallback
try:
    import pandas as pd
    HAS_PANDAS = True
except ImportError:
    HAS_PANDAS = False

PORT = 8080
PUBLIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "public")
SAMPLES_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "samples")

# Installable-app files: Python does not know .webmanifest, and Windows can map .js wrongly
mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("text/javascript", ".js")

class RestaurantStudioHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC_DIR, **kwargs)

    def end_headers(self):
        # Pages are always re-checked so visitors get the newest build right after an update.
        # Built JS/CSS in /assets/ have a content hash in the name, so they can be cached for good.
        p = urllib.parse.urlparse(self.path).path
        if p.startswith("/assets/"):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        elif p in oauth.PATHS or p == "/mcp":
            self.send_header("Cache-Control", "no-store")
        elif p.startswith(designs.LINK):
            self.send_header("Cache-Control", "private, no-store")      # private files: never kept by anyone in between
        elif not p.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        # Private links and login details stay out of the log
        hide = lambda a: re.sub(r"(/(?:design-file|wa-media)/|/oauth/authorize\?)[^ ]+", r"\1...", a) if isinstance(a, str) else a
        super().log_message(format, *[hide(a) for a in args])

    def send_menu_page(self):
        """The one phone menu page (m.html), shared by every restaurant's link."""
        with open(os.path.join(PUBLIC_DIR, "m.html"), "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        path = url.path

        if path == "/api/status":
            self.send_json_response({"status": "online", "pandas_available": HAS_PANDAS, "port": PORT,
                                     "phone_login": auth.phone_login_on(), "demo_premium": demo_premium_on(),
                                     "payments": payments.enabled()})
            return

        if path == "/api/published-menu":
            slug = urllib.parse.parse_qs(url.query).get("slug", [""])[0]
            data, _ = resolve_menu(slug)
            if data:
                self.send_json_response({"success": True, "data": {k: v for k, v in data.items() if k != "design_id"}})
            elif slug not in LATEST_MENU_SLUGS:
                self.send_json_response({"success": False, "error": MENU_GONE}, status=404)
            else:
                self.send_json_response({"success": False, "error": "No menu published yet"}, status=404)
            return

        # Link picker: is this online menu link free? -> { link (cleaned), available, suggestion }
        if path == "/api/link-check":
            if not self.require_owner():
                return
            clean = slugify(urllib.parse.parse_qs(url.query).get("link", [""])[0])
            self.send_json_response({"success": True, "link": clean, "available": not slug_taken(clean), "suggestion": suggest_slug(clean)})
            return

        if path == "/api/auth/me":
            owner = self.require_owner()
            if owner:
                self.send_json_response({"success": True, **owner_info(self, owner)})
            return

        # Kitchen screen: only the logged-in owner's restaurants
        if path == "/api/orders":
            owner = self.require_owner()
            if not owner:
                return
            mine = owner_slugs(owner["id"])
            with ORDERS_LOCK:
                orders = [o for o in reversed(ORDERS) if o.get("slug") in mine]
            self.send_json_response({"success": True, "orders": orders})
            return

        # Customer's phone follows its order: status only, no names, tables or dishes
        if path.startswith("/api/orders/"):
            try:
                order_id = int(path.split("/")[3])
            except ValueError:
                order_id = -1
            with ORDERS_LOCK:
                order = next((o for o in ORDERS if o["id"] == order_id), None)
            if order:
                self.send_json_response({"success": True, "order": {"id": order["id"], "status": order["status"]}})
            else:
                self.send_json_response({"success": False, "error": "Order not found"}, status=404)
            return

        if path == "/mcp" and oauth.client():
            self.send_mcp(405, None, Allow="POST")
            return

        # "Connect D Menu" for Muse (oauth.py)
        if path == "/oauth/authorize" and oauth.client():
            self.handle_authorize(url.query)
            return
        if path.startswith("/.well-known/oauth-") and oauth.client():
            base = public_base_url(self)
            if path == "/.well-known/oauth-authorization-server":
                self.send_json_response(oauth.server_info(base))
                return
            if path in ("/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"):
                self.send_json_response(oauth.resource_info(base))
                return

        # Privacy pop-up: which apps are connected to this account, and the designs saved through them
        if path == "/api/connections":
            owner = self.require_owner()
            if owner:
                self.send_json_response({"success": True, "has_password": bool(owner.get("pw_hash")), "connections": [
                    {"id": g["id"], "name": g["name"], "since": g["created_at"], "can_change": oauth.WRITE in g["scope"].split()}
                    for g in STORE.list_grants(owner["id"])], "designs": [
                    {"id": d["id"], "type": d["type"], "name": d["data"]["brand"]["name"], "changed": d["updated_at"]}
                    for d in STORE.list_designs(owner["id"])]})
            return

        if path == "/api/samples":
            samples = self.get_available_samples()
            self.send_json_response({"samples": samples})
            return

        if path.startswith("/api/sample/"):
            sample_id = path.replace("/api/sample/", "")
            sample_data = self.get_sample_data(sample_id)
            if sample_data:
                self.send_json_response({"success": True, "data": sample_data})
            else:
                self.send_json_response({"success": False, "error": "Sample not found"}, status=404)
            return

        # Pictures waiting to be fetched by WhatsApp (random names, kept for a day)
        if path.startswith("/wa-media/"):
            name = path[len("/wa-media/"):]
            file = os.path.join(WA_MEDIA_DIR, name)
            if not re.fullmatch(r"[A-Za-z0-9_-]{16,64}\.jpg", name) or not os.path.isfile(file):
                self.send_error(404)
                return
            with open(file, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        # A finished logo / menu card behind its private link (works for an hour)
        if path.startswith(designs.LINK):
            found = designs.open_file(path[len(designs.LINK):])
            if not found:
                self.send_error(404)
                return
            content, kind, file_name = found
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(content)))
            self.send_header("Content-Disposition", f'inline; filename="{file_name}"')
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Robots-Tag", "noindex")
            self.end_headers()
            self.wfile.write(content)
            return

        # /privacy, /terms and /muse-guide -> public/privacy.html, terms.html and muse-guide.html
        if path.rstrip("/") in ("/privacy", "/terms", "/muse-guide"):
            self.path = path.rstrip("/") + ".html"
            return super().do_GET()

        # /<hotel-name> (or /<hotel-name>/) -> the shared phone menu page; it loads that menu by name
        name = urllib.parse.unquote(path.strip("/"))
        if name and "/" not in name and "." not in name and name in PUBLISHED_BY_SLUG \
                and name not in RESERVED_PAGES and not os.path.exists(os.path.join(PUBLIC_DIR, name)):
            self.send_menu_page()
            return

        # Old links /<hotel-name>.html (printed QR codes) -> permanent redirect to /<hotel-name>
        if path.endswith(".html"):
            slug = urllib.parse.unquote(path[1:-5])
            if slug in PUBLISHED_BY_SLUG and not os.path.exists(os.path.join(PUBLIC_DIR, slug + ".html")):
                self.send_response(301)
                self.send_header("Location", "/" + urllib.parse.quote(slug) + ("?" + url.query if url.query else ""))
                self.send_header("Content-Length", "0")
                self.end_headers()
                return

        # Serve static files from PUBLIC_DIR
        return super().do_GET()

    def do_POST(self):
        url = urllib.parse.urlparse(self.path)
        path = url.path

        if not self.check_rate(path):
            return

        if path in oauth.PATHS and oauth.client():
            self.handle_oauth_post(path)
            return

        if path == "/mcp" and oauth.client():
            self.handle_mcp()
            return

        if path == "/api/connections/remove":
            body = self.read_json(SMALL_BODY)
            owner = self.require_owner() if body is not None else None
            if owner:
                if STORE.delete_grant(str(body.get("id", "")), owner["id"]):
                    self.send_json_response({"success": True})
                else:
                    self.send_json_response({"success": False, "error": "This app is already disconnected."}, status=404)
            return

        if path == "/api/designs/delete":
            body = self.read_json(SMALL_BODY)
            owner = self.require_owner() if body is not None else None
            if owner:
                design_id = str(body.get("id", ""))
                if STORE.delete_design(design_id, owner["id"]):
                    designs.delete_files(design_id)
                    self.send_json_response({"success": True})
                else:
                    self.send_json_response({"success": False, "error": "This design is already deleted."}, status=404)
            return

        if path == "/api/account/delete":
            self.handle_delete_account()
            return

        if path in ("/api/auth/signup", "/api/auth/login"):
            self.handle_login(signup=path.endswith("signup"))
            return

        if path in ("/api/auth/otp/send", "/api/auth/otp/verify"):
            self.handle_otp(verify=path.endswith("verify"))
            return

        # DEMO (needs DEMO_PREMIUM=1): turns the premium plan on for PLAN_DAYS without taking money.
        # Real payments go through Razorpay below (payments.py).
        if path == "/api/plan/activate":
            owner = self.require_owner()
            if not owner:
                return
            if not demo_premium_on():
                self.send_json_response({"success": False, "error": "Premium can't be bought here yet."}, status=503)
                return
            extend_plan(owner["id"])
            self.send_json_response({"success": True, **owner_info(self, STORE.get_owner(owner["id"]))})
            return

        # Razorpay, step 1: a ₹100 order for this owner. The price is fixed here; the browser never sends an amount.
        if path == "/api/plan/order":
            self.handle_plan_order()
            return

        # Razorpay, step 3: Checkout's signed answer from the browser -> Premium on
        if path == "/api/plan/verify":
            self.handle_plan_verify()
            return

        # Razorpay, step 4: Razorpay's own server tells us about the payment (no login; signed with the webhook secret)
        if path == "/api/razorpay/webhook":
            self.handle_razorpay_webhook()
            return

        # Free-plan counter: called before a logo / menu card download and before a menu photo is read.
        # { kind: "logo"|"menucard"|"ocr", name?, undo? } -> success, or 402 when the free plan is used up.
        if path == "/api/usage/claim":
            body = self.read_json(SMALL_BODY, empty_ok=True)
            if body is None:
                return
            owner = self.require_owner()
            if not owner:
                return
            kind = str(body.get("kind", ""))
            if kind not in ("logo", "menucard", "ocr"):
                self.send_json_response({"success": False, "error": "Unknown kind"}, status=400)
                return
            if owner_premium(owner):
                self.send_json_response({"success": True, "premium": True})
                return
            if kind != "ocr":
                refusal = claim_made(owner, kind, body.get("name"), body.get("id"))
                if refusal:
                    self.send_json_response(refusal, status=402)
                else:
                    self.send_json_response({"success": True})
                return
            with PUBLISH_LOCK:
                owner = STORE.get_owner(owner["id"])
                usage = owner_usage(owner)
                limit = FREE_LIMITS[kind]
                if kind == "ocr":
                    if body.get("undo"):
                        usage["ocr"] = max(0, usage["ocr"] - 1)
                    elif usage["ocr"] >= limit:
                        self.send_json_response({"success": False, "premium_required": True, "reasons": ["ocr"], "limit": limit,
                                                 "error": f"The free plan includes {limit} menu photo readings."}, status=402)
                        return
                    else:
                        usage["ocr"] += 1
                    STORE.set_owner_usage(owner["id"], usage)
                    self.send_json_response({"success": True, "left": max(0, limit - usage["ocr"])})
                    return

        # Send the logo / menu card / QR card on WhatsApp: to the number typed on the downloads page, else the login number.
        # { kind: "logo"|"menucard"|"qr", image: "data:image/jpeg;base64,...", name?, id?, link?, to?, to_name? }
        if path == "/api/whatsapp/send":
            self.handle_whatsapp_send()
            return

        # Owner switches one dish of their live online menu on or off (e.g. sold out today)
        if path == "/api/menu/availability":
            body = self.read_json(SMALL_BODY)
            if body is None:
                return
            owner = self.require_owner()
            if not owner:
                return
            slug = str(body.get("slug", ""))
            if MENU_OWNER.get(slug) != owner["id"] or slug not in PUBLISHED_BY_SLUG:
                self.send_json_response({"success": False, "error": "This is not your menu."}, status=403)
                return
            try:
                with PUBLISH_LOCK:
                    data = PUBLISHED_BY_SLUG[slug]
                    item = data["menu"]["categories"][int(body.get("c"))]["items"][int(body.get("i"))]
                    item["available"] = bool(body.get("available"))
                    STORE.save_menu(slug, data, owner["id"])
            except (KeyError, IndexError, TypeError, ValueError):
                self.send_json_response({"success": False, "error": "Dish not found. Please reload."}, status=400)
                return
            self.send_json_response({"success": True, "available": item["available"]})
            return

        # Owner chooses today's specials of their live online menu: { slug, items: [{ c, i, name }] }, replacing the earlier ones
        if path == "/api/menu/specials":
            body = self.read_json(SMALL_BODY)
            if body is None:
                return
            owner = self.require_owner()
            if not owner:
                return
            slug = str(body.get("slug", ""))
            if MENU_OWNER.get(slug) != owner["id"] or slug not in PUBLISHED_BY_SLUG:
                self.send_json_response({"success": False, "error": "This is not your menu."}, status=403)
                return
            try:
                with PUBLISH_LOCK:
                    data = PUBLISHED_BY_SLUG[slug]
                    set_specials(data, body.get("items"))
                    STORE.save_menu(slug, data, owner["id"])
            except ValueError as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
                return
            self.send_json_response({"success": True})
            return

        if path == "/api/auth/logout":
            auth.end_session(self, STORE)
            self.send_json_response({"success": True}, cookie=auth.clear_cookie(self))
            return

        if path == "/api/publish-menu":
            data = self.read_json(MENU_BODY)
            if data is None:
                return
            owner = self.require_owner()
            if not owner:
                return
            data.pop("design_id", None)      # only Muse's own menus carry this mark: a menu edited here is no longer Muse's to change
            try:
                status, answer = publish_menu(owner, data)
            except Exception as e:
                status, answer = 400, {"success": False, "error": str(e)}
            if answer["success"]:
                answer["url"] = f"{public_base_url(self)}/{answer['slug']}"
            self.send_json_response(answer, status=status)
            return

        if path == "/api/orders":
            payload = self.read_json(SMALL_BODY)
            if payload is None:
                return
            # One restaurant's kitchen can't be buried, even by many senders at once
            if not allow("order_shop", resolve_menu(payload.get("slug", ""))[1] or "?"):
                self.send_json_response({"success": False, "error": "This restaurant is getting a lot of orders right now. "
                                         "Please wait a minute or ask the staff."}, status=429)
                return
            try:
                order = build_order(payload)
            except Exception as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
                return
            try:
                order["id"] = STORE.next_order_id()
                order["created_at"] = now_iso()
                STORE.add_order(order)
                with ORDERS_LOCK:
                    ORDERS.append(order)
                self.send_json_response({"success": True, "order": order})
            except Exception as e:
                print(f"Warning: could not save order: {e}")
                self.send_json_response({"success": False, "error": "Could not save your order. Please try again."}, status=500)
            return

        if path.startswith("/api/orders/") and path.endswith("/status"):
            body = self.read_json(SMALL_BODY)
            if body is None:
                return
            owner = self.require_owner()
            if not owner:
                return
            try:
                order_id = int(path.split("/")[3])
                status = body.get("status")
                if status not in ("new", "preparing", "ready", "done", "cancelled"):
                    raise ValueError("Invalid status")
                with ORDERS_LOCK:
                    order = next((o for o in ORDERS if o["id"] == order_id), None)
                if order is None or order.get("slug") not in owner_slugs(owner["id"]):
                    self.send_json_response({"success": False, "error": "This order is not from your restaurant."}, status=403)
                    return
                if order.get("status") == "cancelled":
                    raise ValueError("This order was cancelled and can't be changed.")
                extra = None
                if status == "cancelled":
                    if order.get("status") == "done":
                        raise ValueError("A served order can't be cancelled.")
                    extra = {"cancel_reason": str(body.get("reason", "")).strip()[:200], "cancelled_at": now_iso()}
                STORE.set_order_status(order_id, status, extra)
                order["status"] = status
                order.update(extra or {})
                self.send_json_response({"success": True, "order": order})
            except Exception as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
            return

        if path == "/api/ml/tag-menu":
            payload = self.read_json(TEXT_BODY)
            if payload is None:
                return
            try:
                predictions = ml.tag_menu(payload.get("categories", []))
                self.send_json_response({"success": True, "predictions": predictions})
            except Exception as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
            return

        if path == "/api/ml/recommend":
            payload = self.read_json(SMALL_BODY)
            if payload is None:
                return
            try:
                published, slug = resolve_menu(payload.get("slug", ""))
                if not published:
                    raise ValueError("No menu published")
                with ORDERS_LOCK:
                    history = [o for o in ORDERS if o.get("slug") == slug]
                recs = ml.recommend(published.get("menu", {}).get("categories", []),
                                    [str(k) for k in payload.get("cart", [])][:50], history)
                self.send_json_response({"success": True, "items": recs, "orders_learned_from": len(history)})
            except Exception as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
            return

        if path == "/api/parse-csv":
            post_data = self.read_body(TEXT_BODY)
            if post_data is None:
                return
            try:
                text_content = post_data.decode("utf-8", errors="replace")
                menu_data = self.parse_csv_text(text_content)
                self.send_json_response({"success": True, "menu": menu_data})
            except Exception as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
            return

        if path == "/api/parse-text":
            payload = self.read_json(TEXT_BODY)
            if payload is None:
                return
            try:
                raw_text = payload.get("text", "")
                menu_data = self.parse_raw_menu_text(raw_text)
                self.send_json_response({"success": True, "menu": menu_data})
            except Exception as e:
                self.send_json_response({"success": False, "error": str(e)}, status=400)
            return

        self.send_json_response({"error": "Endpoint not found"}, status=404)

    def parse_csv_text(self, csv_text):
        """Parses CSV text into organized menu structure."""
        reader = csv.reader(io.StringIO(csv_text))
        rows = list(reader)
        if not rows:
            return {"categories": []}

        # Check for header
        header = [col.strip().lower() for col in rows[0]]
        cat_idx = -1
        name_idx = -1
        desc_idx = -1
        price_idx = -1
        dietary_idx = -1

        for i, col in enumerate(header):
            if any(k in col for k in ["cat", "section", "group"]):
                cat_idx = i
            elif any(k in col for k in ["name", "item", "dish", "title"]):
                name_idx = i
            elif any(k in col for k in ["desc", "detail", "ingredient"]):
                desc_idx = i
            elif any(k in col for k in ["price", "cost", "amount", "rate"]):
                price_idx = i
            elif any(k in col for k in ["diet", "tag", "badge", "type", "allergy"]):
                dietary_idx = i

        # Fallback if no recognizable headers
        start_row = 1
        if name_idx == -1:
            start_row = 0
            cat_idx = 0 if len(rows[0]) > 0 else -1
            name_idx = 1 if len(rows[0]) > 1 else 0
            desc_idx = 2 if len(rows[0]) > 2 else -1
            price_idx = 3 if len(rows[0]) > 3 else -1
            dietary_idx = 4 if len(rows[0]) > 4 else -1

        categories_map = {}
        for row in rows[start_row:]:
            if not any(row):
                continue
            cat = row[cat_idx].strip() if cat_idx != -1 and len(row) > cat_idx and row[cat_idx].strip() else "Featured Specials"
            name = row[name_idx].strip() if name_idx != -1 and len(row) > name_idx else ""
            if not name:
                continue
            desc = row[desc_idx].strip() if desc_idx != -1 and len(row) > desc_idx else ""
            price = row[price_idx].strip() if price_idx != -1 and len(row) > price_idx else ""
            diet = row[dietary_idx].strip() if dietary_idx != -1 and len(row) > dietary_idx else ""

            # Clean price string
            clean_price = price.replace("$", "").replace("€", "").replace("£", "").replace("₹", "").strip()

            if cat not in categories_map:
                categories_map[cat] = []
            
            categories_map[cat].append({
                "name": name,
                "description": desc,
                "price": clean_price,
                "dietary": [d.strip() for d in diet.split(",") if d.strip()] if diet else []
            })

        categories_list = []
        for cat_name, items in categories_map.items():
            categories_list.append({
                "name": cat_name,
                "items": items
            })

        return {"categories": categories_list}

    def parse_raw_menu_text(self, text):
        """Intelligently parses unstructured restaurant menu text."""
        lines = [line.strip() for line in text.strip().split("\n") if line.strip()]
        categories = []
        current_cat = {"name": "Signature Dishes", "items": []}

        for line in lines:
            # Check if line looks like a category header (e.g., [Appetizers], # Mains, ALL CAPS, or no numbers)
            is_header = False
            clean_line = line.strip("[]#=-*: ")
            if (line.isupper() and len(line) < 30 and not any(c.isdigit() for c in line)) or \
               line.startswith(("[", "#", "==", "--")) or \
               (clean_line.lower() in ["starters", "appetizers", "mains", "entrees", "pasta", "pizza", "desserts", "beverages", "drinks", "sides", "salads", "cocktails", "wine", "specials"]):
                is_header = True

            if is_header:
                if current_cat["items"]:
                    categories.append(current_cat)
                current_cat = {"name": clean_line.title(), "items": []}
                continue

            # Parse item line: e.g. "Truffle Burger - Wagyu patty, brioche - $18.50" or "Ribeye Steak .... 34.00"
            parts = line.split(" - ")
            name = ""
            desc = ""
            price = ""

            # Check for price at end
            words = line.split()
            last_word = words[-1] if words else ""
            clean_last = last_word.replace("$", "").replace("€", "").replace("£", "").replace("₹", "").strip()
            
            # Check if last word is numeric price
            try:
                float(clean_last)
                price = clean_last
                remaining = " ".join(words[:-1]).rstrip(".- ")
            except ValueError:
                remaining = line

            if " - " in remaining:
                item_parts = remaining.split(" - ", 1)
                name = item_parts[0].strip()
                desc = item_parts[1].strip()
            elif "..." in remaining:
                item_parts = remaining.split("...", 1)
                name = item_parts[0].strip()
                desc = item_parts[1].strip().lstrip(". ")
            else:
                name = remaining.strip()

            if name:
                current_cat["items"].append({
                    "name": name,
                    "description": desc,
                    "price": price,
                    "dietary": []
                })

        if current_cat["items"]:
            categories.append(current_cat)

        return {"categories": categories}

    def get_available_samples(self):
        samples = [
            {
                "id": "bistro",
                "name": "The Modern Bistro (Casual Fine Dining)",
                "description": "Starters, Dry-aged Steaks, Sea Bass, and Craft Cocktails"
            },
            {
                "id": "italian",
                "name": "L'Antica Trattoria (Authentic Italian)",
                "description": "Antipasti, Fresh Truffle Pasta, Risotto, Ossobuco & Dolci"
            },
            {
                "id": "cafe",
                "name": "Artisan Bakery & Specialty Coffee",
                "description": "Single-origin pour overs, Sourdough sandwiches, French pastries"
            },
            {
                "id": "burger",
                "name": "Craft Burger & Smokehouse",
                "description": "Smash burgers, BBQ brisket, Loaded fries & Craft beers"
            }
        ]
        return samples

    def get_sample_data(self, sample_id):
        if sample_id == "bistro":
            csv_path = os.path.join(SAMPLES_DIR, "bistro_menu.csv")
            if os.path.exists(csv_path):
                with open(csv_path, "r", encoding="utf-8") as f:
                    return self.parse_csv_text(f.read())
        elif sample_id == "italian":
            return {
                "categories": [
                    {
                        "name": "Antipasti",
                        "items": [
                            {"name": "Bruschetta al Pomodoro", "description": "Heirloom tomatoes, garlic, extra virgin olive oil on toasted ciabatta", "price": "11.50", "dietary": ["Vegetarian"]},
                            {"name": "Carpaccio di Manzo", "description": "Thinly sliced beef tenderloin, capers, arugula, shaved Parmigiano-Reggiano", "price": "16.00", "dietary": ["Gluten-Free"]},
                            {"name": "Burrata Pugliese", "description": "Creamy Pugliese burrata, roasted mission figs, prosciutto di Parma, aged balsamic", "price": "17.50", "dietary": ["Chef's Special"]}
                        ]
                    },
                    {
                        "name": "Primi Piatti",
                        "items": [
                            {"name": "Tagliolini al Tartufo", "description": "Fresh egg ribbon pasta, black Norcia truffle, alpine butter, 24-month parmesan", "price": "28.00", "dietary": ["Vegetarian"]},
                            {"name": "Pappardelle al Cinghiale", "description": "Slow-braised Tuscan wild boar ragu, rosemary, juniper berries", "price": "26.50", "dietary": []},
                            {"name": "Risotto ai Frutti di Mare", "description": "Carnaroli rice, gulf prawns, calamari, Manila clams, saffron broth", "price": "29.00", "dietary": ["Gluten-Free"]}
                        ]
                    },
                    {
                        "name": "Secondi",
                        "items": [
                            {"name": "Ossobuco alla Milanese", "description": "Braised veal shank, saffron risotto, gremolata", "price": "38.00", "dietary": ["Gluten-Free"]},
                            {"name": "Branzino al Forno", "description": "Whole roasted Mediterranean sea bass, cherry tomatoes, taggiasca olives", "price": "35.00", "dietary": ["Gluten-Free"]}
                        ]
                    },
                    {
                        "name": "Dolci & Digestivi",
                        "items": [
                            {"name": "Torta della Nonna", "description": "Shortcrust pastry, lemon custard, toasted pine nuts, powdered sugar", "price": "10.00", "dietary": ["Vegetarian"]},
                            {"name": "Affogato al Caffe", "description": "Double shot of espresso poured over artisanal fior di latte gelato with amaretto", "price": "8.50", "dietary": ["Vegetarian"]}
                        ]
                    }
                ]
            }
        elif sample_id == "cafe":
            return {
                "categories": [
                    {
                        "name": "Specialty Coffee & Espresso",
                        "items": [
                            {"name": "Ethiopian Yirgacheffe Pour-Over", "description": "Floral notes of jasmine, bergamot, and sweet stone fruit", "price": "6.00", "dietary": ["Vegan"]},
                            {"name": "Spanish Cortado", "description": "Equal parts espresso and warm silky textured milk with a touch of condensed milk", "price": "4.75", "dietary": ["Vegetarian"]},
                            {"name": "Iced Pistachio Oat Latte", "description": "Double espresso, homemade Sicilian pistachio cream, steamed Oatly milk", "price": "6.50", "dietary": ["Vegan", "Chef's Special"]}
                        ]
                    },
                    {
                        "name": "Artisan Bakery & Toast",
                        "items": [
                            {"name": "Avocado Tartine", "description": "Poached farm egg, pickled shallots, dukkah spice on toasted seeded sourdough", "price": "14.00", "dietary": ["Vegetarian"]},
                            {"name": "Smoked Salmon Brioche", "description": "Wild smoked salmon, dill whipped cream cheese, fried capers, pickled red onions", "price": "16.50", "dietary": []},
                            {"name": "Almond Frangipane Croissant", "description": "Twice-baked buttery croissant filled with almond creme and toasted flakes", "price": "5.50", "dietary": ["Vegetarian"]}
                        ]
                    },
                    {
                        "name": "Sweet Treats",
                        "items": [
                            {"name": "Matcha Basque Cheesecake", "description": "Uji ceremonial matcha with caramelized burnt top and gooey molten center", "price": "8.50", "dietary": ["Vegetarian", "Gluten-Free"]},
                            {"name": "Valrhona Chocolate Babka", "description": "Warm braided brioche with rich dark chocolate fudge swirl", "price": "6.00", "dietary": ["Vegetarian"]}
                        ]
                    }
                ]
            }
        elif sample_id == "burger":
            return {
                "categories": [
                    {
                        "name": "Smash & Craft Burgers",
                        "items": [
                            {"name": "The Double Truffle Smash", "description": "Twin 4oz Angus smashed patties, truffle aioli, melted aged Havarti, caramelized onion jam", "price": "16.50", "dietary": ["Chef's Special"]},
                            {"name": "Smokey BBQ Bourbon Bacon", "description": "Applewood smoked bacon, crispy onion rings, homemade bourbon BBQ glaze, sharp cheddar", "price": "17.00", "dietary": []},
                            {"name": "Nashville Hot Crispy Chicken", "description": "Buttermilk fried chicken thigh tossed in Nashville spice, tangy slaw, house pickles", "price": "15.50", "dietary": ["Spicy"]},
                            {"name": "The Plant Butcher Burger", "description": "Beyond meat patty, vegan cheddar, garlic vegan mayo, butterhead lettuce, pretzel bun", "price": "16.00", "dietary": ["Vegan"]}
                        ]
                    },
                    {
                        "name": "Sides & Loaded Fries",
                        "items": [
                            {"name": "Truffle Parmesan Hand-Cut Fries", "description": "White truffle oil, grated pecorino, fresh rosemary, roasted garlic dip", "price": "8.50", "dietary": ["Vegetarian"]},
                            {"name": "Smoked Brisket Poutine", "description": "Quebec cheese curds, slow-smoked 14hr beef brisket, rich peppercorn gravy", "price": "13.00", "dietary": []}
                        ]
                    },
                    {
                        "name": "Draft Brews & Shakes",
                        "items": [
                            {"name": "Hazy Double IPA (16oz)", "description": "Citra & Mosaic hops, notes of juicy mango and tropical pine (7.2% ABV)", "price": "8.00", "dietary": []},
                            {"name": "Salted Caramel Pretzel Shake", "description": "Hand-spun vanilla custard, Maldon sea salt, crushed buttery pretzels", "price": "7.50", "dietary": ["Vegetarian"]}
                        ]
                    }
                ]
            }
        return None

    def check_rate(self, path):
        """Counts this POST against the sender's limits. False after sending a 429 ('too many, wait')."""
        ip = client_ip(self)
        if path == "/api/orders":
            buckets, error = ("order_min", "order_hour"), "Too many orders from this phone. Please wait a minute or ask the staff."
        elif path in ("/oauth/token", "/oauth/revoke", "/mcp"):
            buckets, error = ("token",), "Too many requests. Please wait a minute and try again."
        elif path.startswith("/api/auth/") or path in ("/oauth/authorize", "/api/account/delete"):
            buckets, error = ("login",), "Too many attempts. Please wait 15 minutes and try again."
        elif path in ("/api/plan/order", "/api/plan/verify"):
            buckets, error = ("pay",), "Too many tries. Please wait a minute and try again."
        elif path.startswith(("/api/parse-", "/api/ml/")):
            buckets, error = ("heavy",), "Too many requests. Please wait a minute and try again."
        else:
            buckets, error = ("post",), "Too many requests. Please wait a minute and try again."
        if all(allow(b, ip) for b in buckets):
            return True
        self.close_connection = True          # the body was not read, so this connection can't be reused
        if path == "/oauth/authorize":
            self.send_page(oauth.error_page(error), status=429)
        else:
            self.send_json_response({"success": False, "error": error}, status=429)
        return False

    def read_body(self, max_bytes):
        """The request body as bytes, or None after sending 400 (bad length) / 413 (too big).
        A too-big body is refused from its Content-Length alone, before anything is read into memory."""
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = -1
        if length < 0:
            self.close_connection = True
            self.send_json_response({"success": False, "error": "Bad request"}, status=400)
            return None
        if length > max_bytes:
            self.close_connection = True
            self.send_json_response({"success": False, "error": "This request is too big."}, status=413)
            return None
        return self.rfile.read(length)

    def read_json(self, max_bytes, empty_ok=False):
        """The request body as a JSON object, or None after sending 400 / 413 (see read_body)."""
        raw = self.read_body(max_bytes)
        if raw is None:
            return None
        try:
            data = json.loads(raw.decode("utf-8", errors="replace") or ("{}" if empty_ok else ""))
            if not isinstance(data, dict):
                raise ValueError
            return data
        except ValueError:
            self.send_json_response({"success": False, "error": "Bad request"}, status=400)
            return None

    def require_owner(self):
        """The logged-in owner, or None after sending a 401 ('please log in')."""
        owner = auth.current_owner(self, STORE)
        if not owner:
            self.send_json_response({"success": False, "error": "Please log in.", "auth": False}, status=401)
        return owner

    # ---------- Premium payments (payments.py) ----------
    def handle_plan_order(self):
        if self.read_json(SMALL_BODY, empty_ok=True) is None:
            return
        owner = self.require_owner()
        if not owner:
            return
        if not payments.enabled():
            self.send_json_response({"success": False, "error": "Premium can't be bought here yet."}, status=503)
            return
        try:
            order = payments.create_order(payments.PLAN_PRICE_PAISE, f"plan-{int(time.time())}",
                                          {"owner_id": owner["id"], "plan_days": str(PLAN_DAYS)})
        except payments.PaymentError as e:
            print(f" Razorpay order failed: {e}")
            self.send_json_response({"success": False, "error": "Could not start the payment. Please try again."}, status=502)
            return
        STORE.create_payment(order["id"], owner["id"], order.get("amount", payments.PLAN_PRICE_PAISE))
        self.send_json_response({"success": True, "key_id": payments.key_id(), "order_id": order["id"],
                                 "amount": order.get("amount", payments.PLAN_PRICE_PAISE),
                                 "currency": order.get("currency", payments.CURRENCY),
                                 "prefill": {"email": owner.get("email") or "", "contact": owner.get("phone") or ""}})

    def handle_plan_verify(self):
        body = self.read_json(SMALL_BODY)
        if body is None:
            return
        owner = self.require_owner()
        if not owner:
            return
        order_id = str(body.get("razorpay_order_id") or "")
        payment_id = str(body.get("razorpay_payment_id") or "")
        signature = str(body.get("razorpay_signature") or "")
        pay = STORE.get_payment(order_id) if order_id else None
        if not pay or pay.get("owner_id") != owner["id"]:
            self.send_json_response({"success": False, "error": "This payment is not from your account."}, status=403)
            return
        if not payments.verify_payment(order_id, payment_id, signature):
            self.send_json_response({"success": False, "error": "We could not confirm this payment. "
                                     "If money was taken, it will be added within a few minutes."}, status=400)
            return
        credit_payment(order_id, payment_id)
        self.send_json_response({"success": True, **owner_info(self, STORE.get_owner(owner["id"]))})

    def handle_razorpay_webhook(self):
        raw = self.read_body(SMALL_BODY)
        if raw is None:
            return
        if not payments.verify_webhook(raw, self.headers.get("X-Razorpay-Signature") or ""):
            self.send_json_response({"success": False, "error": "Bad signature"}, status=400)
            return
        try:
            event = json.loads(raw.decode("utf-8"))
            entity = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
        except (ValueError, AttributeError):
            self.send_json_response({"success": False, "error": "Bad request"}, status=400)
            return
        if event.get("event") in ("payment.captured", "order.paid") and entity.get("order_id") and entity.get("id"):
            pay = STORE.get_payment(entity["order_id"])
            if pay and int(entity.get("amount") or 0) >= int(pay.get("amount") or 0):
                credit_payment(entity["order_id"], entity["id"])
        self.send_json_response({"success": True})      # 200 for every signed event, so Razorpay doesn't retry it

    def handle_login(self, signup):
        payload = self.read_json(SMALL_BODY)
        if payload is None:
            return
        owner, error, status = email_login(payload.get("email"), payload.get("password"), signup)
        if not owner:
            self.send_json_response({"success": False, "error": error}, status=status)
            return
        token = auth.start_session(STORE, owner["id"])
        self.send_json_response({"success": True, **owner_info(self, owner)}, cookie=auth.session_cookie(self, token))

    # ---------- "Connect D Menu" (oauth.py) ----------
    def send_page(self, page, status=200, params=None):
        body = page.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        for k, v in oauth.page_headers(params).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def send_on(self, location, cookie=None):
        self.send_response(303)
        self.send_header("Location", location)
        self.send_header("Content-Length", "0")
        self.send_header("Referrer-Policy", "no-referrer")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()

    def read_form(self):
        """The posted form as {name: value}, or None after sending 400 / 413."""
        raw = self.read_body(SMALL_BODY)
        return None if raw is None else oauth.one_each(raw.decode("utf-8", errors="replace"))

    def handle_authorize(self, query=None):
        """GET (query given): the login or Allow page. POST: a button on that page was pressed."""
        base = public_base_url(self)
        given = {}
        try:
            given = self.read_form() if query is None else oauth.one_each(query)
            if given is None:
                return
            params = oauth.check_request(given, base)
            owner = auth.current_owner(self, STORE)
            session = auth.read_token(self)
            if query is not None:
                page = (oauth.consent_page(params, owner_info(self, owner)["label"], oauth.csrf(session, params)) if owner
                        else oauth.login_page(params))
                self.send_page(page, params=params)
                return
            host = (self.headers.get("X-Forwarded-Host") or self.headers.get("Host") or "").split(",")[0].strip()
            origin = self.headers.get("Origin")
            if origin and origin != base and urllib.parse.urlsplit(origin).netloc != host:
                raise oauth.Stop("This request came from another website. Please go back and try again.")
            again = "/oauth/authorize?" + urllib.parse.urlencode(params)
            action = given.get("action")
            if action in ("login", "signup"):
                owner, error, status = email_login(given.get("email"), given.get("password"), action == "signup")
                if owner:
                    self.send_on(again, cookie=auth.session_cookie(self, auth.start_session(STORE, owner["id"])))
                else:
                    self.send_page(oauth.login_page(params, error, auth.normalize_email(given.get("email"))), status=status, params=params)
                return
            if not owner:
                self.send_on(again)               # the login ran out while the page was open
                return
            if not oauth.csrf_ok(session, params, given.get("csrf", "")):
                raise oauth.Stop("This page is out of date. Please go back and try again.")
            if action == "switch":
                auth.end_session(self, STORE)
                self.send_on(again, cookie=auth.clear_cookie(self))
            elif action == "allow":
                self.send_on(oauth.back(params, base, code=oauth.new_code(STORE, owner, params, given.get("access"))))
            elif action == "cancel":
                self.send_on(oauth.back(params, base, error="access_denied"))
            else:
                raise oauth.Stop("This request isn't valid.")
        except oauth.Stop as e:
            self.send_page(oauth.error_page(str(e)), status=400)
        except oauth.Refused as e:
            self.send_on(oauth.back(given, base, error=e.code, **({"error_description": e.why} if e.why else {})))

    def handle_oauth_post(self, path):
        if path == "/oauth/authorize":
            self.handle_authorize()
            return
        try:
            form = self.read_form()
            if form is None:
                return
            login = self.headers.get("Authorization") or ""
            if path == "/oauth/token":
                self.send_json_response(oauth.token(STORE, form, login, public_base_url(self)))
            else:
                oauth.revoke(STORE, form, login)
                self.send_json_response({})
        except oauth.Stop as e:
            self.send_json_response({"error": "invalid_request", "error_description": str(e)}, status=400)
        except oauth.Refused as e:
            self.send_json_response({"error": e.code, **({"error_description": e.why} if e.why else {})}, status=e.status)

    # ---------- the tools Muse uses (muse.py) ----------
    def do_DELETE(self):
        if urllib.parse.urlparse(self.path).path == "/mcp" and oauth.client():
            self.send_mcp(405, None, Allow="POST")
        else:
            self.send_error(501, "Unsupported method")

    def send_mcp(self, status, answer, **headers):
        body = b"" if answer is None else json.dumps(answer).encode("utf-8")
        self.send_response(status)
        if body:
            self.send_header("Content-Type", "application/json")
        for k, v in headers.items():
            self.send_header(k.replace("_", "-"), v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_mcp(self):
        raw = self.read_body(MCP_BODY)
        if raw is None:
            return
        base = public_base_url(self)
        # Apps call this from their server, without an Origin. A web page may only do so if it is ours or the app's own.
        origin = self.headers.get("Origin")
        known = [base] + oauth.client()["redirect_uris"]
        if origin is not None and origin not in {"%s://%s" % urllib.parse.urlsplit(u)[:2] for u in known}:
            self.send_mcp(403, {"error": "This website may not use D Menu."})
            return
        where = f'resource_metadata="{base}/.well-known/oauth-protected-resource"'
        access = oauth.check_access(STORE, self.headers.get("Authorization"), oauth.READ)
        if not access:
            self.send_mcp(401, {"error": "invalid_token", "error_description": "Please connect D Menu."},
                          WWW_Authenticate=f'Bearer {where}, scope="{" ".join(oauth.SCOPES)}"'
                                           + (', error="invalid_token"' if self.headers.get("Authorization") else ""))
            return
        if not allow("mcp", access["owner"]["id"]):
            self.send_mcp(429, {"error": "Too many requests. Please wait a minute and try again."}, Retry_After="60")
            return
        try:
            self.send_mcp(*muse.handle(raw, self.headers, {"store": STORE, "owner": access["owner"], "scope": access["scope"], "base": base,
                                                           "claim": claim_made, "left": free_left,
                                                           "online": online_menus, "publish": publish_menu}))
        except oauth.NotAllowed as e:
            self.send_mcp(403, {"error": "insufficient_scope", "error_description": str(e)},
                          WWW_Authenticate=f'Bearer error="insufficient_scope", scope="{" ".join(oauth.SCOPES)}", {where}')

    def handle_delete_account(self):
        """Deletes the account with its menus, orders, designs and connections. { confirm: "DELETE", password? }"""
        body = self.read_json(SMALL_BODY)
        owner = self.require_owner() if body is not None else None
        if not owner:
            return
        error = ""
        if body.get("confirm") != "DELETE":
            error = "Please type DELETE to confirm."
        elif owner.get("pw_hash") and not email_login(owner["email"], body.get("password"), False)[0]:
            error = "Wrong password, or too many attempts. Please try again."
        if error:
            self.send_json_response({"success": False, "error": error}, status=400)
            return
        with PUBLISH_LOCK:
            slugs = owner_slugs(owner["id"])
            for d in STORE.list_designs(owner["id"]):
                designs.delete_files(d["id"])
            STORE.delete_owner(owner["id"], slugs)
            if any(s in PUBLISHED_BY_SLUG and PUBLISHED_BY_SLUG[s] == PUBLISHED_MENU["data"] for s in slugs):
                PUBLISHED_MENU["data"] = None
            for s in slugs:
                PUBLISHED_BY_SLUG.pop(s, None)
                MENU_OWNER.pop(s, None)
            with ORDERS_LOCK:
                ORDERS[:] = [o for o in ORDERS if o.get("slug") not in slugs]
        self.send_json_response({"success": True}, cookie=auth.clear_cookie(self))

    def handle_otp(self, verify):
        """WhatsApp number login. DEMO: no message is sent, the code is always auth.DEMO_OTP.
        Off unless DEMO_LOGIN=1."""
        payload = self.read_json(SMALL_BODY)
        if payload is None:
            return
        if not auth.phone_login_on():
            self.send_json_response({"success": False, "error": "WhatsApp login isn't available yet. Please use your email and password."}, status=503)
            return
        phone = auth.normalize_phone(payload.get("phone"))
        if not phone:
            self.send_json_response({"success": False, "error": "Please enter a valid WhatsApp number."}, status=400)
            return
        key = "phone:" + phone
        if auth.too_many_fails(key):
            self.send_json_response({"success": False, "error": "Too many attempts. Please wait 15 minutes and try again."}, status=429)
            return
        if not verify:
            # A real provider would send the code to WhatsApp here
            self.send_json_response({"success": True, "demo": True, "phone": auth.pretty_phone(phone)})
            return
        if not auth.check_otp(payload.get("otp")):
            auth.record_fail(key)
            self.send_json_response({"success": False, "error": "Wrong code. Please check and try again."}, status=401)
            return
        auth.clear_fails(key)
        owner = STORE.get_owner_by_phone(phone)
        is_new = owner is None
        if is_new:
            owner = STORE.get_owner(STORE.create_owner_phone(phone))
        token = auth.start_session(STORE, owner["id"])
        self.send_json_response({"success": True, "isNew": is_new, **owner_info(self, owner)}, cookie=auth.session_cookie(self, token))

    def handle_whatsapp_send(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > WA_MAX_BYTES * 4 // 3 + 4096:          # base64 makes files a third bigger
            self.close_connection = True
            self.send_json_response({"success": False, "error": "This picture is too big to send on WhatsApp."}, status=413)
            return
        body = self.read_json(WA_MAX_BYTES * 4 // 3 + 4096, empty_ok=True)
        if body is None:
            return
        owner = self.require_owner()
        if not owner:
            return
        if not whatsapp.is_configured():
            self.send_json_response({"success": False, "error": "Sending to WhatsApp isn't set up yet."}, status=503)
            return
        # to: any WhatsApp number typed on the downloads page (e.g. the client's); else the owner's login number
        to = str(body.get("to", "")).strip()
        phone = auth.normalize_phone(to) if to else (owner.get("phone") or "")
        if not phone:
            self.send_json_response({"success": False, "error": "Please enter a valid WhatsApp number."}, status=400)
            return
        kind = str(body.get("kind", ""))
        if kind not in ("logo", "menucard", "qr"):
            self.send_json_response({"success": False, "error": "Unknown kind"}, status=400)
            return
        m = re.fullmatch(r"data:image/jpeg;base64,([A-Za-z0-9+/=]+)", str(body.get("image", "")))
        try:
            image = base64.b64decode(m.group(1), validate=True) if m else b""
        except ValueError:
            image = b""
        if not image.startswith(b"\xff\xd8") or len(image) > WA_MAX_BYTES:
            self.send_json_response({"success": False, "error": "Could not read the picture. Please try again."}, status=400)
            return
        if not wa_can_send(owner["id"]):
            self.send_json_response({"success": False, "error": "You've sent a lot of files. Please wait an hour and try again."}, status=429)
            return
        name = str(body.get("name", "")).strip()[:120] or "your restaurant"
        if kind in ("logo", "menucard"):
            # Only check here: the free logo / menu card is used up once the message has really gone out
            refusal = claim_made(owner, kind, name, body.get("id"), check_only=True)
            if refusal:
                self.send_json_response(refusal, status=402)
                return
        os.makedirs(WA_MEDIA_DIR, exist_ok=True)
        wa_clean_old_media()
        file_name = secrets.token_urlsafe(24) + ".jpg"
        with open(os.path.join(WA_MEDIA_DIR, file_name), "wb") as f:
            f.write(image)
        base = public_base_url(self)
        link = str(body.get("link", "")).strip()[:300]
        label = {"logo": "Logo", "menucard": "Menu card", "qr": "QR code"}[kind]
        greet = str(body.get("to_name", "")).strip()[:60] or name      # "Hello {{1}}": the person's name, else the restaurant
        ok, why = whatsapp.send_template(phone, f"{base}/wa-media/{file_name}",
                                         {"name": greet, "kind": label, "brand": whatsapp.brand_name(),
                                          "link": link or "Not published yet"})
        wa_note_send(owner["id"], ok)
        if not ok:
            # The full reason goes to the server log only (stderr + flush: on Render, stdout is held back).
            # The user gets a plain message; the number is masked in the log.
            note = "" if base.startswith("https://") else (
                "\n   Note: WhatsApp can only fetch pictures from a public https address. On this computer, set "
                "PUBLIC_URL to the live site or test on https://restaurant-studio.onrender.com")
            print(f" WhatsApp send failed for {kind} to {mask_phone(phone)}: {why}\n   picture link sent: {base}/wa-media/{file_name}{note}",
                  file=sys.stderr, flush=True)
            slow = re.search(r"timed out|timeout|could not reach|couldn't connect|failed to connect|resolve host", why, re.I)
            error = ("WhatsApp is slow to answer right now. Please try again in a few minutes." if slow
                     else "We couldn't send this on WhatsApp right now. Please try again in a few minutes.")
            self.send_json_response({"success": False, "error": error}, status=502)
            return
        if kind in ("logo", "menucard"):
            claim_made(owner, kind, name, body.get("id"))       # sent: now it counts as one of the free ones
        self.send_json_response({"success": True, "phone": auth.pretty_phone(phone)})

    def send_json_response(self, data, status=200, cookie=None):
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(json.dumps(data).encode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

def run_server(port=PORT):
    # Allow port reuse
    socketserver.TCPServer.allow_reuse_address = True
    threading.Thread(target=keep_deleting_old_files, daemon=True).start()
    with socketserver.ThreadingTCPServer(("", port), RestaurantStudioHandler) as httpd:
        print(f"============================================================")
        print(f" GourmetStudio Pro is running at http://localhost:{port}")
        print(f" Press Ctrl+C to stop the server.")
        print(f"============================================================")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nShutting down server.")
            httpd.server_close()

if __name__ == "__main__":
    load_state()
    port = int(os.environ.get("PORT", PORT))  # cloud hosts like Render pass the port in $PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run_server(port)
