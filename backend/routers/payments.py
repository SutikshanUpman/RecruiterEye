import re

import requests
from fastapi import APIRouter, HTTPException

from backend.core.errors import ReviewError

router = APIRouter(prefix="/payments", tags=["payments"])

# Strictly PayPal Sandbox — real paisa kabhi charge nahi hoga.
SANDBOX_BASE_URL = "https://api-m.sandbox.paypal.com"
REQUEST_TIMEOUT_SECONDS = 15
# Price hamesha server pe fix rakho; browser se aaya price kabhi trust mat karo.
DEMO_AMOUNT = "5.00"
DEMO_CURRENCY = "USD"
ORDER_ID_PATTERN = re.compile(r"^[A-Za-z0-9-]+$")


def _get_credentials() -> tuple[str, str]:
    # Lazy import taaki /health aur tests bina PayPal keys ke chal sakein.
    from backend.core import config

    if not config.PAYPAL_CLIENT_ID or not config.PAYPAL_CLIENT_SECRET:
        raise ReviewError("PayPal Sandbox is not configured on the server.", 503)
    return config.PAYPAL_CLIENT_ID, config.PAYPAL_CLIENT_SECRET


def _get_access_token() -> str:
    """Client ID + Secret se PayPal Sandbox ka short-lived OAuth token leta hai."""
    client_id, client_secret = _get_credentials()
    response = requests.post(
        f"{SANDBOX_BASE_URL}/v1/oauth2/token",
        auth=(client_id, client_secret),
        data={"grant_type": "client_credentials"},
        timeout=REQUEST_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    token = response.json().get("access_token")
    if not token:
        raise ReviewError("PayPal Sandbox did not return an access token.", 502)
    return token


@router.get("/status")
def payment_status() -> dict:
    """Batata hai ki Sandbox keys set hain ya nahi (keys kabhi return nahi karta)."""
    from backend.core import config

    configured = bool(config.PAYPAL_CLIENT_ID and config.PAYPAL_CLIENT_SECRET)
    return {
        "configured": configured,
        "mode": "sandbox",
        "amount": DEMO_AMOUNT,
        "currency": DEMO_CURRENCY,
    }


@router.post("/create-order")
def create_order() -> dict:
    """PayPal Sandbox mein $5.00 ka demo order banata hai aur approval link deta hai."""
    try:
        token = _get_access_token()
        response = requests.post(
            f"{SANDBOX_BASE_URL}/v2/checkout/orders",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "intent": "CAPTURE",
                "purchase_units": [
                    {"amount": {"currency_code": DEMO_CURRENCY, "value": DEMO_AMOUNT}}
                ],
            },
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        data = response.json()
        order_id = data.get("id")
        if not order_id:
            raise ReviewError("PayPal Sandbox returned an invalid order response.", 502)
        approve_url = next(
            (link.get("href") for link in data.get("links", []) if link.get("rel") == "approve"),
            None,
        )
        return {
            "order_id": order_id,
            "status": data.get("status", "CREATED"),
            "approve_url": approve_url,
            "mode": "sandbox",
        }
    except ReviewError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    except requests.Timeout as exc:
        raise HTTPException(504, "PayPal Sandbox timed out. Please try again.") from exc
    except (requests.RequestException, ValueError) as exc:
        raise HTTPException(502, "PayPal Sandbox could not create the order.") from exc


@router.post("/capture-order/{order_id}")
def capture_order(order_id: str) -> dict:
    """User approval ke baad Sandbox order ko capture (complete) karta hai."""
    if not (5 <= len(order_id) <= 64 and ORDER_ID_PATTERN.match(order_id)):
        raise HTTPException(422, "Invalid PayPal order ID.")

    try:
        token = _get_access_token()
        response = requests.post(
            f"{SANDBOX_BASE_URL}/v2/checkout/orders/{order_id}/capture",
            headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        data = response.json()
        return {
            "order_id": data.get("id", order_id),
            "status": data.get("status", "UNKNOWN"),
            "mode": "sandbox",
        }
    except ReviewError as exc:
        raise HTTPException(exc.status_code, str(exc)) from exc
    except requests.Timeout as exc:
        raise HTTPException(504, "PayPal Sandbox timed out. Please try again.") from exc
    except (requests.RequestException, ValueError) as exc:
        raise HTTPException(502, "PayPal Sandbox could not capture the order.") from exc
