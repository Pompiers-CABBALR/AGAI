-- Compositions datées : les écritures validées sont conservées dans le journal serveur.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

alter table public.agai_personnel_audit drop constraint agai_personnel_audit_action_check;
alter table public.agai_personnel_audit add constraint agai_personnel_audit_action_check
  check (action in ('create','update','delete','status','admin_grant','admin_revoke',
    'team_composition','team_identity_alias'));

create function agai_private.team_roster_at(p_data jsonb,p_week text)
returns jsonb language plpgsql immutable set search_path = '' as $function$
declare roster jsonb; aliases jsonb;
begin
  select part.value into roster from pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(p_data->'compositionHistory')='array'
      then p_data->'compositionHistory' else '[]'::jsonb end) as part(value)
    where part.value->>'effectiveWeek'<=p_week
    order by part.value->>'effectiveWeek' desc limit 1;
  roster:=coalesce(roster,pg_catalog.jsonb_build_object('membres',p_data->'membres','resp',p_data->'resp'));
  aliases:=case when pg_catalog.jsonb_typeof(p_data->'loginAliases')='object'
    then p_data->'loginAliases' else '{}'::jsonb end;
  return pg_catalog.jsonb_build_object(
    'membres',(select coalesce(pg_catalog.jsonb_agg(
      pg_catalog.to_jsonb(coalesce(aliases->>member.login,member.login)) order by member.ord),'[]'::jsonb)
      from pg_catalog.jsonb_array_elements_text(case when pg_catalog.jsonb_typeof(roster->'membres')='array'
        then roster->'membres' else '[]'::jsonb end) with ordinality as member(login,ord)),
    'resp',coalesce(aliases->>(roster->>'resp'),roster->>'resp',''));
end;
$function$;
revoke all on function agai_private.team_roster_at(jsonb,text) from public,anon,authenticated;

create function agai_private.team_current_week(p_caserne text)
returns text language plpgsql stable security definer set search_path = '' as $function$
declare
  cfg jsonb;
  local_now timestamp := pg_catalog.now() at time zone 'Europe/Paris';
  station_day integer := 1;
  station_hour integer := 0;
  scheduled_hour text;
  start_date date;
begin
  select data->'astrConfig' into cfg from public.records
    where id=p_caserne||'__config__main' and caserne=p_caserne and type='config' and not deleted;
  if (cfg->>'weekStartDay') ~ '^[0-6]$' then station_day:=(cfg->>'weekStartDay')::integer; end if;
  start_date:=local_now::date-((pg_catalog.date_part('dow',local_now)::integer-station_day+7)%7);
  select part.value->>'weekStartHour' into scheduled_hour
    from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(cfg->'scheduleHistory')='array'
      then cfg->'scheduleHistory' else '[]'::jsonb end) as part(value)
    where part.value->>'effectiveWeek'<=pg_catalog.to_char(start_date,'YYYYMMDD')
    order by part.value->>'effectiveWeek' desc limit 1;
  if scheduled_hour ~ '^([0-9]|1[0-9]|2[0-3])$' then station_hour:=scheduled_hour::integer;
  elsif (cfg->>'weekStartHour') ~ '^([0-9]|1[0-9]|2[0-3])$' then station_hour:=(cfg->>'weekStartHour')::integer;
  end if;
  if start_date=local_now::date and local_now::time<pg_catalog.make_time(station_hour,0,0)
    then start_date:=start_date-7; end if;
  return pg_catalog.to_char(start_date,'YYYYMMDD');
end;
$function$;
revoke all on function agai_private.team_current_week(text) from public,anon,authenticated;

create function agai_private.guard_team_composition()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  cfg jsonb;
  station_day integer := 1;
  today date := (pg_catalog.now() at time zone 'Europe/Paris')::date;
  earliest text;
  old_history jsonb := '[]'::jsonb;
  history jsonb;
  entry jsonb;
  old_entry jsonb;
  replacement_entry jsonb;
  actor_role text;
  identity_rename boolean := false;
  expected_members jsonb;
  key text;
  seen text[] := array[]::text[];
begin
  if new.type<>'equipe' then return new; end if;
  if new.deleted then
    if tg_op='UPDATE' and not old.deleted then
      raise exception 'AGAI_TEAM_DELETE_REQUIRES_ARCHIVE';
    end if;
    return new;
  end if;
  select data->'astrConfig' into cfg from public.records
    where id=new.caserne||'__config__main' and caserne=new.caserne and type='config' and not deleted;
  if (cfg->>'weekStartDay') ~ '^[0-6]$' then station_day:=(cfg->>'weekStartDay')::integer; end if;
  earliest:=pg_catalog.to_char(today+((station_day-pg_catalog.date_part('dow',today)::integer+7)%7),'YYYYMMDD');
  history:=case when pg_catalog.jsonb_typeof(new.data->'compositionHistory')='array'
    then new.data->'compositionHistory' else '[]'::jsonb end;
  if tg_op='UPDATE' then
    old_history:=case when pg_catalog.jsonb_typeof(old.data->'compositionHistory')='array'
      then old.data->'compositionHistory' else '[]'::jsonb end;
    if old.data->'loginAliases' is distinct from new.data->'loginAliases' then
      select access.app_role into actor_role from agai_private.current_access() access
        where access.can_login limit 1;
      if actor_role is distinct from 'superadmin'
        or pg_catalog.jsonb_typeof(new.data->'loginAliases')<>'object' then
        raise exception 'AGAI_TEAM_ALIAS_SUPERADMIN_REQUIRED';
      end if;
      select coalesce(pg_catalog.jsonb_agg(
        pg_catalog.to_jsonb(coalesce(new.data->'loginAliases'->>member.login,member.login))
          order by member.ord),'[]'::jsonb) into expected_members
        from pg_catalog.jsonb_array_elements_text(case when pg_catalog.jsonb_typeof(old.data->'membres')='array'
          then old.data->'membres' else '[]'::jsonb end) with ordinality as member(login,ord);
      identity_rename:=new.data->'membres'=expected_members
        and new.data->>'resp'=coalesce(new.data->'loginAliases'->>(old.data->>'resp'),old.data->>'resp','');
      if not identity_rename then raise exception 'AGAI_TEAM_ALIAS_INVALID'; end if;
    end if;
    if old_history='[]'::jsonb and history='[]'::jsonb
      and (old.data->'membres' is distinct from new.data->'membres'
        or old.data->'resp' is distinct from new.data->'resp') and not identity_rename then
      raise exception 'AGAI_TEAM_COMPOSITION_HISTORY_REQUIRED';
    end if;
    if old_history='[]'::jsonb and history<>'[]'::jsonb
      and not exists(select 1 from pg_catalog.jsonb_array_elements(history) as part(value)
        where part.value->>'effectiveWeek'='00000000'
          and part.value->'membres' is not distinct from old.data->'membres'
          and part.value->'resp' is not distinct from old.data->'resp') then
      raise exception 'AGAI_TEAM_COMPOSITION_BASELINE_REQUIRED';
    end if;
    for old_entry in select value from pg_catalog.jsonb_array_elements(old_history) loop
      select part.value into replacement_entry from pg_catalog.jsonb_array_elements(history) as part(value)
        where part.value->>'effectiveWeek'=old_entry->>'effectiveWeek' limit 1;
      if replacement_entry is null then raise exception 'AGAI_TEAM_COMPOSITION_SNAPSHOT_MISSING'; end if;
      if old_entry->>'effectiveWeek'<earliest and replacement_entry<>old_entry then
        raise exception 'AGAI_TEAM_COMPOSITION_PAST_IMMUTABLE';
      end if;
      if replacement_entry<>old_entry and old_entry->>'effectiveWeek'>=earliest
        and (replacement_entry->>'revision')::integer<=coalesce((old_entry->>'revision')::integer,0) then
        raise exception 'AGAI_TEAM_COMPOSITION_STALE_COPY';
      end if;
    end loop;
    if (old.data->'membres' is distinct from new.data->'membres'
      or old.data->'resp' is distinct from new.data->'resp')
      and old_history=history and not identity_rename
      then raise exception 'AGAI_TEAM_COMPOSITION_HISTORY_REQUIRED'; end if;
  end if;
  for entry in select value from pg_catalog.jsonb_array_elements(history) loop
    key:=entry->>'effectiveWeek';
    if key is null or key !~ '^[0-9]{8}$' or key=any(seen)
      or pg_catalog.jsonb_typeof(entry->'membres')<>'array'
      or pg_catalog.jsonb_typeof(entry->'resp')<>'string'
      or (key<>'00000000' and coalesce(entry->>'revision','') !~ '^[1-9][0-9]*$') then
      raise exception 'AGAI_TEAM_COMPOSITION_INVALID';
    end if;
    seen:=pg_catalog.array_append(seen,key);
    if key<>'00000000' and (key<earliest
      or pg_catalog.to_char(pg_catalog.to_date(key,'YYYYMMDD'),'YYYYMMDD')<>key
      or pg_catalog.date_part('dow',pg_catalog.to_date(key,'YYYYMMDD'))::integer<>station_day) then
      if tg_op<>'UPDATE' or not exists(
        select 1 from pg_catalog.jsonb_array_elements(old_history) as part(value)
          where part.value->>'effectiveWeek'=key and part.value=entry
      ) then raise exception 'AGAI_TEAM_COMPOSITION_WEEK_INVALID'; end if;
    end if;
  end loop;
  return new;
end;
$function$;
revoke all on function agai_private.guard_team_composition() from public,anon,authenticated;
create trigger agai_guard_team_composition before insert or update of data,deleted on public.records
  for each row when (new.type='equipe') execute function agai_private.guard_team_composition();

create function agai_private.audit_team_composition()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  previous jsonb := '[]'::jsonb;
  next_history jsonb;
  entry jsonb;
  prior jsonb;
  actor_login text;
begin
  if new.type<>'equipe' or new.deleted then return new; end if;
  if tg_op='UPDATE' and pg_catalog.jsonb_typeof(old.data->'compositionHistory')='array'
    then previous:=old.data->'compositionHistory'; end if;
  next_history:=case when pg_catalog.jsonb_typeof(new.data->'compositionHistory')='array'
    then new.data->'compositionHistory' else '[]'::jsonb end;
  if current_setting('request.jwt.claim.role',true)='authenticated' then
    select access.login into actor_login from agai_private.current_access() access
      where access.can_login limit 1;
  end if;
  actor_login:=coalesce(nullif(actor_login,''),nullif(new.updated_by,''),'système');
  if tg_op='UPDATE' and old.data->'loginAliases' is distinct from new.data->'loginAliases' then
    insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes)
    values (new.caserne,coalesce(new.data->>'id',new.id),actor_login,'team_identity_alias',
      pg_catalog.jsonb_build_object('equipe_id',new.data->>'id','equipe_nom',new.data->>'nom',
        'before',old.data->'loginAliases','after',new.data->'loginAliases'));
  end if;
  if tg_op='INSERT' and next_history='[]'::jsonb then
    insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes)
    values (new.caserne,coalesce(new.data->>'id',new.id),actor_login,'team_composition',
      pg_catalog.jsonb_build_object('equipe_id',new.data->>'id','equipe_nom',new.data->>'nom',
        'effectiveWeek',agai_private.team_current_week(new.caserne),
        'before',null,'after',pg_catalog.jsonb_build_object('membres',new.data->'membres','resp',new.data->'resp')));
  end if;
  for entry in select value from pg_catalog.jsonb_array_elements(next_history) loop
    if entry->>'effectiveWeek'='00000000' then continue; end if;
    select part.value into prior from pg_catalog.jsonb_array_elements(previous) as part(value)
      where part.value->>'effectiveWeek'=entry->>'effectiveWeek' limit 1;
    if prior is distinct from entry then
      insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes)
      values (new.caserne,coalesce(new.data->>'id',new.id),actor_login,'team_composition',
        pg_catalog.jsonb_build_object('equipe_id',new.data->>'id','equipe_nom',new.data->>'nom',
          'effectiveWeek',entry->>'effectiveWeek','before',prior,'after',entry));
    end if;
  end loop;
  return new;
end;
$function$;
revoke all on function agai_private.audit_team_composition() from public,anon,authenticated;
create trigger agai_audit_team_composition after insert or update of data,deleted on public.records
  for each row when (new.type='equipe') execute function agai_private.audit_team_composition();

-- Les autorisations des responsables se déduisent de la composition en vigueur,
-- même si une ancienne copie du navigateur n'a pas actualisé les champs legacy.
create or replace function agai_private.team_lead_piquet_scope(p_caserne text,p_type text)
returns boolean language sql stable security definer set search_path = '' as $function$
  select p_type='config' and exists(
    select 1 from agai_private.current_access() actor
    where actor.can_operate and actor.caserne_id=p_caserne
      and exists(select 1 from public.records team
        where team.caserne=p_caserne and team.type='equipe' and not team.deleted
          and agai_private.team_roster_at(team.data,agai_private.team_current_week(p_caserne))->>'resp'=actor.login)
  );
$function$;

create or replace function agai_private.dispo_notice_visible(
  p_caserne text,p_request jsonb,p_reader text
) returns boolean language sql stable security definer set search_path = '' as $function$
  select exists(select 1 from public.records team
    where team.caserne=p_caserne and team.type='equipe' and not team.deleted
      and agai_private.team_roster_at(team.data,p_request->>'wk')->>'resp'=p_reader
      and (agai_private.team_roster_at(team.data,p_request->>'wk')->'membres' ? (p_request->>'login')
        or agai_private.team_roster_at(team.data,p_request->>'wk')->'membres' ? (p_request->>'replacementLogin')
        or p_request->'notifiedLogins' ? p_reader));
$function$;

create or replace function agai_private.strong_team_lead(p_caserne text,p_week text)
returns text language plpgsql stable set search_path = '' as $function$
declare station_config jsonb; rotation jsonb; strong_team text; leader text;
begin
  select data into station_config from public.records
    where id=p_caserne||'__config__main' and caserne=p_caserne and type='config' and not deleted;
  if station_config is null then raise exception 'AGAI_REPLACEMENT_CONFIG_MISSING'; end if;
  rotation:=station_config->'planningRotations'->p_week;
  strong_team:=case when pg_catalog.jsonb_typeof(rotation)='array' then rotation->>0
    when pg_catalog.jsonb_typeof(rotation)='string' then trim(both '"' from rotation::text)
    else null end;
  select agai_private.team_roster_at(data,p_week)->>'resp' into leader from public.records
    where id=p_caserne||'__equipe__'||strong_team and caserne=p_caserne
      and type='equipe' and not deleted;
  if leader is null or leader='' then raise exception 'AGAI_REPLACEMENT_STRONG_LEAD_MISSING'; end if;
  return leader;
end;
$function$;

create or replace function agai_private.replacement_team_granularity(
  p_caserne text,p_login text,p_default integer
) returns integer language plpgsql stable set search_path = '' as $function$
declare granularity integer; current_week text;
begin
  current_week:=agai_private.team_current_week(p_caserne);
  select (data->>'granularity')::integer into granularity from public.records
    where caserne=p_caserne and type='equipe' and not deleted
      and agai_private.team_roster_at(data,current_week)->'membres' ? p_login order by id limit 1;
  if granularity is null or granularity<=0 or 1440%nullif(granularity,0)<>0 then return p_default; end if;
  return granularity;
end;
$function$;

create or replace function agai_private.can_write_record(
  p_id text,p_caserne text,p_type text,p_data jsonb
) returns boolean language plpgsql stable security definer set search_path = '' as $function$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if not found or p_id is null or p_caserne is null or p_type is null or p_data is null
    or coalesce(actor.can_login,false)=false
    or pg_catalog.left(p_id,pg_catalog.length(p_caserne||'__'||p_type||'__'))
      <>p_caserne||'__'||p_type||'__' then return false; end if;
  if p_type='login' then
    return p_data->>'login'=actor.login
      and (p_caserne=actor.caserne_id
        or p_caserne='_GLOBAL' and actor.app_role in ('superadmin','chef_corps'));
  end if;
  if coalesce(actor.can_operate,false)=false then return false; end if;
  if p_type='user' and p_data ?| array['p','password_hash','passwordHash'] then return false; end if;
  if p_type='global' then
    if actor.app_role<>'superadmin' or p_caserne<>'_GLOBAL'
      or pg_catalog.jsonb_typeof(p_data->'GLOBAL_ACCOUNTS')<>'array'
      or exists(select 1 from pg_catalog.jsonb_array_elements(p_data->'GLOBAL_ACCOUNTS') account
        where account ?| array['p','password_hash','passwordHash']) then return false; end if;
    return true;
  end if;
  if actor.app_role='superadmin' then return true; end if;
  if p_caserne<>actor.caserne_id then
    if p_type='iv'
      and not exists(select 1 from public.records existing where existing.id=p_id)
      and exists(select 1 from agai_private.transfer_events event
        where event.destination_record_id=p_id and event.destination_caserne=p_caserne
          and event.source_caserne=actor.caserne_id
          and event.source_caserne=p_data->>'_transfertDe'
          and event.actor_login=actor.login and event.actor_login=p_data->>'op'
          and event.source_record_id=p_data->>'_transfertSourceRecordId'
          and event.apl=p_data->>'_numApl' and event.reason=p_data->>'_transfertMotif'
          and event.action_key::text=p_data->>'_aplReservationKey'
          and p_data->>'s'='en-attente') then return true; end if;
    return false;
  end if;
  if p_type='dispoRequest' then
    if p_id<>p_caserne||'__dispoRequest__'||coalesce(p_data->>'id','')
      or coalesce(p_data->>'caserneId','')<>p_caserne
      or coalesce(p_data->>'wk','') !~ '^[0-9]{8}$'
      or coalesce(p_data->>'login','')=''
      or coalesce(pg_catalog.jsonb_typeof(p_data->'slots'),'')<>'array'
      or not exists(select 1 from public.records personnel
        where personnel.id=p_caserne||'__user__'||(p_data->>'login')
          and personnel.caserne=p_caserne and personnel.type='user' and not personnel.deleted)
      then return false; end if;
    if p_data->>'login'=actor.login then
      return p_data->>'statut' in ('en-attente','annulee')
        and nullif(p_data->>'reponduPar','') is null;
    end if;
    if actor.app_role='administrateur_caserne' then
      return p_data->>'statut' in ('en-attente','accepte','refuse','annulee');
    end if;
    return p_data->>'statut' in ('en-attente','accepte','refuse','annulee')
      and exists(select 1 from public.records team
        where team.caserne=p_caserne and team.type='equipe' and not team.deleted
          and agai_private.team_roster_at(team.data,p_data->>'wk')->>'resp'=actor.login);
  end if;
  if p_type='dispo' then
    if p_data->>'login'=actor.login or actor.app_role='administrateur_caserne' then return true; end if;
    return p_id=p_caserne||'__dispo__'||(p_data->>'wk')||'__'||(p_data->>'login')
      and exists(select 1 from public.records team
        where team.caserne=p_caserne and team.type='equipe' and not team.deleted
          and agai_private.team_roster_at(team.data,p_data->>'wk')->>'resp'=actor.login)
      and exists(select 1 from public.records personnel
        where personnel.id=p_caserne||'__user__'||(p_data->>'login')
          and personnel.caserne=p_caserne and personnel.type='user' and not personnel.deleted);
  end if;
  if p_type in ('iv','pilp','activite','renfort') then return true; end if;
  if p_type in ('fmpa','formStag','formForm') then
    return actor.app_role in ('administrateur_caserne','responsable_formation');
  end if;
  if p_type in ('user','config','equipe','astrTelDuty') then
    return actor.app_role='administrateur_caserne'
      and (p_type<>'user' or coalesce(p_data->>'appRole','agent') not in ('superadmin','chef_corps'));
  end if;
  return false;
end;
$function$;

commit;
