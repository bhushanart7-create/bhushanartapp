# Bhushan Art — Google Play Go-Live Package

This document contains everything you need to publish **Bhushan Art** to the Google Play Store.

---

## 1. Is the app ready?
**Technically yes** — the app is a complete Expo/React Native Android app with:
- Live Razorpay ₹499 payments (Payment Links) + server-side verification
- Artist registration, painting submission (10 images + 2 videos, full catalog fields), approval workflow
- Admin console, support chat/tickets, Excel reports
- In-app **Privacy Policy**, **Terms**, **About/Contact**, and **Account Deletion** (all required by Google)
- Branding: Bhushan Art logo as app icon, adaptive icon, splash

**What is still needed from Bhushan Art (you):** see Section 6 "Your To-Do List".

---

## 2. App Identity (already configured in app.json)
- **App name:** Bhushan Art
- **Android package name:** `com.emergent.paintsubmit.vk3tf1`
  - ⚠️ This is permanent once published. If you want a branded id like `com.bhushanart.app`, tell me BEFORE first publish and I'll change it.
- **Version:** 1.0.0 (versionCode is managed automatically by the build)

## 3. Graphic Assets
| Asset | Requirement | Status / Location |
|---|---|---|
| App icon | 512×512 PNG | Generated from your logo: `/app/frontend/assets/images/icon.png` (1024²) |
| Adaptive icon | 1024×1024 | `/app/frontend/assets/images/adaptive-icon.png` |
| Feature graphic | 1024×500 PNG (required by Play) | **You need to create this** — a banner with your logo + "Register. Submit. Get Discovered." I can generate one if you want. |
| Phone screenshots | 2–8, min 1080px | Capture on your phone via Expo Go (Landing, Dashboard, Submit Painting, My Paintings, Admin). Sample admin dashboard already captured during build. |
| Logo | — | `/app/frontend/assets/images/bhushan-logo.png` |

## 4. Store Listing Content (copy–paste ready)
**App name:** Bhushan Art

**Short description (≤80 chars):**
> Register as an artist, submit paintings, track approvals — all in one place.

**Full description:**
> Bhushan Art is the simplest way for artists to register, showcase and submit their paintings for review.
>
> • Create your artist profile in minutes
> • Complete a secure one-time ₹499 registration via Razorpay
> • Upload paintings with images, videos and full details (size, medium, price, HSN and more)
> • Track each submission as Pending, Approved or Rejected
> • Get instant in-app and email notifications on every update
> • Raise questions any time through in-app support chat
>
> For our team, Bhushan Art includes a powerful admin console to review submissions, manage artists and payments, and export catalog reports.
>
> Register today and let your art be discovered.

**Category:** Art & Design (Apps)
**Content rating:** Everyone (contains a payment; no objectionable content)
**Contact email:** bhushanart7@gmail.com
**Privacy Policy URL:** host `/app/store-assets/privacy-policy.html` (see Section 5)

## 5. Privacy Policy (REQUIRED by Google)
- The full policy is available **in-app** (Profile → Privacy Policy) and as a hostable file at `/app/store-assets/privacy-policy.html`.
- Google requires a **public URL**. Options:
  1. Host it at `https://www.bhushanart.com/privacy` (recommended, matches your brand), or
  2. Any free host (GitHub Pages, Google Sites, Netlify) and paste that URL into the Play listing.

## 6. Data Safety form (Play Console) — answers
- Collects: Name, Email, Phone, Address, Photos/Videos, Payment info (Razorpay), App activity (support messages).
- Data is encrypted in transit: **Yes**
- Users can request deletion: **Yes** (in-app: Profile → Delete my account; or email bhushanart7@gmail.com)
- Data shared with third parties: only payment processor (Razorpay) & infra providers, not sold.

## 7. Your To-Do List (from Bhushan Art)
1. **Razorpay:** ensure your Razorpay account is fully KYC-activated for live payments (you already provided live keys).
2. **Privacy Policy URL:** host the provided policy and note the URL.
3. **Feature graphic (1024×500):** create or ask me to generate one.
4. **Phone screenshots:** capture 3–5 from your device.
5. **Google Play Developer account:** one-time US $25 registration at play.google.com/console.
6. **Decide the package name** (keep default or request a branded one before first publish).
7. (Optional) Business/legal entity name & address for the Terms if you want them added.

## 8. How to actually build & submit
Use Emergent's **Publish** button (top-right) → Deploy → Generate Android build. Emergent manages the Expo/EAS build and signing — you don't need your own Expo account. See the support note in the chat for exact steps.
