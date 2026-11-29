-- =========================================================================
-- MIGRASI KOTAK SARAN PENGUNJUNG (SUGGESTION BOX) — FOOTER DESIGN SKILL
-- ACC Al-Fayyadh Champions Cup 2026
-- Prasyarat: fungsi public.is_admin() sudah tersedia (dari 20261129_harden_rls.sql)
-- Target: Jalankan MANUAL di Supabase Dashboard -> SQL Editor
-- Keamanan:
--   - Pengunjung publik (anon/authenticated) HANYA bisa INSERT (handled = false)
--   - Publik TIDAK BISA membaca (SELECT), mengubah (UPDATE), atau menghapus (DELETE)
--   - Hanya Panitia terautentikasi (public.is_admin()) yang bisa membaca & mengelola saran
--   - Panjang field dijaga di level database dengan CHECK constraint + throttle 20/menit
-- =========================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.suggestions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  category   text NOT NULL CHECK (char_length(category) BETWEEN 1 AND 60),
  message    text NOT NULL CHECK (char_length(message)  BETWEEN 10 AND 500),
  author     text          CHECK (author IS NULL OR char_length(author) <= 60),
  handled    boolean NOT NULL DEFAULT false
);

ALTER TABLE public.suggestions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public insert suggestions" ON public.suggestions;
CREATE POLICY "Public insert suggestions" ON public.suggestions
  FOR INSERT TO anon, authenticated
  WITH CHECK (handled = false);

DROP POLICY IF EXISTS "Admin read suggestions"   ON public.suggestions;
DROP POLICY IF EXISTS "Admin update suggestions" ON public.suggestions;
DROP POLICY IF EXISTS "Admin delete suggestions" ON public.suggestions;

CREATE POLICY "Admin read suggestions" ON public.suggestions
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY "Admin update suggestions" ON public.suggestions
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Admin delete suggestions" ON public.suggestions
  FOR DELETE TO authenticated
  USING (public.is_admin());

-- Pembatas banjir kiriman publik: maksimal 20 kiriman per menit secara global
CREATE OR REPLACE FUNCTION public.suggestions_throttle() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.suggestions WHERE created_at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'Terlalu banyak saran masuk, coba lagi sebentar lagi' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS suggestions_throttle ON public.suggestions;
CREATE TRIGGER suggestions_throttle
  BEFORE INSERT ON public.suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.suggestions_throttle();

COMMIT;
