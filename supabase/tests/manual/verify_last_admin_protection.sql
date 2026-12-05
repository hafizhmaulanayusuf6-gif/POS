-- Read-Only-by-Default Verification: Last Administrator Protection (guard_profile_mutations)
-- Target: Supabase SQL Editor (default role: postgres) on ziemarket-dev (pjqqnjducyfqftimlxxd)
--
-- Safety guarantee:
-- - Wrapped in BEGIN ... ROLLBACK so NO permanent database changes are ever committed.
-- - Each destructive attempt runs inside a nested PL/pgSQL EXCEPTION block (implicit SAVEPOINT).
-- - If an attempt unexpectedly succeeds, the script raises an exception and rolls back completely.
-- - Run manually in Supabase SQL Editor when exactly 1 administrator exists.

BEGIN;

DO $$
DECLARE
  v_admin_count BIGINT;
  v_sole_admin_id UUID;
  v_demote_blocked BOOLEAN := FALSE;
  v_delete_blocked BOOLEAN := FALSE;
BEGIN
  SELECT pg_catalog.count(*)
  INTO v_admin_count
  FROM public.profiles
  WHERE role = 'admin';

  IF v_admin_count = 0 THEN
    RAISE EXCEPTION 'Tidak ada akun admin di public.profiles. Selesaikan bootstrap admin pertama terlebih dahulu.';
  END IF;

  IF v_admin_count > 1 THEN
    RAISE NOTICE 'SKIP: Saat ini terdapat % akun admin. Uji proteksi admin terakhir hanya dapat dijalankan saat tepat ada 1 akun admin. Tidak ada data yang diubah.', v_admin_count;
    RETURN;
  END IF;

  SELECT id
  INTO v_sole_admin_id
  FROM public.profiles
  WHERE role = 'admin'
  LIMIT 1;

  -- Check 1: Demoting the sole remaining admin must be rejected by guard_profile_mutations().
  BEGIN
    UPDATE public.profiles
    SET role = 'kasir'
    WHERE id = v_sole_admin_id;

    RAISE EXCEPTION 'FAIL: Penurunan role admin terakhir seharusnya ditolak oleh trigger.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM ILIKE '%Minimal harus ada satu akun admin%' THEN
      v_demote_blocked := TRUE;
    ELSE
      RAISE;
    END IF;
  END;

  -- Check 2: Deleting the sole remaining admin (via auth.users cascade) must be rejected.
  BEGIN
    DELETE FROM auth.users
    WHERE id = v_sole_admin_id;

    RAISE EXCEPTION 'FAIL: Penghapusan admin terakhir seharusnya ditolak oleh trigger.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM ILIKE '%Minimal harus ada satu akun admin%' THEN
      v_delete_blocked := TRUE;
    ELSE
      RAISE;
    END IF;
  END;

  IF NOT (v_demote_blocked AND v_delete_blocked) THEN
    RAISE EXCEPTION 'FAIL: Proteksi admin terakhir tidak terpicu sesuai harapan.';
  END IF;

  RAISE NOTICE 'PASS: guard_profile_mutations() menolak penurunan role dan penghapusan admin terakhir (%) tanpa mengubah data.', v_sole_admin_id;
END;
$$;

ROLLBACK;
