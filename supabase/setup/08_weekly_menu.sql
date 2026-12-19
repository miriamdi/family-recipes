-- 8. Weekly menu (lunch + dinner for each day, one dessert and one bread), separate for each person.
-- Run once in the Supabase SQL Editor, AFTER 05_family_key.sql. Nothing to replace in this file.
-- Safe to run again; it also upgrades the first (shared-menu) version of this file.
--
-- Whose menu it is:
--   - a logged-in user whose email is in approved_emails: their own menu, on every device they log in on;
--   - anyone with the family link (family key): a menu for that device (the site keeps a random
--     device id in the browser).
-- Everyone else is refused. The table is reached only through the functions below.
--
-- The menu is a JSON object of recipe ids:
--   { "0-lunch": id, "0-dinner": id, ... "6-dinner": id, "dessert": id, "bread": id }
-- (day 0 = Sunday). Recipes are picked by the tags 'ארוחת צהריים' / 'ארוחת ערב'
-- and the categories 'קינוחים' / 'מאפים ולחמים'.

BEGIN;

CREATE TABLE IF NOT EXISTS public.weekly_menus (
  owner text NOT NULL,                       -- 'user:<user id>' or 'device:<device id>'
  week_start date NOT NULL,                  -- the Sunday of that week
  menu jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, week_start)
);

-- Upgrade from the shared-menu version: one menu per owner instead of one per family.
ALTER TABLE public.weekly_menus ADD COLUMN IF NOT EXISTS owner text;
DELETE FROM public.weekly_menus WHERE owner IS NULL;
ALTER TABLE public.weekly_menus ALTER COLUMN owner SET NOT NULL;
ALTER TABLE public.weekly_menus DROP COLUMN IF EXISTS updated_by;
ALTER TABLE public.weekly_menus DROP CONSTRAINT IF EXISTS weekly_menus_pkey;
ALTER TABLE public.weekly_menus ADD PRIMARY KEY (owner, week_start);
DROP FUNCTION IF EXISTS public.get_weekly_menu(text, date, jsonb);
DROP FUNCTION IF EXISTS public.set_weekly_menu(text, date, jsonb, boolean, text);
DROP FUNCTION IF EXISTS public.can_use_family_menu(text);

-- No direct access from the website: only through the functions below.
ALTER TABLE public.weekly_menus ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_menus FROM anon, authenticated;

-- Whose menu this request is about, or NULL when not allowed.
CREATE OR REPLACE FUNCTION public.weekly_menu_owner(p_key text, p_device text)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.approved_emails
      WHERE lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    ) THEN 'user:' || auth.uid()::text
    WHEN public.check_family_key(p_key) AND p_device ~ '^[A-Za-z0-9-]{8,64}$'
      THEN 'device:' || p_device
  END;
$$;
REVOKE ALL ON FUNCTION public.weekly_menu_owner(text, text) FROM public;

-- Returns this week's menu. If there is none yet, stores p_initial (a random menu made by the
-- website) and returns it.
CREATE OR REPLACE FUNCTION public.get_weekly_menu(p_key text, p_device text, p_week_start date, p_initial jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  who text := public.weekly_menu_owner(p_key, p_device);
  result jsonb;
BEGIN
  IF who IS NULL THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_initial IS NOT NULL AND jsonb_typeof(p_initial) = 'object' AND length(p_initial::text) <= 5000 THEN
    INSERT INTO public.weekly_menus (owner, week_start, menu)
    VALUES (who, p_week_start, p_initial)
    ON CONFLICT (owner, week_start) DO NOTHING;
  END IF;
  SELECT menu INTO result FROM public.weekly_menus WHERE owner = who AND week_start = p_week_start;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_weekly_menu(text, text, date, jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.get_weekly_menu(text, text, date, jsonb) TO anon, authenticated;

-- Changes some slots (p_changes = { "3-dinner": id, ... }) or, with p_replace, the whole menu.
CREATE OR REPLACE FUNCTION public.set_weekly_menu(p_key text, p_device text, p_week_start date, p_changes jsonb, p_replace boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  who text := public.weekly_menu_owner(p_key, p_device);
  result jsonb;
BEGIN
  IF who IS NULL THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' OR length(p_changes::text) > 5000 THEN
    RAISE EXCEPTION 'invalid menu' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.weekly_menus (owner, week_start, menu, updated_at)
  VALUES (who, p_week_start, p_changes, now())
  ON CONFLICT (owner, week_start) DO UPDATE
    SET menu = CASE WHEN p_replace THEN EXCLUDED.menu ELSE public.weekly_menus.menu || EXCLUDED.menu END,
        updated_at = now()
  RETURNING menu INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.set_weekly_menu(text, text, date, jsonb, boolean) FROM public;
GRANT EXECUTE ON FUNCTION public.set_weekly_menu(text, text, date, jsonb, boolean) TO anon, authenticated;

COMMIT;

-- Optional cleanup of old weeks:
-- DELETE FROM public.weekly_menus WHERE week_start < now() - interval '1 year';
