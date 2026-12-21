create schema mattabel_maintenance;
revoke all on schema mattabel_maintenance from public, anon, authenticated, service_role;
create table mattabel_maintenance.ranking_backup (
  backup_id text primary key, created_at timestamptz not null default now(), snapshot jsonb not null
);
alter table mattabel_maintenance.ranking_backup enable row level security;
revoke all on table mattabel_maintenance.ranking_backup from public, anon, authenticated, service_role;
insert into mattabel_maintenance.ranking_backup(backup_id,snapshot)
select 'before_ranking_repair_20261221', jsonb_build_object(
 'editions',(select coalesce(jsonb_agg(to_jsonb(e) order by id),'[]') from public.rank_edition e),
 'players',(select coalesce(jsonb_agg(to_jsonb(p) order by edition_id,player_id),'[]') from public.rank_player p),
 'stages',(select coalesce(jsonb_agg(to_jsonb(s) order by id),'[]') from public.rank_stage s),
 'results',(select coalesce(jsonb_agg(to_jsonb(r) order by stage_id,player_id),'[]') from public.rank_stage_result r),
 'adjustments',(select coalesce(jsonb_agg(to_jsonb(a) order by edition_id,player_id),'[]') from public.rank_adjustment a),
 'legend_curve',(select coalesce(jsonb_agg(to_jsonb(c) order by bucket),'[]') from public.rank_legend_curve c),
 'legend',(select coalesce(jsonb_agg(to_jsonb(l) order by tour_id,gender,total_teams,position),'[]') from public.rank_legend l)
);
