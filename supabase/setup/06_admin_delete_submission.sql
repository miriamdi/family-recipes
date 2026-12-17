-- 6. Reliable delete for the admin inbox.
-- Before running: replace admin@example.com below with the admin's email (lowercase).

-- Reliable delete for the admin inbox.
-- Run once in the Supabase SQL Editor.
-- Deletes one submission by id. Checks the admin email itself, so it does not depend on RLS policies,
-- and reports a clear error (including which email is logged in) when it refuses.
-- Returns the number of rows deleted (1 = done, 0 = not found).

CREATE OR REPLACE FUNCTION public.admin_delete_submission(p_id uuid)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  n integer;
BEGIN
  IF (auth.jwt() ->> 'email') IS DISTINCT FROM 'admin@example.com' THEN
    RAISE EXCEPTION 'not admin (logged in as %)', coalesce(auth.jwt() ->> 'email', 'nobody') USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.recipe_submissions WHERE id = p_id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_delete_submission(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_delete_submission(uuid) TO authenticated;

-- Check (optional): how many submissions exist, and duplicates by sender/time
-- SELECT sender_name, title, created_at, status FROM recipe_submissions ORDER BY created_at DESC;
