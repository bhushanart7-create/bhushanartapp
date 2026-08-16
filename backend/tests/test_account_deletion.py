"""
Play-Store Account Deletion tests: DELETE /api/artist/account
Covers:
  - Purge scope (artist doc, paintings, notifications, tickets, payments, files)
  - JWT invalidation & login blocked after deletion
  - Auth requirements (401 no token, 403 for admin token)
  - Multi-artist data isolation (only caller purged)
  - Regression: register, unpaid painting 402, tickets create/reply, admin stats/exports,
    payment-link endpoints, RBAC.
"""

import io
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

# Pin ALL tests in this module to a single xdist worker so the shared MongoDB
# state (activated artists, tickets, files) isn't wiped mid-run by a sibling
# worker's teardown. Required because pytest.ini uses "--dist loadscope",
# which groups by class -- and this module has multiple test classes that
# share fixtures.
pytestmark = pytest.mark.xdist_group(name="account_deletion")

# Track user_ids created in this module so teardown only removes them.
_CREATED_USER_IDS: list = []


# ---------- helpers ----------
def _register_artist(session: requests.Session, tag: str) -> dict:
    email = f"TEST_del_{tag}_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": f"TEST Del {tag}",
        "email": email,
        "mobile": "9876543210",
        "password": "pass1234",
        "bio": "bio",
        "pickup_address": "1 Test St",
        "city": "Mumbai",
        "state": "MH",
        "pincode": "400001",
        "agree_to_sell": True,
    }
    r = session.post(f"{BASE_URL}/api/auth/register", json=payload)
    assert r.status_code == 200, f"register failed: {r.status_code} {r.text}"
    d = r.json()
    _CREATED_USER_IDS.append(d["user"]["user_id"])
    return {
        "email": email,
        "password": "pass1234",
        "token": d["token"],
        "user": d["user"],
        "user_id": d["user"]["user_id"],
        "headers": {"Authorization": f"Bearer {d['token']}"},
    }


def _force_activate(db, user_id: str):
    db.artists.update_one(
        {"user_id": user_id},
        {"$set": {"payment_status": "paid", "is_active": True,
                  "payment_id": f"pay_TEST_{uuid.uuid4().hex[:12]}",
                  "order_id": f"order_TEST_{uuid.uuid4().hex[:12]}",
                  "amount_paid": 499}},
    )
    db.payments.insert_one({
        "order_id": f"order_TEST_{uuid.uuid4().hex[:12]}",
        "receipt": f"reg_TEST_{uuid.uuid4().hex[:12]}",
        "artist_id": user_id,
        "amount": 499,
        "amount_paise": 49900,
        "currency": "INR",
        "status": "success",
        "payment_id": f"pay_TEST_{uuid.uuid4().hex[:12]}",
        "signature": "TEST_SIG",
        "created_at": "2026-01-01T00:00:00+00:00",
        "paid_at": "2026-01-01T00:00:00+00:00",
    })


def _seed_full_dataset(db, user_id: str, tag: str) -> dict:
    """Insert one painting, one notification, one ticket, one file for the artist."""
    pid = str(uuid.uuid4())
    db.paintings.insert_one({
        "painting_id": pid,
        "artist_id": user_id,
        "artist_name": f"TEST {tag}",
        "title": f"TEST painting {tag}",
        "size": "10x10", "medium": "oil", "year": 2026,
        "description": "d", "asqa_number": f"ASQA-{tag}",
        "pickup_address": "x", "image_path": f"artis/uploads/{user_id}/fake.jpg",
        "status": "pending", "created_at": "2026-01-01T00:00:00+00:00",
        "quantity": 1, "sku_id": f"ASQA-{tag}", "product_type": "Painting",
    })
    db.notifications.insert_one({
        "notification_id": str(uuid.uuid4()),
        "artist_id": user_id, "title": "hi", "body": "hey",
        "kind": "info", "read": False,
        "created_at": "2026-01-01T00:00:00+00:00",
    })
    tid = str(uuid.uuid4())
    db.tickets.insert_one({
        "ticket_id": tid, "artist_id": user_id,
        "artist_name": f"TEST {tag}", "artist_email": f"x_{tag}@t.com",
        "subject": f"TEST sub {tag}", "messages": [],
        "status": "open", "last_sender": "artist",
        "created_at": "2026-01-01T00:00:00+00:00",
        "updated_at": "2026-01-01T00:00:00+00:00",
    })
    fpath = f"artis/uploads/{user_id}/{uuid.uuid4()}.jpg"
    db.files.insert_one({
        "path": fpath, "owner_id": user_id,
        "content_type": "image/jpeg", "size": 10,
        "created_at": "2026-01-01T00:00:00+00:00",
    })
    return {"painting_id": pid, "ticket_id": tid, "file_path": fpath}


# ---------- fixtures ----------
@pytest.fixture(scope="module")
def s():
    return requests.Session()


@pytest.fixture(scope="module")
def db():
    return MongoClient(MONGO_URL)[DB_NAME]


@pytest.fixture(scope="module")
def admin_token(s):
    r = s.post(f"{BASE_URL}/api/auth/admin/login",
               json={"email": "admin@bhushanart.com", "password": "Admin@123"})
    assert r.status_code == 200, f"admin login failed: {r.text}"
    return r.json()["token"]


@pytest.fixture(scope="module")
def artist_a(s, db):
    a = _register_artist(s, "A")
    _force_activate(db, a["user_id"])
    a["seeded"] = _seed_full_dataset(db, a["user_id"], "A")
    return a


@pytest.fixture(scope="module")
def artist_b(s, db):
    b = _register_artist(s, "B")
    _force_activate(db, b["user_id"])
    b["seeded"] = _seed_full_dataset(db, b["user_id"], "B")
    return b


# ============================================================
# 1. Auth requirements on DELETE /api/artist/account
# ============================================================
class TestDeleteAuth:
    def test_no_token_returns_401(self, s):
        r = s.delete(f"{BASE_URL}/api/artist/account")
        assert r.status_code in (401, 403), f"expected 401/403, got {r.status_code}"

    def test_admin_token_forbidden(self, s, admin_token):
        r = s.delete(f"{BASE_URL}/api/artist/account",
                     headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 403, f"admin must not be allowed, got {r.status_code} {r.text}"

    def test_bogus_token_returns_401(self, s):
        r = s.delete(f"{BASE_URL}/api/artist/account",
                     headers={"Authorization": "Bearer notavalidjwt"})
        assert r.status_code == 401


# ============================================================
# 2. Full purge + JWT invalidation + isolation
# ============================================================
class TestDeleteFlow:
    def test_pre_delete_data_exists(self, artist_a, db):
        aid = artist_a["user_id"]
        assert db.artists.count_documents({"user_id": aid}) == 1
        assert db.paintings.count_documents({"artist_id": aid}) >= 1
        assert db.notifications.count_documents({"artist_id": aid}) >= 1
        assert db.tickets.count_documents({"artist_id": aid}) >= 1
        assert db.payments.count_documents({"artist_id": aid}) >= 1
        assert db.files.count_documents({"owner_id": aid}) >= 1

    def test_me_works_before_delete(self, s, artist_a):
        r = s.get(f"{BASE_URL}/api/auth/me", headers=artist_a["headers"])
        assert r.status_code == 200
        assert r.json()["user_id"] == artist_a["user_id"]

    def test_delete_success_response(self, s, artist_a):
        r = s.delete(f"{BASE_URL}/api/artist/account", headers=artist_a["headers"])
        assert r.status_code == 200, f"{r.status_code} {r.text}"
        body = r.json()
        assert body.get("ok") is True
        assert body.get("deleted") is True

    def test_all_a_collections_purged(self, artist_a, db):
        aid = artist_a["user_id"]
        assert db.artists.count_documents({"user_id": aid}) == 0
        assert db.paintings.count_documents({"artist_id": aid}) == 0
        assert db.notifications.count_documents({"artist_id": aid}) == 0
        assert db.tickets.count_documents({"artist_id": aid}) == 0
        assert db.payments.count_documents({"artist_id": aid}) == 0
        assert db.files.count_documents({"owner_id": aid}) == 0

    def test_old_jwt_now_401(self, s, artist_a):
        r = s.get(f"{BASE_URL}/api/auth/me", headers=artist_a["headers"])
        assert r.status_code == 401, f"expected 401 after delete, got {r.status_code}"

    def test_old_login_credentials_fail(self, s, artist_a):
        r = s.post(f"{BASE_URL}/api/auth/login",
                   json={"email": artist_a["email"], "password": artist_a["password"]})
        assert r.status_code == 401, f"expected 401 on stale login, got {r.status_code} {r.text}"

    def test_artist_b_intact(self, s, artist_b, db):
        bid = artist_b["user_id"]
        # DB counts remain
        assert db.artists.count_documents({"user_id": bid}) == 1
        assert db.paintings.count_documents({"artist_id": bid}) >= 1
        assert db.notifications.count_documents({"artist_id": bid}) >= 1
        assert db.tickets.count_documents({"artist_id": bid}) >= 1
        assert db.payments.count_documents({"artist_id": bid}) >= 1
        assert db.files.count_documents({"owner_id": bid}) >= 1
        # B's token still works
        r = s.get(f"{BASE_URL}/api/auth/me", headers=artist_b["headers"])
        assert r.status_code == 200
        assert r.json()["user_id"] == bid
        # B can still list their painting
        r = s.get(f"{BASE_URL}/api/paintings", headers=artist_b["headers"])
        assert r.status_code == 200
        assert any(p["painting_id"] == artist_b["seeded"]["painting_id"] for p in r.json())


# ============================================================
# 3. Regression tests
# ============================================================
class TestRegression:
    def test_register_returns_token_and_user(self, s):
        email = f"TEST_reg_{uuid.uuid4().hex[:8]}@t.com"
        r = s.post(f"{BASE_URL}/api/auth/register", json={
            "full_name": "TEST reg", "email": email, "mobile": "9876543210",
            "password": "pass1234", "pickup_address": "x",
            "city": "Mumbai", "state": "MH", "pincode": "400001",
        "agree_to_sell": True,
        })
        assert r.status_code == 200
        j = r.json()
        assert "token" in j and "user" in j
        assert j["user"]["email"] == email
        assert j["user"].get("is_active") in (False, None)

    def test_unpaid_painting_create_402(self, s):
        # Register but do NOT activate
        u = _register_artist(s, "unpaid")
        r = s.post(f"{BASE_URL}/api/paintings", headers=u["headers"], json={
            "title": "T", "size": "1x1", "medium": "oil", "year": 2026,
            "description": "d", "asqa_number": "A1",
            "pickup_address": "x", "image_path": "artis/uploads/x/y.jpg",
        })
        assert r.status_code == 402, f"expected 402 got {r.status_code} {r.text}"

    def test_ticket_create_and_reply(self, s, db, artist_b, admin_token):
        # Artist B creates a new ticket
        r = s.post(f"{BASE_URL}/api/tickets", headers=artist_b["headers"],
                   json={"subject": "TEST tk", "message": "hello"})
        assert r.status_code == 200, r.text
        tid = r.json()["ticket_id"]
        # Artist replies
        r2 = s.post(f"{BASE_URL}/api/tickets/{tid}/reply", headers=artist_b["headers"],
                    json={"body": "artist follow-up"})
        assert r2.status_code == 200
        assert r2.json()["status"] == "open"
        # Admin replies
        r3 = s.post(f"{BASE_URL}/api/tickets/{tid}/reply",
                    headers={"Authorization": f"Bearer {admin_token}"},
                    json={"body": "admin reply"})
        assert r3.status_code == 200
        assert r3.json()["status"] == "answered"
        # cleanup
        db.tickets.delete_one({"ticket_id": tid})

    def test_admin_stats(self, s, admin_token):
        r = s.get(f"{BASE_URL}/api/admin/stats",
                  headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        j = r.json()
        # sanity: numeric fields present
        assert isinstance(j, dict) and len(j) > 0

    def test_admin_exports(self, s, admin_token):
        h = {"Authorization": f"Bearer {admin_token}"}
        for url in (f"{BASE_URL}/api/admin/export",
                    f"{BASE_URL}/api/admin/export/catalog",
                    f"{BASE_URL}/api/admin/export/tickets"):
            r = s.get(url, headers=h)
            assert r.status_code == 200, f"{url} -> {r.status_code} {r.text[:200]}"
            assert len(r.content) > 0

    def test_payment_link_endpoints_intact(self, s, artist_b):
        # link-status should respond 200/404-ish JSON, not 500
        r = s.get(f"{BASE_URL}/api/payment/link-status", headers=artist_b["headers"])
        assert r.status_code in (200, 404), f"link-status broken: {r.status_code} {r.text}"

    def test_rbac_artist_cannot_call_admin(self, s, artist_b):
        r = s.get(f"{BASE_URL}/api/admin/stats", headers=artist_b["headers"])
        assert r.status_code == 403

    def test_rbac_admin_cannot_call_artist_only(self, s, admin_token):
        # /paintings (GET my_paintings) requires artist
        r = s.get(f"{BASE_URL}/api/paintings",
                  headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 403


# ---------- teardown ----------
@pytest.fixture(scope="module", autouse=True)
def _cleanup(request, db):
    yield
    ids = list(set(_CREATED_USER_IDS))
    if ids:
        db.paintings.delete_many({"artist_id": {"$in": ids}})
        db.notifications.delete_many({"artist_id": {"$in": ids}})
        db.tickets.delete_many({"artist_id": {"$in": ids}})
        db.payments.delete_many({"artist_id": {"$in": ids}})
        db.files.delete_many({"owner_id": {"$in": ids}})
        db.artists.delete_many({"user_id": {"$in": ids}})
