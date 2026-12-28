-- The characters a player ignores in the Build Audit: a list of character IDs.
-- One row per user; `updated_at` is the revision saves are checked against,
-- like `user_calculator_goals`. No row means they have never ignored anyone.
--
-- RLS is on with no policies, so anon and authenticated are denied; the app
-- uses the service role.

CREATE TABLE IF NOT EXISTS public.user_audit_ignored (
  user_id text PRIMARY KEY REFERENCES public."user" (id) ON DELETE CASCADE,
  ignored jsonb NOT NULL CHECK (jsonb_typeof(ignored) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_audit_ignored ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_audit_ignored FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_audit_ignored
  TO service_role;

-- PostgREST finds the new table without a restart.
NOTIFY pgrst, 'reload schema';
