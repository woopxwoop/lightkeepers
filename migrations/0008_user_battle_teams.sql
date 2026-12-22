-- Teams that have beaten an endgame stage, read by the companion app
-- (ADR-0034). One row per team and stage, however often it won, so a replay
-- with another team adds a row and the same upload twice changes nothing.
--
-- The characters owned in a season stay in user_battle_records, now with when
-- they were read.
--
-- RLS is on with no policies, so anon and authenticated are denied; the app
-- uses the service role.

CREATE TABLE IF NOT EXISTS public.user_battle_teams (
  user_id text NOT NULL REFERENCES public."user" (id) ON DELETE CASCADE,
  server text NOT NULL
    CHECK (server IN ('os_usa', 'os_euro', 'os_asia', 'os_cht')),
  mode text NOT NULL CHECK (mode IN ('abyss', 'theater', 'stygian')),
  schedule_id bigint NOT NULL CHECK (schedule_id > 0),
  -- 0 where the mode has none. The columns in the key can't be null: nulls
  -- never match, so the same team would be stored again.
  difficulty integer NOT NULL DEFAULT 0 CHECK (difficulty >= 0),
  -- Stygian: the fight, 1 to 3. Theater: the stage id. Abyss: the chamber id.
  stage integer NOT NULL CHECK (stage > 0),
  -- Theater: the act. Abyss: the half. Stygian: 0.
  part smallint NOT NULL DEFAULT 0 CHECK (part >= 0),
  -- Character ids in ascending order, both Traveler twins as 10000005.
  team integer[] NOT NULL CHECK (cardinality(team) BETWEEN 1 AND 4),
  -- Empty without the Traveler, or when the element isn't known.
  traveler_element text NOT NULL DEFAULT '',
  -- Theater: 1 with the Stella, else 0. Abyss: stars. Stygian: null.
  best_result smallint CHECK (best_result >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (
    user_id, server, mode, schedule_id, difficulty, stage, part, team,
    traveler_element
  )
);

ALTER TABLE public.user_battle_teams ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_battle_teams FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_battle_teams
  TO service_role;

-- When owned_character_ids was read, so an older list that arrives late can't
-- replace a newer one. Null for lists saved before this, which count as older.
ALTER TABLE public.user_battle_records
  ADD COLUMN IF NOT EXISTS owned_read_at timestamptz;

-- PostgREST finds the new table without a restart.
NOTIFY pgrst, 'reload schema';
