"""Sends a picture to a WhatsApp number through the Scribble & Connect chatbot API.

WhatsApp only delivers business messages that follow a template Meta has approved in advance.
Our template has an image header and a few text blanks ({{1}}, {{2}}, ...).

Settings (restaurant-studio/.env locally, Render > Environment when hosted):
  WHATSAPP_API_KEY          the CRM's JWT token for sending messages, NOT the WABA ID
                            (required; without it sending is switched off)
  WHATSAPP_TEMPLATE         approved template name
  WHATSAPP_TEMPLATE_LANG    its language code, e.g. en or en_US
  WHATSAPP_TEMPLATE_FIELDS  what fills {{1}}, {{2}}, ... in order, from: name, kind, brand, link
                            e.g. "kind,name" -> {{1}} = "logo", {{2}} = "Spice Garden"
  WHATSAPP_BRAND            the name in "Thank you, ..." at the end of the message (default Gourmet Studio)
"""
import json
import os
import re
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

API_URL = "https://premiumcrmback.scribbleandconnect.com/api/v1/chatbot/message"

# Our approved template: image header + 4 text blanks
#   "Hello {{1}}, Your restaurant designs for {{2}} are ready. ... Online menu link: {{3}} ... Thank you, {{4}}"
#   {{1}} name (typed on the downloads page, else the restaurant name), {{2}} Logo / Menu card / QR code,
#   {{3}} online menu link, {{4}} Gourmet Studio
DEFAULT_TEMPLATE = "restaurant_menu_test"
DEFAULT_LANG = "en"
DEFAULT_FIELDS = "name,kind,link,brand"
DEFAULT_BRAND = "Gourmet Studio"
RETRY_WAIT = 2          # seconds before the one retry when the CRM could not be reached at all


def api_token():
    """The CRM's JWT token. Pasting it with "Bearer " in front, or in quotes, works too."""
    key = os.environ.get("WHATSAPP_API_KEY", "").strip().strip('"').strip("'").strip()
    if key.lower().startswith("bearer "):
        key = key[7:].strip()
    return key


def is_configured():
    return bool(api_token())


def brand_name():
    return os.environ.get("WHATSAPP_BRAND", "").strip() or DEFAULT_BRAND


def clean_text(value):
    """WhatsApp refuses a text blank that is empty or has a line break, a tab or many spaces in a row
    (error 132018): squeeze all white space to single spaces, cut to 200 characters, "-" if empty."""
    text = re.sub(r"\s+", " ", str(value or "")).strip()[:200].strip()
    return text or "-"


def build_message(phone, image_url, values):
    """The JSON body the API expects. values: {"name", "kind", "brand", "link"} -> text blanks in template order."""
    fields = [f.strip() for f in (os.environ.get("WHATSAPP_TEMPLATE_FIELDS") or DEFAULT_FIELDS).split(",") if f.strip()]
    texts = [{"type": "text", "text": clean_text(values.get(f))} for f in fields]
    components = [{"type": "header", "parameters": [{"type": "image", "image": {"link": image_url}}]}]
    if texts:
        components.append({"type": "body", "parameters": texts})
    return {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": phone,
        "type": "template",
        "template": {
            "name": os.environ.get("WHATSAPP_TEMPLATE", "").strip() or DEFAULT_TEMPLATE,
            "language": {"code": os.environ.get("WHATSAPP_TEMPLATE_LANG", "").strip() or DEFAULT_LANG},
            "components": components,
        },
    }


class NotReached(str):
    """An error where nothing reached the CRM (address not found, connection refused), so one more
    try cannot send the message twice. A timeout is NOT one of these: the CRM may have got it."""


def _post_curl(body, headers):
    """POST with the curl program. Returns (status, text), an error string, or None when curl isn't installed.
    The token goes to curl through its stdin config, so it never shows in the server's process list."""
    curl = shutil.which("curl")
    if not curl:
        return None
    quote = lambda v: '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'
    config = "".join(f"header = {quote(k + ': ' + v)}\n" for k, v in headers.items())
    fd, path = tempfile.mkstemp(suffix=".json")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(body)
        p = subprocess.run([curl, "-sS", "--connect-timeout", "10", "--max-time", "60", "-X", "POST", API_URL, "-K", "-",
                            "--data-binary", "@" + path, "-w", "\n%{http_code}"],
                           input=config.encode("utf-8"), capture_output=True, timeout=70)
    except (OSError, subprocess.TimeoutExpired) as e:
        return str(e)
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    if p.returncode != 0:
        err = p.stderr.decode("utf-8", errors="replace").strip() or f"curl exit {p.returncode}"
        # curl 6: address not found, 7: could not connect. 28 (timeout) is not safe to repeat.
        return NotReached(err) if p.returncode in (6, 7) else err
    text, _, code = p.stdout.decode("utf-8", errors="replace").rpartition("\n")
    return (int(code) if code.strip().isdigit() else 0), text


def _post_urllib(body, headers):
    """POST with Python's built-in sender. Returns (status, text) or an error string."""
    req = urllib.request.Request(API_URL, data=body, method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read(4000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read(500).decode("utf-8", errors="replace")
    except urllib.error.URLError as e:
        if isinstance(e.reason, (ConnectionRefusedError, socket.gaierror)):
            return NotReached(str(e))
        return str(e)
    except OSError as e:
        return str(e)


def send_template(phone, image_url, values):
    """Sends the message. Returns (True, "") or (False, a short reason for the server log)."""
    key = api_token()
    if not key:
        return False, "WHATSAPP_API_KEY is not set"
    body = json.dumps(build_message(phone, image_url, values)).encode("utf-8")
    # The CRM token (a JWT) goes in both usual places: x-api-key (as in the API's example) and Authorization: Bearer
    headers = {"x-api-key": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"}
    # curl first (like the API's own example); Python's built-in sender only when curl isn't installed
    for attempt in (1, 2):
        result, via = _post_curl(body, headers), "curl"
        if result is None:
            result, via = _post_urllib(body, headers), "python"
        if not (isinstance(result, NotReached) and attempt == 1):
            break
        time.sleep(RETRY_WAIT)          # a short network blip: one more try, nothing was sent yet
    if isinstance(result, str):
        return False, f"Could not reach the WhatsApp service ({via}): {result}"
    status, text = result
    if status >= 400:
        if "1010" in text or "cloudflare" in text.lower():
            hint = " (Cloudflare in front of the CRM blocked this server: ask the CRM team to allow it)"
        elif status in (401, 403):
            hint = " (the token is wrong or has expired: get a new one from the CRM)"
        else:
            hint = ""
        return False, f"HTTP {status}{hint} [sent with {via}]: {text[:500]}"
    # Some gateways answer 200 with an error inside the JSON
    try:
        data = json.loads(text)
    except ValueError:
        return True, ""
    if isinstance(data, dict) and (data.get("error") or data.get("success") is False):
        return False, text[:500]
    return True, ""


if __name__ == "__main__":
    # python whatsapp.py                      -> only prints the message that would be sent
    # python whatsapp.py --send 9876543210    -> really sends a test message to that WhatsApp number
    #                                            (uses the token from .env and the test picture on the live site)
    import sys
    from storage import load_env_file
    load_env_file()
    site = os.environ.get("PUBLIC_URL", "").strip().rstrip("/") or "https://restaurant-studio.onrender.com"
    values = {"name": "Spice Garden", "kind": "logo", "brand": brand_name(), "link": site + "/spice-garden.html"}
    image = site + "/wa-test.jpg"
    if len(sys.argv) >= 3 and sys.argv[1] == "--send":
        digits = "".join(ch for ch in sys.argv[2] if ch.isdigit())
        phone = "91" + digits if len(digits) == 10 else digits
        if not is_configured():
            sys.exit("WHATSAPP_API_KEY is empty in .env: put the CRM's JWT token there first.")
        ok, why = send_template(phone, image, values)
        print(f"Sent a test message to +{phone}. Check WhatsApp." if ok else "Not sent: " + why)
    else:
        print(json.dumps(build_message("919876543210", image, values), indent=2))
