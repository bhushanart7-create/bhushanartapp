from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Query, Response, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import StreamingResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional
from pathlib import Path
from datetime import datetime, timezone, timedelta
from html import escape
import os, uuid, logging, jwt, bcrypt, requests, io, mimetypes, hmac, hashlib, asyncio, re
from decimal import Decimal, ROUND_HALF_UP

from openpyxl import Workbook

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

# ----- Config -----
MONGO_URL = os.environ["MONGO_URL"]
DB_NAME = os.environ["DB_NAME"]
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_ALGORITHM = os.environ["JWT_ALGORITHM"]
JWT_EXPIRE_HOURS = int(os.environ["JWT_EXPIRE_HOURS"])
EMERGENT_LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
APP_NAME = os.environ["APP_NAME"]
DEFAULT_ADMIN_EMAIL = os.environ["DEFAULT_ADMIN_EMAIL"]
DEFAULT_ADMIN_PASSWORD = os.environ["DEFAULT_ADMIN_PASSWORD"]
DEFAULT_ADMIN_NAME = os.environ["DEFAULT_ADMIN_NAME"]
REGISTRATION_FEE = int(os.environ["REGISTRATION_FEE"])

RAZORPAY_KEY_ID = os.environ["RAZORPAY_KEY_ID"]
RAZORPAY_KEY_SECRET = os.environ["RAZORPAY_KEY_SECRET"]
RAZORPAY_API = "https://api.razorpay.com/v1"
REGISTRATION_AMOUNT_PAISE = REGISTRATION_FEE * 100

# Email (Emergent managed Resend) — base URL is a hardcoded constant on purpose
EMAIL_BASE_URL = "https://integrations.emergentagent.com"
EMERGENT_EMAIL_KEY = os.environ["EMERGENT_EMAIL_KEY"]
EMAIL_FROM_NAME = os.environ["EMAIL_FROM_NAME"]
EMAIL_REPLY_TO = os.environ.get("EMAIL_REPLY_TO")
OWNER_EMAIL = os.environ.get("OWNER_EMAIL")

STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"

client = AsyncIOMotorClient(MONGO_URL)
db = client[DB_NAME]

app = FastAPI(title="Artis API")
api = APIRouter(prefix="/api")
security = HTTPBearer(auto_error=False)

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

storage_key: Optional[str] = None


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


# ----- Storage -----
def init_storage() -> str:
    global storage_key
    if storage_key:
        return storage_key
    r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": EMERGENT_LLM_KEY}, timeout=30)
    r.raise_for_status()
    storage_key = r.json()["storage_key"]
    return storage_key


def _put(path: str, data: bytes, content_type: str) -> dict:
    key = init_storage()
    r = requests.put(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key, "Content-Type": content_type}, data=data, timeout=120)
    r.raise_for_status()
    return r.json()


def _get(path: str):
    global storage_key
    key = init_storage()
    r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    if r.status_code == 503:
        storage_key = None
        key = init_storage()
        r = requests.get(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=60)
    r.raise_for_status()
    return r.content, r.headers.get("Content-Type", "application/octet-stream")


def _delete(path: str) -> None:
    try:
        key = init_storage()
        requests.delete(f"{STORAGE_URL}/objects/{path}", headers={"X-Storage-Key": key}, timeout=30)
    except Exception as e:
        logger.warning(f"Storage delete failed for {path}: {e}")


# ----- Auth Helpers -----
def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(pw.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_token(user_id: str, role: str) -> str:
    payload = {
        "user_id": user_id,
        "role": role,
        "exp": now_utc() + timedelta(hours=JWT_EXPIRE_HOURS),
        "iat": now_utc(),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


async def get_current(creds: HTTPAuthorizationCredentials = Depends(security)):
    if not creds:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        payload = jwt.decode(creds.credentials, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload["user_id"]
        role = payload["role"]
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    if role == "admin":
        user = await db.admins.find_one({"user_id": user_id}, {"_id": 0})
    elif role == "customer":
        user = await db.customers.find_one({"user_id": user_id}, {"_id": 0})
    else:
        user = await db.artists.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    user["role"] = role
    return user


async def optional_current(creds: HTTPAuthorizationCredentials = Depends(security)):
    """Returns the user if a valid token is present, else None (for guest flows)."""
    if not creds:
        return None
    try:
        return await get_current(creds)
    except HTTPException:
        return None


async def require_customer(user=Depends(get_current)):
    if user["role"] != "customer":
        raise HTTPException(status_code=403, detail="Customers only")
    return user


async def require_artist(user=Depends(get_current)):
    if user["role"] != "artist":
        raise HTTPException(status_code=403, detail="Artists only")
    return user


async def require_admin(user=Depends(get_current)):
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="Admins only")
    return user


# ----- Models -----
class RegisterRequest(BaseModel):
    full_name: str
    email: EmailStr
    mobile: str
    password: str
    bio: Optional[str] = ""
    pickup_address: str
    city: str
    state: str
    pincode: str
    profile_photo_path: Optional[str] = None
    registration_amount: Optional[int] = None
    agree_to_sell: bool = False


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    email: EmailStr
    code: str
    new_password: str


class AdminArtistUpdate(BaseModel):
    full_name: Optional[str] = None
    mobile: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    pickup_address: Optional[str] = None
    bio: Optional[str] = None
    is_active: Optional[bool] = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class PaintingCreate(BaseModel):
    title: str
    size: str
    medium: str
    year: int
    description: str
    pickup_address: str
    image_path: str
    # Additional media
    extra_image_paths: List[str] = []   # up to 9 more (Image 2..10)
    video_paths: List[str] = []         # up to 2 videos
    # Catalog / classification
    category_id: Optional[str] = None
    subcategory_id: Optional[str] = None
    collection_ids: List[str] = []
    is_available: bool = True            # Available for Sale toggle
    art_style: Optional[str] = None
    story: Optional[str] = None
    keywords: Optional[str] = None
    # Marketplace / catalog fields (all optional)
    sku_id: Optional[str] = None
    selling_price: Optional[float] = None   # This is the ARTIST price (customer = ×1.30)
    mrp: Optional[float] = None
    cost_price: Optional[float] = None
    quantity: Optional[int] = None
    pkg_length: Optional[float] = None
    pkg_breadth: Optional[float] = None
    pkg_height: Optional[float] = None
    pkg_weight: Optional[float] = None
    gst_percent: Optional[float] = None
    product_type: Optional[str] = None
    size_type: Optional[str] = None
    colour: Optional[str] = None
    return_condition: Optional[str] = None
    size_chart: Optional[str] = None
    hsn_code: Optional[str] = None


class PaintingUpdate(BaseModel):
    category_id: Optional[str] = None
    subcategory_id: Optional[str] = None
    collection_ids: Optional[List[str]] = None
    is_available: Optional[bool] = None
    selling_price: Optional[float] = None
    quantity: Optional[int] = None
    mark_sold: Optional[bool] = None
    is_published: Optional[bool] = None


class CategoryPayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: Optional[str] = ""
    image_path: Optional[str] = None
    slug: Optional[str] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True


class SubcategoryPayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    category_id: str
    description: Optional[str] = ""
    image_path: Optional[str] = None
    slug: Optional[str] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True


class CollectionPayload(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: Optional[str] = ""
    cover_image_path: Optional[str] = None
    slug: Optional[str] = None
    display_order: Optional[int] = 0
    is_active: Optional[bool] = True
    painting_ids: Optional[List[str]] = None


class CustomerRegister(BaseModel):
    full_name: str
    email: EmailStr
    password: str = Field(min_length=6)
    mobile: Optional[str] = ""


class CustomerLogin(BaseModel):
    email: EmailStr
    password: str


class ShippingAddress(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None
    line1: str
    line2: Optional[str] = ""
    city: str
    state: str
    pincode: str


class OrderItemIn(BaseModel):
    painting_id: str
    quantity: int = Field(default=1, ge=1, le=50)


class CreateOrderRequest(BaseModel):
    items: List[OrderItemIn]
    shipping_address: ShippingAddress
    payment_method: str  # razorpay | cod | whatsapp


class OrderVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class CustomerTicketCreate(BaseModel):
    subject: str
    message: str
    order_id: Optional[str] = None


class OrderStatusUpdate(BaseModel):
    status: str


class RejectRequest(BaseModel):
    reason: str


class PaymentVerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class ProfileUpdate(BaseModel):
    bio: Optional[str] = None
    pickup_address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    profile_photo_path: Optional[str] = None


class TicketCreate(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1, max_length=4000)


class TicketReply(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


# ----- Email (Emergent managed Resend) -----
def _send_email_sync(to: str, subject: str, html: str) -> Optional[str]:
    """Server-side templated email. `html` is built from fixed templates only."""
    if "<form" in html.lower() or "<input" in html.lower():
        logger.error("Refusing to send email containing a form/input")
        return None
    payload = {"to": [to], "subject": subject, "html": html, "from_name": EMAIL_FROM_NAME}
    if EMAIL_REPLY_TO:
        payload["contact_email"] = EMAIL_REPLY_TO
    try:
        r = requests.post(
            f"{EMAIL_BASE_URL}/api/v1/email/send",
            headers={"X-Email-Key": EMERGENT_EMAIL_KEY},
            json=payload,
            timeout=30,
        )
        r.raise_for_status()
        return r.json().get("id")
    except Exception as e:
        logger.error(f"Email send failed: {e}")
        return None


def _email_shell(heading: str, lines: list[str], accent: str = "#B35B47") -> str:
    body = "".join(f'<p style="margin:0 0 12px;font-size:15px;color:#333;line-height:22px">{l}</p>' for l in lines)
    return (
        f'<table role="presentation" width="100%" style="background:#FAFAFA;padding:24px">'
        f'<tr><td align="center">'
        f'<table role="presentation" width="480" style="background:#fff;border-radius:12px;overflow:hidden;font-family:Arial,sans-serif">'
        f'<tr><td style="background:{accent};padding:20px 24px">'
        f'<span style="color:#fff;font-size:20px;font-weight:bold;letter-spacing:1px">BHUSHAN ART</span></td></tr>'
        f'<tr><td style="padding:24px">'
        f'<h1 style="margin:0 0 16px;font-size:20px;color:#1A1A1A">{heading}</h1>'
        f'{body}'
        f'<p style="margin:24px 0 0;font-size:12px;color:#888">Sent by {escape(EMAIL_FROM_NAME)}. '
        f'We never ask for your password or card details by email.</p>'
        f'</td></tr></table></td></tr></table>'
    )


async def send_email_async(to: Optional[str], subject: str, html: str):
    if not to:
        return
    await run_in_threadpool(_send_email_sync, to, subject, html)


def fire_email(to: Optional[str], subject: str, html: str):
    """Best-effort, non-blocking email — never delays or fails the request."""
    if not to:
        return
    asyncio.create_task(send_email_async(to, subject, html))


# ----- Razorpay -----
def _razorpay_create_order(amount_paise: int, receipt: str, notes: dict) -> dict:
    r = requests.post(
        f"{RAZORPAY_API}/orders",
        auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
        json={"amount": amount_paise, "currency": "INR", "receipt": receipt, "notes": notes},
        timeout=20,
    )
    if r.status_code >= 400:
        logger.error(f"Razorpay order failed: {r.status_code} {r.text}")
        raise HTTPException(status_code=502, detail="Could not create payment order")
    return r.json()


def _razorpay_create_payment_link(amount_paise: int, customer: dict, notes: dict,
                                  callback_url: str, reference_id: str) -> dict:
    payload = {
        "amount": amount_paise,
        "currency": "INR",
        "accept_partial": False,
        "reference_id": reference_id,
        "description": "Bhushan Art - Artist Registration Fee",
        "customer": customer,
        "notify": {"sms": False, "email": False},
        "reminder_enable": False,
        "notes": notes,
    }
    if callback_url:
        payload["callback_url"] = callback_url
        payload["callback_method"] = "get"
    r = requests.post(
        f"{RAZORPAY_API}/payment_links",
        auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
        json=payload,
        timeout=20,
    )
    if r.status_code >= 400:
        logger.error(f"Razorpay payment link failed: {r.status_code} {r.text}")
        detail = "Could not create payment link"
        try:
            err = r.json().get("error", {})
            if err.get("description"):
                detail = err["description"]
        except Exception:
            pass
        raise HTTPException(status_code=400 if r.status_code < 500 else 502, detail=detail)
    return r.json()


def _razorpay_get_payment_link(link_id: str) -> dict:
    r = requests.get(
        f"{RAZORPAY_API}/payment_links/{link_id}",
        auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
        timeout=20,
    )
    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail="Could not fetch payment link status")
    return r.json()


def _razorpay_get_payment(payment_id: str) -> dict:
    r = requests.get(
        f"{RAZORPAY_API}/payments/{payment_id}",
        auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET),
        timeout=20,
    )
    if r.status_code >= 400:
        raise HTTPException(status_code=502, detail="Could not confirm payment")
    return r.json()


def _verify_signature(order_id: str, payment_id: str, signature: str) -> bool:
    msg = f"{order_id}|{payment_id}".encode()
    expected = hmac.new(RAZORPAY_KEY_SECRET.encode(), msg, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature)


# ----- Public signed file URLs (for embedding in Excel / marketplace catalogs) -----
def sign_file_path(path: str) -> str:
    return hmac.new(JWT_SECRET.encode(), f"file:{path}".encode(), hashlib.sha256).hexdigest()


def public_file_url(base_url: str, path: Optional[str]) -> str:
    if not path:
        return ""
    sig = sign_file_path(path)
    base = base_url.rstrip("/")
    # Force https for non-local hosts (ingress may report http internally)
    if base.startswith("http://") and not any(h in base for h in ("localhost", "127.0.0.1", "0.0.0.0")):
        base = "https://" + base[len("http://"):]
    return f"{base}/api/public/file/{path}?sig={sig}"


# ----- Pricing Engine (server-side source of truth) -----
MARKUP_PERCENT = 30


def compute_pricing(artist_price) -> Optional[dict]:
    """Customer Price = Artist Price × 1.30. Uses Decimal for exact currency math."""
    if artist_price is None:
        return None
    try:
        ap = Decimal(str(artist_price))
    except Exception:
        return None
    if ap < 0:
        ap = Decimal("0")
    q = Decimal("0.01")
    markup = (ap * Decimal(MARKUP_PERCENT) / Decimal(100)).quantize(q, rounding=ROUND_HALF_UP)
    customer = (ap + markup).quantize(q, rounding=ROUND_HALF_UP)
    return {
        "artist_price": float(ap.quantize(q, rounding=ROUND_HALF_UP)),
        "markup_percentage": MARKUP_PERCENT,
        "markup_amount": float(markup),
        "customer_price": float(customer),
    }


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s or uuid.uuid4().hex[:8]


def _availability_state(p: dict) -> str:
    """Human availability status for a painting."""
    if not p.get("is_available", True):
        return "unavailable"
    if (p.get("quantity") if p.get("quantity") is not None else 1) <= 0:
        return "sold"
    return "available"


def public_painting(p: dict, base_url: str, include_price_breakdown: bool = True) -> dict:
    """Serialize a painting for public (no-login) consumption. Strips all private fields."""
    all_imgs = ([p["image_path"]] if p.get("image_path") else []) + (p.get("extra_image_paths") or [])
    images = [public_file_url(base_url, ip) for ip in all_imgs[:10]]
    out = {
        "painting_id": p.get("painting_id"),
        "title": p.get("title"),
        "artist_id": p.get("artist_id"),
        "artist_name": p.get("artist_name"),
        "image": images[0] if images else "",
        "images": images,
        "category_id": p.get("category_id"),
        "subcategory_id": p.get("subcategory_id"),
        "collection_ids": p.get("collection_ids") or [],
        "medium": p.get("medium"),
        "art_style": p.get("art_style"),
        "size": p.get("size"),
        "size_type": p.get("size_type"),
        "colour": p.get("colour"),
        "year": p.get("year"),
        "description": p.get("description"),
        "story": p.get("story"),
        "keywords": p.get("keywords"),
        "product_type": p.get("product_type") or "Painting",
        "sku_id": p.get("sku_id"),
        "quantity": p.get("quantity") if p.get("quantity") is not None else 1,
        "availability": _availability_state(p),
        "customer_price": p.get("customer_price"),
        "view_count": p.get("view_count", 0),
        "created_at": p.get("created_at"),
    }
    if include_price_breakdown:
        out["artist_price"] = p.get("artist_price")
        out["markup_percentage"] = p.get("markup_percentage", MARKUP_PERCENT)
        out["markup_amount"] = p.get("markup_amount")
    return out


def public_artist(a: dict, base_url: str) -> dict:
    """Serialize an artist for public profile. Never exposes private/sensitive fields."""
    return {
        "artist_id": a.get("user_id"),
        "display_name": a.get("full_name"),
        "bio": a.get("bio") or "",
        "artist_statement": a.get("artist_statement") or "",
        "city": a.get("city"),
        "state": a.get("state"),
        "profile_photo": public_file_url(base_url, a.get("profile_photo_path")),
        "cover_photo": public_file_url(base_url, a.get("cover_photo_path")),
        "art_style": a.get("art_style"),
        "main_medium": a.get("main_medium"),
        "years_experience": a.get("years_experience"),
        "website": a.get("website"),
        "instagram": a.get("instagram"),
        "facebook": a.get("facebook"),
        "youtube": a.get("youtube"),
    }


# ----- Notifications -----
async def push_notification(artist_id: str, title: str, body: str, kind: str = "info"):
    n = {
        "notification_id": str(uuid.uuid4()),
        "artist_id": artist_id,
        "title": title,
        "body": body,
        "kind": kind,
        "read": False,
        "created_at": iso(now_utc()),
    }
    await db.notifications.insert_one(n)
    n.pop("_id", None)
    return n


# ----- Startup -----
@app.on_event("startup")
async def startup():
    try:
        await run_in_threadpool(init_storage)
    except Exception as e:
        logger.warning(f"Storage init failed at startup: {e}")

    existing = await db.admins.find_one({"email": DEFAULT_ADMIN_EMAIL})
    if not existing:
        # Migrate legacy admin email if present
        legacy = await db.admins.find_one({"email": "admin@artis.com"})
        if legacy:
            await db.admins.update_one({"user_id": legacy["user_id"]}, {"$set": {"email": DEFAULT_ADMIN_EMAIL}})
            logger.info(f"Migrated admin email to {DEFAULT_ADMIN_EMAIL}")
        else:
            await db.admins.insert_one({
                "user_id": str(uuid.uuid4()),
                "email": DEFAULT_ADMIN_EMAIL,
                "full_name": DEFAULT_ADMIN_NAME,
                "password_hash": hash_password(DEFAULT_ADMIN_PASSWORD),
                "created_at": iso(now_utc()),
            })
            logger.info(f"Seeded default admin: {DEFAULT_ADMIN_EMAIL}")

    await db.password_resets.create_index("expires_at", expireAfterSeconds=0)

    await db.artists.create_index("email", unique=True)
    await db.admins.create_index("email", unique=True)
    await db.customers.create_index("email", unique=True)
    await db.orders.create_index("order_id", unique=True)
    await db.orders.create_index("customer_id")
    await db.wishlists.create_index("customer_id")
    await db.categories.create_index("slug")
    await db.subcategories.create_index("category_id")
    await db.paintings.create_index([("status", 1), ("is_published", 1)])
    await db.paintings.create_index("category_id")
    await db.paintings.create_index("artist_id")

    await _seed_and_migrate()


async def _seed_and_migrate():
    """Seed starter categories and backfill pricing/publication on existing paintings (idempotent)."""
    # Purge legacy A.S.Q.A. Number field from all paintings
    await db.paintings.update_many({"asqa_number": {"$exists": True}}, {"$unset": {"asqa_number": ""}})

    if await db.categories.count_documents({}) == 0:
        seed = [
            ("Abstract", ["Modern Abstract", "Geometric Abstract", "Abstract Landscape"]),
            ("Portrait", ["Realistic Portrait", "Figurative", "Self Portrait"]),
            ("Landscape", ["Nature Landscape", "Cityscape", "Seascape"]),
            ("Modern", ["Contemporary", "Pop Art", "Minimalist"]),
            ("Religious / Spiritual", ["Devotional", "Mythological", "Folk & Traditional"]),
            ("Nature", ["Floral", "Wildlife", "Botanical"]),
        ]
        for order, (cname, subs) in enumerate(seed):
            cid = str(uuid.uuid4())
            await db.categories.insert_one({
                "category_id": cid, "name": cname, "slug": slugify(cname),
                "description": "", "image_path": None, "display_order": order,
                "is_active": True, "created_at": iso(now_utc()),
            })
            for sorder, sname in enumerate(subs):
                await db.subcategories.insert_one({
                    "subcategory_id": str(uuid.uuid4()), "category_id": cid, "name": sname,
                    "slug": slugify(sname), "description": "", "image_path": None,
                    "display_order": sorder, "is_active": True, "created_at": iso(now_utc()),
                })
        logger.info("Seeded starter categories & subcategories")

    # Backfill existing paintings with pricing + publication flags (only where missing)
    async for p in db.paintings.find({"$or": [{"customer_price": {"$exists": False}},
                                              {"is_published": {"$exists": False}}]}):
        changes: dict = {}
        pricing = compute_pricing(p.get("selling_price"))
        if pricing and p.get("customer_price") is None:
            changes.update({
                "artist_price": pricing["artist_price"],
                "selling_price": pricing["artist_price"],
                "markup_percentage": pricing["markup_percentage"],
                "markup_amount": pricing["markup_amount"],
                "customer_price": pricing["customer_price"],
            })
        if "is_available" not in p:
            changes["is_available"] = True
        if "view_count" not in p:
            changes["view_count"] = 0
        if "quantity" not in p or p.get("quantity") is None:
            changes["quantity"] = 1
        if "is_published" not in p:
            # Existing approved paintings should appear publicly (user choice)
            qty = p.get("quantity") if p.get("quantity") is not None else 1
            changes["is_published"] = (p.get("status") == "approved") and p.get("is_available", True) and qty > 0
        if changes:
            await db.paintings.update_one({"painting_id": p["painting_id"]}, {"$set": changes})


# ============ ROUTES ============

@api.get("/")
async def root():
    return {"app": "Artis", "fee": REGISTRATION_FEE}


# ---- File upload ----
@api.post("/upload")
async def upload_file(file: UploadFile = File(...), user=Depends(get_current)):
    ctype = file.content_type or ""
    is_image = ctype.startswith("image/")
    is_video = ctype.startswith("video/")
    if not (is_image or is_video):
        raise HTTPException(status_code=400, detail="Only image or video files are allowed")
    data = await file.read()
    max_bytes = (60 if is_video else 15) * 1024 * 1024
    if len(data) > max_bytes:
        raise HTTPException(status_code=400, detail=f"File too large (max {60 if is_video else 15}MB)")
    ext = (file.filename or "f").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else ("mp4" if is_video else "jpg")
    allowed = ("mp4", "mov", "m4v", "webm") if is_video else ("jpg", "jpeg", "png", "webp", "heic")
    if ext not in allowed:
        ext = "mp4" if is_video else "jpg"
    path = f"{APP_NAME}/uploads/{user['user_id']}/{uuid.uuid4()}.{ext}"
    result = await run_in_threadpool(_put, path, data, ctype)
    await db.files.insert_one({
        "path": result["path"],
        "owner_id": user["user_id"],
        "content_type": ctype,
        "size": result.get("size", len(data)),
        "created_at": iso(now_utc()),
    })
    return {"path": result["path"], "size": result.get("size", len(data))}


@api.get("/files/{path:path}")
async def get_file(path: str, token: Optional[str] = Query(None), creds: HTTPAuthorizationCredentials = Depends(security)):
    # Accept either header token or query token
    provided = None
    if creds:
        provided = creds.credentials
    elif token:
        provided = token
    if not provided:
        raise HTTPException(status_code=401, detail="Auth required")
    try:
        jwt.decode(provided, JWT_SECRET, algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    meta = await db.files.find_one({"path": path}, {"_id": 0})
    if not meta:
        raise HTTPException(status_code=404, detail="Not found")

    try:
        content, ctype = await run_in_threadpool(_get, path)
    except requests.HTTPError as e:
        raise HTTPException(status_code=500, detail=f"Storage error: {e}")
    return Response(content=content, media_type=ctype)


@api.get("/public/file/{path:path}")
async def get_public_file(path: str, sig: str = Query(...), download: Optional[int] = Query(None)):
    """Publicly accessible file via a stable HMAC-signed URL (for Excel / catalog embedding)."""
    if not hmac.compare_digest(sign_file_path(path), sig):
        raise HTTPException(status_code=403, detail="Invalid signature")
    meta = await db.files.find_one({"path": path}, {"_id": 0})
    if not meta:
        raise HTTPException(status_code=404, detail="Not found")
    try:
        content, ctype = await run_in_threadpool(_get, path)
    except requests.HTTPError as e:
        raise HTTPException(status_code=500, detail=f"Storage error: {e}")
    headers = {"Cache-Control": "public, max-age=86400"}
    if download:
        fname = path.rsplit("/", 1)[-1]
        headers["Content-Disposition"] = f'attachment; filename="{fname}"'
    return Response(content=content, media_type=ctype, headers=headers)


# ---- Artist auth ----
@api.post("/auth/register")
async def register(req: RegisterRequest):
    existing = await db.artists.find_one({"email": req.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")
    if not req.agree_to_sell:
        raise HTTPException(status_code=400, detail="You must agree to the selling terms to register")

    reg_amount = req.registration_amount if (req.registration_amount and req.registration_amount >= 1) else REGISTRATION_FEE
    artist_id = str(uuid.uuid4())
    doc = {
        "user_id": artist_id,
        "full_name": req.full_name,
        "email": req.email,
        "mobile": req.mobile,
        "password_hash": hash_password(req.password),
        "bio": req.bio or "",
        "pickup_address": req.pickup_address,
        "city": req.city,
        "state": req.state,
        "pincode": req.pincode,
        "profile_photo_path": req.profile_photo_path,
        "payment_status": "pending",  # pending | paid | failed
        "is_active": False,
        "registration_amount": reg_amount,
        "agree_to_sell": True,
        "commission_percent": 30,
        "created_at": iso(now_utc()),
    }
    await db.artists.insert_one(doc)
    token = create_token(artist_id, "artist")
    doc.pop("password_hash", None)
    doc.pop("_id", None)
    doc["role"] = "artist"

    # Welcome email on registration
    welcome = _email_shell("Welcome to Bhushan Art!", [
        f"Hi {escape(req.full_name)}, thank you for registering with Bhushan Art.",
        f"To activate your account, please complete your registration fee of ₹{reg_amount}.",
        "Once your payment is confirmed you can start submitting your paintings for review.",
    ])
    fire_email(req.email, "Welcome to Bhushan Art — complete your registration", welcome)

    # Selling permission / commission consent confirmation
    consent = _email_shell("Selling Permission Confirmed", [
        f"Hi {escape(req.full_name)}, thank you for authorising Bhushan Art to list and sell your paintings.",
        "By registering you agreed to the following terms:",
        "• Bhushan Art may list your approved paintings for sale within the app.",
        "• A commission of 30% applies on each successful sale.",
        "• Your listed price to customers will be your set amount plus the 30% commission.",
        "• You can request removal of a listing or delete your account at any time.",
        "If you did not agree to this, please contact bhushanart7@gmail.com immediately.",
    ], accent="#3E7755")
    fire_email(req.email, "Your Bhushan Art selling authorisation", consent)

    # Notify admin of new artist registration
    admin_html = _email_shell("New Artist Registered", [
        f"A new artist has registered on Bhushan Art.",
        f"Name: {escape(req.full_name)}",
        f"Email: {escape(req.email)}",
        f"Mobile: {escape(req.mobile)}",
        f"City: {escape(req.city)}, {escape(req.state)} - {escape(req.pincode)}",
        f"Chosen registration amount: ₹{reg_amount} (payment pending).",
    ], accent="#4A6C7B")
    fire_email(OWNER_EMAIL, f"New artist registered: {req.full_name}", admin_html)

    return {"token": token, "user": doc}


@api.post("/auth/login")
async def login(req: LoginRequest):
    user = await db.artists.find_one({"email": req.email}, {"_id": 0})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_token(user["user_id"], "artist")
    user.pop("password_hash", None)
    user["role"] = "artist"
    return {"token": token, "user": user}


@api.post("/auth/admin/login")
async def admin_login(req: LoginRequest):
    user = await db.admins.find_one({"email": req.email}, {"_id": 0})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_token(user["user_id"], "admin")
    user.pop("password_hash", None)
    user["role"] = "admin"
    return {"token": token, "user": user}


@api.get("/auth/me")
async def me(user=Depends(get_current)):
    user.pop("password_hash", None)
    return user


@api.post("/auth/forgot-password")
async def forgot_password(req: ForgotPasswordRequest):
    """Emails a 6-digit reset code. Always returns ok (does not reveal account existence)."""
    artist = await db.artists.find_one({"email": req.email}, {"_id": 0, "full_name": 1, "email": 1})
    if artist:
        import secrets
        code = f"{secrets.randbelow(1000000):06d}"
        await db.password_resets.delete_many({"email": req.email})
        await db.password_resets.insert_one({
            "email": req.email,
            "code_hash": hash_password(code),
            "expires_at": now_utc() + timedelta(minutes=10),
            "attempts": 0,
            "created_at": iso(now_utc()),
        })
        html = _email_shell("Reset your password", [
            f"Hi {escape(artist.get('full_name',''))}, use the code below to reset your Bhushan Art password.",
            f"Your reset code is: <strong style='font-size:22px;letter-spacing:3px'>{code}</strong>",
            "This code expires in 10 minutes. If you didn't request this, you can ignore this email.",
        ])
        await send_email_async(req.email, "Your Bhushan Art password reset code", html)
    return {"ok": True, "message": "If an account exists, a reset code has been sent."}


@api.post("/auth/reset-password")
async def reset_password(req: ResetPasswordRequest):
    rec = await db.password_resets.find_one({"email": req.email})
    if not rec:
        raise HTTPException(status_code=400, detail="Invalid or expired code")
    exp = rec.get("expires_at")
    if exp and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp and exp < now_utc():
        await db.password_resets.delete_many({"email": req.email})
        raise HTTPException(status_code=400, detail="Code expired, please request a new one")
    if rec.get("attempts", 0) >= 5:
        await db.password_resets.delete_many({"email": req.email})
        raise HTTPException(status_code=429, detail="Too many attempts, request a new code")
    if not verify_password(req.code, rec["code_hash"]):
        await db.password_resets.update_one({"email": req.email}, {"$inc": {"attempts": 1}})
        raise HTTPException(status_code=400, detail="Invalid code")
    if len(req.new_password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters")
    await db.artists.update_one({"email": req.email}, {"$set": {"password_hash": hash_password(req.new_password)}})
    await db.password_resets.delete_many({"email": req.email})
    return {"ok": True, "message": "Password updated. You can now sign in."}


@api.patch("/artist/profile")
async def update_profile(update: ProfileUpdate, user=Depends(require_artist)):
    upd = {k: v for k, v in update.model_dump().items() if v is not None}
    if upd:
        await db.artists.update_one({"user_id": user["user_id"]}, {"$set": upd})
    doc = await db.artists.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})
    doc["role"] = "artist"
    return doc


@api.delete("/artist/account")
async def delete_account(user=Depends(require_artist)):
    """Google Play compliant account + data deletion for the signed-in artist."""
    artist_id = user["user_id"]
    # Best-effort delete of stored files (paintings, videos, profile photo)
    files = await db.files.find({"owner_id": artist_id}, {"_id": 0, "path": 1}).to_list(2000)
    for f in files:
        await run_in_threadpool(_delete, f["path"])
    # Purge all personal data
    await db.paintings.delete_many({"artist_id": artist_id})
    await db.notifications.delete_many({"artist_id": artist_id})
    await db.tickets.delete_many({"artist_id": artist_id})
    await db.payments.delete_many({"artist_id": artist_id})
    await db.files.delete_many({"owner_id": artist_id})
    await db.artists.delete_one({"user_id": artist_id})

    # Notify admin
    await send_email_async(OWNER_EMAIL, "Artist account deleted",
                           _email_shell("Account Deleted", [
                               f"An artist has deleted their account and all associated data.",
                               f"Name: {escape(user.get('full_name',''))}",
                               f"Email: {escape(user.get('email',''))}",
                           ], accent="#A34141"))
    return {"ok": True, "deleted": True}


# ---- Payment (Razorpay) ----
@api.post("/payment/create-order")
async def create_order(user=Depends(require_artist)):
    # Reuse an existing unpaid order if present
    existing = await db.payments.find_one(
        {"artist_id": user["user_id"], "status": {"$in": ["created", "attempted"]}},
        {"_id": 0},
        sort=[("created_at", -1)],
    )
    if existing:
        return {
            "order_id": existing["order_id"],
            "amount": REGISTRATION_AMOUNT_PAISE,
            "currency": "INR",
            "key_id": RAZORPAY_KEY_ID,
        }

    receipt = f"reg_{uuid.uuid4().hex[:20]}"
    rz = await run_in_threadpool(
        _razorpay_create_order,
        REGISTRATION_AMOUNT_PAISE,
        receipt,
        {"purpose": "registration", "artist_id": user["user_id"]},
    )
    doc = {
        "order_id": rz["id"],
        "receipt": receipt,
        "artist_id": user["user_id"],
        "amount": REGISTRATION_FEE,
        "amount_paise": REGISTRATION_AMOUNT_PAISE,
        "currency": "INR",
        "status": "created",
        "created_at": iso(now_utc()),
    }
    await db.payments.insert_one(doc)
    return {
        "order_id": rz["id"],
        "amount": REGISTRATION_AMOUNT_PAISE,
        "currency": "INR",
        "key_id": RAZORPAY_KEY_ID,
    }


@api.get("/payment/checkout")
async def checkout_page(token: str = Query(...)):
    """Serves a Razorpay checkout page loaded inside the app's WebView."""
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        user_id = payload["user_id"]
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid token")

    artist = await db.artists.find_one({"user_id": user_id}, {"_id": 0})
    if not artist:
        raise HTTPException(status_code=404, detail="Artist not found")

    # Get or create an order for this artist
    order = await db.payments.find_one(
        {"artist_id": user_id, "status": {"$in": ["created", "attempted"]}},
        {"_id": 0}, sort=[("created_at", -1)],
    )
    if not order:
        receipt = f"reg_{uuid.uuid4().hex[:20]}"
        rz = await run_in_threadpool(_razorpay_create_order, REGISTRATION_AMOUNT_PAISE, receipt,
                                     {"purpose": "registration", "artist_id": user_id})
        order = {
            "order_id": rz["id"], "receipt": receipt, "artist_id": user_id,
            "amount": REGISTRATION_FEE, "amount_paise": REGISTRATION_AMOUNT_PAISE,
            "currency": "INR", "status": "created", "created_at": iso(now_utc()),
        }
        await db.payments.insert_one(order)

    html = f"""<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  body {{ margin:0; font-family:-apple-system,Arial,sans-serif; background:#FAFAFA; display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; }}
  .box {{ text-align:center; padding:24px; }}
  .brand {{ font-size:22px; font-weight:bold; color:#B35B47; letter-spacing:1px; }}
  .amt {{ font-size:40px; margin:12px 0; color:#1A1A1A; }}
  .sub {{ color:#6E6E6E; font-size:14px; }}
  .btn {{ margin-top:24px; background:#B35B47; color:#fff; border:none; padding:16px 32px; border-radius:12px; font-size:16px; font-weight:600; }}
</style>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head><body>
<div class="box">
  <div class="brand">BHUSHAN ART</div>
  <div class="amt">&#8377;{REGISTRATION_FEE}</div>
  <div class="sub">One-time registration fee</div>
  <button class="btn" id="payBtn" onclick="startPayment()">Pay Now</button>
</div>
<script>
function post(msg) {{ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }}
function startPayment() {{
  var options = {{
    key: "{RAZORPAY_KEY_ID}",
    amount: "{REGISTRATION_AMOUNT_PAISE}",
    currency: "INR",
    name: "Bhushan Art",
    description: "Artist Registration Fee",
    order_id: "{order['order_id']}",
    prefill: {{ name: "{escape(artist['full_name'])}", email: "{escape(artist['email'])}", contact: "{escape(artist.get('mobile',''))}" }},
    theme: {{ color: "#B35B47" }},
    handler: function (response) {{
      post({{ event: "success", razorpay_order_id: response.razorpay_order_id, razorpay_payment_id: response.razorpay_payment_id, razorpay_signature: response.razorpay_signature }});
    }},
    modal: {{ ondismiss: function () {{ post({{ event: "dismiss" }}); }} }}
  }};
  var rzp = new Razorpay(options);
  rzp.on('payment.failed', function (resp) {{ post({{ event: "failed", description: resp.error && resp.error.description }}); }});
  rzp.open();
}}
window.onload = function() {{ setTimeout(startPayment, 400); }};
</script>
</body></html>"""
    return Response(content=html, media_type="text/html")


@api.post("/payment/verify")
async def verify_payment(req: PaymentVerifyRequest, user=Depends(require_artist)):
    payment = await db.payments.find_one({"order_id": req.razorpay_order_id, "artist_id": user["user_id"]})
    if not payment:
        raise HTTPException(status_code=404, detail="Order not found")

    # Idempotent
    if payment.get("status") == "success":
        return {"status": "success", "payment_id": payment.get("payment_id"), "order_id": req.razorpay_order_id}

    # Verify HMAC signature
    if not _verify_signature(req.razorpay_order_id, req.razorpay_payment_id, req.razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid payment signature")

    # Confirm with Razorpay server-to-server
    pay = await run_in_threadpool(_razorpay_get_payment, req.razorpay_payment_id)
    if (pay.get("order_id") != req.razorpay_order_id
            or pay.get("amount") != payment.get("amount_paise")
            or pay.get("status") not in {"authorized", "captured"}):
        raise HTTPException(status_code=400, detail="Payment does not match registration order")

    # Atomic activation
    updated = await db.payments.find_one_and_update(
        {"order_id": req.razorpay_order_id, "status": {"$ne": "success"}},
        {"$set": {"status": "success", "payment_id": req.razorpay_payment_id,
                  "signature": req.razorpay_signature, "paid_at": iso(now_utc())}},
    )
    if updated:
        await db.artists.update_one(
            {"user_id": user["user_id"]},
            {"$set": {"payment_status": "paid", "is_active": True,
                      "payment_id": req.razorpay_payment_id, "order_id": req.razorpay_order_id,
                      "amount_paid": REGISTRATION_FEE}},
        )
        await push_notification(user["user_id"], "Payment successful",
                                f"Your ₹{REGISTRATION_FEE} registration payment was received. Your account is now active.",
                                kind="success")
        html = _email_shell("Welcome to Bhushan Art!", [
            f"Hi {escape(user['full_name'])}, your registration payment of ₹{REGISTRATION_FEE} was received successfully.",
            f"Your account is now active. You can start submitting your paintings for review.",
            f"Payment ID: {escape(req.razorpay_payment_id)}",
        ])
        await send_email_async(user.get("email"), "Your Bhushan Art registration is confirmed", html)

    return {"status": "success", "payment_id": req.razorpay_payment_id, "order_id": req.razorpay_order_id}


@api.get("/payment/status")
async def payment_status(user=Depends(require_artist)):
    payments = await db.payments.find({"artist_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return {"payment_status": user.get("payment_status", "pending"), "is_active": user.get("is_active", False), "payments": payments}


# ---- Payment Links (Razorpay-hosted checkout — no web-domain whitelisting needed) ----
async def _activate_artist_paid(artist_id: str, payment_id: str, order_ref: str):
    """Idempotent activation + notify + email."""
    updated = await db.payments.find_one_and_update(
        {"artist_id": artist_id, "link_id": order_ref, "status": {"$ne": "success"}},
        {"$set": {"status": "success", "payment_id": payment_id, "paid_at": iso(now_utc())}},
    )
    if not updated:
        return  # already processed
    await db.artists.update_one(
        {"user_id": artist_id},
        {"$set": {"payment_status": "paid", "is_active": True,
                  "payment_id": payment_id, "order_id": order_ref, "amount_paid": REGISTRATION_FEE}},
    )
    await push_notification(artist_id, "Payment successful",
                            f"Your ₹{REGISTRATION_FEE} registration payment was received. Your account is now active.",
                            kind="success")
    artist = await db.artists.find_one({"user_id": artist_id}, {"_id": 0, "email": 1, "full_name": 1, "mobile": 1})
    if artist:
        html = _email_shell("Welcome to Bhushan Art!", [
            f"Hi {escape(artist.get('full_name',''))}, your registration payment of ₹{REGISTRATION_FEE} was received successfully.",
            "Your account is now active. You can start submitting your paintings for review.",
            f"Payment ID: {escape(payment_id)}",
        ])
        await send_email_async(artist.get("email"), "Your Bhushan Art registration is confirmed", html)

        # Notify admin of payment received
        admin_html = _email_shell("Payment Received", [
            f"₹{REGISTRATION_FEE} registration payment received.",
            f"Artist: {escape(artist.get('full_name',''))}",
            f"Email: {escape(artist.get('email',''))}",
            f"Mobile: {escape(artist.get('mobile',''))}",
            f"Payment ID: {escape(payment_id)}",
        ], accent="#3E7755")
        await send_email_async(OWNER_EMAIL, f"Payment received: {artist.get('full_name','')} (₹{REGISTRATION_FEE})", admin_html)


@api.post("/payment/create-link")
async def create_payment_link(user=Depends(require_artist), public_base: Optional[str] = Query(None)):
    # Reuse an existing unpaid link
    existing = await db.payments.find_one(
        {"artist_id": user["user_id"], "kind": "link", "status": {"$in": ["created", "attempted"]}},
        {"_id": 0}, sort=[("created_at", -1)],
    )
    if existing and existing.get("short_url"):
        # Confirm it isn't already paid on Razorpay side
        try:
            live = await run_in_threadpool(_razorpay_get_payment_link, existing["link_id"])
            if live.get("status") == "paid":
                pid = ((live.get("payments") or [{}])[0]).get("payment_id", "paid")
                await _activate_artist_paid(user["user_id"], pid, existing["link_id"])
                return {"status": "paid", "short_url": existing["short_url"], "link_id": existing["link_id"]}
        except Exception:
            pass
        return {"status": "created", "short_url": existing["short_url"], "link_id": existing["link_id"]}

    base = public_base if (public_base and public_base.startswith("https://")) else None
    callback_url = f"{base.rstrip('/')}/api/payment/link-callback" if base else ""
    reference_id = f"reg_{uuid.uuid4().hex[:20]}"
    reg_amount = int(user.get("registration_amount") or REGISTRATION_FEE)
    amount_paise = reg_amount * 100
    customer = {
        "name": user["full_name"],
        "email": user["email"],
        "contact": user.get("mobile", ""),
    }
    link = await run_in_threadpool(
        _razorpay_create_payment_link,
        amount_paise, customer,
        {"purpose": "registration", "artist_id": user["user_id"]},
        callback_url, reference_id,
    )
    doc = {
        "kind": "link",
        "link_id": link["id"],
        "order_id": link["id"],
        "reference_id": reference_id,
        "short_url": link.get("short_url"),
        "artist_id": user["user_id"],
        "amount": reg_amount,
        "amount_paise": amount_paise,
        "currency": "INR",
        "status": "created",
        "created_at": iso(now_utc()),
    }
    await db.payments.insert_one(doc)
    return {"status": "created", "short_url": link.get("short_url"), "link_id": link["id"]}


@api.get("/payment/link-status")
async def payment_link_status(user=Depends(require_artist)):
    """Authoritative server-side check: ask Razorpay whether the link is paid, then activate."""
    if user.get("payment_status") == "paid" and user.get("is_active"):
        return {"status": "paid"}
    link = await db.payments.find_one(
        {"artist_id": user["user_id"], "kind": "link"},
        {"_id": 0}, sort=[("created_at", -1)],
    )
    if not link:
        return {"status": "none"}
    try:
        live = await run_in_threadpool(_razorpay_get_payment_link, link["link_id"])
    except Exception:
        return {"status": link.get("status", "created")}
    if live.get("status") == "paid":
        payments = live.get("payments") or []
        pid = payments[0].get("payment_id") if payments else "paid"
        await _activate_artist_paid(user["user_id"], pid, link["link_id"])
        return {"status": "paid", "payment_id": pid}
    return {"status": live.get("status", "created")}


@api.get("/payment/link-callback")
async def payment_link_callback(
    razorpay_payment_id: Optional[str] = Query(None),
    razorpay_payment_link_id: Optional[str] = Query(None),
    razorpay_payment_link_reference_id: Optional[str] = Query(None),
    razorpay_payment_link_status: Optional[str] = Query(None),
    razorpay_signature: Optional[str] = Query(None),
):
    """Razorpay redirects here after payment. Verify signature, activate, then close the WebView."""
    activated = False
    if (razorpay_payment_link_id and razorpay_payment_id and razorpay_signature
            and razorpay_payment_link_status):
        msg = f"{razorpay_payment_link_id}|{razorpay_payment_link_reference_id}|{razorpay_payment_link_status}|{razorpay_payment_id}"
        expected = hmac.new(RAZORPAY_KEY_SECRET.encode(), msg.encode(), hashlib.sha256).hexdigest()
        if hmac.compare_digest(expected, razorpay_signature) and razorpay_payment_link_status == "paid":
            rec = await db.payments.find_one({"link_id": razorpay_payment_link_id}, {"_id": 0})
            if rec:
                await _activate_artist_paid(rec["artist_id"], razorpay_payment_id, razorpay_payment_link_id)
                activated = True

    status_word = "success" if (activated or razorpay_payment_link_status == "paid") else "processing"
    html = f"""<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>body{{font-family:-apple-system,Arial,sans-serif;background:#FAFAFA;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}}
.c{{text-align:center;padding:24px}} .t{{font-size:20px;color:#1A1A1A;margin-top:12px}} .b{{color:#3E7755;font-size:48px}}</style></head>
<body><div class="c"><div class="b">&#10003;</div><div class="t">Payment {status_word}</div><p>You can return to the app.</p></div>
<script>if(window.ReactNativeWebView){{window.ReactNativeWebView.postMessage(JSON.stringify({{event:"{status_word}"}}));}}</script>
</body></html>"""
    return Response(content=html, media_type="text/html")



@api.post("/paintings")
async def create_painting(p: PaintingCreate, user=Depends(require_artist)):
    if not user.get("is_active"):
        raise HTTPException(status_code=402, detail="Payment required before uploading paintings")

    # Validate category / subcategory relationship (server-side, never trust client)
    category_id = None
    subcategory_id = None
    if p.category_id:
        cat = await db.categories.find_one({"category_id": p.category_id, "is_active": True})
        if not cat:
            raise HTTPException(status_code=400, detail="Invalid or inactive category")
        category_id = p.category_id
        if p.subcategory_id:
            sub = await db.subcategories.find_one(
                {"subcategory_id": p.subcategory_id, "category_id": p.category_id, "is_active": True})
            if not sub:
                raise HTTPException(status_code=400, detail="Invalid subcategory for the selected category")
            subcategory_id = p.subcategory_id

    # Server-side pricing engine — selling_price is the ARTIST price
    pricing = compute_pricing(p.selling_price) or {
        "artist_price": None, "markup_percentage": MARKUP_PERCENT,
        "markup_amount": None, "customer_price": None,
    }

    quantity = p.quantity if p.quantity is not None else 1
    doc = {
        "painting_id": str(uuid.uuid4()),
        "artist_id": user["user_id"],
        "artist_name": user["full_name"],
        "title": p.title,
        "size": p.size,
        "medium": p.medium,
        "year": p.year,
        "description": p.description,
        "story": p.story,
        "keywords": p.keywords,
        "art_style": p.art_style,
        "pickup_address": p.pickup_address,
        "image_path": p.image_path,
        "extra_image_paths": (p.extra_image_paths or [])[:9],
        "video_paths": (p.video_paths or [])[:2],
        # Classification
        "category_id": category_id,
        "subcategory_id": subcategory_id,
        "collection_ids": p.collection_ids or [],
        # Availability + publication
        "is_available": bool(p.is_available),
        "is_published": False,
        "view_count": 0,
        # Pricing (server-computed)
        "selling_price": pricing["artist_price"],       # legacy field == artist price
        "artist_price": pricing["artist_price"],
        "markup_percentage": pricing["markup_percentage"],
        "markup_amount": pricing["markup_amount"],
        "customer_price": pricing["customer_price"],
        "mrp": p.mrp,
        "cost_price": p.cost_price,
        "quantity": quantity,
        "pkg_length": p.pkg_length,
        "pkg_breadth": p.pkg_breadth,
        "pkg_height": p.pkg_height,
        "pkg_weight": p.pkg_weight,
        "gst_percent": p.gst_percent,
        "product_type": p.product_type or "Painting",
        "size_type": p.size_type,
        "colour": p.colour,
        "return_condition": p.return_condition,
        "size_chart": p.size_chart,
        "hsn_code": p.hsn_code,
        "sku_id": p.sku_id or f"BA-{uuid.uuid4().hex[:8].upper()}",
        "status": "pending",
        "rejection_reason": None,
        "created_at": iso(now_utc()),
    }
    await db.paintings.insert_one(doc)
    doc.pop("_id", None)
    await push_notification(user["user_id"], "Painting submitted",
                            f'Your painting "{p.title}" has been submitted for review.',
                            kind="info")
    html = _email_shell("Painting Submitted", [
        f"Hi {escape(user['full_name'])}, your painting <strong>{escape(p.title)}</strong> has been submitted for review.",
        "Our team will review it shortly and you'll be notified of the outcome.",
    ])
    await send_email_async(user.get("email"), f'Submission received: "{p.title}"', html)
    return doc


@api.get("/paintings")
async def my_paintings(user=Depends(require_artist)):
    items = await db.paintings.find({"artist_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(500)
    return items


@api.get("/paintings/{painting_id}")
async def get_painting(painting_id: str, user=Depends(get_current)):
    p = await db.paintings.find_one({"painting_id": painting_id}, {"_id": 0})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    if user["role"] != "admin" and p["artist_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Forbidden")
    return p


# ---- Notifications ----
@api.get("/notifications")
async def list_notifications(user=Depends(require_artist)):
    items = await db.notifications.find({"artist_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    unread = sum(1 for i in items if not i.get("read"))
    return {"unread": unread, "items": items}


@api.post("/notifications/read-all")
async def mark_read(user=Depends(require_artist)):
    await db.notifications.update_many({"artist_id": user["user_id"], "read": False}, {"$set": {"read": True}})
    return {"ok": True}


# ---- Support Tickets (artist <-> admin chat) ----
def _ticket_msg(sender: str, body: str) -> dict:
    return {"sender": sender, "body": body, "created_at": iso(now_utc())}


@api.post("/tickets")
async def create_ticket(req: TicketCreate, user=Depends(require_artist)):
    ticket = {
        "ticket_id": str(uuid.uuid4()),
        "artist_id": user["user_id"],
        "artist_name": user["full_name"],
        "artist_email": user["email"],
        "subject": req.subject,
        "status": "open",              # open | answered | closed
        "last_sender": "artist",
        "messages": [_ticket_msg("artist", req.message)],
        "created_at": iso(now_utc()),
        "updated_at": iso(now_utc()),
    }
    await db.tickets.insert_one(ticket)
    ticket.pop("_id", None)

    # Confirm to artist + alert admin
    await send_email_async(user.get("email"), f"We received your query: {req.subject}",
                           _email_shell("Query Received", [
                               f"Hi {escape(user['full_name'])}, we've received your query and will reply soon.",
                               f"Subject: {escape(req.subject)}",
                               f"Your message: {escape(req.message)}",
                           ], accent="#4A6C7B"))
    await send_email_async(OWNER_EMAIL, f"New support query from {user['full_name']}: {req.subject}",
                           _email_shell("New Support Query", [
                               f"Artist: {escape(user['full_name'])} ({escape(user['email'])})",
                               f"Subject: {escape(req.subject)}",
                               f"Message: {escape(req.message)}",
                               "Open the admin app to reply.",
                           ], accent="#4A6C7B"))
    return ticket


@api.get("/tickets")
async def my_tickets(user=Depends(require_artist)):
    items = await db.tickets.find({"artist_id": user["user_id"]}, {"_id": 0}).sort("updated_at", -1).to_list(500)
    return items


@api.get("/tickets/{ticket_id}")
async def get_ticket(ticket_id: str, user=Depends(get_current)):
    t = await db.tickets.find_one({"ticket_id": ticket_id}, {"_id": 0})
    if not t:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if user["role"] != "admin" and t["artist_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Forbidden")
    return t


@api.post("/tickets/{ticket_id}/reply")
async def reply_ticket(ticket_id: str, req: TicketReply, user=Depends(get_current)):
    t = await db.tickets.find_one({"ticket_id": ticket_id})
    if not t:
        raise HTTPException(status_code=404, detail="Ticket not found")
    is_admin = user["role"] == "admin"
    if not is_admin and t["artist_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Forbidden")
    if t.get("status") == "closed":
        raise HTTPException(status_code=400, detail="This conversation is closed")

    sender = "admin" if is_admin else "artist"
    new_status = "answered" if is_admin else "open"
    await db.tickets.update_one(
        {"ticket_id": ticket_id},
        {"$push": {"messages": _ticket_msg(sender, req.body)},
         "$set": {"status": new_status, "last_sender": sender, "updated_at": iso(now_utc())}},
    )

    if is_admin:
        # Notify artist in-app + email
        await push_notification(t["artist_id"], "Support reply",
                                f'Bhushan Art replied to your query: "{t["subject"]}".', kind="info")
        await send_email_async(t.get("artist_email"), f'Reply to your query: {t["subject"]}',
                               _email_shell("You have a reply", [
                                   f"Hi {escape(t.get('artist_name',''))}, our team replied to your query.",
                                   f"Subject: {escape(t['subject'])}",
                                   f"Reply: {escape(req.body)}",
                                   "Open the app to view the full conversation.",
                               ]))
    else:
        # Notify admin of artist follow-up
        await send_email_async(OWNER_EMAIL, f'New message on ticket: {t["subject"]}',
                               _email_shell("Artist replied", [
                                   f"Artist: {escape(t.get('artist_name',''))} ({escape(t.get('artist_email',''))})",
                                   f"Subject: {escape(t['subject'])}",
                                   f"Message: {escape(req.body)}",
                               ], accent="#4A6C7B"))

    updated = await db.tickets.find_one({"ticket_id": ticket_id}, {"_id": 0})
    return updated


@api.post("/tickets/{ticket_id}/close")
async def close_ticket(ticket_id: str, user=Depends(get_current)):
    t = await db.tickets.find_one({"ticket_id": ticket_id})
    if not t:
        raise HTTPException(status_code=404, detail="Ticket not found")
    if user["role"] != "admin" and t["artist_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.tickets.update_one({"ticket_id": ticket_id}, {"$set": {"status": "closed", "updated_at": iso(now_utc())}})
    return {"ok": True}


@api.get("/admin/tickets")
async def admin_list_tickets(status: Optional[str] = None, _=Depends(require_admin)):
    q: dict = {}
    if status:
        q["status"] = status
    items = await db.tickets.find(q, {"_id": 0}).sort("updated_at", -1).to_list(1000)
    return items


# ---- Artist Dashboard Stats ----
@api.get("/artist/stats")
async def artist_stats(user=Depends(require_artist)):
    artist_id = user["user_id"]
    total = await db.paintings.count_documents({"artist_id": artist_id})
    approved = await db.paintings.count_documents({"artist_id": artist_id, "status": "approved"})
    pending = await db.paintings.count_documents({"artist_id": artist_id, "status": "pending"})
    rejected = await db.paintings.count_documents({"artist_id": artist_id, "status": "rejected"})
    unread = await db.notifications.count_documents({"artist_id": artist_id, "read": False})
    open_tickets = await db.tickets.count_documents({"artist_id": artist_id, "status": {"$in": ["open", "answered"]}})
    return {"total": total, "approved": approved, "pending": pending, "rejected": rejected,
            "unread_notifications": unread, "open_tickets": open_tickets}


# ============ ADMIN ============
@api.get("/admin/stats")
async def admin_stats(_=Depends(require_admin)):
    total_artists = await db.artists.count_documents({})
    paid = await db.artists.count_documents({"payment_status": "paid"})
    pending_pay = await db.artists.count_documents({"payment_status": "pending"})
    total_p = await db.paintings.count_documents({})
    pending_p = await db.paintings.count_documents({"status": "pending"})
    approved_p = await db.paintings.count_documents({"status": "approved"})
    rejected_p = await db.paintings.count_documents({"status": "rejected"})
    open_tickets = await db.tickets.count_documents({"status": {"$in": ["open", "answered"]}})
    unanswered_tickets = await db.tickets.count_documents({"status": "open"})
    return {
        "total_artists": total_artists,
        "paid_registrations": paid,
        "pending_payments": pending_pay,
        "total_paintings": total_p,
        "pending_paintings": pending_p,
        "approved_paintings": approved_p,
        "rejected_paintings": rejected_p,
        "open_tickets": open_tickets,
        "unanswered_tickets": unanswered_tickets,
    }


@api.get("/admin/artists")
async def admin_list_artists(
    search: Optional[str] = None,
    payment_status: Optional[str] = None,
    _=Depends(require_admin),
):
    q: dict = {}
    if payment_status:
        q["payment_status"] = payment_status
    if search:
        q["$or"] = [
            {"full_name": {"$regex": search, "$options": "i"}},
            {"email": {"$regex": search, "$options": "i"}},
            {"mobile": {"$regex": search, "$options": "i"}},
        ]
    artists = await db.artists.find(q, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(1000)
    for a in artists:
        a["painting_count"] = await db.paintings.count_documents({"artist_id": a["user_id"]})
    return artists


@api.get("/admin/artists/{artist_id}")
async def admin_get_artist(artist_id: str, _=Depends(require_admin)):
    a = await db.artists.find_one({"user_id": artist_id}, {"_id": 0, "password_hash": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Not found")
    a["paintings"] = await db.paintings.find({"artist_id": artist_id}, {"_id": 0}).sort("created_at", -1).to_list(500)
    a["payments"] = await db.payments.find({"artist_id": artist_id}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return a


@api.patch("/admin/artists/{artist_id}")
async def admin_update_artist(artist_id: str, update: AdminArtistUpdate, _=Depends(require_admin)):
    a = await db.artists.find_one({"user_id": artist_id})
    if not a:
        raise HTTPException(status_code=404, detail="Not found")
    upd = {k: v for k, v in update.model_dump().items() if v is not None}
    if upd:
        await db.artists.update_one({"user_id": artist_id}, {"$set": upd})
    doc = await db.artists.find_one({"user_id": artist_id}, {"_id": 0, "password_hash": 0})
    return doc


@api.delete("/admin/artists/{artist_id}")
async def admin_delete_artist(artist_id: str, _=Depends(require_admin)):
    a = await db.artists.find_one({"user_id": artist_id}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Not found")
    files = await db.files.find({"owner_id": artist_id}, {"_id": 0, "path": 1}).to_list(2000)
    for f in files:
        await run_in_threadpool(_delete, f["path"])
    await db.paintings.delete_many({"artist_id": artist_id})
    await db.notifications.delete_many({"artist_id": artist_id})
    await db.tickets.delete_many({"artist_id": artist_id})
    await db.payments.delete_many({"artist_id": artist_id})
    await db.files.delete_many({"owner_id": artist_id})
    await db.artists.delete_one({"user_id": artist_id})
    await send_email_async(a.get("email"), "Your Bhushan Art account was removed",
                           _email_shell("Account Removed", [
                               f"Hi {escape(a.get('full_name',''))}, your Bhushan Art artist account has been removed by the administrator.",
                               "If you believe this was a mistake, contact bhushanart7@gmail.com.",
                           ], accent="#A34141"))
    return {"ok": True, "deleted": True}


@api.get("/admin/paintings")
async def admin_list_paintings(status: Optional[str] = None, _=Depends(require_admin)):
    q: dict = {}
    if status:
        q["status"] = status
    items = await db.paintings.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    return items


@api.post("/admin/paintings/{painting_id}/approve")
async def approve_painting(painting_id: str, _=Depends(require_admin)):
    p = await db.paintings.find_one({"painting_id": painting_id})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    # Auto-publish: approved + available for sale (in stock) => goes live publicly
    qty = p.get("quantity") if p.get("quantity") is not None else 1
    publish = bool(p.get("is_available", True)) and qty > 0
    await db.paintings.update_one(
        {"painting_id": painting_id},
        {"$set": {"status": "approved", "rejection_reason": None,
                  "is_published": publish, "reviewed_at": iso(now_utc())}},
    )
    await push_notification(p["artist_id"], "Painting approved",
                            f'Your painting "{p["title"]}" has been approved by the admin.',
                            kind="success")
    artist = await db.artists.find_one({"user_id": p["artist_id"]}, {"_id": 0, "email": 1, "full_name": 1})
    if artist:
        html = _email_shell("Painting Approved 🎉", [
            f"Great news {escape(artist.get('full_name',''))}! Your painting <strong>{escape(p['title'])}</strong> has been approved.",
            "Thank you for submitting your work to Bhushan Art.",
        ], accent="#3E7755")
        await send_email_async(artist.get("email"), f'Approved: "{p["title"]}"', html)
    return {"ok": True}


@api.post("/admin/paintings/{painting_id}/reject")
async def reject_painting(painting_id: str, req: RejectRequest, _=Depends(require_admin)):
    p = await db.paintings.find_one({"painting_id": painting_id})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    await db.paintings.update_one(
        {"painting_id": painting_id},
        {"$set": {"status": "rejected", "rejection_reason": req.reason,
                  "is_published": False, "reviewed_at": iso(now_utc())}},
    )
    await push_notification(p["artist_id"], "Painting rejected",
                            f'Your painting "{p["title"]}" was rejected. Reason: {req.reason}',
                            kind="error")
    artist = await db.artists.find_one({"user_id": p["artist_id"]}, {"_id": 0, "email": 1, "full_name": 1})
    if artist:
        html = _email_shell("Painting Update", [
            f"Hi {escape(artist.get('full_name',''))}, your painting <strong>{escape(p['title'])}</strong> was not approved this time.",
            f"Reason: {escape(req.reason)}",
            "You're welcome to revise and submit again.",
        ], accent="#A34141")
        await send_email_async(artist.get("email"), f'Update on your painting "{p["title"]}"', html)
    return {"ok": True}


@api.get("/admin/payments")
async def admin_payments(status: Optional[str] = None, _=Depends(require_admin)):
    q: dict = {}
    if status:
        q["status"] = status
    items = await db.payments.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    for it in items:
        artist = await db.artists.find_one({"user_id": it["artist_id"]}, {"_id": 0, "full_name": 1, "email": 1, "mobile": 1})
        it["artist"] = artist
    return items


# ---- Admin: painting classification / availability / publication ----
@api.patch("/admin/paintings/{painting_id}")
async def admin_update_painting(painting_id: str, upd: PaintingUpdate, _=Depends(require_admin)):
    p = await db.paintings.find_one({"painting_id": painting_id})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    changes: dict = {}
    if upd.category_id is not None:
        if upd.category_id == "":
            changes["category_id"] = None
        else:
            cat = await db.categories.find_one({"category_id": upd.category_id})
            if not cat:
                raise HTTPException(status_code=400, detail="Invalid category")
            changes["category_id"] = upd.category_id
    if upd.subcategory_id is not None:
        if upd.subcategory_id == "":
            changes["subcategory_id"] = None
        else:
            cat_id = changes.get("category_id", p.get("category_id"))
            sub = await db.subcategories.find_one({"subcategory_id": upd.subcategory_id, "category_id": cat_id})
            if not sub:
                raise HTTPException(status_code=400, detail="Subcategory does not belong to the category")
            changes["subcategory_id"] = upd.subcategory_id
    if upd.collection_ids is not None:
        changes["collection_ids"] = upd.collection_ids
    if upd.selling_price is not None:
        pricing = compute_pricing(upd.selling_price)
        if pricing:
            changes.update({
                "selling_price": pricing["artist_price"],
                "artist_price": pricing["artist_price"],
                "markup_percentage": pricing["markup_percentage"],
                "markup_amount": pricing["markup_amount"],
                "customer_price": pricing["customer_price"],
            })
    if upd.quantity is not None:
        changes["quantity"] = upd.quantity
    if upd.mark_sold is not None and upd.mark_sold:
        changes["quantity"] = 0
    if upd.is_available is not None:
        changes["is_available"] = bool(upd.is_available)
    if upd.is_published is not None:
        # Can only publish an approved painting
        if upd.is_published and p.get("status") != "approved":
            raise HTTPException(status_code=400, detail="Only approved paintings can be published")
        changes["is_published"] = bool(upd.is_published)
    if changes:
        await db.paintings.update_one({"painting_id": painting_id}, {"$set": changes})
    return await db.paintings.find_one({"painting_id": painting_id}, {"_id": 0})


# ---- Admin: Categories ----
@api.post("/admin/categories")
async def create_category(body: CategoryPayload, _=Depends(require_admin)):
    slug = slugify(body.slug or body.name)
    if await db.categories.find_one({"slug": slug}):
        slug = f"{slug}-{uuid.uuid4().hex[:4]}"
    doc = {
        "category_id": str(uuid.uuid4()),
        "name": body.name,
        "slug": slug,
        "description": body.description or "",
        "image_path": body.image_path,
        "display_order": body.display_order or 0,
        "is_active": True if body.is_active is None else body.is_active,
        "created_at": iso(now_utc()),
    }
    await db.categories.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/admin/categories")
async def admin_list_categories(search: Optional[str] = None, active: Optional[bool] = None, _=Depends(require_admin)):
    q: dict = {}
    if active is not None:
        q["is_active"] = active
    if search:
        q["name"] = {"$regex": search, "$options": "i"}
    cats = await db.categories.find(q, {"_id": 0}).sort([("display_order", 1), ("name", 1)]).to_list(1000)
    for c in cats:
        c["subcategory_count"] = await db.subcategories.count_documents({"category_id": c["category_id"]})
        c["painting_count"] = await db.paintings.count_documents({"category_id": c["category_id"]})
    return cats


@api.patch("/admin/categories/{category_id}")
async def update_category(category_id: str, body: CategoryPayload, _=Depends(require_admin)):
    c = await db.categories.find_one({"category_id": category_id})
    if not c:
        raise HTTPException(status_code=404, detail="Not found")
    changes = {
        "name": body.name,
        "description": body.description or "",
        "image_path": body.image_path,
        "display_order": body.display_order or 0,
    }
    if body.is_active is not None:
        changes["is_active"] = body.is_active
    if body.slug:
        changes["slug"] = slugify(body.slug)
    await db.categories.update_one({"category_id": category_id}, {"$set": changes})
    return await db.categories.find_one({"category_id": category_id}, {"_id": 0})


@api.delete("/admin/categories/{category_id}")
async def delete_category(category_id: str, _=Depends(require_admin)):
    used = await db.paintings.count_documents({"category_id": category_id})
    subs = await db.subcategories.count_documents({"category_id": category_id})
    if used > 0 or subs > 0:
        # Soft-delete to preserve existing relationships
        await db.categories.update_one({"category_id": category_id}, {"$set": {"is_active": False}})
        return {"ok": True, "soft_deleted": True, "reason": "in use by paintings/subcategories"}
    await db.categories.delete_one({"category_id": category_id})
    return {"ok": True, "deleted": True}


# ---- Admin: Subcategories ----
@api.post("/admin/subcategories")
async def create_subcategory(body: SubcategoryPayload, _=Depends(require_admin)):
    cat = await db.categories.find_one({"category_id": body.category_id})
    if not cat:
        raise HTTPException(status_code=400, detail="Parent category not found")
    slug = slugify(body.slug or body.name)
    doc = {
        "subcategory_id": str(uuid.uuid4()),
        "category_id": body.category_id,
        "name": body.name,
        "slug": slug,
        "description": body.description or "",
        "image_path": body.image_path,
        "display_order": body.display_order or 0,
        "is_active": True if body.is_active is None else body.is_active,
        "created_at": iso(now_utc()),
    }
    await db.subcategories.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/admin/subcategories")
async def admin_list_subcategories(category_id: Optional[str] = None, _=Depends(require_admin)):
    q: dict = {}
    if category_id:
        q["category_id"] = category_id
    subs = await db.subcategories.find(q, {"_id": 0}).sort([("display_order", 1), ("name", 1)]).to_list(2000)
    for s in subs:
        s["painting_count"] = await db.paintings.count_documents({"subcategory_id": s["subcategory_id"]})
    return subs


@api.patch("/admin/subcategories/{subcategory_id}")
async def update_subcategory(subcategory_id: str, body: SubcategoryPayload, _=Depends(require_admin)):
    s = await db.subcategories.find_one({"subcategory_id": subcategory_id})
    if not s:
        raise HTTPException(status_code=404, detail="Not found")
    changes = {
        "name": body.name,
        "category_id": body.category_id,
        "description": body.description or "",
        "image_path": body.image_path,
        "display_order": body.display_order or 0,
    }
    if body.is_active is not None:
        changes["is_active"] = body.is_active
    if body.slug:
        changes["slug"] = slugify(body.slug)
    await db.subcategories.update_one({"subcategory_id": subcategory_id}, {"$set": changes})
    return await db.subcategories.find_one({"subcategory_id": subcategory_id}, {"_id": 0})


@api.delete("/admin/subcategories/{subcategory_id}")
async def delete_subcategory(subcategory_id: str, _=Depends(require_admin)):
    used = await db.paintings.count_documents({"subcategory_id": subcategory_id})
    if used > 0:
        await db.subcategories.update_one({"subcategory_id": subcategory_id}, {"$set": {"is_active": False}})
        return {"ok": True, "soft_deleted": True}
    await db.subcategories.delete_one({"subcategory_id": subcategory_id})
    return {"ok": True, "deleted": True}


# ---- Admin: Collections ----
@api.post("/admin/collections")
async def create_collection(body: CollectionPayload, _=Depends(require_admin)):
    slug = slugify(body.slug or body.name)
    doc = {
        "collection_id": str(uuid.uuid4()),
        "name": body.name,
        "slug": slug,
        "description": body.description or "",
        "cover_image_path": body.cover_image_path,
        "display_order": body.display_order or 0,
        "is_active": True if body.is_active is None else body.is_active,
        "painting_ids": body.painting_ids or [],
        "created_at": iso(now_utc()),
    }
    await db.collections_.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/admin/collections")
async def admin_list_collections(_=Depends(require_admin)):
    cols = await db.collections_.find({}, {"_id": 0}).sort([("display_order", 1), ("name", 1)]).to_list(1000)
    for c in cols:
        c["painting_count"] = len(c.get("painting_ids") or [])
    return cols


@api.patch("/admin/collections/{collection_id}")
async def update_collection(collection_id: str, body: CollectionPayload, _=Depends(require_admin)):
    c = await db.collections_.find_one({"collection_id": collection_id})
    if not c:
        raise HTTPException(status_code=404, detail="Not found")
    changes = {
        "name": body.name,
        "description": body.description or "",
        "cover_image_path": body.cover_image_path,
        "display_order": body.display_order or 0,
    }
    if body.is_active is not None:
        changes["is_active"] = body.is_active
    if body.slug:
        changes["slug"] = slugify(body.slug)
    if body.painting_ids is not None:
        changes["painting_ids"] = body.painting_ids
    await db.collections_.update_one({"collection_id": collection_id}, {"$set": changes})
    return await db.collections_.find_one({"collection_id": collection_id}, {"_id": 0})


@api.post("/admin/collections/{collection_id}/paintings/{painting_id}")
async def add_to_collection(collection_id: str, painting_id: str, _=Depends(require_admin)):
    c = await db.collections_.find_one({"collection_id": collection_id})
    if not c:
        raise HTTPException(status_code=404, detail="Collection not found")
    await db.collections_.update_one({"collection_id": collection_id}, {"$addToSet": {"painting_ids": painting_id}})
    await db.paintings.update_one({"painting_id": painting_id}, {"$addToSet": {"collection_ids": collection_id}})
    return {"ok": True}


@api.delete("/admin/collections/{collection_id}/paintings/{painting_id}")
async def remove_from_collection(collection_id: str, painting_id: str, _=Depends(require_admin)):
    await db.collections_.update_one({"collection_id": collection_id}, {"$pull": {"painting_ids": painting_id}})
    await db.paintings.update_one({"painting_id": painting_id}, {"$pull": {"collection_ids": collection_id}})
    return {"ok": True}


@api.delete("/admin/collections/{collection_id}")
async def delete_collection(collection_id: str, _=Depends(require_admin)):
    c = await db.collections_.find_one({"collection_id": collection_id})
    if not c:
        raise HTTPException(status_code=404, detail="Not found")
    if c.get("painting_ids"):
        await db.collections_.update_one({"collection_id": collection_id}, {"$set": {"is_active": False}})
        return {"ok": True, "soft_deleted": True}
    await db.collections_.delete_one({"collection_id": collection_id})
    return {"ok": True, "deleted": True}


# ============ PUBLIC (no-login) MARKETPLACE ============
def _pub_base(public_base: Optional[str], request: Request) -> str:
    if public_base and public_base.startswith("https://") and " " not in public_base:
        return public_base
    return str(request.base_url)


@api.get("/public/categories")
async def public_categories(request: Request, public_base: Optional[str] = None):
    base = _pub_base(public_base, request)
    cats = await db.categories.find({"is_active": True}, {"_id": 0}).sort([("display_order", 1), ("name", 1)]).to_list(1000)
    subs = await db.subcategories.find({"is_active": True}, {"_id": 0}).sort([("display_order", 1), ("name", 1)]).to_list(2000)
    subs_by_cat: dict = {}
    for s in subs:
        subs_by_cat.setdefault(s["category_id"], []).append({
            "subcategory_id": s["subcategory_id"], "name": s["name"], "slug": s["slug"],
            "image": public_file_url(base, s.get("image_path")),
        })
    out = []
    for c in cats:
        out.append({
            "category_id": c["category_id"], "name": c["name"], "slug": c["slug"],
            "description": c.get("description", ""),
            "image": public_file_url(base, c.get("image_path")),
            "subcategories": subs_by_cat.get(c["category_id"], []),
            "painting_count": await db.paintings.count_documents(
                {"category_id": c["category_id"], "status": "approved", "is_published": True}),
        })
    return out


@api.get("/public/collections")
async def public_collections(request: Request, public_base: Optional[str] = None):
    base = _pub_base(public_base, request)
    cols = await db.collections_.find({"is_active": True}, {"_id": 0}).sort([("display_order", 1), ("name", 1)]).to_list(1000)
    return [{
        "collection_id": c["collection_id"], "name": c["name"], "slug": c["slug"],
        "description": c.get("description", ""),
        "cover_image": public_file_url(base, c.get("cover_image_path")),
        "painting_count": len(c.get("painting_ids") or []),
    } for c in cols]


@api.get("/public/marketplace")
async def public_marketplace(
    request: Request,
    public_base: Optional[str] = None,
    q: Optional[str] = None,
    category_id: Optional[str] = None,
    subcategory_id: Optional[str] = None,
    collection_id: Optional[str] = None,
    artist_id: Optional[str] = None,
    medium: Optional[str] = None,
    art_style: Optional[str] = None,
    price_min: Optional[float] = None,
    price_max: Optional[float] = None,
    availability: Optional[str] = None,   # "available" | "all"
    sort: str = "newest",
    page: int = 1,
    limit: int = 20,
):
    base = _pub_base(public_base, request)
    page = max(1, page)
    limit = max(1, min(60, limit))
    query: dict = {"status": "approved", "is_published": True}
    if availability != "all":
        query["is_available"] = True
        query["quantity"] = {"$gt": 0}
    # A listed product must have a valid customer price
    price_filter: dict = {"$ne": None, "$gt": 0}
    if price_min is not None:
        price_filter["$gte"] = price_min
    if price_max is not None:
        price_filter["$lte"] = price_max
    query["customer_price"] = price_filter
    if category_id:
        query["category_id"] = category_id
    if subcategory_id:
        query["subcategory_id"] = subcategory_id
    if collection_id:
        query["collection_ids"] = collection_id
    if artist_id:
        query["artist_id"] = artist_id
    if medium:
        query["medium"] = {"$regex": medium, "$options": "i"}
    if art_style:
        query["art_style"] = {"$regex": art_style, "$options": "i"}
    if q:
        rx = {"$regex": q, "$options": "i"}
        query["$or"] = [{"title": rx}, {"artist_name": rx}, {"description": rx},
                        {"keywords": rx}, {"colour": rx}, {"medium": rx}]

    sort_map = {
        "newest": [("created_at", -1)],
        "price_low": [("customer_price", 1)],
        "price_high": [("customer_price", -1)],
        "popularity": [("view_count", -1), ("created_at", -1)],
    }
    sort_spec = sort_map.get(sort, sort_map["newest"])

    total = await db.paintings.count_documents(query)
    cursor = db.paintings.find(query, {"_id": 0}).sort(sort_spec).skip((page - 1) * limit).limit(limit)
    items = await cursor.to_list(limit)
    return {
        "total": total,
        "page": page,
        "limit": limit,
        "pages": (total + limit - 1) // limit,
        "items": [public_painting(p, base, include_price_breakdown=False) for p in items],
    }


@api.get("/public/paintings/{painting_id}")
async def public_painting_detail(painting_id: str, request: Request, public_base: Optional[str] = None):
    base = _pub_base(public_base, request)
    p = await db.paintings.find_one({"painting_id": painting_id, "status": "approved", "is_published": True}, {"_id": 0})
    if not p:
        raise HTTPException(status_code=404, detail="Painting not available")
    await db.paintings.update_one({"painting_id": painting_id}, {"$inc": {"view_count": 1}})
    out = public_painting(p, base, include_price_breakdown=False)
    # Category / subcategory / collection names
    if p.get("category_id"):
        cat = await db.categories.find_one({"category_id": p["category_id"]}, {"_id": 0, "name": 1, "slug": 1})
        out["category"] = cat
    if p.get("subcategory_id"):
        sub = await db.subcategories.find_one({"subcategory_id": p["subcategory_id"]}, {"_id": 0, "name": 1, "slug": 1})
        out["subcategory"] = sub
    if p.get("collection_ids"):
        cols = await db.collections_.find({"collection_id": {"$in": p["collection_ids"]}, "is_active": True},
                                          {"_id": 0, "collection_id": 1, "name": 1, "slug": 1}).to_list(50)
        out["collections"] = cols
    # Artist mini-profile
    artist = await db.artists.find_one({"user_id": p["artist_id"]}, {"_id": 0})
    if artist:
        out["artist"] = public_artist(artist, base)
    # More by this artist (published)
    more = await db.paintings.find(
        {"artist_id": p["artist_id"], "status": "approved", "is_published": True,
         "painting_id": {"$ne": painting_id}},
        {"_id": 0}).sort("created_at", -1).limit(6).to_list(6)
    out["more_by_artist"] = [public_painting(m, base, include_price_breakdown=False) for m in more]
    return out


@api.get("/public/artists/{artist_id}")
async def public_artist_profile(artist_id: str, request: Request, public_base: Optional[str] = None):
    base = _pub_base(public_base, request)
    a = await db.artists.find_one({"user_id": artist_id}, {"_id": 0})
    if not a:
        raise HTTPException(status_code=404, detail="Artist not found")
    paintings = await db.paintings.find(
        {"artist_id": artist_id, "status": "approved", "is_published": True},
        {"_id": 0}).sort("created_at", -1).to_list(500)
    profile = public_artist(a, base)
    profile["paintings"] = [public_painting(p, base, include_price_breakdown=False) for p in paintings]
    profile["published_count"] = len(paintings)
    return profile



    """Return an openpyxl HYPERLINK formula cell value so URLs are clickable/downloadable in Excel."""
    if not url:
        return ""
    safe = url.replace('"', "%22")
    return f'=HYPERLINK("{safe}","Open / Download")'


def _build_excel(artists, paintings_by_artist, payments_by_artist, base_url: str) -> bytes:
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    ws = wb.active
    ws.title = "Artists & Paintings"
    headers = [
        "Artist Name", "Email", "Mobile", "Artist Photo URL", "Pickup Address", "City", "State", "Pincode",
        "Registration Date", "Payment Status", "Payment ID", "Order ID", "Amount",
        "Painting Title", "Painting Image URL", "Painting Size", "Medium", "Year", "Description",
        "Artist Price (₹)", "Customer Price (₹)", "Painting Status", "Rejection Reason", "Painting Submission Date",
    ]
    ws.append(headers)
    for a in artists:
        paintings = paintings_by_artist.get(a["user_id"], [])
        pay = (payments_by_artist.get(a["user_id"]) or {})
        photo_url = public_file_url(base_url, a.get("profile_photo_path"))
        base = [
            a.get("full_name", ""),
            a.get("email", ""),
            a.get("mobile", ""),
            _hyperlink(photo_url),
            a.get("pickup_address", ""),
            a.get("city", ""),
            a.get("state", ""),
            a.get("pincode", ""),
            a.get("created_at", ""),
            a.get("payment_status", ""),
            pay.get("payment_id", ""),
            pay.get("order_id", ""),
            pay.get("amount", ""),
        ]
        if not paintings:
            ws.append(base + [""] * 11)
        else:
            for p in paintings:
                img_url = public_file_url(base_url, p.get("image_path"))
                ws.append(base + [
                    p.get("title", ""), _hyperlink(img_url), p.get("size", ""), p.get("medium", ""),
                    p.get("year", ""), p.get("description", ""),
                    p.get("artist_price") if p.get("artist_price") is not None else (p.get("selling_price") or ""),
                    p.get("customer_price") if p.get("customer_price") is not None else "",
                    p.get("status", ""), p.get("rejection_reason") or "",
                    p.get("created_at", ""),
                ])

    # Add a second sheet listing every image with its raw direct URL (easy bulk download)
    ws2 = wb.create_sheet("Image & Video URLs")
    ws2.append(["Artist Name", "Painting Title", "Type", "Direct URL (paste in browser to download)"])
    for a in artists:
        if a.get("profile_photo_path"):
            ws2.append([a.get("full_name", ""), "-", "Profile Photo",
                        public_file_url(base_url, a["profile_photo_path"]) + "&download=1"])
        for p in paintings_by_artist.get(a["user_id"], []):
            all_imgs = ([p["image_path"]] if p.get("image_path") else []) + (p.get("extra_image_paths", []) or [])
            for i, ip in enumerate(all_imgs, start=1):
                ws2.append([a.get("full_name", ""), p.get("title", ""), f"Painting Image {i}",
                            public_file_url(base_url, ip) + "&download=1"])
            for i, v in enumerate(p.get("video_paths", []) or [], start=1):
                ws2.append([a.get("full_name", ""), p.get("title", ""), f"Video {i}",
                            public_file_url(base_url, v) + "&download=1"])

    for sheet in (ws, ws2):
        for i in range(1, sheet.max_column + 1):
            sheet.column_dimensions[get_column_letter(i)].width = 24

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


CATALOG_HEADERS = [
    "Sku Id", "Selling Price", "MRP", "Cost Price", "Quantity",
    "Packaging Length (in cm)", "Packaging Breadth (in cm)", "Packaging Height (in cm)",
    "Packaging Weight (in kg)", "GST %",
    "Image 1 url", "Image 2", "Image 3", "Image 4", "Image 5",
    "Image 6", "Image 7", "Image 8", "Image 9", "Image 10",
    "Video 1", "Video 2",
    "Product Type", "Size Type", "Size", "Colour", "Description",
    "Return/Exchange Condition", "Size Chart", "HSN Code",
]


def _build_catalog_excel(artists, paintings_by_artist, base_url: str) -> bytes:
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    ws = wb.active
    ws.title = "Catalog"
    ws.append(CATALOG_HEADERS)
    for a in artists:
        for p in paintings_by_artist.get(a["user_id"], []):
            all_imgs = ([p["image_path"]] if p.get("image_path") else []) + (p.get("extra_image_paths", []) or [])
            images = [public_file_url(base_url, ip) for ip in all_imgs[:10]]
            image_cols = (images + [""] * 10)[:10]
            videos = [public_file_url(base_url, v) for v in (p.get("video_paths", []) or [])]
            video_cols = (videos + ["", ""])[:2]

            def _num(v):
                return v if v is not None else ""
            row = [
                p.get("sku_id") or p.get("painting_id", ""),  # Sku Id
                _num(p.get("customer_price")) if p.get("customer_price") is not None else _num(p.get("selling_price")),  # Selling Price (customer)
                _num(p.get("mrp")),                                # MRP
                _num(p.get("cost_price")),                         # Cost Price
                _num(p.get("quantity")) if p.get("quantity") is not None else 1,  # Quantity
                _num(p.get("pkg_length")),
                _num(p.get("pkg_breadth")),
                _num(p.get("pkg_height")),
                _num(p.get("pkg_weight")),
                _num(p.get("gst_percent")),
                *image_cols,
                *video_cols,
                p.get("product_type") or "Painting",               # Product Type
                p.get("size_type", "") or "",
                p.get("size", ""),                                 # Size
                p.get("colour", "") or "",
                p.get("description", ""),
                p.get("return_condition", "") or "",
                p.get("size_chart", "") or "",
                p.get("hsn_code", "") or "",
            ]
            ws.append(row)

    for i in range(1, ws.max_column + 1):
        ws.column_dimensions[get_column_letter(i)].width = 26

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def _gather_export_data(artist_id: Optional[str]):
    q_artist = {"user_id": artist_id} if artist_id else {}
    artists = await db.artists.find(q_artist, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(5000)
    paintings_by_artist: dict = {}
    payments_by_artist: dict = {}
    for a in artists:
        aid = a["user_id"]
        paintings_by_artist[aid] = await db.paintings.find({"artist_id": aid}, {"_id": 0}).to_list(1000)
        pay = await db.payments.find_one({"artist_id": aid, "status": "success"}, {"_id": 0}, sort=[("created_at", -1)])
        payments_by_artist[aid] = pay
    return artists, paintings_by_artist, payments_by_artist


def _resolve_base(public_base: Optional[str], request: Request) -> str:
    if public_base and public_base.startswith("https://") and " " not in public_base:
        return public_base
    return str(request.base_url)


@api.get("/admin/export")
async def export_excel(request: Request, artist_id: Optional[str] = None, public_base: Optional[str] = None, _=Depends(require_admin)):
    artists, paintings_by_artist, payments_by_artist = await _gather_export_data(artist_id)
    base_url = _resolve_base(public_base, request)
    data = await run_in_threadpool(_build_excel, artists, paintings_by_artist, payments_by_artist, base_url)
    fname = f"bhushanart_report_{now_utc().strftime('%Y%m%d_%H%M%S')}.xlsx"
    return StreamingResponse(io.BytesIO(data),
                             media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{fname}"'})


@api.get("/admin/export/catalog")
async def export_catalog(request: Request, artist_id: Optional[str] = None, public_base: Optional[str] = None, _=Depends(require_admin)):
    artists, paintings_by_artist, _payments = await _gather_export_data(artist_id)
    base_url = _resolve_base(public_base, request)
    data = await run_in_threadpool(_build_catalog_excel, artists, paintings_by_artist, base_url)
    fname = f"bhushanart_catalog_{now_utc().strftime('%Y%m%d_%H%M%S')}.xlsx"
    return StreamingResponse(io.BytesIO(data),
                             media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{fname}"'})


def _build_tickets_excel(tickets) -> bytes:
    from openpyxl.utils import get_column_letter
    wb = Workbook()
    ws = wb.active
    ws.title = "Support Tickets"
    ws.append(["Ticket ID", "Artist Name", "Artist Email", "Subject", "Status",
               "Created", "Last Updated", "Message #", "Sender", "Message", "Message Time"])
    for t in tickets:
        msgs = t.get("messages", []) or []
        if not msgs:
            ws.append([t.get("ticket_id", ""), t.get("artist_name", ""), t.get("artist_email", ""),
                       t.get("subject", ""), t.get("status", ""), t.get("created_at", ""),
                       t.get("updated_at", ""), "", "", "", ""])
        for i, m in enumerate(msgs, start=1):
            ws.append([t.get("ticket_id", ""), t.get("artist_name", ""), t.get("artist_email", ""),
                       t.get("subject", ""), t.get("status", ""), t.get("created_at", ""),
                       t.get("updated_at", ""), i, m.get("sender", ""), m.get("body", ""), m.get("created_at", "")])
    for i in range(1, ws.max_column + 1):
        ws.column_dimensions[get_column_letter(i)].width = 22
    ws.column_dimensions[get_column_letter(10)].width = 50
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@api.get("/admin/export/tickets")
async def export_tickets(_=Depends(require_admin)):
    tickets = await db.tickets.find({}, {"_id": 0}).sort("updated_at", -1).to_list(5000)
    data = await run_in_threadpool(_build_tickets_excel, tickets)
    fname = f"bhushanart_tickets_{now_utc().strftime('%Y%m%d_%H%M%S')}.xlsx"
    return StreamingResponse(io.BytesIO(data),
                             media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{fname}"'})


# ============ CUSTOMER ACCOUNTS, WISHLIST, ORDERS ============
WHATSAPP_NUMBER = "919372531533"
FREE_SHIPPING = 0.0


@api.post("/customer/register")
async def customer_register(req: CustomerRegister):
    if await db.customers.find_one({"email": req.email}):
        raise HTTPException(status_code=400, detail="Email already registered")
    cid = str(uuid.uuid4())
    doc = {
        "user_id": cid,
        "full_name": req.full_name,
        "email": req.email,
        "mobile": req.mobile or "",
        "password_hash": hash_password(req.password),
        "created_at": iso(now_utc()),
    }
    await db.customers.insert_one(doc)
    token = create_token(cid, "customer")
    doc.pop("password_hash", None); doc.pop("_id", None); doc["role"] = "customer"
    fire_email(req.email, "Welcome to Bhushan Art",
               _email_shell("Welcome to Bhushan Art", [
                   f"Hi {escape(req.full_name)}, your account is ready.",
                   "Browse original artworks and check out securely.",
               ], accent="#B35B47"))
    return {"token": token, "user": doc}


@api.post("/customer/login")
async def customer_login(req: CustomerLogin):
    user = await db.customers.find_one({"email": req.email}, {"_id": 0})
    if not user or not verify_password(req.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_token(user["user_id"], "customer")
    user.pop("password_hash", None); user["role"] = "customer"
    return {"token": token, "user": user}


@api.get("/customer/me")
async def customer_me(user=Depends(require_customer)):
    user.pop("password_hash", None)
    return user


# ---- Wishlist ----
@api.get("/customer/wishlist")
async def get_wishlist(request: Request, public_base: Optional[str] = None, user=Depends(require_customer)):
    base = _pub_base(public_base, request)
    ids = [w["painting_id"] for w in await db.wishlists.find({"customer_id": user["user_id"]}).to_list(500)]
    if not ids:
        return []
    paintings = await db.paintings.find(
        {"painting_id": {"$in": ids}, "status": "approved", "is_published": True}, {"_id": 0}).to_list(500)
    return [public_painting(p, base, include_price_breakdown=False) for p in paintings]


@api.post("/customer/wishlist/{painting_id}")
async def add_wishlist(painting_id: str, user=Depends(require_customer)):
    await db.wishlists.update_one(
        {"customer_id": user["user_id"], "painting_id": painting_id},
        {"$set": {"customer_id": user["user_id"], "painting_id": painting_id, "created_at": iso(now_utc())}},
        upsert=True)
    return {"ok": True}


@api.delete("/customer/wishlist/{painting_id}")
async def remove_wishlist(painting_id: str, user=Depends(require_customer)):
    await db.wishlists.delete_one({"customer_id": user["user_id"], "painting_id": painting_id})
    return {"ok": True}


# ---- Orders ----
async def _price_order_items(items: List[OrderItemIn]):
    lines, total = [], 0.0
    for it in items:
        p = await db.paintings.find_one({"painting_id": it.painting_id, "status": "approved", "is_published": True})
        if not p:
            raise HTTPException(status_code=400, detail="One of the artworks is no longer available")
        if not p.get("is_available", True) or (p.get("quantity") or 0) < it.quantity:
            raise HTTPException(status_code=409, detail=f"'{p['title']}' is out of stock")
        cp = p.get("customer_price")
        if cp is None or cp <= 0:
            raise HTTPException(status_code=400, detail=f"'{p['title']}' is not priced for sale")
        line = round(float(cp) * it.quantity, 2)
        total += line
        lines.append({
            "painting_id": p["painting_id"], "title": p["title"], "artist_id": p.get("artist_id"),
            "artist_name": p.get("artist_name"), "image_path": p.get("image_path"),
            "unit_price": float(cp), "quantity": it.quantity, "line_total": line,
        })
    return round(total, 2), lines


async def _decrement_stock(lines):
    for l in lines:
        res = await db.paintings.find_one_and_update(
            {"painting_id": l["painting_id"], "quantity": {"$gte": l["quantity"]}},
            {"$inc": {"quantity": -l["quantity"]}})
        if res:
            newq = (res.get("quantity") or 0) - l["quantity"]
            if newq <= 0:
                await db.paintings.update_one({"painting_id": l["painting_id"]}, {"$set": {"is_available": False}})


def _order_public(o: dict, base_url: str) -> dict:
    o = {k: v for k, v in o.items() if k != "_id"}
    for it in o.get("items", []):
        it["image"] = public_file_url(base_url, it.get("image_path"))
    return o


async def _send_order_emails(order: dict):
    cust_email = order.get("customer_email") or (order.get("shipping_address") or {}).get("email")
    lines = "".join([f"• {escape(i['title'])} × {i['quantity']} — ₹{int(i['line_total'])}<br/>" for i in order["items"]])
    body = [
        f"Order ID: {order['order_id']}",
        f"Payment: {order['payment_method'].upper()} — {order['status']}",
        f"Items:<br/>{lines}",
        f"Total: ₹{int(order['total'])} (Free shipping)",
    ]
    if cust_email:
        fire_email(cust_email, f"Your Bhushan Art order {order['order_id']}",
                   _email_shell("Thank you for your order!", body, accent="#3E7755"))
    addr = order.get("shipping_address") or {}
    fire_email(OWNER_EMAIL, f"New order {order['order_id']} ({order['payment_method']})",
               _email_shell("New Order Received", body + [
                   f"Customer: {escape(addr.get('name',''))} · {escape(addr.get('phone',''))}",
                   f"Address: {escape(addr.get('line1',''))}, {escape(addr.get('city',''))}, {escape(addr.get('state',''))} - {escape(addr.get('pincode',''))}",
               ], accent="#4A6C7B"))


@api.post("/orders")
async def create_order_public(req: CreateOrderRequest, request: Request,
                              public_base: Optional[str] = None, user=Depends(optional_current)):
    if req.payment_method not in ("razorpay", "cod", "whatsapp"):
        raise HTTPException(status_code=400, detail="Invalid payment method")
    total, lines = await _price_order_items(req.items)
    grand = round(total + FREE_SHIPPING, 2)
    customer = user if (user and user.get("role") == "customer") else None
    app_order_id = "BA-ORD-" + uuid.uuid4().hex[:10].upper()
    doc = {
        "order_id": app_order_id,
        "items": lines,
        "subtotal": total,
        "shipping": FREE_SHIPPING,
        "total": grand,
        "currency": "INR",
        "shipping_address": req.shipping_address.dict(),
        "payment_method": req.payment_method,
        "customer_id": customer["user_id"] if customer else None,
        "customer_name": (customer["full_name"] if customer else req.shipping_address.name),
        "customer_email": (customer["email"] if customer else req.shipping_address.email),
        "created_at": iso(now_utc()),
        "updated_at": iso(now_utc()),
        "history": [],
    }

    if req.payment_method == "cod":
        doc["status"] = "cod_pending"
        await db.orders.insert_one(doc)
        await _decrement_stock(lines)
        await _send_order_emails(doc)
        return {"order_id": app_order_id, "status": "cod_pending", "total": grand}

    if req.payment_method == "whatsapp":
        doc["status"] = "enquiry"
        await db.orders.insert_one(doc)
        item_txt = "%0A".join([f"- {i['title']} x{i['quantity']}" for i in lines])
        msg = f"Hi Bhushan Art, I'd like to order (ID {app_order_id}):%0A{item_txt}%0ATotal: Rs {int(grand)}"
        return {"order_id": app_order_id, "status": "enquiry",
                "whatsapp_url": f"https://wa.me/{WHATSAPP_NUMBER}?text={msg}"}

    # razorpay
    receipt = app_order_id[:39]
    amount_paise = int(round(grand * 100))
    rz = await run_in_threadpool(_razorpay_create_order, amount_paise, receipt,
                                 {"purpose": "order", "app_order_id": app_order_id})
    doc["status"] = "pending"
    doc["razorpay_order_id"] = rz["id"]
    doc["amount_paise"] = amount_paise
    await db.orders.insert_one(doc)
    return {
        "order_id": app_order_id,
        "razorpay_order_id": rz["id"],
        "amount": amount_paise,
        "currency": "INR",
        "key_id": RAZORPAY_KEY_ID,
    }


@api.get("/orders/checkout")
async def order_checkout_page(order: str = Query(...)):
    """Razorpay checkout page for the app WebView (mobile)."""
    o = await db.orders.find_one({"order_id": order}, {"_id": 0})
    if not o or not o.get("razorpay_order_id"):
        raise HTTPException(status_code=404, detail="Order not found")
    addr = o.get("shipping_address") or {}
    html = f"""<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  body {{ margin:0; font-family:-apple-system,Arial,sans-serif; background:#FAFAFA; display:flex; flex-direction:column; align-items:center; justify-content:center; height:100vh; }}
  .brand {{ font-size:22px; font-weight:bold; color:#B35B47; letter-spacing:1px; }}
  .amt {{ font-size:40px; margin:12px 0; color:#1A1A1A; }}
  .btn {{ margin-top:24px; background:#B35B47; color:#fff; border:none; padding:16px 32px; border-radius:12px; font-size:16px; font-weight:600; }}
</style>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
</head><body>
<div style="text-align:center">
  <div class="brand">BHUSHAN ART</div>
  <div class="amt">&#8377;{int(o['total'])}</div>
  <div>Complete your payment</div>
  <button class="btn" id="payBtn" onclick="startPayment()">Pay Now</button>
</div>
<script>
function post(msg) {{ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg)); }}
function startPayment() {{
  var options = {{
    key: "{RAZORPAY_KEY_ID}",
    amount: "{o['amount_paise']}",
    currency: "INR",
    name: "Bhushan Art",
    description: "Order {o['order_id']}",
    order_id: "{o['razorpay_order_id']}",
    prefill: {{ name: "{escape(addr.get('name',''))}", contact: "{escape(addr.get('phone',''))}", email: "{escape(addr.get('email') or '')}" }},
    theme: {{ color: "#B35B47" }},
    handler: function (response) {{
      post({{ event: "success", razorpay_order_id: response.razorpay_order_id, razorpay_payment_id: response.razorpay_payment_id, razorpay_signature: response.razorpay_signature }});
    }},
    modal: {{ ondismiss: function () {{ post({{ event: "dismiss" }}); }} }}
  }};
  var rzp = new Razorpay(options);
  rzp.on('payment.failed', function (resp) {{ post({{ event: "failed", description: resp.error && resp.error.description }}); }});
  rzp.open();
}}
window.onload = function() {{ setTimeout(startPayment, 400); }};
</script>
</body></html>"""
    return Response(content=html, media_type="text/html")


@api.post("/orders/verify")
async def verify_order_payment(req: OrderVerifyRequest):
    order = await db.orders.find_one({"razorpay_order_id": req.razorpay_order_id})
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.get("status") == "paid":
        return {"status": "paid", "order_id": order["order_id"]}
    if not _verify_signature(req.razorpay_order_id, req.razorpay_payment_id, req.razorpay_signature):
        raise HTTPException(status_code=400, detail="Invalid payment signature")
    pay = await run_in_threadpool(_razorpay_get_payment, req.razorpay_payment_id)
    if (pay.get("order_id") != req.razorpay_order_id
            or pay.get("amount") != order.get("amount_paise")
            or pay.get("status") not in {"authorized", "captured"}):
        raise HTTPException(status_code=400, detail="Payment does not match order")
    updated = await db.orders.find_one_and_update(
        {"order_id": order["order_id"], "status": {"$ne": "paid"}},
        {"$set": {"status": "paid", "razorpay_payment_id": req.razorpay_payment_id,
                  "paid_at": iso(now_utc()), "updated_at": iso(now_utc())}},
        return_document=True)
    if updated:
        await _decrement_stock(order["items"])
        await _send_order_emails({**order, "status": "paid"})
    return {"status": "paid", "order_id": order["order_id"]}


@api.get("/orders")
async def my_orders(request: Request, public_base: Optional[str] = None, user=Depends(require_customer)):
    base = _pub_base(public_base, request)
    items = await db.orders.find({"customer_id": user["user_id"]}).sort("created_at", -1).to_list(500)
    return [_order_public(o, base) for o in items]


@api.get("/orders/{order_id}")
async def get_order(order_id: str, request: Request, public_base: Optional[str] = None, user=Depends(optional_current)):
    base = _pub_base(public_base, request)
    o = await db.orders.find_one({"order_id": order_id})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    if o.get("customer_id") and user and user.get("role") == "customer" and o["customer_id"] != user["user_id"]:
        raise HTTPException(status_code=403, detail="Forbidden")
    return _order_public(o, base)


# ---- Customer support tickets (reuse tickets collection) ----
@api.post("/customer/tickets")
async def customer_create_ticket(req: CustomerTicketCreate, user=Depends(require_customer)):
    subject = req.subject if not req.order_id else f"{req.subject} (Order {req.order_id})"
    ticket = {
        "ticket_id": str(uuid.uuid4()),
        "artist_id": user["user_id"],          # reused as owner_id for existing endpoints
        "owner_type": "customer",
        "artist_name": user["full_name"],
        "artist_email": user["email"],
        "subject": subject,
        "status": "open",
        "last_sender": "artist",
        "messages": [_ticket_msg("artist", req.message)],
        "created_at": iso(now_utc()),
        "updated_at": iso(now_utc()),
    }
    await db.tickets.insert_one(ticket)
    ticket.pop("_id", None)
    fire_email(OWNER_EMAIL, f"New customer support query: {subject}",
               _email_shell("New Customer Query", [
                   f"Customer: {escape(user['full_name'])} ({escape(user['email'])})",
                   f"Subject: {escape(subject)}",
                   f"Message: {escape(req.message)}",
               ], accent="#4A6C7B"))
    return ticket


@api.get("/customer/tickets")
async def customer_my_tickets(user=Depends(require_customer)):
    return await db.tickets.find({"artist_id": user["user_id"], "owner_type": "customer"}, {"_id": 0}).sort("updated_at", -1).to_list(500)


# ---- Admin orders ----
@api.get("/admin/orders")
async def admin_orders(request: Request, status: Optional[str] = None, public_base: Optional[str] = None, _=Depends(require_admin)):
    base = _pub_base(public_base, request)
    q: dict = {}
    if status:
        q["status"] = status
    items = await db.orders.find(q).sort("created_at", -1).to_list(1000)
    return [_order_public(o, base) for o in items]


@api.patch("/admin/orders/{order_id}")
async def admin_update_order(order_id: str, upd: OrderStatusUpdate, _=Depends(require_admin)):
    valid = {"pending", "paid", "cod_pending", "enquiry", "confirmed", "packed", "shipped", "delivered", "cancelled", "payment_failed"}
    if upd.status not in valid:
        raise HTTPException(status_code=400, detail="Invalid status")
    o = await db.orders.find_one({"order_id": order_id})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    await db.orders.update_one({"order_id": order_id},
                               {"$set": {"status": upd.status, "updated_at": iso(now_utc())},
                                "$push": {"history": {"status": upd.status, "at": iso(now_utc())}}})
    cust_email = o.get("customer_email") or (o.get("shipping_address") or {}).get("email")
    if cust_email:
        fire_email(cust_email, f"Order {order_id} update: {upd.status}",
                   _email_shell("Your order status changed", [
                       f"Order {order_id} is now: {upd.status.upper()}.",
                   ], accent="#3E7755"))
    if o.get("customer_id"):
        await push_notification(o["customer_id"], "Order update", f"Order {order_id} is now {upd.status}.", kind="info")
    return {"ok": True, "status": upd.status}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("shutdown")
async def shutdown():
    client.close()
