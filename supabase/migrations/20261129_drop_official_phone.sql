-- =========================================================================
-- DROP KOLOM official_phone PADA TABEL public.teams (IDEMPOTEN)
-- ACC Al-Fayyadh Champions Cup 2026
-- Target: Jalankan MANUAL di Supabase Dashboard -> SQL Editor
-- Prasyarat: Kolom `official_phone` sudah tidak digunakan di frontend.
-- =========================================================================

BEGIN;

ALTER TABLE public.teams
  DROP COLUMN IF EXISTS official_phone;

COMMIT;

-- =========================================================================
-- VERIFIKASI:
--   Jalankan `supabase/verify_rls.sql` query #3 (harus mengembalikan 0 baris).
--
-- ROLLBACK DARURAT (bila sewaktu-waktu diperlukan lagi):
--   BEGIN;
--   ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS official_phone TEXT DEFAULT '';
--   COMMIT;
-- =========================================================================
