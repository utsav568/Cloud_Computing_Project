-- ============================================================
-- CampusDrive: Multi-Tenant SaaS File Vault
-- ABES Engineering College Cloud Computing Hackathon 2026
-- Problem 3 - Database Schema (Supabase PostgreSQL)
--
-- How to run:
-- 1. Open your Supabase project dashboard.
-- 2. Go to SQL Editor -> New query.
-- 3. Paste this entire file and click Run.
-- ============================================================

-- Enable UUID generation (usually already enabled in Supabase)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------
-- 1. profiles
-- Stores public profile info linked to Supabase Auth users.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 2. tenants
-- Each organisation or department is a tenant.
-- storage_quota_bytes defaults to 15 MB (15 * 1024 * 1024).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  storage_quota_bytes BIGINT NOT NULL DEFAULT 15728640,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 3. tenant_members
-- Links users to tenants with a role ('owner' or 'member').
-- Used to strictly verify tenant membership & isolate data.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, user_id)
);

-- ------------------------------------------------------------
-- 4. files
-- Stores metadata for each logical file inside a tenant.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  extension TEXT NOT NULL CHECK (extension IN ('pdf', 'png', 'jpg', 'docx')),
  current_version_number INT NOT NULL DEFAULT 1,
  current_size_bytes BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 5. file_versions
-- Keeps up to 3 versions per file.
-- Every version's size_bytes counts toward the 15 MB tenant quota.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.file_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  size_bytes BIGINT NOT NULL,
  mime_type TEXT NOT NULL,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (file_id, version_number)
);

-- Link files.current_version_id -> file_versions.id
ALTER TABLE public.files
  ADD COLUMN IF NOT EXISTS current_version_id UUID
  REFERENCES public.file_versions(id) ON DELETE SET NULL;

-- ------------------------------------------------------------
-- 6. share_links
-- Stores temporary share tokens that expire after 10 minutes.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- 7. activity_logs
-- Records Upload, Download, Share, Restore, Delete events.
-- file_name is copied so Delete logs remain readable after deletion.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  file_id UUID REFERENCES public.files(id) ON DELETE SET NULL,
  file_name TEXT,
  action TEXT NOT NULL CHECK (action IN ('Upload', 'Download', 'Share', 'Restore', 'Delete')),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------
-- Helpful Indexes for Fast Queries
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON public.tenant_members(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant ON public.tenant_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_files_tenant ON public.files(tenant_id);
CREATE INDEX IF NOT EXISTS idx_file_versions_file ON public.file_versions(file_id);
CREATE INDEX IF NOT EXISTS idx_file_versions_tenant ON public.file_versions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_share_links_token ON public.share_links(token);
CREATE INDEX IF NOT EXISTS idx_share_links_file ON public.share_links(file_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_tenant_created ON public.activity_logs(tenant_id, created_at DESC);

-- ------------------------------------------------------------
-- Row Level Security (RLS)
-- Defense in depth: clients cannot read or modify another
-- tenant's data directly. Our Express backend uses the
-- service_role key AND explicitly verifies tenant membership.
-- ------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users can view only their own profile
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

-- Tenants: users can view tenants they belong to
DROP POLICY IF EXISTS "Members can view own tenants" ON public.tenants;
CREATE POLICY "Members can view own tenants"
  ON public.tenants FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = tenants.id AND tm.user_id = auth.uid()
    )
  );

-- Tenant members: users can view members in their tenants
DROP POLICY IF EXISTS "Members can view tenant membership" ON public.tenant_members;
CREATE POLICY "Members can view tenant membership"
  ON public.tenant_members FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = tenant_members.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- Files: members can view files only inside their tenant
DROP POLICY IF EXISTS "Members can view tenant files" ON public.files;
CREATE POLICY "Members can view tenant files"
  ON public.files FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = files.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- File versions: members can view versions only inside their tenant
DROP POLICY IF EXISTS "Members can view tenant file versions" ON public.file_versions;
CREATE POLICY "Members can view tenant file versions"
  ON public.file_versions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = file_versions.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- Share links: members can view share links only inside their tenant
DROP POLICY IF EXISTS "Members can view tenant share links" ON public.share_links;
CREATE POLICY "Members can view tenant share links"
  ON public.share_links FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = share_links.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- Activity logs: members can view logs only inside their tenant
DROP POLICY IF EXISTS "Members can view tenant activity logs" ON public.activity_logs;
CREATE POLICY "Members can view tenant activity logs"
  ON public.activity_logs FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = activity_logs.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- ------------------------------------------------------------
-- Private Cloud Storage Bucket
-- public = false guarantees files cannot be accessed by public URL.
-- Every file is stored under: tenants/<tenant_id>/files/<file_id>/v<n>-<uuid>.<ext>
-- ------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('campusdrive-files', 'campusdrive-files', false, 15728640)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 15728640;
