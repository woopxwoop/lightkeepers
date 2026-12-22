-- Teams players used now share teams and team_characters with the usage stats
-- (ADR-0036). A key is the SHA-256 of the ascending character ids joined with
-- dashes, as the pipeline makes it. teams, team_characters and characters
-- predate these migrations.

-- team_characters only takes known characters. The companion sends these again.
DELETE FROM public.user_battle_teams AS t
WHERE EXISTS (
  SELECT 1 FROM unnest(t.team) AS id
  WHERE NOT EXISTS (SELECT 1 FROM public.characters WHERE game_id = id)
);

ALTER TABLE public.user_battle_teams
  ADD COLUMN team_key text,
  -- Stygian: the fastest win. A lower time is better, so it isn't best_result.
  ADD COLUMN best_seconds integer CHECK (best_seconds > 0);

UPDATE public.user_battle_teams
SET team_key = encode(
  sha256(convert_to(array_to_string(team, '-'), 'UTF8')), 'hex'
);

INSERT INTO public.teams (team_key)
SELECT DISTINCT team_key FROM public.user_battle_teams
ON CONFLICT DO NOTHING;

INSERT INTO public.team_characters (team_key, character_id)
SELECT DISTINCT team_key, id
FROM public.user_battle_teams, unnest(team) AS id
ON CONFLICT DO NOTHING;

ALTER TABLE public.user_battle_teams
  DROP CONSTRAINT user_battle_teams_pkey,
  DROP COLUMN team,
  ALTER COLUMN team_key SET NOT NULL,
  ADD CONSTRAINT user_battle_teams_team_key_fkey
    FOREIGN KEY (team_key) REFERENCES public.teams (team_key)
    ON UPDATE CASCADE,
  ADD PRIMARY KEY (
    user_id, server, mode, schedule_id, difficulty, stage, part, team_key,
    traveler_element
  );

NOTIFY pgrst, 'reload schema';
