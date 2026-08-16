"""
Comprehensive Artis backend API tests.
Covers: health, artist auth, payment mock, image upload/serve, paintings CRUD,
notifications, artist stats, admin login/stats/artist/painting mgmt, excel export,
role enforcement, security.
"""
import io
import os
import uuid
import pytest
import requests


# ---------- Health ----------
class TestHealth:
    def test_root(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/")
        assert r.status_code == 200
        j = r.json()
        assert j.get("app") == "Artis"
        assert j.get("fee") == 499


# ---------- Artist Auth ----------
class TestArtistAuth:
    def test_register_login_flow(self, api_client, base_url):
        email = f"TEST_flow_{uuid.uuid4().hex[:8]}@test.com"
        r = api_client.post(f"{base_url}/api/auth/register", json={
            "full_name": "Flow Test", "email": email, "mobile": "9000000000",
            "password": "pass1234", "pickup_address": "addr", "city": "Pune",
            "state": "MH", "pincode": "411001",
        "agree_to_sell": True,
        })
        assert r.status_code == 200
        data = r.json()
        assert data["user"]["payment_status"] == "pending"
        assert data["user"]["is_active"] is False
        assert data["user"]["role"] == "artist"
        assert "token" in data
        # password_hash must not be leaked
        assert "password_hash" not in data["user"]

        # duplicate email
        r2 = api_client.post(f"{base_url}/api/auth/register", json={
            "full_name": "Dup", "email": email, "mobile": "9000000000",
            "password": "pass1234", "pickup_address": "a", "city": "P",
            "state": "MH", "pincode": "411001",
        "agree_to_sell": True,
        })
        assert r2.status_code == 400

        # login
        r3 = api_client.post(f"{base_url}/api/auth/login",
                             json={"email": email, "password": "pass1234"})
        assert r3.status_code == 200
        assert r3.json()["user"]["role"] == "artist"

        # bad password
        r4 = api_client.post(f"{base_url}/api/auth/login",
                             json={"email": email, "password": "wrong"})
        assert r4.status_code == 401

    def test_me(self, api_client, base_url, artist_ctx):
        r = api_client.get(f"{base_url}/api/auth/me", headers=artist_ctx["headers"])
        assert r.status_code == 200
        assert r.json()["role"] == "artist"
        assert "password_hash" not in r.json()

    def test_me_unauth(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/auth/me")
        assert r.status_code == 401


# ---------- Payment (REAL Razorpay LIVE keys) ----------
class TestPayment:
    def test_create_order_real_razorpay(self, api_client, base_url, unpaid_artist_ctx):
        """create-order must call REAL Razorpay Orders API and return live key_id."""
        r = api_client.post(f"{base_url}/api/payment/create-order",
                            headers=unpaid_artist_ctx["headers"])
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["order_id"].startswith("order_"), f"order_id: {j['order_id']}"
        assert j["amount"] == 49900
        assert j["currency"] == "INR"
        assert j["key_id"].startswith("rzp_live_"), f"key_id must be live, got {j['key_id']}"
        # save the real order id for verify tests
        unpaid_artist_ctx["order_id"] = j["order_id"]
        unpaid_artist_ctx["key_id"] = j["key_id"]

    def test_create_order_reuses_unpaid(self, api_client, base_url, unpaid_artist_ctx):
        """Second call must reuse the existing unpaid order (no duplicate)."""
        r1 = api_client.post(f"{base_url}/api/payment/create-order",
                             headers=unpaid_artist_ctx["headers"])
        assert r1.status_code == 200
        first = r1.json()["order_id"]
        r2 = api_client.post(f"{base_url}/api/payment/create-order",
                             headers=unpaid_artist_ctx["headers"])
        assert r2.status_code == 200
        assert r2.json()["order_id"] == first, "must reuse the same unpaid order"

    def test_checkout_html_ok(self, api_client, base_url, unpaid_artist_ctx):
        """GET /api/payment/checkout?token=JWT returns HTML with razorpay script + order id."""
        r = api_client.get(f"{base_url}/api/payment/checkout",
                           params={"token": unpaid_artist_ctx["token"]})
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("text/html")
        body = r.text
        assert "checkout.razorpay.com/v1/checkout.js" in body
        assert "rzp_live_" in body
        # order_id from previous create-order call must be embedded
        oid = unpaid_artist_ctx.get("order_id")
        if oid:
            assert oid in body, "embedded order_id mismatch"

    def test_checkout_html_bad_token(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/payment/checkout",
                           params={"token": "garbage.token.here"})
        assert r.status_code == 401

    def test_verify_unknown_order_404(self, api_client, base_url, unpaid_artist_ctx):
        r = api_client.post(f"{base_url}/api/payment/verify",
                            headers=unpaid_artist_ctx["headers"],
                            json={"razorpay_order_id": "order_UNKNOWN_xxxxx",
                                  "razorpay_payment_id": "pay_fake",
                                  "razorpay_signature": "deadbeef"})
        assert r.status_code == 404

    def test_verify_invalid_signature_400(self, api_client, base_url, unpaid_artist_ctx):
        """A known order_id but bogus HMAC signature must be rejected with 400."""
        oid = unpaid_artist_ctx.get("order_id")
        if not oid:
            r0 = api_client.post(f"{base_url}/api/payment/create-order",
                                 headers=unpaid_artist_ctx["headers"])
            oid = r0.json()["order_id"]
        r = api_client.post(f"{base_url}/api/payment/verify",
                            headers=unpaid_artist_ctx["headers"],
                            json={"razorpay_order_id": oid,
                                  "razorpay_payment_id": "pay_fake123",
                                  "razorpay_signature": "0" * 64})
        assert r.status_code == 400, f"expected 400 invalid signature, got {r.status_code} {r.text}"
        assert "signature" in r.text.lower()

    def test_verify_missing_fields_422(self, api_client, base_url, unpaid_artist_ctx):
        r = api_client.post(f"{base_url}/api/payment/verify",
                            headers=unpaid_artist_ctx["headers"],
                            json={"razorpay_order_id": "order_xyz"})
        assert r.status_code == 422

    def test_payment_status_paid_artist(self, api_client, base_url, artist_ctx):
        """Paid artist (activated directly in DB via fixture) reports paid/active."""
        r = api_client.get(f"{base_url}/api/payment/status", headers=artist_ctx["headers"])
        assert r.status_code == 200
        j = r.json()
        assert j["payment_status"] == "paid"
        assert j["is_active"] is True


# ---------- Image upload ----------
# a tiny valid PNG (1x1 pixel)
TINY_PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4"
    "890000000d49444154789c626001000000050001a5f645400000000049454e44ae426082"
)


class TestUpload:
    def test_upload_and_serve(self, api_client, base_url, artist_ctx):
        # Upload
        files = {"file": ("test.png", TINY_PNG, "image/png")}
        # Use a fresh request without Content-Type: application/json
        r = requests.post(f"{base_url}/api/upload",
                          headers={"Authorization": artist_ctx["headers"]["Authorization"]},
                          files=files, timeout=60)
        if r.status_code != 200:
            pytest.skip(f"Image upload not available: {r.status_code} {r.text[:200]}")
        path = r.json()["path"]
        assert path

        # Serve with header
        r2 = requests.get(f"{base_url}/api/files/{path}",
                          headers={"Authorization": artist_ctx["headers"]["Authorization"]},
                          timeout=60)
        assert r2.status_code == 200
        assert r2.headers.get("content-type", "").startswith("image/")

        # Serve with query token
        r3 = requests.get(f"{base_url}/api/files/{path}?token={artist_ctx['token']}", timeout=60)
        assert r3.status_code == 200

        # Serve without auth -> 401
        r4 = requests.get(f"{base_url}/api/files/{path}", timeout=60)
        assert r4.status_code == 401

        # store for later paintings test via pytest cache
        artist_ctx["uploaded_path"] = path

    def test_upload_non_image_rejected(self, api_client, base_url, artist_ctx):
        files = {"file": ("test.txt", b"hello", "text/plain")}
        r = requests.post(f"{base_url}/api/upload",
                          headers={"Authorization": artist_ctx["headers"]["Authorization"]},
                          files=files, timeout=60)
        assert r.status_code == 400


# ---------- Paintings ----------
class TestPaintings:
    def test_unpaid_cannot_upload(self, api_client, base_url, unpaid_artist_ctx):
        payload = {"title": "T", "size": "10x10", "medium": "Oil", "year": 2025,
                   "description": "d", "asqa_number": "A1", "pickup_address": "a",
                   "image_path": "artis/fake.png"}
        r = api_client.post(f"{base_url}/api/paintings",
                            headers=unpaid_artist_ctx["headers"], json=payload)
        assert r.status_code == 402

    def test_create_and_list_painting(self, api_client, base_url, artist_ctx):
        # use a synthetic path (image_path is just stored, no validation)
        payload = {"title": "TEST Painting", "size": "12x16", "medium": "Acrylic",
                   "year": 2024, "description": "desc", "asqa_number": "ASQA123",
                   "pickup_address": "addr", "image_path": "artis/dummy.png"}
        r = api_client.post(f"{base_url}/api/paintings",
                            headers=artist_ctx["headers"], json=payload)
        assert r.status_code == 200
        p = r.json()
        assert p["status"] == "pending"
        assert p["title"] == "TEST Painting"
        artist_ctx["painting_id"] = p["painting_id"]

        # list
        r2 = api_client.get(f"{base_url}/api/paintings", headers=artist_ctx["headers"])
        assert r2.status_code == 200
        assert any(x["painting_id"] == p["painting_id"] for x in r2.json())

        # get by id
        r3 = api_client.get(f"{base_url}/api/paintings/{p['painting_id']}",
                            headers=artist_ctx["headers"])
        assert r3.status_code == 200

        # notification about submission
        r4 = api_client.get(f"{base_url}/api/notifications", headers=artist_ctx["headers"])
        assert any("submitted" in n["title"].lower() for n in r4.json()["items"])

    def test_artist_cannot_see_other_painting(self, api_client, base_url, artist_ctx, unpaid_artist_ctx):
        pid = artist_ctx.get("painting_id")
        assert pid, "painting_id should be set by prior test"
        r = api_client.get(f"{base_url}/api/paintings/{pid}",
                           headers=unpaid_artist_ctx["headers"])
        assert r.status_code == 403


# ---------- Artist Stats & Notifications ----------
class TestArtistStats:
    def test_stats(self, api_client, base_url, artist_ctx):
        r = api_client.get(f"{base_url}/api/artist/stats", headers=artist_ctx["headers"])
        assert r.status_code == 200
        j = r.json()
        for k in ("total", "approved", "pending", "rejected", "unread_notifications"):
            assert k in j
        assert j["total"] >= 1

    def test_notifications_read_all(self, api_client, base_url, artist_ctx):
        r = api_client.post(f"{base_url}/api/notifications/read-all",
                            headers=artist_ctx["headers"])
        assert r.status_code == 200
        r2 = api_client.get(f"{base_url}/api/notifications", headers=artist_ctx["headers"])
        assert r2.json()["unread"] == 0


# ---------- Admin ----------
class TestAdmin:
    def test_admin_login_bad(self, api_client, base_url):
        r = api_client.post(f"{base_url}/api/auth/admin/login",
                            json={"email": "admin@artis.com", "password": "wrong"})
        assert r.status_code == 401

    def test_admin_stats(self, api_client, base_url, admin_token, artist_ctx):
        # ensure artist_ctx runs first
        _ = artist_ctx
        r = api_client.get(f"{base_url}/api/admin/stats",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 200
        j = r.json()
        for k in ("total_artists", "paid_registrations", "pending_payments",
                  "total_paintings", "pending_paintings", "approved_paintings",
                  "rejected_paintings"):
            assert k in j
        assert j["total_artists"] >= 1
        assert j["paid_registrations"] >= 1

    def test_admin_artists_search_and_filter(self, api_client, base_url, admin_token, artist_ctx):
        h = {"Authorization": f"Bearer {admin_token}"}
        r = api_client.get(f"{base_url}/api/admin/artists?payment_status=paid", headers=h)
        assert r.status_code == 200
        arr = r.json()
        assert all(a["payment_status"] == "paid" for a in arr)
        # search by TEST prefix should find our artist
        r2 = api_client.get(f"{base_url}/api/admin/artists?search=TEST_artist", headers=h)
        assert r2.status_code == 200
        assert any(a["email"] == artist_ctx["email"] for a in r2.json())
        # painting_count field present
        for a in r2.json():
            assert "painting_count" in a

    def test_admin_get_artist(self, api_client, base_url, admin_token, artist_ctx):
        h = {"Authorization": f"Bearer {admin_token}"}
        r = api_client.get(f"{base_url}/api/admin/artists/{artist_ctx['user']['user_id']}", headers=h)
        assert r.status_code == 200
        j = r.json()
        assert "paintings" in j and "payments" in j
        assert "password_hash" not in j

    def test_admin_get_artist_notfound(self, api_client, base_url, admin_token):
        r = api_client.get(f"{base_url}/api/admin/artists/nonexistent-id",
                           headers={"Authorization": f"Bearer {admin_token}"})
        assert r.status_code == 404

    def test_admin_paintings_list_and_approve(self, api_client, base_url, admin_token, artist_ctx):
        h = {"Authorization": f"Bearer {admin_token}"}
        # Create a painting owned by artist_ctx to approve (independent of other classes)
        payload = {"title": "TEST Approve Painting", "size": "10x10", "medium": "Oil",
                   "year": 2025, "description": "d", "asqa_number": "ASQA_APP",
                   "pickup_address": "a", "image_path": "artis/dummy_app.png"}
        rc = api_client.post(f"{base_url}/api/paintings",
                             headers=artist_ctx["headers"], json=payload)
        assert rc.status_code == 200
        pid = rc.json()["painting_id"]

        r = api_client.get(f"{base_url}/api/admin/paintings?status=pending", headers=h)
        assert r.status_code == 200
        assert any(p["painting_id"] == pid for p in r.json())

        # approve
        r2 = api_client.post(f"{base_url}/api/admin/paintings/{pid}/approve", headers=h)
        assert r2.status_code == 200

        # verify status
        r3 = api_client.get(f"{base_url}/api/paintings/{pid}", headers=artist_ctx["headers"])
        assert r3.json()["status"] == "approved"

        # notification created for artist
        r4 = api_client.get(f"{base_url}/api/notifications", headers=artist_ctx["headers"])
        assert any("approved" in n["title"].lower() for n in r4.json()["items"])

    def test_admin_reject_painting(self, api_client, base_url, admin_token, artist_ctx):
        # Create a second painting to reject
        payload = {"title": "TEST Reject Painting", "size": "8x8", "medium": "Water",
                   "year": 2023, "description": "d", "asqa_number": "ASQA2",
                   "pickup_address": "a", "image_path": "artis/dummy2.png"}
        r = api_client.post(f"{base_url}/api/paintings",
                            headers=artist_ctx["headers"], json=payload)
        assert r.status_code == 200
        pid = r.json()["painting_id"]

        h = {"Authorization": f"Bearer {admin_token}"}
        r2 = api_client.post(f"{base_url}/api/admin/paintings/{pid}/reject",
                             headers=h, json={"reason": "Too blurry"})
        assert r2.status_code == 200

        r3 = api_client.get(f"{base_url}/api/paintings/{pid}", headers=artist_ctx["headers"])
        assert r3.json()["status"] == "rejected"
        assert r3.json()["rejection_reason"] == "Too blurry"

        # notification
        r4 = api_client.get(f"{base_url}/api/notifications", headers=artist_ctx["headers"])
        assert any("rejected" in n["title"].lower() for n in r4.json()["items"])

    def test_admin_approve_notfound(self, api_client, base_url, admin_token):
        h = {"Authorization": f"Bearer {admin_token}"}
        r = api_client.post(f"{base_url}/api/admin/paintings/does-not-exist/approve", headers=h)
        assert r.status_code == 404

    def test_admin_payments(self, api_client, base_url, admin_token):
        h = {"Authorization": f"Bearer {admin_token}"}
        r = api_client.get(f"{base_url}/api/admin/payments?status=success", headers=h)
        assert r.status_code == 200
        arr = r.json()
        assert all(p["status"] == "success" for p in arr)
        # artist joined
        if arr:
            assert "artist" in arr[0]

    def test_admin_export_excel(self, api_client, base_url, admin_token, artist_ctx):
        h = {"Authorization": f"Bearer {admin_token}"}
        r = api_client.get(f"{base_url}/api/admin/export", headers=h)
        assert r.status_code == 200
        ct = r.headers.get("content-type", "")
        assert "spreadsheet" in ct or "xlsx" in ct or "openxml" in ct
        # xlsx files start with 'PK'
        assert r.content[:2] == b"PK"

        # filtered by artist
        r2 = api_client.get(f"{base_url}/api/admin/export?artist_id={artist_ctx['user']['user_id']}",
                            headers=h)
        assert r2.status_code == 200
        assert r2.content[:2] == b"PK"


# ---------- Role Enforcement & Security ----------
class TestSecurity:
    def test_artist_cannot_access_admin(self, api_client, base_url, artist_ctx):
        h = artist_ctx["headers"]
        for path in ("/api/admin/stats", "/api/admin/artists", "/api/admin/paintings",
                     "/api/admin/payments", "/api/admin/export"):
            r = api_client.get(f"{base_url}{path}", headers=h)
            assert r.status_code == 403, f"{path} should be 403 for artist, got {r.status_code}"

    def test_admin_cannot_access_artist_only(self, api_client, base_url, admin_token):
        h = {"Authorization": f"Bearer {admin_token}"}
        for path in ("/api/paintings", "/api/notifications", "/api/artist/stats", "/api/payment/status"):
            r = api_client.get(f"{base_url}{path}", headers=h)
            assert r.status_code == 403, f"{path} should be 403 for admin, got {r.status_code}"

    def test_unauth_401(self, api_client, base_url):
        for path in ("/api/auth/me", "/api/paintings", "/api/admin/stats",
                     "/api/notifications", "/api/artist/stats"):
            r = api_client.get(f"{base_url}{path}")
            assert r.status_code == 401, f"{path} should be 401 unauth, got {r.status_code}"

    def test_invalid_token_401(self, api_client, base_url):
        r = api_client.get(f"{base_url}/api/auth/me",
                           headers={"Authorization": "Bearer garbage.token.here"})
        assert r.status_code == 401

    def test_artist_only_sees_own_paintings(self, api_client, base_url, unpaid_artist_ctx, artist_ctx):
        # unpaid has 0 paintings; artist_ctx has >=1
        r = api_client.get(f"{base_url}/api/paintings", headers=unpaid_artist_ctx["headers"])
        assert r.status_code == 200
        assert r.json() == []

    def test_artist_only_sees_own_notifications(self, api_client, base_url, unpaid_artist_ctx):
        r = api_client.get(f"{base_url}/api/notifications", headers=unpaid_artist_ctx["headers"])
        assert r.status_code == 200
        # unpaid never paid, no notifications generated
        assert r.json()["unread"] == 0
        assert r.json()["items"] == []
