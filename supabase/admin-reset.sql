-- =========================================================================
-- PROSEDUR MANUAL RESET PERTANDINGAN TURNAMEN (PENGGANTI PIN "9999" DI KLIEN)
-- ACC Al-Fayyadh Champions Cup 2026
--
-- PERINGATAN KERAS:
-- 1. JANGAN pernah menjalankan file ini secara otomatis atau saat turnamen berlangsung!
-- 2. Script ini mengosongkan seluruh skor, status pertandingan, pencetak gol,
--    kartu pelanggaran, dan penalti di tabel `public.matches` kembali ke kondisi awal ('upcoming').
-- 3. Jalankan HANYA oleh Pemilik / Admin Database resmi lewat Supabase Dashboard -> SQL Editor
--    (disarankan backup/export data terlebih dahulu).
-- =========================================================================

BEGIN;

-- Pastikan preview jumlah baris sebelum reset (opsional, hapus komentar untuk cek):
-- SELECT count(*) AS total_matches, count(*) FILTER (WHERE status <> 'upcoming') AS non_upcoming FROM public.matches;

UPDATE public.matches
SET
  status = 'upcoming',
  home_score = 0,
  away_score = 0,
  home_score_live = 0,
  away_score_live = 0,
  minute_live = 0,
  penalty_home_score = NULL,
  penalty_away_score = NULL,
  penalty_winner = NULL,
  scorers = '[]'::jsonb,
  cards = '[]'::jsonb,
  updated_at = NOW();

-- Cek hasil reset (semua status harus 'upcoming' dengan skor 0):
SELECT status, COUNT(*) AS jumlah_laga
FROM public.matches
GROUP BY status
ORDER BY status;

COMMIT;
-- Jika ingin membatalkan sebelum COMMIT, ganti COMMIT; dengan ROLLBACK;
