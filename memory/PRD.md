# Artis — Artist Registration & Painting Submission Platform (PRD)

## Original Problem Statement
Mobile app for artists to register, pay a ₹499 registration fee (Razorpay), upload paintings, and track approval status. Secure Admin Dashboard to manage artists, payments, paintings, approvals, and generate Excel reports. Minimalistic, professional, accessible design.

## Stack / Architecture
- Frontend: React Native (Expo SDK 54), expo-router (stack navigation), expo-image, expo-image-picker, expo-file-system, expo-sharing
- Backend: FastAPI (all routes under /api), Motor/MongoDB
- Auth: JWT + bcrypt, role-based (artist / admin), token in secure storage (`artis_auth_token`)
- Storage: Emergent Managed Object Storage (profile photos + painting images)
- Excel: openpyxl (.xlsx generated on backend, shared/downloaded on client)
- Payment: Razorpay MOCKED (auto-verify on backend); structured for real keys later

## User Personas
- **Artist**: registers, pays ₹499, uploads artworks, tracks Pending/Approved/Rejected status, reads notifications.
- **Admin**: reviews artists/payments/paintings, approves/rejects with reason, exports Excel reports.

## Core Requirements (static)
- Registration with full profile + one-time ₹499 fee, backend-verified activation
- Painting upload with full metadata + image; Pending → Approved/Rejected workflow
- In-app notifications on payment, submission, approval, rejection (with reason)
- Separate secure admin login; admin stats, artist mgmt (search/filter), payment mgmt, approve/reject, Excel export
- Role-based access control, artist data isolation

## Implemented (2026-08-14)
### Iteration 1 — MVP
- Full backend + all artist/admin screens, JWT+bcrypt auth, Emergent Object Storage, Excel export. Backend 30/30 tests pass.

### Iteration 2 — Real Razorpay + Email + Branding
- **Real Razorpay (LIVE keys)**: create-order uses Razorpay Orders API (₹499 = 49900 paise); WebView checkout page served by backend (`/api/payment/checkout`); `/api/payment/verify` verifies HMAC signature + confirms payment server-to-server + atomic activation (idempotent). Frontend uses react-native-webview modal for checkout.
- **Email notifications (Emergent Resend)**: brand "Bhushan Art", reply-to bhushanart7@gmail.com. Sends on payment success, painting submitted, approved, rejected.
- **Branding**: BHUSHAN ART logo on landing + payment; app icon, adaptive icon, splash, favicon generated from logo. App name "Bhushan Art"; light UI theme.
- Backend 35/35 tests pass. Note: Razorpay success path only testable with a real UPI/card transaction in a device build.

## Backlog / Remaining
- P1: Real Razorpay integration (needs Key ID + Secret; replace mock verify with signature check + webhook)
- P1: Email notifications via Emergent Resend (playbook ready; needs owner email/from-name)
- P2: File endpoint owner/role hardening; validate painting image_path ownership on create
- P2: Registration-date filter on admin artists; painting-status filter on artist list export

## Next Tasks (Phase 2 — full marketplace)
- Customer accounts/guest checkout, public catalog with search+filter, product detail, cart, wishlist, reviews, coupons, COD + Razorpay checkout, orders + tracking, Shiprocket (needs credentials), WhatsApp inquiry, artist multi-photo profile. Sale price = artist amount + 30%. Approved paintings go live for purchase.

### Iteration 8 — Phase 1 marketplace groundwork (2026-08-14)
- Admin email → **admin@bhushanart.com** (auto-migrates legacy admin@artis.com at startup).
- **Custom registration amount** chosen by artist (min ₹1, default 499); Razorpay Payment Link uses it.
- **Selling consent**: registration requires "agree to sell + 30% commission" checkbox (400 if not agreed); stores agree_to_sell + commission_percent=30; sends consent + welcome + admin-alert emails (fire-and-forget).
- **Forgot/Reset password**: /auth/forgot-password (6-digit emailed code, no enumeration, 10-min TTL) + /auth/reset-password (single-use, max 5 attempts). Frontend 2-step screen linked from Login.
- **Admin manage artists**: PATCH (edit) + DELETE (full purge) with confirm UI on artist detail.
- Register emails made fire-and-forget to avoid 502 under email throttling.
- Backend verified: 150/150 tests pass.

## Historical
- Offer feature-graphic generation + branded package name as next items on user request

### Iteration 7 — Play Store readiness: legal screens + account deletion (2026-08-14)
- Added Google-Play-required compliance:
  - `DELETE /api/artist/account` — permanently purges the artist's account, paintings, notifications, tickets, payments and file metadata (+ best-effort object-storage delete + admin email). Verified 18/18 (auth 401, admin blocked 403, full purge, caller-only isolation, JWT invalidated).
  - In-app **Privacy Policy**, **Terms of Service**, **About & Contact** screens (`/app/legal/*`), linked from artist Profile and the landing footer.
  - **Delete my account** action in Profile with confirmation modal.
- Store assets prepared in `/app/store-assets/`: `privacy-policy.html` (hostable) and `GO_LIVE_CHECKLIST.md` (identity, listing copy, data-safety answers, to-do list).
- Icons/splash already generated from the Bhushan Art logo. App name = "Bhushan Art"; package `com.emergent.paintsubmit.vk3tf1`.
- Deployment: user publishes via Emergent "Publish" → Deploy → Generate Android build (Emergent-managed Expo/EAS).

### Iteration 6 — Admin alerts + Support Ticket/Chat system (2026-08-14)
- Admin (OWNER_EMAIL = bhushanart7@gmail.com) now gets an email on **new artist registration** and on **payment received**.
- **Support ticket / chat system** (artist ↔ admin):
  - `POST /api/tickets` (artist) create query (subject + message) → confirmation email to artist + alert email to admin.
  - `GET /api/tickets` (artist own), `GET /api/tickets/{id}` (artist/admin), `POST /api/tickets/{id}/reply` (artist or admin — role auto-detected; admin reply → artist in-app notification + email; artist reply → admin email), `POST /api/tickets/{id}/close`.
  - `GET /api/admin/tickets?status=` list all with filter. Ticket statuses: open / answered / closed.
  - `GET /api/admin/export/tickets` → Excel of all tickets + full message history.
- Admin stats now include open_tickets + unanswered_tickets; artist stats include open_tickets.
- Frontend: shared `TicketChat` chat UI (bubbles, reply input, close), artist Support list + New Query modal, admin Tickets list + reply, dashboard entry points (artist "Support" quick action; admin "Support Tickets" nav card with unanswered badge + "Open Tickets" stat), tickets export card in Reports.

### Iteration 5 — Full catalog fields at upload + registration email (2026-08-14)
- Painting upload now captures the full marketplace catalog dataset: up to 10 images + 2 videos, Sku Id, Selling Price, MRP, Cost Price, Quantity, Packaging L/B/H (cm), Weight (kg), GST %, Product Type, Size Type, Colour, HSN Code, Return/Exchange Condition, Size Chart, Description.
- `PaintingCreate` model + create_painting store all fields (extra_image_paths, video_paths + catalog fields). `/upload` now accepts video/* (≤60MB) in addition to image/* (≤15MB).
- Catalog export + "Image & Video URLs" sheet now populate Image 1–10 and Video 1–2 from real uploaded media, and all pricing/packaging/product columns from the captured data.
- Emails: added a **welcome email on registration** (in addition to existing payment-success, submission, approval, rejection emails). All from brand "Bhushan Art", reply-to bhushanart7@gmail.com.
- Upload form redesigned into sections (Images, Videos, Painting Details, Pricing, Packaging, Other) with multi-select image picker + video picker and permission handling.

### Iteration 4 — Fix Razorpay web-domain error via Payment Links (2026-08-14)
- BUG: Razorpay LIVE payments failed with "web domain paint-submit.preview.emergentagent.com not registered" because the WebView web-checkout was served from a non-whitelisted domain.
- FIX: switched to **Razorpay Payment Links** — the checkout page is hosted on Razorpay's own domain (rzp.io/razorpay.com), so no customer-domain whitelisting is required. Works identically in Expo Go, web, and Play Store builds.
  - `POST /api/payment/create-link?public_base=` creates a Razorpay payment link (₹499 = 49900 paise) with customer prefill + callback_url; reuses an existing unpaid link; auto-detects if already paid.
  - `GET /api/payment/link-status` authoritatively checks status with Razorpay server-side and activates the artist (idempotent) → notification + confirmation email.
  - `GET /api/payment/link-callback` verifies the Razorpay payment-link HMAC signature, activates, and returns an HTML page that postMessages success to the WebView.
  - Frontend opens the `short_url` (rzp.io) in a WebView and polls `link-status` every 4s; on paid → dashboard.
- Legacy `/payment/create-order`, `/payment/checkout`, `/payment/verify` retained but the app now uses Payment Links.
- NOTE for user: native Razorpay SDK was intentionally NOT added — it lacks stable New Architecture support (Expo SDK 54 forces new arch via Reanimated 4), so it would risk breaking the EAS build. Payment Links is the robust, build-safe solution.

### Iteration 3 — Downloadable Excel image/video URLs + Marketplace Catalog (2026-08-14)
- FIX (user bug): painting/artist image URLs in Excel were behind auth and not downloadable.
  - Added public HMAC-signed file endpoint `GET /api/public/file/{path}?sig=` (no login needed; `&download=1` forces download; 403 bad sig, 404 unknown).
  - Signature = HMAC-SHA256(JWT_SECRET, "file:"+path).
- Complete Report now includes clickable **Artist Photo URL** + **Painting Image URL** (HYPERLINK) columns and a second **Image & Video URLs** sheet with direct download links.
- New **Marketplace Catalog** export `GET /api/admin/export/catalog` with the exact 30-column format requested (Sku Id, Selling Price, MRP, Cost Price, Quantity, Packaging L/B/H, Weight, GST %, Image 1-10 url, Video 1-2, Product Type, Size Type, Size, Colour, Description, Return/Exchange Condition, Size Chart, HSN Code). Image 1 url = public painting URL; Product Type=Painting; Size & Description populated; Sku Id = A.S.Q.A. number.
- Export endpoints take `public_base` (frontend passes EXPO_PUBLIC_BACKEND_URL) so embedded URLs use the public host, not the internal cluster host. Verified end-to-end: external no-auth GET returns 200 image. Backend 18/18 targeted tests pass.
- KNOWN GAPS (offer next): painting videos not captured yet (Video columns blank); marketplace fields price/MRP/cost/quantity/packaging/GST/colour/HSN/size-chart not collected yet (columns present but blank) — need to extend the painting upload form + model to fill them.

---
## PHASE A — Catalog & Discovery (COMPLETED)
Marketplace upgrade built on top of existing app (no rebuild, no data loss).

- **A.S.Q.A. Number removed** from models, POST /paintings, Excel/catalog exports, all frontend forms/detail screens; startup migration `$unset asqa_number` purges legacy DB records (verified 0 remaining). SKU now auto-generated `BA-XXXXXXXX` when blank.
- **Categories / Subcategories / Collections**: Mongo collections `categories`, `subcategories`, `collections_`. Full admin CRUD (`/api/admin/categories|subcategories|collections`, PATCH, safe soft-delete when in use). Collections have add/remove painting endpoints. Starter categories auto-seeded (Abstract, Portrait, Landscape, Modern, Religious/Spiritual, Nature + subcategories).
- **Server-side pricing engine** (`compute_pricing`, Decimal): `customer_price = artist_price × 1.30`. `selling_price` field = artist price. Stores artist_price, markup_percentage=30, markup_amount, customer_price. Client-supplied customer_price/artist_price are IGNORED on POST /paintings and PATCH /admin/paintings/{id}. Verified 1000→1300, 10000→13000, 50000→65000, 100000→130000; manipulation blocked.
- **Auto-publish**: admin approve + is_available + quantity>0 ⇒ is_published=true ⇒ live in public marketplace. Reject/pending/draft/not-for-sale/sold never publicly listed. Artist cannot set is_published (not a PaintingCreate field).
- **Public (no-login) APIs**: `/api/public/categories`, `/collections`, `/marketplace` (search q, filters category/subcategory/artist/medium/art_style/price range/availability, sort newest|price_low|price_high|popularity, pagination), `/paintings/{id}` (price breakdown, category/subcat/collection names, artist mini-profile, more_by_artist, increments view_count), `/artists/{id}` (safe fields only — no password/pickup/bank/KYC). Public image URLs signed via `public_base` query param. Marketplace listing requires customer_price>0.
- **Frontend screens**: `/marketplace` (search + sort chips + filter bottom-sheet + 2-col grid + load-more), `/painting/[id]` (swipe gallery, price breakdown card, details, artist card, more-by-artist, WhatsApp Enquire +91 93725 31533), `/artist-profile/[id]` (cover/avatar, bio, socials, artworks grid), admin `/admin/categories` (3 tabs CRUD), upload form (Category+Subcategory dependent dropdowns, Available toggle, "Your Price" + live +30% preview, ASQA removed, Story/Art Style added). "Browse Art" button on landing.
- Reusable: `Dropdown`, `formatINR` in components.tsx; `PaintingCard` in src.
- **Tested**: testing_agent iteration_10 — backend 29/31 → both minor legacy-data issues then fixed. No auth/RBAC leaks, no 5xx.
- **Phase B NOT started** (cart/checkout/wishlist/reviews/Shiprocket) — awaiting user go-ahead.

---
## PHASE B — Customer Shopping / E-commerce Website (COMPLETED)
Customer storefront available on BOTH web (browser) and app (Expo) from the same backend — full data sync with the Admin app.

- **Customer accounts + guest checkout**: `/api/customer/register|login|me` (JWT, role "customer", bcrypt). Frontend stores customer token separately (`ba_customer_token`) so it never clashes with artist/admin sessions. Guest checkout works with no login.
- **Cart** (client-side, AsyncStorage-persisted via `src/shop.tsx` ShopProvider) + **Wishlist** (server-side, login required): `/api/customer/wishlist` GET/POST/DELETE.
- **Checkout** with 3 methods: **Razorpay** (Orders API + Checkout; web uses checkout.js, native uses WebView `/api/orders/checkout`; verify via `/api/orders/verify` with signature + server-to-server payment check), **Cash on Delivery**, **WhatsApp order** (+91 93725 31533). Free shipping (₹0); delivery address collected. Server reprices every order from `painting.customer_price` (client cannot set price). Stock decrements on COD create / Razorpay verify; qty→0 sets is_available false (prevents overselling; 409 on out-of-stock).
- **Orders**: `/api/orders` (my orders), `/api/orders/{id}` (detail + tracking timeline confirmed→packed→shipped→delivered). Admin manage: `/api/admin/orders` (+status filter), PATCH status → emails + notifies customer.
- **Customer support tickets** reuse existing ticket+chat system (`owner_type:"customer"`): `/api/customer/tickets` + shared `/api/tickets/{id}`, `/reply`, `/close`; admin replies from the app; email alerts to admin@bhushanart.com.
- **Storefront pages** (web+app): `/shop` (Home: hero, category chips, featured artworks, trust badges), `/marketplace` (Paintings), `/categories` (with expandable subcategory submenu), `/artists`, `/artist-profile/[id]`, `/painting/[id]` (Add to Cart / Buy Now / Wishlist / WhatsApp), `/cart`, `/checkout`, `/wishlist`, `/orders`, `/order/[id]`, `/contact` (WhatsApp +91 93725 31533, admin@bhushanart.com, bhushanart7@gmail.com), `/support-shop`, `/shop-login`. Shared `ShopHeader` nav (Home/Paintings/Categories/Artists/Contact/Support + cart badge/wishlist/account).
- Reusable: `ShopProvider`/`useShop` (src/shop.tsx), `ShopHeader`, `OrderStatusBadge`, `capi()` customer-authed API client.
- **Tested**: testing_agent iteration_11 — backend 26/26 pass, frontend all flows verified. Razorpay uses LIVE keys (no real payment in tests; order creation + signature rejection verified).
- **Phase C NOT started** (Shiprocket shipping, reviews/ratings) — awaiting user go-ahead.
