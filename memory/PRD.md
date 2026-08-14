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
- Backend server.py: auth (register/login/admin-login/me), profile update, payment mock (create-order/verify, idempotent), file upload + token-authenticated serving, paintings CRUD (create/list/get), notifications, artist stats, admin stats/artists/artist-detail/paintings/approve/reject/payments, Excel export (global + per-artist)
- Default admin seeded at startup (admin@artis.com / Admin@123)
- Frontend screens: Landing, Register, Login, Admin Login, Payment; Artist Dashboard (stats + FAB + recent), Upload (image picker w/ permissions), My Paintings (filter chips), Painting Detail, Notifications, Profile (editable + photo), Payment Details; Admin Dashboard, Artists (search+filter), Artist Detail (+per-artist export), Paintings (grid+filter), Painting Review (approve/reject modal), Payments (filter), Reports (Excel download/share)
- Editorial LIGHT design: serif display headings, terracotta accents, testIDs across interactive elements
- Backend tested: 30/30 pass (auth, payment, upload/serve, paintings, notifications, admin, RBAC, isolation, Excel)

## Backlog / Remaining
- P1: Real Razorpay integration (needs Key ID + Secret; replace mock verify with signature check + webhook)
- P1: Email notifications via Emergent Resend (playbook ready; needs owner email/from-name)
- P2: File endpoint owner/role hardening; validate painting image_path ownership on create
- P2: Registration-date filter on admin artists; painting-status filter on artist list export

## Next Tasks
- Offer real Razorpay + email notifications as next features on user request
