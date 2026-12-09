-- Read active tournaments, publication flags and registration counts in one live snapshot.
-- Only service_role may execute this function; no individual registration data is returned.
create or replace function public.mattabel_athlete_tournaments_live(p_tour_id uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,
    'name',t.name,
    'event_date',t.event_date,
    'status',t.status,
    'registration_url',to_jsonb(t)->>'registration_url',
    'groups_public',coalesce(g.is_public,false),
    'brackets_public',coalesce(b.is_public,false),
    'times',g.state->'times',
    'registrations_count',case when coalesce(g.is_public,false) or coalesce(b.is_public,false)
      then null else (select count(*) from public.registrations r where r.tournament_id=t.id) end
  ) order by t.event_date asc nulls last,t.created_at asc), '[]'::jsonb)
  from public.tournaments t
  left join public.group_states g on g.tournament_id=t.id
  left join public.bracket_states b on b.tournament_id=t.id
  where t.tour_id=p_tour_id and t.status<>'closed'
    and not coalesce((to_jsonb(t)->>'archived')::boolean,false)
$$;
revoke execute on function public.mattabel_athlete_tournaments_live(uuid) from public, anon, authenticated;
grant execute on function public.mattabel_athlete_tournaments_live(uuid) to service_role;
