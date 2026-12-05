-- One-way automatic publication. Explicit Staff visibility edits stay authoritative.
-- Adding the marker alone does not change the current visibility of any tournament.
alter table public.bracket_states add column if not exists groups_auto_publish_done boolean not null default false;

create or replace function public.mattabel_save_group_state(
  p_tournament_id uuid,
  p_state jsonb,
  p_expected_updated_at timestamptz,
  p_previous_ready boolean,
  p_next_ready boolean
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare saved_at timestamptz; changed_public boolean := false;
begin
  if p_expected_updated_at is null then
    insert into public.group_states(tournament_id,state,is_public,updated_at)
    values (p_tournament_id,p_state,coalesce((p_state->>'isPublic')::boolean,false),clock_timestamp())
    on conflict(tournament_id) do nothing
    returning updated_at into saved_at;
  else
    update public.group_states
      set state=p_state,is_public=coalesce((p_state->>'isPublic')::boolean,false),
          updated_at=greatest(clock_timestamp(),p_expected_updated_at+interval '1 millisecond')
      where tournament_id=p_tournament_id and updated_at=p_expected_updated_at
      returning updated_at into saved_at;
  end if;
  if saved_at is null then return jsonb_build_object('ok',false); end if;

  -- Existing completed tournaments are not republished if a score is subsequently corrected.
  if p_previous_ready or p_next_ready then
    update public.bracket_states b
      set groups_auto_publish_done=true,
          is_public=case when not p_previous_ready and p_next_ready then true else b.is_public end,
          updated_at=greatest(clock_timestamp(),b.updated_at+interval '1 millisecond')
      where b.tournament_id=p_tournament_id and not b.groups_auto_publish_done
        and (case when jsonb_typeof(b.state)='array' then jsonb_array_length(b.state)
                  when jsonb_typeof(b.state->'items')='array' then jsonb_array_length(b.state->'items')
                  else 0 end)>0
        and exists(select 1 from public.tournaments t where t.id=p_tournament_id and t.status='open' and not coalesce(t.archived,false))
      returning (not p_previous_ready and p_next_ready) into changed_public;
  end if;

  return jsonb_build_object('ok',true,'updated_at',saved_at,'auto_published',coalesce(changed_public,false));
end;
$$;
revoke execute on function public.mattabel_save_group_state(uuid,jsonb,timestamptz,boolean,boolean) from public, anon, authenticated;
grant execute on function public.mattabel_save_group_state(uuid,jsonb,timestamptz,boolean,boolean) to service_role;
