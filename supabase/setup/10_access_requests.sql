-- 10. OPTIONAL: email the admin when someone not on the family list tries to log in.
-- Before running: replace admin@example.com below with the admin's email (lowercase).
-- Needs 05 (private.settings) and the Resend key from step 7 (same key as 07).

-- When an email is not in approved_emails, the site asks for the person's name and calls
-- request_access(). The admin gets an email with the name, the address and the SQL line to approve it.
-- Anyone can call this, so it is limited: one email per address a day, and at most 20 a day in all.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS private.access_requests (
  email text PRIMARY KEY,
  name text,
  requested_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.request_access(p_email text, p_name text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  e text := lower(trim(coalesce(p_email, '')));
  n text := left(trim(coalesce(p_name, '')), 80);
  api_key text;
  esc_e text;
  esc_n text;
BEGIN
  IF length(e) > 254 OR e !~ '^[^@\s<>"'']+@[^@\s<>"'']+\.[^@\s<>"'']+$' THEN
    RETURN 'invalid';
  END IF;

  IF EXISTS (SELECT 1 FROM public.approved_emails WHERE lower(email) = e) THEN
    RETURN 'approved';
  END IF;

  IF EXISTS (SELECT 1 FROM private.access_requests
             WHERE email = e AND requested_at > now() - interval '1 day') THEN
    RETURN 'sent';
  END IF;

  IF (SELECT count(*) FROM private.access_requests
      WHERE requested_at > now() - interval '1 day') >= 20 THEN
    RETURN 'limited';
  END IF;

  INSERT INTO private.access_requests (email, name, requested_at)
  VALUES (e, n, now())
  ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, requested_at = EXCLUDED.requested_at;

  SELECT value INTO api_key FROM private.settings WHERE key = 'resend_api_key';
  IF api_key IS NULL THEN
    RETURN 'sent';
  END IF;

  esc_e := replace(replace(replace(e, '&', '&amp;'), '<', '&lt;'), '>', '&gt;');
  esc_n := replace(replace(replace(coalesce(nullif(n, ''), '?'), '&', '&amp;'), '<', '&lt;'), '>', '&gt;');

  BEGIN
    PERFORM net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || api_key,
        'Content-Type', 'application/json'
      ),
      body := jsonb_build_object(
        'from', 'מתכוני המשפחה <onboarding@resend.dev>',
        'to', jsonb_build_array('admin@example.com'),
        'subject', '🔑 בקשת התחברות: ' || coalesce(nullif(n, ''), e),
        'html', '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
             || '<p><b>מישהו ניסה להתחבר עם אימייל שלא ברשימת המשפחה.</b></p>'
             || '<p>שם: ' || esc_n || '<br>אימייל: ' || esc_e || '</p>'
             || '<p>כדי לאשר, להריץ ב-SQL Editor של Supabase:</p>'
             || '<pre dir="ltr" style="background:#f4f4f4;padding:8px">INSERT INTO approved_emails (email) VALUES (''' || esc_e || ''');</pre>'
             || '<p>אם זה לא מישהו מהמשפחה, אפשר פשוט להתעלם.</p>'
             || '</div>'
      )
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'request_access email failed: %', SQLERRM;
  END;

  RETURN 'sent';
END;
$$;
REVOKE ALL ON FUNCTION public.request_access(text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.request_access(text, text) TO anon, authenticated;

COMMIT;
