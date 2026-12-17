-- 4. Inbox: family members send recipes as text or photos without logging in.
-- Before running: replace admin@example.com below with the admin's email (lowercase).

-- Quick recipe submissions ("שליחת מתכון מהירה")
-- Run once in the Supabase SQL Editor.
-- Family members can send a recipe as free text and/or photos WITHOUT logging in.
-- Submissions land in an inbox only the admin can see (#/inbox); nothing is published automatically.

BEGIN;

CREATE TABLE IF NOT EXISTS recipe_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  sender_name text NOT NULL,
  title text,
  body text,
  image_paths text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'new',          -- 'new' | 'done'
  recipe_id uuid REFERENCES recipes(id) ON DELETE SET NULL
);

ALTER TABLE recipe_submissions ENABLE ROW LEVEL SECURITY;

-- Anyone (also not logged in) may send. Sanity limits keep junk out.
DROP POLICY IF EXISTS "anyone can send a submission" ON recipe_submissions;
CREATE POLICY "anyone can send a submission" ON recipe_submissions FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'new'
    AND recipe_id IS NULL
    AND char_length(sender_name) BETWEEN 1 AND 80
    AND coalesce(char_length(title), 0) <= 200
    AND coalesce(char_length(body), 0) <= 20000
    AND cardinality(image_paths) <= 10
    AND (coalesce(char_length(body), 0) > 0 OR cardinality(image_paths) > 0)
  );

-- Only the admin can read / update / delete.
DROP POLICY IF EXISTS "admin reads submissions" ON recipe_submissions;
CREATE POLICY "admin reads submissions" ON recipe_submissions FOR SELECT
  USING (auth.jwt() ->> 'email' = 'admin@example.com');

DROP POLICY IF EXISTS "admin updates submissions" ON recipe_submissions;
CREATE POLICY "admin updates submissions" ON recipe_submissions FOR UPDATE
  USING (auth.jwt() ->> 'email' = 'admin@example.com');

DROP POLICY IF EXISTS "admin deletes submissions" ON recipe_submissions;
CREATE POLICY "admin deletes submissions" ON recipe_submissions FOR DELETE
  USING (auth.jwt() ->> 'email' = 'admin@example.com');

-- Private bucket for the photos (not publicly readable).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('recipe-submissions', 'recipe-submissions', false, 3145728, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "anyone can upload submission photos" ON storage.objects;
CREATE POLICY "anyone can upload submission photos" ON storage.objects FOR INSERT
  TO anon, authenticated
  WITH CHECK (bucket_id = 'recipe-submissions');

DROP POLICY IF EXISTS "admin reads submission photos" ON storage.objects;
CREATE POLICY "admin reads submission photos" ON storage.objects FOR SELECT
  USING (bucket_id = 'recipe-submissions' AND auth.jwt() ->> 'email' = 'admin@example.com');

DROP POLICY IF EXISTS "admin deletes submission photos" ON storage.objects;
CREATE POLICY "admin deletes submission photos" ON storage.objects FOR DELETE
  USING (bucket_id = 'recipe-submissions' AND auth.jwt() ->> 'email' = 'admin@example.com');

COMMIT;
