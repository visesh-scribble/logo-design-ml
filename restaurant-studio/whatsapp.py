"""Sends a picture to a WhatsApp number through the Scribble & Connect chatbot API.

WhatsApp only delivers business messages that follow a template Meta has approved in advance.
Our template has an image header and a few text blanks ({{1}}, {{2}}, ...).

Settings (restaurant-studio/.env locally, Render > Environment when hosted):
  WHATSAPP_API_KEY          the API key (required; without it sending is switched off)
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


def is_configured():
    return bool(os.environ.get("WHATSAPP_API_KEY", "").strip())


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
    key = os.environ.get("WHATSAPP_API_KEY", "").strip()
    if not key:
        return False, "WHATSAPP_API_KEY is not set"
    body = json.dumps(build_message(phone, image_url, values)).encode("utf-8")
    req = urllib.request.Request(API_URL, data=body, method="POST",
                                 headers={"x-api-key": key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            text = r.read(4000).decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code}: {e.read(500).decode('utf-8', errors='replace')}"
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
    # Quick check: python whatsapp.py  -> prints the message that would be sent
    print(json.dumps(build_message("919876543210", "https://restaurant-studio.onrender.com/wa-media/test.jpg",
                                   {"name": "Spice Garden", "kind": "logo", "brand": "Gourmet Studio",
                                    "link": "https://restaurant-studio.onrender.com/spice-garden.html"}), indent=2))
