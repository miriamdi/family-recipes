-- 9. Site analytics for the public #/stats page: visits and hours, the most-opened, trending,
-- forgotten and most-cooked recipes, categories, ingredients, times, the recipe book's growth,
-- searches, WhatsApp shares and weekly menu use.
-- Before running: replace admin@example.com below with the admin's email (lowercase).
-- Run once in the Supabase SQL Editor, AFTER 08_weekly_menu.sql. Safe to run again.
--
-- What is stored: one row per event (a page opened, a search, ...). A visitor is a random id the
-- browser keeps for itself; no names, emails or IP addresses are stored. The admin's own visits are
-- not counted. The table is reached only through the two functions below: anyone can add a row with
-- log_site_event(), and anyone can read the totals (never single rows) with get_site_analytics().
--
-- Event kinds:
--   view      a page was opened (recipe_id set on recipe pages)
--   search    a search on the home page (term)
--   cook      a checkbox (ingredient or step) was ticked on a recipe: someone is cooking it
--   share     the "share on WhatsApp" button was pressed on a recipe
--   wa_open   a recipe was opened from a link shared on WhatsApp
--   menu_new  a whole new weekly menu was drawn
--   menu_swap a recipe was taken out of a weekly menu (recipe_id = the one taken out)

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  visitor text NOT NULL,                 -- random id kept in the browser
  kind text NOT NULL,                    -- see the list above
  path text,                             -- page, e.g. '/', '/recipe/<id>', '/send'
  recipe_id uuid,
  term text,                             -- the search text, for kind = 'search'
  device text,                           -- 'mobile' or 'desktop'
  logged_in boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS site_events_created_at_idx ON public.site_events (created_at);
CREATE INDEX IF NOT EXISTS site_events_recipe_idx ON public.site_events (recipe_id) WHERE recipe_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS site_events_visitor_idx ON public.site_events (visitor, kind, created_at);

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
  IF p_visitor !~ '^[A-Za-z0-9-]{8,64}$'
     OR p_kind NOT IN ('view', 'search', 'cook', 'share', 'wa_open', 'menu_new', 'menu_swap') THEN
    RETURN;
  END IF;
  IF p_kind = 'search' AND length(trim(coalesce(p_term, ''))) < 2 THEN
    RETURN;
  END IF;
  IF p_kind IN ('cook', 'share', 'wa_open', 'menu_swap') AND p_recipe_id IS NULL THEN
    RETURN;
  END IF;
  -- The admin's own visits are not counted.
  IF (auth.jwt() ->> 'email') = 'admin@example.com' THEN
    RETURN;
  END IF;
  -- Cooking, sharing and opening a shared link count once per recipe per visitor every 6 hours.
  IF p_kind IN ('cook', 'share', 'wa_open') AND EXISTS (
    SELECT 1 FROM public.site_events
    WHERE visitor = p_visitor AND kind = p_kind AND recipe_id = p_recipe_id
      AND created_at > now() - interval '6 hours'
  ) THEN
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

-- How many times each recipe was opened, for the eye counter on recipe cards and pages.
CREATE OR REPLACE FUNCTION public.get_recipe_views()
RETURNS TABLE (recipe_id uuid, views bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT recipe_id, count(*) FROM public.site_events
  WHERE kind = 'view' AND recipe_id IS NOT NULL
  GROUP BY recipe_id;
$$;
REVOKE ALL ON FUNCTION public.get_recipe_views() FROM public;
GRANT EXECUTE ON FUNCTION public.get_recipe_views() TO anon, authenticated;

-- All the numbers for the stats page, as one JSON object.
--   p_days: how many days back (NULL = since the start). "Trending" always compares the last
--           7 days with the 7 before; the recipe book's growth, times and ingredients are all-time.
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
  week_sunday date;
  traffic jsonb;
  recipes_part jsonb;
  usage_part jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = tz) THEN
    tz := 'UTC';
  END IF;

  today := (now() AT TIME ZONE tz)::date;
  week_sunday := today - extract(dow FROM today)::int;
  IF p_days IS NULL THEN
    since := coalesce((SELECT min(created_at) FROM public.site_events), now());
  ELSE
    since := ((today - (p_days - 1))::timestamp AT TIME ZONE tz);
  END IF;
  first_day := (since AT TIME ZONE tz)::date;

  -- Visits: totals, hours, weekdays, days.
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
      'cooks', (SELECT count(*) FROM ev WHERE kind = 'cook'),
      'shares', (SELECT count(*) FROM ev WHERE kind = 'share'),
      'wa_opens', (SELECT count(*) FROM ev WHERE kind = 'wa_open'),
      'today_views', (SELECT count(*) FROM views WHERE local_ts::date = today),
      'today_visitors', (SELECT count(DISTINCT visitor) FROM views WHERE local_ts::date = today),
      'new_visitors', (SELECT count(*) FROM first_seen WHERE first_at >= since),
      'returning_visitors', (
        SELECT count(DISTINCT v.visitor) FROM views v JOIN first_seen f USING (visitor) WHERE f.first_at < since
      ),
      'logged_in_views', (SELECT count(*) FROM views WHERE logged_in),
      'mobile_views', (SELECT count(*) FROM views WHERE device = 'mobile'),
      'desktop_views', (SELECT count(*) FROM views WHERE device = 'desktop'),
      'recipes_total', (SELECT count(*) FROM public.recipes),
      'recipes_opened', (SELECT count(DISTINCT recipe_id) FROM views WHERE recipe_id IS NOT NULL)
    ),
    'by_day', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('day', d.day::date, 'views', coalesce(c.views, 0), 'visitors', coalesce(c.visitors, 0)) ORDER BY d.day), '[]'::jsonb)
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
    )
  ) INTO traffic;

  -- Recipes: most opened, trending, liked, cooked, forgotten, categories, ingredients, times, growth.
  WITH ev AS (
    SELECT e.* FROM public.site_events e WHERE e.created_at >= since
  ),
  views AS (SELECT * FROM ev WHERE kind = 'view' AND recipe_id IS NOT NULL),
  rec AS (
    SELECT r.id, r.title, r.created_at,
           coalesce(nullif(trim(r.category), ''), 'אחרים') AS category,
           -- Guides are not dishes: they are left out of the quickest / longest lists.
           CASE WHEN coalesce(trim(r.category), '') <> 'מדריכים'
                THEN coalesce(nullif(r.cook_time, 0), nullif(r.prep_time, 0)) END AS minutes,
           CASE WHEN jsonb_typeof(r.ingredients) = 'array' THEN r.ingredients ELSE '[]'::jsonb END AS ingredients
    FROM public.recipes r
  ),
  ingredient_names AS (
    SELECT rec.id, lower(coalesce(i ->> 'product_name', i ->> 'text', '')) AS name
    FROM rec, jsonb_array_elements(rec.ingredients) AS i
    WHERE coalesce(i ->> 'type', '') <> 'subtitle'
  ),
  -- Common ingredients, by family: "ביצים" and "ביצה" count together, "סוכר חום" counts as sugar.
  ingredient_kinds(label, pattern) AS (
    VALUES
      ('ביצים', 'ביצ'), ('קמח', 'קמח'), ('סוכר', 'סוכר'), ('מלח', '^מלח'), ('שמן', 'שמן(?!ת)'),
      ('חמאה', 'חמאה'), ('מרגרינה', 'מרגרינה'), ('וניל', 'וניל'), ('שוקולד', 'שוקולד|שוקולצ'),
      ('קקאו', 'קקאו'), ('חלב', '^חלב'), ('שמנת', 'שמנת'), ('גבינה', 'גבינ|קוטג|פרמז|מוצרל'),
      ('שום', '(^|\s)שום'), ('בצל', 'בצל'), ('עגבניות', 'עגבני'), ('לימון', 'לימון'), ('שמרים', 'שמרים'),
      ('אבקת אפייה', 'אבקת אפי'), ('סודה לשתייה', 'סודה'), ('שומשום', 'שומשום'), ('פלפל', '^פלפל'),
      ('סילאן או דבש', 'סילאן|דבש'), ('אגוזים ושקדים', 'אגוז(?! מוסקט)|פקאן|שקד'), ('קוקוס', 'קוקוס'),
      ('פפריקה', 'פפריקה'), ('כמון', 'כמון'), ('קפה', 'קפה'), ('עוף', 'עוף'), ('תפוחי אדמה', 'תפו"א|תפוחי אדמה|תפוח אדמה')
  ),
  this_week AS (
    SELECT recipe_id,
           count(*) FILTER (WHERE created_at >= now() - interval '7 days') AS cur,
           count(*) FILTER (WHERE created_at < now() - interval '7 days') AS prev
    FROM public.site_events
    WHERE kind = 'view' AND recipe_id IS NOT NULL AND created_at >= now() - interval '14 days'
    GROUP BY recipe_id
  )
  SELECT jsonb_build_object(
    'top_recipes', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.views DESC, x.visitors DESC), '[]'::jsonb) FROM (
        SELECT v.recipe_id AS id, r.title, count(*) AS views, count(DISTINCT v.visitor) AS visitors
        FROM views v JOIN rec r ON r.id = v.recipe_id
        GROUP BY v.recipe_id, r.title
        ORDER BY count(*) DESC, count(DISTINCT v.visitor) DESC
        LIMIT 15
      ) x
    ),
    'trending', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.jump DESC, x.cur DESC), '[]'::jsonb) FROM (
        SELECT t.recipe_id AS id, r.title, t.cur, t.prev, t.cur - t.prev AS jump,
               (t.prev = 0 AND EXISTS (
                 SELECT 1 FROM public.site_events o
                 WHERE o.kind = 'view' AND o.recipe_id = t.recipe_id AND o.created_at < now() - interval '14 days'
               )) AS is_back
        FROM this_week t JOIN rec r ON r.id = t.recipe_id
        WHERE t.cur > t.prev
        ORDER BY t.cur - t.prev DESC, t.cur DESC
        LIMIT 8
      ) x
    ),
    'top_liked', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.likes DESC), '[]'::jsonb) FROM (
        SELECT r.id, r.title, rx.likes FROM public.reactions rx JOIN rec r ON r.id = rx.recipe_id
        WHERE rx.likes > 0 ORDER BY rx.likes DESC LIMIT 10
      ) x
    ),
    'top_cooked', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.cooks DESC), '[]'::jsonb) FROM (
        SELECT e.recipe_id AS id, r.title, count(*) AS cooks
        FROM ev e JOIN rec r ON r.id = e.recipe_id
        WHERE e.kind = 'cook'
        GROUP BY e.recipe_id, r.title ORDER BY count(*) DESC LIMIT 10
      ) x
    ),
    'forgotten_count', (
      SELECT count(*) FROM rec r WHERE NOT EXISTS (SELECT 1 FROM views v WHERE v.recipe_id = r.id)
    ),
    'forgotten', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.last_view NULLS FIRST, x.created_at), '[]'::jsonb) FROM (
        SELECT r.id, r.title, r.created_at,
               (SELECT max(o.created_at) FROM public.site_events o WHERE o.kind = 'view' AND o.recipe_id = r.id) AS last_view
        FROM rec r
        WHERE NOT EXISTS (SELECT 1 FROM views v WHERE v.recipe_id = r.id)
        ORDER BY 4 NULLS FIRST, r.created_at
        LIMIT 12
      ) x
    ),
    'categories', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.views DESC, x.recipes DESC), '[]'::jsonb) FROM (
        SELECT r.category AS name, count(DISTINCT r.id) AS recipes, count(v.recipe_id) AS views
        FROM rec r LEFT JOIN views v ON v.recipe_id = r.id
        GROUP BY r.category
      ) x
    ),
    'ingredients', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.recipes DESC), '[]'::jsonb) FROM (
        SELECT k.label AS name, count(DISTINCT n.id) AS recipes
        FROM ingredient_kinds k JOIN ingredient_names n ON n.name ~ k.pattern
        GROUP BY k.label ORDER BY count(DISTINCT n.id) DESC LIMIT 15
      ) x
    ),
    'times', jsonb_build_object(
      'average', (SELECT round(avg(minutes)) FROM rec WHERE minutes IS NOT NULL),
      'median', (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY minutes) FROM rec WHERE minutes IS NOT NULL),
      'quickest', (
        SELECT coalesce(jsonb_agg(x ORDER BY x.minutes), '[]'::jsonb) FROM (
          SELECT id, title, minutes FROM rec WHERE minutes IS NOT NULL ORDER BY minutes, title LIMIT 5
        ) x
      ),
      'longest', (
        SELECT coalesce(jsonb_agg(x ORDER BY x.minutes DESC), '[]'::jsonb) FROM (
          SELECT id, title, minutes FROM rec WHERE minutes IS NOT NULL ORDER BY minutes DESC, title LIMIT 5
        ) x
      )
    ),
    'growth', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('day', day, 'n', n) ORDER BY day), '[]'::jsonb) FROM (
        SELECT (created_at AT TIME ZONE tz)::date AS day, count(*) AS n FROM rec WHERE created_at IS NOT NULL GROUP BY 1
      ) g
    )
  ) INTO recipes_part;

  -- Using the site: searches, WhatsApp, weekly menus.
  WITH ev AS (
    SELECT e.* FROM public.site_events e WHERE e.created_at >= since
  )
  SELECT jsonb_build_object(
    'top_searches', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.n DESC), '[]'::jsonb) FROM (
        SELECT term, count(*) AS n FROM ev WHERE kind = 'search' GROUP BY term ORDER BY count(*) DESC LIMIT 15
      ) x
    ),
    'top_shared', (
      SELECT coalesce(jsonb_agg(x ORDER BY x.opens DESC, x.shares DESC), '[]'::jsonb) FROM (
        SELECT e.recipe_id AS id, r.title,
               count(*) FILTER (WHERE e.kind = 'share') AS shares,
               count(*) FILTER (WHERE e.kind = 'wa_open') AS opens
        FROM ev e JOIN public.recipes r ON r.id = e.recipe_id
        WHERE e.kind IN ('share', 'wa_open')
        GROUP BY e.recipe_id, r.title
        ORDER BY 4 DESC, 3 DESC LIMIT 10
      ) x
    ),
    'menus', jsonb_build_object(
      'total', (SELECT count(*) FROM public.weekly_menus),
      'this_week', (SELECT count(*) FROM public.weekly_menus WHERE week_start = week_sunday),
      'people', (SELECT count(DISTINCT owner) FROM public.weekly_menus),
      'redrawn', (SELECT count(*) FROM ev WHERE kind = 'menu_new'),
      'swaps', (SELECT count(*) FROM ev WHERE kind = 'menu_swap'),
      'top_swapped', (
        SELECT coalesce(jsonb_agg(x ORDER BY x.n DESC), '[]'::jsonb) FROM (
          SELECT e.recipe_id AS id, r.title, count(*) AS n
          FROM ev e JOIN public.recipes r ON r.id = e.recipe_id
          WHERE e.kind = 'menu_swap'
          GROUP BY e.recipe_id, r.title ORDER BY count(*) DESC LIMIT 8
        ) x
      )
    )
  ) INTO usage_part;

  RETURN traffic || recipes_part || usage_part;
END;
$$;
REVOKE ALL ON FUNCTION public.get_site_analytics(integer, text) FROM public;
GRANT EXECUTE ON FUNCTION public.get_site_analytics(integer, text) TO anon, authenticated;

COMMIT;
