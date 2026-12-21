create table public.athlete_registry_entries (
 id uuid primary key default gen_random_uuid(),
 player_id uuid not null,
 player_name text not null,
 reason text not null check (reason in ('late','absent','other','note')),
 note text,
 tournament_id uuid,
 tournament_name text,
 event_date date,
 registration_id uuid,
 source text not null check (source in ('removal','manual')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 reset_at timestamptz,
 voided_at timestamptz,
 constraint athlete_registry_note_length check (note is null or char_length(note)<=1000),
 constraint athlete_registry_note_required check (reason not in ('other','note') or nullif(btrim(note),'') is not null),
 constraint athlete_registry_removal_origin check ((source='removal' and registration_id is not null and tournament_id is not null) or (source='manual' and registration_id is null))
);
create index athlete_registry_player_history on public.athlete_registry_entries(player_id,created_at desc);
create index athlete_registry_active on public.athlete_registry_entries(player_id) where reset_at is null and voided_at is null and reason<>'note';
create unique index athlete_registry_one_per_removal on public.athlete_registry_entries(registration_id,player_id) where registration_id is not null;
alter table public.athlete_registry_entries enable row level security;
revoke all on public.athlete_registry_entries from public,anon,authenticated;
grant select,insert,update on public.athlete_registry_entries to service_role;

-- Idempotency receipts contain identifiers only, never private note text.
create table public.athlete_registry_removals(
 registration_id uuid primary key,
 request_id uuid not null unique,
 tournament_id uuid not null,
 created_at timestamptz not null default now()
);
alter table public.athlete_registry_removals enable row level security;
revoke all on public.athlete_registry_removals from public,anon,authenticated;
grant select,insert on public.athlete_registry_removals to service_role;

create or replace function public.mattabel_registry_counts(p_tournament_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_object_agg(c.player_id::text,c.n),'{}'::jsonb) from (
 select e.player_id,count(*) n
 from public.athlete_registry_entries e
 where e.reset_at is null and e.voided_at is null and e.reason<>'note'
 and exists (
 select 1 from public.registrations r join public.teams t on t.id=r.team_id
 where r.tournament_id=p_tournament_id and e.player_id in (t.player_a,t.player_b,r.c_player_id,r.d_player_id)
 )
 group by e.player_id
 ) c
$$;
revoke all on function public.mattabel_registry_counts(uuid) from public,anon,authenticated;
grant execute on function public.mattabel_registry_counts(uuid) to service_role;

create or replace function public.mattabel_remove_registration_with_registry(
 p_registration_id uuid,p_tournament_id uuid,p_request_id uuid,
 p_expected_players uuid[],p_responsible uuid[],p_reason text,p_note text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 r public.registrations%rowtype;
 tm public.teams%rowtype;
 tr public.tournaments%rowtype;
 receipt public.athlete_registry_removals%rowtype;
 actual uuid[]; expected uuid[]; responsible uuid[]; n text;
begin
 if p_registration_id is null or p_tournament_id is null or p_request_id is null or p_expected_players is null or p_responsible is null then raise exception 'Invalid request' using errcode='22023'; end if;
 select * into receipt from public.athlete_registry_removals where registration_id=p_registration_id;
 if found then
  if receipt.request_id=p_request_id and receipt.tournament_id=p_tournament_id then return jsonb_build_object('ok',true,'already_removed',true); end if;
  raise exception 'Registration already removed' using errcode='40001';
 end if;
 select * into r from public.registrations where id=p_registration_id and tournament_id=p_tournament_id for update;
 if not found then
  if exists(select 1 from public.athlete_registry_removals where registration_id=p_registration_id and request_id=p_request_id and tournament_id=p_tournament_id) then return jsonb_build_object('ok',true,'already_removed',true); end if;
  raise exception 'Registration changed' using errcode='40001';
 end if;
 select * into tr from public.tournaments where id=r.tournament_id for share;
 if not found or tr.status='closed' then raise exception 'Tournament closed' using errcode='40001'; end if;
 select * into tm from public.teams where id=r.team_id for update;
 if not found then raise exception 'Team changed' using errcode='40001'; end if;
 select coalesce(array_agg(p.id order by p.id),'{}'::uuid[]) into actual
 from public.players p where not p.is_placeholder and p.id=any(array[
  tm.player_a,case when r.partner_status='paired' then tm.player_b end,
  case when coalesce(r.team_format,2)>=3 and coalesce(r.c_status,'paired')='paired' then r.c_player_id end,
  case when coalesce(r.team_format,2)>=4 and coalesce(r.d_status,'paired')='paired' then r.d_player_id end
 ]);
 select coalesce(array_agg(distinct x order by x),'{}'::uuid[]) into expected from unnest(p_expected_players) x;
 select coalesce(array_agg(distinct x order by x),'{}'::uuid[]) into responsible from unnest(p_responsible) x;
 if actual is distinct from expected then raise exception 'Team changed' using errcode='40001'; end if;
 n:=nullif(btrim(coalesce(p_note,'')),'');
 if p_reason is null then
  if cardinality(responsible)<>0 or n is not null then raise exception 'Invalid unrecorded removal' using errcode='22023'; end if;
 elsif p_reason not in ('late','absent','other') or cardinality(responsible)=0 or not(responsible<@actual) or char_length(coalesce(n,''))>1000 or (p_reason='other' and n is null) or (p_reason<>'other' and n is not null) then
  raise exception 'Invalid responsible athletes or reason' using errcode='22023';
 end if;
 -- Do not silently cascade-delete actual match records.
 if exists(select 1 from public.matches m where m.team1_registration_id=r.id or m.team2_registration_id=r.id or m.winner_registration_id=r.id) then raise exception 'Registration has match records' using errcode='40001'; end if;
 if p_reason is not null then
  insert into public.athlete_registry_entries(player_id,player_name,reason,note,tournament_id,tournament_name,event_date,registration_id,source)
  select p.id,btrim(p.last_name||' '||p.first_name),p_reason,n,tr.id,tr.name,coalesce(tr.event_date,tr.start_date),r.id,'removal'
  from public.players p where p.id=any(responsible);
 end if;
 delete from public.registrations where id=r.id;
 delete from public.teams where id=tm.id and not exists(select 1 from public.registrations where team_id=tm.id);
 insert into public.athlete_registry_removals(registration_id,request_id,tournament_id) values(r.id,p_request_id,r.tournament_id);
 return jsonb_build_object('ok',true,'recorded',cardinality(responsible));
end $$;
revoke all on function public.mattabel_remove_registration_with_registry(uuid,uuid,uuid,uuid[],uuid[],text,text) from public,anon,authenticated;
grant execute on function public.mattabel_remove_registration_with_registry(uuid,uuid,uuid,uuid[],uuid[],text,text) to service_role;

