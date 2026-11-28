-- =========================================================================
-- MIGRASI KEAMANAN RLS & AUTENTIKASI PANITIA (F-01, F-02)
-- ACC Al-Fayyadh Champions Cup 2026
-- Target: Jalankan MANUAL oleh Pemilik via Supabase Dashboard -> SQL Editor
-- Catatan: 100% Idempoten (aman dijalankan ulang). TIDAK dijalankan otomatis.
-- =========================================================================

-- 1. TABEL DAFTAR ADMIN RESMI (kosong by default - isi email admin via SQL Editor)
CREATE TABLE IF NOT EXISTS public.admin_users (
  email TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Aktifkan RLS tanpa policy API publik sehingga tabel admin_users tidak bisa dibaca/diubah lewat API klien
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- 2. FUNGSI PEMERIKSA ADMIN TERPUSAT (SECURITY DEFINER + search_path terkunci)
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

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 3. HAPUS KOLOM admin_pin_hash YANG SUDAH USANG (AUTENTIKASI KINI VIA SUPABASE AUTH)
ALTER TABLE public.tournament_config DROP COLUMN IF EXISTS admin_pin_hash;

-- 4. AKTIFKAN ROW LEVEL SECURITY DI SELURUH TABEL TURNAMEN
ALTER TABLE public.tournament_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponsors ENABLE ROW LEVEL SECURITY;

-- 5. HAPUS POLICY LAMA YANG TERLALU LONGGAR (TO authenticated USING (true) / App All)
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

DROP POLICY IF EXISTS "Admin Insert tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Admin Update tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Admin Delete tournament_config" ON public.tournament_config;
DROP POLICY IF EXISTS "Admin Insert teams" ON public.teams;
DROP POLICY IF EXISTS "Admin Update teams" ON public.teams;
DROP POLICY IF EXISTS "Admin Delete teams" ON public.teams;
DROP POLICY IF EXISTS "Admin Insert matches" ON public.matches;
DROP POLICY IF EXISTS "Admin Update matches" ON public.matches;
DROP POLICY IF EXISTS "Admin Delete matches" ON public.matches;
DROP POLICY IF EXISTS "Admin Insert moments" ON public.moments;
DROP POLICY IF EXISTS "Admin Update moments" ON public.moments;
DROP POLICY IF EXISTS "Admin Delete moments" ON public.moments;
DROP POLICY IF EXISTS "Admin Insert sponsors" ON public.sponsors;
DROP POLICY IF EXISTS "Admin Update sponsors" ON public.sponsors;
DROP POLICY IF EXISTS "Admin Delete sponsors" ON public.sponsors;

-- 6. POLICY BACA PUBLIK (anon & authenticated hanya SELECT pada data turnamen)
CREATE POLICY "Public Read tournament_config"
  ON public.tournament_config FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public Read teams"
  ON public.teams FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public Read matches"
  ON public.matches FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public Read moments"
  ON public.moments FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public Read sponsors"
  ON public.sponsors FOR SELECT
  TO anon, authenticated
  USING (true);

-- Catatan kolom `official_phone` pada tabel `teams`:
-- Frontend selalu mengosongkannya saat sync, namun jika Anda belum ingin menghapus kolom tersebut
-- dari Postgres atau masih membutuhkannya di internal SQL, tanyakan/evaluasi sebelum DROP COLUMN.

-- 7. POLICY TULIS KHUSUS ADMIN TERVERIFIKASI (public.is_admin())
-- tournament_config
CREATE POLICY "Admin Insert tournament_config"
  ON public.tournament_config FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Update tournament_config"
  ON public.tournament_config FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Delete tournament_config"
  ON public.tournament_config FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- teams
CREATE POLICY "Admin Insert teams"
  ON public.teams FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Update teams"
  ON public.teams FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Delete teams"
  ON public.teams FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- matches
CREATE POLICY "Admin Insert matches"
  ON public.matches FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Update matches"
  ON public.matches FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Delete matches"
  ON public.matches FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- moments
CREATE POLICY "Admin Insert moments"
  ON public.moments FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Update moments"
  ON public.moments FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Delete moments"
  ON public.moments FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- sponsors
CREATE POLICY "Admin Insert sponsors"
  ON public.sponsors FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Update sponsors"
  ON public.sponsors FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin Delete sponsors"
  ON public.sponsors FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 8. HARDEN STORAGE BUCKET 'tournament-assets'
-- Catatan untuk Pemilik: Atur batas ukuran file (mis. 5 MB) dan Allowed MIME Types
-- ('image/jpeg', 'image/png', 'image/webp') langsung di Dashboard Supabase -> Storage -> Bucket Settings.
DROP POLICY IF EXISTS "Public Read tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Upload tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Update tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "App Upload tournament-assets" ON storage.objects;
DROP POLICY IF EXISTS "App Update tournament-assets" ON storage.objects;

CREATE POLICY "Public Read tournament-assets"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'tournament-assets');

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

-- 9. CABUT & HAPUS RPC LAMA BERBASIS PIN (SUDAH TIDAK DIPAKAI FRONTEND)
REVOKE ALL ON FUNCTION public._verify_admin_pin(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.secure_update_match(TEXT, INT, INT, INT, INT, INT, TEXT, JSONB, JSONB, INT, INT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.secure_upsert_match(JSONB, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.secure_upsert_team(JSONB, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.secure_update_config(JSONB, TEXT) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.secure_update_match(TEXT, INT, INT, INT, INT, INT, TEXT, JSONB, JSONB, INT, INT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.secure_upsert_match(JSONB, TEXT);
DROP FUNCTION IF EXISTS public.secure_upsert_team(JSONB, TEXT);
DROP FUNCTION IF EXISTS public.secure_update_config(JSONB, TEXT);
DROP FUNCTION IF EXISTS public._verify_admin_pin(TEXT);

-- =========================================================================
-- CONTOH PENGISIAN ADMIN (JALANKAN MANUAL DI SQL EDITOR, JANGAN COMMIT KE GIT):
--   INSERT INTO public.admin_users (email) VALUES ('email-panitia@domain.com')
--   ON CONFLICT (email) DO NOTHING;
-- =========================================================================

-- =========================================================================
-- 10. BAGIAN VERIFIKASI (JALANKAN SETELAH MIGRASI UNTUK MEMASTIKAN AKTIF)
-- =========================================================================
-- Cek apakah RLS aktif di semua tabel (relrowsecurity harus TRUE):
SELECT n.nspname AS schema_name, c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN ('admin_users', 'tournament_config', 'teams', 'matches', 'moments', 'sponsors')
ORDER BY c.relname;

-- Cek daftar policy aktif (pastikan tidak ada lagi policy 'Admin All ...' dengan qual = 'true'):
SELECT schemaname, tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
  AND tablename IN ('admin_users', 'tournament_config', 'teams', 'matches', 'moments', 'sponsors', 'objects')
ORDER BY schemaname, tablename, policyname;

-- =========================================================================
-- 11. BAGIAN ROLLBACK (HANYA BILA TERJADI KENDALA DARURAT)
-- =========================================================================
-- Untuk menonaktifkan pengecekan daftar email admin sementara tanpa membuka anon:
--   CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
--   LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
--     SELECT auth.role() = 'authenticated';
--   $$;
-- Untuk menambah kembali admin darurat:
--   INSERT INTO public.admin_users (email) VALUES ('admin-pengganti@domain.com') ON CONFLICT DO NOTHING;
