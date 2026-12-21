create or replace function public.mattabel_save_rank_placements(p_stage_id uuid,p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 s record; cfg record; item record; actual integer; raw_points numeric; changed integer:=0;
begin
 if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) not between 1 and 1000 then
   raise exception 'Invalid changes' using errcode='22023';
 end if;
 if exists(select 1 from jsonb_to_recordset(p_changes) as j(player_id uuid,previous_position integer,position integer) group by player_id having count(*)>1) then
   raise exception 'Duplicate player' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtext('mattabel-rank-stage-import'));
 select st.edition_id,st.total_teams,st.multiplier into s from public.rank_stage st join public.rank_edition e on e.id=st.edition_id where st.id=p_stage_id and not e.is_archived for update of st;
 if not found or s.total_teams<1 then raise exception 'Stage unavailable' using errcode='22023'; end if;
 select c.base,c.min_last,c.curve_percent into cfg from public.rank_legend_curve c where c.bucket=case when s.total_teams<=8 then 'S' when s.total_teams<=16 then 'M' when s.total_teams<=32 then 'L' else 'XL' end;
 if not found then raise exception 'Scoring curve unavailable' using errcode='22023'; end if;
 for item in select * from jsonb_to_recordset(p_changes) as j(player_id uuid,previous_position integer,position integer) loop
   if item.player_id is null or not exists(select 1 from public.rank_player p where p.edition_id=s.edition_id and p.player_id=item.player_id)
      or (item.position is not null and item.position not between 1 and s.total_teams)
      or (item.previous_position is not null and item.previous_position not between 1 and s.total_teams) then
     raise exception 'Invalid placement' using errcode='22023';
   end if;
   select r.position into actual from public.rank_stage_result r where r.stage_id=p_stage_id and r.player_id=item.player_id for update;
   if actual is distinct from item.previous_position and actual is distinct from item.position then
     raise exception 'Placement changed' using errcode='40001';
   end if;
   if actual is not distinct from item.position then continue; end if;
   if item.position is null then
     delete from public.rank_stage_result where stage_id=p_stage_id and player_id=item.player_id;
   else
     raw_points:=case when s.total_teams<=1 then cfg.base else cfg.min_last+(cfg.base-cfg.min_last)*power((s.total_teams-item.position)::numeric/(s.total_teams-1),greatest(0.01,cfg.curve_percent/100)) end;
     insert into public.rank_stage_result(stage_id,player_id,position,base_points,multiplier,points_awarded)
     values(p_stage_id,item.player_id,item.position,floor(raw_points+0.5),s.multiplier,floor(raw_points*coalesce(nullif(s.multiplier,0),1)+0.5))
     on conflict(stage_id,player_id) do update set position=excluded.position,base_points=excluded.base_points,multiplier=excluded.multiplier,points_awarded=excluded.points_awarded;
   end if;
   changed:=changed+1;
 end loop;
 return jsonb_build_object('count',changed);
end $$;
revoke all on function public.mattabel_save_rank_placements(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mattabel_save_rank_placements(uuid,jsonb) to service_role;
-- Protect the verified ranking inputs throughout the repair.
lock table public.rank_edition,public.rank_player,public.rank_stage,public.rank_stage_result,public.rank_adjustment,public.rank_legend_curve in share row exclusive mode;
do $$
declare current_hash text;
begin
 select md5(jsonb_build_array((select jsonb_agg(to_jsonb(e) order by id) from public.rank_edition e),(select jsonb_agg(to_jsonb(p) order by edition_id,player_id) from public.rank_player p),(select jsonb_agg(to_jsonb(s) order by id) from public.rank_stage s),(select jsonb_agg(to_jsonb(r)-'base_points'-'multiplier'-'points_awarded' order by stage_id,player_id) from public.rank_stage_result r),(select jsonb_agg(to_jsonb(a) order by edition_id,player_id) from public.rank_adjustment a),(select jsonb_agg(to_jsonb(c) order by bucket) from public.rank_legend_curve c))::text) into current_hash;
 if current_hash is distinct from (select md5(jsonb_build_array(
    nullif(snapshot->'editions','[]'::jsonb),nullif(snapshot->'players','[]'::jsonb),nullif(snapshot->'stages','[]'::jsonb),
    (select jsonb_agg(x-'base_points'-'multiplier'-'points_awarded' order by x->>'stage_id',x->>'player_id') from jsonb_array_elements(snapshot->'results') x),
    nullif(snapshot->'adjustments','[]'::jsonb),nullif(snapshot->'legend_curve','[]'::jsonb))::text) from mattabel_maintenance.ranking_backup where backup_id='before_ranking_repair_20261221') then raise exception 'Ranking inputs have changed: repair aborted'; end if;
end $$;
with computed as (
 select r.stage_id,r.player_id,s.multiplier,
 case when s.total_teams<=1 then c.base else c.min_last+(c.base-c.min_last)*power((s.total_teams-r.position)::numeric/(s.total_teams-1),greatest(0.01,c.curve_percent/100)) end as raw
 from public.rank_stage_result r join public.rank_stage s on s.id=r.stage_id
 join public.rank_legend_curve c on c.bucket=case when s.total_teams<=8 then 'S' when s.total_teams<=16 then 'M' when s.total_teams<=32 then 'L' else 'XL' end
)
update public.rank_stage_result r set base_points=floor(c.raw+0.5),multiplier=c.multiplier,points_awarded=floor(c.raw*coalesce(nullif(c.multiplier,0),1)+0.5)
from computed c where r.stage_id=c.stage_id and r.player_id=c.player_id and (r.base_points,r.multiplier,r.points_awarded) is distinct from (floor(c.raw+0.5),c.multiplier,floor(c.raw*coalesce(nullif(c.multiplier,0),1)+0.5));

