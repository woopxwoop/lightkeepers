-- One sync key per user: lets a companion app upload that user's roster and
-- inventory without signing in (ADR-0028). Only the SHA-256 of the key is
-- stored. Creating a new key replaces the row, which ends the old key.
--
-- RLS is on with no policies, so anon and authenticated are denied; the app
-- uses the service role.

CREATE TABLE IF NOT EXISTS public.sync_keys (
  user_id text PRIMARY KEY REFERENCES public."user" (id) ON DELETE CASCADE,
  key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

ALTER TABLE public.sync_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.sync_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sync_keys TO service_role;

-- PostgREST finds the new table without a restart.
NOTIFY pgrst, 'reload schema';
