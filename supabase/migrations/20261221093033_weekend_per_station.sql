-- Planning previsionnel facultatif par caserne ; Lapugnoy est active initialement.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table public.agai_weekend_station_settings (
  caserne_id text primary key,
  enabled boolean not null default false,
  updated_by text not null,
  updated_at timestamptz not null default now()
);
alter table public.agai_weekend_station_settings enable row level security;
revoke all on public.agai_weekend_station_settings from public, anon, authenticated;
grant select on public.agai_weekend_station_settings to authenticated;
create policy agai_weekend_station_settings_read
  on public.agai_weekend_station_settings for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (actor.app_role='superadmin'
        or actor.caserne_id=agai_weekend_station_settings.caserne_id))
  );
insert into public.agai_weekend_station_settings(caserne_id,enabled,updated_by)
  values('CIS05',true,'migration') on conflict(caserne_id) do nothing;

alter table public.agai_weekend_crews
  drop constraint agai_weekend_crews_caserne_id_check;
alter table public.agai_weekend_requests add column caserne_id text;
update public.agai_weekend_requests set caserne_id='CIS05';
alter table public.agai_weekend_requests alter column caserne_id set not null;
alter table public.agai_weekend_crews drop constraint agai_weekend_crews_pkey cascade;
alter table public.agai_weekend_crews
  add constraint agai_weekend_crews_pkey primary key(caserne_id,service_date);
alter table public.agai_weekend_requests
  add constraint agai_weekend_requests_crew_fkey
  foreign key(caserne_id,service_date)
  references public.agai_weekend_crews(caserne_id,service_date);
drop index public.agai_weekend_one_open_request;
create unique index agai_weekend_one_open_request
  on public.agai_weekend_requests(caserne_id,service_date,role_key)
  where status in ('candidate_pending','approval_pending');
alter table agai_private.weekend_audit add column caserne_id text;
update agai_private.weekend_audit set caserne_id='CIS05';
alter table agai_private.weekend_audit alter column caserne_id set not null;
create index agai_weekend_crews_date_idx
  on public.agai_weekend_crews(service_date);
create index agai_weekend_requests_station_date_idx
  on public.agai_weekend_requests(caserne_id,service_date);

drop policy agai_weekend_crews_read on public.agai_weekend_crews;
create policy agai_weekend_crews_read on public.agai_weekend_crews
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (actor.caserne_id=agai_weekend_crews.caserne_id
        or actor.app_role='superadmin'))
  );
drop policy agai_weekend_requests_read on public.agai_weekend_requests;
create policy agai_weekend_requests_read on public.agai_weekend_requests
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (
        actor.app_role='superadmin'
        or actor.caserne_id=agai_weekend_requests.caserne_id and (
          actor.login in (source_login,candidate_login)
          or actor.app_role='administrateur_caserne'
          or exists (select 1 from public.records e
            where e.id=agai_weekend_requests.caserne_id||'__equipe__'
              ||agai_weekend_requests.team_id and not e.deleted
              and e.data->>'resp'=actor.login)
        )
      ))
  );

create function agai_private.weekend_enabled(p_station text)
returns boolean language sql stable security definer set search_path to ''
as $$ select coalesce((select s.enabled from public.agai_weekend_station_settings s
  where s.caserne_id=p_station),false) $$;
revoke all on function agai_private.weekend_enabled(text) from public,anon,authenticated;

create function agai_private.weekend_start_hour(p_station text,p_date date)
returns integer language plpgsql stable security definer set search_path to ''
as $$
declare cfg jsonb; wk text; entry jsonb; hour integer; start_day integer;
begin
  select data into cfg from public.records where id=p_station||'__config__main'
    and type='config' and not deleted;
  start_day:=coalesce((cfg->'astrConfig'->>'weekStartDay')::integer,1);
  if start_day not between 0 and 6 then
    raise exception 'AGAI_WEEKEND_INVALID_DAY' using errcode='22023';
  end if;
  wk:=to_char(p_date-((extract(dow from p_date)::integer-start_day+7)%7),'YYYYMMDD');
  hour:=coalesce((cfg->'astrConfig'->>'weekStartHour')::integer,8);
  select value into entry from pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(cfg->'astrConfig'->'scheduleHistory')='array'
      then cfg->'astrConfig'->'scheduleHistory' else '[]'::jsonb end)
    where value->>'effectiveWeek'<=wk order by value->>'effectiveWeek' desc limit 1;
  if entry is not null then hour:=(entry->>'weekStartHour')::integer; end if;
  if hour not between 0 and 23 then raise exception 'AGAI_WEEKEND_INVALID_HOUR'; end if;
  return hour;
end;
$$;
revoke all on function agai_private.weekend_start_hour(text,date)
  from public,anon,authenticated;

create function agai_private.weekend_team(p_station text,p_date date)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare wk text; cfg jsonb; team_id text; team_data jsonb; composition jsonb;
  start_day integer;
begin
  select data into cfg from public.records where id=p_station||'__config__main'
    and type='config' and not deleted;
  if cfg is null then return null; end if;
  start_day:=coalesce((cfg->'astrConfig'->>'weekStartDay')::integer,1);
  if start_day not between 0 and 6 then
    raise exception 'AGAI_WEEKEND_INVALID_DAY' using errcode='22023';
  end if;
  wk:=to_char(p_date-((extract(dow from p_date)::integer-start_day+7)%7),'YYYYMMDD');
  team_id:=case jsonb_typeof(cfg->'planningRotations'->wk)
    when 'array' then cfg->'planningRotations'->wk->>0
    when 'string' then cfg->'planningRotations'->>wk else null end;
  if nullif(team_id,'') is null then return null; end if;
  select data into team_data from public.records
    where id=p_station||'__equipe__'||team_id and type='equipe' and not deleted
      and data->>'caserneId'=p_station;
  if team_data is null then return null; end if;
  select item into composition from jsonb_array_elements(
    case when jsonb_typeof(team_data->'compositionHistory')='array'
      then team_data->'compositionHistory' else '[]'::jsonb end) item
    where item->>'effectiveWeek'<=wk order by item->>'effectiveWeek' desc limit 1;
  return jsonb_build_object('week_key',wk,'team_id',team_id,
    'responsible',coalesce(composition->>'resp',team_data->>'resp'),
    'members',coalesce(composition->'membres',team_data->'membres','[]'::jsonb));
end;
$$;
revoke all on function agai_private.weekend_team(text,date)
  from public,anon,authenticated;

create function agai_private.weekend_user_ok(p_station text,p_login text,p_chief boolean)
returns boolean language sql stable security definer set search_path to ''
as $$ select exists(select 1 from public.records u
  where u.id=p_station||'__user__'||p_login and u.type='user'
    and u.caserne=p_station and not u.deleted
    and (not p_chief or u.data->>'grade' in
      ('Caporal-chef','Sergent','Sergent-chef','Adjudant','Adjudant-chef',
       'Lieutenant','Capitaine','Commandant','Lieutenant-colonel','Colonel')
      or u.data->'rights' ? 'Chef d''agrès')) $$;
revoke all on function agai_private.weekend_user_ok(text,text,boolean)
  from public,anon,authenticated;

create function public.agai_weekend_set_station(p_station text,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_enabled is null
    or not exists(select 1 from public.records r where r.id='_GLOBAL__global__main'
      and r.data->'CASERNES' @> jsonb_build_array(jsonb_build_object('id',p_station)))
  then raise exception 'AGAI_WEEKEND_SUPERADMIN_REQUIRED' using errcode='42501'; end if;
  insert into public.agai_weekend_station_settings(caserne_id,enabled,updated_by)
    values(p_station,p_enabled,actor.login)
    on conflict(caserne_id) do update set enabled=excluded.enabled,
      updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(s) into result from public.agai_weekend_station_settings s
    where s.caserne_id=p_station;
  return result;
end;
$$;
revoke all on function public.agai_weekend_set_station(text,boolean)
  from public,anon,authenticated;
grant execute on function public.agai_weekend_set_station(text,boolean)
  to authenticated;

create function public.agai_weekend_save_station(
  p_station text,p_date date,p_chief text,p_driver text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; team jsonb; previous jsonb; result jsonb; hour integer;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    then raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode='42501'; end if;
  if not agai_private.weekend_enabled(p_station)
    then raise exception 'AGAI_WEEKEND_DISABLED' using errcode='42501'; end if;
  hour:=agai_private.weekend_start_hour(p_station,p_date);
  if p_date not between date '2027-01-01' and date '2027-12-31'
    or extract(dow from p_date) not in (0,6)
    or (now() at time zone 'Europe/Paris')>=p_date::timestamp
      +hour*interval '1 hour'-interval '7 days'
  then raise exception 'AGAI_WEEKEND_LOCKED' using errcode='22023'; end if;
  team:=agai_private.weekend_team(p_station,p_date);
  if team is null then raise exception 'AGAI_WEEKEND_NO_STRONG_TEAM' using errcode='22023'; end if;
  if not (actor.app_role='superadmin' or actor.caserne_id=p_station and
    (actor.app_role='administrateur_caserne' or actor.login=team->>'responsible'))
  then raise exception 'AGAI_WEEKEND_MANAGER_REQUIRED' using errcode='42501'; end if;
  if nullif(p_chief,'') is null or nullif(p_driver,'') is null or p_chief=p_driver
    or not (team->'members' ? p_chief and team->'members' ? p_driver)
    or not agai_private.weekend_user_ok(p_station,p_chief,true)
    or not agai_private.weekend_user_ok(p_station,p_driver,false)
  then raise exception 'AGAI_WEEKEND_CREW_INVALID' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(
    'AGAI_WEEKEND_'||p_station||'_'||p_date::text));
  select to_jsonb(c) into previous from public.agai_weekend_crews c
    where c.caserne_id=p_station and c.service_date=p_date for update;
  if coalesce((previous->>'revision')::integer,0)<>coalesce(p_expected_revision,0)
    then raise exception 'AGAI_WEEKEND_STALE' using errcode='40001'; end if;
  insert into public.agai_weekend_crews
    (caserne_id,service_date,week_key,team_id,chief_login,driver_login,revision,updated_by)
    values(p_station,p_date,team->>'week_key',team->>'team_id',p_chief,p_driver,
      coalesce(p_expected_revision,0)+1,actor.login)
    on conflict(caserne_id,service_date) do update set
      week_key=excluded.week_key,team_id=excluded.team_id,
      chief_login=excluded.chief_login,driver_login=excluded.driver_login,
      revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(c) into result from public.agai_weekend_crews c
    where c.caserne_id=p_station and c.service_date=p_date;
  insert into agai_private.weekend_audit
    (caserne_id,service_date,action,actor_login,before_value,after_value)
    values(p_station,p_date,'save',actor.login,previous,result);
  return result;
end;
$$;
revoke all on function public.agai_weekend_save_station(text,date,text,text,integer)
  from public,anon,authenticated;
grant execute on function public.agai_weekend_save_station(text,date,text,text,integer)
  to authenticated;

-- Old clients may still have the Lapugnoy RPC loaded; keep it scoped and gated.
create or replace function public.agai_weekend_save(
  p_date date,p_chief text,p_driver text,p_expected_revision integer)
returns jsonb language sql security invoker set search_path to ''
as $$ select public.agai_weekend_save_station(
  'CIS05',p_date,p_chief,p_driver,p_expected_revision) $$;

create function public.agai_weekend_request_station(
  p_station text,p_date date,p_role text,p_candidate text,p_reason text)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; crew record; result jsonb; new_id uuid; hour integer;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    or actor.caserne_id<>p_station or not agai_private.weekend_enabled(p_station)
  then raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode='42501'; end if;
  hour:=agai_private.weekend_start_hour(p_station,p_date);
  if p_role not in ('chief','driver') or p_date is null
    or length(btrim(coalesce(p_reason,''))) not between 3 and 500
    or (now() at time zone 'Europe/Paris')>=p_date::timestamp+hour*interval '1 hour'
  then raise exception 'AGAI_WEEKEND_REQUEST_INVALID' using errcode='22023'; end if;
  select * into crew from public.agai_weekend_crews
    where caserne_id=p_station and service_date=p_date for update;
  if not found or (p_role='chief' and crew.chief_login<>actor.login)
    or (p_role='driver' and crew.driver_login<>actor.login)
  then raise exception 'AGAI_WEEKEND_NOT_ASSIGNED' using errcode='42501'; end if;
  if nullif(p_candidate,'') is null or p_candidate=actor.login
    or p_candidate in (crew.chief_login,crew.driver_login)
    or not agai_private.weekend_user_ok(p_station,p_candidate,p_role='chief')
  then raise exception 'AGAI_WEEKEND_CANDIDATE_INVALID' using errcode='22023'; end if;
  insert into public.agai_weekend_requests
    (caserne_id,service_date,role_key,team_id,source_login,candidate_login,
      expected_revision,reason,created_by)
    values(p_station,p_date,p_role,crew.team_id,actor.login,p_candidate,
      crew.revision,btrim(p_reason),actor.login) returning id into new_id;
  select to_jsonb(r) into result from public.agai_weekend_requests r where r.id=new_id;
  insert into agai_private.weekend_audit
    (caserne_id,service_date,action,actor_login,before_value,after_value)
    values(p_station,p_date,'request',actor.login,null,result);
  return result;
end;
$$;
revoke all on function public.agai_weekend_request_station(text,date,text,text,text)
  from public,anon,authenticated;
grant execute on function public.agai_weekend_request_station(text,date,text,text,text)
  to authenticated;
create or replace function public.agai_weekend_request(
  p_date date,p_role text,p_candidate text,p_reason text)
returns jsonb language sql security invoker set search_path to ''
as $$ select public.agai_weekend_request_station(
  'CIS05',p_date,p_role,p_candidate,p_reason) $$;

create or replace function public.agai_weekend_respond(p_id uuid,p_accept boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; req record; previous jsonb; result jsonb; hour integer;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    then raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode='42501'; end if;
  select * into req from public.agai_weekend_requests
    where id=p_id and status='candidate_pending' for update;
  if not found then raise exception 'AGAI_WEEKEND_RESPONSE_FORBIDDEN' using errcode='42501'; end if;
  hour:=agai_private.weekend_start_hour(req.caserne_id,req.service_date);
  if not agai_private.weekend_enabled(req.caserne_id)
    or actor.caserne_id<>req.caserne_id or req.candidate_login<>actor.login
    or p_accept is null or (now() at time zone 'Europe/Paris')>=
      req.service_date::timestamp+hour*interval '1 hour'
  then raise exception 'AGAI_WEEKEND_RESPONSE_FORBIDDEN' using errcode='42501'; end if;
  previous:=to_jsonb(req);
  update public.agai_weekend_requests set
    status=case when p_accept then 'approval_pending' else 'declined' end,
    updated_at=now() where id=p_id;
  select to_jsonb(r) into result from public.agai_weekend_requests r where r.id=p_id;
  insert into agai_private.weekend_audit
    (caserne_id,service_date,action,actor_login,before_value,after_value)
    values(req.caserne_id,req.service_date,
      case when p_accept then 'candidate_accept' else 'candidate_decline' end,
      actor.login,previous,result);
  return result;
end;
$$;

create or replace function public.agai_weekend_decide(p_id uuid,p_approve boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; req record; crew record; team jsonb;
  previous_request jsonb; previous_crew jsonb; result jsonb; hour integer;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    then raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode='42501'; end if;
  select * into req from public.agai_weekend_requests
    where id=p_id and status='approval_pending' for update;
  if not found then raise exception 'AGAI_WEEKEND_DECISION_INVALID' using errcode='22023'; end if;
  hour:=agai_private.weekend_start_hour(req.caserne_id,req.service_date);
  if p_approve is null or not agai_private.weekend_enabled(req.caserne_id)
    or (now() at time zone 'Europe/Paris')>=
      req.service_date::timestamp+hour*interval '1 hour'
  then raise exception 'AGAI_WEEKEND_DECISION_INVALID' using errcode='22023'; end if;
  team:=agai_private.weekend_team(req.caserne_id,req.service_date);
  if team is null or team->>'team_id'<>req.team_id
    then raise exception 'AGAI_WEEKEND_TEAM_CHANGED' using errcode='40001'; end if;
  if not (actor.app_role='superadmin' or actor.caserne_id=req.caserne_id and
    (actor.app_role='administrateur_caserne' or actor.login=team->>'responsible'))
  then raise exception 'AGAI_WEEKEND_MANAGER_REQUIRED' using errcode='42501'; end if;
  previous_request:=to_jsonb(req);
  if p_approve then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(
      'AGAI_WEEKEND_'||req.caserne_id||'_'||req.service_date::text));
    select * into crew from public.agai_weekend_crews
      where caserne_id=req.caserne_id and service_date=req.service_date for update;
    if not found or crew.revision<>req.expected_revision
      or (req.role_key='chief' and crew.chief_login<>req.source_login)
      or (req.role_key='driver' and crew.driver_login<>req.source_login)
      or req.candidate_login in (crew.chief_login,crew.driver_login)
      or not agai_private.weekend_user_ok(
        req.caserne_id,req.candidate_login,req.role_key='chief')
    then raise exception 'AGAI_WEEKEND_STALE' using errcode='40001'; end if;
    previous_crew:=to_jsonb(crew);
    update public.agai_weekend_crews set
      chief_login=case when req.role_key='chief' then req.candidate_login else chief_login end,
      driver_login=case when req.role_key='driver' then req.candidate_login else driver_login end,
      revision=revision+1,updated_by=actor.login,updated_at=now()
      where caserne_id=req.caserne_id and service_date=req.service_date;
    insert into agai_private.weekend_audit
      (caserne_id,service_date,action,actor_login,before_value,after_value)
      select req.caserne_id,req.service_date,'replacement',actor.login,previous_crew,to_jsonb(c)
      from public.agai_weekend_crews c
      where c.caserne_id=req.caserne_id and c.service_date=req.service_date;
  end if;
  update public.agai_weekend_requests set
    status=case when p_approve then 'approved' else 'declined' end,
    decided_by=actor.login,updated_at=now() where id=p_id;
  select to_jsonb(r) into result from public.agai_weekend_requests r where r.id=p_id;
  insert into agai_private.weekend_audit
    (caserne_id,service_date,action,actor_login,before_value,after_value)
    values(req.caserne_id,req.service_date,
      case when p_approve then 'approve' else 'decline' end,
      actor.login,previous_request,result);
  return result;
end;
$$;

-- Retire les chemins privés historiques qui contourneraient le réglage de caserne.
revoke execute on function agai_private.weekend_save(date,text,text,integer),
  agai_private.weekend_request(date,text,text,text),
  agai_private.weekend_respond(uuid,boolean),
  agai_private.weekend_decide(uuid,boolean)
  from authenticated;

create or replace function agai_private.weekend_request_window()
returns trigger language plpgsql security definer set search_path to ''
as $$
declare hour integer;
begin
  hour:=agai_private.weekend_start_hour(new.caserne_id,new.service_date);
  if (now() at time zone 'Europe/Paris') <
      new.service_date::timestamp+hour*interval '1 hour'-interval '7 days'
  then raise exception 'AGAI_WEEKEND_USE_DIRECT_EDIT_BEFORE_J7'
    using errcode='22023'; end if;
  return new;
end;
$$;

commit;
