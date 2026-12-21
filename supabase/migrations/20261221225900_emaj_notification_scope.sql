-- Notifications de l'État-Major : opt-in explicite par le superadministrateur.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

alter table public.agai_station_options drop constraint agai_station_options_caserne_id_check;
alter table public.agai_station_options add constraint agai_station_options_caserne_id_check
  check (caserne_id='EMAJ' or caserne_id ~ '^CIS[0-9]{2,}$');
alter table public.agai_notification_rules drop constraint agai_notification_rules_caserne_id_check;
alter table public.agai_notification_rules add constraint agai_notification_rules_caserne_id_check
  check (caserne_id='EMAJ' or caserne_id ~ '^CIS[0-9]{2,}$');

create function public.agai_emaj_notification_set(p_enabled boolean,p_rules jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
declare actor record; item jsonb; kind text; roles text[]; previous jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_enabled is null
    or coalesce(pg_catalog.jsonb_typeof(p_rules),'')<>'array'
    or pg_catalog.jsonb_array_length(p_rules)>5 then
    raise exception 'AGAI_EMAJ_NOTIFICATIONS_FORBIDDEN' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_OPTIONS_EMAJ'));
  select to_jsonb(o) into previous from public.agai_station_options o
    where o.caserne_id='EMAJ' for update;
  insert into public.agai_station_options(caserne_id,notifications_enabled,updated_by)
    values('EMAJ',false,actor.login) on conflict(caserne_id) do nothing;
  update public.agai_station_options set notifications_enabled=false,
    updated_by=actor.login,updated_at=now() where caserne_id='EMAJ';
  for item in select value from pg_catalog.jsonb_array_elements(p_rules) loop
    kind:=item->>'type';
    if kind not in ('intervention_pending','pilp_pending','intervention_started',
      'pilp_started','intervention_review')
      or pg_catalog.jsonb_typeof(item->'enabled')<>'boolean'
      or pg_catalog.jsonb_typeof(item->'roles')<>'array'
      or pg_catalog.jsonb_array_length(item->'roles')>3 then
      raise exception 'AGAI_EMAJ_NOTIFICATION_RULE_INVALID' using errcode='22023';
    end if;
    select coalesce(pg_catalog.array_agg(value),array[]::text[]) into roles
      from pg_catalog.jsonb_array_elements_text(item->'roles');
    if exists(select 1 from pg_catalog.unnest(roles) role_code
      where role_code not in ('chef_corps','responsable_formation','superadmin')) then
      raise exception 'AGAI_EMAJ_NOTIFICATION_ROLE_INVALID' using errcode='22023';
    end if;
    insert into public.agai_notification_rules(caserne_id,event_type,enabled,
      role_codes,recipient_ids,mandatory,updated_by)
      values('EMAJ',kind,(item->>'enabled')::boolean,roles,array[]::uuid[],false,actor.login)
      on conflict(caserne_id,event_type) do update set
        enabled=excluded.enabled,role_codes=excluded.role_codes,
        recipient_ids=excluded.recipient_ids,mandatory=false,
        updated_by=excluded.updated_by,updated_at=now();
  end loop;
  update public.agai_station_options set notifications_enabled=p_enabled,
    updated_by=actor.login,updated_at=now() where caserne_id='EMAJ';
  insert into agai_private.station_options_audit(caserne_id,action,actor_login,
    before_value,after_value) values('EMAJ','notifications',actor.login,previous,
      (select to_jsonb(o) from public.agai_station_options o where o.caserne_id='EMAJ'));
end;
$$;
revoke all on function public.agai_emaj_notification_set(boolean,jsonb) from public,anon;
grant execute on function public.agai_emaj_notification_set(boolean,jsonb) to authenticated;

create function agai_private.emaj_notification_record_event()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare previous_status text; next_status text; kind text; previous_geo jsonb;
begin
  if new.caserne<>'EMAJ' or new.deleted or new.type not in ('iv','pilp')
    or not exists(select 1 from public.agai_station_options o
      where o.caserne_id='EMAJ' and o.notifications_enabled) then return new; end if;
  previous_status:=case when tg_op='INSERT' then null else old.data->>'s' end;
  if tg_op='UPDATE' then previous_geo:=old.data->'_departGeoControle'; end if;
  next_status:=new.data->>'s';
  if next_status in ('en-attente','en-cours') and next_status is distinct from previous_status then
    kind:=case when new.type='pilp' and next_status='en-attente' then 'pilp_pending'
      when new.type='pilp' then 'pilp_started'
      when next_status='en-attente' then 'intervention_pending'
      else 'intervention_started' end;
    insert into public.agai_notification_events(caserne_id,event_type,source_id,source_status)
      values('EMAJ',kind,new.id,next_status);
  end if;
  if (new.data->'_departGeoControle'->>'horsCaserne'='true'
      or new.data->'_departGeoControle'->>'degrade'='true')
    and (new.data->'_departGeoReview' is null
      or new.data->'_departGeoReview'='null'::jsonb)
    and new.data->'_departGeoControle' is distinct from previous_geo then
    insert into public.agai_notification_events(caserne_id,event_type,source_id)
      values('EMAJ','intervention_review',new.id);
  end if;
  return new;
exception when others then return new;
end;
$$;
revoke all on function agai_private.emaj_notification_record_event() from public,anon,authenticated;
create trigger z_agai_emaj_notification_record_event
  after insert or update of data,deleted on public.records
  for each row execute function agai_private.emaj_notification_record_event();
commit;
