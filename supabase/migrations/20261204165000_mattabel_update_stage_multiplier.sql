-- Atomic correction of a seasonal stage coefficient; existing placements stay intact.
create or replace function public.mattabel_update_stage_multiplier(
  p_stage_id uuid, p_multiplier numeric, p_expected_multiplier numeric
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  s record;
  cfg record;
  total integer;
  base_value numeric;
  min_value numeric;
  alpha numeric;
  changed integer := 0;
begin
  if p_multiplier is null or p_multiplier <= 0 or p_multiplier > 9999.99
    or p_multiplier <> round(p_multiplier,2) then
    raise exception 'Invalid multiplier' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('mattabel-rank-stage-import'));
  select st.total_teams, st.multiplier into s from public.rank_stage st
    join public.rank_edition e on e.id=st.edition_id
    where st.id=p_stage_id and not e.is_archived for update of st;
  if not found or s.multiplier is distinct from p_expected_multiplier then
    raise exception 'Stage changed' using errcode='40001';
  end if;
  total := s.total_teams;
  if total is null or total < 1 or exists (
    select 1 from public.rank_stage_result r where r.stage_id=p_stage_id
    and (r.position is null or r.position not between 1 and total)
  ) then
    raise exception 'Invalid existing placements' using errcode='22023';
  end if;
  select c.base,c.min_last,c.curve_percent into cfg from public.rank_legend_curve c
    where c.bucket=case when total<=8 then 'S' when total<=16 then 'M' when total<=32 then 'L' else 'XL' end;
  base_value:=coalesce(cfg.base,100);
  min_value:=coalesce(cfg.min_last,10);
  alpha:=greatest(0.01,coalesce(cfg.curve_percent,100)/100);
  update public.rank_stage set multiplier=p_multiplier where id=p_stage_id;
  update public.rank_stage_result r set
    multiplier=p_multiplier,
    base_points=round(case when total<=1 then base_value else
      min_value+(base_value-min_value)*power((total-r.position)::numeric/(total-1),alpha) end),
    points_awarded=round(p_multiplier*(case when total<=1 then base_value else
      min_value+(base_value-min_value)*power((total-r.position)::numeric/(total-1),alpha) end))
    where r.stage_id=p_stage_id;
  get diagnostics changed=row_count;
  return jsonb_build_object('multiplier',p_multiplier,'results',changed);
end;
$$;
revoke all on function public.mattabel_update_stage_multiplier(uuid,numeric,numeric) from public,anon,authenticated;
grant execute on function public.mattabel_update_stage_multiplier(uuid,numeric,numeric) to service_role;
