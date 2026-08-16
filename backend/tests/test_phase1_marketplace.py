"""
Phase 1 backend tests for Bhushan Art marketplace expansion:
  - Admin email migration: admin@bhushanart.com works, admin@artis.com does NOT
  - Custom registration_amount + mandatory agree_to_sell consent
  - Forgot-password: no account enumeration, creates password_resets record
  - Reset-password: wrong code -> 400 + increments attempts, correct -> 200,
    5 wrong -> 429, expired -> 400, absent -> 400
  - Payment create-link uses artist's chosen registration_amount
  - Admin PATCH/DELETE /api/admin/artists/{id} (admin-only)
  - RBAC regressions: artist -> 403 on admin endpoints; unauth -> 401
"""
import os
import uuid
import time
import pytest
import bcrypt
import requests
from datetime import datetime, timedelta, timezone


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _register(api_client, base_url, *, agree_to_sell=True, registration_amount=None,
              email=None, extra=None):
    email = email or f"TEST_p1_{uuid.uuid4().hex[:8]}@test.com"
    payload = {
        "full_name": "TEST Phase1 Artist",
        "email": email,
        "mobile": "9876543210",
        "password": "pass1234",
        "pickup_address": "1 Test St",
        "city": "Mumbai",
        "state": "MH",
        "pincode": "400001",
        "agree_to_sell": agree_to_sell,
    }
    if registration_amount is not None:
        payload["registration_amount"] = registration_amount
    if extra:
        payload.update(extra)
    r = api_client.post(f"{base_url}/api/auth/register", json=payload)
    return r, email


def _force_activate(mongo_db, user_id):
    mongo_db.artists.update_one(
        {"user_id": user_id},
        {"$set": {"payment_status": "paid", "is_active": True}},
    )


# ---------------------------------------------------------------------------
# Admin email migration
# ---------------------------------------------------------------------------

class TestAdminMigration:
    """Admin login switched from admin@artis.com to admin@bhushanart.com."""

    def test_new_admin_email_login_works(self, api_client, base_url):
        r = api_client.post(f"{base_url}/api/auth/admin/login",
                            json={"email": "admin@bhushanart.com", "password": "Admin@123"})
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["user"]["role"] == "admin"
        assert j["user"]["email"] == "admin@bhushanart.com"
        assert "token" in j and j["token"]
        assert "password_hash" not in j["user"]

    def test_old_admin_email_rejected(self, api_client, base_url):
        r = api_client.post(f"{base_url}/api/auth/admin/login",
                            json={"email": "admin@artis.com", "password": "Admin@123"})
        assert r.status_code == 401, r.text

    def test_admin_wrong_password_rejected(self, api_client, base_url):
        r = api_client.post(f"{base_url}/api/auth/admin/login",
                            json={"email": "admin@bhushanart.com", "password": "wrong"})
        assert r.status_code == 401


# ---------------------------------------------------------------------------
# Registration: agree_to_sell + custom amount + commission
# ---------------------------------------------------------------------------

class TestRegistrationConsent:
    def test_missing_agree_to_sell_returns_400(self, api_client, base_url):
        r, _ = _register(api_client, base_url, agree_to_sell=False)
        assert r.status_code == 400
        assert "agree" in r.text.lower() or "sell" in r.text.lower()

    def test_success_with_custom_amount_1500(self, api_client, base_url, mongo_db):
        r, email = _register(api_client, base_url, registration_amount=1500)
        assert r.status_code == 200, r.text
        j = r.json()
        u = j["user"]
        assert j["token"]
        assert u["role"] == "artist"
        assert u["registration_amount"] == 1500
        assert u["agree_to_sell"] is True
        assert u["commission_percent"] == 30
        assert u["email"] == email
        assert "password_hash" not in u

        # DB persistence
        db_doc = mongo_db.artists.find_one({"user_id": u["user_id"]})
        assert db_doc["registration_amount"] == 1500
        assert db_doc["agree_to_sell"] is True
        assert db_doc["commission_percent"] == 30

    def test_zero_amount_falls_back_to_499(self, api_client, base_url):
        r, _ = _register(api_client, base_url, registration_amount=0)
        assert r.status_code == 200
        assert r.json()["user"]["registration_amount"] == 499

    def test_missing_amount_falls_back_to_499(self, api_client, base_url):
        r, _ = _register(api_client, base_url)  # no registration_amount
        assert r.status_code == 200
        assert r.json()["user"]["registration_amount"] == 499

    def test_min_amount_1_accepted(self, api_client, base_url):
        r, _ = _register(api_client, base_url, registration_amount=1)
        assert r.status_code == 200
        assert r.json()["user"]["registration_amount"] == 1


# ---------------------------------------------------------------------------
# Forgot password (no account enumeration)
# ---------------------------------------------------------------------------

class TestForgotPassword:
    def test_nonexistent_email_returns_ok(self, api_client, base_url, mongo_db):
        bogus = f"nope_{uuid.uuid4().hex[:8]}@example.com"
        r = api_client.post(f"{base_url}/api/auth/forgot-password", json={"email": bogus})
        assert r.status_code == 200
        assert r.json().get("ok") is True
        # No password_resets doc created for bogus email
        assert mongo_db.password_resets.find_one({"email": bogus}) is None

    def test_existing_email_creates_reset_record(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        # Clear any prior
        mongo_db.password_resets.delete_many({"email": email})

        r = api_client.post(f"{base_url}/api/auth/forgot-password", json={"email": email})
        assert r.status_code == 200
        assert r.json().get("ok") is True

        rec = mongo_db.password_resets.find_one({"email": email})
        assert rec is not None, "password_resets record should be created for existing artist"
        assert "code_hash" in rec and rec["code_hash"]
        assert rec.get("attempts", 0) == 0
        assert "expires_at" in rec


# ---------------------------------------------------------------------------
# Reset password
# ---------------------------------------------------------------------------

def _seed_reset(mongo_db, email, code, *, expires_in_min=10, attempts=0):
    """Directly insert a bcrypt-hashed reset code so we can drive the happy path."""
    mongo_db.password_resets.delete_many({"email": email})
    code_hash = bcrypt.hashpw(code.encode(), bcrypt.gensalt()).decode()
    mongo_db.password_resets.insert_one({
        "email": email,
        "code_hash": code_hash,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=expires_in_min),
        "attempts": attempts,
        "created_at": datetime.now(timezone.utc).isoformat(),
    })


class TestResetPassword:
    def test_absent_code_returns_400(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        mongo_db.password_resets.delete_many({"email": email})
        r = api_client.post(f"{base_url}/api/auth/reset-password",
                            json={"email": email, "code": "123456", "new_password": "newpass123"})
        assert r.status_code == 400

    def test_wrong_code_increments_attempts(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        _seed_reset(mongo_db, email, "654321")

        r = api_client.post(f"{base_url}/api/auth/reset-password",
                            json={"email": email, "code": "000000", "new_password": "newpass123"})
        assert r.status_code == 400
        rec = mongo_db.password_resets.find_one({"email": email})
        assert rec is not None
        assert rec.get("attempts", 0) == 1

    def test_five_wrong_returns_429(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        # Seed with attempts=5 to trip the rate-limit branch immediately
        _seed_reset(mongo_db, email, "111222", attempts=5)

        r = api_client.post(f"{base_url}/api/auth/reset-password",
                            json={"email": email, "code": "111222", "new_password": "newpass123"})
        assert r.status_code == 429
        # Record purged after 429
        assert mongo_db.password_resets.find_one({"email": email}) is None

    def test_expired_returns_400(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        _seed_reset(mongo_db, email, "999999", expires_in_min=-1)

        r = api_client.post(f"{base_url}/api/auth/reset-password",
                            json={"email": email, "code": "999999", "new_password": "newpass123"})
        assert r.status_code == 400
        assert mongo_db.password_resets.find_one({"email": email}) is None

    def test_correct_code_updates_password_and_new_login_works(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        old_password = "pass1234"
        new_password = "brandNew!123"
        _seed_reset(mongo_db, email, "424242")

        r = api_client.post(f"{base_url}/api/auth/reset-password",
                            json={"email": email, "code": "424242", "new_password": new_password})
        assert r.status_code == 200, r.text
        assert r.json().get("ok") is True
        # Record purged
        assert mongo_db.password_resets.find_one({"email": email}) is None

        # Old password no longer works
        r_old = api_client.post(f"{base_url}/api/auth/login",
                                json={"email": email, "password": old_password})
        assert r_old.status_code == 401

        # New password works
        r_new = api_client.post(f"{base_url}/api/auth/login",
                                json={"email": email, "password": new_password})
        assert r_new.status_code == 200
        assert r_new.json()["user"]["email"] == email

    def test_short_password_rejected(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        _seed_reset(mongo_db, email, "123123")

        r = api_client.post(f"{base_url}/api/auth/reset-password",
                            json={"email": email, "code": "123123", "new_password": "abc"})
        assert r.status_code == 400


# ---------------------------------------------------------------------------
# Payment link uses custom amount
# ---------------------------------------------------------------------------

class TestPaymentLinkUsesCustomAmount:
    def test_created_link_reflects_custom_amount_1500(self, api_client, base_url, mongo_db):
        r0, email = _register(api_client, base_url, registration_amount=1500)
        assert r0.status_code == 200, r0.text
        j = r0.json()
        headers = {"Authorization": f"Bearer {j['token']}"}
        user_id = j["user"]["user_id"]

        # Purge any prior payment docs to avoid the "reuse" branch
        mongo_db.payments.delete_many({"artist_id": user_id})

        r = api_client.post(f"{base_url}/api/payment/create-link", headers=headers)
        # Live Razorpay is external; if it briefly fails we should still not silently
        # accept 499. Skip only on 5xx from upstream.
        if r.status_code >= 500:
            pytest.skip(f"Razorpay upstream failure {r.status_code}: {r.text[:200]}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body.get("short_url"), f"missing short_url: {body}"

        doc = mongo_db.payments.find_one({"artist_id": user_id, "kind": "link"})
        assert doc is not None, "payment doc should be created"
        assert doc["amount"] == 1500
        assert doc["amount_paise"] == 150000
        assert doc["currency"] == "INR"
        assert doc["status"] == "created"


# ---------------------------------------------------------------------------
# Admin edit / delete artists
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def module_admin_token(base_url):
    r = requests.post(f"{base_url}/api/auth/admin/login",
                      json={"email": "admin@bhushanart.com", "password": "Admin@123"})
    assert r.status_code == 200
    return r.json()["token"]


class TestAdminArtistCRUD:
    def test_patch_updates_allowed_fields(self, api_client, base_url, mongo_db, module_admin_token):
        r0, email = _register(api_client, base_url, registration_amount=200)
        assert r0.status_code == 200
        user_id = r0.json()["user"]["user_id"]
        admin_h = {"Authorization": f"Bearer {module_admin_token}"}

        payload = {
            "full_name": "Renamed Artist",
            "mobile": "9000000001",
            "city": "Bengaluru",
            "state": "KA",
            "pincode": "560001",
            "pickup_address": "New pickup",
            "bio": "updated bio",
            "is_active": True,
        }
        r = api_client.patch(f"{base_url}/api/admin/artists/{user_id}",
                             headers=admin_h, json=payload)
        assert r.status_code == 200, r.text
        doc = r.json()
        assert "password_hash" not in doc
        for k, v in payload.items():
            assert doc[k] == v, f"{k} not updated"

        # Verify persistence via DB
        db_doc = mongo_db.artists.find_one({"user_id": user_id})
        for k, v in payload.items():
            assert db_doc[k] == v

    def test_patch_requires_admin(self, api_client, base_url):
        r0, _ = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        artist_h = {"Authorization": f"Bearer {r0.json()['token']}"}
        user_id = r0.json()["user"]["user_id"]

        # Unauth -> 401
        r_unauth = api_client.patch(f"{base_url}/api/admin/artists/{user_id}",
                                    json={"city": "X"})
        assert r_unauth.status_code == 401

        # Artist -> 403
        r_artist = api_client.patch(f"{base_url}/api/admin/artists/{user_id}",
                                    headers=artist_h, json={"city": "X"})
        assert r_artist.status_code == 403

    def test_delete_purges_artist_and_related(self, api_client, base_url, mongo_db, module_admin_token):
        r0, email = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        user_id = r0.json()["user"]["user_id"]
        _force_activate(mongo_db, user_id)

        # Seed related docs
        mongo_db.paintings.insert_one({"painting_id": f"pt_{uuid.uuid4().hex[:8]}",
                                       "artist_id": user_id, "title": "TEST",
                                       "status": "pending"})
        mongo_db.notifications.insert_one({"artist_id": user_id, "title": "TEST", "body": "b"})
        mongo_db.tickets.insert_one({"ticket_id": f"tk_{uuid.uuid4().hex[:8]}",
                                     "artist_id": user_id, "subject": "TEST"})
        mongo_db.payments.insert_one({"artist_id": user_id, "amount": 100,
                                      "amount_paise": 10000, "status": "created",
                                      "kind": "link"})
        mongo_db.files.insert_one({"owner_id": user_id,
                                   "path": f"unused/TEST_{uuid.uuid4().hex[:6]}.jpg"})

        admin_h = {"Authorization": f"Bearer {module_admin_token}"}
        r = api_client.delete(f"{base_url}/api/admin/artists/{user_id}", headers=admin_h)
        assert r.status_code == 200, r.text
        assert r.json().get("ok") is True

        assert mongo_db.artists.find_one({"user_id": user_id}) is None
        assert mongo_db.paintings.find_one({"artist_id": user_id}) is None
        assert mongo_db.notifications.find_one({"artist_id": user_id}) is None
        assert mongo_db.tickets.find_one({"artist_id": user_id}) is None
        assert mongo_db.payments.find_one({"artist_id": user_id}) is None
        assert mongo_db.files.find_one({"owner_id": user_id}) is None

    def test_delete_unknown_id_404(self, api_client, base_url, module_admin_token):
        admin_h = {"Authorization": f"Bearer {module_admin_token}"}
        r = api_client.delete(f"{base_url}/api/admin/artists/does-not-exist-{uuid.uuid4().hex[:6]}",
                              headers=admin_h)
        assert r.status_code == 404

    def test_delete_requires_admin(self, api_client, base_url):
        r0, _ = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        artist_h = {"Authorization": f"Bearer {r0.json()['token']}"}
        user_id = r0.json()["user"]["user_id"]

        r_unauth = api_client.delete(f"{base_url}/api/admin/artists/{user_id}")
        assert r_unauth.status_code == 401

        r_artist = api_client.delete(f"{base_url}/api/admin/artists/{user_id}",
                                     headers=artist_h)
        assert r_artist.status_code == 403


# ---------------------------------------------------------------------------
# RBAC + regression smoke
# ---------------------------------------------------------------------------

class TestRegressionSmoke:
    def test_artist_me_after_register(self, api_client, base_url):
        r0, email = _register(api_client, base_url, registration_amount=250)
        assert r0.status_code == 200
        h = {"Authorization": f"Bearer {r0.json()['token']}"}
        r = api_client.get(f"{base_url}/api/auth/me", headers=h)
        assert r.status_code == 200
        assert r.json()["email"] == email
        assert r.json()["role"] == "artist"
        assert "password_hash" not in r.json()

    def test_unpaid_painting_create_returns_402(self, api_client, base_url):
        r0, _ = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        h = {"Authorization": f"Bearer {r0.json()['token']}"}
        r = api_client.post(f"{base_url}/api/paintings", headers=h, json={
            "title": "TEST painting", "size": "10x10", "medium": "oil",
            "year": 2026, "description": "d", "asqa_number": "ASQ-1",
            "pickup_address": "1 Test", "image_path": "x",
            "extra_image_paths": [], "video_paths": [],
        })
        assert r.status_code == 402, r.text

    def test_artist_cannot_list_artists(self, api_client, base_url):
        r0, _ = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        h = {"Authorization": f"Bearer {r0.json()['token']}"}
        r = api_client.get(f"{base_url}/api/admin/artists", headers=h)
        assert r.status_code == 403

    def test_unauth_admin_endpoint_401(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/admin/artists")
        assert r.status_code == 401

    def test_admin_stats_ok(self, api_client, base_url, module_admin_token):
        h = {"Authorization": f"Bearer {module_admin_token}"}
        r = api_client.get(f"{base_url}/api/admin/stats", headers=h)
        assert r.status_code == 200
        body = r.json()
        # Loose check that stats returns numeric-ish fields
        assert isinstance(body, dict)

    def test_payment_link_status_none_for_new_artist(self, api_client, base_url):
        r0, _ = _register(api_client, base_url, registration_amount=100)
        assert r0.status_code == 200
        h = {"Authorization": f"Bearer {r0.json()['token']}"}
        r = api_client.get(f"{base_url}/api/payment/link-status", headers=h)
        assert r.status_code == 200
        assert r.json()["status"] == "none"


# ---------------------------------------------------------------------------
# Cleanup: purge TEST_p1_* / TEST_ Phase1 artists created here
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module", autouse=True)
def _cleanup_phase1(mongo_db):
    yield
    # Purge all TEST_p1_* artists and their related docs
    artists = list(mongo_db.artists.find({"email": {"$regex": "^TEST_p1_"}}, {"user_id": 1}))
    ids = [a["user_id"] for a in artists]
    if ids:
        mongo_db.paintings.delete_many({"artist_id": {"$in": ids}})
        mongo_db.notifications.delete_many({"artist_id": {"$in": ids}})
        mongo_db.tickets.delete_many({"artist_id": {"$in": ids}})
        mongo_db.payments.delete_many({"artist_id": {"$in": ids}})
        mongo_db.files.delete_many({"owner_id": {"$in": ids}})
        mongo_db.artists.delete_many({"user_id": {"$in": ids}})
    mongo_db.password_resets.delete_many({"email": {"$regex": "^TEST_p1_"}})
