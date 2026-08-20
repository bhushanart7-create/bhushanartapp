"""Phase B — Customer shopping (auth, wishlist, orders, admin orders, tickets)."""
import os
import uuid
import hmac
import hashlib
import pytest
import requests
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

# Base URL from frontend .env (EXPO_PUBLIC_BACKEND_URL)
BASE_URL = None
fe_env = Path(__file__).parent.parent.parent / "frontend" / ".env"
for line in fe_env.read_text().splitlines():
    if line.startswith("EXPO_PUBLIC_BACKEND_URL="):
        BASE_URL = line.split("=", 1)[1].strip().strip('"').rstrip("/")

RZ_SECRET = os.environ.get("RAZORPAY_KEY_SECRET", "")

SHIP_ADDR = {
    "name": "TEST Buyer",
    "phone": "9876543210",
    "email": "TEST_buyer_addr@test.com",
    "line1": "12 Test Lane",
    "line2": "Near Landmark",
    "city": "Mumbai",
    "state": "MH",
    "pincode": "400001",
}


# ---------------- Fixtures ----------------
@pytest.fixture(scope="module")
def s():
    sess = requests.Session()
    sess.headers.update({"Content-Type": "application/json"})
    return sess


@pytest.fixture(scope="module")
def admin_headers(s):
    r = s.post(f"{BASE_URL}/api/auth/admin/login",
               json={"email": "admin@bhushanart.com", "password": "Admin@123"})
    assert r.status_code == 200, f"admin login failed: {r.text}"
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def customer_ctx(s):
    """Register a fresh customer for isolation."""
    email = f"TEST_cust_{uuid.uuid4().hex[:8]}@test.com"
    payload = {"full_name": "TEST Buyer", "email": email,
               "password": "buyer123", "mobile": "9876543210"}
    r = s.post(f"{BASE_URL}/api/customer/register", json=payload)
    assert r.status_code == 200, r.text
    data = r.json()
    return {"token": data["token"], "user": data["user"], "email": email,
            "password": "buyer123",
            "headers": {"Authorization": f"Bearer {data['token']}"}}


@pytest.fixture(scope="module")
def in_stock_painting(s, admin_headers):
    """Pick an in-stock published & priced painting from public marketplace,
    and bump quantity high so multiple order-tests can run against it."""
    r = requests.get(f"{BASE_URL}/api/public/marketplace?limit=50")
    assert r.status_code == 200
    items = r.json().get("items", [])
    target = None
    for p in items:
        if (p.get("customer_price") and p["customer_price"] > 0
                and (p.get("quantity") or 0) > 0
                and p.get("is_available", True)):
            target = p
            break
    if not target:
        pytest.skip("No in-stock priced painting available in marketplace")
    pid = target["painting_id"]
    # Bump stock to 20 so all order tests can consume 1 each
    s.patch(f"{BASE_URL}/api/admin/paintings/{pid}",
            json={"quantity": 20, "is_available": True}, headers=admin_headers)
    # refresh
    r2 = requests.get(f"{BASE_URL}/api/public/paintings/{pid}")
    if r2.status_code == 200:
        target = {**target, **r2.json()}
    return target


# ---------------- Customer Auth ----------------
class TestCustomerAuth:
    def test_register_returns_token_and_user(self, s):
        email = f"TEST_r_{uuid.uuid4().hex[:8]}@test.com"
        r = s.post(f"{BASE_URL}/api/customer/register",
                   json={"full_name": "TEST R", "email": email,
                         "password": "buyer123", "mobile": "9990001111"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert "token" in d and "user" in d
        assert d["user"]["email"] == email
        assert d["user"]["role"] == "customer"
        assert "password_hash" not in d["user"]

    def test_register_duplicate_email_400(self, s, customer_ctx):
        r = s.post(f"{BASE_URL}/api/customer/register",
                   json={"full_name": "Dup", "email": customer_ctx["email"],
                         "password": "buyer123"})
        assert r.status_code == 400

    def test_login_success(self, s, customer_ctx):
        r = s.post(f"{BASE_URL}/api/customer/login",
                   json={"email": customer_ctx["email"], "password": customer_ctx["password"]})
        assert r.status_code == 200
        assert r.json()["user"]["role"] == "customer"

    def test_login_wrong_password_401(self, s, customer_ctx):
        r = s.post(f"{BASE_URL}/api/customer/login",
                   json={"email": customer_ctx["email"], "password": "wrong_pw"})
        assert r.status_code == 401

    def test_me_requires_customer_token(self, s, customer_ctx):
        r = s.get(f"{BASE_URL}/api/customer/me", headers=customer_ctx["headers"])
        assert r.status_code == 200
        assert r.json()["email"] == customer_ctx["email"]
        assert "password_hash" not in r.json()

    def test_me_without_token_unauth(self, s):
        r = s.get(f"{BASE_URL}/api/customer/me")
        assert r.status_code in (401, 403)


# ---------------- Wishlist ----------------
class TestWishlist:
    def test_add_then_get_shows_painting(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/customer/wishlist/{pid}",
                   headers=customer_ctx["headers"])
        assert r.status_code == 200
        r2 = s.get(f"{BASE_URL}/api/customer/wishlist", headers=customer_ctx["headers"])
        assert r2.status_code == 200
        ids = [p["painting_id"] for p in r2.json()]
        assert pid in ids

    def test_delete_removes_it(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        s.post(f"{BASE_URL}/api/customer/wishlist/{pid}", headers=customer_ctx["headers"])
        r = s.delete(f"{BASE_URL}/api/customer/wishlist/{pid}",
                     headers=customer_ctx["headers"])
        assert r.status_code == 200
        r2 = s.get(f"{BASE_URL}/api/customer/wishlist", headers=customer_ctx["headers"])
        ids = [p["painting_id"] for p in r2.json()]
        assert pid not in ids

    def test_wishlist_unauth(self, s, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/customer/wishlist/{pid}")
        assert r.status_code in (401, 403)
        r2 = s.get(f"{BASE_URL}/api/customer/wishlist")
        assert r2.status_code in (401, 403)

    def test_wishlist_with_admin_token_forbidden(self, s, admin_headers, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/customer/wishlist/{pid}", headers=admin_headers)
        assert r.status_code == 403


# ---------------- Orders (COD / WhatsApp / Razorpay / Guest / Pricing) ----------------
class TestOrders:
    def _order_payload(self, painting_id, qty=1, method="cod"):
        return {
            "items": [{"painting_id": painting_id, "quantity": qty}],
            "shipping_address": SHIP_ADDR,
            "payment_method": method,
        }

    def test_cod_creates_order_decrements_stock(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        # Get current quantity
        r0 = s.get(f"{BASE_URL}/api/public/paintings/{pid}")
        assert r0.status_code == 200
        before_q = r0.json().get("quantity") or 0
        if before_q < 1:
            pytest.skip("painting became out of stock")

        payload = self._order_payload(pid, 1, "cod")
        # Try to inject fake price (should be ignored — model has no such field)
        payload["items"][0]["price"] = 1
        payload["total"] = 1

        r = s.post(f"{BASE_URL}/api/orders", json=payload, headers=customer_ctx["headers"])
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["status"] == "cod_pending"
        assert d["total"] == round(in_stock_painting["customer_price"], 2)

        # stock decremented
        r1 = s.get(f"{BASE_URL}/api/public/paintings/{pid}")
        if r1.status_code == 200:
            after_q = r1.json().get("quantity") or 0
            assert after_q == before_q - 1, f"stock not decremented: {before_q}->{after_q}"

        # order visible in my orders
        rm = s.get(f"{BASE_URL}/api/orders", headers=customer_ctx["headers"])
        assert rm.status_code == 200
        assert any(o["order_id"] == d["order_id"] for o in rm.json())

    def test_cod_out_of_stock_returns_409(self, s, customer_ctx, admin_headers, in_stock_painting):
        """Force one painting to zero stock via admin PATCH and expect 409."""
        # Find another painting we can use — pick one distinct + published + priced
        r = requests.get(f"{BASE_URL}/api/public/marketplace?limit=50")
        items = r.json().get("items", [])
        target = None
        for p in items:
            if (p["painting_id"] != in_stock_painting["painting_id"]
                    and p.get("customer_price") and p["customer_price"] > 0):
                target = p
                break
        if not target:
            pytest.skip("Need a second painting for OOS test")
        pid = target["painting_id"]
        # Mark unavailable via admin PATCH
        pr = s.patch(f"{BASE_URL}/api/admin/paintings/{pid}",
                     json={"is_available": False}, headers=admin_headers)
        assert pr.status_code in (200, 204), pr.text
        try:
            r2 = s.post(f"{BASE_URL}/api/orders",
                        json=self._order_payload(pid, 1, "cod"),
                        headers=customer_ctx["headers"])
            assert r2.status_code == 409
        finally:
            # restore availability
            s.patch(f"{BASE_URL}/api/admin/paintings/{pid}",
                    json={"is_available": True}, headers=admin_headers)

    def test_whatsapp_order_returns_url_and_enquiry(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/orders",
                   json=self._order_payload(pid, 1, "whatsapp"),
                   headers=customer_ctx["headers"])
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["status"] == "enquiry"
        assert d.get("whatsapp_url", "").startswith("https://wa.me/")

    def test_razorpay_order_creation_returns_amount_paise_and_keyid(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/orders",
                   json=self._order_payload(pid, 1, "razorpay"),
                   headers=customer_ctx["headers"])
        # Since it's LIVE keys but Razorpay `orders` create is fine — no charge
        assert r.status_code == 200, r.text
        d = r.json()
        assert "razorpay_order_id" in d and d["razorpay_order_id"].startswith("order_")
        assert d.get("key_id", "").startswith("rzp_")
        # paise = customer_price * 100
        assert d["amount"] == int(round(in_stock_painting["customer_price"] * 100))

    def test_order_verify_invalid_signature_400(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/orders",
                   json=self._order_payload(pid, 1, "razorpay"),
                   headers=customer_ctx["headers"])
        assert r.status_code == 200
        rz_order = r.json()["razorpay_order_id"]
        bad = s.post(f"{BASE_URL}/api/orders/verify", json={
            "razorpay_order_id": rz_order,
            "razorpay_payment_id": "pay_FAKE12345",
            "razorpay_signature": "deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
        })
        assert bad.status_code == 400
        assert "signature" in bad.json().get("detail", "").lower()

        # Even if signature computes correctly for a FAKE payment id,
        # payment lookup should mismatch and NOT mark the order paid.
        forged = hmac.new(RZ_SECRET.encode(),
                          f"{rz_order}|pay_FAKE12345".encode(),
                          hashlib.sha256).hexdigest()
        r2 = s.post(f"{BASE_URL}/api/orders/verify", json={
            "razorpay_order_id": rz_order,
            "razorpay_payment_id": "pay_FAKE12345",
            "razorpay_signature": forged,
        })
        # server calls RZ /payments/pay_FAKE12345 which will 404/error → 400/500
        assert r2.status_code != 200 or r2.json().get("status") != "paid"

    def test_guest_checkout_no_auth_succeeds(self, s, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        # Use fresh session with no auth header
        r = requests.post(f"{BASE_URL}/api/orders",
                          json=self._order_payload(pid, 1, "whatsapp"))
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["status"] == "enquiry"

    def test_my_orders_only_shows_own(self, s, customer_ctx, in_stock_painting):
        # create a second customer and ensure they cannot see the first's orders
        email = f"TEST_c2_{uuid.uuid4().hex[:8]}@test.com"
        r = s.post(f"{BASE_URL}/api/customer/register",
                   json={"full_name": "C2", "email": email, "password": "buyer123"})
        assert r.status_code == 200
        headers2 = {"Authorization": f"Bearer {r.json()['token']}"}
        rm1 = s.get(f"{BASE_URL}/api/orders", headers=customer_ctx["headers"])
        rm2 = s.get(f"{BASE_URL}/api/orders", headers=headers2)
        assert rm1.status_code == 200 and rm2.status_code == 200
        ids1 = {o["order_id"] for o in rm1.json()}
        ids2 = {o["order_id"] for o in rm2.json()}
        assert ids1.isdisjoint(ids2)

    def test_get_order_by_id_returns_order(self, s, customer_ctx, in_stock_painting):
        pid = in_stock_painting["painting_id"]
        r = s.post(f"{BASE_URL}/api/orders",
                   json=self._order_payload(pid, 1, "whatsapp"),
                   headers=customer_ctx["headers"])
        assert r.status_code == 200
        oid = r.json()["order_id"]
        r2 = s.get(f"{BASE_URL}/api/orders/{oid}", headers=customer_ctx["headers"])
        assert r2.status_code == 200
        assert r2.json()["order_id"] == oid


# ---------------- Admin Orders ----------------
class TestAdminOrders:
    def test_admin_lists_all_orders(self, s, admin_headers):
        r = s.get(f"{BASE_URL}/api/admin/orders", headers=admin_headers)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_admin_filter_by_status(self, s, admin_headers):
        r = s.get(f"{BASE_URL}/api/admin/orders?status=cod_pending", headers=admin_headers)
        assert r.status_code == 200
        for o in r.json():
            assert o["status"] == "cod_pending"

    def test_admin_patch_status_shipped(self, s, admin_headers):
        # find a cod_pending order
        r = s.get(f"{BASE_URL}/api/admin/orders?status=cod_pending", headers=admin_headers)
        orders = r.json()
        if not orders:
            pytest.skip("no cod_pending order")
        oid = orders[0]["order_id"]
        r2 = s.patch(f"{BASE_URL}/api/admin/orders/{oid}",
                     json={"status": "shipped"}, headers=admin_headers)
        assert r2.status_code == 200
        assert r2.json()["status"] == "shipped"
        # verify
        r3 = s.get(f"{BASE_URL}/api/admin/orders", headers=admin_headers)
        found = next((o for o in r3.json() if o["order_id"] == oid), None)
        assert found and found["status"] == "shipped"

    def test_admin_patch_invalid_status_400(self, s, admin_headers):
        r = s.get(f"{BASE_URL}/api/admin/orders", headers=admin_headers)
        if not r.json():
            pytest.skip("no orders")
        oid = r.json()[0]["order_id"]
        r2 = s.patch(f"{BASE_URL}/api/admin/orders/{oid}",
                     json={"status": "not_a_status"}, headers=admin_headers)
        assert r2.status_code == 400

    def test_admin_unauth_401(self, s):
        r = s.get(f"{BASE_URL}/api/admin/orders")
        assert r.status_code in (401, 403)


# ---------------- Customer Tickets ----------------
class TestCustomerTickets:
    def test_create_ticket(self, s, customer_ctx):
        r = s.post(f"{BASE_URL}/api/customer/tickets",
                   json={"subject": "TEST_help", "message": "Cannot pay"},
                   headers=customer_ctx["headers"])
        assert r.status_code == 200, r.text
        assert r.json()["subject"].startswith("TEST_help")
        return r.json()["ticket_id"]

    def test_list_tickets(self, s, customer_ctx):
        # create one
        s.post(f"{BASE_URL}/api/customer/tickets",
               json={"subject": "TEST_list", "message": "listing"},
               headers=customer_ctx["headers"])
        r = s.get(f"{BASE_URL}/api/customer/tickets", headers=customer_ctx["headers"])
        assert r.status_code == 200
        subjects = [t["subject"] for t in r.json()]
        assert any("TEST_list" in s2 for s2 in subjects)

    def test_customer_reply_and_admin_visibility(self, s, customer_ctx, admin_headers):
        # create ticket
        r = s.post(f"{BASE_URL}/api/customer/tickets",
                   json={"subject": "TEST_reply", "message": "orig"},
                   headers=customer_ctx["headers"])
        assert r.status_code == 200
        tid = r.json()["ticket_id"]
        # customer reply
        r2 = s.post(f"{BASE_URL}/api/tickets/{tid}/reply",
                    json={"body": "follow up message"},
                    headers=customer_ctx["headers"])
        assert r2.status_code == 200
        assert len(r2.json()["messages"]) >= 2
        # admin sees it
        r3 = s.get(f"{BASE_URL}/api/admin/tickets", headers=admin_headers)
        assert r3.status_code == 200
        assert any(t["ticket_id"] == tid for t in r3.json())
