-- Programme FMPA partage : le mois pedagogique est independant de la date reelle.
-- Aucune donnee de la demonstration n'est copiee en production.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table public.agai_fmpa_themes (
  program_year integer not null check (program_year between 2026 and 2100),
  program_month integer not null check (program_month between 1 and 12),
  theme text not null check (length(btrim(theme)) between 1 and 200),
  updated_at timestamptz not null default now(),
  updated_by text not null,
  primary key (program_year, program_month)
);
create table public.agai_fmpa_dates (
  id uuid primary key default gen_random_uuid(),
  caserne_id text not null check (caserne_id ~ '^CIS[0-9]{2,}$'),
  session_date date not null,
  program_year integer not null check (program_year between 2026 and 2100),
  program_month integer not null check (program_month between 1 and 12),
  status text not null check (status in ('requested','confirmed','declined')),
  start_time time without time zone,
  end_time time without time zone,
  lieu text not null default '' check (length(lieu) <= 200),
  requested_by text,
  decided_by text,
  hours_by text,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (caserne_id, session_date),
  check ((start_time is null and end_time is null)
    or (start_time is not null and end_time is not null and end_time > start_time))
);
create index agai_fmpa_dates_program_idx
  on public.agai_fmpa_dates(program_year,program_month,caserne_id);
create index agai_fmpa_dates_actual_idx
  on public.agai_fmpa_dates(session_date,caserne_id);

create table agai_private.fmpa_calendar_audit (
  id bigint generated always as identity primary key,
  item_kind text not null,
  item_key text not null,
  action text not null,
  actor_login text not null,
  before_value jsonb,
  after_value jsonb,
  changed_at timestamptz not null default now()
);
alter table public.agai_fmpa_themes enable row level security;
alter table public.agai_fmpa_dates enable row level security;
alter table agai_private.fmpa_calendar_audit enable row level security;
revoke all on public.agai_fmpa_themes from public, anon, authenticated;
revoke all on public.agai_fmpa_dates from public, anon, authenticated;
revoke all on agai_private.fmpa_calendar_audit from public, anon, authenticated;
-- Le calendrier public ne livre ni le demandeur ni les auteurs des décisions.
grant select (program_year,program_month,theme)
  on public.agai_fmpa_themes to authenticated;
grant select (id,caserne_id,session_date,program_year,program_month,
  status,start_time,end_time,lieu,updated_at)
  on public.agai_fmpa_dates to authenticated;

create policy agai_fmpa_themes_read on public.agai_fmpa_themes
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor where actor.can_login)
  );
create policy agai_fmpa_dates_read on public.agai_fmpa_dates
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (status = 'confirmed'
        or actor.caserne_id = caserne_id
        or actor.app_role in ('superadmin','responsable_formation')))
  );

create function agai_private.fmpa_station_exists(p_station text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(p_station ~ '^CIS[0-9]{2,}$',false) and exists (
    select 1 from public.records config
    cross join lateral jsonb_array_elements(coalesce(config.data->'CASERNES','[]'::jsonb)) station
    where config.id = '_GLOBAL__global__main' and not config.deleted
      and station->>'id' = p_station
  );
$$;
revoke all on function agai_private.fmpa_station_exists(text) from public, anon, authenticated;

create function agai_private.fmpa_write_role(p_action text, p_station text default null)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login or not actor.can_operate then
    raise exception 'AGAI_FMPA_FORBIDDEN' using errcode = '42501';
  end if;
  if p_action = 'plan' and actor.app_role in ('superadmin','responsable_formation')
    or p_action = 'request' and actor.caserne_id = p_station
      and actor.app_role in ('chef_centre','adjoint_chef_centre','administrateur_caserne')
      and exists (select 1 from public.records staff
        where staff.id=p_station||'__user__'||actor.login
          and staff.caserne=p_station and staff.type='user' and not staff.deleted
          and staff.data->>'fonction' in ('Chef de centre','Adjoint au chef de centre'))
    or p_action = 'hours' and (actor.app_role = 'superadmin'
      or actor.caserne_id = p_station and actor.app_role in
        ('administrateur_caserne','chef_centre','adjoint_chef_centre')) then
    return actor.login;
  end if;
  raise exception 'AGAI_FMPA_FORBIDDEN' using errcode = '42501';
end;
$$;
revoke all on function agai_private.fmpa_write_role(text,text) from public, anon, authenticated;

create function agai_private.fmpa_set_theme(p_year integer,p_month integer,p_theme text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor text; old_row jsonb; new_row jsonb;
begin
  actor := agai_private.fmpa_write_role('plan');
  if p_year not between 2026 and 2100 or p_month not between 1 and 12
    or length(btrim(coalesce(p_theme,''))) not between 1 and 200 then
    raise exception 'AGAI_FMPA_THEME_INVALID' using errcode = '22023';
  end if;
  select to_jsonb(t) into old_row from public.agai_fmpa_themes t
    where program_year=p_year and program_month=p_month for update;
  insert into public.agai_fmpa_themes(program_year,program_month,theme,updated_by)
    values(p_year,p_month,btrim(p_theme),actor)
    on conflict(program_year,program_month) do update set
      theme=excluded.theme,updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(t) into new_row from public.agai_fmpa_themes t
    where program_year=p_year and program_month=p_month;
  insert into agai_private.fmpa_calendar_audit
    (item_kind,item_key,action,actor_login,before_value,after_value)
    values('theme',p_year::text||'-'||lpad(p_month::text,2,'0'),
      'set_theme',actor,old_row,new_row);
  return new_row;
end;
$$;

create function agai_private.fmpa_submit_date(
  p_station text,p_date date,p_program_year integer,p_program_month integer,p_mode text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor text; new_row jsonb;
begin
  if p_mode not in ('request','publish') or p_mode is null
    or p_date is null or p_date < (now() at time zone 'Europe/Paris')::date
    or p_program_year not between 2026 and 2100
    or p_program_month not between 1 and 12
    or not agai_private.fmpa_station_exists(p_station) then
    raise exception 'AGAI_FMPA_DATE_INVALID' using errcode = '22023';
  end if;
  actor := agai_private.fmpa_write_role(
    case when p_mode='request' then 'request' else 'plan' end,p_station);
  insert into public.agai_fmpa_dates
    (caserne_id,session_date,program_year,program_month,status,
      requested_by,decided_by,created_by)
    values(p_station,p_date,p_program_year,p_program_month,
      case when p_mode='request' then 'requested' else 'confirmed' end,
      case when p_mode='request' then actor else null end,
      case when p_mode='publish' then actor else null end,actor)
    returning to_jsonb(agai_fmpa_dates.*) into new_row;
  insert into agai_private.fmpa_calendar_audit
    (item_kind,item_key,action,actor_login,before_value,after_value)
    values('date',new_row->>'id',p_mode,actor,null,new_row);
  return new_row;
end;
$$;

create function agai_private.fmpa_update_date(
  p_id uuid,p_expected_updated_at timestamptz,p_action text,
  p_date date default null,p_program_year integer default null,
  p_program_month integer default null,p_start time without time zone default null,
  p_end time without time zone default null,p_lieu text default null)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare old_row jsonb; new_row jsonb; actor text; station text;
begin
  select d.caserne_id,to_jsonb(d) into station,old_row
    from public.agai_fmpa_dates d where d.id=p_id for update;
  if old_row is null then
    raise exception 'AGAI_FMPA_DATE_NOT_FOUND' using errcode = '22023';
  end if;
  if p_expected_updated_at is null
    or (old_row->>'updated_at')::timestamptz <> p_expected_updated_at then
    raise exception 'AGAI_FMPA_DATE_CHANGED' using errcode = '40001';
  end if;
  if p_action in ('approve','decline') and old_row->>'status'='requested' then
    actor := agai_private.fmpa_write_role('plan');
    update public.agai_fmpa_dates set
      status=case when p_action='approve' then 'confirmed' else 'declined' end,
      decided_by=actor,updated_at=now() where id=p_id;
  elsif p_action='revise' and old_row->>'status'='confirmed' then
    actor := agai_private.fmpa_write_role('plan');
    if p_date is null or p_date < (now() at time zone 'Europe/Paris')::date
      or p_program_year not between 2026 and 2100
      or p_program_month not between 1 and 12 then
      raise exception 'AGAI_FMPA_DATE_INVALID' using errcode = '22023';
    end if;
    update public.agai_fmpa_dates set
      session_date=p_date,program_year=p_program_year,
      program_month=p_program_month,updated_at=now() where id=p_id;
  elsif p_action='hours' and old_row->>'status'='confirmed' then
    actor := agai_private.fmpa_write_role('hours',station);
    if p_start is null or p_end is null or p_end<=p_start
      or length(coalesce(p_lieu,''))>200 then
      raise exception 'AGAI_FMPA_HOURS_INVALID' using errcode = '22023';
    end if;
    update public.agai_fmpa_dates set start_time=p_start,end_time=p_end,
      lieu=btrim(coalesce(p_lieu,'')),hours_by=actor,updated_at=now() where id=p_id;
  else
    raise exception 'AGAI_FMPA_ACTION_INVALID' using errcode = '22023';
  end if;
  select to_jsonb(d) into new_row from public.agai_fmpa_dates d where d.id=p_id;
  insert into agai_private.fmpa_calendar_audit
    (item_kind,item_key,action,actor_login,before_value,after_value)
    values('date',p_id::text,p_action,actor,old_row,new_row);
  return new_row;
end;
$$;

revoke all on function agai_private.fmpa_set_theme(integer,integer,text) from public, anon, authenticated;
revoke all on function agai_private.fmpa_submit_date(text,date,integer,integer,text) from public, anon, authenticated;
revoke all on function agai_private.fmpa_update_date(uuid,timestamptz,text,date,integer,integer,time without time zone,time without time zone,text) from public, anon, authenticated;
grant execute on function agai_private.fmpa_set_theme(integer,integer,text) to authenticated;
grant execute on function agai_private.fmpa_submit_date(text,date,integer,integer,text) to authenticated;
grant execute on function agai_private.fmpa_update_date(uuid,timestamptz,text,date,integer,integer,time without time zone,time without time zone,text) to authenticated;

create function public.agai_fmpa_set_theme(p_year integer,p_month integer,p_theme text)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.fmpa_set_theme(p_year,p_month,p_theme); $$;
create function public.agai_fmpa_submit_date(
  p_station text,p_date date,p_program_year integer,p_program_month integer,p_mode text)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.fmpa_submit_date(p_station,p_date,p_program_year,p_program_month,p_mode); $$;
create function public.agai_fmpa_update_date(
  p_id uuid,p_expected_updated_at timestamptz,p_action text,
  p_date date default null,p_program_year integer default null,
  p_program_month integer default null,p_start time without time zone default null,
  p_end time without time zone default null,p_lieu text default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.fmpa_update_date(p_id,p_expected_updated_at,p_action,
  p_date,p_program_year,p_program_month,p_start,p_end,p_lieu); $$;
revoke all on function public.agai_fmpa_set_theme(integer,integer,text) from public, anon, authenticated;
revoke all on function public.agai_fmpa_submit_date(text,date,integer,integer,text) from public, anon, authenticated;
revoke all on function public.agai_fmpa_update_date(uuid,timestamptz,text,date,integer,integer,time without time zone,time without time zone,text) from public, anon, authenticated;
grant execute on function public.agai_fmpa_set_theme(integer,integer,text) to authenticated;
grant execute on function public.agai_fmpa_submit_date(text,date,integer,integer,text) to authenticated;
grant execute on function public.agai_fmpa_update_date(uuid,timestamptz,text,date,integer,integer,time without time zone,time without time zone,text) to authenticated;

commit;
