# CampusDrive — 2–3 Minute Demo Video Script

**Target Duration:** 2 min 45 sec  
**Format:** Screen recording + voiceover (show **live working app**, not screenshots)

---

### 0:00 – 0:20 | Introduction
- Show the **Landing Page** (`/`) and `GET /health` endpoint in a second tab.
- Script: *"Hi, I'm [YOUR NAME], roll number [ROLL NUMBER] from ABES Engineering College. This is CampusDrive — my Multi-Tenant SaaS File Vault built for Cloud Computing Problem 3 using React, Tailwind, Express.js, and Supabase."*

### 0:20 – 0:45 | Signup, Login & Tenant Creation
- Sign up a new user (`owner`), log in, and create a workspace (e.g., **CSE Cloud Club**).
- Show the auto-generated `XXXX-XXXX` invitation code and `Owner` badge.
- Script: *"Every department or club gets its own isolated tenant with 15 MB cloud quota. The creator automatically becomes the Owner."*

### 0:45 – 1:05 | Join via Invitation Code
- In an incognito window, sign up a second user (`member`) and join using the invite code.
- Open **Team Management** (`/team`) as Owner to show both users and audit history.
- Script: *"A teammate can join using the invite code as a Member, with strict role-based permissions."*

### 1:05 – 1:35 | File Upload, Validation & 15 MB Quota
- Open **Upload File** (`/upload`). Upload a valid PDF.
- Briefly attempt uploading a `.exe` / `.txt` file to show HTTP 400 rejection.
- Upload a second identical file to show **SHA-256 Deduplication** saving bytes!
- Mention/show exact quota error (`quota`, `used`, `remaining`, `requested`) on overflow.
- Script: *"Files never touch the Render server disk — they go straight through RAM to the private Supabase Storage bucket."*

### 1:35 – 1:55 | File Preview, AI Assistant & Version History
- Click a PDF to open **File Preview** (`/files/:id`), show inline viewer and click **Analyze PDF** for auto tags & summary.
- Upload new versions of the same filename until v4 and open **Version History** (`/files/:id/versions`) to show only `[v4, v3, v2]` remain and **v1 was auto-deleted**. Restore v2 as Owner.

### 1:55 – 2:20 | 10-Minute Share Link & Expiration
- Click **Share** on a file, open **Shared Files** (`/shared`) showing the live countdown timer.
- Open the `/s/:token` link in a new tab to download the file.
- Explain/demonstrate that expired or revoked links immediately return **HTTP 410 Gone** enforced by the backend.

### 2:20 – 2:45 | Activity Logs, Analytics & Cloud Architecture
- Show **Activity Logs** (`/activity`) with `Tenant Created`, `Member Joined`, `Upload`, `Download`, `Share`, `Restore`.
- Show **Storage Analytics** (`/analytics`) Recharts visualizations.
- Briefly flash `docs/architecture.png` and mention Vercel (frontend PaaS) + Render (backend PaaS) + Supabase (Auth/DBaaS/Object Storage) — all on approved free tiers with zero cost.
