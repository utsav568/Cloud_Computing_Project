# CampusDrive — Complete Viva Guide (45 Questions + Special Answers + Code Walkthrough)

**College:** ABES Engineering College, Ghaziabad  
**Subject:** Fundamental Cloud Computing (25VA302) | **Problem 3**

---

## Part A: 10 Special Evaluator Questions (High Priority)

1. **How will your application handle 800 simultaneous users?**  
   Vercel's global CDN serves the React frontend effortlessly. The Express API on Render Free (512 MB RAM, 0.1 CPU) is the first bottleneck because binary uploads briefly buffer in RAM (`multer.memoryStorage()`). Because the backend is stateless, elasticity solves this by: (a) running multiple Express containers horizontally behind a load balancer, (b) switching to direct pre-signed Object Storage upload/download URLs, (c) enabling Supavisor/PgBouncer connection pooling for PostgreSQL, and (d) caching tenant usage briefly.

2. **What happens when Render restarts or redeploys?**  
   Zero data is lost. All user accounts, metadata, versions, share links, and activity logs live in Supabase PostgreSQL, and all file binaries live in the private Supabase Object Storage bucket (`campusdrive`). When Render restarts, the stateless Express container simply reconnects and resumes serving everything.

3. **Why is local storage not used?**  
   Free PaaS containers (like Render) have ephemeral filesystems — every restart, sleep, or redeploy wipes local files, and horizontal scaling cannot share local disks between instances. Cloud Object Storage solves durability, scalability, and statelessness.

4. **How does your application prevent tenant data leakage?**  
   Defense in depth: (1) Every protected API verifies the Supabase JWT token (`requireAuth`). (2) `tenant.js` checks `tenant_members` in PostgreSQL to confirm the user belongs to the requested tenant. (3) Every DB query filters strictly by `tenant_id` (changing `:id` or `x-tenant-id` returns `403`/`404`). (4) PostgreSQL Row Level Security (RLS) enforces the same tenant boundary at the database layer. (5) Deduplication hashes are queried only within the same `tenant_id`.

5. **What happens when the storage quota (15 MB) is exceeded?**  
   Inside a per-tenant async mutex (`withTenantLock`), the backend calculates unique stored bytes plus the incoming file (minus any evicted old version). If it exceeds `15,728,640` bytes, the upload is rejected with **HTTP 413 Payload Too Large** and exact JSON numbers: `quota`, `used`, `remaining`, `requested`, and `exceededBy`.

6. **How are older versions deleted?**  
   Each file allows at most `MAX_FILE_VERSIONS = 3`. On uploading a 4th version, the backend finds the oldest version(s), deletes their DB row(s) from `file_versions`, and calls `removeUnreferencedStorageObjects()` to delete the object from Supabase Storage (only if no other version in that tenant shares it via SHA-256 deduplication).

7. **How does a share link expire?**  
   When creating a share link, the backend stores a 24-byte random hex token and `expires_at = now + 10 minutes` in `share_links`. On `GET /s/:token`, the server compares `Date.now()` with `expires_at`. If expired (or revoked), it returns **HTTP 410 Gone**; if unknown, **HTTP 404**. The frontend timer is only visual.

8. **Which service provides object storage?**  
   **Supabase Storage** provides S3-compatible Cloud Object Storage using a private bucket (`campusdrive`, `public = false`).

9. **Which service model does each layer represent?**  
   - **Frontend (React on Vercel):** PaaS (Static Hosting / Edge CDN)
   - **Backend (Express on Render):** PaaS (Managed Container Runtime)
   - **Database (Supabase PostgreSQL):** DBaaS (Managed Relational Database)
   - **Auth (Supabase Auth):** BaaS / IDaaS
   - **Object Storage (Supabase Storage):** BaaS / Object Storage as a Service
   - **GitHub:** SaaS (Source Control & CI/CD)

10. **How does your architecture maintain statelessness?**  
    No sessions, no uploaded files, and no persistent state are stored on the Express server. Every request carries its own JWT (`Authorization: Bearer <token>`) and tenant context (`x-tenant-id`), and all state lives externally in Supabase.

---

## Part B: 45 Viva Questions & Simple Answers

1. **What is Cloud Computing?** On-demand delivery of compute, storage, and services over the internet with resource pooling and elasticity.
2. **What is SaaS?** Software as a Service — complete applications delivered over the web (like CampusDrive, Gmail, Google Drive).
3. **Compare IaaS vs PaaS vs SaaS.** IaaS gives virtual servers/storage (you manage OS & runtime); PaaS manages OS & runtime (you deploy code like Render/Vercel); SaaS delivers the finished app directly to users.
4. **Why is CampusDrive a SaaS application?** Multiple organizations (ABES clubs/departments) sign up and use one shared cloud application with isolated workspaces.
5. **What is multi-tenancy?** One software instance serving multiple isolated customers (tenants) sharing infrastructure while keeping each tenant's data strictly private.
6. **What is resource pooling?** Multiple tenants share the same underlying cloud compute, database, and storage infrastructure dynamically.
7. **What is measured service?** Tracking and enforcing exact resource consumption — CampusDrive enforces a measured **15 MB** quota per tenant.
8. **What is rapid elasticity?** Scaling compute resources up or down automatically to match demand (e.g., adding Render instances during exam week).
9. **What is the deployment model of CampusDrive?** Public Cloud (hosted on Vercel, Render, and Supabase shared infrastructure).
10. **What is Cloud Object Storage?** Flat, scalable storage for unstructured binaries (PDFs, images) accessed via APIs and unique paths/keys rather than local filesystems.
11. **What is a private bucket?** A storage bucket with `public = false` where direct URLs fail; only authorized server requests can stream the bytes.
12. **What storage path structure do you use?** `tenants/<tenantId>/files/<fileId>/v<n>-<uuid>.<ext>`.
13. **What is a stateless API?** An API where every request contains all info needed to process it; the server does not keep user session memory between requests.
14. **What is REST?** Representational State Transfer — stateless HTTP APIs using methods like `GET`, `POST`, `PATCH`, `DELETE` and standard status codes.
15. **Why use HTTP 413?** Standard status code for *Payload Too Large* when a file exceeds the 15 MB tenant quota.
16. **Why use HTTP 410?** Standard status code for *Gone* — perfect for expired or revoked share links.
17. **Why use HTTP 403 vs 401?** `401` means unauthenticated (no/invalid login token); `403` means authenticated but forbidden (wrong tenant or non-owner role).
18. **Why use HTTP 404 for cross-tenant file IDs?** Prevents leaking whether a file ID exists in another tenant.
19. **What is a JWT?** JSON Web Token — a signed, self-contained token issued by Supabase Auth proving who the user is.
20. **Why never expose `SUPABASE_SERVICE_ROLE_KEY` in the frontend?** It bypasses Row Level Security; exposing it in browser JS would give attackers full DB/Storage access.
21. **What is PostgreSQL Row Level Security (RLS)?** Database-level policies that automatically filter rows so users can only query records belonging to their tenant.
22. **Why have 8 tables in PostgreSQL?** Normalized design: `profiles`, `tenants`, `tenant_members`, `invitations`, `files`, `file_versions`, `share_links`, `activity_logs`.
23. **Why separate `files` and `file_versions`?** One logical file can have up to 3 physical versions while keeping a single file ID and name.
24. **Why store `file_name` inside `activity_logs`?** So `Delete` logs remain readable even after the file row is deleted and `file_id` becomes `NULL`.
25. **What is a foreign key with `ON DELETE CASCADE`?** Automatically cleans up child rows (like versions and share links) when a parent file or tenant is deleted.
26. **What is a database index?** A data structure (like B-tree) speeding up frequent queries on `tenant_id`, `token`, `content_hash`, and `created_at`.
27. **What is SHA-256 deduplication?** Hashing file contents to detect identical files within the same tenant, storing only one cloud object and counting it once toward quota.
28. **Could deduplication leak data across tenants?** No — CampusDrive queries `content_hash` strictly with `.eq('tenant_id', req.tenantId)`.
29. **How do you prevent orphaned cloud objects during dedup deletion?** Reference counting (`removeUnreferencedStorageObjects`) deletes a storage object only when zero remaining `file_versions` rows point to it.
30. **What is a race condition in quota enforcement?** Two simultaneous uploads both reading "5 MB left" and both uploading 4 MB (= 8 MB, exceeding quota).
31. **How did you fix concurrent upload race conditions?** A per-tenant async mutex (`withTenantLock`) serializes uploads and deletions per tenant.
32. **What is CORS?** Cross-Origin Resource Sharing — allows only our trusted Vercel frontend origin to call our Render backend API.
33. **What is `helmet`?** Express middleware that adds secure HTTP headers to protect against common web vulnerabilities.
34. **What is rate limiting?** Throttling repeated requests (`express-rate-limit`) to defend auth, upload, and share endpoints against abuse/brute force.
35. **Why validate MIME types and extensions on the backend?** Frontend checks can be bypassed via `curl` or Postman; backend validation is authoritative.
36. **Why use `multer.memoryStorage()`?** Streams uploads briefly through RAM instead of writing files to local disk.
37. **Why use cryptographically random share tokens (`crypto.randomBytes(24)`)?** Prevents attackers from guessing or brute-forcing share link URLs.
38. **What is the difference between Vercel and Render?** Vercel specializes in static frontends & global edge CDN; Render runs persistent server containers (Node.js/Express).
39. **Why is `GET /health` required?** Render and evaluators probe `/health` to verify uptime, commit hash, problem number, DB, and storage status.
40. **Why store system parameters in one file (`config/systemConfig.js`)?** Single source of truth prevents mismatched quotas, TTLs, or version limits across routes.
41. **How does the frontend stay synced with backend config?** It fetches public non-secret parameters from `GET /api/config`.
42. **What is `RBAC`?** Role-Based Access Control — differentiating `OWNER` (manage, invite, delete, restore) vs `MEMBER` (upload, view, download, share per policy).
43. **How does the optional AI PDF feature work?** Extracts text via Node's `zlib` and optionally calls Hugging Face Inference API if `HF_API_TOKEN` is set; gracefully falls back locally without breaking core features.
44. **What is Supabase?** An open-source BaaS combining managed PostgreSQL, Auth, Storage, and auto-generated APIs on a generous free tier.
45. **How does horizontal scaling differ from vertical scaling?** Vertical adds more RAM/CPU to one server; horizontal adds more identical stateless server instances behind a load balancer.

---

## Part C: Beginner-Friendly Source Code Walkthrough

- `backend/src/config/systemConfig.js` — Single source of truth for 15 MB quota, 10 min TTL, 3 versions, and allowed file types.
- `backend/src/config/env.js` — Loads `.env` safely and auto-detects the Git commit hash.
- `backend/src/config/supabase.js` — Creates backend-only Supabase Admin & Auth clients.
- `backend/src/app.js` — Configures Helmet, CORS, rate limiters, routes, and error handling.
- `backend/src/server.js` — Starts listening on `PORT`.
- `backend/src/middleware/auth.js` — Validates JWT tokens via Supabase Auth.
- `backend/src/middleware/tenant.js` — Enforces strict tenant membership and owner-only checks.
- `backend/src/middleware/upload.js` — Uses `multer.memoryStorage()` to accept valid files strictly in memory.
- `backend/src/utils/tenantLock.js` — Per-tenant mutex preventing concurrent quota bypasses.
- `backend/src/utils/usage.js` — Dedup-aware storage quota calculator.
- `backend/src/utils/storageCleanup.js` — Reference-counted safe object deletion.
- `backend/src/services/aiService.js` — Optional PDF text extraction, tags, keywords & Hugging Face integration.
- `backend/src/routes/files.js` — Upload, dedup, quota, versioning, preview, download, share, AI analyze, delete.
- `backend/src/routes/share.js` — Public `GET /s/:token` enforcing exact 10-minute expiration (`410`/`404`).
- `backend/src/routes/tenants.js` — Workspaces, invitations, members, usage, activities, shares, and analytics.
- `database/migrations/001_campusdrive_schema.sql` — Complete 8-table PostgreSQL schema with RLS and private `campusdrive` bucket.
- `frontend/src/App.jsx` — React Router setup wiring all 15 pages with protected routes and Error Boundary.
- `frontend/src/context/AuthContext.jsx` — Session management, active workspace switcher, and live quota sync.
- `frontend/src/api.js` — Centralized REST client automatically attaching JWT & `x-tenant-id`.
