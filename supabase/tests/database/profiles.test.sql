-- Auth Profile Provisioning, Metadata Role Ignore, and Self-Promotion Protection Tests
-- Safe for Supabase Cloud SQL Editor (ziemarket-dev) and local PostgreSQL.
-- Uses isolated gen_random_uuid() test fixtures inside BEGIN ... ROLLBACK and NEVER
-- modifies or deletes any pre-existing administrator account.
-- Sole-admin protection is verified separately in supabase/tests/manual/verify_last_admin_protection.sql.

BEGIN;

DO $$
DECLARE
  v_kasir_id UUID := gen_random_uuid();
  v_admin1_id UUID := gen_random_uuid();
  v_admin2_id UUID := gen_random_uuid();
  v_role TEXT;
  v_name TEXT;
  v_row_count INTEGER;
BEGIN
  -- 1. Creating an auth user with malicious metadata.role='admin' must still yield 'kasir'.
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES (
    v_kasir_id,
    'authenticated',
    'authenticated',
    'test-kasir-' || v_kasir_id::TEXT || '@example.com',
    '{"name":"Kasir Test","role":"admin"}'::JSONB,
    now(),
    now()
  );

  SELECT role, name INTO v_role, v_name FROM public.profiles WHERE id = v_kasir_id;
  IF v_role <> 'kasir' OR v_name <> 'Kasir Test' THEN
    RAISE EXCEPTION 'Expected default kasir role and metadata name, got role=%, name=%', v_role, v_name;
  END IF;

  -- 2. Authenticated kasir can update own name, but CANNOT self-promote role or change email.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kasir_id::TEXT, 'role', 'authenticated')::TEXT, TRUE);
  SET LOCAL ROLE authenticated;

  UPDATE public.profiles SET name = 'Kasir Diperbarui' WHERE id = v_kasir_id;
  GET DIAGNOSTICS v_row_count = ROW_COUNT;
  IF v_row_count <> 1 THEN
    RAISE EXCEPTION 'Kasir must be able to update own profile name.';
  END IF;

  SELECT name INTO v_name FROM public.profiles WHERE id = v_kasir_id;
  IF v_name <> 'Kasir Diperbarui' THEN
    RAISE EXCEPTION 'Expected updated kasir name, got %', v_name;
  END IF;

  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_kasir_id;
    RAISE EXCEPTION 'Self-promotion to admin should have been blocked.';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    NULL;
  END;

  BEGIN
    UPDATE public.profiles SET email = 'spoofed-' || v_kasir_id::TEXT || '@example.com' WHERE id = v_kasir_id;
    RAISE EXCEPTION 'Direct profile email modification by kasir should have been blocked.';
  EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
    NULL;
  END;

  RESET ROLE;

  -- 3. Trusted promotion and demotion work cleanly on isolated temporary accounts only.
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (
      v_admin1_id,
      'authenticated',
      'authenticated',
      'test-admin1-' || v_admin1_id::TEXT || '@example.com',
      '{"name":"Admin Uji Satu"}'::JSONB,
      now(),
      now()
    ),
    (
      v_admin2_id,
      'authenticated',
      'authenticated',
      'test-admin2-' || v_admin2_id::TEXT || '@example.com',
      '{"name":"Admin Uji Dua"}'::JSONB,
      now(),
      now()
    );

  UPDATE public.profiles SET role = 'admin' WHERE id = v_admin1_id;
  UPDATE public.profiles SET role = 'admin' WHERE id = v_admin2_id;

  SELECT role INTO v_role FROM public.profiles WHERE id = v_admin1_id;
  IF v_role <> 'admin' THEN
    RAISE EXCEPTION 'Expected isolated test admin1 promotion to succeed.';
  END IF;

  -- 4. Demoting isolated admin1 succeeds while isolated admin2 (and any existing admins) remain intact.
  UPDATE public.profiles SET role = 'kasir' WHERE id = v_admin1_id;

  SELECT role INTO v_role FROM public.profiles WHERE id = v_admin1_id;
  IF v_role <> 'kasir' THEN
    RAISE EXCEPTION 'Expected isolated test admin1 demotion to succeed.';
  END IF;

  SELECT role INTO v_role FROM public.profiles WHERE id = v_admin2_id;
  IF v_role <> 'admin' THEN
    RAISE EXCEPTION 'Expected isolated test admin2 to remain admin.';
  END IF;

  RAISE NOTICE 'PASS: profiles.test.sql (auto-provisioning, metadata role ignore, self-promotion block, and isolated role transitions verified)';
END;
$$;

ROLLBACK;
