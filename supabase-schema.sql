-- =========================================================================
-- ACC AL-FAYYADH CHAMPIONS CUP 2026 - PRODUCTION SUPABASE DATABASE SCHEMA
-- HIGH SECURITY ARCHITECTURE WITH ROW LEVEL SECURITY (RLS) & ADMIN ALLOWLIST
-- (100% IDEMPOTENT - AMAN DIJALANKAN BERULANG KALI TANPA ERROR)
-- =========================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1B. ADMIN ALLOWLIST TABLE (tanpa policy API - dikelola via SQL Editor)
CREATE TABLE IF NOT EXISTS public.admin_users (
  email TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- Fungsi helper otorisasi admin (dipakai di semua policy RLS)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users
    WHERE lower(email) = lower(COALESCE(auth.jwt() ->> 'email', ''))
  );
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 2. TOURNAMENT CONFIGURATION TABLE
CREATE TABLE IF NOT EXISTS public.tournament_config (
  id TEXT PRIMARY KEY DEFAULT 'config_main',
  tournament_name TEXT NOT NULL DEFAULT 'Al-Fayyadh Champions Cup 2026',
  sub_title TEXT DEFAULT 'Turnamen Futsal Antar-Sekolah & Pesantren',
  venue TEXT DEFAULT 'GOR Futsal Ma''had Tahfizhul Qur''an Al Fayyadh',
  dates TEXT DEFAULT '15 - 20 November 2026',
  hero_banner_image TEXT DEFAULT 'assets/hero_banner.jpg',
  youtube_live_url TEXT DEFAULT 'https://www.youtube.com/embed/5qap5aO4i9A',
  youtube_live_title TEXT DEFAULT '🔴 Siaran Langsung Lapangan Utama - GOR Futsal MTQ Al-Fayyadh Maros',
  rules_text TEXT DEFAULT '',
  running_announcement TEXT DEFAULT '🏆 Selamat Datang di Turnamen Futsal Resmi ACC 2026! Junjung tinggi sportivitas & ukhuwah Islamiyah.',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. TEAMS & OFFICIAL MANAGEMENT TABLE
CREATE TABLE IF NOT EXISTS public.teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  badge_color TEXT DEFAULT '#10b981',
  city TEXT DEFAULT '',
  group_letter CHAR(1) NOT NULL,
  official_coach TEXT DEFAULT '',
  official_manager TEXT DEFAULT '',
  official_medic TEXT DEFAULT '',
  official_jersey_home TEXT DEFAULT 'Hijau - Putih',
  official_jersey_away TEXT DEFAULT 'Hitam - Emas',
  coach_photo TEXT DEFAULT '',
  manager_photo TEXT DEFAULT '',
  logo TEXT DEFAULT '',
  category TEXT DEFAULT 'SMP',
  players JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Idempotent column migrations for teams
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS logo TEXT DEFAULT '';
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'SMP';
ALTER TABLE public.teams DROP COLUMN IF EXISTS official_phone;

-- 4. MATCHES & SCHEDULE TABLE
CREATE TABLE IF NOT EXISTS public.matches (
  id TEXT PRIMARY KEY,
  home_id TEXT,
  away_id TEXT,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  pitch TEXT DEFAULT 'Lapangan 1',
  stage TEXT DEFAULT 'group',
  group_letter CHAR(1),
  round_name TEXT DEFAULT '',
  status TEXT DEFAULT 'scheduled',
  home_score INT DEFAULT 0,
  away_score INT DEFAULT 0,
  home_score_live INT DEFAULT 0,
  away_score_live INT DEFAULT 0,
  minute_live INT DEFAULT 0,
  penalty_home_score INT DEFAULT NULL,
  penalty_away_score INT DEFAULT NULL,
  penalty_winner TEXT DEFAULT NULL,
  home_placeholder TEXT,
  away_placeholder TEXT,
  scorers JSONB DEFAULT '[]'::jsonb,
  cards JSONB DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Idempotent column migrations for matches
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS penalty_home_score INT DEFAULT NULL;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS penalty_away_score INT DEFAULT NULL;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS penalty_winner TEXT DEFAULT NULL;

-- 5. ACC MOMENTS TABLE
CREATE TABLE IF NOT EXISTS public.moments (
  id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
  title TEXT NOT NULL,
  player TEXT NOT NULL,
  team TEXT NOT NULL,
  category TEXT DEFAULT 'Highlight',
  badge TEXT DEFAULT '🔥 VIRAL GOAL',
  media_url TEXT NOT NULL,
  caption TEXT DEFAULT '',
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. SPONSORS TABLE
CREATE TABLE IF NOT EXISTS public.sponsors (
  id TEXT PRIMARY KEY DEFAULT uuid_generate_v4()::text,
  tier TEXT NOT NULL DEFAULT 'co',
  name TEXT NOT NULL,
  subtitle TEXT DEFAULT '',
  logo_url TEXT NOT NULL,
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =========================================================================
-- 7. ROW LEVEL SECURITY (RLS) - HIGH SECURITY ARCHITECTURE
-- =========================================================================

-- Enable RLS across every single table
ALTER TABLE public.tournament_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsors ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies cleanly before creating
DROP POLICY IF EXISTS "Public Read tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Public Read teams" ON public.teams;
DROP POLICY IF EXISTS "Public Read matches" ON public.matches;
DROP POLICY IF EXISTS "Public Read moments" ON public.moments;
DROP POLICY IF EXISTS "Public Read sponsors" ON public.sponsors;

DROP POLICY IF EXISTS "App All tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "App All teams" ON public.teams;
DROP POLICY IF EXISTS "App All matches" ON public.matches;
DROP POLICY IF EXISTS "App All moments" ON public.moments;
DROP POLICY IF EXISTS "App All sponsors" ON public.sponsors;

DROP POLICY IF EXISTS "Admin All tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Admin All teams" ON public.teams;
DROP POLICY IF EXISTS "Admin All matches" ON public.matches;
DROP POLICY IF EXISTS "Admin All moments" ON public.moments;
DROP POLICY IF EXISTS "Admin All sponsors" ON public.sponsors;

-- A. PUBLIC READ ACCESS: Anyone can view tournament results, standings & photos
CREATE POLICY "Public Read tournament_config" ON public.tournament_config FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public Read teams" ON public.teams FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public Read matches" ON public.matches FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public Read moments" ON public.moments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Public Read sponsors" ON public.sponsors FOR SELECT TO anon, authenticated USING (true);

-- B. AUTHENTICATED ADMIN WRITE ACCESS: Only allowlisted admins in public.admin_users may write
DROP POLICY IF EXISTS "Admin Insert tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Admin Update tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Admin Delete tournament_config" ON public.tournament_config;
CREATE POLICY "Admin Insert tournament_config" ON public.tournament_config FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admin Update tournament_config" ON public.tournament_config FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin Delete tournament_config" ON public.tournament_config FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin Insert teams" ON public.teams;
DROP POLICY IF EXISTS "Admin Update teams" ON public.teams;
DROP POLICY IF EXISTS "Admin Delete teams" ON public.teams;
CREATE POLICY "Admin Insert teams" ON public.teams FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admin Update teams" ON public.teams FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin Delete teams" ON public.teams FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin Insert matches" ON public.matches;
DROP POLICY IF EXISTS "Admin Update matches" ON public.matches;
DROP POLICY IF EXISTS "Admin Delete matches" ON public.matches;
CREATE POLICY "Admin Insert matches" ON public.matches FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admin Update matches" ON public.matches FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin Delete matches" ON public.matches FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin Insert moments" ON public.moments;
DROP POLICY IF EXISTS "Admin Update moments" ON public.moments;
DROP POLICY IF EXISTS "Admin Delete moments" ON public.moments;
CREATE POLICY "Admin Insert moments" ON public.moments FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admin Update moments" ON public.moments FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin Delete moments" ON public.moments FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admin Insert sponsors" ON public.sponsors;
DROP POLICY IF EXISTS "Admin Update sponsors" ON public.sponsors;
DROP POLICY IF EXISTS "Admin Delete sponsors" ON public.sponsors;
CREATE POLICY "Admin Insert sponsors" ON public.sponsors FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "Admin Update sponsors" ON public.sponsors FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Admin Delete sponsors" ON public.sponsors FOR DELETE TO authenticated USING (public.is_admin());

-- =========================================================================
-- 9. REALTIME PUBLICATION ENABLEMENT (IDEMPOTENT CHECK)
-- =========================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'matches') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.matches;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'teams') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.teams;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'moments') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.moments;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'tournament_config') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tournament_config;
  END IF;
EXCEPTION
  WHEN OTHERS THEN NULL;
END $$;

-- =========================================================================
-- 10. STORAGE BUCKET FOR TOURNAMENT ASSETS
-- =========================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('tournament-assets', 'tournament-assets', true)
ON CONFLICT (id) DO NOTHING;

-- Bucket 'tournament-assets' bersifat PUBLIC sehingga URL publik gambar tetap dapat diakses
-- tanpa policy SELECT di storage.objects (mencegah listing seluruh file bucket via API).
DROP POLICY IF EXISTS "Public Read tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Read tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Upload tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Update tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "App Upload tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "App Update tournament-assets" ON storage.objects;

CREATE POLICY "Admin Upload tournament-assets"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'tournament-assets' AND public.is_admin());

CREATE POLICY "Admin Update tournament-assets"
ON storage.objects FOR UPDATE
TO authenticated
USING (bucket_id = 'tournament-assets' AND public.is_admin())
WITH CHECK (bucket_id = 'tournament-assets' AND public.is_admin());

CREATE POLICY "Admin Delete tournament-assets"
ON storage.objects FOR DELETE
TO authenticated
USING (bucket_id = 'tournament-assets' AND public.is_admin());
