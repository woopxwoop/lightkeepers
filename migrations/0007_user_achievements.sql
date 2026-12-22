-- A player's in-game achievements from the companion app (ADR-0028): which are
-- finished, when, and progress on the rest. One row per user, replaced whole.
-- No row means unknown, not "none finished".
--
-- RLS is on with no policies, so anon and authenticated are denied; the app
-- uses the service role.

CREATE TABLE IF NOT EXISTS public.user_achievements (
  user_id text PRIMARY KEY REFERENCES public."user" (id) ON DELETE CASCADE,
  achievements jsonb NOT NULL CHECK (jsonb_typeof(achievements) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_achievements FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_achievements
  TO service_role;

-- PostgREST finds the new table without a restart.
NOTIFY pgrst, 'reload schema';
