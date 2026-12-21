-- Rappels opérationnels programmés. Toutes les nouvelles catégories et tous
-- les horaires sont inactifs à l'installation : aucun envoi avant configuration.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

alter table public.agai_notification_rules
  drop constraint agai_notification_rules_event_type_check;
alter table public.agai_notification_rules
  add constraint agai_notification_rules_event_type_check check (event_type in (
    'intervention_pending','pilp_pending','intervention_started','pilp_started',
    'intervention_review','astreinte_change_requested','renfort_requested',
    'relief_requested','pending_threshold','dispo_reminder',
    'week_validation_reminder','piquet_validation_reminder','fmpa_reminder',
    'inter_uti_reminder','sainte_barbe_reminder','common_event_reminder'));
alter table public.agai_notification_rules add column mandatory boolean not null default false;
alter table public.agai_notification_events add column dedupe_key text;
alter table public.agai_notification_events add constraint agai_notification_events_dedupe
  unique (caserne_id,event_type,dedupe_key);

-- Un rendez-vous commun peut être créé avec titre et date, puis complété.
alter table public.agai_shared_calendar_events add column title text not null default '';
alter table public.agai_shared_calendar_events add column event_time time without time zone;
alter table public.agai_shared_calendar_events add column lieu text not null default '';
alter table public.agai_shared_calendar_events
  drop constraint agai_shared_calendar_events_event_kind_check;
alter table public.agai_shared_calendar_events
  add constraint agai_shared_calendar_events_event_kind_check
  check (event_kind in ('inter_uti','sainte_barbe','common'));
alter table public.agai_shared_calendar_events
  drop constraint agai_shared_calendar_events_event_kind_event_date_key;
alter table public.agai_shared_calendar_events
  add constraint agai_shared_calendar_events_title_check check (
    length(title)<=120 and (event_kind<>'common' or length(btrim(title)) between 1 and 120));
alter table public.agai_shared_calendar_events
  add constraint agai_shared_calendar_events_lieu_check check (length(lieu)<=200);
alter table public.agai_shared_calendar_events
  add constraint agai_shared_calendar_events_unique_event unique (event_kind,event_date,title);
grant select (title,event_time,lieu) on public.agai_shared_calendar_events to authenticated;

create or replace function agai_private.shared_event_write_actor(p_kind text)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if found and actor.can_login and actor.can_operate and (
    actor.app_role = 'superadmin'
    or p_kind = 'inter_uti' and actor.app_role = 'responsable_formation'
    or p_kind = 'sainte_barbe' and actor.app_role = 'chef_corps'
    or p_kind = 'common' and actor.app_role in ('chef_corps','responsable_formation')
  ) then return actor.login; end if;
  raise exception 'AGAI_SHARED_EVENT_FORBIDDEN' using errcode = '42501';
end;
$$;

create function agai_private.shared_custom_event_save(
  p_id uuid,p_date date,p_title text,p_time time without time zone default null,
  p_lieu text default '',p_expected_updated_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor_login text; old_row jsonb; new_row jsonb; item_id uuid;
begin
  if p_date is null or extract(year from p_date) not between 2026 and 2100
    or p_title is null or length(btrim(p_title)) not between 1 and 120
    or p_lieu is null or length(p_lieu)>200 then
    raise exception 'AGAI_SHARED_EVENT_INVALID' using errcode='22023';
  end if;
  actor_login:=agai_private.shared_event_write_actor('common');
  if p_id is null then
    insert into public.agai_shared_calendar_events
      (event_kind,event_date,title,event_time,lieu,created_by,updated_by)
      values('common',p_date,btrim(p_title),p_time,btrim(p_lieu),actor_login,actor_login)
      returning id into item_id;
  else
    select to_jsonb(e) into old_row from public.agai_shared_calendar_events e
      where e.id=p_id and e.event_kind='common' for update;
    if old_row is null then raise exception 'AGAI_SHARED_EVENT_NOT_FOUND' using errcode='22023'; end if;
    if p_expected_updated_at is null or
      (old_row->>'updated_at')::timestamptz<>p_expected_updated_at then
      raise exception 'AGAI_SHARED_EVENT_CHANGED' using errcode='40001';
    end if;
    update public.agai_shared_calendar_events set event_date=p_date,title=btrim(p_title),
      event_time=p_time,lieu=btrim(p_lieu),updated_by=actor_login,updated_at=now()
      where id=p_id;
    item_id:=p_id;
  end if;
  select to_jsonb(e) into new_row from public.agai_shared_calendar_events e where e.id=item_id;
  insert into agai_private.fmpa_calendar_audit
    (item_kind,item_key,action,actor_login,before_value,after_value)
    values('shared_event',item_id::text,
      case when p_id is null then 'create' else 'reschedule' end,
      actor_login,old_row,new_row);
  return new_row;
end;
$$;
revoke all on function agai_private.shared_custom_event_save(uuid,date,text,time,text,timestamptz)
  from public,anon,authenticated;
grant execute on function agai_private.shared_custom_event_save(uuid,date,text,time,text,timestamptz)
  to authenticated;
create function public.agai_shared_custom_event_save(
  p_id uuid,p_date date,p_title text,p_time time without time zone default null,
  p_lieu text default '',p_expected_updated_at timestamptz default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.shared_custom_event_save(
  p_id,p_date,p_title,p_time,p_lieu,p_expected_updated_at); $$;
revoke all on function public.agai_shared_custom_event_save(uuid,date,text,time,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.agai_shared_custom_event_save(uuid,date,text,time,text,timestamptz)
  to authenticated;

create table public.agai_notification_reminder_settings (
  caserne_id text not null,
  reminder_type text not null check (reminder_type in (
    'dispo_reminder','week_validation_reminder','piquet_validation_reminder',
    'fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder',
    'common_event_reminder')),
  enabled boolean not null default false,
  schedules jsonb not null default '[]'::jsonb check (jsonb_typeof(schedules)='array'),
  updated_at timestamptz not null default now(),
  updated_by text not null,
  primary key (caserne_id,reminder_type),
  check ((caserne_id='EMAJ')=(reminder_type in (
    'inter_uti_reminder','sainte_barbe_reminder','common_event_reminder')))
);
alter table public.agai_notification_reminder_settings enable row level security;
revoke all on public.agai_notification_reminder_settings from public,anon,authenticated;
grant select on public.agai_notification_reminder_settings to authenticated;
grant select,insert,update on public.agai_notification_reminder_settings to service_role;
create policy agai_notification_reminder_settings_read
  on public.agai_notification_reminder_settings for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor where actor.can_login
      and (actor.app_role='superadmin'
        or actor.caserne_id=agai_notification_reminder_settings.caserne_id
        or agai_notification_reminder_settings.caserne_id='EMAJ'
          and actor.app_role in ('chef_corps','responsable_formation'))));

create function agai_private.notification_reminder_setting_set(
  p_station text,p_type text,p_enabled boolean,p_schedules jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; item jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or p_station is null or p_type is null or p_enabled is null
    or p_schedules is null or jsonb_typeof(p_schedules)<>'array'
    or jsonb_array_length(p_schedules)>6
    or p_enabled and jsonb_array_length(p_schedules)=0
    or not (p_type in ('inter_uti_reminder','sainte_barbe_reminder',
      'common_event_reminder') and p_station='EMAJ'
      and (actor.app_role='superadmin'
        or p_type='inter_uti_reminder' and actor.app_role='responsable_formation'
        or p_type='sainte_barbe_reminder' and actor.app_role='chef_corps'
        or p_type='common_event_reminder' and actor.app_role in
          ('chef_corps','responsable_formation'))
      or p_type in ('dispo_reminder','week_validation_reminder',
        'piquet_validation_reminder','fmpa_reminder') and p_station<>'EMAJ'
        and agai_private.fmpa_station_exists(p_station)
        and (actor.app_role='superadmin' or actor.app_role='administrateur_caserne'
          and actor.caserne_id=p_station)) then
    raise exception 'AGAI_REMINDER_SETTING_FORBIDDEN' using errcode='42501';
  end if;
  for item in select value from jsonb_array_elements(p_schedules) loop
    if jsonb_typeof(item)<>'object'
      or jsonb_typeof(item->'days_before')<>'number'
      or (item->>'days_before') !~ '^(0|[1-9][0-9]?)$'
      or (item->>'days_before')::integer not between 0 and 28
      or coalesce(item->>'time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or right(coalesce(item->>'time',''),1) not in ('0','5')
      or (select count(*) from jsonb_object_keys(item))<>2 then
      raise exception 'AGAI_REMINDER_SCHEDULE_INVALID' using errcode='22023';
    end if;
  end loop;
  if (select count(*) from (select distinct value from jsonb_array_elements(p_schedules)) s)
    <>jsonb_array_length(p_schedules) then
    raise exception 'AGAI_REMINDER_SCHEDULE_DUPLICATE' using errcode='22023';
  end if;
  insert into public.agai_notification_reminder_settings
    (caserne_id,reminder_type,enabled,schedules,updated_by)
    values(p_station,p_type,p_enabled,p_schedules,actor.login)
    on conflict(caserne_id,reminder_type) do update set
      enabled=excluded.enabled,schedules=excluded.schedules,
      updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(setting) into result from public.agai_notification_reminder_settings setting
    where caserne_id=p_station and reminder_type=p_type;
  return result;
end;
$$;
revoke all on function agai_private.notification_reminder_setting_set(text,text,boolean,jsonb)
  from public,anon,authenticated;
grant execute on function agai_private.notification_reminder_setting_set(text,text,boolean,jsonb)
  to authenticated;
create function public.agai_notification_reminder_setting_set(
  p_station text,p_type text,p_enabled boolean,p_schedules jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.notification_reminder_setting_set(p_station,p_type,p_enabled,p_schedules); $$;
revoke all on function public.agai_notification_reminder_setting_set(text,text,boolean,jsonb)
  from public,anon,authenticated;
grant execute on function public.agai_notification_reminder_setting_set(text,text,boolean,jsonb)
  to authenticated;

create function agai_private.notification_mandatory_set(
  p_station text,p_type text,p_mandatory boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_mandatory is null
    or not agai_private.fmpa_station_exists(p_station)
    or p_type not in ('dispo_reminder','week_validation_reminder',
      'piquet_validation_reminder','fmpa_reminder','inter_uti_reminder',
      'sainte_barbe_reminder','common_event_reminder') then
    raise exception 'AGAI_REMINDER_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  select to_jsonb(rule) into previous from public.agai_notification_rules rule
    where caserne_id=p_station and event_type=p_type for update;
  insert into public.agai_notification_rules
    (caserne_id,event_type,enabled,role_codes,recipient_ids,mandatory,updated_by)
    values(p_station,p_type,false,'{}','{}',p_mandatory,actor.login)
    on conflict(caserne_id,event_type) do update set
      mandatory=excluded.mandatory,updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(rule) into result from public.agai_notification_rules rule
    where caserne_id=p_station and event_type=p_type;
  insert into agai_private.notification_rules_audit
    (caserne_id,event_type,actor_login,before_value,after_value)
    values(p_station,p_type,actor.login,previous,result);
  return result;
end;
$$;
revoke all on function agai_private.notification_mandatory_set(text,text,boolean)
  from public,anon,authenticated;
grant execute on function agai_private.notification_mandatory_set(text,text,boolean)
  to authenticated;
create function public.agai_notification_mandatory_set(
  p_station text,p_type text,p_mandatory boolean)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.notification_mandatory_set(p_station,p_type,p_mandatory); $$;
revoke all on function public.agai_notification_mandatory_set(text,text,boolean)
  from public,anon,authenticated;
grant execute on function public.agai_notification_mandatory_set(text,text,boolean)
  to authenticated;

create or replace function agai_private.notification_rule_set(
  p_station text,p_type text,p_enabled boolean,p_roles text[],p_recipients uuid[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_station is null or p_type is null
    or p_enabled is null or p_roles is null or p_recipients is null
    or not agai_private.fmpa_station_exists(p_station)
    or p_type not in ('intervention_pending','pilp_pending','intervention_started',
      'pilp_started','intervention_review','astreinte_change_requested',
      'renfort_requested','relief_requested','pending_threshold',
      'dispo_reminder','week_validation_reminder','piquet_validation_reminder',
      'fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder',
      'common_event_reminder')
    or cardinality(p_roles)>11 or cardinality(p_recipients)>100
    or exists(select 1 from unnest(p_roles) role_code where role_code is null or role_code not in
      ('personnel','administrateur_caserne','chef_centre','adjoint_chef_centre',
       'responsable_equipe','chef_agres','tireur_pilp','responsable_formation','chef_corps',
       'superadmin','astreinte_telephonique'))
    or exists(select 1 from unnest(p_recipients) recipient_id where recipient_id is null)
    or exists(select 1 from unnest(p_recipients) recipient_id where not exists(
      select 1 from public.agai_auth_links link
        where link.auth_user_id=recipient_id and link.caserne_id=p_station)) then
    raise exception 'AGAI_NOTIFICATION_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_NOTIF_RULE_'||p_station||p_type));
  select to_jsonb(rule) into previous from public.agai_notification_rules rule
    where rule.caserne_id=p_station and rule.event_type=p_type for update;
  insert into public.agai_notification_rules
    (caserne_id,event_type,enabled,role_codes,recipient_ids,updated_by)
    values(p_station,p_type,p_enabled,p_roles,p_recipients,actor.login)
    on conflict(caserne_id,event_type) do update set
      enabled=excluded.enabled,role_codes=excluded.role_codes,
      recipient_ids=excluded.recipient_ids,updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(rule) into result from public.agai_notification_rules rule
    where rule.caserne_id=p_station and rule.event_type=p_type;
  insert into agai_private.notification_rules_audit
    (caserne_id,event_type,actor_login,before_value,after_value)
    values(p_station,p_type,actor.login,previous,result);
  return result;
end;
$$;

create or replace function agai_private.notification_preference_set(
  p_enabled boolean,p_muted_types text[],p_mute_until timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login or p_enabled is null or p_muted_types is null
    or cardinality(p_muted_types)>16
    or exists(select 1 from unnest(p_muted_types) event_type where event_type is null
      or event_type not in ('intervention_pending','pilp_pending','intervention_started',
        'pilp_started','intervention_review','astreinte_change_requested',
        'renfort_requested','relief_requested','pending_threshold',
        'dispo_reminder','week_validation_reminder','piquet_validation_reminder',
        'fmpa_reminder','inter_uti_reminder','sainte_barbe_reminder',
        'common_event_reminder'))
    or p_mute_until is not null and
      (p_mute_until<=now() or p_mute_until>now()+interval '180 days') then
    raise exception 'AGAI_NOTIFICATION_PREFERENCE_INVALID' using errcode='22023';
  end if;
  insert into public.agai_notification_preferences(user_id,enabled,muted_types,mute_until)
    values((select auth.uid()),p_enabled,p_muted_types,p_mute_until)
    on conflict(user_id) do update set enabled=excluded.enabled,
      muted_types=excluded.muted_types,mute_until=excluded.mute_until,updated_at=now();
  select to_jsonb(pref) into result from public.agai_notification_preferences pref
    where pref.user_id=(select auth.uid());
  return result;
end;
$$;

-- Un déclencheur HMAC distinct lance le balayage sans exposer de clé au client.
create function agai_private.notification_reminder_scan_ping()
returns void language plpgsql security definer set search_path = ''
as $$
declare signing_secret text; epoch_minute bigint; signature text;
begin
  select value into signing_secret from agai_private.notification_dispatch_secret where id=1;
  if signing_secret is null then return; end if;
  epoch_minute:=floor(extract(epoch from now())/60)::bigint;
  signature:=encode(extensions.hmac('scan:'||epoch_minute::text,signing_secret,'sha256'),'hex');
  perform net.http_post(
    url:='https://lpzblzqxmoiwghvkhqnt.supabase.co/functions/v1/agai-notifications',
    headers:='{"Content-Type":"application/json"}'::jsonb,
    body:=jsonb_build_object('action','scan_reminders','minute',epoch_minute,'signature',signature),
    timeout_milliseconds:=8000);
exception when others then null; -- ne bloque jamais les opérations
end;
$$;
revoke all on function agai_private.notification_reminder_scan_ping()
  from public,anon,authenticated;
select cron.schedule('agai-reminder-scan','*/5 * * * *',
  'select agai_private.notification_reminder_scan_ping()');
commit;
