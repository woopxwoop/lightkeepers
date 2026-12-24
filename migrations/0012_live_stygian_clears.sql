-- A returning boss keeps its clears even when the new cycle has no usage.
CREATE FUNCTION public.get_live_stygian_clears_for_roster(
  p_name_ids text[], p_enemy_ids integer[], p_difficulty text, p_max_cost numeric
)
RETURNS TABLE (
  team_key text, members text[], members_names text[],
  enemy_id integer, min_cost numeric, frontier jsonb,
  usage_rate double precision, usage_total double precision, avg_usage_rate double precision,
  field_1_rate double precision, field_2_rate double precision, field_3_rate double precision,
  has_total double precision, version_number integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
AS $$
  WITH per_cost AS (
    SELECT v.team_key, v.enemy_id, v.cost, min(v.time_s) AS seconds
    FROM public.stygian_team_clear_videos v
    WHERE v.enemy_id = ANY(p_enemy_ids) AND v.difficulty = p_difficulty
      AND v.cost IS NOT NULL AND v.time_s IS NOT NULL
      AND v.cost <= p_max_cost + 0.5
    GROUP BY v.team_key, v.enemy_id, v.cost
  ), roster_members AS (
    -- All Traveler elements occupy the same roster slot, including across fields.
    SELECT tc.team_key, tc.character_id, c.name,
      CASE WHEN c.name_id ~ '^Player(Boy|Girl)(-|$)' THEN
        CASE WHEN 'PlayerBoy' = ANY(p_name_ids) THEN 'PlayerBoy' ELSE 'PlayerGirl' END
      ELSE c.name_id END AS member
    FROM (SELECT DISTINCT pc.team_key FROM per_cost pc) k
    JOIN public.team_characters tc ON tc.team_key = k.team_key
    JOIN public.characters c ON c.game_id = tc.character_id
  ), owned AS (
    SELECT r.team_key, array_agg(r.member ORDER BY r.character_id) AS members,
      array_agg(coalesce(r.name, r.member) ORDER BY r.character_id) AS names
    FROM roster_members r
    GROUP BY r.team_key
    HAVING count(*) = 4 AND count(DISTINCT r.member) = 4
      AND bool_and((r.member = ANY(p_name_ids)) IS TRUE)
  ), ranked AS (
    SELECT pc.*, min(pc.seconds) OVER (
      PARTITION BY pc.team_key, pc.enemy_id ORDER BY pc.cost
      ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ) AS cheaper
    FROM per_cost pc JOIN owned o ON o.team_key = pc.team_key
  )
  SELECT o.team_key, o.members, o.names, r.enemy_id, min(r.cost),
    jsonb_agg(jsonb_build_object('c', r.cost, 't', r.seconds) ORDER BY r.cost),
    -- Match the measured RPC shape without inventing statistics.
    NULL::float8, NULL::float8, NULL::float8, NULL::float8, NULL::float8, NULL::float8, NULL::float8, NULL::integer
  FROM ranked r JOIN owned o ON o.team_key = r.team_key
  WHERE r.cheaper IS NULL OR r.seconds < r.cheaper
  GROUP BY o.team_key, o.members, o.names, r.enemy_id
  ORDER BY o.team_key, r.enemy_id
$$;

REVOKE ALL ON FUNCTION public.get_live_stygian_clears_for_roster(text[], integer[], text, numeric)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_live_stygian_clears_for_roster(text[], integer[], text, numeric)
  TO service_role;
NOTIFY pgrst, 'reload schema';
