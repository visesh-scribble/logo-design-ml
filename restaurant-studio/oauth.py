"""
"Connect D Menu": lets an owner give Muse access to their saved designs without sharing their password (OAuth 2.1).

1. Muse sends the owner to /oauth/authorize. They log in, see what Muse asks for and press Allow or Cancel.
2. Muse gets a short code and swaps it at /oauth/token for an access token (1 hour) and a refresh token (30 days after last use).
3. The owner can disconnect at any time in the studio; Muse can do it at /oauth/revoke.

MUSE_CLIENT_ID, MUSE_CLIENT_SECRET   the name and password Muse uses here (secret: at least 20 characters)
MUSE_REDIRECT_URIS                   Muse's return address(es), separated by spaces
Everything here is off until all three are set. Only hashes of codes and tokens are stored.
"""

import base64
import hashlib
import hmac
import html
import json
import os
import re
import secrets
import uuid
from datetime import timedelta
from urllib.parse import parse_qs, unquote_plus, urlencode, urlsplit

import storage

CODE_SECONDS = 5 * 60
ACCESS_SECONDS = 3600
REFRESH_SECONDS = 30 * 86400
READ, WRITE = "designs.read", "designs.write"
SCOPES = [READ, WRITE]
FIELDS = ("client_id", "redirect_uri", "response_type", "scope", "state", "code_challenge", "code_challenge_method", "resource")
PATHS = ("/oauth/authorize", "/oauth/token", "/oauth/revoke")
APP_NAME = "Muse"


class NotAllowed(Exception):
    """The connection is good but doesn't include this permission (view-only)."""


class Stop(Exception):
    """The request can't be trusted enough to send anyone back to the app: show an error page."""


class Refused(Exception):
    """An OAuth error for the app."""
    def __init__(self, code, why="", status=400):
        super().__init__(code)
        self.code, self.why, self.status = code, why, status


def client():
    """{id, secret, redirect_uris} or None when not (safely) set up."""
    cid, secret = (os.environ.get(k, "").strip() for k in ("MUSE_CLIENT_ID", "MUSE_CLIENT_SECRET"))
    uris = [u for u in os.environ.get("MUSE_REDIRECT_URIS", "").split()
            if u.startswith("https://") or re.match(r"http://(localhost|127\.0\.0\.1)[:/]", u)]
    return {"id": cid, "secret": secret, "redirect_uris": uris} if cid and len(secret) >= 20 and uris else None


def _hash(token):
    return hashlib.sha256(str(token).encode("utf-8")).hexdigest()


def _same(a, b):
    return hmac.compare_digest(str(a).encode("utf-8"), str(b).encode("utf-8"))


def one_each(text):
    """Form or query text -> {name: value}. A name given twice is refused, so nothing can be read two ways."""
    try:
        many = parse_qs(text, keep_blank_values=True, max_num_fields=40)
    except ValueError:
        raise Stop("This request isn't valid.")
    if any(len(v) > 1 for v in many.values()):
        raise Stop("This request isn't valid.")
    return {k: v[0] for k, v in many.items()}


# ---------- what Muse reads to find its way ----------
def server_info(base):
    return {"issuer": base, "authorization_endpoint": base + "/oauth/authorize", "token_endpoint": base + "/oauth/token",
            "revocation_endpoint": base + "/oauth/revoke", "response_types_supported": ["code"],
            "grant_types_supported": ["authorization_code", "refresh_token"], "code_challenge_methods_supported": ["S256"],
            "token_endpoint_auth_methods_supported": ["client_secret_post", "client_secret_basic"],
            "scopes_supported": SCOPES, "authorization_response_iss_parameter_supported": True}


def resource_info(base):
    return {"resource": base + "/mcp", "authorization_servers": [base], "scopes_supported": SCOPES, "bearer_methods_supported": ["header"]}


# ---------- the page: log in, then Allow / Cancel ----------
def back(params, base, **result):
    uri = params["redirect_uri"]
    if params.get("state"):
        result["state"] = params["state"]
    return uri + ("&" if urlsplit(uri).query else "?") + urlencode({**result, "iss": base})


def check_request(given, base):
    """The checked request. Stop: don't redirect. Refused: send the error back to the app."""
    c = client()
    p = {k: given[k] for k in FIELDS if k in given}
    if not c or p.get("client_id") != c["id"] or p.get("redirect_uri") not in c["redirect_uris"]:
        raise Stop("This connection request isn't from an app we know. Please go back and try again.")
    if p.get("response_type") != "code":
        raise Refused("unsupported_response_type")
    if p.get("code_challenge_method") != "S256" or not re.fullmatch(r"[A-Za-z0-9_-]{43}", p.get("code_challenge", "")):
        raise Refused("invalid_request", "PKCE with S256 is required")
    scopes = (p.get("scope") or " ".join(SCOPES)).split()
    if not scopes or any(s not in SCOPES for s in scopes):
        raise Refused("invalid_scope")
    if p.get("resource", base + "/mcp").rstrip("/") != base + "/mcp":
        raise Refused("invalid_target")
    return p


def asked_scopes(params):
    asked = (params.get("scope") or " ".join(SCOPES)).split()
    return SCOPES if WRITE in asked else [READ]          # changing a design means seeing it too


def csrf(session, params):
    return hmac.new(session.encode("utf-8"), json.dumps(params, sort_keys=True).encode("utf-8"), hashlib.sha256).hexdigest()


def csrf_ok(session, params, given):
    return bool(session) and _same(csrf(session, params), given)


def new_code(store, owner, params, access):
    scope = asked_scopes(params) if access == "full" else [READ]
    code = secrets.token_urlsafe(32)
    store.save_token(_hash(code), {"kind": "code", "owner_id": owner["id"], "grant_id": uuid.uuid4().hex, "client_id": params["client_id"],
                                   "scope": " ".join(scope), "redirect_uri": params["redirect_uri"], "challenge": params["code_challenge"],
                                   "used": False}, storage.utc_now() + timedelta(seconds=CODE_SECONDS))
    return code


STYLE = """*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#f5f4f2;color:#1f2937;
font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:100%;max-width:420px;background:#fff;border:1px solid #e5e7eb;border-radius:18px;padding:28px;box-shadow:0 8px 30px rgba(0,0,0,.08)}
img{height:34px;display:block;margin-bottom:14px}h1{font-size:1.4rem;line-height:1.25;margin:0 0 8px}p{margin:0 0 14px}
.mute{color:#57606a;font-size:.9rem}ul{margin:0 0 16px;padding-left:20px}label{display:block;font-weight:600;font-size:.9rem;margin:0 0 12px}
input[type=email],input[type=password]{display:block;width:100%;margin-top:4px;padding:11px 12px;font:inherit;border:1px solid #9ca3af;border-radius:10px}
.pick{display:flex;gap:10px;align-items:flex-start;border:1px solid #d1d5db;border-radius:12px;padding:12px}
.pick small{display:block;font-weight:400;color:#57606a}.pick input{margin-top:4px}
button{width:100%;padding:12px;font:inherit;font-weight:700;border-radius:11px;border:1px solid #9ca3af;background:#fff;color:#1f2937;cursor:pointer;margin-top:10px}
button.go{background:#c81e1e;border-color:#c81e1e;color:#fff}button.link{border:0;padding:6px;font-weight:600;text-decoration:underline}
:focus-visible{outline:3px solid #2563eb;outline-offset:2px}.err{background:#fee2e2;color:#991b1b;border-radius:10px;padding:10px 12px}"""


def _page(title, body):
    return (f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<meta name="robots" content="noindex"><title>{html.escape(title)}</title><style>{STYLE}</style></head>'
            f'<body><main><img src="/brand/dmenus-mark.png" alt="D Menu"><h1>{html.escape(title)}</h1>{body}</main></body></html>')


def _hidden(values):
    return "".join(f'<input type="hidden" name="{html.escape(k)}" value="{html.escape(v)}">' for k, v in values.items())


def error_page(message):
    return _page("Can't connect", f'<p role="alert">{html.escape(message)}</p>')


def login_page(params, error="", email=""):
    err = f'<p class="err" role="alert">{html.escape(error)}</p>' if error else ""
    return _page(f"Connect D Menu to {APP_NAME}", f"""<p class="mute">Log in to your D Menu account first. {APP_NAME} never sees your password.</p>{err}
<form method="post" action="/oauth/authorize">{_hidden(params)}
<label>Email<input type="email" name="email" autocomplete="email" required maxlength="200" value="{html.escape(email)}"></label>
<label>Password<input type="password" name="password" autocomplete="current-password" required minlength="8" maxlength="200"></label>
<button class="go" name="action" value="login">Log in</button>
<button name="action" value="signup">Create a new account</button></form>""")


def consent_page(params, owner_label, token):
    choice = """<label class="pick"><input type="radio" name="access" value="full" checked><span>Make and change designs, and put your menu online
<small>Create, change and delete your logos and menu cards. Put a menu card online, where anyone can see it. Downloads count towards your plan.</small></span></label>
<label class="pick"><input type="radio" name="access" value="read"><span>View only<small>See your saved designs. Nothing can be changed.</small></span></label>"""
    if WRITE not in asked_scopes(params):
        choice = '<input type="hidden" name="access" value="read"><ul><li>See your saved logos and menu cards. Nothing can be changed.</li></ul>'
    return _page(f"Allow {APP_NAME} to use D Menu?", f"""<p class="mute">Logged in as <b>{html.escape(owner_label)}</b></p>
<form method="post" action="/oauth/authorize">{_hidden({**params, "csrf": token})}{choice}
<p class="mute">{APP_NAME} can't see your password or orders, and can't change an online menu you made or edited on the D Menu website. You can disconnect at any time in D Menu: account button, then Privacy.</p>
<button class="go" name="action" value="allow">Allow</button><button name="action" value="cancel">Cancel</button>
<button class="link" name="action" value="switch">Use another account</button></form>""")


def page_headers(params=None):
    # After Allow the browser is sent on to the app, so its address must be allowed as a form target too
    u = urlsplit((params or {}).get("redirect_uri", ""))
    target = f" {u.scheme}://{u.netloc}" if u.netloc else ""
    return {"Content-Security-Policy": f"default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'{target}; "
                                       "frame-ancestors 'none'; base-uri 'none'",
            "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin"}


# ---------- tokens ----------
def check_client(form, authorization=""):
    c = client()
    cid, secret = form.get("client_id", ""), form.get("client_secret", "")
    if authorization[:6].lower() == "basic ":
        try:
            cid, _, secret = base64.b64decode(authorization[6:], validate=True).decode("utf-8").partition(":")
        except ValueError:
            raise Refused("invalid_client", status=401)
        cid, secret = unquote_plus(cid), unquote_plus(secret)
    if not c or not (_same(cid, c["id"]) & _same(secret, c["secret"])):
        raise Refused("invalid_client", status=401)
    return c


def _tokens(store, doc, refresh=None):
    """A new access token (and the refresh token, whose 30 days start again)."""
    keep = {k: doc[k] for k in ("owner_id", "grant_id", "client_id", "scope")}
    access, refresh = secrets.token_urlsafe(32), refresh or secrets.token_urlsafe(32)
    now = storage.utc_now()
    store.save_token(_hash(access), {**keep, "kind": "access"}, now + timedelta(seconds=ACCESS_SECONDS))
    store.save_token(_hash(refresh), {**keep, "kind": "refresh"}, now + timedelta(seconds=REFRESH_SECONDS))
    return {"access_token": access, "token_type": "Bearer", "expires_in": ACCESS_SECONDS, "refresh_token": refresh, "scope": doc["scope"]}


def token(store, form, authorization, base):
    c = check_client(form, authorization)
    if form.get("resource", base + "/mcp").rstrip("/") != base + "/mcp":
        raise Refused("invalid_target")
    kind = form.get("grant_type")
    if kind == "authorization_code":
        doc = store.use_code(_hash(form.get("code", "")))
        if not doc or doc["client_id"] != c["id"]:
            raise Refused("invalid_grant")
        if doc["used"]:                                  # a code used twice may be stolen: cut the whole connection
            store.delete_grant(doc["grant_id"], doc["owner_id"])
            raise Refused("invalid_grant")
        made = base64.urlsafe_b64encode(hashlib.sha256(form.get("code_verifier", "").encode("utf-8")).digest()).rstrip(b"=").decode()
        if form.get("redirect_uri") != doc["redirect_uri"] or not _same(made, doc["challenge"]) or not store.get_owner(doc["owner_id"]):
            raise Refused("invalid_grant")
        store.create_grant({"id": doc["grant_id"], "owner_id": doc["owner_id"], "client_id": c["id"], "name": APP_NAME,
                            "scope": doc["scope"], "created_at": storage.now_iso()})
        return _tokens(store, doc)
    if kind == "refresh_token":
        given = form.get("refresh_token", "")
        doc = store.get_token(_hash(given))
        if not doc or doc["kind"] != "refresh" or doc["client_id"] != c["id"] or not store.get_grant(doc["grant_id"]):
            raise Refused("invalid_grant")
        if form.get("scope") and not set(form["scope"].split()) <= set(doc["scope"].split()):
            raise Refused("invalid_scope")
        return _tokens(store, doc, given)
    raise Refused("unsupported_grant_type")


def revoke(store, form, authorization):
    check_client(form, authorization)
    doc = store.get_token(_hash(form.get("token", "")))
    if doc and doc["kind"] in ("access", "refresh"):
        store.delete_grant(doc["grant_id"], doc["owner_id"])


def check_access(store, authorization, scope):
    """{owner, grant_id, scope} for a good "Bearer ..." header, None when it isn't valid (any more).
    NotAllowed when the owner didn't give this permission."""
    authorization = str(authorization or "")
    if authorization[:7].lower() != "bearer ":
        return None
    doc = store.get_token(_hash(authorization[7:].strip()))
    if not doc or doc["kind"] != "access" or not store.get_grant(doc["grant_id"]):
        return None
    owner = store.get_owner(doc["owner_id"])
    if not owner:
        return None
    if scope not in doc["scope"].split():
        raise NotAllowed('This connection is view-only. To make or change designs, connect D Menu again and choose "Make and change designs, and put your menu online".')
    return {"owner": owner, "grant_id": doc["grant_id"], "scope": doc["scope"]}
