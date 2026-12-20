-- 9. Site analytics (visits, hours, most-opened recipes, searches) for the admin's #/stats page.
-- Before running: replace admin@example.com below with the admin's email (lowercase).
-- Run once in the Supabase SQL Editor. Safe to run again.
--
-- What is stored: one row per page opened and per search. A visitor is a random id the browser
-- keeps for itself; no names, emails or IP addresses are stored. The admin's own visits are not
-- counted (the website skips logging for the admin).
-- The table is reached only through the two functions below: anyone can add a row with
-- log_site_event(), only the admin can read the totals with get_site_analytics().

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  visitor text NOT NULL,                 -- random id kept in the browser
  kind text NOT NULL,                    -- 'view' or 'search'
  path text,                             -- page, e.g. '/', '/recipe/<id>', '/send'
  recipe_id uuid,                        -- set when a recipe page was opened
  term text,                             -- the search text, for kind = 'search'
  device text,                           -- 'mobile' or 'desktop'
  logged_in boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS site_events_created_at_idx ON public.site_events (created_at);
CREATE INDEX IF NOT EXISTS site_events_recipe_idx ON public.site_events (recipe_id) WHERE recipe_id IS NOT NULL;

ALTER TABLE public.site_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_events FROM anon, authenticated;

-- Adds one event. Bad input is ignored rather than raising, so the site never shows an error for it.
CREATE OR REPLACE FUNCTION public.log_site_event(
  p_visitor text, p_kind text, p_path text DEFAULT NULL, p_recipe_id uuid DEFAULT NULL,
  p_term text DEFAULT NULL, p_device text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_visitor !~ '^[A-Za-z0-9-]{8,64}$' OR p_kind NOT IN ('view', 'search') THEN
    RETURN;
  END IF;
  IF p_kind = 'search' AND length(trim(coalesce(p_term, ''))) < 2 THEN
    RETURN;
  END IF;
  -- The admin's own visits are not counted.
  IF (auth.jwt() ->> 'email') = 'admin@example.com' THEN
    RETURN;
  END IF;
  INSERT INTO public.site_events (visitor, kind, path, recipe_id, term, device, logged_in)
  VALUES (
    p_visitor, p_kind, left(p_path, 200), p_recipe_id,
    CASE WHEN p_kind = 'search' THEN left(lower(trim(p_term)), 80) END,
    CASE WHEN p_device IN ('mobile', 'desktop') THEN p_device END,
    auth.uid() IS NOT NULL
  );
END;
$$;
REVOKE ALL ON FUNCTION public.log_site_event(text, text, text, uuid, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.log_site_event(text, text, text, uuid, text, text) TO anon, authenticated;

-- All the numbers for the stats page, as one JSON object.
--   p_days: how many days back (NULL = since the start)
--   p_tz:   the time zone for hours and days, e.g. 'Asia/Jerusalem'
CREATE OR REPLACE FUNCTION public.get_site_analytics(p_days integer DEFAULT 30, p_tz text DEFAULT 'UTC')
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  tz text := p_tz;
  since timestamptz;
  first_day date;
  today date;
  result jsonb;
BEGIN
  IF (auth.jwt() ->> 'email') IS DISTINCT FROM 'admin@example.com' THEN
    RAISE EXCEPTION 'not admin (logged in as %)', coalesce(auth.jwt() ->> 'email', 'nobody') USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = tz) THEN
    tz := 'UTC';
  END IF;

  today := (now() AT TIME ZONE tz)::date;
  IF p_days IS NULL THEN
    since := coalesce((SELECT min(created_at) FROM public.site_events), now());
  ELSE
    since := ((today - (p_days - 1))::timestamp AT TIME ZONE tz);
  END IF;
  first_day := (since AT TIME ZONE tz)::date;

  WITH ev AS (
    SELECT e.*, (e.created_at AT TIME ZONE tz) AS local_ts
    FROM public.site_events e
    WHERE e.created_at >= since
  ),
  views AS (SELECT * FROM ev WHERE kind = 'view'),
  first_seen AS (
    SELECT visitor, min(created_at) AS first_at FROM public.site_events GROUP BY visitor
  )
  SELECT jsonb_build_object(
    'since', first_day,
    'totals', jsonb_build_object(
      'views', (SELECT count(*) FROM views),
      'visitors', (SELECT count(DISTINCT visitor) FROM views),
      'recipe_views', (SELECT count(*) FROM views WHERE recipe_id IS NOT NULL),
      'searches', (SELECT count(*) FROM ev WHERE kind = 'search'),
      'today_views', (SELECT count(*) FROM views WHERE local_ts::date = today),
      'today_visitors', (SELECT count(DISTINCT visitor) FROM views WHERE local_ts::date = today),
      'new_visitors', (SELECT count(*) FROM first_seen WHERE first_at >= since),
      'logged_in_views', (SELECT count(*) FROM views WHERE logged_in),
      'mobile_views', (SELECT count(*) FROM views WHERE device = 'mobile'),
      'desktop_views', (SELECT count(*) FROM views WHERE device = 'desktop'),
      'recipes_total', (SELECT count(*) FROM public.recipes),
      'recipes_opened', (SELECT count(DISTINCT recipe_id) FROM views WHERE recipe_id IS NOT NULL)
    ),
    'by_day', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'views', coalesce(c.views, 0), 'visitors', coalesce(c.visitors, 0)) ORDER BY d.day), '[]'::jsonb)
      FROM generate_series(first_day, today, interval '1 day') AS d(day)
      LEFT JOIN (
        SELECT local_ts::date AS day, count(*) AS views, count(DISTINCT visitor) AS visitors
        FROM views GROUP BY 1
      ) c ON c.day = d.day::date
    ),
    'by_hour', (
      SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY h)
      FROM generate_series(0, 23) AS h
      LEFT JOIN (SELECT extract(hour FROM local_ts)::int AS hr, count(*) AS n FROM views GROUP BY 1) c ON c.hr = h
    ),
    'by_weekday', (
      SELECT jsonb_agg(coalesce(c.n, 0) ORDER BY w)
      FROM generate_series(0, 6) AS w
      LEFT JOIN (SELECT extract(dow FROM local_ts)::int AS wd, count(*) AS n FROM views GROUP BY 1) c ON c.wd = w
    ),
    'top_recipes', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.views DESC, x.visitors DESC), '[]'::jsonb) FROM (
        SELECT v.recipe_id AS id, r.title, count(*) AS views, count(DISTINCT v.visitor) AS visitors
        FROM views v JOIN public.recipes r ON r.id = v.recipe_id
        GROUP BY v.recipe_id, r.title
        ORDER BY count(*) DESC, count(DISTINCT v.visitor) DESC
        LIMIT 15
      ) x
    ),
    'top_searches', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.n DESC), '[]'::jsonb) FROM (
        SELECT term, count(*) AS n FROM ev WHERE kind = 'search' GROUP BY term ORDER BY count(*) DESC LIMIT 15
      ) x
    ),
    'top_liked', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.likes DESC), '[]'::jsonb) FROM (
        SELECT r.id, r.title, rx.likes FROM public.reactions rx JOIN public.recipes r ON r.id = rx.recipe_id
        WHERE rx.likes > 0 ORDER BY rx.likes DESC LIMIT 10
      ) x
    ),
    'recent', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.at DESC), '[]'::jsonb) FROM (
        SELECT e.created_at AS at, e.kind, e.path, e.term, e.device, e.logged_in, r.title
        FROM ev e LEFT JOIN public.recipes r ON r.id = e.recipe_id
        ORDER BY e.created_at DESC LIMIT 20
      ) x
    )
  ) INTO result;

  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_site_analytics(integer, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_site_analytics(integer, text) TO authenticated;

COMMIT;
