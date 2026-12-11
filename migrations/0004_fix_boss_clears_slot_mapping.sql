-- Fix get_character_boss_clears_stygian's field-to-boss mapping.
--
-- Team stats come from YSHelper, where field_1 = up_use (top boss),
-- field_2 = down_use (bottom) and field_3 = mid_use (middle); see
-- scripts/lib/yshelper.ts and src/lib/boards/slot-fields.ts. 0001 and 0003
-- paired slot 1 with field_2 and slot 2 with field_3, swapping the middle
-- and bottom bosses. Slot 0 = field_1, slot 1 = field_3, slot 2 = field_2,
-- as in get_top_teams_for_stygian_enemy.
--
-- Same signature and return type, so grants carry over.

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
  team_count integer,
  boss_clears integer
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
          WHEN 1 THEN h.field_3_rate
          ELSE h.field_2_rate
        END / 100.0
      ) AS clears,
      count(*) FILTER (
        WHERE CASE s.slot_index
          WHEN 0 THEN h.field_1_rate
          WHEN 1 THEN h.field_3_rate
          ELSE h.field_2_rate
        END > 0
      ) AS team_count
    FROM her_teams h
    CROSS JOIN (VALUES (0), (1), (2)) AS s (slot_index)
    GROUP BY h.version_number, s.slot_index
  ),
  -- Every team's clears per boss, only for the versions she appears in.
  boss_totals AS (
    SELECT
      ts.version_number,
      sum(ts.usage_total * ts.field_1_rate / 100.0) AS slot_0,
      sum(ts.usage_total * ts.field_3_rate / 100.0) AS slot_1,
      sum(ts.usage_total * ts.field_2_rate / 100.0) AS slot_2
    FROM team_stats_stygian ts
    WHERE ts.version_number IN (SELECT DISTINCT version_number FROM her_teams)
    GROUP BY ts.version_number
  )
  SELECT
    p.version_number::integer,
    v.version_name,
    p.slot_index::integer,
    e.id::bigint,
    e.enemy_name,
    e.asset,
    round(p.clears)::integer,
    p.team_count::integer,
    round(CASE p.slot_index
      WHEN 0 THEN b.slot_0
      WHEN 1 THEN b.slot_1
      ELSE b.slot_2
    END)::integer
  FROM per_slot p
  JOIN stygian_versions v ON v.version_number = p.version_number
  JOIN boss_totals b ON b.version_number = p.version_number
  LEFT JOIN stygian_version_enemies sve
    ON sve.version_number = p.version_number
   AND sve.slot_index = p.slot_index
  LEFT JOIN enemies e ON e.id = sve.enemy_id
  ORDER BY p.version_number, p.slot_index;
$$;
