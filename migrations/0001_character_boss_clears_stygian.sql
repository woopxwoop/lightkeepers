-- Clears per Stygian boss for one character, for every version.
--
-- A team's clears on a boss = its usage_total × that field's share
-- (field_N_rate is a percentage). Field N is the boss in
-- stygian_version_enemies.slot_index N-1, the same mapping
-- get_top_teams_for_stygian_enemy uses. Counts every team the character is
-- in, partial teams included, so a version's three rows add up to that
-- version's clears with the character (character_stats_stygian.usage).
--
-- Read by /api/character-analytics (Analytics tab, "Bosses she clears").
-- Server-only, like the other analytics functions: called with the service
-- role, not exposed to anon/authenticated.

CREATE OR REPLACE FUNCTION public.get_character_boss_clears_stygian(
  p_name_id text
)
RETURNS TABLE (
  version_number integer,
  version_name text,
  slot_index integer,
  enemy_id bigint,
  enemy_name text,
  asset text,
  clears integer,
  team_count integer
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH her_teams AS (
    SELECT
      ts.version_number,
      ts.usage_total,
      ts.field_1_rate,
      ts.field_2_rate,
      ts.field_3_rate
    FROM team_stats_stygian ts
    JOIN team_characters tc ON tc.team_key = ts.team_key
    JOIN characters c ON c.game_id = tc.character_id
    WHERE c.name_id = p_name_id
  ),
  per_slot AS (
    SELECT
      h.version_number,
      s.slot_index,
      sum(
        h.usage_total * CASE s.slot_index
          WHEN 0 THEN h.field_1_rate
          WHEN 1 THEN h.field_2_rate
          ELSE h.field_3_rate
        END / 100.0
      ) AS clears,
      count(*) FILTER (
        WHERE CASE s.slot_index
          WHEN 0 THEN h.field_1_rate
          WHEN 1 THEN h.field_2_rate
          ELSE h.field_3_rate
        END > 0
      ) AS team_count
    FROM her_teams h
    CROSS JOIN (VALUES (0), (1), (2)) AS s (slot_index)
    GROUP BY h.version_number, s.slot_index
  )
  SELECT
    p.version_number::integer,
    v.version_name,
    p.slot_index::integer,
    e.id::bigint,
    e.enemy_name,
    e.asset,
    round(p.clears)::integer,
    p.team_count::integer
  FROM per_slot p
  JOIN stygian_versions v ON v.version_number = p.version_number
  LEFT JOIN stygian_version_enemies sve
    ON sve.version_number = p.version_number
   AND sve.slot_index = p.slot_index
  LEFT JOIN enemies e ON e.id = sve.enemy_id
  ORDER BY p.version_number, p.slot_index;
$$;

REVOKE EXECUTE ON FUNCTION public.get_character_boss_clears_stygian(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_character_boss_clears_stygian(text)
  TO service_role;
