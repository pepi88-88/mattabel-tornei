-- Read both publication flags from the same database snapshot.
create or replace function public.mattabel_athlete_publication(p_tournament_ids uuid[])
returns table(tournament_id uuid, groups_public boolean, brackets_public boolean, times jsonb)
language sql stable security invoker set search_path = ''
as $$
  select ids.id, coalesce(g.is_public,false), coalesce(b.is_public,false), g.state->'times'
  from unnest(p_tournament_ids) as ids(id)
  left join public.group_states g on g.tournament_id=ids.id
  left join public.bracket_states b on b.tournament_id=ids.id
$$;
revoke execute on function public.mattabel_athlete_publication(uuid[]) from public, anon, authenticated;
grant execute on function public.mattabel_athlete_publication(uuid[]) to service_role;
