-- How many of each planner material a player owns (ADR-0044): material ID to
-- amount. A stored 0 means none; a missing ID means unknown. One row per user,
-- replaced by every import. Null means the player removed them: the row keeps
-- their date, so Undo and late saves can tell which amounts those were.
--
-- `updated_at` is the revision of the roster save the amounts came with, so an
-- older save that finishes late can't replace newer amounts.
--
-- RLS is on with no policies, and no PostgREST role has any rights here.

CREATE TABLE IF NOT EXISTS public.user_materials (
  user_id text PRIMARY KEY REFERENCES public."user" (id) ON DELETE CASCADE,
  materials jsonb CHECK (jsonb_typeof(materials) = 'object'),
  updated_at timestamptz NOT NULL
);

ALTER TABLE public.user_materials ENABLE ROW LEVEL SECURITY;

-- Not even the service role: the app uses its direct pool.
REVOKE ALL ON TABLE public.user_materials
  FROM PUBLIC, anon, authenticated, service_role;
