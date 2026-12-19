# CampusDrive — Multi-Tenant SaaS File Vault

## 1. Project Overview

- **Project Name:** CampusDrive
- **Student Name:** `<YOUR_FULL_NAME>`
- **Roll Number:** `<YOUR_ROLL_NUMBER>`
- **Problem Chosen:** Problem 3 – CampusDrive: Multi-Tenant SaaS File Vault (ABES Cloud Hackathon 2026)
- **Summary (13 words):** Multi-tenant cloud file vault with quotas, versioning, expiring share links, and activity logs.

---

## 2. System Parameters

All official system parameters are kept together in a **single configuration file**: [`backend/src/utils/constants.js`](backend/src/utils/constants.js).

| Parameter | Value | Enforcement Location |
| --- | --- | --- |
| Storage quota per tenant | **15 MB** (`15,728,640` bytes) | `TENANT_QUOTA_BYTES` in `backend/src/utils/constants.js` (counts **all** stored versions) |
| Share-link expiry | **10 minutes** (`600,000` ms) | `SHARE_LINK_TTL_MINUTES` / `SHARE_LINK_TTL_MS` (returns HTTP `410 Gone` after expiry) |
| Maximum versions per file | **3 versions** | `MAX_FILE_VERSIONS` (oldest version auto-deleted from Storage + DB on 4th upload) |
| Allowed file types | **PDF, PNG, JPG, DOCX** only | `ALLOWED_FILE_TYPES` (all other extensions and mismatched MIME types rejected with HTTP `400`) |
| Supported member roles | **Owner**, **Member** | `TENANT_ROLES` (`owner` assigned automatically on tenant creation) |
| Tracked activity events | **Upload, Download, Share, Restore, Delete** | `ACTIVITY_ACTIONS` (stored with user and timestamp in `activity_logs`) |

---

## 3. Technical Architecture

![CampusDrive Architecture Diagram](docs/architecture-diagram.png)

- **PNG Diagram:** [`docs/architecture-diagram.png`](docs/architecture-diagram.png)
- **PDF Diagram:** [`docs/architecture-diagram.pdf`](docs/architecture-diagram.pdf)
- **Editable Source:** [`docs/architecture-diagram.html`](docs/architecture-diagram.html)

### Layers, Hosting Platforms & Cloud Service Models

| Layer | Technology | Where It Runs | Cloud Service Model | Responsibility |
| --- | --- | --- | --- | --- |
| **Frontend** | React.js + Vite | **Vercel** (Free Hobby) | **PaaS** (Static Hosting / Edge CDN) | Responsive UI for login, tenant setup, quota meter, upload, versioning, share links, and activity log |
| **Backend** | Node.js + Express.js | **Render** (Free Web Service) | **PaaS** (Managed Container Runtime) | Stateless REST API verifying JWTs, tenant isolation, 15 MB quota, 3-version limit, 10-min expiry, and `/health` |
| **Authentication** | Supabase Auth (JWT) | **Supabase** (Free Tier) | **BaaS** (Identity / Auth as a Service) | User signup, password login, and JWT token verification |
| **Database** | Supabase PostgreSQL | **Supabase** (Free Tier) | **DBaaS** (Managed Relational DB) | 7 tables (`profiles`, `tenants`, `tenant_members`, `files`, `file_versions`, `share_links`, `activity_logs`) with RLS |
| **Object Storage** | Supabase Storage | **Supabase** (Free Tier) | **BaaS / Object Storage** | Private bucket `campusdrive-files` (`public = false`) storing objects at `tenants/<tenantId>/files/<fileId>/v<n>-<uuid>.<ext>` |
| **Code Repository** | Git + GitHub | **GitHub** (Public Repo) | **SaaS** (Source Control) | Public repository containing commit history and CI/CD integration with Vercel & Render |

### Statelessness & Tenant Isolation
- The Express backend **never saves uploaded files on local disk**; Multer holds uploads briefly in memory and streams them directly to private Supabase Object Storage.
- All user data, metadata, share tokens, and logs live in Supabase PostgreSQL, so **everything survives server restarts and redeployments**.
- Every protected API route verifies both the Supabase JWT (`Authorization: Bearer <token>`) and membership in `tenant_members` (`x-tenant-id` header or URL `:id`). Changing a file ID or tenant ID in a request to another tenant's resource returns `404` or `403`.

---

## 4. Proof of Zero Cost

Every service used in CampusDrive is an **approved free-tier service**.

- **Vercel Hobby (Free):** Static React/Vite hosting with HTTPS and automatic GitHub deploys (no credit card required).
- **Render Free Web Service:** Hosts the Node.js/Express REST API with HTTPS and `/health` check (no credit card required).
- **Supabase Free Tier:** Provides 500 MB PostgreSQL database, 1 GB private Object Storage, and 50,000 monthly active Auth users (no credit card required).
- **GitHub Free:** Public source repository with free version control and deployment hooks (no credit card required).

**Zero-Cost Confirmation:**
- No credit or debit card details were entered on any platform.
- No paid or pay-as-you-go plan was started.
- No personal AWS, Google Cloud, DigitalOcean, or Railway accounts were used.

*(Before final submission, attach screenshots of your free-tier billing pages in your demo video / slides if requested by evaluators.)*

---

## 5. Scaling to 800 Users

If **800 students use CampusDrive simultaneously**:

1. **What Happens:**
   - **Frontend (Vercel Edge CDN):** Easily handles 800+ simultaneous users because static HTML/JS/CSS assets are cached on global CDN edge nodes.
   - **Backend (Render Free – 512 MB RAM / 0.1 CPU shared):** The single free-tier Express container handles authentication, quota calculation, AND buffers uploaded files in RAM via `multer.memoryStorage()`. Under 800 concurrent requests (especially simultaneous 5–10 MB uploads), it becomes the **first bottleneck**.
   - **Database (Supabase Free):** Indexed queries on `tenant_id`, `user_id`, `file_id`, `token`, and `created_at` remain fast, though free-tier connection limits can saturate during sudden spikes.
   - **Storage Quota Math:** Even if 50 departments each fill their 15 MB quota (`50 × 15 MB = 750 MB`), total storage fits under Supabase's 1 GB free object storage tier; the 3-version limit prevents unbounded growth.

2. **What Fails First:**
   - **RAM exhaustion / slow cold starts and request queueing** on the single Render Free backend instance when many students upload large files simultaneously, followed by **database connection pool saturation**.

3. **How Elasticity Handles It:**
   - **Horizontal Backend Scaling:** Because CampusDrive is completely stateless (no local files, no in-memory sessions), multiple Express instances can run behind a load balancer and auto-scale based on CPU/memory usage.
   - **Direct Signed Upload/Download URLs:** Generate short-lived pre-signed URLs so browsers transfer file bytes directly to/from Object Storage CDN instead of passing binary payloads through Express RAM.
   - **Connection Pooling:** Enable PgBouncer / Supavisor transaction pooling in front of PostgreSQL to serve thousands of concurrent requests with far fewer live DB connections.
   - **Read Replicas & Caching:** Cache tenant usage stats briefly and run periodic cleanup jobs for expired `share_links` rows.

---

## 6. Setup and API

### Local Setup Instructions

1. **Create a free Supabase project & run schema:**
   - Open Supabase Dashboard → **SQL Editor → New query**.
   - Paste the full contents of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
   - This creates all 7 tables, indexes, RLS policies, and the private bucket `campusdrive-files`.

2. **Install and start the backend:**
   ```powershell
   cd backend
   npm install
   copy .env.example .env
   # Fill in your values in backend/.env
   npm run dev
   ```
   Verify health endpoint: `http://localhost:5000/health`

3. **Install and start the frontend (second terminal):**
   ```powershell
   cd frontend
   npm install
   copy .env.example .env
   # Set VITE_API_URL=http://localhost:5000
   npm run dev
   ```
   Open: `http://localhost:5173`

### Environment Variable Names

See [`backend/.env.example`](backend/.env.example) and [`frontend/.env.example`](frontend/.env.example) (variable names only, no secrets committed):

- **Backend (`backend/.env` / Render):**
  - `PORT`
  - `NODE_ENV`
  - `ROLL_NUMBER`
  - `PROBLEM_NUMBER`
  - `GIT_COMMIT_SHA`
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_STORAGE_BUCKET`
  - `FRONTEND_URL`
  - `PUBLIC_BACKEND_URL`
- **Frontend (`frontend/.env` / Vercel):**
  - `VITE_API_URL`

### REST API Endpoints

#### Public Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Returns JSON with `status`, `rollNumber`, `problemNumber`, `commit`, `database`, `storage`, `timestamp`, `uptimeSeconds` |
| `GET` | `/s/{token}` | Downloads shared file before 10-minute expiry; returns HTTP `410 Gone` after expiry |

#### Authentication Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Creates user in Supabase Auth and inserts row in `profiles` |
| `POST` | `/api/auth/login` | Signs user in and returns JWT access token + joined tenants |
| `GET` | `/api/auth/me` | Returns logged-in user profile and tenants (`Authorization: Bearer <token>`) |

#### Tenant Endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/tenants` | Creates a new tenant; creator automatically becomes `owner` |
| `POST` | `/api/tenants/join` | Joins a tenant using `inviteCode` as `member` |
| `GET` | `/api/tenants/{id}` | Returns tenant details, invite code, and members |
| `POST` | `/api/tenants/{id}/invite-code/regenerate` | Owner regenerates the invitation code |
| `GET` | `/api/tenants/{id}/usage` | **Required:** Returns used, remaining, max quota (15 MB), file count, and version count |
| `GET` | `/api/tenants/{id}/activity` | Returns tenant activity logs (`Upload`, `Download`, `Share`, `Restore`, `Delete`) |

#### File Endpoints (Require `Authorization: Bearer <token>` and `x-tenant-id: <tenantId>`)
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/files` | **Required:** Uploads a file (`multipart/form-data`, field `file`, optional `fileId`). Existing filename creates a new version (max 3). Rejects invalid types (`400`) and quota overflow (`413` with exact numbers). |
| `GET` | `/api/files` | **Required:** Lists files for the active tenant with active version and total version size |
| `GET` | `/api/files/{id}/download` | Downloads active version of a file and logs `Download` |
| `GET` | `/api/files/{id}/versions` | Lists up to 3 stored versions for a file |
| `POST` | `/api/files/{id}/versions/{versionId}/restore` | Restores a previous version and logs `Restore` |
| `POST` | `/api/files/{id}/share` | **Required:** Generates a share link expiring after 10 minutes and logs `Share` |
| `GET` | `/api/files/{id}/shares` | Lists recent share links with active/expired status |
| `DELETE` | `/api/files/{id}` | Deletes file and all versions from Object Storage & DB immediately, frees quota, and logs `Delete` |

---

## 7. Important Links

*(Replace these placeholders once you push to GitHub, deploy to Render & Vercel, and record your 2–3 minute demo video.)*

- **Live Demo (Vercel Frontend):** `<TO_BE_ADDED_AFTER_VERCEL_DEPLOY>`
- **Backend Health Endpoint (Render):** `<TO_BE_ADDED_AFTER_RENDER_DEPLOY>/health`
- **Public GitHub Repository:** `<TO_BE_ADDED_AFTER_GITHUB_PUSH>`
- **Demo Video (2–3 min, view access):** `<TO_BE_ADDED_GOOGLE_DRIVE_OR_YOUTUBE_LINK>`
- **Evaluator Test Login:**
  - Email: `<TO_BE_ADDED_EVALUATOR_EMAIL>`
  - Password: `<TO_BE_ADDED_EVALUATOR_PASSWORD>`
  - Pre-created Tenant / Invite Code: `<TO_BE_ADDED_IF_NEEDED>`

---

## 8. Declaration

- **Individual Work Declaration:** I confirm that this submission for ABES Engineering College Cloud Computing Hackathon 2026 (Problem 3 – CampusDrive) is my own project work, built, reviewed, tested, and committed from my own GitHub account during the hackathon period, and I understand the architecture and source code well enough to explain it during the viva.
- **AI Tools Used:** Antigravity (Gemini) was used as a coding assistant to help design the folder structure, scaffold beginner-friendly Express.js and React.js code, generate the SQL schema and architecture diagram, and draft documentation.
