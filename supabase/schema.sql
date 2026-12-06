-- Run this SQL in your Supabase project's SQL Editor before starting the app.
-- Safe to re-run (uses IF NOT EXISTS and ADD COLUMN IF NOT EXISTS).
-- The Next.js server automatically seeds `seavlang` (ADMIN), `seavlang.client` (CLIENT),
-- sample MEAKEA client profiles, channels, topics/records, and replies on startup.

CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  email TEXT,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'CLIENT')),
  auth_provider TEXT NOT NULL CHECK (auth_provider IN ('LOCAL', 'MEAKEA_SSO', 'MEAKEA_GATEWAY')),
  meakea_user_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure existing databases created earlier accept MEAKEA_GATEWAY as auth_provider
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_auth_provider_check;
ALTER TABLE public.users ADD CONSTRAINT users_auth_provider_check
  CHECK (auth_provider IN ('LOCAL', 'MEAKEA_SSO', 'MEAKEA_GATEWAY'));

CREATE TABLE IF NOT EXISTS public.channels (
  id UUID PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Archived')),
  owner_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  member_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.items (
  id UUID PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Operations', 'Finance', 'Compliance', 'Customer', 'Infrastructure')),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'IN_REVIEW', 'COMPLETED', 'ARCHIVED')),
  priority TEXT NOT NULL CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  owner TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  budget_usd NUMERIC NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade path if public.items existed prior to channels/replies support
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS channel_id UUID REFERENCES public.channels(id) ON DELETE CASCADE;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS reply_count INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.item_replies (
  id UUID PRIMARY KEY,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_channels_owner_user_id ON public.channels (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_items_owner_user_id ON public.items (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_items_channel_id ON public.items (channel_id);
CREATE INDEX IF NOT EXISTS idx_items_updated_at ON public.items (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_item_replies_item_id ON public.item_replies (item_id);

-- Keep RLS enabled so client browsers cannot query tables directly with anon key.
-- The Next.js backend uses SUPABASE_SERVICE_ROLE_KEY, which bypasses RLS while enforcing RBAC & ownership in API routes.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_replies ENABLE ROW LEVEL SECURITY;

-- Explicitly grant table access to Supabase service_role (required for sb_secret_ keys / strict default privileges)
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.users, public.channels, public.items, public.item_replies TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
