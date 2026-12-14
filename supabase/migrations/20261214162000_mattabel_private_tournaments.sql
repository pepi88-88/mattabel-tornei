-- Additive migration: existing tournaments are public and remain unchanged.
alter table public.tournaments add column if not exists is_private boolean not null default false;
create table if not exists public.tournament_private_links (
  tournament_id uuid primary key references public.tournaments(id) on delete cascade,
  token text not null unique check(token ~ '^[0-9a-f]{64}$'),
  enabled boolean not null default true
);
alter table public.tournament_private_links enable row level security;
revoke all on public.tournament_private_links from public,anon,authenticated;
grant select,insert,update,delete on public.tournament_private_links to service_role;
-- Restrictive policies are ANDed with existing permissive policies. They preserve ordinary events.
create policy mattabel_public_tournaments_only on public.tournaments as restrictive for all to anon,authenticated
using (not is_private) with check (not is_private);
create policy mattabel_public_groups_only on public.group_states as restrictive for all to anon,authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private))
with check (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private));
create policy mattabel_public_brackets_only on public.bracket_states as restrictive for all to anon,authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private))
with check (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private));
create policy mattabel_public_registrations_only on public.registrations as restrictive for all to anon,authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private))
with check (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private));
create policy mattabel_public_matches_only on public.matches as restrictive for all to anon,authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private))
with check (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private));
create policy mattabel_public_group_rows_only on public.groups as restrictive for all to anon,authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private))
with check (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private));
create policy mattabel_public_group_members_only on public.group_registrations as restrictive for all to anon,authenticated
using (exists(select 1 from public.groups g join public.tournaments t on t.id=g.tournament_id where g.id=group_id and not t.is_private))
with check (exists(select 1 from public.groups g join public.tournaments t on t.id=g.tournament_id where g.id=group_id and not t.is_private));
create policy mattabel_public_leaderboard_events_only on public.leaderboard_events as restrictive for all to anon,authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private))
with check (exists(select 1 from public.tournaments t where t.id=tournament_id and not t.is_private));

-- Atomic creation: a private tournament never exists without a restricted link.
create function public.mattabel_create_private_tournament(p_tour uuid,p_name text,p_date date,p_max integer,p_token text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare t public.tournaments;
begin
  insert into public.tournaments(tour_id,name,event_date,max_teams,multiplier,is_private)
  values(p_tour,p_name,p_date,p_max,1,true) returning * into t;
  insert into public.tournament_private_links(tournament_id,token) values(t.id,p_token);
  return to_jsonb(t);
end;
$$;
-- Public tour list hides private rows at the source, including older list clients.
create or replace function public.mattabel_athlete_tournaments_live(p_tour_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',t.id,'name',t.name,'event_date',t.event_date,'status',t.status,
    'registration_url',to_jsonb(t)->>'registration_url',
    'groups_public',coalesce(g.is_public,false),'brackets_public',coalesce(b.is_public,false),
    'times',g.state->'times','registrations_count',case when coalesce(g.is_public,false) or coalesce(b.is_public,false)
      then null else (select count(*) from public.registrations r where r.tournament_id=t.id) end
  ) order by t.event_date asc nulls last,t.created_at asc),'[]'::jsonb)
  from public.tournaments t left join public.group_states g on g.tournament_id=t.id
  left join public.bracket_states b on b.tournament_id=t.id
  where t.tour_id=p_tour_id and not t.is_private and t.status<>'closed'
    and not coalesce((to_jsonb(t)->>'archived')::boolean,false)
$$;
-- A new nonce-bearing snapshot is used for both public and capability-link reads.
-- The token is checked in the same SQL statement as the state. Revocation is immediate.
create function public.mattabel_private_event_snapshot(p_token text,p_request_id text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('id',t.id,'tour_id',t.tour_id,'name',t.name,'event_date',t.event_date,'status',t.status,
     'groups_public',coalesce(g.is_public,false),'brackets_public',coalesce(b.is_public,false))
  from public.tournament_private_links l join public.tournaments t on t.id=l.tournament_id
  left join public.group_states g on g.tournament_id=t.id left join public.bracket_states b on b.tournament_id=t.id
  where t.is_private and l.enabled and l.token=p_token
$$;
create function public.mattabel_authorized_group_snapshot(p_tournament_id uuid,p_token text,p_request_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  -- Auto-publication follows the existing staff settings, only for an authorized read.
  if not exists(select 1 from public.tournaments t where t.id=p_tournament_id and
     (not t.is_private or exists(select 1 from public.tournament_private_links l where l.tournament_id=t.id and l.enabled and l.token=p_token))) then
    return null;
  end if;
  perform public.mattabel_auto_publish_groups(null,p_tournament_id);
  select jsonb_build_object('is_public',coalesce(g.is_public,false),'state',case when g.is_public then g.state else null end)
  into result from public.tournaments t left join public.group_states g on g.tournament_id=t.id
  where t.id=p_tournament_id and (not t.is_private or exists(select 1 from public.tournament_private_links l where l.tournament_id=t.id and l.enabled and l.token=p_token));
  return result;
end;
$$;
create function public.mattabel_authorized_bracket_snapshot(p_tournament_id uuid,p_token text,p_request_id text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('is_public',coalesce(b.is_public,false),'state',case when b.is_public then b.state else null end,
     'group_state',case when b.is_public then g.state else null end)
  from public.tournaments t left join public.bracket_states b on b.tournament_id=t.id
  left join public.group_states g on g.tournament_id=t.id
  where t.id=p_tournament_id and (not t.is_private or exists(select 1 from public.tournament_private_links l where l.tournament_id=t.id and l.enabled and l.token=p_token))
$$;
-- Legacy RPC calls cannot bypass capability checks.
create or replace function public.mattabel_athlete_group_snapshot(p_tournament_id uuid,p_request_id text)
returns jsonb language sql security invoker set search_path='' as $$
  select public.mattabel_authorized_group_snapshot(p_tournament_id,null,p_request_id)
$$;
create or replace function public.mattabel_athlete_bracket_snapshot(p_tournament_id uuid,p_request_id text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select public.mattabel_authorized_bracket_snapshot(p_tournament_id,null,p_request_id)
$$;
revoke execute on function public.mattabel_create_private_tournament(uuid,text,date,integer,text),public.mattabel_private_event_snapshot(text,text),public.mattabel_authorized_group_snapshot(uuid,text,text),public.mattabel_authorized_bracket_snapshot(uuid,text,text) from public,anon,authenticated;
grant execute on function public.mattabel_create_private_tournament(uuid,text,date,integer,text),public.mattabel_private_event_snapshot(text,text),public.mattabel_authorized_group_snapshot(uuid,text,text),public.mattabel_authorized_bracket_snapshot(uuid,text,text) to service_role;
-- A private tournament can never become an event of the legacy leaderboard.
create function public.mattabel_no_private_leaderboard_event() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if exists(select 1 from public.tournaments t where t.id=new.tournament_id and t.is_private) then
    raise exception 'Le tappe private sono escluse dalla classifica stagionale';
  end if;
  return new;
end;
$$;
create trigger mattabel_no_private_leaderboard_event before insert or update on public.leaderboard_events for each row execute function public.mattabel_no_private_leaderboard_event();
revoke execute on function public.mattabel_no_private_leaderboard_event() from public,anon,authenticated;
