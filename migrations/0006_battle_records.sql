-- Endgame results a player imported from HoYoLAB's Battle Chronicle
-- (ADR-0034): one row per player, game server, mode and season. Importing a
-- season again updates its row.
--
-- RLS is on with no policies, so anon and authenticated are denied; the app
-- uses the service role.

CREATE TABLE IF NOT EXISTS public.user_battle_records (
  user_id text NOT NULL REFERENCES public."user" (id) ON DELETE CASCADE,
  -- HoYoLAB's code for the game server. The UID is never stored.
  server text NOT NULL
    CHECK (server IN ('os_usa', 'os_euro', 'os_asia', 'os_cht')),
  mode text NOT NULL CHECK (mode IN ('abyss', 'theater', 'stygian')),
  -- The game's own season id, numbered separately for each mode.
  schedule_id bigint NOT NULL CHECK (schedule_id > 0),
  record jsonb NOT NULL CHECK (jsonb_typeof(record) = 'object'),
  -- Game ids of the characters owned around that season, for Abyss and Stygian
  -- usage rates. Null for Theater, which has no rates, when the import came
  -- too late to know, and when the saved roster lacks a character used here.
  owned_character_ids integer[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, server, mode, schedule_id)
);

-- A row means the player agreed to count in community usage. Opting out
-- deletes it and leaves their own records alone.
CREATE TABLE IF NOT EXISTS public.battle_usage_opt_ins (
  user_id text PRIMARY KEY REFERENCES public."user" (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_battle_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.battle_usage_opt_ins ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_battle_records, public.battle_usage_opt_ins
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.user_battle_records, public.battle_usage_opt_ins
  TO service_role;

-- PostgREST finds the new tables without a restart.
NOTIFY pgrst, 'reload schema';
