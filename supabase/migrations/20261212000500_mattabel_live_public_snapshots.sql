-- Only publication metadata is added; no existing scores, results or registrations are changed.
alter table public.group_states add column if not exists auto_publication_done boolean not null default false;

create or replace function public.mattabel_remember_group_publication()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.is_public or (tg_op='UPDATE' and (old.is_public or old.auto_publication_done)) then
    new.auto_publication_done := true;
  end if;
  return new;
end;
$$;
drop trigger if exists mattabel_remember_group_publication on public.group_states;
create trigger mattabel_remember_group_publication before insert or update on public.group_states
for each row execute function public.mattabel_remember_group_publication();

-- Validate only real, distinct registered teams in every configured slot.
create or replace function public.mattabel_groups_composed(p_id uuid,p_state jsonb)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare n int; cap int; i int; j int; l text; rid text; seen text[] := array[]::text[];
begin
  if coalesce(p_state->>'groupsCount','') !~ '^[0-9]{1,2}$' then return false; end if;
  n := (p_state->>'groupsCount')::int;
  if n<1 or n>26 then return false; end if;
  for i in 1..n loop
    l := chr(64+i);
    if coalesce(p_state->'meta'->l->>'capacity','') !~ '^[0-9]{1,2}$' then return false; end if;
    cap := (p_state->'meta'->l->>'capacity')::int;
    if cap<2 or cap>20 then return false; end if;
    for j in 1..cap loop
      rid := p_state->'assign'->>(l||'-'||j);
      if rid is null or rid='' or rid=any(seen) or coalesce(btrim(p_state->'labels'->>rid),'')=''
        or not exists(select 1 from public.registrations r where r.tournament_id=p_id and r.id::text=rid) then
        return false;
      end if;
      seen := array_append(seen,rid);
    end loop;
  end loop;
  return true;
end;
$$;

create or replace function public.mattabel_first_group_time(p_state jsonb)
returns time language sql immutable security invoker set search_path='' as $$
  select coalesce(min(case when v ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$' then v::time end),time '08:00')
  from jsonb_each(case when jsonb_typeof(p_state->'times')='object' then p_state->'times' else '{}'::jsonb end) t
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(t.value)='array' then t.value else '[]'::jsonb end) x(v)
$$;

create or replace function public.mattabel_auto_publish_groups(p_tour_id uuid default null,p_tournament_id uuid default null)
returns integer language plpgsql security invoker set search_path='' as $$
declare changed int;
begin
  update public.group_states g
  set is_public=true,auto_publication_done=true,
      state=jsonb_set(g.state,'{isPublic}','true'::jsonb),
      updated_at=greatest(clock_timestamp(),g.updated_at+interval '1 millisecond')
  from public.tournaments t
  where t.id=g.tournament_id and t.status='open'
    and (p_tour_id is null or t.tour_id=p_tour_id)
    and (p_tournament_id is null or t.id=p_tournament_id)
    and not coalesce((to_jsonb(t)->>'archived')::boolean,false)
    and not coalesce(g.is_public,false) and not g.auto_publication_done
    -- Do not reopen old tournaments during post-event data entry.
    and t.event_date >= greatest(date '2026-12-12',(now() at time zone 'Europe/Rome')::date)
    and t.event_date <= (now() at time zone 'Europe/Rome')::date+1
    and now() >= ((t.event_date + public.mattabel_first_group_time(g.state)) at time zone 'Europe/Rome') - interval '24 hours'
    and public.mattabel_groups_composed(t.id,g.state);
  get diagnostics changed = row_count;
  return changed;
end;
$$;

-- Live RPCs use distinct request bodies to avoid stale intermediary caches.
create or replace function public.mattabel_athlete_tournaments_live_v3(p_tour_id uuid,p_request_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  perform public.mattabel_auto_publish_groups(p_tour_id,null);
  return public.mattabel_athlete_tournaments_live(p_tour_id);
end;
$$;
create or replace function public.mattabel_athlete_group_snapshot(p_tournament_id uuid,p_request_id text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  perform public.mattabel_auto_publish_groups(null,p_tournament_id);
  select jsonb_build_object('is_public',coalesce(g.is_public,false),'state',case when g.is_public then g.state else null end)
  into result from public.group_states g where g.tournament_id=p_tournament_id;
  return result;
end;
$$;
-- Private group state is delivered only to the service-role server, which
-- extracts names of completed qualifications referenced by the public bracket.
create or replace function public.mattabel_athlete_bracket_snapshot(p_tournament_id uuid,p_request_id text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('is_public',coalesce(b.is_public,false),
    'state',case when b.is_public then b.state else null end,
    'group_state',case when b.is_public then g.state else null end)
  from public.bracket_states b left join public.group_states g on g.tournament_id=b.tournament_id
  where b.tournament_id=p_tournament_id
$$;

revoke execute on function public.mattabel_remember_group_publication(),public.mattabel_groups_composed(uuid,jsonb),public.mattabel_first_group_time(jsonb),public.mattabel_auto_publish_groups(uuid,uuid),public.mattabel_athlete_tournaments_live_v3(uuid,text),public.mattabel_athlete_group_snapshot(uuid,text),public.mattabel_athlete_bracket_snapshot(uuid,text) from public,anon,authenticated;
grant execute on function public.mattabel_groups_composed(uuid,jsonb),public.mattabel_first_group_time(jsonb),public.mattabel_auto_publish_groups(uuid,uuid),public.mattabel_athlete_tournaments_live_v3(uuid,text),public.mattabel_athlete_group_snapshot(uuid,text),public.mattabel_athlete_bracket_snapshot(uuid,text) to service_role;
