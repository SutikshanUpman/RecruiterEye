import sys
from unittest.mock import Mock

import pytest
import requests
from fastapi.testclient import TestClient

from backend.main import app
from backend.routers import payments

client = TestClient(app)


def _mock_response(payload: dict, status: int = 200):
    resp = Mock()
    resp.status_code = status
    resp.json.return_value = payload
    resp.raise_for_status.return_value = None
    return resp


def test_payments_unconfigured(monkeypatch):
    config = sys.modules["backend.core.config"]
    monkeypatch.setattr(config, "PAYPAL_CLIENT_ID", None, raising=False)
    monkeypatch.setattr(config, "PAYPAL_CLIENT_SECRET", None, raising=False)

    status = client.get("/payments/status")
    assert status.status_code == 200
    assert status.json() == {"configured": False, "mode": "sandbox", "amount": "5.00", "currency": "USD"}

    create = client.post("/payments/create-order")
    assert create.status_code == 503
    assert "not configured" in create.json()["detail"].lower()


def test_create_order_uses_sandbox_and_server_price(monkeypatch):
    config = sys.modules["backend.core.config"]
    monkeypatch.setattr(config, "PAYPAL_CLIENT_ID", "fake-id", raising=False)
    monkeypatch.setattr(config, "PAYPAL_CLIENT_SECRET", "fake-secret", raising=False)

    post_mock = Mock(side_effect=[
        _mock_response({"access_token": "tok-123"}),
        _mock_response({
            "id": "ORDER-12345",
            "status": "CREATED",
            "links": [{"rel": "approve", "href": "https://www.sandbox.paypal.com/checkoutnow?token=ORDER-12345"}],
        }),
    ])
    monkeypatch.setattr(payments.requests, "post", post_mock)

    response = client.post("/payments/create-order")
    assert response.status_code == 200
    assert response.json() == {
        "order_id": "ORDER-12345",
        "status": "CREATED",
        "approve_url": "https://www.sandbox.paypal.com/checkoutnow?token=ORDER-12345",
        "mode": "sandbox",
    }
    order_call = post_mock.call_args_list[1]
    assert order_call.args[0] == "https://api-m.sandbox.paypal.com/v2/checkout/orders"
    assert order_call.kwargs["json"]["purchase_units"][0]["amount"] == {"currency_code": "USD", "value": "5.00"}


def test_capture_order_completes(monkeypatch):
    config = sys.modules["backend.core.config"]
    monkeypatch.setattr(config, "PAYPAL_CLIENT_ID", "fake-id", raising=False)
    monkeypatch.setattr(config, "PAYPAL_CLIENT_SECRET", "fake-secret", raising=False)

    post_mock = Mock(side_effect=[
        _mock_response({"access_token": "tok-123"}),
        _mock_response({"id": "ORDER-12345", "status": "COMPLETED"}),
    ])
    monkeypatch.setattr(payments.requests, "post", post_mock)

    response = client.post("/payments/capture-order/ORDER-12345")
    assert response.status_code == 200
    assert response.json() == {"order_id": "ORDER-12345", "status": "COMPLETED", "mode": "sandbox"}


@pytest.mark.parametrize("bad_id", ["abc", "bad_id!", "a" * 65])
def test_capture_order_rejects_invalid_id(monkeypatch, bad_id):
    post_mock = Mock()
    monkeypatch.setattr(payments.requests, "post", post_mock)
    assert client.post(f"/payments/capture-order/{bad_id}").status_code == 422
    post_mock.assert_not_called()


@pytest.mark.parametrize("error,expected", [
    (requests.Timeout("secret"), 504),
    (requests.ConnectionError("secret"), 502),
])
def test_payments_errors_are_safe(monkeypatch, error, expected):
    config = sys.modules["backend.core.config"]
    monkeypatch.setattr(config, "PAYPAL_CLIENT_ID", "fake-id", raising=False)
    monkeypatch.setattr(config, "PAYPAL_CLIENT_SECRET", "fake-secret", raising=False)
    monkeypatch.setattr(payments.requests, "post", Mock(side_effect=error))

    response = client.post("/payments/create-order")
    assert response.status_code == expected
    assert "secret" not in response.text
