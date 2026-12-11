-- get_character_top_teams_by_version_abyss read team_stats_stygian, so the
-- Analytics tab's Abyss mode showed a character's Stygian teams (numbered by
-- Stygian version). Same function, reading team_stats_abyss. The signature
-- and return type are unchanged, so existing grants carry over.

CREATE OR REPLACE FUNCTION public.get_character_top_teams_by_version_abyss(
  p_name_id text,
  p_limit integer DEFAULT 5
)
RETURNS TABLE (
  version_number integer,
  team_key text,
  members text[],
  members_names text[],
  usage_rate double precision,
  usage_total bigint,
  field_1_rate double precision,
  field_2_rate double precision,
  has_total bigint
)
LANGUAGE sql
STABLE
AS $function$
  with target as (
    select game_id from public.characters where name_id = p_name_id
  ),
  ranked as (
    select
      ts.version_number,
      ts.team_key,
      ts.usage_rate,
      ts.usage_total,
      ts.field_1_rate,
      ts.field_2_rate,
      ts.has_total,
      row_number() over (
        partition by ts.version_number
        order by ts.usage_rate desc, ts.usage_total desc, ts.team_key
      ) as rn
    from public.team_stats_abyss ts
    join public.team_characters tc on tc.team_key = ts.team_key
    join target t on t.game_id = tc.character_id
  )
  select
    r.version_number,
    r.team_key,
    array_agg(c.name_id order by c.name_id) as members,
    array_agg(c.name order by c.name_id) as members_names,
    r.usage_rate,
    r.usage_total,
    r.field_1_rate,
    r.field_2_rate,
    r.has_total
  from ranked r
  join public.team_characters tc on tc.team_key = r.team_key
  join public.characters c on c.game_id = tc.character_id
  where r.rn <= greatest(p_limit, 1)
  group by
    r.version_number, r.team_key, r.usage_rate, r.usage_total,
    r.field_1_rate, r.field_2_rate, r.has_total, r.rn
  order by r.version_number, r.rn;
$function$;
