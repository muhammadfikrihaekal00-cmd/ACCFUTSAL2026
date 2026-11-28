-- =========================================================================
-- MIGRASI KEAMANAN RLS & AUTENTIKASI PANITIA (F-01, F-02)
-- ACC Al-Fayyadh Champions Cup 2026
-- Target: Jalankan MANUAL oleh Pemilik via Supabase Dashboard -> SQL Editor
-- Catatan: 100% Idempoten (aman dijalankan ulang berkali-kali). TIDAK dijalankan otomatis.
-- Catatan penting: Tidak menyentuh fungsi `rls_auto_enable` maupun kolom `official_phone`.
-- Verifikasi pasca-migrasi tersedia di file terpisah: `supabase/verify_rls.sql`
-- =========================================================================

BEGIN;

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

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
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
-- Catatan untuk Pemilik:
-- - Bucket 'tournament-assets' sudah diset PUBLIC, sehingga URL gambar publik dari getPublicUrl()
--   tetap bisa diakses langsung lewat HTTP GET tanpa policy SELECT di storage.objects.
-- - Jangan membuat policy SELECT publik di storage.objects agar klien anon tidak bisa melakukan
--   directory listing (.list()) atas seluruh isi bucket.
-- - Atur batas ukuran file (5 MB) dan Allowed MIME Types ('image/jpeg', 'image/png', 'image/webp')
--   langsung di Dashboard Supabase -> Storage -> Edit bucket.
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

-- 9. HAPUS RPC LAMA BERBASIS PIN BERDASARKAN NAMA LEWAT pg_proc (TANPA REVOKE)
-- Aman bila hanya sebagian fungsi yang ada di database (mis. hanya secure_update_match),
-- dan tidak menyentuh rls_auto_enable maupun fungsi lain di luar daftar.
DO $$
DECLARE
  v_func RECORD;
BEGIN
  FOR v_func IN
    SELECT p.oid::regprocedure AS func_signature
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'secure_update_match',
        'secure_upsert_match',
        'secure_upsert_team',
        'secure_update_config',
        '_verify_admin_pin'
      )
  LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || v_func.func_signature;
  END LOOP;
END $$;

COMMIT;

-- =========================================================================
-- LANGKAH MANUAL PASCA-MIGRASI (JALANKAN DI SQL EDITOR, JANGAN COMMIT EMAIL KE GIT):
-- 1) Daftarkan akun email admin resmi:
--    INSERT INTO public.admin_users (email) VALUES ('email-panitia@domain.com')
--    ON CONFLICT (email) DO NOTHING;
-- 2) Jalankan query pengecekan di file terpisah `supabase/verify_rls.sql`.
-- =========================================================================

-- =========================================================================
-- CATATAN ROLLBACK (HANYA BILA TERJADI KENDALA DARURAT)
-- =========================================================================
-- Untuk menonaktifkan pengecekan daftar email admin sementara tanpa membuka anon:
--   BEGIN;
--   CREATE OR REPLACE FUNCTION public.is_admin() RETURNS boolean
--   LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
--     SELECT auth.role() = 'authenticated';
--   $$;
--   REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
--   GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
--   COMMIT;
--
-- Untuk menambah kembali admin darurat:
--   INSERT INTO public.admin_users (email) VALUES ('admin-pengganti@domain.com') ON CONFLICT DO NOTHING;
