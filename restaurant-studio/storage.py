"""
Where published menus and orders are kept.

- MONGO_URL set   -> MongoDB (Atlas). Survives restarts and redeploys on Render.
- MONGO_URL unset -> data/state.json on this computer (local development).

Both stores have the same methods, so server.py doesn't care which one it gets.
"""

import copy
import json
import os
import sys
import threading
import uuid
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR") or os.path.join(HERE, "data")
DATA_FILE = os.path.join(DATA_DIR, "state.json")
MAX_DESIGNS = 100        # saved logos + menu cards per owner
TOO_MANY_DESIGNS = f"You have {MAX_DESIGNS} saved designs, which is the most allowed. Please delete one you no longer need."


def utc_now():
    return datetime.now(timezone.utc)


def now_iso():
    return utc_now().isoformat(timespec="seconds")


def new_design(owner_id, kind, data):
    """A saved logo ("logo") or menu card ("menucard"). data: the brand, logo and menu settings it is drawn from."""
    now = now_iso()
    return {"id": uuid.uuid4().hex, "owner_id": owner_id, "type": kind, "data": copy.deepcopy(data), "created_at": now, "updated_at": now}


def load_env_file(path=os.path.join(HERE, ".env")):
    """Reads KEY=value lines from .env. Real environment variables win, so Render's settings take priority."""
    try:
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                key, value = key.strip(), value.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = value
    except OSError:
        pass


def _read_json_file():
    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


class JsonStore:
    """Local file storage: the whole state is rewritten to data/state.json on every change."""

    name = "local file storage (" + DATA_FILE + ")"

    def __init__(self):
        self.lock = threading.Lock()
        state = _read_json_file() or {}
        self.latest = state.get("latest")
        self.menus = dict(state.get("menus") or {})
        self.orders = list(state.get("orders") or [])
        self.menu_owner = dict(state.get("menu_owner") or {})   # slug -> owner id
        self.owners = dict(state.get("owners") or {})           # owner id -> {id, email, pw_hash, salt, created_at}
        self.sessions = dict(state.get("sessions") or {})       # token hash -> {owner_id, expires}
        self.designs = dict(state.get("designs") or {})         # design id -> see new_design
        self.grants = dict(state.get("grants") or {})           # connected apps (see oauth.py): id -> {owner_id, name, scope, ...}
        self.tokens = dict(state.get("tokens") or {})           # code / token hash -> {kind, owner_id, grant_id, scope, expires, ...}
        self.payments = dict(state.get("payments") or {})       # Razorpay order id -> {owner_id, amount, status, ...}

    def _write(self):
        os.makedirs(DATA_DIR, exist_ok=True)
        tmp = DATA_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump({"latest": self.latest, "menus": self.menus, "orders": self.orders, "menu_owner": self.menu_owner,
                       "owners": self.owners, "sessions": self.sessions, "designs": self.designs,
                       "grants": self.grants, "tokens": self.tokens, "payments": self.payments}, f)
        os.replace(tmp, DATA_FILE)

    def load(self):
        return self.latest, dict(self.menus), [dict(o) for o in self.orders]

    def menu_owners(self):
        return dict(self.menu_owner)

    def save_menu(self, slug, data, owner_id=None):
        with self.lock:
            self.menus[slug] = data
            self.latest = data
            if owner_id:
                self.menu_owner[slug] = owner_id
            self._write()

    # ----- owners and sessions -----
    def create_owner(self, email, pw_hash, salt):
        with self.lock:
            if any(o.get("email") == email for o in self.owners.values()):
                raise ValueError("EMAIL_TAKEN")
            oid = uuid.uuid4().hex
            self.owners[oid] = {"id": oid, "email": email, "pw_hash": pw_hash, "salt": salt, "created_at": now_iso()}
            self._write()
            return oid

    def get_owner_by_email(self, email):
        return next((dict(o) for o in self.owners.values() if o.get("email") == email), None)

    # Owners who log in with their WhatsApp number + OTP (no email or password)
    def create_owner_phone(self, phone):
        with self.lock:
            existing = next((o for o in self.owners.values() if o.get("phone") == phone), None)
            if existing:
                return existing["id"]
            oid = uuid.uuid4().hex
            self.owners[oid] = {"id": oid, "phone": phone, "created_at": now_iso()}
            self._write()
            return oid

    def get_owner_by_phone(self, phone):
        return next((dict(o) for o in self.owners.values() if o.get("phone") == phone), None)

    def set_owner_plan(self, owner_id, until_iso):
        with self.lock:
            if owner_id in self.owners:
                self.owners[owner_id]["plan_until"] = until_iso
                self._write()

    # Free-plan counters: {"logo": [names], "menucard": [names], "ocr": int}
    def set_owner_usage(self, owner_id, usage):
        with self.lock:
            if owner_id in self.owners:
                self.owners[owner_id]["usage"] = usage
                self._write()

    def get_owner(self, owner_id):
        o = self.owners.get(owner_id)
        return dict(o) if o else None

    def create_session(self, token_hash, owner_id, expires):
        with self.lock:
            now = datetime.now(timezone.utc).isoformat()
            self.sessions = {k: v for k, v in self.sessions.items() if v["expires"] > now}   # drop expired ones
            self.sessions[token_hash] = {"owner_id": owner_id, "expires": expires.isoformat()}
            self._write()

    def get_session(self, token_hash):
        sess = self.sessions.get(token_hash)
        if not sess or sess["expires"] <= datetime.now(timezone.utc).isoformat():
            return None
        return {"owner_id": sess["owner_id"]}

    def delete_session(self, token_hash):
        with self.lock:
            if self.sessions.pop(token_hash, None) is not None:
                self._write()

    # ----- connected apps (oauth.py) -----
    def save_token(self, token_hash, doc, expires):
        with self.lock:
            now = utc_now().isoformat()
            self.tokens = {k: v for k, v in self.tokens.items() if v["expires"] > now}   # drop expired ones
            self.tokens[token_hash] = {**doc, "expires": expires.isoformat()}
            self._write()

    def get_token(self, token_hash):
        doc = self.tokens.get(token_hash)
        return dict(doc) if doc and doc["expires"] > utc_now().isoformat() else None

    def use_code(self, token_hash):
        """The code as it was before this call, and marks it used. None when unknown or expired."""
        with self.lock:
            doc = self.get_token(token_hash)
            if not doc or doc["kind"] != "code":
                return None
            self.tokens[token_hash]["used"] = True
            self._write()
            return doc

    def create_grant(self, grant):
        with self.lock:
            self.grants[grant["id"]] = dict(grant)
            self._write()

    def get_grant(self, grant_id):
        g = self.grants.get(grant_id)
        return dict(g) if g else None

    def list_grants(self, owner_id):
        with self.lock:
            return [dict(g) for g in self.grants.values() if g["owner_id"] == owner_id]

    def delete_grant(self, grant_id, owner_id):
        """Disconnects the app: its tokens stop working at once."""
        with self.lock:
            g = self.grants.get(grant_id)
            if not g or g["owner_id"] != owner_id:
                return False
            del self.grants[grant_id]
            self.tokens = {k: v for k, v in self.tokens.items() if v["grant_id"] != grant_id}
            self._write()
            return True

    def delete_owner(self, owner_id, slugs):
        """Deletes the account and everything that belongs to it. slugs: the owner's online menus."""
        with self.lock:
            if any(s in self.menus and self.menus[s] == self.latest for s in slugs):
                self.latest = None
            for s in slugs:
                self.menus.pop(s, None)
                self.menu_owner.pop(s, None)
            self.orders = [o for o in self.orders if o.get("slug") not in slugs]
            for name in ("sessions", "designs", "grants", "tokens"):
                setattr(self, name, {k: v for k, v in getattr(self, name).items() if v["owner_id"] != owner_id})
            self.owners.pop(owner_id, None)
            self._write()

    # ----- saved designs: every call names the owner, so nobody can reach someone else's -----
    def _design(self, design_id, owner_id):
        d = self.designs.get(design_id)
        return d if d and d["owner_id"] == owner_id else None

    def create_design(self, owner_id, kind, data):
        with self.lock:
            if sum(d["owner_id"] == owner_id for d in self.designs.values()) >= MAX_DESIGNS:
                raise ValueError(TOO_MANY_DESIGNS)
            d = new_design(owner_id, kind, data)
            self.designs[d["id"]] = d
            self._write()
            return copy.deepcopy(d)

    def get_design(self, design_id, owner_id):
        with self.lock:
            return copy.deepcopy(self._design(design_id, owner_id))

    def update_design(self, design_id, owner_id, data):
        """The changed design, or None when this owner has no such design."""
        with self.lock:
            d = self._design(design_id, owner_id)
            if d:
                d.update(data=copy.deepcopy(data), updated_at=now_iso())
                self._write()
            return copy.deepcopy(d)

    def list_designs(self, owner_id):
        with self.lock:
            mine = [copy.deepcopy(d) for d in self.designs.values() if d["owner_id"] == owner_id]
        return sorted(mine, key=lambda d: d["updated_at"], reverse=True)

    def delete_design(self, design_id, owner_id):
        with self.lock:
            if not self._design(design_id, owner_id):
                return False
            del self.designs[design_id]
            self._write()
            return True

    def next_order_id(self):
        with self.lock:
            return max((o.get("id", 0) for o in self.orders), default=0) + 1

    def add_order(self, order):
        with self.lock:
            self.orders.append(dict(order))
            self._write()

    def set_order_status(self, order_id, status, extra=None):
        with self.lock:
            for o in self.orders:
                if o.get("id") == order_id:
                    o["status"] = status
                    o.update(extra or {})
            self._write()

    # ----- Premium payments (payments.py). Kept when an account is deleted: they are money records -----
    def create_payment(self, order_id, owner_id, amount):
        with self.lock:
            self.payments[order_id] = {"id": order_id, "owner_id": owner_id, "amount": amount,
                                       "status": "created", "created_at": now_iso()}
            self._write()

    def get_payment(self, order_id):
        p = self.payments.get(order_id)
        return dict(p) if p else None

    def mark_payment_paid(self, order_id, payment_id):
        """True only the first time: the order was waiting and is now paid. False if unknown or already paid."""
        with self.lock:
            p = self.payments.get(order_id)
            if not p or p.get("status") != "created":
                return False
            p.update(status="paid", payment_id=payment_id, paid_at=now_iso())
            self._write()
            return True


class MongoStore:
    """MongoDB storage. Collections: menus, meta (which menu is the latest), orders, counters (order numbers), designs, grants, tokens."""

    def __init__(self, url):
        try:
            from pymongo import MongoClient, ReturnDocument, ASCENDING
        except ImportError:
            sys.exit("MONGO_URL is set but pymongo is not installed. Run:  python -m pip install pymongo")
        self._after = ReturnDocument.AFTER
        try:
            self.client = MongoClient(url, serverSelectionTimeoutMS=8000, appname="restaurant-studio")
            self.client.admin.command("ping")
        except Exception as e:
            sys.exit("Could not connect to MongoDB: " + str(e).split(",")[0] +
                     "\n  Check MONGO_URL (user name and password) and Atlas > Network Access (allow 0.0.0.0/0).")
        try:
            db = self.client.get_default_database()
        except Exception:
            db = None
        if db is None:
            db = self.client["restaurant_studio"]
        self.db = db
        self.name = "MongoDB (database '" + db.name + "')"
        self.menus, self.meta, self.orders, self.counters = db.menus, db.meta, db.orders, db.counters
        self.owners, self.sessions, self.designs = db.owners, db.sessions, db.designs
        self.grants, self.tokens = db.grants, db.tokens
        self.payments = db.payments
        self.payments.create_index("owner_id")
        self.tokens.create_index("expires", expireAfterSeconds=0)     # Mongo deletes tokens once they expire
        self.grants.create_index("owner_id")
        self.designs.create_index([("owner_id", ASCENDING), ("updated_at", ASCENDING)])
        self.orders.create_index([("slug", ASCENDING), ("created_at", ASCENDING)])
        # sparse: owners who log in by phone have no email (and email owners have no phone)
        self._unique_sparse_index("email")
        self._unique_sparse_index("phone")
        self.sessions.create_index("expires", expireAfterSeconds=0)   # Mongo deletes sessions once they expire
        self._import_json_once()

    def _unique_sparse_index(self, field):
        from pymongo.errors import OperationFailure
        try:
            self.owners.create_index(field, unique=True, sparse=True)
        except OperationFailure:
            # An older non-sparse index with the same name: replace it
            self.owners.drop_index(field + "_1")
            self.owners.create_index(field, unique=True, sparse=True)

    def _import_json_once(self):
        """First start with an empty database: bring over the menus and orders from data/state.json."""
        if self.menus.estimated_document_count() or self.orders.estimated_document_count():
            return
        state = _read_json_file()
        if not state:
            return
        menus = state.get("menus") or {}
        orders = state.get("orders") or []
        for slug, data in menus.items():
            self.menus.replace_one({"_id": slug}, {"_id": slug, "data": data, "updated_at": now_iso()}, upsert=True)
        latest = state.get("latest")
        latest_slug = next((s for s, d in menus.items() if d == latest), None)
        if latest_slug:
            self.meta.replace_one({"_id": "latest"}, {"_id": "latest", "slug": latest_slug}, upsert=True)
        for o in orders:
            if "id" in o:
                self.orders.replace_one({"_id": o["id"]}, {**o, "_id": o["id"]}, upsert=True)
        top = max((o.get("id", 0) for o in orders), default=0)
        self.counters.update_one({"_id": "orders"}, {"$max": {"seq": top}}, upsert=True)
        print(f" Imported {len(menus)} menu(s) and {len(orders)} order(s) from {DATA_FILE} into MongoDB")

    @staticmethod
    def _clean(doc):
        doc.pop("_id", None)
        return doc

    def load(self):
        menus = {d["_id"]: d.get("data") for d in self.menus.find()}
        latest_doc = self.meta.find_one({"_id": "latest"})
        latest = menus.get(latest_doc["slug"]) if latest_doc else None
        orders = [self._clean(o) for o in self.orders.find().sort("_id", 1)]
        return latest, menus, orders

    def menu_owners(self):
        return {d["_id"]: d["owner_id"] for d in self.menus.find({"owner_id": {"$ne": None}}, {"owner_id": 1}) if d.get("owner_id")}

    def save_menu(self, slug, data, owner_id=None):
        update = {"data": data, "updated_at": now_iso()}
        if owner_id:
            update["owner_id"] = owner_id
        self.menus.update_one({"_id": slug}, {"$set": update}, upsert=True)
        self.meta.replace_one({"_id": "latest"}, {"_id": "latest", "slug": slug}, upsert=True)

    # ----- owners and sessions -----
    def create_owner(self, email, pw_hash, salt):
        from pymongo.errors import DuplicateKeyError
        oid = uuid.uuid4().hex
        try:
            self.owners.insert_one({"_id": oid, "email": email, "pw_hash": pw_hash, "salt": salt, "created_at": now_iso()})
        except DuplicateKeyError:
            raise ValueError("EMAIL_TAKEN")
        return oid

    def _owner(self, doc):      # also used for designs: "_id" becomes "id"
        if not doc:
            return None
        doc["id"] = doc.pop("_id")
        return doc

    def get_owner_by_email(self, email):
        return self._owner(self.owners.find_one({"email": email}))

    def create_owner_phone(self, phone):
        from pymongo.errors import DuplicateKeyError
        oid = uuid.uuid4().hex
        try:
            self.owners.insert_one({"_id": oid, "phone": phone, "created_at": now_iso()})
        except DuplicateKeyError:
            return self.get_owner_by_phone(phone)["id"]
        return oid

    def get_owner_by_phone(self, phone):
        return self._owner(self.owners.find_one({"phone": phone}))

    def set_owner_plan(self, owner_id, until_iso):
        self.owners.update_one({"_id": owner_id}, {"$set": {"plan_until": until_iso}})

    # Free-plan counters: {"logo": [names], "menucard": [names], "ocr": int}
    def set_owner_usage(self, owner_id, usage):
        self.owners.update_one({"_id": owner_id}, {"$set": {"usage": usage}})

    def get_owner(self, owner_id):
        return self._owner(self.owners.find_one({"_id": owner_id}))

    def create_session(self, token_hash, owner_id, expires):
        self.sessions.insert_one({"_id": token_hash, "owner_id": owner_id, "expires": expires})

    def get_session(self, token_hash):
        sess = self.sessions.find_one({"_id": token_hash})
        if not sess:
            return None
        exp = sess["expires"]
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp <= datetime.now(timezone.utc):    # the TTL cleanup runs about once a minute, so check here too
            return None
        return {"owner_id": sess["owner_id"]}

    def delete_session(self, token_hash):
        self.sessions.delete_one({"_id": token_hash})

    # ----- connected apps (oauth.py) -----
    def save_token(self, token_hash, doc, expires):
        self.tokens.replace_one({"_id": token_hash}, {**doc, "_id": token_hash, "expires": expires}, upsert=True)

    def _live(self, doc):
        """None for a token past its time: the TTL cleanup runs about once a minute, so check here too."""
        if not doc:
            return None
        exp = doc["expires"]
        exp = exp.replace(tzinfo=timezone.utc) if exp.tzinfo is None else exp
        return self._clean(doc) if exp > utc_now() else None

    def get_token(self, token_hash):
        return self._live(self.tokens.find_one({"_id": token_hash}))

    def use_code(self, token_hash):
        """The code as it was before this call, and marks it used. None when unknown or expired."""
        return self._live(self.tokens.find_one_and_update({"_id": token_hash, "kind": "code"}, {"$set": {"used": True}}))

    def create_grant(self, grant):
        self.grants.insert_one({**{k: v for k, v in grant.items() if k != "id"}, "_id": grant["id"]})

    def get_grant(self, grant_id):
        return self._owner(self.grants.find_one({"_id": grant_id}))

    def list_grants(self, owner_id):
        return [self._owner(g) for g in self.grants.find({"owner_id": owner_id}).sort("created_at", 1)]

    def delete_grant(self, grant_id, owner_id):
        """Disconnects the app: its tokens stop working at once."""
        if not self.grants.delete_one({"_id": grant_id, "owner_id": owner_id}).deleted_count:
            return False
        self.tokens.delete_many({"grant_id": grant_id})
        return True

    def delete_owner(self, owner_id, slugs):
        """Deletes the account and everything that belongs to it. slugs: the owner's online menus."""
        slugs = list(slugs)
        self.orders.delete_many({"slug": {"$in": slugs}})
        self.meta.delete_one({"_id": "latest", "slug": {"$in": slugs}})
        for c in (self.menus, self.designs, self.grants, self.tokens, self.sessions):
            c.delete_many({"owner_id": owner_id})
        self.owners.delete_one({"_id": owner_id})        # last, so a failure part-way can be tried again

    # ----- saved designs: every query names the owner, so nobody can reach someone else's -----
    def create_design(self, owner_id, kind, data):
        if self.designs.count_documents({"owner_id": owner_id}) >= MAX_DESIGNS:
            raise ValueError(TOO_MANY_DESIGNS)
        d = new_design(owner_id, kind, data)
        self.designs.insert_one({**{k: v for k, v in d.items() if k != "id"}, "_id": d["id"]})
        return d

    def get_design(self, design_id, owner_id):
        return self._owner(self.designs.find_one({"_id": design_id, "owner_id": owner_id}))

    def update_design(self, design_id, owner_id, data):
        """The changed design, or None when this owner has no such design."""
        return self._owner(self.designs.find_one_and_update({"_id": design_id, "owner_id": owner_id},
                                                            {"$set": {"data": data, "updated_at": now_iso()}}, return_document=self._after))

    def list_designs(self, owner_id):
        return [self._owner(d) for d in self.designs.find({"owner_id": owner_id}).sort("updated_at", -1)]

    def delete_design(self, design_id, owner_id):
        return self.designs.delete_one({"_id": design_id, "owner_id": owner_id}).deleted_count > 0

    def next_order_id(self):
        doc = self.counters.find_one_and_update({"_id": "orders"}, {"$inc": {"seq": 1}}, upsert=True, return_document=self._after)
        return int(doc["seq"])

    def add_order(self, order):
        self.orders.insert_one({**order, "_id": order["id"]})

    def set_order_status(self, order_id, status, extra=None):
        self.orders.update_one({"_id": order_id}, {"$set": {**(extra or {}), "status": status, "updated_at": now_iso()}})

    # ----- Premium payments (payments.py). Kept when an account is deleted: they are money records -----
    def create_payment(self, order_id, owner_id, amount):
        self.payments.insert_one({"_id": order_id, "owner_id": owner_id, "amount": amount,
                                  "status": "created", "created_at": now_iso()})

    def get_payment(self, order_id):
        return self._owner(self.payments.find_one({"_id": order_id}))

    def mark_payment_paid(self, order_id, payment_id):
        """True only the first time: the order was waiting and is now paid. False if unknown or already paid."""
        doc = self.payments.find_one_and_update({"_id": order_id, "status": "created"},
                                                {"$set": {"status": "paid", "payment_id": payment_id, "paid_at": now_iso()}})
        return doc is not None


def get_store():
    load_env_file()
    url = os.environ.get("MONGO_URL", "").strip()
    return MongoStore(url) if url else JsonStore()
