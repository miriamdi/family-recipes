-- 7. OPTIONAL: email the admin on each new submission (Resend).
-- Before running: replace admin@example.com below with the admin's email (lowercase).

-- Email the admin whenever something new arrives in the inbox (recipe, photos or a fix suggestion).
-- Uses Resend (resend.com) through pg_net. The API key is NOT in this file: it lives in
-- private.settings under 'resend_api_key' (not readable from the website). To set or change it:
--   INSERT INTO private.settings (key, value) VALUES ('resend_api_key', 're_...')
--   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
-- If the key is missing or the email fails, the submission is still saved.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION private.notify_new_submission()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  api_key text;
  target_title text;
  kind text;
  photos int := coalesce(array_length(NEW.image_paths, 1), 0);
  subject text;
  html text;
  esc_body text;
BEGIN
  SELECT value INTO api_key FROM private.settings WHERE key = 'resend_api_key';
  IF api_key IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.target_recipe_id IS NOT NULL THEN
    SELECT title INTO target_title FROM public.recipes WHERE id = NEW.target_recipe_id;
    kind := CASE WHEN coalesce(NEW.body, '') <> '' THEN 'הצעת תיקון' ELSE 'תמונות' END
            || ' למתכון: ' || coalesce(target_title, '?');
  ELSE
    kind := 'מתכון חדש' || CASE WHEN coalesce(NEW.title, '') <> '' THEN ': ' || NEW.title ELSE '' END;
  END IF;

  subject := '📥 ' || kind || ' (מאת ' || coalesce(NEW.sender_name, '?') || ')';

  esc_body := replace(replace(replace(left(coalesce(NEW.body, ''), 2000),
                '&', '&amp;'), '<', '&lt;'), '>', '&gt;');

  html := '<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px">'
       || '<p><b>' || replace(replace(replace(subject, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</b></p>'
       || CASE WHEN photos > 0 THEN '<p>📷 ' || photos || ' תמונות</p>' ELSE '' END
       || CASE WHEN esc_body <> '' THEN '<p style="white-space:pre-wrap">' || esc_body || '</p>' ELSE '' END
       || '<p><a href="https://YOUR-GITHUB-USERNAME.github.io/YOUR-REPO-NAME/#/inbox">פתיחת תיבת המתכונים שנשלחו</a></p>'
       || '</div>';

  PERFORM net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || api_key,
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object(
      'from', 'מתכוני המשפחה <onboarding@resend.dev>',
      'to', jsonb_build_array('admin@example.com'),
      'subject', subject,
      'html', html
    )
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'notify_new_submission failed: %', SQLERRM;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.notify_new_submission() FROM public;

DROP TRIGGER IF EXISTS email_on_new_submission ON public.recipe_submissions;
CREATE TRIGGER email_on_new_submission
  AFTER INSERT ON public.recipe_submissions
  FOR EACH ROW EXECUTE FUNCTION private.notify_new_submission();

COMMIT;
