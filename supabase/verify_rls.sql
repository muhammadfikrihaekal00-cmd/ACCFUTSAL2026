-- =========================================================================
-- VERIFIKASI PASCA-MIGRASI RLS & KEAMANAN FUNGSI
-- ACC Al-Fayyadh Champions Cup 2026
-- Target: Jalankan MANUAL di Supabase Dashboard -> SQL Editor
--         SETELAH menjalankan `supabase/migrations/20261129_harden_rls.sql`
-- =========================================================================

-- 1. Pastikan RLS aktif (relrowsecurity = true) pada semua tabel utama & admin_users
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN ('admin_users', 'tournament_config', 'teams', 'matches', 'moments', 'sponsors')
ORDER BY c.relname;

-- 2. Pastikan tidak ada policy longgar ('Admin All ...' atau USING (true) untuk tulis)
SELECT
  schemaname,
  tablename,
  policyname,
  cmd,
  roles,
  qual,
  with_check
FROM pg_catalog.pg_policies
WHERE schemaname IN ('public', 'storage')
  AND tablename IN ('admin_users', 'tournament_config', 'teams', 'matches', 'moments', 'sponsors', 'objects')
ORDER BY schemaname, tablename, policyname;

-- 3. Pastikan admin_pin_hash dan official_phone sudah terhapus (harus 0 baris setelah drop_official_phone)
SELECT
  table_name,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'tournament_config' AND column_name = 'admin_pin_hash')
    OR (table_name = 'teams' AND column_name = 'official_phone')
  );

-- 4. Pastikan RPC lama berbasis PIN sudah terhapus dari public (harus 0 baris)
SELECT
  p.proname AS legacy_function_still_exists,
  p.oid::regprocedure AS signature
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'secure_update_match',
    'secure_upsert_match',
    'secure_upsert_team',
    'secure_update_config',
    '_verify_admin_pin'
  );

-- 5. Cek hak eksekusi public.is_admin() (anon & PUBLIC harus false, authenticated true)
SELECT
  has_function_privilege('anon', 'public.is_admin()', 'EXECUTE') AS anon_can_exec_is_admin,
  has_function_privilege('authenticated', 'public.is_admin()', 'EXECUTE') AS authenticated_can_exec_is_admin;
