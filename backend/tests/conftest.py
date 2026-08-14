import os
import pytest
import requests
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

BASE_URL = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") if os.environ.get("EXPO_PUBLIC_BACKEND_URL") else None
if not BASE_URL:
    # fall back to frontend .env
    fe_env = Path(__file__).parent.parent.parent / "frontend" / ".env"
    for line in fe_env.read_text().splitlines():
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture(scope="session")
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def admin_token(api_client):
    r = api_client.post(f"{BASE_URL}/api/auth/admin/login",
                        json={"email": "admin@artis.com", "password": "Admin@123"})
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="session")
def artist_ctx(api_client):
    """Register a fresh artist, complete mock payment. Returns dict with token, user, headers."""
    import uuid
    email = f"TEST_artist_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": "TEST Artist",
        "email": email,
        "mobile": "9999999999",
        "password": "pass1234",
        "bio": "Test bio",
        "pickup_address": "123 Test St",
        "city": "Mumbai",
        "state": "MH",
        "pincode": "400001",
    }
    r = api_client.post(f"{BASE_URL}/api/auth/register", json=payload)
    assert r.status_code == 200, f"register failed: {r.text}"
    data = r.json()
    token = data["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # create order + verify (mock)
    r = api_client.post(f"{BASE_URL}/api/payment/create-order", headers=headers)
    assert r.status_code == 200, r.text
    order_id = r.json()["order_id"]
    r = api_client.post(f"{BASE_URL}/api/payment/verify",
                        headers=headers, json={"order_id": order_id})
    assert r.status_code == 200, r.text

    return {"token": token, "user": data["user"], "headers": headers,
            "email": email, "password": "pass1234", "order_id": order_id}


@pytest.fixture(scope="session")
def unpaid_artist_ctx(api_client):
    """Register another artist WITHOUT paying."""
    import uuid
    email = f"TEST_unpaid_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": "TEST Unpaid",
        "email": email,
        "mobile": "8888888888",
        "password": "pass1234",
        "pickup_address": "456 Test",
        "city": "Delhi",
        "state": "DL",
        "pincode": "110001",
    }
    r = api_client.post(f"{BASE_URL}/api/auth/register", json=payload)
    assert r.status_code == 200
    data = r.json()
    return {"token": data["token"], "user": data["user"],
            "headers": {"Authorization": f"Bearer {data['token']}"}, "email": email}
