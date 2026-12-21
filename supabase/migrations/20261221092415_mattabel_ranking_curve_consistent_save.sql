create or replace function public.mattabel_save_rank_curve(p_settings jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare changed integer;
begin
 if jsonb_typeof(p_settings) is distinct from 'array' or jsonb_array_length(p_settings)<>4 then raise exception 'Invalid curve' using errcode='22023'; end if;
 if (select count(distinct bucket) from jsonb_to_recordset(p_settings) as j(bucket text,base numeric,min_last numeric,curve_percent numeric) where bucket in ('S','M','L','XL') and base is not null and min_last is not null and curve_percent is not null)<>4 then raise exception 'Invalid curve' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtext('mattabel-rank-stage-import'));
 insert into public.rank_legend_curve(bucket,base,min_last,curve_percent)
 select bucket,base,min_last,curve_percent from jsonb_to_recordset(p_settings) as j(bucket text,base numeric,min_last numeric,curve_percent numeric)
 on conflict(bucket) do update set base=excluded.base,min_last=excluded.min_last,curve_percent=excluded.curve_percent;
 with computed as (
 select r.stage_id,r.player_id,s.multiplier,
 case when s.total_teams<=1 then c.base else c.min_last+(c.base-c.min_last)*power((s.total_teams-r.position)::numeric/(s.total_teams-1),greatest(0.01,c.curve_percent/100)) end as raw
 from public.rank_stage_result r join public.rank_stage s on s.id=r.stage_id
 join public.rank_legend_curve c on c.bucket=case when s.total_teams<=8 then 'S' when s.total_teams<=16 then 'M' when s.total_teams<=32 then 'L' else 'XL' end
 where r.position between 1 and s.total_teams
 )
 update public.rank_stage_result r set base_points=floor(c.raw+0.5),multiplier=c.multiplier,points_awarded=floor(c.raw*coalesce(nullif(c.multiplier,0),1)+0.5)
 from computed c where r.stage_id=c.stage_id and r.player_id=c.player_id and (r.base_points,r.multiplier,r.points_awarded) is distinct from (floor(c.raw+0.5),c.multiplier,floor(c.raw*coalesce(nullif(c.multiplier,0),1)+0.5));
 get diagnostics changed=row_count;
 return jsonb_build_object('recalculated',changed);
end $$;
revoke all on function public.mattabel_save_rank_curve(jsonb) from public,anon,authenticated;
grant execute on function public.mattabel_save_rank_curve(jsonb) to service_role;
