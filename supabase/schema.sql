-- ============================================================
-- CampusDrive: Multi-Tenant SaaS File Vault
-- ABES Engineering College, Ghaziabad
-- Subject: Fundamental Cloud Computing (25VA302) | Problem 3
-- Complete PostgreSQL Migration (Supabase)
--
-- Tables (8 required):
--   1. profiles
--   2. tenants
--   3. tenant_members
--   4. invitations
--   5. files
--   6. file_versions
--   7. share_links
--   8. activity_logs
--
-- Includes:
--   - Foreign keys, unique constraints, indexes, timestamps
--   - Row Level Security (RLS) for strict tenant isolation
--   - SHA-256 content deduplication within a tenant
--   - Optional AI PDF metadata columns
--   - Private storage bucket ('campusdrive')
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------
-- 1. profiles
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  department TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  avatar_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure columns exist when upgrading from v1 schema
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS department TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ------------------------------------------------------------
-- 2. tenants
-- Each ABES club or department is an isolated tenant.
-- Default quota: exactly 15 MB (15,728,640 bytes).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  invite_code TEXT NOT NULL UNIQUE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  storage_quota_bytes BIGINT NOT NULL DEFAULT 15728640,
  allow_member_share BOOLEAN NOT NULL DEFAULT true,
  allow_member_delete BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '';
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS allow_member_share BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS allow_member_delete BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.tenants ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ------------------------------------------------------------
-- 3. tenant_members
-- Links users to tenants with role ('owner' or 'member').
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
-- 4. invitations
-- Audit trail and lifecycle tracking for tenant invite codes.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  uses_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

-- ------------------------------------------------------------
-- 5. files
-- Logical file records within a tenant.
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
  download_count INT NOT NULL DEFAULT 0,
  ai_summary TEXT,
  ai_tags TEXT[],
  ai_keywords TEXT[],
  ai_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.files ADD COLUMN IF NOT EXISTS download_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.files ADD COLUMN IF NOT EXISTS ai_summary TEXT;
ALTER TABLE public.files ADD COLUMN IF NOT EXISTS ai_tags TEXT[];
ALTER TABLE public.files ADD COLUMN IF NOT EXISTS ai_keywords TEXT[];
ALTER TABLE public.files ADD COLUMN IF NOT EXISTS ai_updated_at TIMESTAMPTZ;

-- ------------------------------------------------------------
-- 6. file_versions
-- Keeps up to 3 latest versions per file.
-- content_hash (SHA-256) enables tenant-scoped deduplication:
-- identical content inside the same tenant shares storage_path
-- and counts only ONCE toward the 15 MB tenant quota.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.file_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  version_number INT NOT NULL,
  storage_path TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  mime_type TEXT NOT NULL,
  content_hash TEXT,
  is_deduplicated BOOLEAN NOT NULL DEFAULT false,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (file_id, version_number)
);

-- Upgrade existing v1 file_versions table for deduplication
ALTER TABLE public.file_versions ADD COLUMN IF NOT EXISTS content_hash TEXT;
ALTER TABLE public.file_versions ADD COLUMN IF NOT EXISTS is_deduplicated BOOLEAN NOT NULL DEFAULT false;

-- Drop UNIQUE constraint on storage_path if present from v1 so deduplicated versions can share one object path
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'file_versions_storage_path_key'
      AND conrelid = 'public.file_versions'::regclass
  ) THEN
    ALTER TABLE public.file_versions DROP CONSTRAINT file_versions_storage_path_key;
  END IF;
END $$;

-- Link files.current_version_id -> file_versions.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'files'
      AND column_name = 'current_version_id'
  ) THEN
    ALTER TABLE public.files
      ADD COLUMN current_version_id UUID
      REFERENCES public.file_versions(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ------------------------------------------------------------
-- 7. share_links
-- Temporary expiring share tokens (strictly 10-minute TTL).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.share_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  downloads_count INT NOT NULL DEFAULT 0,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.share_links ADD COLUMN IF NOT EXISTS downloads_count INT NOT NULL DEFAULT 0;
ALTER TABLE public.share_links ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;

-- ------------------------------------------------------------
-- 8. activity_logs
-- Tracks all tenant operations with user and timestamp.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  file_id UUID REFERENCES public.files(id) ON DELETE SET NULL,
  file_name TEXT,
  action TEXT NOT NULL CHECK (
    action IN ('Tenant Created', 'Member Joined', 'Upload', 'Download', 'Share', 'Restore', 'Delete')
  ),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade action CHECK constraint if migrating from v1 schema
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activity_logs_action_check'
      AND conrelid = 'public.activity_logs'::regclass
  ) THEN
    ALTER TABLE public.activity_logs DROP CONSTRAINT activity_logs_action_check;
  END IF;
  ALTER TABLE public.activity_logs
    ADD CONSTRAINT activity_logs_action_check
    CHECK (action IN ('Tenant Created', 'Member Joined', 'Upload', 'Download', 'Share', 'Restore', 'Delete'));
END $$;

-- ------------------------------------------------------------
-- Indexes for fast tenant-scoped queries
-- ------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON public.tenant_members(user_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant ON public.tenant_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invitations_tenant ON public.invitations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_invitations_code ON public.invitations(code);
CREATE INDEX IF NOT EXISTS idx_files_tenant ON public.files(tenant_id);
CREATE INDEX IF NOT EXISTS idx_files_tenant_name ON public.files(tenant_id, lower(original_name));
CREATE INDEX IF NOT EXISTS idx_file_versions_file ON public.file_versions(file_id);
CREATE INDEX IF NOT EXISTS idx_file_versions_tenant ON public.file_versions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_file_versions_tenant_hash ON public.file_versions(tenant_id, content_hash);
CREATE INDEX IF NOT EXISTS idx_file_versions_tenant_path ON public.file_versions(tenant_id, storage_path);
CREATE INDEX IF NOT EXISTS idx_share_links_token ON public.share_links(token);
CREATE INDEX IF NOT EXISTS idx_share_links_file ON public.share_links(file_id);
CREATE INDEX IF NOT EXISTS idx_share_links_tenant ON public.share_links(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_tenant_created ON public.activity_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_action ON public.activity_logs(tenant_id, action);

-- ------------------------------------------------------------
-- Backfill invitations table from existing tenants if missing
-- ------------------------------------------------------------
INSERT INTO public.invitations (tenant_id, code, created_by, is_active)
SELECT t.id, t.invite_code, t.owner_id, true
FROM public.tenants t
WHERE NOT EXISTS (
  SELECT 1 FROM public.invitations i WHERE i.code = t.invite_code
)
ON CONFLICT (code) DO NOTHING;

-- ------------------------------------------------------------
-- Row Level Security (RLS) — strict tenant isolation
-- ------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.share_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

-- Tenants
DROP POLICY IF EXISTS "Members can view own tenants" ON public.tenants;
CREATE POLICY "Members can view own tenants"
  ON public.tenants FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = tenants.id AND tm.user_id = auth.uid()
    )
  );

-- Tenant members
DROP POLICY IF EXISTS "Members can view tenant membership" ON public.tenant_members;
CREATE POLICY "Members can view tenant membership"
  ON public.tenant_members FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = tenant_members.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- Invitations (owner only direct view; backend checks membership)
DROP POLICY IF EXISTS "Owners can view tenant invitations" ON public.invitations;
CREATE POLICY "Owners can view tenant invitations"
  ON public.invitations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = invitations.tenant_id
        AND tm.user_id = auth.uid()
        AND tm.role = 'owner'
    )
  );

-- Files
DROP POLICY IF EXISTS "Members can view tenant files" ON public.files;
CREATE POLICY "Members can view tenant files"
  ON public.files FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = files.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- File versions
DROP POLICY IF EXISTS "Members can view tenant file versions" ON public.file_versions;
CREATE POLICY "Members can view tenant file versions"
  ON public.file_versions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = file_versions.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- Share links
DROP POLICY IF EXISTS "Members can view tenant share links" ON public.share_links;
CREATE POLICY "Members can view tenant share links"
  ON public.share_links FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id = share_links.tenant_id AND tm.user_id = auth.uid()
    )
  );

-- Activity logs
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
-- Private Cloud Storage Bucket ('campusdrive')
-- public = false guarantees files are NEVER directly accessible.
-- Object path pattern: tenants/<tenant_id>/files/<file_id>/v<n>-<uuid>.<ext>
-- ------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('campusdrive', 'campusdrive', false, 15728640)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 15728640;

-- Storage object policies (defense in depth):
-- Deny direct anon/authenticated writes and cross-tenant reads;
-- only the Express backend (service_role) uploads/deletes/streams
-- after verifying JWT + tenant membership.
DROP POLICY IF EXISTS "No direct anon access to campusdrive" ON storage.objects;
CREATE POLICY "No direct anon access to campusdrive"
  ON storage.objects FOR ALL
  TO anon
  USING (bucket_id <> 'campusdrive')
  WITH CHECK (bucket_id <> 'campusdrive');

DROP POLICY IF EXISTS "Members can only read own tenant objects" ON storage.objects;
CREATE POLICY "Members can only read own tenant objects"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'campusdrive'
    AND (storage.foldername(name))[1] = 'tenants'
    AND EXISTS (
      SELECT 1 FROM public.tenant_members tm
      WHERE tm.tenant_id::text = (storage.foldername(name))[2]
        AND tm.user_id = auth.uid()
    )
  );

-- ------------------------------------------------------------
-- Explicit role grants (required on newer Supabase projects)
-- ------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO service_role, authenticated, anon;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
NOTIFY pgrst, 'reload schema';
