"""
Iteration 5 — Razorpay PAYMENT LINKS endpoints (LIVE keys).

Covers:
  - POST /api/payment/create-link       -> real rzp.io link, reuses unpaid links
  - GET  /api/payment/link-status       -> reports 'created' for unpaid, does NOT
                                            falsely activate; 'paid' if activated
  - GET  /api/payment/link-callback     -> HTML page, handles missing/invalid/forged
                                            signatures WITHOUT activating and WITHOUT 500
  - Payment gating (unpaid artist -> 402 on painting create)
  - Fresh registration -> payment_status='pending', is_active=false
"""
import os
import uuid
import hmac
import hashlib
import pytest
import requests


PUBLIC_BASE = "https://paint-submit.preview.emergentagent.com"
RAZORPAY_KEY_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")


# ---------------- create-link ----------------
class TestCreateLink:
    def test_create_link_real_rzp_io(self, api_client, base_url, unpaid_artist_ctx):
        """Create a REAL Razorpay payment link, must return rzp.io short_url + plink_ id."""
        r = api_client.post(
            f"{base_url}/api/payment/create-link",
            params={"public_base": PUBLIC_BASE},
            headers=unpaid_artist_ctx["headers"],
        )
        assert r.status_code == 200, f"create-link failed: {r.status_code} {r.text}"
        j = r.json()
        assert j["status"] in ("created", "attempted"), f"unexpected status={j.get('status')}"
        assert j["short_url"].startswith("https://rzp.io/"), \
            f"short_url must be rzp.io hosted, got {j['short_url']}"
        assert j["link_id"].startswith("plink_"), f"link_id must be plink_, got {j['link_id']}"
        unpaid_artist_ctx["link_id"] = j["link_id"]
        unpaid_artist_ctx["short_url"] = j["short_url"]

    def test_create_link_reuses_unpaid(self, api_client, base_url, unpaid_artist_ctx):
        """Second call must return the SAME unpaid link (no duplicate)."""
        # First call (creates or reuses)
        r1 = api_client.post(
            f"{base_url}/api/payment/create-link",
            params={"public_base": PUBLIC_BASE},
            headers=unpaid_artist_ctx["headers"],
        )
        assert r1.status_code == 200
        first_id = r1.json()["link_id"]
        first_url = r1.json()["short_url"]

        # Second call
        r2 = api_client.post(
            f"{base_url}/api/payment/create-link",
            params={"public_base": PUBLIC_BASE},
            headers=unpaid_artist_ctx["headers"],
        )
        assert r2.status_code == 200
        assert r2.json()["link_id"] == first_id, "must reuse same unpaid link_id"
        assert r2.json()["short_url"] == first_url, "must reuse same short_url"

    def test_create_link_requires_artist_auth(self, api_client, base_url):
        r = api_client.post(f"{base_url}/api/payment/create-link")
        assert r.status_code == 401

    def test_create_link_forbidden_for_admin(self, api_client, base_url, admin_token):
        r = api_client.post(
            f"{base_url}/api/payment/create-link",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert r.status_code == 403


# ---------------- link-status ----------------
class TestLinkStatus:
    def test_link_status_created_for_unpaid(self, api_client, base_url, unpaid_artist_ctx, mongo_db):
        """Unpaid artist should get status=created and MUST NOT be activated."""
        # ensure link exists
        r0 = api_client.post(
            f"{base_url}/api/payment/create-link",
            params={"public_base": PUBLIC_BASE},
            headers=unpaid_artist_ctx["headers"],
        )
        assert r0.status_code == 200

        r = api_client.get(f"{base_url}/api/payment/link-status",
                           headers=unpaid_artist_ctx["headers"])
        assert r.status_code == 200, r.text
        j = r.json()
        # Live Razorpay says "created" for a brand-new unpaid link
        assert j["status"] in ("created", "attempted"), \
            f"unpaid link should be 'created'/'attempted', got {j['status']}"
        # Critical: MUST NOT falsely activate
        artist = mongo_db.artists.find_one(
            {"user_id": unpaid_artist_ctx["user"]["user_id"]},
            {"_id": 0, "payment_status": 1, "is_active": 1},
        )
        assert artist["payment_status"] == "pending", \
            f"unpaid artist wrongly marked paid: {artist}"
        assert artist["is_active"] is False, \
            f"unpaid artist wrongly activated: {artist}"

    def test_link_status_paid_for_activated_artist(self, api_client, base_url, artist_ctx):
        """Artist already activated (via fixture direct DB write) should report 'paid'."""
        r = api_client.get(f"{base_url}/api/payment/link-status",
                           headers=artist_ctx["headers"])
        assert r.status_code == 200
        assert r.json()["status"] == "paid"

    def test_link_status_none_when_no_link(self, api_client, base_url, mongo_db):
        """Fresh unpaid artist without any create-link call should get status=none."""
        email = f"TEST_nolink_{uuid.uuid4().hex[:8]}@test.com"
        r0 = api_client.post(f"{base_url}/api/auth/register", json={
            "full_name": "No Link", "email": email, "mobile": "9820134567",
            "password": "pass1234", "pickup_address": "x", "city": "Pune",
            "state": "MH", "pincode": "411001",
        "agree_to_sell": True,
        })
        assert r0.status_code == 200
        h = {"Authorization": f"Bearer {r0.json()['token']}"}
        r = api_client.get(f"{base_url}/api/payment/link-status", headers=h)
        assert r.status_code == 200
        assert r.json()["status"] == "none"

    def test_link_status_requires_artist(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/payment/link-status")
        assert r.status_code == 401

    def test_link_status_admin_forbidden(self, api_client, base_url, admin_token):
        r = api_client.get(
            f"{base_url}/api/payment/link-status",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert r.status_code == 403


# ---------------- link-callback ----------------
class TestLinkCallback:
    def _get_artist(self, mongo_db, user_id):
        return mongo_db.artists.find_one(
            {"user_id": user_id},
            {"_id": 0, "payment_status": 1, "is_active": 1},
        )

    def test_callback_no_params_returns_html_no_500(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/payment/link-callback",
                           headers={})  # no artist auth needed - public
        # Endpoint is public and must never 500
        assert r.status_code == 200, f"expected 200, got {r.status_code} {r.text[:200]}"
        assert r.headers.get("content-type", "").startswith("text/html")
        # Must NOT claim success without valid signature
        body = r.text.lower()
        assert "processing" in body, f"expected 'processing' word, body: {body[:300]}"

    def test_callback_invalid_signature_does_not_activate(
        self, api_client, base_url, unpaid_artist_ctx, mongo_db
    ):
        # Ensure a link exists for the unpaid artist
        r0 = api_client.post(
            f"{base_url}/api/payment/create-link",
            params={"public_base": PUBLIC_BASE},
            headers=unpaid_artist_ctx["headers"],
        )
        assert r0.status_code == 200
        link_id = r0.json()["link_id"]

        before = self._get_artist(mongo_db, unpaid_artist_ctx["user"]["user_id"])
        assert before["is_active"] is False

        # forged/invalid signature
        r = api_client.get(
            f"{base_url}/api/payment/link-callback",
            params={
                "razorpay_payment_id": "pay_forgedxxxxxxxx",
                "razorpay_payment_link_id": link_id,
                "razorpay_payment_link_reference_id": "reg_forged",
                "razorpay_payment_link_status": "paid",
                "razorpay_signature": "0" * 64,
            },
        )
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("text/html")

        # Critical: must NOT have activated
        after = self._get_artist(mongo_db, unpaid_artist_ctx["user"]["user_id"])
        assert after["payment_status"] == "pending", \
            f"forged signature wrongly activated artist: {after}"
        assert after["is_active"] is False, \
            f"forged signature wrongly activated artist: {after}"

    def test_callback_valid_hmac_but_status_not_paid_no_activate(
        self, api_client, base_url, unpaid_artist_ctx, mongo_db
    ):
        """Even with a valid HMAC, if payment_link_status != 'paid' must NOT activate."""
        r0 = api_client.post(
            f"{base_url}/api/payment/create-link",
            params={"public_base": PUBLIC_BASE},
            headers=unpaid_artist_ctx["headers"],
        )
        link_id = r0.json()["link_id"]

        # Build a *valid* signature for status="cancelled"
        payment_id = "pay_forgedxxxxxxxx"
        ref_id = "reg_test_notpaid"
        status_word = "cancelled"
        msg = f"{link_id}|{ref_id}|{status_word}|{payment_id}"
        sig = hmac.new(
            RAZORPAY_KEY_SECRET.encode(), msg.encode(), hashlib.sha256
        ).hexdigest()

        r = api_client.get(
            f"{base_url}/api/payment/link-callback",
            params={
                "razorpay_payment_id": payment_id,
                "razorpay_payment_link_id": link_id,
                "razorpay_payment_link_reference_id": ref_id,
                "razorpay_payment_link_status": status_word,
                "razorpay_signature": sig,
            },
        )
        assert r.status_code == 200
        after = mongo_db.artists.find_one(
            {"user_id": unpaid_artist_ctx["user"]["user_id"]},
            {"_id": 0, "payment_status": 1, "is_active": 1},
        )
        assert after["payment_status"] == "pending"
        assert after["is_active"] is False

    def test_callback_partial_params_no_500(self, api_client, base_url):
        # Only some params, none of them signed
        r = api_client.get(
            f"{base_url}/api/payment/link-callback",
            params={"razorpay_payment_link_status": "paid"},
        )
        assert r.status_code == 200
        assert r.headers.get("content-type", "").startswith("text/html")


# ---------------- Payment gating & registration defaults ----------------
class TestPaymentGating:
    def test_unpaid_artist_cannot_create_painting(
        self, api_client, base_url, unpaid_artist_ctx
    ):
        payload = {
            "title": "Blocked", "size": "10x10", "medium": "Oil", "year": 2025,
            "description": "d", "asqa_number": f"BLK_{uuid.uuid4().hex[:6]}",
            "pickup_address": "a", "image_path": "artis/fake.png",
        }
        r = api_client.post(f"{base_url}/api/paintings",
                            headers=unpaid_artist_ctx["headers"], json=payload)
        assert r.status_code == 402

    def test_fresh_registration_defaults(self, api_client, base_url):
        email = f"TEST_fresh_{uuid.uuid4().hex[:8]}@test.com"
        r = api_client.post(f"{base_url}/api/auth/register", json={
            "full_name": "Fresh", "email": email, "mobile": "9823145670",
            "password": "pass1234", "pickup_address": "x", "city": "Pune",
            "state": "MH", "pincode": "411001",
        "agree_to_sell": True,
        })
        assert r.status_code == 200
        u = r.json()["user"]
        assert u["payment_status"] == "pending"
        assert u["is_active"] is False
        assert u["role"] == "artist"
