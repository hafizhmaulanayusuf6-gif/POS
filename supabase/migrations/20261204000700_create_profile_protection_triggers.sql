-- Migration 07: Profile mutation protection and concurrent-safe last-admin guard
-- Blocks client-side self-promotion and prevents concurrent demotion/deletion of the last admin.

CREATE OR REPLACE FUNCTION public.guard_profile_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_is_trusted_actor BOOLEAN;
  v_remaining_admins BIGINT;
BEGIN
  -- Trusted actors: PostgreSQL superuser/migration role, Supabase auth admin, or service_role JWT.
  v_is_trusted_actor :=
    (current_user IN ('postgres', 'supabase_admin', 'supabase_auth_admin'))
    OR (COALESCE(auth.role(), '') = 'service_role');

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'ID profil tidak dapat diubah.'
        USING ERRCODE = '42501';
    END IF;

    IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.email IS DISTINCT FROM OLD.email)
       AND NOT v_is_trusted_actor THEN
      RAISE EXCEPTION 'Perubahan peran atau email hanya dapat dilakukan oleh administrator.'
        USING ERRCODE = '42501';
    END IF;

    IF OLD.role = 'admin' AND NEW.role <> 'admin' THEN
      -- Serialize concurrent admin demotions/deletions across transactions.
      PERFORM pg_catalog.pg_advisory_xact_lock(728391045);

      SELECT pg_catalog.count(*)
      INTO v_remaining_admins
      FROM public.profiles
      WHERE role = 'admin'
        AND id <> OLD.id;

      IF v_remaining_admins < 1 THEN
        RAISE EXCEPTION 'Minimal harus ada satu akun admin.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'admin' THEN
      -- Serialize concurrent admin deletions/demotions (including cascades from auth.users).
      PERFORM pg_catalog.pg_advisory_xact_lock(728391045);

      SELECT pg_catalog.count(*)
      INTO v_remaining_admins
      FROM public.profiles
      WHERE role = 'admin'
        AND id <> OLD.id;

      IF v_remaining_admins < 1 THEN
        RAISE EXCEPTION 'Minimal harus ada satu akun admin.'
          USING ERRCODE = 'P0001';
      END IF;
    END IF;

    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_profile_mutations() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_guard_mutations ON public.profiles;
CREATE TRIGGER trg_profiles_guard_mutations
  BEFORE UPDATE OR DELETE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_mutations();
