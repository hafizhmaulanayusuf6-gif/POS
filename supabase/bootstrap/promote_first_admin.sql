-- One-time Initial Admin Bootstrap SQL Template for ZieMarket
--
-- IMPORTANT:
-- 1. Create the first Auth user via Supabase Dashboard -> Authentication -> Users -> Add user
--    (or local Studio at http://127.0.0.1:54323). The auth trigger will create their profile
--    automatically with the default role 'kasir'.
-- 2. Copy the verified UUID of that user from auth.users.
-- 3. Replace <REPLACE_WITH_VERIFIED_AUTH_USER_UUID> below with that exact UUID.
-- 4. Run this script ONCE in Supabase SQL Editor (postgres / service_role context).
-- 5. Never commit a real production UUID or password into version control.

BEGIN;

DO $$
DECLARE
  v_target_user_id UUID := 'c7fdf1c5-5e18-43fc-af17-ad3f73072a3f'::UUID;
  v_auth_email TEXT;
BEGIN
  SELECT email
  INTO v_auth_email
  FROM auth.users
  WHERE id = v_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auth user % tidak ditemukan di auth.users.', v_target_user_id;
  END IF;

  UPDATE public.profiles
  SET role = 'admin'
  WHERE id = v_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil untuk user % tidak ditemukan di public.profiles.', v_target_user_id;
  END IF;

  RAISE NOTICE 'User % (%) berhasil dipromosikan menjadi admin.', v_target_user_id, v_auth_email;
END;
$$;

-- Verification query: confirm exactly the intended admin account exists.
SELECT id, name, email, role, created_at
FROM public.profiles
WHERE role = 'admin'
ORDER BY created_at ASC;

COMMIT;
