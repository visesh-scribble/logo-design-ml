"""
Logos and menu cards made on the server: asks the drawing service (renderer/) for the picture and keeps it
for an hour behind a private link. The designs themselves are saved by storage.py.

RENDER_URL     where the drawing service runs (default http://127.0.0.1:8090)
RENDER_SECRET  password shared with it; without it nothing can be drawn
"""

import http.client
import json
import os
import re
import secrets
import sys
import time
import urllib.error
import urllib.request

from storage import DATA_DIR

FORMATS = {"png": "image/png", "jpg": "image/jpeg", "pdf": "application/pdf"}
FILES_DIR = os.path.join(DATA_DIR, "design-files")
LINK = "/design-file/"
KEEP_SECONDS = 3600
DRAW_TIMEOUT = 60
# <design id>-<random>.<ext>: the random part can't be guessed, the id lets a deleted design take its files along
_NAME = re.compile(r"([0-9a-f]{32})-[A-Za-z0-9_-]{32}\.(png|jpg|pdf)")


class BadDesign(Exception):
    """Something in the design is wrong; the message can be shown to the user."""


class DrawingDown(Exception):
    """The drawing service is off, busy or failed. The message is safe to show; the reason is in the log."""


def draw(kind, data, fmt, size=None):
    """The finished picture (bytes) of a "logo" or "menucard"."""
    down = DrawingDown("Drawing isn't working right now. Please try again in a few minutes.")
    secret = os.environ.get("RENDER_SECRET", "").strip()
    if not secret:
        print(" Drawing: RENDER_SECRET is not set", file=sys.stderr, flush=True)
        raise down
    url = (os.environ.get("RENDER_URL", "").strip() or "http://127.0.0.1:8090").rstrip("/") + "/render"
    body = {**data, "type": kind, "format": fmt, **({"size": size} if size else {})}
    req = urllib.request.Request(url, json.dumps(body).encode("utf-8"),
                                 {"Content-Type": "application/json", "Authorization": "Bearer " + secret})
    try:
        with urllib.request.urlopen(req, timeout=DRAW_TIMEOUT) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        with e:
            answer = e.read(2000)
        if e.code == 400:
            try:
                raise BadDesign(str(json.loads(answer)["error"]))
            except (ValueError, KeyError, TypeError):
                pass
        why = f"{e.code} {answer[:200]!r}"
    except (OSError, http.client.HTTPException) as e:
        why = str(e)
    print(f" Drawing failed: {why}", file=sys.stderr, flush=True)
    raise down


def _expired(path):
    return time.time() - os.path.getmtime(path) > KEEP_SECONDS


def _remove(wanted):
    try:
        names = os.listdir(FILES_DIR)
    except OSError:
        return
    for name in names:
        path = os.path.join(FILES_DIR, name)
        try:
            if _NAME.fullmatch(name.removesuffix(".json")) and wanted(name, path):
                os.remove(path)
        except OSError:
            pass            # already gone


def delete_old_files():
    _remove(lambda name, path: _expired(path))


def save_file(design, content, fmt):
    """Keeps the picture for KEEP_SECONDS and returns its private path, e.g. /design-file/<id>-<random>.png"""
    if fmt not in FORMATS:
        raise ValueError("Unknown format")
    os.makedirs(FILES_DIR, exist_ok=True)
    delete_old_files()
    name = f"{design['id']}-{secrets.token_urlsafe(24)}.{fmt}"
    title = re.sub(r"[^a-z0-9]+", "_", str((design["data"].get("brand") or {}).get("name", "")).lower()).strip("_")[:60]
    nice = f"{title or 'dmenu'}_{'logo' if design['type'] == 'logo' else 'menu_card'}.{fmt}"
    with open(os.path.join(FILES_DIR, name + ".json"), "w", encoding="utf-8") as f:
        json.dump({"file_name": nice}, f)
    with open(os.path.join(FILES_DIR, name), "wb") as f:
        f.write(content)
    return LINK + name


def open_file(name):
    """(bytes, content type, download name) for a link that is still valid, else None."""
    m = _NAME.fullmatch(name)
    path = os.path.join(FILES_DIR, name)
    if not m:
        return None
    try:
        if _expired(path):
            return None
        with open(path, "rb") as f:
            content = f.read()
        with open(path + ".json", encoding="utf-8") as f:
            nice = json.load(f)["file_name"]
    except (OSError, ValueError, KeyError):
        return None
    return content, FORMATS[m.group(2)], nice


def delete_files(design_id):
    _remove(lambda name, path: name.startswith(design_id + "-"))
