"""
Iteration 6 focused tests:
- POST /api/upload accepts video (mp4) and image; rejects non image/video; requires auth
- POST /api/paintings persists new marketplace fields (sku_id, prices, packaging, GST,
  colour, hsn, extra_image_paths capped 9, video_paths capped 2, defaults)
- GET /api/paintings and /api/paintings/{id} return the new fields
- GET /api/admin/export/catalog populates all catalog columns from a fully-fed painting
- GET /api/admin/export "Image & Video URLs" sheet lists images + videos
- Registration welcome email path: /api/auth/register returns 200 (email is best-effort)
"""
import io
import os
import uuid
import hmac
import hashlib
import pytest
import requests
from openpyxl import load_workbook


JWT_SECRET = os.environ["JWT_SECRET"]
PUBLIC_BASE = "https://paint-submit.preview.emergentagent.com"

# tiny 1x1 PNG
TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x00\x03\x00\x01\x5f\xed\x84\xc4\x00\x00\x00\x00IEND\xaeB`\x82"
)

# smallest possible mp4 (ftyp header + minimal moov). Not truly playable but is
# accepted as video/mp4 content-type by the upload endpoint.
TINY_MP4 = (
    b"\x00\x00\x00\x20ftypisom\x00\x00\x02\x00isomiso2avc1mp41"
    + b"\x00" * 64
)


def sign(path: str) -> str:
    return hmac.new(JWT_SECRET.encode(), f"file:{path}".encode(), hashlib.sha256).hexdigest()


def _upload(base_url, headers, filename, blob, ctype):
    files = {"file": (filename, blob, ctype)}
    return requests.post(
        f"{base_url}/api/upload",
        headers={"Authorization": headers["Authorization"]},
        files=files, timeout=60,
    )


# ---------- Upload: video + rejection ----------
class TestVideoUpload:
    def test_upload_video_mp4_ok(self, base_url, artist_ctx):
        r = _upload(base_url, artist_ctx["headers"], "clip.mp4", TINY_MP4, "video/mp4")
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["path"].endswith(".mp4"), j["path"]
        assert j["size"] == len(TINY_MP4)

    def test_upload_image_still_ok(self, base_url, artist_ctx):
        r = _upload(base_url, artist_ctx["headers"], "pic.png", TINY_PNG, "image/png")
        assert r.status_code == 200
        assert r.json()["path"].endswith(".png")

    def test_upload_rejects_text(self, base_url, artist_ctx):
        r = _upload(base_url, artist_ctx["headers"], "note.txt", b"hi", "text/plain")
        assert r.status_code == 400
        assert "image" in r.text.lower() or "video" in r.text.lower()

    def test_upload_rejects_pdf(self, base_url, artist_ctx):
        r = _upload(base_url, artist_ctx["headers"], "doc.pdf", b"%PDF-1.4\n", "application/pdf")
        assert r.status_code == 400

    def test_upload_requires_auth(self, base_url):
        files = {"file": ("x.png", TINY_PNG, "image/png")}
        r = requests.post(f"{base_url}/api/upload", files=files, timeout=30)
        assert r.status_code == 401


# ---------- Paintings: new marketplace fields ----------
class TestPaintingMarketplaceFields:

    def _full_payload(self, image_path, extra_imgs, videos, asqa):
        return {
            "title": f"TEST Full {uuid.uuid4().hex[:4]}",
            "size": "24x36",
            "medium": "Oil on Canvas",
            "year": 2026,
            "description": "Bright landscape with vivid colours",
            "asqa_number": asqa,
            "pickup_address": "addr",
            "image_path": image_path,
            "extra_image_paths": extra_imgs,
            "video_paths": videos,
            "sku_id": f"SKU-{asqa}",
            "selling_price": 4999,
            "mrp": 6999,
            "cost_price": 2500,
            "quantity": 2,
            "pkg_length": 30,
            "pkg_breadth": 20,
            "pkg_height": 5,
            "pkg_weight": 1.2,
            "gst_percent": 12,
            "product_type": "Painting",
            "size_type": "Standard",
            "colour": "Blue",
            "return_condition": "7-day return if damaged",
            "size_chart": "24x36 inches",
            "hsn_code": "9701",
        }

    def test_create_painting_with_full_fields(self, base_url, artist_ctx):
        img = _upload(base_url, artist_ctx["headers"], "m.png", TINY_PNG, "image/png").json()["path"]
        e1 = _upload(base_url, artist_ctx["headers"], "e1.png", TINY_PNG, "image/png").json()["path"]
        e2 = _upload(base_url, artist_ctx["headers"], "e2.png", TINY_PNG, "image/png").json()["path"]
        v1 = _upload(base_url, artist_ctx["headers"], "v1.mp4", TINY_MP4, "video/mp4").json()["path"]
        asqa = f"ASQA{uuid.uuid4().hex[:6].upper()}"
        payload = self._full_payload(img, [e1, e2], [v1], asqa)

        r = requests.post(
            f"{base_url}/api/paintings",
            headers={**artist_ctx["headers"], "Content-Type": "application/json"},
            json=payload, timeout=30,
        )
        assert r.status_code == 200, r.text
        p = r.json()
        # Persistence checks
        assert p["sku_id"] == payload["sku_id"]
        assert p["selling_price"] == 4999
        assert p["mrp"] == 6999
        assert p["cost_price"] == 2500
        assert p["quantity"] == 2
        assert p["pkg_length"] == 30
        assert p["pkg_breadth"] == 20
        assert p["pkg_height"] == 5
        assert p["pkg_weight"] == 1.2
        assert p["gst_percent"] == 12
        assert p["product_type"] == "Painting"
        assert p["size_type"] == "Standard"
        assert p["colour"] == "Blue"
        assert p["return_condition"] == "7-day return if damaged"
        assert p["size_chart"] == "24x36 inches"
        assert p["hsn_code"] == "9701"
        assert p["extra_image_paths"] == [e1, e2]
        assert p["video_paths"] == [v1]

        # Verify GET by id returns same fields
        pid = p["painting_id"]
        rg = requests.get(f"{base_url}/api/paintings/{pid}",
                          headers=artist_ctx["headers"], timeout=30)
        assert rg.status_code == 200
        g = rg.json()
        for f in ("sku_id", "selling_price", "mrp", "cost_price", "quantity",
                  "pkg_length", "pkg_breadth", "pkg_height", "pkg_weight",
                  "gst_percent", "product_type", "colour", "hsn_code",
                  "extra_image_paths", "video_paths"):
            assert g.get(f) == p.get(f), f"field {f} mismatch: {g.get(f)} != {p.get(f)}"

        # And listing includes them
        rl = requests.get(f"{base_url}/api/paintings", headers=artist_ctx["headers"], timeout=30)
        assert rl.status_code == 200
        got = next((x for x in rl.json() if x["painting_id"] == pid), None)
        assert got and got["sku_id"] == payload["sku_id"]

        # save for catalog test
        artist_ctx["_full_painting_id"] = pid
        artist_ctx["_full_asqa"] = asqa
        artist_ctx["_full_sku"] = payload["sku_id"]
        artist_ctx["_full_img"] = img
        artist_ctx["_full_extras"] = [e1, e2]
        artist_ctx["_full_videos"] = [v1]

    def test_defaults_when_optional_missing(self, base_url, artist_ctx):
        img = _upload(base_url, artist_ctx["headers"], "d.png", TINY_PNG, "image/png").json()["path"]
        asqa = f"DEF{uuid.uuid4().hex[:6].upper()}"
        payload = {
            "title": "TEST Defaults", "size": "10x10", "medium": "Oil", "year": 2025,
            "description": "d", "asqa_number": asqa, "pickup_address": "a", "image_path": img,
        }
        r = requests.post(f"{base_url}/api/paintings",
                          headers={**artist_ctx["headers"], "Content-Type": "application/json"},
                          json=payload, timeout=30)
        assert r.status_code == 200
        p = r.json()
        assert p["product_type"] == "Painting", p.get("product_type")
        assert p["quantity"] == 1, p.get("quantity")
        # sku_id falls back to asqa_number
        assert p["sku_id"] == asqa, f"sku_id fallback: {p.get('sku_id')} vs {asqa}"
        assert p["extra_image_paths"] == []
        assert p["video_paths"] == []

    def test_extra_images_capped_at_9(self, base_url, artist_ctx):
        img = _upload(base_url, artist_ctx["headers"], "m.png", TINY_PNG, "image/png").json()["path"]
        # 12 extras -> capped to 9
        extras = []
        for i in range(12):
            extras.append(_upload(base_url, artist_ctx["headers"], f"ex{i}.png",
                                  TINY_PNG, "image/png").json()["path"])
        asqa = f"CAP{uuid.uuid4().hex[:6].upper()}"
        payload = {"title": "TEST Cap", "size": "10x10", "medium": "Oil", "year": 2025,
                   "description": "d", "asqa_number": asqa, "pickup_address": "a",
                   "image_path": img, "extra_image_paths": extras}
        r = requests.post(f"{base_url}/api/paintings",
                          headers={**artist_ctx["headers"], "Content-Type": "application/json"},
                          json=payload, timeout=30)
        assert r.status_code == 200
        assert len(r.json()["extra_image_paths"]) == 9

    def test_videos_capped_at_2(self, base_url, artist_ctx):
        img = _upload(base_url, artist_ctx["headers"], "m.png", TINY_PNG, "image/png").json()["path"]
        vids = []
        for i in range(4):
            vids.append(_upload(base_url, artist_ctx["headers"], f"v{i}.mp4",
                                TINY_MP4, "video/mp4").json()["path"])
        asqa = f"VCAP{uuid.uuid4().hex[:6].upper()}"
        payload = {"title": "TEST VCap", "size": "10x10", "medium": "Oil", "year": 2025,
                   "description": "d", "asqa_number": asqa, "pickup_address": "a",
                   "image_path": img, "video_paths": vids}
        r = requests.post(f"{base_url}/api/paintings",
                          headers={**artist_ctx["headers"], "Content-Type": "application/json"},
                          json=payload, timeout=30)
        assert r.status_code == 200
        assert len(r.json()["video_paths"]) == 2

    def test_unpaid_still_402(self, base_url, unpaid_artist_ctx):
        payload = {"title": "T", "size": "10x10", "medium": "Oil", "year": 2025,
                   "description": "d", "asqa_number": "UNP1", "pickup_address": "a",
                   "image_path": "artis/fake.png",
                   "sku_id": "SKU1", "selling_price": 100, "mrp": 200,
                   "gst_percent": 12, "hsn_code": "9701"}
        r = requests.post(f"{base_url}/api/paintings",
                          headers={**unpaid_artist_ctx["headers"], "Content-Type": "application/json"},
                          json=payload, timeout=30)
        assert r.status_code == 402


# ---------- Catalog export with fully populated painting ----------
class TestCatalogFullRow:
    """Self-contained: creates a fully populated painting inline so it works
    under pytest-xdist (no cross-worker state)."""

    def test_catalog_row_fully_populated(self, base_url, admin_token, artist_ctx):
        img = _upload(base_url, artist_ctx["headers"], "cm.png", TINY_PNG, "image/png").json()["path"]
        e1 = _upload(base_url, artist_ctx["headers"], "ce1.png", TINY_PNG, "image/png").json()["path"]
        e2 = _upload(base_url, artist_ctx["headers"], "ce2.png", TINY_PNG, "image/png").json()["path"]
        v1 = _upload(base_url, artist_ctx["headers"], "cv1.mp4", TINY_MP4, "video/mp4").json()["path"]
        asqa = f"CAT{uuid.uuid4().hex[:6].upper()}"
        sku = f"SKU-{asqa}"
        payload = {
            "title": f"TEST Cat {uuid.uuid4().hex[:4]}", "size": "24x36",
            "medium": "Oil on Canvas", "year": 2026,
            "description": "Bright landscape with vivid colours",
            "asqa_number": asqa, "pickup_address": "addr",
            "image_path": img, "extra_image_paths": [e1, e2], "video_paths": [v1],
            "sku_id": sku, "selling_price": 4999, "mrp": 6999, "cost_price": 2500,
            "quantity": 2, "pkg_length": 30, "pkg_breadth": 20, "pkg_height": 5,
            "pkg_weight": 1.2, "gst_percent": 12, "product_type": "Painting",
            "size_type": "Standard", "colour": "Blue",
            "return_condition": "7-day return if damaged",
            "size_chart": "24x36 inches", "hsn_code": "9701",
        }
        rc = requests.post(f"{base_url}/api/paintings",
                           headers={**artist_ctx["headers"], "Content-Type": "application/json"},
                           json=payload, timeout=30)
        assert rc.status_code == 200, rc.text

        r = requests.get(
            f"{base_url}/api/admin/export/catalog",
            params={"artist_id": artist_ctx["user_id"], "public_base": PUBLIC_BASE},
            headers={"Authorization": f"Bearer {admin_token}"}, timeout=60,
        )
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content))
        ws = wb["Catalog"]
        headers = [c.value for c in ws[1]]
        idx = {h: i for i, h in enumerate(headers)}
        target = None
        for row in ws.iter_rows(min_row=2, values_only=True):
            if row[idx["Sku Id"]] == sku:
                target = row
                break
        assert target is not None, f"Row for sku={sku} not found"

        assert target[idx["Selling Price"]] == 4999
        assert target[idx["MRP"]] == 6999
        assert target[idx["Cost Price"]] == 2500
        assert target[idx["Quantity"]] == 2
        assert target[idx["Packaging Length (in cm)"]] == 30
        assert target[idx["Packaging Breadth (in cm)"]] == 20
        assert target[idx["Packaging Height (in cm)"]] == 5
        assert target[idx["Packaging Weight (in kg)"]] == 1.2
        assert target[idx["GST %"]] == 12
        assert target[idx["Product Type"]] == "Painting"
        assert target[idx["Size Type"]] == "Standard"
        assert target[idx["Size"]] == "24x36"
        assert target[idx["Colour"]] == "Blue"
        assert target[idx["Description"]] == "Bright landscape with vivid colours"
        assert target[idx["Return/Exchange Condition"]] == "7-day return if damaged"
        assert target[idx["Size Chart"]] == "24x36 inches"
        assert target[idx["HSN Code"]] == "9701"

        # Image 1..3 should be public URLs (1 primary + 2 extras)
        for col in ("Image 1 url", "Image 2", "Image 3"):
            v = target[idx[col]]
            assert isinstance(v, str) and "/api/public/file/" in v and "sig=" in v, f"{col}={v}"
            assert v.startswith(PUBLIC_BASE)
        # Image 4..10 should be empty
        for col in ("Image 4", "Image 5", "Image 10"):
            v = target[idx[col]]
            assert not v, f"{col} unexpectedly filled: {v}"
        # Video 1 present, Video 2 empty
        v1 = target[idx["Video 1"]]
        assert isinstance(v1, str) and "/api/public/file/" in v1 and v1.startswith(PUBLIC_BASE)
        assert not target[idx["Video 2"]]


# ---------- Excel export "Image & Video URLs" sheet ----------
class TestImageVideoUrlsSheet:
    def test_image_video_sheet_has_video_rows(self, base_url, admin_token, artist_ctx):
        # Self-contained: create a painting with a video first
        img = _upload(base_url, artist_ctx["headers"], "iv.png", TINY_PNG, "image/png").json()["path"]
        v1 = _upload(base_url, artist_ctx["headers"], "iv.mp4", TINY_MP4, "video/mp4").json()["path"]
        asqa = f"IV{uuid.uuid4().hex[:6].upper()}"
        rc = requests.post(f"{base_url}/api/paintings",
                           headers={**artist_ctx["headers"], "Content-Type": "application/json"},
                           json={"title": "TEST IV", "size": "10x10", "medium": "Oil",
                                 "year": 2025, "description": "d", "asqa_number": asqa,
                                 "pickup_address": "a", "image_path": img,
                                 "video_paths": [v1]}, timeout=30)
        assert rc.status_code == 200, rc.text
        r = requests.get(
            f"{base_url}/api/admin/export",
            params={"artist_id": artist_ctx["user_id"], "public_base": PUBLIC_BASE},
            headers={"Authorization": f"Bearer {admin_token}"}, timeout=60,
        )
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content))
        assert "Image & Video URLs" in wb.sheetnames
        ws2 = wb["Image & Video URLs"]
        h2 = [c.value for c in ws2[1]]
        assert h2 == ["Artist Name", "Painting Title", "Type", "Direct URL (paste in browser to download)"]

        types_seen = set()
        for row in ws2.iter_rows(min_row=2, values_only=True):
            if not row or row[0] is None:
                continue
            types_seen.add(row[2])
            assert isinstance(row[3], str) and row[3].startswith(PUBLIC_BASE)
            assert "/api/public/file/" in row[3]
        # Must contain at least one image and one video row
        assert any(t and "Image" in t for t in types_seen), f"no Image rows: {types_seen}"
        assert any(t and "Video" in t for t in types_seen), f"no Video rows: {types_seen}"


# ---------- Registration welcome email (best-effort, non-blocking) ----------
class TestRegistrationWelcomeEmail:
    def test_register_returns_token_and_user_regardless_of_email(self, base_url):
        # Even if email backend fails, /register must succeed and NOT 500.
        email = f"TEST_welcome_{uuid.uuid4().hex[:8]}@test.com"
        r = requests.post(f"{base_url}/api/auth/register", json={
            "full_name": "Welcome Test",
            "email": email,
            "mobile": "9876500001",
            "password": "pass1234",
            "pickup_address": "addr",
            "city": "Pune", "state": "MH", "pincode": "411001",
        "agree_to_sell": True,
        }, timeout=30)
        assert r.status_code == 200, f"register failed: {r.status_code} {r.text[:300]}"
        j = r.json()
        assert "token" in j and j["token"]
        assert j["user"]["email"] == email
        assert j["user"]["payment_status"] == "pending"
        assert j["user"]["is_active"] is False
        # password_hash never leaked
        assert "password_hash" not in j["user"]
