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
"""
import json
import os
import urllib.error
import urllib.request

API_URL = "https://premiumcrmback.scribbleandconnect.com/api/v1/chatbot/message"

# Until our own template is approved: WhatsApp's sample template (Portuguese, image + 4 text blanks)
DEFAULT_TEMPLATE = "sample_movie_ticket_confirmation"
DEFAULT_LANG = "pt_BR"
DEFAULT_FIELDS = "name,kind,brand,link"


def api_token():
    """The CRM's JWT token. Pasting it with "Bearer " in front, or in quotes, works too."""
    key = os.environ.get("WHATSAPP_API_KEY", "").strip().strip('"').strip("'").strip()
    if key.lower().startswith("bearer "):
        key = key[7:].strip()
    return key


def is_configured():
    return bool(api_token())


def build_message(phone, image_url, values):
    """The JSON body the API expects. values: {"name", "kind", "brand", "link"} -> text blanks in template order."""
    fields = [f.strip() for f in (os.environ.get("WHATSAPP_TEMPLATE_FIELDS") or DEFAULT_FIELDS).split(",") if f.strip()]
    # WhatsApp refuses an empty text blank, so a missing value becomes "-"
    texts = [{"type": "text", "text": str(values.get(f) or "-")[:200]} for f in fields]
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


def send_template(phone, image_url, values):
    """Sends the message. Returns (True, "") or (False, a short reason for the server log)."""
    key = api_token()
    if not key:
        return False, "WHATSAPP_API_KEY is not set"
    body = json.dumps(build_message(phone, image_url, values)).encode("utf-8")
    # The CRM token (a JWT) goes in both usual places: x-api-key (as in the API's example) and Authorization: Bearer
    req = urllib.request.Request(API_URL, data=body, method="POST",
                                 headers={"x-api-key": key, "Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read(4000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        text = e.read(500).decode("utf-8", errors="replace")
        if "1010" in text or "cloudflare" in text.lower():
            hint = " (Cloudflare in front of the CRM blocked this server: ask the CRM team to allow it)"
        elif e.code in (401, 403):
            hint = " (the token is wrong or has expired: get a new one from the CRM)"
        else:
            hint = ""
        return False, f"HTTP {e.code}{hint}: {text}"
    except (urllib.error.URLError, OSError) as e:
        return False, f"Could not reach the WhatsApp service: {e}"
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
    values = {"name": "Spice Garden", "kind": "logo", "brand": "Gourmet Studio", "link": site + "/spice-garden.html"}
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
