-- Migration 02: Profiles table and automatic Supabase Auth provisioning triggers
-- Every new auth.users row receives a public.profiles row with default role 'kasir'.
-- Client-supplied user_metadata.role is intentionally ignored to prevent privilege escalation.

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 255),
  email TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(email)) BETWEEN 3 AND 255),
  role TEXT NOT NULL DEFAULT 'kasir' CHECK (role IN ('admin', 'kasir')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_email_lower
  ON public.profiles (pg_catalog.lower(pg_catalog.btrim(email)));

CREATE INDEX IF NOT EXISTS idx_profiles_role
  ON public.profiles (role);

DROP TRIGGER IF EXISTS trg_profiles_set_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- SECURITY DEFINER is required because this trigger executes inside auth.users context
-- and inserts into public.profiles regardless of the calling session role.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_name TEXT;
  v_safe_name TEXT;
  v_safe_email TEXT;
BEGIN
  v_safe_email := pg_catalog.lower(
    pg_catalog.btrim(COALESCE(NEW.email, NEW.id::text || '@invalid.local'))
  );

  v_raw_name := pg_catalog.btrim(
    COALESCE(
      NEW.raw_user_meta_data ->> 'name',
      NEW.raw_user_meta_data ->> 'full_name',
      ''
    )
  );

  IF v_raw_name = '' THEN
    v_raw_name := pg_catalog.split_part(v_safe_email, '@', 1);
  END IF;

  v_safe_name := pg_catalog.left(
    COALESCE(NULLIF(pg_catalog.btrim(v_raw_name), ''), 'Pengguna Baru'),
    255
  );

  -- Always enforce 'kasir' regardless of any user_metadata.role value.
  INSERT INTO public.profiles (id, name, email, role)
  VALUES (NEW.id, v_safe_name, v_safe_email, 'kasir')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Keep mirrored profiles.email aligned when auth.users.email changes via Auth Admin.
CREATE OR REPLACE FUNCTION public.sync_auth_user_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email AND NEW.email IS NOT NULL THEN
    UPDATE public.profiles
    SET email = pg_catalog.lower(pg_catalog.btrim(NEW.email))
    WHERE id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_auth_user_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_auth_user_email();
