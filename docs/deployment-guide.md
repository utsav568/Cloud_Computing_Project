# CampusDrive — Zero-Cost Production Deployment Guide

Deploy strictly on approved **free tiers** with **no credit/debit card required**.

---

## Step 1: Supabase (Database, Auth & Private Storage)

1. Go to [supabase.com](https://supabase.com/) and sign in (Free tier — no card).
2. Click **New Project** → pick any free region (e.g., Mumbai `ap-south-1`), set a strong DB password, and wait for provisioning.
3. Open **SQL Editor → New query**, paste the full contents of [`database/migrations/001_campusdrive_schema.sql`](../database/migrations/001_campusdrive_schema.sql), and click **Run**.
   - Verifies all **8 tables**, indexes, RLS policies, and the private storage bucket **`campusdrive`** (`public = false`).
4. Go to **Storage** and confirm bucket `campusdrive` exists and shows **Private**.
5. Go to **Project Settings → API** and copy:
   - `Project URL` → `SUPABASE_URL`
   - `anon public` key → `SUPABASE_ANON_KEY`
   - `service_role secret` key → `SUPABASE_SERVICE_ROLE_KEY` *(BACKEND ONLY — never put this in frontend!)*

---

## Step 2: Push Clean Repository to GitHub

1. Create a new **public** GitHub repository named `campusdrive`.
2. Verify no `.env` files are staged:
   ```powershell
   git status
   git ls-files | Select-String '\.env$'
   ```
3. Commit and push:
   ```powershell
   git add .
   git commit -m "Complete CampusDrive v2 SaaS File Vault"
   git remote add origin https://github.com/<YOUR_USERNAME>/campusdrive.git
   git branch -M main
   git push -u origin main
   ```

---

## Step 3: Deploy Backend on Render (Free Web Service)

1. Go to [render.com](https://render.com/) and sign in with GitHub (Free tier — no card).
2. Click **New + → Blueprint** (detects [`render.yaml`](../render.yaml)) *or* **New + → Web Service**:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Plan:** `Free`
   - **Health Check Path:** `/health`
3. Set these **Environment Variables**:
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `ROLL_NUMBER` = `<YOUR_ACTUAL_ROLL_NUMBER>`
   - `PROBLEM_NUMBER` = `Problem 3 - CampusDrive: Multi-Tenant SaaS File Vault`
   - `SUPABASE_URL` = *(from Step 1)*
   - `SUPABASE_ANON_KEY` = *(from Step 1)*
   - `SUPABASE_SERVICE_ROLE_KEY` = *(from Step 1)*
   - `SUPABASE_STORAGE_BUCKET` = `campusdrive`
   - `FRONTEND_URL` = `http://localhost:5173` *(update to your Vercel URL in Step 5)*
   - `PUBLIC_BACKEND_URL` = `https://<your-render-service>.onrender.com`
   - `HF_API_TOKEN` = *(optional free Hugging Face token)*
4. Deploy and open `https://<your-render-service>.onrender.com/health` — verify:
   - `"status": "ok"`, `"problem": 3`, `"database": "connected"`, `"storage": "connected"`, and real `"commit"` hash.

---

## Step 4: Deploy Frontend on Vercel (Free Hobby)

1. Go to [vercel.com](https://vercel.com/) and sign in with GitHub (Free Hobby — no card).
2. Click **Add New → Project** → import your `campusdrive` repository.
3. Configure:
   - **Framework Preset:** `Vite`
   - **Root Directory:** `frontend`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Add **Environment Variable**:
   - `VITE_API_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
5. Click **Deploy**. (`frontend/vercel.json` handles SPA routing rewrites automatically.)

---

## Step 5: Connect CORS & Verify End-to-End

1. Go back to **Render → Environment Variables**, update:
   - `FRONTEND_URL` = `https://<your-vercel-app>.vercel.app`
2. Trigger a manual redeploy on Render (or wait for auto-restart).
3. Test live production:
   - Sign up Owner + create workspace + copy invite code.
   - Sign up Member in incognito + join workspace.
   - Upload PDF/PNG/JPG/DOCX + verify preview, download, version v1–v4 auto-eviction, 15 MB quota 413 error, 10-min share link + 410 expiry, and activity logs.
   - **Restart persistence test:** Click **Manual Deploy / Restart** in Render, wait for it to come back online, refresh Vercel, and confirm all uploaded files and versions still download cleanly.

---

## Step 6: Record Links & Screenshots

Update Section 7 of [`README.md`](../README.md) with:
- Verified Vercel URL
- Verified Render `/health` URL
- Public GitHub URL
- Demo video link (2–3 min)
- Evaluator test credentials
