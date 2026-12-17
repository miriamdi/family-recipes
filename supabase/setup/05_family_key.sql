-- 5. Family key (secret send link) and photos for existing recipes.
-- Before running: replace admin@example.com below with the admin's email (lowercase).

-- Family key + photo submissions for existing recipes.
-- Run once in the Supabase SQL Editor, AFTER 04_submissions_inbox.sql.
--
-- 1) A secret "family key" (long random code) is stored in a schema the website API cannot read.
--    The send link becomes  .../#/send?k=<key>. Without the right key, the database refuses
--    both the submission and the photo upload, so bots that find the site cannot send anything.
-- 2) Submissions can now target an existing recipe (target_recipe_id): photos sent from a
--    recipe page wait in the admin inbox and only appear on the recipe after approval.
-- 3) Sending goes through send_submission(), which checks the key. The old open INSERT policy is removed.
--
-- To change the key later (e.g. if the link leaked), run:
--   UPDATE private.settings SET value = replace(gen_random_uuid()::text, '-', '') WHERE key = 'family_key';
-- then copy the new link from the inbox page and send it to the family again.

BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS private.settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO private.settings (key, value)
VALUES ('family_key', replace(gen_random_uuid()::text, '-', ''))
ON CONFLICT (key) DO NOTHING;

-- True only for the exact family key. 32 random hex chars: not guessable.
CREATE OR REPLACE FUNCTION public.check_family_key(k text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT k IS NOT NULL AND EXISTS (
    SELECT 1 FROM private.settings WHERE key = 'family_key' AND value = k
  );
$$;
REVOKE ALL ON FUNCTION public.check_family_key(text) FROM public;
GRANT EXECUTE ON FUNCTION public.check_family_key(text) TO anon, authenticated;

-- Lets the admin read the key (to build the link in the inbox). Returns NULL for everyone else.
CREATE OR REPLACE FUNCTION public.get_family_key()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT value FROM private.settings
  WHERE key = 'family_key' AND (auth.jwt() ->> 'email') = 'admin@example.com';
$$;
REVOKE ALL ON FUNCTION public.get_family_key() FROM public;
GRANT EXECUTE ON FUNCTION public.get_family_key() TO authenticated;

ALTER TABLE recipe_submissions
  ADD COLUMN IF NOT EXISTS target_recipe_id uuid REFERENCES recipes(id) ON DELETE CASCADE;

-- No more direct inserts from the website; sending goes through send_submission().
DROP POLICY IF EXISTS "anyone can send a submission" ON recipe_submissions;

CREATE OR REPLACE FUNCTION public.send_submission(
  p_key text,
  p_sender_name text,
  p_title text,
  p_body text,
  p_image_paths text[],
  p_target_recipe_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  paths text[] := coalesce(p_image_paths, '{}');
  p text;
BEGIN
  IF NOT public.check_family_key(p_key) THEN
    RAISE EXCEPTION 'bad family key' USING ERRCODE = '42501';
  END IF;
  IF char_length(trim(coalesce(p_sender_name, ''))) NOT BETWEEN 1 AND 80
     OR coalesce(char_length(p_title), 0) > 200
     OR coalesce(char_length(p_body), 0) > 20000
     OR cardinality(paths) > 10
     OR (coalesce(char_length(trim(p_body)), 0) = 0 AND cardinality(paths) = 0) THEN
    RAISE EXCEPTION 'invalid submission' USING ERRCODE = '22023';
  END IF;
  -- Photos must have been uploaded under the family-key folder.
  FOREACH p IN ARRAY paths LOOP
    IF split_part(p, '/', 1) <> p_key THEN
      RAISE EXCEPTION 'invalid image path' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  INSERT INTO public.recipe_submissions (sender_name, title, body, image_paths, target_recipe_id)
  VALUES (trim(p_sender_name), nullif(trim(p_title), ''), nullif(trim(p_body), ''), paths, p_target_recipe_id);
END;
$$;
REVOKE ALL ON FUNCTION public.send_submission(text, text, text, text, text[], uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.send_submission(text, text, text, text, text[], uuid) TO anon, authenticated;

-- Photo uploads: only into a folder named after the family key.
DROP POLICY IF EXISTS "anyone can upload submission photos" ON storage.objects;
DROP POLICY IF EXISTS "family can upload submission photos" ON storage.objects;
CREATE POLICY "family can upload submission photos" ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'recipe-submissions'
    AND public.check_family_key((storage.foldername(name))[1])
  );

COMMIT;

-- Check: shows the key (only works here in the SQL editor)
-- SELECT value FROM private.settings WHERE key = 'family_key';
