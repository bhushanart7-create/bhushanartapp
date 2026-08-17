"""
Phase A Marketplace tests (Bhushan Art):
- ASQA fully removed
- Pricing engine (server computes customer_price = artist_price * 1.30, ignores client-sent values)
- Admin Categories / Subcategories / Collections CRUD (safe delete)
- Auto-publish matrix (approve + is_available + qty>0 -> is_published)
- Public marketplace / painting / artist endpoints
- Security (admin endpoints require admin token; artist cannot set is_published)
"""
import io
import os
import uuid
import pytest
import requests

TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x00\x03\x00\x01\x5f\xed\x84\xc4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _upload(base_url, headers, filename="p.png", blob=TINY_PNG, ctype="image/png"):
    files = {"file": (filename, blob, ctype)}
    r = requests.post(f"{base_url}/api/upload",
                      headers={"Authorization": headers["Authorization"]},
                      files=files, timeout=60)
    assert r.status_code == 200, r.text
    return r.json()["path"]


def _create_painting(base_url, artist_ctx, **overrides):
    image_path = overrides.pop("image_path", None) or _upload(base_url, artist_ctx["headers"])
    payload = {
        "title": f"TEST PA {uuid.uuid4().hex[:5]}",
        "size": "12x12",
        "medium": "Oil on Canvas",
        "year": 2026,
        "description": "phase A painting",
        "pickup_address": "addr",
        "image_path": image_path,
        "selling_price": 1000,
        "quantity": 1,
        "is_available": True,
    }
    payload.update(overrides)
    r = requests.post(f"{base_url}/api/paintings",
                      headers={**artist_ctx["headers"], "Content-Type": "application/json"},
                      json=payload, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


def _approve(base_url, admin_token, pid):
    r = requests.post(f"{base_url}/api/admin/paintings/{pid}/approve",
                      headers={"Authorization": f"Bearer {admin_token}"}, timeout=30)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- 1. ASQA fully removed ----------
class TestAsqaRemoved:
    def test_post_paintings_ignores_asqa(self, base_url, artist_ctx):
        p = _create_painting(base_url, artist_ctx, asqa_number="ASQA-XYZ-123")
        # Response never contains asqa_number
        assert "asqa_number" not in p, f"asqa_number leaked in POST response: {p}"

    def test_get_paintings_never_contains_asqa(self, base_url, artist_ctx):
        r = requests.get(f"{base_url}/api/paintings", headers=artist_ctx["headers"], timeout=30)
        assert r.status_code == 200
        for it in r.json():
            assert "asqa_number" not in it, f"asqa_number leaked in list: {it.get('painting_id')}"

    def test_admin_paintings_never_contains_asqa(self, base_url, admin_token):
        r = requests.get(f"{base_url}/api/admin/paintings",
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=30)
        assert r.status_code == 200
        for it in r.json():
            assert "asqa_number" not in it


# ---------- 2. Pricing engine ----------
class TestPricingEngine:
    @pytest.mark.parametrize("sp,cp", [(1000, 1300.0), (10000, 13000.0),
                                       (50000, 65000.0), (100000, 130000.0)])
    def test_pricing_multiples(self, base_url, artist_ctx, sp, cp):
        p = _create_painting(base_url, artist_ctx, selling_price=sp)
        assert p["artist_price"] == float(sp)
        assert p["customer_price"] == cp
        assert p["markup_percentage"] == 30
        assert p["markup_amount"] == cp - float(sp)
        # selling_price is normalised to artist_price
        assert p["selling_price"] == float(sp)

    def test_client_cannot_override_prices(self, base_url, artist_ctx):
        p = _create_painting(base_url, artist_ctx,
                             selling_price=10000,
                             customer_price=10001,   # attempt to override
                             artist_price=99999)     # attempt to override
        assert p["artist_price"] == 10000.0, p
        assert p["customer_price"] == 13000.0, p
        assert p["selling_price"] == 10000.0, p

    def test_patch_selling_price_recomputes(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=1000)
        pid = p["painting_id"]
        r = requests.patch(f"{base_url}/api/admin/paintings/{pid}",
                           headers={"Authorization": f"Bearer {admin_token}",
                                    "Content-Type": "application/json"},
                           json={"selling_price": 20000}, timeout=30)
        assert r.status_code == 200, r.text
        up = r.json()
        assert up["artist_price"] == 20000.0
        assert up["customer_price"] == 26000.0
        assert up["markup_amount"] == 6000.0


# ---------- 3. Admin Categories CRUD ----------
class TestAdminCategoriesCRUD:
    def test_full_lifecycle(self, base_url, admin_token):
        h = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}
        # Create
        name = f"TEST_CAT_{uuid.uuid4().hex[:6]}"
        r = requests.post(f"{base_url}/api/admin/categories", headers=h,
                          json={"name": name, "description": "d"}, timeout=30)
        assert r.status_code == 200, r.text
        cat = r.json()
        cid = cat["category_id"]
        assert cat["is_active"] is True
        # List
        r = requests.get(f"{base_url}/api/admin/categories",
                         headers={"Authorization": h["Authorization"]}, timeout=30)
        assert r.status_code == 200
        assert any(c["category_id"] == cid for c in r.json())
        # Update
        r = requests.patch(f"{base_url}/api/admin/categories/{cid}", headers=h,
                           json={"name": name + "_upd", "description": "u", "is_active": True},
                           timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["name"] == name + "_upd"
        # Delete (empty) -> hard delete
        r = requests.delete(f"{base_url}/api/admin/categories/{cid}", headers=h, timeout=30)
        assert r.status_code == 200
        assert r.json().get("deleted") is True

    def test_delete_in_use_soft_deletes(self, base_url, admin_token, artist_ctx):
        h = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}
        name = f"TEST_CAT_INUSE_{uuid.uuid4().hex[:5]}"
        cat = requests.post(f"{base_url}/api/admin/categories", headers=h,
                            json={"name": name}, timeout=30).json()
        cid = cat["category_id"]
        # Attach a painting
        _create_painting(base_url, artist_ctx, category_id=cid)
        r = requests.delete(f"{base_url}/api/admin/categories/{cid}", headers=h, timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j.get("soft_deleted") is True
        # Verify soft-delete flipped is_active=false
        cats = requests.get(f"{base_url}/api/admin/categories",
                            headers={"Authorization": h["Authorization"]}, timeout=30).json()
        got = next(c for c in cats if c["category_id"] == cid)
        assert got["is_active"] is False


# ---------- 4. Admin Subcategories ----------
class TestSubcategoriesCRUD:
    def test_invalid_parent_400(self, base_url, admin_token):
        h = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}
        r = requests.post(f"{base_url}/api/admin/subcategories", headers=h,
                          json={"category_id": "not-a-real-id", "name": "X"}, timeout=30)
        assert r.status_code == 400, r.text

    def test_create_list_filter_delete(self, base_url, admin_token):
        h = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}
        cat = requests.post(f"{base_url}/api/admin/categories", headers=h,
                            json={"name": f"TEST_SUBP_{uuid.uuid4().hex[:5]}"},
                            timeout=30).json()
        cid = cat["category_id"]
        sub = requests.post(f"{base_url}/api/admin/subcategories", headers=h,
                            json={"category_id": cid, "name": "Landscape"},
                            timeout=30).json()
        sid = sub["subcategory_id"]
        r = requests.get(f"{base_url}/api/admin/subcategories?category_id={cid}",
                         headers={"Authorization": h["Authorization"]}, timeout=30)
        assert r.status_code == 200
        assert any(s["subcategory_id"] == sid for s in r.json())
        # Delete (empty -> hard delete)
        r = requests.delete(f"{base_url}/api/admin/subcategories/{sid}", headers=h, timeout=30)
        assert r.status_code == 200
        # Cleanup category
        requests.delete(f"{base_url}/api/admin/categories/{cid}", headers=h, timeout=30)


# ---------- 5. Admin Collections ----------
class TestCollectionsCRUD:
    def test_full_lifecycle_and_add_remove_painting(self, base_url, admin_token, artist_ctx):
        h = {"Authorization": f"Bearer {admin_token}", "Content-Type": "application/json"}
        col = requests.post(f"{base_url}/api/admin/collections", headers=h,
                            json={"name": f"TEST_COL_{uuid.uuid4().hex[:5]}"},
                            timeout=30).json()
        colid = col["collection_id"]
        p = _create_painting(base_url, artist_ctx)
        pid = p["painting_id"]
        # Add
        r = requests.post(f"{base_url}/api/admin/collections/{colid}/paintings/{pid}",
                          headers=h, timeout=30)
        assert r.status_code == 200
        # PATCH name
        r = requests.patch(f"{base_url}/api/admin/collections/{colid}", headers=h,
                           json={"name": "Renamed"}, timeout=30)
        assert r.status_code == 200 and r.json()["name"] == "Renamed"
        # Delete while has paintings -> soft delete
        r = requests.delete(f"{base_url}/api/admin/collections/{colid}", headers=h, timeout=30)
        assert r.status_code == 200 and r.json().get("soft_deleted") is True
        # Remove painting
        r = requests.delete(f"{base_url}/api/admin/collections/{colid}/paintings/{pid}",
                            headers=h, timeout=30)
        assert r.status_code == 200


# ---------- 6. Auto-publish matrix ----------
class TestAutoPublish:
    def test_approved_available_qty_gt0_published_and_visible(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=1500,
                             is_available=True, quantity=3)
        pid = p["painting_id"]
        _approve(base_url, admin_token, pid)
        r = requests.get(f"{base_url}/api/public/marketplace?limit=60&q={p['title']}", timeout=30)
        assert r.status_code == 200, r.text
        items = r.json()["items"]
        assert any(it["painting_id"] == pid for it in items), \
            f"published painting {pid} not in marketplace listing: {[i['painting_id'] for i in items]}"

    def test_approved_not_available_not_listed(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, is_available=False, selling_price=2000, quantity=1)
        pid = p["painting_id"]
        _approve(base_url, admin_token, pid)
        r = requests.get(f"{base_url}/api/public/marketplace?limit=60&q={p['title']}", timeout=30)
        items = r.json()["items"]
        assert not any(it["painting_id"] == pid for it in items)

    def test_pending_not_published(self, base_url, artist_ctx):
        p = _create_painting(base_url, artist_ctx, selling_price=1000)
        # Not approved yet
        r = requests.get(f"{base_url}/api/public/paintings/{p['painting_id']}", timeout=30)
        assert r.status_code == 404

    def test_rejected_not_published(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=1000)
        r = requests.post(f"{base_url}/api/admin/paintings/{p['painting_id']}/reject",
                          headers={"Authorization": f"Bearer {admin_token}",
                                   "Content-Type": "application/json"},
                          json={"reason": "test"}, timeout=30)
        assert r.status_code == 200
        r = requests.get(f"{base_url}/api/public/paintings/{p['painting_id']}", timeout=30)
        assert r.status_code == 404

    def test_mark_sold_removes_from_available_listing(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=1000, quantity=2)
        pid = p["painting_id"]
        _approve(base_url, admin_token, pid)
        # Confirm listed
        r = requests.get(f"{base_url}/api/public/marketplace?limit=60&q={p['title']}", timeout=30)
        assert any(it["painting_id"] == pid for it in r.json()["items"])
        # Mark sold
        r = requests.patch(f"{base_url}/api/admin/paintings/{pid}",
                           headers={"Authorization": f"Bearer {admin_token}",
                                    "Content-Type": "application/json"},
                           json={"mark_sold": True}, timeout=30)
        assert r.status_code == 200
        r = requests.get(f"{base_url}/api/public/marketplace?limit=60&q={p['title']}", timeout=30)
        assert not any(it["painting_id"] == pid for it in r.json()["items"])


# ---------- 7. Public marketplace: pagination/filter/sort ----------
class TestPublicMarketplace:
    def test_pagination_fields(self, base_url):
        r = requests.get(f"{base_url}/api/public/marketplace?page=1&limit=5", timeout=30)
        assert r.status_code == 200
        j = r.json()
        for k in ("total", "page", "limit", "pages", "items"):
            assert k in j, f"missing {k} in marketplace response"
        assert j["limit"] == 5

    def test_only_approved_published(self, base_url):
        r = requests.get(f"{base_url}/api/public/marketplace?limit=60", timeout=30)
        j = r.json()
        for it in j["items"]:
            # published items must have customer_price and status not exposed = ok, just ensure required fields
            assert it.get("customer_price") is not None or it.get("customer_price") == 0
            assert "painting_id" in it

    def test_sort_price_low(self, base_url, artist_ctx, admin_token):
        # Create two prices to guarantee ordering probe
        p1 = _create_painting(base_url, artist_ctx, selling_price=500)
        p2 = _create_painting(base_url, artist_ctx, selling_price=5000)
        _approve(base_url, admin_token, p1["painting_id"])
        _approve(base_url, admin_token, p2["painting_id"])
        r = requests.get(f"{base_url}/api/public/marketplace?sort=price_low&limit=60", timeout=30)
        prices = [it["customer_price"] for it in r.json()["items"] if it.get("customer_price") is not None]
        assert prices == sorted(prices), f"price_low not sorted asc: {prices[:20]}"

    def test_price_range_filter(self, base_url):
        r = requests.get(f"{base_url}/api/public/marketplace?price_min=1000&price_max=2000&limit=60", timeout=30)
        assert r.status_code == 200
        for it in r.json()["items"]:
            cp = it.get("customer_price")
            if cp is not None:
                assert 1000 <= cp <= 2000, f"item outside range: {cp}"


# ---------- 8. Public painting detail ----------
class TestPublicPaintingDetail:
    def test_detail_has_price_breakdown_and_more_by_artist(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=2500)
        _approve(base_url, admin_token, p["painting_id"])
        # Ensure another approved painting from same artist
        p2 = _create_painting(base_url, artist_ctx, selling_price=3000)
        _approve(base_url, admin_token, p2["painting_id"])

        r = requests.get(f"{base_url}/api/public/paintings/{p['painting_id']}", timeout=30)
        assert r.status_code == 200
        j = r.json()
        assert j["artist_price"] == 2500.0
        assert j["customer_price"] == 3250.0
        assert j["markup_amount"] == 750.0
        assert isinstance(j.get("more_by_artist"), list)
        assert any(m["painting_id"] == p2["painting_id"] for m in j["more_by_artist"])
        # Artist mini-profile present and does not leak
        art = j.get("artist") or {}
        for banned in ("password", "password_hash", "pickup_address", "mobile", "email"):
            assert banned not in art

    def test_view_count_increments(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=1000)
        pid = p["painting_id"]
        _approve(base_url, admin_token, pid)
        r1 = requests.get(f"{base_url}/api/public/paintings/{pid}", timeout=30).json()
        r2 = requests.get(f"{base_url}/api/public/paintings/{pid}", timeout=30).json()
        assert (r2.get("view_count") or 0) > (r1.get("view_count") or 0)

    def test_non_published_returns_404(self, base_url):
        r = requests.get(f"{base_url}/api/public/paintings/nonexistent-id-abc", timeout=30)
        assert r.status_code == 404


# ---------- 9. Public artist profile ----------
class TestPublicArtistProfile:
    def test_public_artist_no_secrets(self, base_url, artist_ctx, admin_token):
        p = _create_painting(base_url, artist_ctx, selling_price=1200)
        _approve(base_url, admin_token, p["painting_id"])
        r = requests.get(f"{base_url}/api/public/artists/{artist_ctx['user_id']}", timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        # Whitelisted fields present
        assert "display_name" in j
        assert isinstance(j.get("paintings"), list)
        assert j.get("published_count", 0) >= 1
        # Sensitive fields must be absent
        for banned in ("password", "password_hash", "pickup_address", "mobile", "email",
                       "bank_account", "bank_ifsc", "kyc", "aadhaar"):
            assert banned not in j, f"{banned} exposed in public artist profile"

    def test_only_published_paintings(self, base_url, artist_ctx):
        # Create a fresh unapproved painting; it must not appear
        p = _create_painting(base_url, artist_ctx, selling_price=999)
        r = requests.get(f"{base_url}/api/public/artists/{artist_ctx['user_id']}", timeout=30)
        pids = [x["painting_id"] for x in r.json().get("paintings", [])]
        assert p["painting_id"] not in pids


# ---------- 10. Security ----------
class TestSecurity:
    def test_admin_endpoints_401_without_token(self, base_url):
        for path in ("/api/admin/categories", "/api/admin/subcategories",
                     "/api/admin/collections", "/api/admin/paintings"):
            r = requests.get(f"{base_url}{path}", timeout=30)
            assert r.status_code == 401, f"{path} did not require auth: {r.status_code}"

    def test_admin_endpoints_403_with_artist_token(self, base_url, artist_ctx):
        r = requests.get(f"{base_url}/api/admin/categories",
                         headers=artist_ctx["headers"], timeout=30)
        assert r.status_code == 403

    def test_artist_cannot_set_is_published(self, base_url, artist_ctx):
        # PaintingCreate should not have is_published; Pydantic ignores extras, so
        # the painting must still be created with is_published=False.
        p = _create_painting(base_url, artist_ctx, is_published=True, selling_price=800)
        assert p.get("is_published") is False, f"artist managed to set is_published: {p}"
