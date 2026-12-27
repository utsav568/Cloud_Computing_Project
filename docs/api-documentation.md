# CampusDrive — Complete REST API Documentation

**Base URL (Local):** `http://localhost:5000`  
**Base URL (Production):** `<YOUR_RENDER_BACKEND_URL>`

All protected routes require:
- `Authorization: Bearer <supabase_access_token>`
- `x-tenant-id: <tenant_uuid>` *(for `/api/files/*` routes)*

---

## 1. Public & Health Endpoints

### `GET /health`
Returns server status, student roll number, problem number, git commit hash, database connectivity, and private storage bucket connectivity.
```json
{
  "status": "ok",
  "roll_no": "YOUR_ROLL_NUMBER",
  "problem": 3,
  "commit": "17b61bc",
  "database": "connected",
  "storage": "connected",
  "timestamp": "2026-12-27T16:30:00.000Z",
  "uptimeSeconds": 42
}
```

### `GET /api/config`
Returns non-secret system parameters from `backend/src/config/systemConfig.js` (`15728640` bytes quota, `10` min share TTL, `3` max versions, allowed extensions `["pdf","png","jpg","docx"]`).

### `GET /s/:token`
Public expiring share link download endpoint.
- **200 OK:** Streams file bytes from private Supabase Storage and increments download counter.
- **404 Not Found:** Unknown/invalid token or deleted file.
- **410 Gone:** Link expired (after exactly 10 minutes) or revoked.

---

## 2. Authentication (`/api/auth`)

| Method | Endpoint | Body / Headers | Status | Description |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | `{ fullName, email, password, department? }` | `201`, `400`, `409` | Registers user in Supabase Auth + `profiles` table, returns JWT |
| `POST` | `/api/auth/login` | `{ email, password }` | `200`, `400`, `401` | Authenticates user, returns JWT + joined workspaces |
| `POST` | `/api/auth/logout` | `Bearer <token>` | `200` | Best-effort server-side session sign-out |
| `GET` | `/api/auth/me` | `Bearer <token>` | `200`, `401` | Returns current user profile + workspaces |
| `PATCH` | `/api/auth/profile` | `{ fullName?, department?, bio? }` | `200`, `400` | Updates user profile metadata |

---

## 3. Workspaces / Tenants (`/api/tenants`)

| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/tenants` | Authenticated | Lists all workspaces the user belongs to |
| `POST` | `/api/tenants` | Authenticated | Creates new tenant (`owner`), generates unique `XXXX-XXXX` invite code |
| `POST` | `/api/tenants/join` | Authenticated | Joins workspace via `{ inviteCode }` as `member` |
| `GET` | `/api/tenants/:id` | Member | Returns workspace details & member list |
| `PATCH` | `/api/tenants/:id` | **Owner** | Updates name, description, `allowMemberShare`, `allowMemberDelete` |
| `GET` | `/api/tenants/:id/members` | Member | Lists workspace members with roles |
| `DELETE` | `/api/tenants/:id/members/:memberId` | **Owner** | Removes a member from workspace |
| `POST` | `/api/tenants/:id/invite-code/regenerate` | **Owner** | Revokes old active codes & creates a new invite code |
| `GET` | `/api/tenants/:id/invitations` | **Owner** | Lists invitation audit history |
| `POST` | `/api/tenants/:id/invitations` | **Owner** | Creates an additional active invite code |
| `GET` | `/api/tenants/:id/usage` | Member | Returns exact `usedBytes`, `logicalBytes`, `deduplicatedSavedBytes`, `maxBytes`, `remainingBytes`, `percentUsed`, `fileCount`, `versionCount` |
| `GET` | `/api/tenants/:id/activity` | Member | Returns activity logs (supports `?action=` & `?limit=`) |
| `GET` | `/api/tenants/:id/activities` | Member | Alias of `/activity` |
| `GET` | `/api/tenants/:id/analytics` | Member | Returns 14-day storage timeline, file type distribution, downloads, and activity breakdown |
| `GET` | `/api/tenants/:id/shares` | Member | Lists all share links in workspace with live active/expired status |
| `DELETE` | `/api/tenants/:id/shares/:shareId` | Owner / Creator | Revokes share link (`GET /s/:token` returns `410`) |

---

## 4. Files, Versions, Sharing & AI (`/api/files`)

Requires `Authorization: Bearer <token>` AND `x-tenant-id: <tenantId>`.

| Method | Endpoint | Role | Description |
| --- | --- | --- | --- |
| `GET` | `/api/files` | Member | Lists tenant files. Query: `?search=`, `?type=pdf\|png\|jpg\|docx`, `?sort=name\|date\|size`, `?order=asc\|desc` |
| `POST` | `/api/files` | Member | `multipart/form-data` with field `file` (optional `fileId`). Checks type (`400`), mutex-guarded quota (`413`), SHA-256 dedup, and 3-version limit. |
| `GET` | `/api/files/:id` | Member | Full file metadata, SHA-256 hash, AI metadata, and versions |
| `GET` | `/api/files/:id/download` | Member | Streams active version bytes as attachment & logs `Download` |
| `GET` | `/api/files/:id/preview` | Member | Streams PDF/PNG/JPG inline for browser preview (`415` for DOCX) |
| `GET` | `/api/files/:id/versions` | Member | Lists up to 3 retained versions |
| `GET` | `/api/files/:id/versions/:versionId/download` | Member | Downloads a specific retained version |
| `POST` | `/api/files/:id/restore` | **Owner** | Body: `{ versionId }` or `{ versionNumber }` — restores active version & logs `Restore` |
| `POST` | `/api/files/:id/versions/:versionId/restore` | **Owner** | Legacy param-based restore endpoint |
| `POST` | `/api/files/:id/share` | Member (per policy) | Generates 10-minute random token share link & logs `Share` |
| `GET` | `/api/files/:id/shares` | Member | Lists share links for this file |
| `POST` | `/api/files/:id/ai-analyze` | Member | Optional PDF summary, tags, and keywords (HF API if `HF_API_TOKEN` set, else local fallback) |
| `DELETE` | `/api/files/:id` | Owner (or Member if allowed) | Deletes file & removes unreferenced cloud objects immediately |

### Exact Quota Overflow Error (`HTTP 413`)
```json
{
  "error": "Storage quota exceeded",
  "quota": 15728640,
  "used": 10485760,
  "remaining": 5242880,
  "requested": 6291456,
  "exceededBy": 1048576,
  "reclaimedOldVersionBytes": 0,
  "projectedUsed": 16777216,
  "message": "Storage quota exceeded! ..."
}
```
