-- 8. Weekly family menu (lunch + dinner for each day, one dessert and one bread).
-- Run once in the Supabase SQL Editor, AFTER 05_family_key.sql. Nothing to replace in this file.
--
-- One menu per week, shared by the whole family. It is read and changed only through the
-- functions below, which allow: whoever has the family link (family key), and logged-in users
-- whose email is in approved_emails. Everyone else gets an error.
--
-- The menu is a JSON object of recipe ids:
--   { "0-lunch": id, "0-dinner": id, ... "6-dinner": id, "dessert": id, "bread": id }
-- (day 0 = Sunday). Recipes are picked by the tags 'ארוחת צהריים' / 'ארוחת ערב'
-- and the categories 'קינוחים' / 'מאפים ולחמים'.

BEGIN;

CREATE TABLE IF NOT EXISTS public.weekly_menus (
  week_start date PRIMARY KEY,               -- the Sunday of that week
  menu jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

-- No direct access from the website: only through the functions below.
ALTER TABLE public.weekly_menus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_menus FROM anon, authenticated;

-- True for the family link or a logged-in approved user.
CREATE OR REPLACE FUNCTION public.can_use_family_menu(p_key text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.check_family_key(p_key)
      OR EXISTS (
        SELECT 1 FROM public.approved_emails
        WHERE lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      );
$$;
REVOKE ALL ON FUNCTION public.can_use_family_menu(text) FROM public;
GRANT EXECUTE ON FUNCTION public.can_use_family_menu(text) TO anon, authenticated;

-- Returns this week's menu. If the week has none yet, stores p_initial (a random menu made
-- by the website) and returns it. When two devices open a new week together, both get the same one.
CREATE OR REPLACE FUNCTION public.get_weekly_menu(p_key text, p_week_start date, p_initial jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT public.can_use_family_menu(p_key) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_initial IS NOT NULL AND jsonb_typeof(p_initial) = 'object' THEN
    INSERT INTO public.weekly_menus (week_start, menu)
    VALUES (p_week_start, p_initial)
    ON CONFLICT (week_start) DO NOTHING;
  END IF;
  SELECT menu INTO result FROM public.weekly_menus WHERE week_start = p_week_start;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_weekly_menu(text, date, jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.get_weekly_menu(text, date, jsonb) TO anon, authenticated;

-- Changes some slots (p_changes = { "3-dinner": id, ... }) or, with p_replace, the whole menu.
-- Only the given slots change, so two people editing different days don't overwrite each other.
CREATE OR REPLACE FUNCTION public.set_weekly_menu(p_key text, p_week_start date, p_changes jsonb, p_replace boolean DEFAULT false, p_updated_by text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT public.can_use_family_menu(p_key) THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' OR length(p_changes::text) > 5000 THEN
    RAISE EXCEPTION 'invalid menu' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.weekly_menus (week_start, menu, updated_at, updated_by)
  VALUES (p_week_start, p_changes, now(), left(p_updated_by, 80))
  ON CONFLICT (week_start) DO UPDATE
    SET menu = CASE WHEN p_replace THEN EXCLUDED.menu ELSE public.weekly_menus.menu || EXCLUDED.menu END,
        updated_at = now(),
        updated_by = EXCLUDED.updated_by
  RETURNING menu INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.set_weekly_menu(text, date, jsonb, boolean, text) FROM public;
GRANT EXECUTE ON FUNCTION public.set_weekly_menu(text, date, jsonb, boolean, text) TO anon, authenticated;

COMMIT;

-- Optional cleanup of old weeks:
-- DELETE FROM public.weekly_menus WHERE week_start < now() - interval '1 year';
