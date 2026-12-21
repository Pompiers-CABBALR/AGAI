-- Options facultatives par caserne. Toutes les nouvelles fonctions restent désactivées.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table public.agai_station_options (
  caserne_id text primary key check (caserne_id ~ '^CIS[0-9]{2,}$'),
  strong_weak_terms_enabled boolean not null default false,
  keybox_enabled boolean not null default false,
  notifications_enabled boolean not null default false,
  alert_threshold_enabled boolean not null default false,
  alert_start integer not null default 10 check (alert_start between 1 and 100),
  alert_step integer not null default 5 check (alert_step between 1 and 50),
  updated_at timestamptz not null default now(),
  updated_by text not null
);
alter table public.agai_station_options enable row level security;
revoke all on public.agai_station_options from public, anon, authenticated;
grant select (caserne_id,strong_weak_terms_enabled,keybox_enabled,
  notifications_enabled,alert_threshold_enabled,alert_start,alert_step,updated_at)
  on public.agai_station_options to authenticated;
create policy agai_station_options_read on public.agai_station_options
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (actor.app_role='superadmin'
        or actor.caserne_id=agai_station_options.caserne_id))
  );

create table agai_private.station_options_audit (
  id bigint generated always as identity primary key,
  caserne_id text not null,
  action text not null,
  actor_login text not null,
  before_value jsonb,
  after_value jsonb,
  changed_at timestamptz not null default now()
);
alter table agai_private.station_options_audit enable row level security;
revoke all on agai_private.station_options_audit from public, anon, authenticated;

-- Lapugnoy utilise déjà la distinction forte/faible. Rien d'autre n'est activé.
insert into public.agai_station_options
  (caserne_id,strong_weak_terms_enabled,updated_by)
  values ('CIS05',true,'migration') on conflict (caserne_id) do nothing;

create function agai_private.station_option_set(
  p_station text,p_option text,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_enabled is null
    or p_station is null
    or p_option is null
    or p_option not in ('strong_weak_terms','keybox','notifications','alert_threshold')
    or not agai_private.fmpa_station_exists(p_station) then
    raise exception 'AGAI_STATION_OPTION_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_OPTIONS_'||p_station));
  select to_jsonb(o) into previous from public.agai_station_options o
    where o.caserne_id=p_station for update;
  insert into public.agai_station_options (caserne_id,updated_by)
    values (p_station,actor.login) on conflict (caserne_id) do nothing;
  update public.agai_station_options o set
    strong_weak_terms_enabled=case when p_option='strong_weak_terms' then p_enabled
      else o.strong_weak_terms_enabled end,
    keybox_enabled=case when p_option='keybox' then p_enabled else o.keybox_enabled end,
    notifications_enabled=case when p_option='notifications' then p_enabled
      else o.notifications_enabled end,
    alert_threshold_enabled=case when p_option='alert_threshold' then p_enabled
      else o.alert_threshold_enabled end,
    updated_by=actor.login,updated_at=now()
    where o.caserne_id=p_station;
  select to_jsonb(o) into result from public.agai_station_options o
    where o.caserne_id=p_station;
  insert into agai_private.station_options_audit
    (caserne_id,action,actor_login,before_value,after_value)
    values (p_station,'set_'||p_option,actor.login,previous,result);
  return result;
end;
$$;
revoke all on function agai_private.station_option_set(text,text,boolean)
  from public,anon,authenticated;
grant execute on function agai_private.station_option_set(text,text,boolean)
  to authenticated;
create function public.agai_station_option_set(
  p_station text,p_option text,p_enabled boolean)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.station_option_set(p_station,p_option,p_enabled); $$;
revoke all on function public.agai_station_option_set(text,text,boolean)
  from public,anon,authenticated;
grant execute on function public.agai_station_option_set(text,text,boolean)
  to authenticated;

create function agai_private.station_alert_threshold_set(
  p_station text,p_start integer,p_step integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or not (actor.app_role='superadmin' or
      actor.app_role='administrateur_caserne' and actor.caserne_id=p_station
        and exists(select 1 from public.agai_auth_links link
          where link.auth_user_id=(select auth.uid()) and link.login=actor.login
            and link.caserne_id=p_station))
    or p_station is null
    or p_start is null or p_step is null
    or p_start not between 1 and 100 or p_step not between 1 and 50
    or not agai_private.fmpa_station_exists(p_station) then
    raise exception 'AGAI_STATION_ALERT_ADMIN_REQUIRED' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_OPTIONS_'||p_station));
  select to_jsonb(o) into previous from public.agai_station_options o
    where o.caserne_id=p_station for update;
  if previous is null or not coalesce((previous->>'notifications_enabled')::boolean,false)
    or not coalesce((previous->>'alert_threshold_enabled')::boolean,false) then
    raise exception 'AGAI_STATION_ALERT_DISABLED' using errcode='42501';
  end if;
  update public.agai_station_options o set alert_start=p_start,alert_step=p_step,
    updated_by=actor.login,updated_at=now() where o.caserne_id=p_station;
  select to_jsonb(o) into result from public.agai_station_options o
    where o.caserne_id=p_station;
  insert into agai_private.station_options_audit
    (caserne_id,action,actor_login,before_value,after_value)
    values (p_station,'threshold',actor.login,previous,result);
  return result;
end;
$$;
revoke all on function agai_private.station_alert_threshold_set(text,integer,integer)
  from public,anon,authenticated;
grant execute on function agai_private.station_alert_threshold_set(text,integer,integer)
  to authenticated;
create function public.agai_station_alert_threshold_set(
  p_station text,p_start integer,p_step integer)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.station_alert_threshold_set(p_station,p_start,p_step); $$;
revoke all on function public.agai_station_alert_threshold_set(text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.agai_station_alert_threshold_set(text,integer,integer)
  to authenticated;

-- La règle « astreinte forte = remplaçant obligatoire » ne s'applique
-- qu'aux casernes où cette organisation a été explicitement activée.
create or replace function agai_private.guard_dispo_error_strong_week()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare week_key text; requester text; rotation jsonb;
  strong_team_id text; strong_member boolean := false;
begin
  if new.type <> 'dispoRequest' or new.deleted
    or new.data->>'kind' <> 'erreur'
    or (tg_op = 'UPDATE' and new.data->>'statut' = 'refuse') then return new; end if;
  if not exists (select 1 from public.agai_station_options o
    where o.caserne_id=new.caserne and o.strong_weak_terms_enabled) then
    return new;
  end if;
  week_key := new.data->>'wk'; requester := new.data->>'login';
  if week_key is null or requester is null then return new; end if;
  select cfg.data->'planningRotations'->week_key into rotation
    from public.records cfg where cfg.id=new.caserne||'__config__main'
      and cfg.caserne=new.caserne and cfg.type='config' and not cfg.deleted;
  strong_team_id := case
    when pg_catalog.jsonb_typeof(rotation)='array' then rotation->>0
    when pg_catalog.jsonb_typeof(rotation)='string' then trim(both '"' from rotation::text)
    else null end;
  if strong_team_id is null or strong_team_id='' then return new; end if;
  select coalesce(agai_private.team_roster_at(team.data,week_key)->'membres' ? requester,false)
    into strong_member from public.records team
    where team.id=new.caserne||'__equipe__'||strong_team_id
      and team.caserne=new.caserne and team.type='equipe' and not team.deleted;
  if coalesce(strong_member,false) then
    raise exception 'AGAI_DISPO_ERROR_STRONG_REQUIRES_REPLACEMENT';
  end if;
  return new;
end;
$$;
commit;

