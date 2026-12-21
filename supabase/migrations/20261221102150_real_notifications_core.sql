-- Socle des notifications opérationnelles. Aucun envoi sans activation explicite
-- par caserne ET par catégorie. La file n'entre pas dans records.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';
create extension if not exists pg_net with schema extensions;

create table agai_private.notification_dispatch_secret (
  id integer primary key check (id=1),
  value text not null check (length(value)=64)
);
alter table agai_private.notification_dispatch_secret enable row level security;
revoke all on agai_private.notification_dispatch_secret from public,anon,authenticated;
insert into agai_private.notification_dispatch_secret(id,value)
  values(1,encode(extensions.gen_random_bytes(32),'hex'));

create table public.agai_notification_rules (
  caserne_id text not null check (caserne_id ~ '^CIS[0-9]{2,}$'),
  event_type text not null check (event_type in (
    'intervention_pending','pilp_pending','intervention_started','pilp_started',
    'intervention_review','astreinte_change_requested','renfort_requested',
    'relief_requested','pending_threshold')),
  enabled boolean not null default false,
  role_codes text[] not null default '{}',
  recipient_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by text not null,
  primary key (caserne_id,event_type)
);
alter table public.agai_notification_rules enable row level security;
revoke all on public.agai_notification_rules from public,anon,authenticated;
grant select on public.agai_notification_rules to authenticated;
grant select,insert,update on public.agai_notification_rules to service_role;
create policy agai_notification_rules_read on public.agai_notification_rules
  for select to authenticated using (exists (
    select 1 from agai_private.current_access() actor where actor.can_login
      and (actor.app_role='superadmin' or actor.caserne_id=caserne_id)));

create table public.agai_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true,
  muted_types text[] not null default '{}',
  mute_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.agai_notification_preferences enable row level security;
revoke all on public.agai_notification_preferences from public,anon,authenticated;
grant select on public.agai_notification_preferences to authenticated;
grant select,insert,update on public.agai_notification_preferences to service_role;
create policy agai_notification_preferences_own on public.agai_notification_preferences
  for select to authenticated using (user_id=(select auth.uid()));

create table public.agai_notification_subscriptions (
  endpoint text primary key check (length(endpoint) between 40 and 2048),
  user_id uuid not null references auth.users(id) on delete cascade,
  caserne_id text not null,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now(),
  test_requested_at timestamptz,
  last_delivery_at timestamptz,
  last_delivery_status text
);
create index agai_notification_subscriptions_user_idx
  on public.agai_notification_subscriptions(user_id);
alter table public.agai_notification_subscriptions enable row level security;
revoke all on public.agai_notification_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on public.agai_notification_subscriptions to service_role;

-- La clé privée VAPID n'est jamais exposée au navigateur. Les requêtes
-- authentifiées ne peuvent lire ni les abonnements ni cette table.
create table public.agai_notification_vapid_keys (
  id integer primary key check (id=1),
  public_key text not null,
  private_jwk jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.agai_notification_vapid_keys enable row level security;
revoke all on public.agai_notification_vapid_keys from public,anon,authenticated;
grant select,insert on public.agai_notification_vapid_keys to service_role;

create table public.agai_notification_events (
  id bigint generated always as identity primary key,
  caserne_id text not null,
  event_type text not null,
  source_id text,
  source_status text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  delivered_at timestamptz,
  attempts integer not null default 0,
  last_error text
);
create index agai_notification_events_open_idx on public.agai_notification_events
  (created_at,id) where delivered_at is null and attempts<5;
alter table public.agai_notification_events enable row level security;
revoke all on public.agai_notification_events from public,anon,authenticated;
grant select,insert,update on public.agai_notification_events to service_role;

create table public.agai_notification_deliveries (
  event_id bigint not null references public.agai_notification_events(id) on delete cascade,
  endpoint text not null references public.agai_notification_subscriptions(endpoint) on delete cascade,
  status text not null,
  attempted_at timestamptz not null default now(),
  primary key (event_id,endpoint)
);
alter table public.agai_notification_deliveries enable row level security;
revoke all on public.agai_notification_deliveries from public,anon,authenticated;
grant select,insert,update on public.agai_notification_deliveries to service_role;

create table public.agai_notification_inbox (
  event_id bigint not null references public.agai_notification_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (event_id,user_id)
);
create index agai_notification_inbox_unread_idx
  on public.agai_notification_inbox(user_id,created_at desc) where read_at is null;
alter table public.agai_notification_inbox enable row level security;
revoke all on public.agai_notification_inbox from public,anon,authenticated;
grant select on public.agai_notification_inbox to authenticated;
grant select,insert,update on public.agai_notification_inbox to service_role;
create policy agai_notification_inbox_own on public.agai_notification_inbox
  for select to authenticated using (user_id=(select auth.uid()));

create function public.agai_notification_actor()
returns jsonb language sql security definer set search_path = ''
as $$
  select jsonb_build_object('login',actor.login,'caserne_id',actor.caserne_id,
    'app_role',actor.app_role,'can_login',actor.can_login,
    'can_operate',actor.can_operate)
  from agai_private.current_access() actor where actor.can_login;
$$;
revoke all on function public.agai_notification_actor() from public,anon,authenticated;
grant execute on function public.agai_notification_actor() to authenticated;

create table agai_private.notification_rules_audit (
  id bigint generated always as identity primary key,
  caserne_id text not null,
  event_type text not null,
  actor_login text not null,
  before_value jsonb,
  after_value jsonb,
  changed_at timestamptz not null default now()
);
alter table agai_private.notification_rules_audit enable row level security;
revoke all on agai_private.notification_rules_audit from public,anon,authenticated;

create function agai_private.notification_rule_set(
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
      'renfort_requested','relief_requested','pending_threshold')
    or cardinality(p_roles)>10 or cardinality(p_recipients)>100
    or exists(select 1 from unnest(p_roles) role_code where role_code is null or role_code not in
      ('personnel','administrateur_caserne','chef_centre','adjoint_chef_centre',
       'responsable_equipe','chef_agres','responsable_formation','chef_corps',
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
revoke all on function agai_private.notification_rule_set(text,text,boolean,text[],uuid[])
  from public,anon,authenticated;
grant execute on function agai_private.notification_rule_set(text,text,boolean,text[],uuid[])
  to authenticated;
create function public.agai_notification_rule_set(
  p_station text,p_type text,p_enabled boolean,p_roles text[],p_recipients uuid[])
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.notification_rule_set(p_station,p_type,p_enabled,p_roles,p_recipients); $$;
revoke all on function public.agai_notification_rule_set(text,text,boolean,text[],uuid[])
  from public,anon,authenticated;
grant execute on function public.agai_notification_rule_set(text,text,boolean,text[],uuid[])
  to authenticated;

create function agai_private.notification_preference_set(
  p_enabled boolean,p_muted_types text[],p_mute_until timestamptz)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login or p_enabled is null or p_muted_types is null
    or cardinality(p_muted_types)>9
    or exists(select 1 from unnest(p_muted_types) event_type where event_type is null
      or event_type not in ('intervention_pending','pilp_pending','intervention_started',
        'pilp_started','intervention_review','astreinte_change_requested',
        'renfort_requested','relief_requested','pending_threshold'))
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
revoke all on function agai_private.notification_preference_set(boolean,text[],timestamptz)
  from public,anon,authenticated;
grant execute on function agai_private.notification_preference_set(boolean,text[],timestamptz)
  to authenticated;
create function public.agai_notification_preference_set(
  p_enabled boolean,p_muted_types text[],p_mute_until timestamptz)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.notification_preference_set(p_enabled,p_muted_types,p_mute_until); $$;
revoke all on function public.agai_notification_preference_set(boolean,text[],timestamptz)
  from public,anon,authenticated;
grant execute on function public.agai_notification_preference_set(boolean,text[],timestamptz)
  to authenticated;

create function agai_private.notification_mark_read(p_event_id bigint default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare actor record; changed integer;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login then
    raise exception 'AGAI_NOTIFICATION_ACCESS_DENIED' using errcode='42501';
  end if;
  update public.agai_notification_inbox set read_at=now()
    where user_id=(select auth.uid()) and read_at is null
      and (p_event_id is null or event_id=p_event_id);
  get diagnostics changed=row_count;
  return changed;
end;
$$;
revoke all on function agai_private.notification_mark_read(bigint) from public,anon,authenticated;
grant execute on function agai_private.notification_mark_read(bigint) to authenticated;
create function public.agai_notification_mark_read(p_event_id bigint default null)
returns integer language sql security invoker set search_path = ''
as $$ select agai_private.notification_mark_read(p_event_id); $$;
revoke all on function public.agai_notification_mark_read(bigint) from public,anon,authenticated;
grant execute on function public.agai_notification_mark_read(bigint) to authenticated;

-- Une erreur du système d'alerte ne doit jamais refuser une écriture opérationnelle.
create function agai_private.notification_record_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare old_data jsonb; old_status text; new_status text; category text;
begin
  if new.deleted or new.caserne !~ '^CIS[0-9]{2,}$' or new.type not in
    ('iv','pilp','dispoRequest') then return new; end if;
  if not exists(select 1 from public.agai_station_options o
    where o.caserne_id=new.caserne and o.notifications_enabled) then return new; end if;
  if tg_op='INSERT' then old_data:='{}'::jsonb;
  else old_data:=old.data; end if;
  old_status:=old_data->>'s';
  new_status:=new.data->>'s';
  if new.type in ('iv','pilp') and new_status in ('en-attente','en-cours')
    and new_status is distinct from old_status then
    category:=case when new.type='pilp' and new_status='en-attente' then 'pilp_pending'
      when new.type='pilp' then 'pilp_started'
      when new_status='en-attente' then 'intervention_pending'
      else 'intervention_started' end;
    insert into public.agai_notification_events(caserne_id,event_type,source_id,source_status)
      values(new.caserne,category,new.id,new_status);
  end if;
  if new.type in ('iv','pilp') and
    (new.data->'_departGeoControle'->>'horsCaserne'='true'
      or new.data->'_departGeoControle'->>'degrade'='true')
    and (new.data->'_departGeoReview' is null or new.data->'_departGeoReview'='null'::jsonb)
    and new.data->'_departGeoControle' is distinct from old_data->'_departGeoControle' then
    insert into public.agai_notification_events(caserne_id,event_type,source_id)
      values(new.caserne,'intervention_review',new.id);
  end if;
  if new.type='dispoRequest' and new.data->>'statut' in
    ('en-attente','en-attente-responsable') and
    new.data->>'statut' is distinct from old_data->>'statut' then
    insert into public.agai_notification_events(caserne_id,event_type,source_id)
      values(new.caserne,case when new.data->>'kind'='remplacement' then 'relief_requested'
        else 'astreinte_change_requested' end,new.id);
  end if;
  return new;
exception when others then return new;
end;
$$;
revoke all on function agai_private.notification_record_event() from public,anon,authenticated;
create trigger z_agai_notification_record_event
  after insert or update of data,deleted on public.records
  for each row execute function agai_private.notification_record_event();

-- Les renforts sont des demandes confirmées par le serveur, hors records.
create function agai_private.notification_renfort_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op='UPDATE' and old.status='en-attente' then return new; end if;
  if new.status<>'en-attente'
    or not exists(select 1 from public.agai_station_options o
      where o.caserne_id=new.destination_caserne and o.notifications_enabled) then return new; end if;
  insert into public.agai_notification_events(caserne_id,event_type,source_id)
    values(new.destination_caserne,'renfort_requested',new.id::text);
  return new;
exception when others then return new;
end;
$$;
revoke all on function agai_private.notification_renfort_event() from public,anon,authenticated;
create trigger z_agai_notification_renfort_event
  after insert or update of status on public.agai_renfort_requests
  for each row execute function agai_private.notification_renfort_event();

-- Le service reçoit seulement l'identifiant et une signature HMAC. Aucune
-- clé Supabase ni donnée d'intervention ne passe dans la file pg_net.
create function agai_private.notification_dispatch_ping(p_event_id bigint)
returns void language plpgsql security definer set search_path = ''
as $$
declare signing_secret text; signature text;
begin
  select value into signing_secret from agai_private.notification_dispatch_secret where id=1;
  if signing_secret is null then return; end if;
  signature:=encode(extensions.hmac(p_event_id::text,signing_secret,'sha256'),'hex');
  perform net.http_post(
    url:='https://lpzblzqxmoiwghvkhqnt.supabase.co/functions/v1/agai-notifications',
    headers:='{"Content-Type":"application/json"}'::jsonb,
    body:=jsonb_build_object('action','dispatch','id',p_event_id,'signature',signature),
    timeout_milliseconds:=8000);
exception when others then null; -- ne bloque jamais une intervention
end;
$$;
revoke all on function agai_private.notification_dispatch_ping(bigint)
  from public,anon,authenticated;
create function agai_private.notification_event_ping()
returns trigger language plpgsql security definer set search_path = ''
as $$ begin
  perform agai_private.notification_dispatch_ping(new.id);
  return new;
end; $$;
revoke all on function agai_private.notification_event_ping()
  from public,anon,authenticated;
create trigger z_agai_notification_event_ping
  after insert on public.agai_notification_events
  for each row execute function agai_private.notification_event_ping();

create function public.agai_notification_service_secret()
returns text language sql security definer set search_path = ''
as $$ select value from agai_private.notification_dispatch_secret where id=1; $$;
revoke all on function public.agai_notification_service_secret()
  from public,anon,authenticated;
grant execute on function public.agai_notification_service_secret() to service_role;

create function public.agai_notification_claim(p_event_id bigint)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare claimed record;
begin
  select * into claimed from public.agai_notification_events
    where id=p_event_id and delivered_at is null and attempts<5
      and (claimed_at is null or claimed_at<now()-interval '90 seconds')
    for update skip locked;
  if not found then return null; end if;
  update public.agai_notification_events set claimed_at=now(),attempts=attempts+1
    where id=p_event_id;
  return to_jsonb(claimed);
end;
$$;
revoke all on function public.agai_notification_claim(bigint)
  from public,anon,authenticated;
grant execute on function public.agai_notification_claim(bigint) to service_role;

create function agai_private.notification_retry_due()
returns integer language plpgsql security definer set search_path = ''
as $$
declare pending record; count_sent integer:=0;
begin
  perform public.agai_notification_scan_thresholds();
  for pending in select id from public.agai_notification_events
    where delivered_at is null and attempts<5
      and (claimed_at is null or claimed_at<now()-interval '2 minutes')
    order by id limit 30 loop
    perform agai_private.notification_dispatch_ping(pending.id);
    count_sent:=count_sent+1;
  end loop;
  return count_sent;
end;
$$;
revoke all on function agai_private.notification_retry_due()
  from public,anon,authenticated;

create table agai_private.notification_alert_state (
  caserne_id text primary key,
  last_level integer not null default 0,
  checked_at timestamptz not null default now()
);
alter table agai_private.notification_alert_state enable row level security;
revoke all on agai_private.notification_alert_state from public,anon,authenticated;
create index agai_records_pending_alert_idx on public.records(caserne)
  where not deleted and type in ('iv','pilp') and data->>'s'='en-attente';

create function public.agai_notification_scan_thresholds()
returns integer language plpgsql security definer set search_path = ''
as $$
declare setting record; count_pending integer; level integer; previous integer; sent integer:=0;
begin
  for setting in select * from public.agai_station_options
    where notifications_enabled and alert_threshold_enabled loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_ALERT_'||setting.caserne_id));
    select count(*) into count_pending from public.records r where
      r.caserne=setting.caserne_id and not r.deleted and r.type in ('iv','pilp')
      and r.data->>'s'='en-attente';
    level:=case when count_pending<setting.alert_start then 0 else
      setting.alert_start+((count_pending-setting.alert_start)/setting.alert_step)*setting.alert_step end;
    select last_level into previous from agai_private.notification_alert_state
      where caserne_id=setting.caserne_id for update;
    previous:=coalesce(previous,0);
    insert into agai_private.notification_alert_state(caserne_id,last_level,checked_at)
      values(setting.caserne_id,level,now()) on conflict(caserne_id) do update
      set last_level=excluded.last_level,checked_at=excluded.checked_at;
    if level>previous then
      insert into public.agai_notification_events(caserne_id,event_type,details)
        values(setting.caserne_id,'pending_threshold',jsonb_build_object('count',count_pending,'level',level));
      sent:=sent+1;
    end if;
  end loop;
  return sent;
end;
$$;
revoke all on function public.agai_notification_scan_thresholds() from public,anon,authenticated;
grant execute on function public.agai_notification_scan_thresholds() to service_role;
select cron.schedule('agai-notification-retry','* * * * *',
  'select agai_private.notification_retry_due()');
commit;

