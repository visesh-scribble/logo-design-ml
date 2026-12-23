"""Razorpay: owners pay ₹100 for 30 days of Premium (one payment, no auto-renewal).

How a payment goes:
  1. POST /api/plan/order    the server creates a Razorpay order for the fixed price (the browser never sends an amount)
  2. Razorpay Checkout       opens in the browser; the owner pays by UPI, card or netbanking
  3. POST /api/plan/verify   the browser hands back Razorpay's signed answer; the server checks the signature
  4. POST /api/razorpay/webhook   Razorpay tells the server directly too, in case the owner closed the tab
Steps 3 and 4 both credit the same order at most once (storage: mark_payment_paid).

Settings (restaurant-studio/.env locally, Render > Environment when hosted):
  RAZORPAY_KEY_ID           rzp_test_... or rzp_live_...  (Dashboard > Account & Settings > API Keys)
  RAZORPAY_KEY_SECRET       the key's secret. Without the ID and the secret, payments are switched off.
  RAZORPAY_WEBHOOK_SECRET   the secret typed when adding the webhook (Dashboard > Webhooks). Without it the
                            webhook is off, and only the browser's confirmation (step 3) credits payments.
"""
import base64
import hashlib
import hmac
import json
import os
import urllib.error
import urllib.request

API_URL = "https://api.razorpay.com/v1"
PLAN_PRICE_PAISE = 10000          # ₹100
CURRENCY = "INR"


class PaymentError(Exception):
    """Razorpay could not be reached or refused the request. The message is safe to show."""


def _setting(name):
    return os.environ.get(name, "").strip().strip('"').strip("'").strip()


def key_id():
    return _setting("RAZORPAY_KEY_ID")


def enabled():
    return bool(key_id() and _setting("RAZORPAY_KEY_SECRET"))


def webhook_enabled():
    return bool(_setting("RAZORPAY_WEBHOOK_SECRET"))


def create_order(amount_paise, receipt, notes=None):
    """Creates a Razorpay order and returns it ({id, amount, currency, status, ...})."""
    body = json.dumps({"amount": int(amount_paise), "currency": CURRENCY, "receipt": str(receipt)[:40],
                       "notes": notes or {}}).encode("utf-8")
    login = base64.b64encode(f"{key_id()}:{_setting('RAZORPAY_KEY_SECRET')}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(API_URL + "/orders", data=body, method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": "Basic " + login})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            order = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            why = json.loads(e.read().decode("utf-8")).get("error", {}).get("description", "")
        except Exception:
            why = ""
        if e.code == 401:
            raise PaymentError("Razorpay refused the API keys. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.") from None
        raise PaymentError(f"Razorpay error {e.code}" + (f": {why}" if why else "")) from None
    except (urllib.error.URLError, OSError, ValueError) as e:
        raise PaymentError("Could not reach Razorpay. Please try again.") from e
    if not order.get("id"):
        raise PaymentError("Razorpay did not return an order.")
    return order


def _sign(secret, message):
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_payment(order_id, payment_id, signature):
    """True when Checkout's razorpay_signature really comes from Razorpay for this order and payment."""
    secret = _setting("RAZORPAY_KEY_SECRET")
    if not (secret and order_id and payment_id and signature):
        return False
    expected = _sign(secret, f"{order_id}|{payment_id}".encode("utf-8"))
    return hmac.compare_digest(expected, str(signature))


def verify_webhook(raw_body, signature):
    """True when the X-Razorpay-Signature header matches the raw request body."""
    secret = _setting("RAZORPAY_WEBHOOK_SECRET")
    if not (secret and signature):
        return False
    return hmac.compare_digest(_sign(secret, raw_body), str(signature))
