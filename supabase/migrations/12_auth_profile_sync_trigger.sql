-- ==============================================================================
-- Migration: 12_auth_profile_sync_trigger.sql
-- Description: Automatically synchronizes new Supabase Auth signups (auth.users)
--              into public.profiles (so profile creation succeeds reliably across
--              email confirmation and password reset recovery flows without
--              relying solely on the first client-side login) and backfills any
--              existing auth.users missing a public.profiles row.
-- Safe & Idempotent: Yes (CREATE OR REPLACE FUNCTION, DROP TRIGGER IF EXISTS,
--                    ON CONFLICT (id) DO NOTHING)
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_raw_username text;
  v_candidate_username text;
  v_locale text;
  v_role text;
  v_has_any_profile boolean;
BEGIN
  v_raw_username := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'username', '')), '');
  IF v_raw_username IS NULL THEN
    v_raw_username := NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), '');
  END IF;
  IF v_raw_username IS NULL THEN
    v_raw_username := 'Adventurer';
  END IF;

  v_locale := COALESCE(NEW.raw_user_meta_data->>'locale', 'en');
  IF v_locale NOT IN ('tr', 'en') THEN
    v_locale := 'en';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.profiles) INTO v_has_any_profile;
  IF NOT v_has_any_profile THEN
    v_role := 'admin';
  ELSE
    v_role := 'player';
  END IF;

  v_candidate_username := v_raw_username;
  IF EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.username = v_candidate_username AND p.id <> NEW.id
  ) THEN
    v_candidate_username := v_raw_username || '_' || LEFT(REPLACE(NEW.id::text, '-', ''), 6);
  END IF;

  INSERT INTO public.profiles (id, username, role, locale)
  VALUES (NEW.id, v_candidate_username, v_role, v_locale)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Backfill any existing auth.users rows that do not yet have a public.profiles record
DO $$
DECLARE
  u record;
  v_raw_username text;
  v_candidate_username text;
  v_locale text;
  v_role text;
  v_has_any_profile boolean;
BEGIN
  FOR u IN
    SELECT au.id, au.email, au.raw_user_meta_data, au.created_at
    FROM auth.users au
    LEFT JOIN public.profiles p ON p.id = au.id
    WHERE p.id IS NULL
    ORDER BY au.created_at ASC
  LOOP
    v_raw_username := NULLIF(BTRIM(COALESCE(u.raw_user_meta_data->>'username', '')), '');
    IF v_raw_username IS NULL THEN
      v_raw_username := NULLIF(SPLIT_PART(COALESCE(u.email, ''), '@', 1), '');
    END IF;
    IF v_raw_username IS NULL THEN
      v_raw_username := 'Adventurer';
    END IF;

    v_locale := COALESCE(u.raw_user_meta_data->>'locale', 'en');
    IF v_locale NOT IN ('tr', 'en') THEN
      v_locale := 'en';
    END IF;

    SELECT EXISTS (SELECT 1 FROM public.profiles) INTO v_has_any_profile;
    IF NOT v_has_any_profile THEN
      v_role := 'admin';
    ELSE
      v_role := 'player';
    END IF;

    v_candidate_username := v_raw_username;
    IF EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.username = v_candidate_username AND p.id <> u.id
    ) THEN
      v_candidate_username := v_raw_username || '_' || LEFT(REPLACE(u.id::text, '-', ''), 6);
    END IF;

    INSERT INTO public.profiles (id, username, role, locale)
    VALUES (u.id, v_candidate_username, v_role, v_locale)
    ON CONFLICT (id) DO NOTHING;
  END LOOP;
END;
$$;
