import os
import uuid
import pytest
import requests
from pathlib import Path
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).parent.parent / ".env")

BASE_URL = None
fe_env = Path(__file__).parent.parent.parent / "frontend" / ".env"
if fe_env.exists():
    for line in fe_env.read_text().splitlines():
        if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
            BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")

MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]


@pytest.fixture(scope="session")
def base_url():
    return BASE_URL


@pytest.fixture(scope="session")
def mongo_db():
    c = MongoClient(MONGO_URL)
    return c[DB_NAME]


@pytest.fixture(scope="session")
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="session")
def admin_token(api_client):
    r = api_client.post(f"{BASE_URL}/api/auth/admin/login",
                        json={"email": "admin@bhushanart.com", "password": "Admin@123"})
    assert r.status_code == 200, f"admin login failed: {r.status_code} {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="session")
def artist_ctx(api_client, mongo_db):
    """Register a fresh artist, force-activate via direct DB update (real Razorpay
    success path cannot be completed automatically with live keys)."""
    email = f"TEST_artist_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": "TEST Artist",
        "email": email,
        "mobile": "9876543210",
        "password": "pass1234",
        "bio": "Test bio",
        "pickup_address": "123 Test St",
        "city": "Mumbai",
        "state": "MH",
        "pincode": "400001",
        "agree_to_sell": True,
    }
    r = api_client.post(f"{BASE_URL}/api/auth/register", json=payload)
    assert r.status_code == 200, f"register failed: {r.text}"
    data = r.json()
    token = data["token"]
    headers = {"Authorization": f"Bearer {token}"}
    user_id = data["user"]["user_id"]

    # Directly mark this artist paid/active in DB (live Razorpay can't be automated)
    mongo_db.artists.update_one(
        {"user_id": user_id},
        {"$set": {"payment_status": "paid", "is_active": True,
                  "payment_id": f"pay_TEST_{uuid.uuid4().hex[:14]}",
                  "order_id": f"order_TEST_{uuid.uuid4().hex[:14]}",
                  "amount_paid": 499}},
    )
    # Also insert a matching payment record so admin/payments etc. show it
    mongo_db.payments.insert_one({
        "order_id": f"order_TEST_{uuid.uuid4().hex[:14]}",
        "receipt": f"reg_TEST_{uuid.uuid4().hex[:14]}",
        "artist_id": user_id,
        "amount": 499,
        "amount_paise": 49900,
        "currency": "INR",
        "status": "success",
        "payment_id": f"pay_TEST_{uuid.uuid4().hex[:14]}",
        "signature": "TEST_SIG",
        "created_at": "2026-01-01T00:00:00+00:00",
        "paid_at": "2026-01-01T00:00:00+00:00",
    })

    return {"token": token, "user": data["user"], "headers": headers,
            "email": email, "password": "pass1234", "user_id": user_id}


@pytest.fixture(scope="session")
def unpaid_artist_ctx(api_client):
    """Register another artist WITHOUT activating payment."""
    email = f"TEST_unpaid_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": "TEST Unpaid",
        "email": email,
        "mobile": "9812345670",
        "password": "pass1234",
        "pickup_address": "456 Test",
        "city": "Delhi",
        "state": "DL",
        "pincode": "110001",
        "agree_to_sell": True,
    }
    r = api_client.post(f"{BASE_URL}/api/auth/register", json=payload)
    assert r.status_code == 200
    data = r.json()
    return {"token": data["token"], "user": data["user"],
            "headers": {"Authorization": f"Bearer {data['token']}"}, "email": email}
