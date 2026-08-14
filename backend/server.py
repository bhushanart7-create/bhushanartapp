from fastapi import FastAPI, APIRouter, HTTPException, Depends, UploadFile, File, Query, Response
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
import os, uuid, logging, jwt, bcrypt, requests, io, mimetypes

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
    else:
        user = await db.artists.find_one({"user_id": user_id}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    user["role"] = role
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


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class PaintingCreate(BaseModel):
    title: str
    size: str
    medium: str
    year: int
    description: str
    asqa_number: str
    pickup_address: str
    image_path: str


class RejectRequest(BaseModel):
    reason: str


class PaymentVerifyRequest(BaseModel):
    order_id: str
    payment_id: Optional[str] = None


class ProfileUpdate(BaseModel):
    bio: Optional[str] = None
    pickup_address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pincode: Optional[str] = None
    profile_photo_path: Optional[str] = None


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
        await db.admins.insert_one({
            "user_id": str(uuid.uuid4()),
            "email": DEFAULT_ADMIN_EMAIL,
            "full_name": DEFAULT_ADMIN_NAME,
            "password_hash": hash_password(DEFAULT_ADMIN_PASSWORD),
            "created_at": iso(now_utc()),
        })
        logger.info(f"Seeded default admin: {DEFAULT_ADMIN_EMAIL}")

    await db.artists.create_index("email", unique=True)
    await db.admins.create_index("email", unique=True)


# ============ ROUTES ============

@api.get("/")
async def root():
    return {"app": "Artis", "fee": REGISTRATION_FEE}


# ---- File upload ----
@api.post("/upload")
async def upload_file(file: UploadFile = File(...), user=Depends(get_current)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only images are allowed")
    data = await file.read()
    if len(data) > 15 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 15MB)")
    ext = (file.filename or "img").rsplit(".", 1)[-1].lower() if "." in (file.filename or "") else "jpg"
    if ext not in ("jpg", "jpeg", "png", "webp", "heic"):
        ext = "jpg"
    path = f"{APP_NAME}/uploads/{user['user_id']}/{uuid.uuid4()}.{ext}"
    result = await run_in_threadpool(_put, path, data, file.content_type)
    await db.files.insert_one({
        "path": result["path"],
        "owner_id": user["user_id"],
        "content_type": file.content_type,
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


# ---- Artist auth ----
@api.post("/auth/register")
async def register(req: RegisterRequest):
    existing = await db.artists.find_one({"email": req.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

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
        "created_at": iso(now_utc()),
    }
    await db.artists.insert_one(doc)
    token = create_token(artist_id, "artist")
    doc.pop("password_hash", None)
    doc.pop("_id", None)
    doc["role"] = "artist"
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


@api.patch("/artist/profile")
async def update_profile(update: ProfileUpdate, user=Depends(require_artist)):
    upd = {k: v for k, v in update.model_dump().items() if v is not None}
    if upd:
        await db.artists.update_one({"user_id": user["user_id"]}, {"$set": upd})
    doc = await db.artists.find_one({"user_id": user["user_id"]}, {"_id": 0, "password_hash": 0})
    doc["role"] = "artist"
    return doc


# ---- Payment (mock Razorpay) ----
@api.post("/payment/create-order")
async def create_order(user=Depends(require_artist)):
    order_id = f"order_{uuid.uuid4().hex[:16]}"
    doc = {
        "order_id": order_id,
        "artist_id": user["user_id"],
        "amount": REGISTRATION_FEE,
        "currency": "INR",
        "status": "created",
        "created_at": iso(now_utc()),
    }
    await db.payments.insert_one(doc)
    doc.pop("_id", None)
    return {"order_id": order_id, "amount": REGISTRATION_FEE, "currency": "INR", "key": "rzp_test_mock"}


@api.post("/payment/verify")
async def verify_payment(req: PaymentVerifyRequest, user=Depends(require_artist)):
    payment = await db.payments.find_one({"order_id": req.order_id, "artist_id": user["user_id"]})
    if not payment:
        raise HTTPException(status_code=404, detail="Order not found")

    # Idempotent: if already paid, return existing result without re-notifying
    if payment.get("status") == "success":
        return {"status": "success", "payment_id": payment.get("payment_id"), "order_id": req.order_id}

    # MOCK verification (in real Razorpay integration, verify signature with secret key)
    payment_id = req.payment_id or f"pay_{uuid.uuid4().hex[:16]}"
    await db.payments.update_one(
        {"order_id": req.order_id},
        {"$set": {
            "status": "success",
            "payment_id": payment_id,
            "paid_at": iso(now_utc()),
        }},
    )
    await db.artists.update_one(
        {"user_id": user["user_id"]},
        {"$set": {"payment_status": "paid", "is_active": True, "payment_id": payment_id, "order_id": req.order_id, "amount_paid": REGISTRATION_FEE}},
    )

    await push_notification(user["user_id"], "Payment successful",
                            f"Your ₹{REGISTRATION_FEE} registration payment was received. Your account is now active.",
                            kind="success")
    return {"status": "success", "payment_id": payment_id, "order_id": req.order_id}


@api.get("/payment/status")
async def payment_status(user=Depends(require_artist)):
    payments = await db.payments.find({"artist_id": user["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)
    return {"payment_status": user.get("payment_status", "pending"), "is_active": user.get("is_active", False), "payments": payments}


# ---- Paintings ----
@api.post("/paintings")
async def create_painting(p: PaintingCreate, user=Depends(require_artist)):
    if not user.get("is_active"):
        raise HTTPException(status_code=402, detail="Payment required before uploading paintings")
    doc = {
        "painting_id": str(uuid.uuid4()),
        "artist_id": user["user_id"],
        "artist_name": user["full_name"],
        "title": p.title,
        "size": p.size,
        "medium": p.medium,
        "year": p.year,
        "description": p.description,
        "asqa_number": p.asqa_number,
        "pickup_address": p.pickup_address,
        "image_path": p.image_path,
        "status": "pending",
        "rejection_reason": None,
        "created_at": iso(now_utc()),
    }
    await db.paintings.insert_one(doc)
    doc.pop("_id", None)
    await push_notification(user["user_id"], "Painting submitted",
                            f'Your painting "{p.title}" has been submitted for review.',
                            kind="info")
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


# ---- Artist Dashboard Stats ----
@api.get("/artist/stats")
async def artist_stats(user=Depends(require_artist)):
    artist_id = user["user_id"]
    total = await db.paintings.count_documents({"artist_id": artist_id})
    approved = await db.paintings.count_documents({"artist_id": artist_id, "status": "approved"})
    pending = await db.paintings.count_documents({"artist_id": artist_id, "status": "pending"})
    rejected = await db.paintings.count_documents({"artist_id": artist_id, "status": "rejected"})
    unread = await db.notifications.count_documents({"artist_id": artist_id, "read": False})
    return {"total": total, "approved": approved, "pending": pending, "rejected": rejected, "unread_notifications": unread}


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
    return {
        "total_artists": total_artists,
        "paid_registrations": paid,
        "pending_payments": pending_pay,
        "total_paintings": total_p,
        "pending_paintings": pending_p,
        "approved_paintings": approved_p,
        "rejected_paintings": rejected_p,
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
    await db.paintings.update_one(
        {"painting_id": painting_id},
        {"$set": {"status": "approved", "rejection_reason": None, "reviewed_at": iso(now_utc())}},
    )
    await push_notification(p["artist_id"], "Painting approved",
                            f'Your painting "{p["title"]}" has been approved by the admin.',
                            kind="success")
    return {"ok": True}


@api.post("/admin/paintings/{painting_id}/reject")
async def reject_painting(painting_id: str, req: RejectRequest, _=Depends(require_admin)):
    p = await db.paintings.find_one({"painting_id": painting_id})
    if not p:
        raise HTTPException(status_code=404, detail="Not found")
    await db.paintings.update_one(
        {"painting_id": painting_id},
        {"$set": {"status": "rejected", "rejection_reason": req.reason, "reviewed_at": iso(now_utc())}},
    )
    await push_notification(p["artist_id"], "Painting rejected",
                            f'Your painting "{p["title"]}" was rejected. Reason: {req.reason}',
                            kind="error")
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


# ---- Excel export ----
def _build_excel(artists, paintings_by_artist, payments_by_artist) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Artists & Paintings"
    headers = [
        "Artist Name", "Email", "Mobile", "Pickup Address", "City", "State", "Pincode",
        "Registration Date", "Payment Status", "Payment ID", "Order ID", "Amount",
        "Painting Title", "Painting Size", "Medium", "Year", "Description",
        "A.S.Q.A. Number", "Painting Status", "Rejection Reason", "Painting Submission Date",
    ]
    ws.append(headers)
    for a in artists:
        paintings = paintings_by_artist.get(a["user_id"], [])
        pay = (payments_by_artist.get(a["user_id"]) or {})
        base = [
            a.get("full_name", ""),
            a.get("email", ""),
            a.get("mobile", ""),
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
            ws.append(base + ["", "", "", "", "", "", "", "", ""])
        else:
            for p in paintings:
                ws.append(base + [
                    p.get("title", ""), p.get("size", ""), p.get("medium", ""),
                    p.get("year", ""), p.get("description", ""), p.get("asqa_number", ""),
                    p.get("status", ""), p.get("rejection_reason") or "",
                    p.get("created_at", ""),
                ])

    for i, _h in enumerate(headers, start=1):
        ws.column_dimensions[chr(64 + i) if i <= 26 else "A"].width = 18

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


@api.get("/admin/export")
async def export_excel(artist_id: Optional[str] = None, _=Depends(require_admin)):
    q_artist = {"user_id": artist_id} if artist_id else {}
    artists = await db.artists.find(q_artist, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(5000)

    paintings_by_artist: dict = {}
    payments_by_artist: dict = {}
    for a in artists:
        aid = a["user_id"]
        paintings_by_artist[aid] = await db.paintings.find({"artist_id": aid}, {"_id": 0}).to_list(1000)
        pay = await db.payments.find_one({"artist_id": aid, "status": "success"}, {"_id": 0}, sort=[("created_at", -1)])
        payments_by_artist[aid] = pay

    data = await run_in_threadpool(_build_excel, artists, paintings_by_artist, payments_by_artist)
    fname = f"artis_report_{now_utc().strftime('%Y%m%d_%H%M%S')}.xlsx"
    return StreamingResponse(io.BytesIO(data),
                             media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{fname}"'})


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
