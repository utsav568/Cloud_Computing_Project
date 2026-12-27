# CampusDrive — Automated Testing & Verification Report

**College:** ABES Engineering College, Ghaziabad  
**Subject:** Fundamental Cloud Computing (25VA302)  
**Problem Number:** 3 — CampusDrive: Multi-Tenant SaaS File Vault

---

## 1. Automated Backend Integration Tests

- **Command Executed:** `npm --prefix backend test` (`node --test tests/*.test.js`)
- **Test Harness:** Real Express app (`createApp()`), real middleware, validation, multer memoryStorage, per-tenant mutex (`withTenantLock`), SHA-256 deduplication, and reference-counted storage deletion tested against an in-memory Supabase Auth/PostgreSQL/Storage adapter.
- **Result:** **17 passed, 0 failed, 0 skipped** (duration: `950.8 ms`)

| # | Test Case | Status | Verified Result |
| --- | --- | --- | --- |
| 1 | `GET /health` returns `status`, `roll_no`, `problem=3`, `commit` | PASS | HTTP 200, DB & storage connected |
| 2 | `GET /api/config` exposes exact system parameters | PASS | `15728640` bytes, `10` min, `3` versions, PDF/PNG/JPG/DOCX |
| 3 | Signup and login (Owner, Member, Outsider) | PASS | JWT issued, profile created |
| 4 | Unauthorized API access without token | PASS | HTTP 401 |
| 5 | Tenant creation assigns `owner` & unique invite code | PASS | HTTP 201, `XXXX-XXXX` invite code, 15 MB quota |
| 6 | Join workspace via invitation code | PASS | HTTP 200, `member` role assigned |
| 7 | Valid PDF upload to cloud storage (no local disk) | PASS | HTTP 201, object saved in memory-backed Storage double |
| 8 | Invalid file type rejection (`.exe`) | PASS | HTTP 400 |
| 9 | File versioning keeps max 3 & auto-deletes oldest | PASS | v1 evicted on v4 upload; versions `[4, 3, 2]`; 3 storage objects |
| 10 | RBAC (Member vs Owner) | PASS | Member restore/delete return 403; Owner restore returns 200 |
| 11 | Bonus: SHA-256 deduplication (same tenant) | PASS | `X-Deduplicated: true`, 0 extra storage used, savings tracked |
| 12 | Strict tenant isolation | PASS | Outsider gets 403/404 on Tenant A usage, files, details, logs |
| 13 | 10-minute expiring share links | PASS | Valid -> 200, invalid -> 404, expired -> 410 Gone |
| 14 | 15 MB quota overflow + concurrent race uploads | PASS | Overflow -> 413 with exact byte numbers; 2×4 MB into 5 MB -> `[201, 413]` |
| 15 | File deletion frees storage immediately | PASS | Storage reduced immediately from 14 MB to 4 MB |
| 16 | Optional AI PDF analysis fallback | PASS | Returns summary, tags, and keywords without API key |
| 17 | Activity logs & 14-day analytics | PASS | All events recorded (`Tenant Created`, `Member Joined`, `Upload`, `Download`, `Share`, `Restore`); real analytics returned |

---

## 2. Frontend Production Build Verification

- **Command Executed:** `npm --prefix frontend run build` (`vite build`)
- **Result:** **Build succeeded cleanly (0 errors)**
  - `dist/index.html` — `0.70 kB`
  - `dist/assets/index-DQamdSZt.css` — `36.29 kB`
  - `dist/assets/index-D53rUdNj.js` — `811.53 kB`
  - Verified all 15 React Router pages, Tailwind CSS v3, Lucide icons, and Recharts bundle cleanly.

---

## 3. Manual / Live Cloud Tests Pending Credentials

The following tests **have not been executed yet** because real Supabase, Render, and Vercel credentials are not populated in `.env`:

- Live Supabase Auth signup/login/logout against a real Supabase project.
- Live PostgreSQL migration execution (`database/migrations/001_campusdrive_schema.sql`) and RLS policy verification.
- Live private bucket (`campusdrive`) object upload, download, preview, and deletion.
- Live Render restart persistence check (upload file → restart Render service → verify file survives).
- Live Vercel ↔ Render CORS & production HTTPS verification.

*Do not mark these complete until real credentials are configured and verified.*
