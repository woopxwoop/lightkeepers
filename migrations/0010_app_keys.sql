-- One key per computer running the companion app, made by connecting in the
-- browser (ADR-0037). The pasted sync key keeps its own table.
--
-- A row starts as a one-time code: `code_hash` and `challenge` are set and
-- `key_hash` is null. Trading the code for a key clears the first two and sets
-- the last in one statement, so a code can't be used twice. Only SHA-256
-- hashes are stored.
--
-- RLS is on with no policies, so anon and authenticated are denied; the app
-- uses the service role.

CREATE TABLE IF NOT EXISTS public.app_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user" (id) ON DELETE CASCADE,
  -- The computer, as the player named it.
  name text NOT NULL,
  code_hash text UNIQUE,
  challenge text,
  code_expires_at timestamptz,
  key_hash text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  -- Either a code waiting to be traded, or a key.
  CHECK (num_nonnulls(code_hash, challenge, code_expires_at) =
    CASE WHEN key_hash IS NULL THEN 3 ELSE 0 END)
);

CREATE INDEX IF NOT EXISTS app_keys_user_id_idx ON public.app_keys (user_id);

ALTER TABLE public.app_keys ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.app_keys FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_keys TO service_role;

-- PostgREST finds the new table without a restart.
NOTIFY pgrst, 'reload schema';
