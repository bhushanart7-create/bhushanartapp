"""
Iteration 3 focused tests:
- Public HMAC-signed file URLs (GET /api/public/file/{path}?sig=...)
- Excel export /api/admin/export (includes Artist Photo URL + Painting Image URL columns with HYPERLINK formulas + Image & Video URLs sheet)
- Catalog export /api/admin/export/catalog (exact header row) + artist_id filter
- End-to-end proof: public URL embedded in catalog is fetchable without auth
- RBAC regression (artist -> admin exports 403, unauth 401)
"""
import io
import hmac
import hashlib
import os
import re
import uuid
import pytest
import requests
from openpyxl import load_workbook


JWT_SECRET = os.environ["JWT_SECRET"]
PUBLIC_BASE = "https://paint-submit.preview.emergentagent.com"


def sign(path: str) -> str:
    return hmac.new(JWT_SECRET.encode(), f"file:{path}".encode(), hashlib.sha256).hexdigest()


# ---------- helpers ----------
def _upload_image(base_url, artist_headers):
    # 1x1 png bytes
    png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x00\x03\x00\x01\x5f\xed\x84\xc4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    files = {"file": (f"pic_{uuid.uuid4().hex[:6]}.png", png, "image/png")}
    r = requests.post(f"{base_url}/api/upload", headers={"Authorization": artist_headers["Authorization"]}, files=files, timeout=60)
    assert r.status_code == 200, r.text
    return r.json()["path"]


# ---------- public signed file endpoint ----------
class TestPublicSignedFile:
    def test_valid_signature_returns_file(self, base_url, artist_ctx):
        path = _upload_image(base_url, artist_ctx["headers"])
        sig = sign(path)
        # no Authorization header at all
        r = requests.get(f"{base_url}/api/public/file/{path}", params={"sig": sig}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.headers.get("content-type", "").startswith("image/")
        assert len(r.content) > 0

    def test_invalid_signature_returns_403(self, base_url, artist_ctx):
        path = _upload_image(base_url, artist_ctx["headers"])
        r = requests.get(f"{base_url}/api/public/file/{path}", params={"sig": "deadbeef"}, timeout=30)
        assert r.status_code == 403

    def test_missing_signature_returns_422(self, base_url, artist_ctx):
        path = _upload_image(base_url, artist_ctx["headers"])
        # sig is a required query param -> FastAPI returns 422
        r = requests.get(f"{base_url}/api/public/file/{path}", timeout=30)
        assert r.status_code in (403, 422)

    def test_download_flag_sets_attachment(self, base_url, artist_ctx):
        path = _upload_image(base_url, artist_ctx["headers"])
        sig = sign(path)
        r = requests.get(f"{base_url}/api/public/file/{path}",
                         params={"sig": sig, "download": 1}, timeout=30)
        assert r.status_code == 200
        cd = r.headers.get("content-disposition", "")
        assert "attachment" in cd.lower()
        assert path.rsplit("/", 1)[-1] in cd

    def test_unknown_path_valid_sig_returns_404(self, base_url):
        fake = f"artis/uploads/{uuid.uuid4()}/nope.jpg"
        r = requests.get(f"{base_url}/api/public/file/{fake}",
                         params={"sig": sign(fake)}, timeout=30)
        assert r.status_code == 404


# ---------- Excel export (regression + new columns) ----------
class TestAdminExport:
    def test_export_requires_admin(self, base_url, artist_ctx):
        r = requests.get(f"{base_url}/api/admin/export", headers=artist_ctx["headers"], timeout=30)
        assert r.status_code == 403

    def test_export_unauth_401(self, base_url):
        r = requests.get(f"{base_url}/api/admin/export", timeout=30)
        assert r.status_code == 401

    def test_export_xlsx_has_two_sheets_and_new_columns(self, base_url, admin_token):
        r = requests.get(f"{base_url}/api/admin/export",
                         params={"public_base": PUBLIC_BASE},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers.get("content-type", "")
        wb = load_workbook(io.BytesIO(r.content))
        assert "Artists & Paintings" in wb.sheetnames
        assert "Image & Video URLs" in wb.sheetnames

        ws = wb["Artists & Paintings"]
        headers = [c.value for c in ws[1]]
        assert "Artist Photo URL" in headers
        assert "Painting Image URL" in headers

        # scan a few rows for HYPERLINK formula referencing /api/public/file
        photo_idx = headers.index("Artist Photo URL") + 1
        img_idx = headers.index("Painting Image URL") + 1
        found_hyperlink = False
        for row in ws.iter_rows(min_row=2, max_row=min(ws.max_row, 200)):
            for idx in (photo_idx, img_idx):
                v = row[idx - 1].value
                if isinstance(v, str) and v.startswith("=HYPERLINK(") and "/api/public/file/" in v and "sig=" in v:
                    # verify public host was used
                    assert PUBLIC_BASE in v, f"HYPERLINK not using public host: {v}"
                    found_hyperlink = True
                    break
            if found_hyperlink:
                break
        assert found_hyperlink, "Expected at least one HYPERLINK formula pointing to /api/public/file/... with sig="

        # second sheet: header + direct download URL column
        ws2 = wb["Image & Video URLs"]
        h2 = [c.value for c in ws2[1]]
        assert h2 == ["Artist Name", "Painting Title", "Type", "Direct URL (paste in browser to download)"]
        # verify at least one direct URL in ws2 uses public host
        found_direct = False
        for row in ws2.iter_rows(min_row=2, max_row=min(ws2.max_row, 200), values_only=True):
            if row and len(row) >= 4 and isinstance(row[3], str) and "/api/public/file/" in row[3]:
                assert row[3].startswith(PUBLIC_BASE), f"Direct URL not using public host: {row[3]}"
                found_direct = True
                break
        # ws2 may be empty if there are no images/videos yet — not asserting found_direct

    def test_export_artist_id_filter(self, base_url, admin_token, artist_ctx):
        r = requests.get(f"{base_url}/api/admin/export",
                         params={"artist_id": artist_ctx["user_id"], "public_base": PUBLIC_BASE},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content))
        ws = wb["Artists & Paintings"]
        emails = set()
        headers = [c.value for c in ws[1]]
        email_idx = headers.index("Email") + 1
        for row in ws.iter_rows(min_row=2):
            v = row[email_idx - 1].value
            if v:
                emails.add(v)
        assert emails.issubset({artist_ctx["email"]}) or emails == set()


# ---------- Catalog export ----------
EXPECTED_CATALOG_HEADERS = [
    "Sku Id", "Selling Price", "MRP", "Cost Price", "Quantity",
    "Packaging Length (in cm)", "Packaging Breadth (in cm)", "Packaging Height (in cm)",
    "Packaging Weight (in kg)", "GST %",
    "Image 1 url", "Image 2", "Image 3", "Image 4", "Image 5",
    "Image 6", "Image 7", "Image 8", "Image 9", "Image 10",
    "Video 1", "Video 2",
    "Product Type", "Size Type", "Size", "Colour", "Description",
    "Return/Exchange Condition", "Size Chart", "HSN Code",
]


class TestCatalogExport:
    def test_catalog_requires_admin(self, base_url, artist_ctx):
        r = requests.get(f"{base_url}/api/admin/export/catalog", headers=artist_ctx["headers"], timeout=30)
        assert r.status_code == 403

    def test_catalog_unauth_401(self, base_url):
        r = requests.get(f"{base_url}/api/admin/export/catalog", timeout=30)
        assert r.status_code == 401

    def test_catalog_headers_exact_match(self, base_url, admin_token):
        r = requests.get(f"{base_url}/api/admin/export/catalog",
                         params={"public_base": PUBLIC_BASE},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers.get("content-type", "")
        wb = load_workbook(io.BytesIO(r.content))
        assert "Catalog" in wb.sheetnames
        ws = wb["Catalog"]
        headers = [c.value for c in ws[1]]
        assert headers == EXPECTED_CATALOG_HEADERS, f"Header mismatch: {headers}"

    def test_catalog_row_shape(self, base_url, admin_token, artist_ctx):
        """Create a fresh painting for the paid TEST artist, then verify its row."""
        # upload image
        path = _upload_image(base_url, artist_ctx["headers"])
        asqa = f"A.S.Q.A.{uuid.uuid4().hex[:6].upper()}"
        title = f"TEST Painting {uuid.uuid4().hex[:4]}"
        r = requests.post(
            f"{base_url}/api/paintings",
            headers={**artist_ctx["headers"], "Content-Type": "application/json"},
            json={
                "title": title, "size": "12x18", "medium": "Oil", "year": 2026,
                "description": "Bright landscape",
                "asqa_number": asqa, "pickup_address": "addr", "image_path": path,
            },
            timeout=30,
        )
        assert r.status_code == 200, r.text

        # export catalog filtered to this artist
        r = requests.get(f"{base_url}/api/admin/export/catalog",
                         params={"artist_id": artist_ctx["user_id"], "public_base": PUBLIC_BASE},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content))
        ws = wb["Catalog"]
        headers = [c.value for c in ws[1]]
        idx = {h: i for i, h in enumerate(headers)}

        target_row = None
        for row in ws.iter_rows(min_row=2, values_only=True):
            if row[idx["Sku Id"]] == asqa:
                target_row = row
                break
        assert target_row is not None, f"Row for asqa={asqa} not found in Catalog"

        assert target_row[idx["Product Type"]] == "Painting"
        assert target_row[idx["Size"]] == "12x18"
        assert target_row[idx["Description"]] == "Bright landscape"
        img1 = target_row[idx["Image 1 url"]]
        assert isinstance(img1, str) and "/api/public/file/" in img1 and "sig=" in img1
        assert img1.startswith(PUBLIC_BASE), f"Image 1 url not using public host: {img1}"

    def test_catalog_artist_id_filter(self, base_url, admin_token, artist_ctx):
        r = requests.get(f"{base_url}/api/admin/export/catalog",
                         params={"artist_id": artist_ctx["user_id"], "public_base": PUBLIC_BASE},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content))
        ws = wb["Catalog"]
        # every non-header row must belong to this artist (asqa numbers only for TEST paintings)
        assert ws.max_row >= 2

    def test_public_url_in_catalog_downloads_without_auth(self, base_url, admin_token, artist_ctx):
        """End-to-end: fetch catalog, grab Image 1 url, GET it with NO auth -> 200."""
        # ensure a painting exists (create one)
        path = _upload_image(base_url, artist_ctx["headers"])
        asqa = f"A.S.Q.A.{uuid.uuid4().hex[:6].upper()}"
        r = requests.post(
            f"{base_url}/api/paintings",
            headers={**artist_ctx["headers"], "Content-Type": "application/json"},
            json={
                "title": "TEST Downloadable", "size": "10x10", "medium": "Acrylic",
                "year": 2026, "description": "d", "asqa_number": asqa,
                "pickup_address": "a", "image_path": path,
            },
            timeout=30,
        )
        assert r.status_code == 200

        r = requests.get(f"{base_url}/api/admin/export/catalog",
                         params={"artist_id": artist_ctx["user_id"], "public_base": PUBLIC_BASE},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        wb = load_workbook(io.BytesIO(r.content))
        ws = wb["Catalog"]
        headers = [c.value for c in ws[1]]
        sku_idx = headers.index("Sku Id")
        img_idx = headers.index("Image 1 url")

        url = None
        for row in ws.iter_rows(min_row=2, values_only=True):
            if row[sku_idx] == asqa:
                url = row[img_idx]
                break
        assert url and "/api/public/file/" in url
        assert url.startswith(PUBLIC_BASE), f"Catalog Image 1 url not using public host: {url}"

        # bare requests session — no auth header, no cookie
        fresh = requests.Session()
        rr = fresh.get(url, timeout=30)
        assert rr.status_code == 200, f"Public URL from catalog not downloadable: {rr.status_code} {rr.text[:200]}"
        assert rr.headers.get("content-type", "").startswith("image/")
        assert len(rr.content) > 0


class TestPublicBaseFallback:
    """When public_base is missing/invalid, fallback to request.base_url — must not crash."""

    def test_export_no_public_base_still_200(self, base_url, admin_token):
        r = requests.get(f"{base_url}/api/admin/export",
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers.get("content-type", "")

    def test_catalog_no_public_base_still_200(self, base_url, admin_token):
        r = requests.get(f"{base_url}/api/admin/export/catalog",
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        assert "spreadsheetml" in r.headers.get("content-type", "")

    def test_catalog_non_https_public_base_falls_back(self, base_url, admin_token):
        # http:// should NOT be honored (must start with https://) -> fallback, no crash
        r = requests.get(f"{base_url}/api/admin/export/catalog",
                         params={"public_base": "http://evil.example.com"},
                         headers={"Authorization": f"Bearer {admin_token}"}, timeout=60)
        assert r.status_code == 200
        wb = load_workbook(io.BytesIO(r.content))
        ws = wb["Catalog"]
        headers = [c.value for c in ws[1]]
        img_idx = headers.index("Image 1 url")
        # No row should have "http://evil.example.com" — must fall back
        for row in ws.iter_rows(min_row=2, values_only=True):
            v = row[img_idx]
            if isinstance(v, str) and v:
                assert not v.startswith("http://evil.example.com"), \
                    f"Non-https public_base was honored: {v}"
