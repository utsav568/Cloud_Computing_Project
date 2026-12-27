# CampusDrive — Multi-Tenant SaaS File Vault

## 1. Project Overview

- **Project Name:** CampusDrive – Multi-Tenant SaaS File Vault
- **Student Name:** Utsav Singh
- **Roll Number:** 2500320101269
- **College:** ABES Engineering College, Ghaziabad
- **Subject:** Fundamental Cloud Computing (25VA302)
- **Problem Chosen:** Problem 3 — CampusDrive: Multi-Tenant SaaS File Vault
- **Summary (13 words):** Multi-tenant cloud file vault with quotas, versioning, expiring share links, deduplication, and analytics.

---

## 2. System Parameters

All strict system parameters live in a **single central configuration file**: [`backend/src/config/systemConfig.js`](backend/src/config/systemConfig.js) (exposed read-only to the frontend via `GET /api/config`).

| Parameter | Value | Enforcement Location |
| --- | --- | --- |
| Tenant storage quota | **15 MB** (`15,728,640` bytes) | `TENANT_QUOTA_BYTES` (counts unique objects across all versions; rejects overflow with HTTP `413` and exact byte counts) |
| Share-link expiry | **10 minutes** (`600,000` ms) | `SHARE_LINK_TTL_MS` (returns HTTP `410 Gone` on expiry/revoke, `404` on invalid) |
| Maximum file versions | **3 versions** | `MAX_FILE_VERSIONS` (oldest versions auto-deleted from DB & Storage on 4th upload) |
| Allowed formats | **PDF, PNG, JPG, DOCX** only | `ALLOWED_FILE_TYPES` (all others rejected on backend with HTTP `400`) |
| Supported roles | **OWNER, MEMBER** | `TENANT_ROLES` (creator automatically becomes `owner`) |
| Tracked activities | **Tenant Created, Member Joined, Upload, Download, Share, Restore, Delete** | `ACTIVITY_ACTIONS` (stored in `activity_logs` with tenant, user, and timestamp) |

---

## 3. Technical Architecture

![CampusDrive Architecture Diagram](docs/architecture.png)

- **Architecture Diagram (PNG):** [`docs/architecture.png`](docs/architecture.png) (also [`docs/architecture-diagram.png`](docs/architecture-diagram.png))
- **PDF Diagram:** [`docs/architecture-diagram.pdf`](docs/architecture-diagram.pdf)
- **Editable Source:** [`docs/architecture-diagram.html`](docs/architecture-diagram.html)

```text
USER
 |
 v
REACT + TAILWIND FRONTEND — VERCEL
 |
 v
NODE.JS + EXPRESS BACKEND — RENDER
 |
 +---- SUPABASE AUTHENTICATION (JWT)
 +---- SUPABASE POSTGRESQL (8 Tables + RLS)
 +---- SUPABASE OBJECT STORAGE (Private 'campusdrive' bucket)
 +---- TENANT ISOLATION & RBAC
 +---- SHA-256 DEDUPLICATION & 15 MB QUOTA MUTEX
 +---- 3-VERSION HISTORY & AUTO-EVICTION
 +---- 10-MINUTE SHARE LINK VALIDATION
 +---- ACTIVITY LOGGING & ANALYTICS
```

| Layer | Technology | Hosting Platform | Service Model | Deployment Model |
| --- | --- | --- | --- | --- |
| **Frontend** | React, Vite, Tailwind CSS, React Router, Lucide, Recharts | Vercel (Free Hobby) | **PaaS** (Static Hosting / Edge CDN) | Public Cloud |
| **Backend** | Node.js, Express.js, Helmet, Rate Limit, Multer (memoryStorage) | Render (Free Web Service) | **PaaS** (Managed Container Runtime) | Public Cloud |
| **Authentication** | Supabase Auth (JWT) | Supabase (Free Tier) | **BaaS / IDaaS** | Public Cloud |
| **Database** | Supabase PostgreSQL (8 tables + RLS) | Supabase (Free Tier) | **DBaaS** | Public Cloud |
| **Object Storage** | Supabase Storage (`campusdrive`, `public = false`) | Supabase (Free Tier) | **BaaS / Object Storage** | Public Cloud |
| **Version Control** | Git + GitHub | GitHub (Free Public Repo) | **SaaS** | Public Cloud |

### Key Architecture Highlights
- **Zero local disk storage:** Files stream briefly through RAM (`multer.memoryStorage()`) directly into private Supabase Object Storage. All data survives Render restarts and redeployments.
- **Strict Tenant Isolation:** JWT auth + backend `tenant_members` verification + PostgreSQL RLS + tenant-scoped queries.
- **Concurrency-safe Quota:** Per-tenant async mutex (`withTenantLock`) prevents simultaneous uploads from bypassing the 15 MB quota.
- **Bonus Features Implemented:**
  1. **SHA-256 File Deduplication** (tenant-scoped, reference-counted safe deletion).
  2. **Storage Analytics** (interactive Recharts charts from live DB queries).
  3. **In-browser File Preview** (PDF, PNG, JPG via authenticated blob streams).
  4. **Optional AI PDF Assistant** (auto tags, keywords, summary; optional free Hugging Face API with local fallback).

---

## 4. Proof of Zero Cost

All services use **approved free tiers only**:
- **Vercel Hobby (Free)** — no credit card required.
- **Render Free Web Service** — no credit card required.
- **Supabase Free Tier** (500 MB PostgreSQL, 1 GB Object Storage, 50k MAU Auth) — no credit card required.
- **GitHub Free** — no credit card required.
- **Zero-Cost Confirmation:** No credit/debit card entered, no paid plans, no personal AWS/GCP/DigitalOcean accounts, and no paid APIs.

---

## 5. Scaling to 800 Users

1. **What Happens:** Vercel Edge CDN handles 800+ static users easily. The single Render Free Express container (512 MB RAM / 0.1 CPU) becomes the **first bottleneck** because concurrent uploads pass through RAM before streaming to Object Storage.
2. **What Fails First:** Backend memory pressure / request queueing during simultaneous large uploads, followed by PostgreSQL connection pool limits.
3. **How Elasticity Handles It:**
   - Horizontal scaling of stateless Express instances behind a load balancer.
   - Pre-signed direct upload/download URLs bypassing backend RAM.
   - PgBouncer / Supavisor transaction connection pooling in front of PostgreSQL.
   - Short-lived caching of tenant usage statistics and scheduled cleanup of expired share links.

---

## 6. Setup and API

### Local Setup

1. **Database & Storage (Supabase):**
   - Create a free Supabase project → **SQL Editor → New query**.
   - Run [`database/migrations/001_campusdrive_schema.sql`](database/migrations/001_campusdrive_schema.sql) (creates all 8 tables, indexes, RLS policies, and the private `campusdrive` bucket).

2. **Backend:**
   ```powershell
   cd backend
   npm install
   copy .env.example .env
   # Fill in your Supabase URL, ANON_KEY, SERVICE_ROLE_KEY, ROLL_NUMBER
   npm run dev
   ```
   Verify: `http://localhost:5000/health`

3. **Frontend (second terminal):**
   ```powershell
   cd frontend
   npm install
   copy .env.example .env
   # Set VITE_API_URL=http://localhost:5000
   npm run dev
   ```
   Open: `http://localhost:5173`

### Environment Variables (names only — no secrets committed)

- **Backend (`backend/.env`):** `PORT`, `NODE_ENV`, `ROLL_NUMBER`, `PROBLEM_NUMBER`, `GIT_COMMIT_SHA`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `FRONTEND_URL`, `PUBLIC_BACKEND_URL`, `HF_API_TOKEN` *(optional)*, `HF_MODEL` *(optional)*
- **Frontend (`frontend/.env`):** `VITE_API_URL`

### REST API Endpoints

| Group | Endpoints |
| --- | --- |
| **Health & Config** | `GET /health` (`status`, `roll_no`, `problem`, `commit`), `GET /api/config` |
| **Auth** | `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile` |
| **Tenants & Teams** | `POST /api/tenants`, `GET /api/tenants`, `GET /api/tenants/:id`, `PATCH /api/tenants/:id`, `POST /api/tenants/join`, `GET /api/tenants/:id/members`, `DELETE /api/tenants/:id/members/:memberId`, `POST /api/tenants/:id/invite-code/regenerate`, `GET/POST /api/tenants/:id/invitations` |
| **Files & Preview** | `POST /api/files`, `GET /api/files`, `GET /api/files/:id`, `GET /api/files/:id/download`, `GET /api/files/:id/preview`, `DELETE /api/files/:id`, `POST /api/files/:id/ai-analyze` |
| **Versions** | `GET /api/files/:id/versions`, `GET /api/files/:id/versions/:versionId/download`, `POST /api/files/:id/restore`, `POST /api/files/:id/versions/:versionId/restore` |
| **Sharing** | `POST /api/files/:id/share`, `GET /api/files/:id/shares`, `GET /api/tenants/:id/shares`, `DELETE /api/tenants/:id/shares/:shareId`, `GET /s/:token` |
| **Quota, Logs & Analytics** | `GET /api/tenants/:id/usage`, `GET /api/tenants/:id/activity`, `GET /api/tenants/:id/activities`, `GET /api/tenants/:id/analytics` |

### Testing

```powershell
# Automated backend test suite (17/17 passing against in-memory Supabase adapter)
npm --prefix backend test

# Frontend production build check
npm --prefix frontend run build
```

See full report: [`docs/testing-report.md`](docs/testing-report.md), [`docs/demo-script.md`](docs/demo-script.md), and [`docs/viva-guide.md`](docs/viva-guide.md).

---

## 7. Important Links

*(Replace placeholders once deployed with real credentials)*

- **Live Demo (Vercel Frontend):** https://campusdrive-weld.vercel.app
- **Backend Health Endpoint (Render):** https://campusdrive-backend-q2i8.onrender.com/health
- **Public GitHub Repository:** https://github.com/utsav568/Cloud_Computing_Project
- **Demo Video (2–3 min):** `<TO_BE_ADDED_AFTER_RECORDING>`
- **Evaluator Test Account (dedicated marking-only account):**
  - Email: `evaluator.campusdrive@gmail.com`
  - Password: `CampusEval@2026!`
  - Pre-created Workspace: `ABES CSE Cloud Club` (Invite Code: `6WH3-CLXM`, contains sample PDF `campusdrive-welcome.pdf`)

---

## 8. Declaration

- **Individual Work Declaration:** I confirm that this submission for ABES Engineering College Cloud Computing Hackathon (25VA302, Problem 3 – CampusDrive) is my own project work, reviewed, tested, and understood by me so I can explain the architecture and source code during the viva.
- **AI Tools Used:** Antigravity (Gemini) was used as a coding assistant to design the modular architecture, scaffold React/Tailwind/Express code, write the SQL migration and automated test suite, and draft documentation.
