-- A unique request ID makes every read distinct even if an intermediary
-- incorrectly caches identical RPC POST bodies. The existing live query
-- remains the single source of tournament visibility and counts.
create or replace function public.mattabel_athlete_tournaments_live_v2(p_tour_id uuid, p_request_id text)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select public.mattabel_athlete_tournaments_live(p_tour_id)
$$;
revoke execute on function public.mattabel_athlete_tournaments_live_v2(uuid,text) from public, anon, authenticated;
grant execute on function public.mattabel_athlete_tournaments_live_v2(uuid,text) to service_role;
