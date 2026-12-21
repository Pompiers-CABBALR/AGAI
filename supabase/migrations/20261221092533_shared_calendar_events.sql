-- Dates communautaires partagees, independantes des rapports et indemnites.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table public.agai_shared_calendar_events (
  id uuid primary key default gen_random_uuid(),
  event_kind text not null check (event_kind in ('inter_uti','sainte_barbe')),
  event_date date not null check (extract(year from event_date) between 2026 and 2100),
  created_by text not null,
  updated_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_kind,event_date)
);
create index agai_shared_calendar_events_date_idx
  on public.agai_shared_calendar_events(event_date,event_kind);
alter table public.agai_shared_calendar_events enable row level security;
revoke all on public.agai_shared_calendar_events from public, anon, authenticated;
grant select (id,event_kind,event_date,updated_at)
  on public.agai_shared_calendar_events to authenticated;
create policy agai_shared_calendar_events_read
  on public.agai_shared_calendar_events for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor where actor.can_login)
  );

create function agai_private.shared_event_write_actor(p_kind text)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if found and actor.can_login and actor.can_operate and (
    actor.app_role = 'superadmin'
    or p_kind = 'inter_uti' and actor.app_role = 'responsable_formation'
    or p_kind = 'sainte_barbe' and actor.app_role = 'chef_corps'
  ) then
    return actor.login;
  end if;
  raise exception 'AGAI_SHARED_EVENT_FORBIDDEN' using errcode = '42501';
end;
$$;
revoke all on function agai_private.shared_event_write_actor(text)
  from public, anon, authenticated;

create function agai_private.shared_event_save(
  p_id uuid,p_kind text,p_date date,p_expected_updated_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor_login text; old_row jsonb; new_row jsonb; item_id uuid;
begin
  if p_kind not in ('inter_uti','sainte_barbe') or p_date is null
    or extract(year from p_date) not between 2026 and 2100 then
    raise exception 'AGAI_SHARED_EVENT_INVALID' using errcode = '22023';
  end if;
  actor_login := agai_private.shared_event_write_actor(p_kind);
  if p_id is null then
    insert into public.agai_shared_calendar_events
      (event_kind,event_date,created_by,updated_by)
      values (p_kind,p_date,actor_login,actor_login)
      returning id into item_id;
  else
    select to_jsonb(e) into old_row from public.agai_shared_calendar_events e
      where e.id = p_id and e.event_kind = p_kind for update;
    if old_row is null then
      raise exception 'AGAI_SHARED_EVENT_NOT_FOUND' using errcode = '22023';
    end if;
    if p_expected_updated_at is null or
      (old_row->>'updated_at')::timestamptz <> p_expected_updated_at then
      raise exception 'AGAI_SHARED_EVENT_CHANGED' using errcode = '40001';
    end if;
    update public.agai_shared_calendar_events e
      set event_date = p_date,updated_by = actor_login,updated_at = now()
      where e.id = p_id;
    item_id := p_id;
  end if;
  select to_jsonb(e) into new_row from public.agai_shared_calendar_events e
    where e.id = item_id;
  insert into agai_private.fmpa_calendar_audit
    (item_kind,item_key,action,actor_login,before_value,after_value)
    values ('shared_event',item_id::text,
      case when p_id is null then 'create' else 'reschedule' end,
      actor_login,old_row,new_row);
  return new_row;
end;
$$;

create function agai_private.shared_event_delete(
  p_id uuid,p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor_login text; old_row jsonb;
begin
  select to_jsonb(e) into old_row from public.agai_shared_calendar_events e
    where e.id = p_id for update;
  if old_row is null then
    raise exception 'AGAI_SHARED_EVENT_NOT_FOUND' using errcode = '22023';
  end if;
  actor_login := agai_private.shared_event_write_actor(old_row->>'event_kind');
  if p_expected_updated_at is null or
    (old_row->>'updated_at')::timestamptz <> p_expected_updated_at then
    raise exception 'AGAI_SHARED_EVENT_CHANGED' using errcode = '40001';
  end if;
  delete from public.agai_shared_calendar_events where id = p_id;
  insert into agai_private.fmpa_calendar_audit
    (item_kind,item_key,action,actor_login,before_value,after_value)
    values ('shared_event',p_id::text,'delete',actor_login,old_row,null);
  return old_row;
end;
$$;
revoke all on function agai_private.shared_event_save(uuid,text,date,timestamptz)
  from public, anon, authenticated;
revoke all on function agai_private.shared_event_delete(uuid,timestamptz)
  from public, anon, authenticated;
grant execute on function agai_private.shared_event_save(uuid,text,date,timestamptz)
  to authenticated;
grant execute on function agai_private.shared_event_delete(uuid,timestamptz)
  to authenticated;

create function public.agai_shared_event_save(
  p_id uuid,p_kind text,p_date date,p_expected_updated_at timestamptz default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.shared_event_save(p_id,p_kind,p_date,p_expected_updated_at); $$;
create function public.agai_shared_event_delete(
  p_id uuid,p_expected_updated_at timestamptz)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.shared_event_delete(p_id,p_expected_updated_at); $$;
revoke all on function public.agai_shared_event_save(uuid,text,date,timestamptz)
  from public, anon, authenticated;
revoke all on function public.agai_shared_event_delete(uuid,timestamptz)
  from public, anon, authenticated;
grant execute on function public.agai_shared_event_save(uuid,text,date,timestamptz)
  to authenticated;
grant execute on function public.agai_shared_event_delete(uuid,timestamptz)
  to authenticated;
commit;
