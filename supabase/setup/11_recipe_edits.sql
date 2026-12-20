-- 11. Who edited which recipe, for the "החשבון שלי" page (#/me).
-- Every time a logged-in person saves a change to a recipe, a row is added here.
-- Each person can read only their own rows. History starts when this file is run.

BEGIN;

CREATE TABLE IF NOT EXISTS public.recipe_edits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipe_id uuid NOT NULL REFERENCES public.recipes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  edited_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recipe_edits_user_idx ON public.recipe_edits (user_id, edited_at DESC);

ALTER TABLE public.recipe_edits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recipe_edits_read_own" ON public.recipe_edits;
CREATE POLICY "recipe_edits_read_own" ON public.recipe_edits FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- One row per person per recipe per 10 minutes (saving twice in a row counts once)
CREATE OR REPLACE FUNCTION public.log_recipe_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.recipe_edits
    WHERE recipe_id = NEW.id AND user_id = auth.uid() AND edited_at > now() - interval '10 minutes'
  ) THEN
    INSERT INTO public.recipe_edits (recipe_id, user_id) VALUES (NEW.id, auth.uid());
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS recipes_log_edit ON public.recipes;
CREATE TRIGGER recipes_log_edit AFTER UPDATE ON public.recipes
  FOR EACH ROW EXECUTE FUNCTION public.log_recipe_edit();

COMMIT;
