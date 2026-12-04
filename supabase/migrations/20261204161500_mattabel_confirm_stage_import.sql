-- Only the authenticated staff server route calls this function using service_role.
-- No ranking data changes until the operator explicitly confirms the import.
create or replace function public.mattabel_confirm_stage_import(p_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item record;
  actual_stage record;
  actual_rank record;
  actual_position integer;
  rank_id_value uuid;
  added_count integer := 0;
  result_count integer := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'Invalid import batch' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('mattabel-rank-stage-import'));
  if exists (
    select 1 from jsonb_to_recordset(p_rows) as j(stage_id uuid, player_ref uuid)
    group by j.stage_id,j.player_ref having count(*) > 1
  ) then
    raise exception 'Duplicate athlete' using errcode = '22023';
  end if;

  for item in select * from jsonb_to_recordset(p_rows) as j(
    stage_id uuid, edition_id uuid, gender text, total_teams integer,
    multiplier numeric, player_ref uuid, rank_id uuid, display_name text,
    previous_position integer, position integer, base_points numeric, points_awarded numeric
  ) loop
    select s.edition_id,s.total_teams,s.multiplier,e.gender
      into actual_stage
      from public.rank_stage s join public.rank_edition e on e.id=s.edition_id
      where s.id=item.stage_id and not e.is_archived
      for update of s;
    if not found or actual_stage.edition_id is distinct from item.edition_id
      or actual_stage.total_teams is distinct from item.total_teams
      or actual_stage.multiplier is distinct from item.multiplier
      or actual_stage.gender is distinct from item.gender then
      raise exception 'Stage changed' using errcode = '40001';
    end if;
    if item.player_ref is null or nullif(trim(item.display_name),'') is null
      or not exists(select 1 from public.players p where p.id=item.player_ref
        and upper(trim(p.gender))=item.gender and not coalesce(p.is_placeholder,false)) then
      raise exception 'Athlete changed' using errcode = '40001';
    end if;
    if item.position is not null and (item.position not between 1 and item.total_teams
      or item.base_points is null or item.points_awarded is null) then
      raise exception 'Invalid placement' using errcode = '22023';
    end if;

    rank_id_value := item.rank_id;
    if rank_id_value is null then
      if exists(select 1 from public.rank_player p where p.edition_id=item.edition_id
        and (p.player_ref=item.player_ref or upper(trim(p.display_name))=upper(trim(item.display_name)))) then
        raise exception 'Ranking athlete changed' using errcode = '40001';
      end if;
      insert into public.rank_player(edition_id,display_name,player_ref)
        values(item.edition_id,item.display_name,item.player_ref)
        returning player_id into rank_id_value;
      added_count := added_count+1;
    else
      select p.player_ref into actual_rank from public.rank_player p
        where p.edition_id=item.edition_id and p.player_id=rank_id_value for update;
      if not found or (actual_rank.player_ref is not null and actual_rank.player_ref<>item.player_ref) then
        raise exception 'Ranking athlete changed' using errcode = '40001';
      end if;
    end if;

    select r.position into actual_position from public.rank_stage_result r
      where r.stage_id=item.stage_id and r.player_id=rank_id_value for update;
    if actual_position is distinct from item.previous_position then
      raise exception 'Placement changed' using errcode = '40001';
    end if;
    if item.position is not null then
      insert into public.rank_stage_result(stage_id,player_id,position,base_points,multiplier,points_awarded)
        values(item.stage_id,rank_id_value,item.position,item.base_points,item.multiplier,item.points_awarded)
        on conflict(stage_id,player_id) do update set
          position=excluded.position,base_points=excluded.base_points,
          multiplier=excluded.multiplier,points_awarded=excluded.points_awarded;
      result_count := result_count+1;
    end if;
  end loop;
  return jsonb_build_object('added',added_count,'results',result_count);
end;
$$;
revoke all on function public.mattabel_confirm_stage_import(jsonb) from public, anon, authenticated;
grant execute on function public.mattabel_confirm_stage_import(jsonb) to service_role;
