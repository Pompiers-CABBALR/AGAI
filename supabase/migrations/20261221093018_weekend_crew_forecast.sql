-- Base du planning prévisionnel des équipages du week-end. Lapugnoy est la première caserne activée.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table public.agai_weekend_crews (
  service_date date primary key,
  caserne_id text not null default 'CIS05' check (caserne_id = 'CIS05'),
  week_key text not null check (week_key ~ '^20[0-9]{6}$'),
  team_id text not null,
  chief_login text not null,
  driver_login text not null,
  revision integer not null default 1 check (revision > 0),
  updated_by text not null,
  updated_at timestamptz not null default now(),
  check (chief_login <> driver_login),
  check (service_date between date '2027-01-01' and date '2027-06-30'),
  check (extract(dow from service_date) in (0,6))
);
alter table public.agai_weekend_crews enable row level security;
revoke all on public.agai_weekend_crews from public, anon, authenticated;
grant select on public.agai_weekend_crews to authenticated;
create policy agai_weekend_crews_read on public.agai_weekend_crews
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (actor.caserne_id = 'CIS05' or actor.app_role = 'superadmin'))
  );

create table public.agai_weekend_requests (
  id uuid primary key default gen_random_uuid(),
  service_date date not null references public.agai_weekend_crews(service_date),
  role_key text not null check (role_key in ('chief','driver')),
  team_id text not null,
  source_login text not null,
  candidate_login text not null,
  expected_revision integer not null,
  reason text not null check (length(btrim(reason)) between 3 and 500),
  status text not null default 'candidate_pending' check (status in
    ('candidate_pending','approval_pending','approved','declined')),
  created_by text not null,
  decided_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_login <> candidate_login)
);
create unique index agai_weekend_one_open_request
  on public.agai_weekend_requests(service_date,role_key)
  where status in ('candidate_pending','approval_pending');
alter table public.agai_weekend_requests enable row level security;
revoke all on public.agai_weekend_requests from public, anon, authenticated;
grant select on public.agai_weekend_requests to authenticated;
create policy agai_weekend_requests_read on public.agai_weekend_requests
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (
        actor.login in (source_login,candidate_login)
        or actor.app_role = 'superadmin'
        or (actor.caserne_id = 'CIS05' and actor.app_role = 'administrateur_caserne')
        or (actor.caserne_id = 'CIS05' and exists (
          select 1 from public.records e
          where e.id = 'CIS05__equipe__' || team_id and not e.deleted
            and e.data->>'resp' = actor.login
        ))
      ))
  );

create table agai_private.weekend_audit (
  id bigint generated always as identity primary key,
  service_date date not null,
  action text not null,
  actor_login text not null,
  before_value jsonb,
  after_value jsonb,
  changed_at timestamptz not null default now()
);
alter table agai_private.weekend_audit enable row level security;
revoke all on agai_private.weekend_audit from public, anon, authenticated;

-- Retourne l'équipe forte et sa composition à la date d'effet de la semaine.
create function agai_private.weekend_team(p_date date)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare wk text; cfg jsonb; team_id text; team_data jsonb; composition jsonb;
begin
  wk := to_char(p_date - ((extract(dow from p_date)::integer + 6) % 7), 'YYYYMMDD');
  select data into cfg from public.records
    where id = 'CIS05__config__main' and type = 'config' and not deleted;
  if cfg is null then return null; end if;
  team_id := case jsonb_typeof(cfg->'planningRotations'->wk)
    when 'array' then cfg->'planningRotations'->wk->>0
    when 'string' then cfg->'planningRotations'->>wk else null end;
  if nullif(team_id,'') is null then return null; end if;
  select data into team_data from public.records
    where id = 'CIS05__equipe__' || team_id and type = 'equipe' and not deleted
      and data->>'caserneId' = 'CIS05';
  if team_data is null then return null; end if;
  select item into composition from jsonb_array_elements(
    case when jsonb_typeof(team_data->'compositionHistory') = 'array'
      then team_data->'compositionHistory' else '[]'::jsonb end) item
    where item->>'effectiveWeek' <= wk
    order by item->>'effectiveWeek' desc limit 1;
  return jsonb_build_object('week_key',wk,'team_id',team_id,
    'team_name',team_data->>'nom',
    'responsible',coalesce(composition->>'resp',team_data->>'resp'),
    'members',coalesce(composition->'membres',team_data->'membres','[]'::jsonb));
end;
$$;
revoke all on function agai_private.weekend_team(date)
  from public, anon, authenticated;

create function agai_private.weekend_user_ok(p_login text,p_chief boolean)
returns boolean language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.records u
    where u.id = 'CIS05__user__' || p_login and u.type = 'user'
      and u.caserne = 'CIS05' and not u.deleted
      and (not p_chief or u.data->>'grade' in
        ('Caporal-chef','Sergent','Sergent-chef','Adjudant','Adjudant-chef',
         'Lieutenant','Capitaine','Commandant','Lieutenant-colonel','Colonel')
        or u.data->'rights' ? 'Chef d''agrès'));
$$;
revoke all on function agai_private.weekend_user_ok(text,boolean)
  from public, anon, authenticated;

create function agai_private.weekend_save(
  p_date date,p_chief text,p_driver text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; team jsonb; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false) then
    raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if p_date not between date '2027-01-01' and date '2027-06-30'
    or extract(dow from p_date) not in (0,6)
    or (now() at time zone 'Europe/Paris') >=
      p_date::timestamp + interval '7 hours' - interval '7 days' then
    raise exception 'AGAI_WEEKEND_LOCKED' using errcode = '22023';
  end if;
  team := agai_private.weekend_team(p_date);
  if team is null then
    raise exception 'AGAI_WEEKEND_NO_STRONG_TEAM' using errcode = '22023';
  end if;
  if not (actor.app_role = 'superadmin'
    or actor.caserne_id = 'CIS05' and (
      actor.app_role = 'administrateur_caserne'
      or actor.login = team->>'responsible')) then
    raise exception 'AGAI_WEEKEND_MANAGER_REQUIRED' using errcode = '42501';
  end if;
  if nullif(p_chief,'') is null or nullif(p_driver,'') is null
    or p_chief = p_driver
    or not (team->'members' ? p_chief and team->'members' ? p_driver)
    or not agai_private.weekend_user_ok(p_chief,true)
    or not agai_private.weekend_user_ok(p_driver,false) then
    raise exception 'AGAI_WEEKEND_CREW_INVALID' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_WEEKEND_' || p_date::text));
  select to_jsonb(c) into previous from public.agai_weekend_crews c
    where c.service_date = p_date for update;
  if coalesce((previous->>'revision')::integer,0) <> coalesce(p_expected_revision,0) then
    raise exception 'AGAI_WEEKEND_STALE' using errcode = '40001';
  end if;
  insert into public.agai_weekend_crews
    (service_date,week_key,team_id,chief_login,driver_login,revision,updated_by)
    values(p_date,team->>'week_key',team->>'team_id',p_chief,p_driver,
      coalesce(p_expected_revision,0)+1,actor.login)
    on conflict(service_date) do update set
      week_key = excluded.week_key,team_id = excluded.team_id,
      chief_login = excluded.chief_login,driver_login = excluded.driver_login,
      revision = excluded.revision,updated_by = excluded.updated_by,updated_at = now();
  select to_jsonb(c) into result from public.agai_weekend_crews c
    where c.service_date = p_date;
  insert into agai_private.weekend_audit
    (service_date,action,actor_login,before_value,after_value)
    values(p_date,'save',actor.login,previous,result);
  return result;
end;
$$;
revoke all on function agai_private.weekend_save(date,text,text,integer)
  from public, anon, authenticated;
grant execute on function agai_private.weekend_save(date,text,text,integer)
  to authenticated;

create function public.agai_weekend_save(
  p_date date,p_chief text,p_driver text,p_expected_revision integer)
returns jsonb language sql security invoker set search_path to ''
as $$ select agai_private.weekend_save(
  p_date,p_chief,p_driver,p_expected_revision); $$;
revoke all on function public.agai_weekend_save(date,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.agai_weekend_save(date,text,text,integer)
  to authenticated;

commit;
