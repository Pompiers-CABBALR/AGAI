-- Périodes d'indemnités par caserne. Le registre mensuel garde le mois civil.
create table public.agai_indemnity_periods (
  caserne_id text not null,
  period_month date not null,
  close_on date not null,
  status text not null default 'planned',
  snapshot jsonb,
  updated_at timestamptz not null default now(),
  updated_by text not null,
  validated_at timestamptz,
  validated_by text,
  primary key (caserne_id, period_month),
  constraint indemnity_month_first_day check (period_month = date_trunc('month', period_month)::date),
  constraint indemnity_close_in_month check (close_on >= period_month and close_on < (period_month + interval '1 month')::date),
  constraint indemnity_status_valid check (status in ('planned','validated')),
  constraint indemnity_snapshot_if_validated check (
    (status = 'planned' and snapshot is null and validated_at is null and validated_by is null)
    or (status = 'validated' and jsonb_typeof(snapshot) = 'object' and validated_at is not null and validated_by is not null)
  )
);

alter table public.agai_indemnity_periods enable row level security;
revoke all on public.agai_indemnity_periods from anon, authenticated;
grant select on public.agai_indemnity_periods to authenticated;

create policy agai_indemnity_period_read on public.agai_indemnity_periods
  for select to authenticated using (
    exists (
      select 1 from agai_private.current_access() a
      where a.can_login and (
        a.app_role = 'superadmin'
        or (a.app_role = 'administrateur_caserne'
            and a.caserne_id = agai_indemnity_periods.caserne_id
            and exists (
              select 1 from public.records r
              where r.id = agai_indemnity_periods.caserne_id || '__config__main'
                and r.caserne = agai_indemnity_periods.caserne_id
                and r.type = 'config' and not r.deleted
                and r.data ->> '_indemnitesAdmins' = 'true'
            ))
      )
    )
  );

create table public.agai_indemnity_period_audit (
  id bigint generated always as identity primary key,
  caserne_id text not null,
  period_month date not null,
  action text not null check (action in ('plan','validate')),
  old_close_on date,
  new_close_on date not null,
  actor_login text not null,
  occurred_at timestamptz not null default now()
);
alter table public.agai_indemnity_period_audit enable row level security;
revoke all on public.agai_indemnity_period_audit from anon, authenticated;
grant select on public.agai_indemnity_period_audit to authenticated;
create policy agai_indemnity_audit_superadmin_read on public.agai_indemnity_period_audit
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() a
      where a.can_login and a.app_role = 'superadmin')
  );

create or replace function public.agai_plan_indemnity_period(
  p_caserne_id text, p_period_month date, p_close_on date
) returns public.agai_indemnity_periods
language plpgsql security definer set search_path = ''
as $$
declare
  actor_login text;
  previous_close date;
  saved public.agai_indemnity_periods;
begin
  select a.login into actor_login from agai_private.current_access() a
    where a.can_login and a.app_role = 'superadmin' limit 1;
  if actor_login is null then raise exception 'Accès superadministrateur requis' using errcode = '42501'; end if;
  if p_caserne_id is null or not exists (
    select 1 from public.records r where r.id = p_caserne_id || '__config__main'
      and r.caserne = p_caserne_id and r.type = 'config' and not r.deleted
  ) then raise exception 'Caserne inconnue' using errcode = '22023'; end if;
  if p_period_month is null or p_period_month <> date_trunc('month', p_period_month)::date
     or p_close_on is null or p_close_on < p_period_month
     or p_close_on >= (p_period_month + interval '1 month')::date
  then raise exception 'Date de clôture hors du mois choisi' using errcode = '22023'; end if;
  -- Verrouille les éditions concurrentes et interdit de déplacer la borne d'une période figée.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_caserne_id, 0));
  if exists (select 1 from public.agai_indemnity_periods p
    where p.caserne_id = p_caserne_id and p.period_month = p_period_month
      and p.status = 'validated')
    or exists (select 1 from public.agai_indemnity_periods p
      where p.caserne_id = p_caserne_id
        and p.period_month = (p_period_month + interval '1 month')::date
        and p.status = 'validated')
  then raise exception 'Période déjà figée ou borne utilisée par une période figée' using errcode = '23514'; end if;
  select p.close_on into previous_close from public.agai_indemnity_periods p
    where p.caserne_id = p_caserne_id and p.period_month = p_period_month;
  insert into public.agai_indemnity_periods
    (caserne_id, period_month, close_on, status, snapshot, updated_at, updated_by)
  values (p_caserne_id, p_period_month, p_close_on, 'planned', null, now(), actor_login)
  on conflict (caserne_id, period_month) do update
    set close_on = excluded.close_on, updated_at = now(), updated_by = actor_login
  returning * into saved;
  if previous_close is distinct from p_close_on then
    insert into public.agai_indemnity_period_audit
      (caserne_id, period_month, action, old_close_on, new_close_on, actor_login)
    values (p_caserne_id, p_period_month, 'plan', previous_close, p_close_on, actor_login);
  end if;
  return saved;
end;
$$;

create or replace function public.agai_validate_indemnity_period(
  p_caserne_id text, p_period_month date, p_close_on date, p_snapshot jsonb
) returns public.agai_indemnity_periods
language plpgsql security definer set search_path = ''
as $$
declare
  actor_login text;
  saved public.agai_indemnity_periods;
  previous_close date;
begin
  select a.login into actor_login from agai_private.current_access() a
    where a.can_login and a.app_role = 'superadmin' limit 1;
  if actor_login is null then raise exception 'Accès superadministrateur requis' using errcode = '42501'; end if;
  if p_period_month is null or p_period_month <> date_trunc('month', p_period_month)::date
     or p_close_on is null or p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object'
     or pg_catalog.octet_length(p_snapshot::text) > 2000000
  then raise exception 'Données de validation invalides' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_caserne_id, 0));
  select * into saved from public.agai_indemnity_periods p
    where p.caserne_id = p_caserne_id and p.period_month = p_period_month for update;
  if not found or saved.status <> 'planned' or saved.close_on <> p_close_on
  then raise exception 'Période modifiée ou déjà validée : actualisez avant de valider' using errcode = '23514'; end if;
  if saved.close_on > (now() at time zone 'Europe/Paris')::date
  then raise exception 'La date de clôture n''est pas atteinte' using errcode = '23514'; end if;
  select coalesce(p.close_on, (p_period_month - interval '1 day')::date)
    into previous_close
    from (select 1) q left join public.agai_indemnity_periods p
      on p.caserne_id = p_caserne_id
      and p.period_month = (p_period_month - interval '1 month')::date;
  if p_snapshot ->> 'caserneId' is distinct from p_caserne_id
     or p_snapshot ->> 'month' is distinct from to_char(p_period_month, 'YYYY-MM')
     or p_snapshot ->> 'start' is distinct from to_char(previous_close + 1, 'YYYY-MM-DD')
     or p_snapshot ->> 'end' is distinct from to_char(saved.close_on, 'YYYY-MM-DD')
     or jsonb_typeof(p_snapshot -> 'rows') <> 'array'
  then raise exception 'Le calcul ne correspond pas aux bornes de la période' using errcode = '22023'; end if;
  update public.agai_indemnity_periods p
    set status = 'validated', snapshot = p_snapshot,
        updated_at = now(), updated_by = actor_login,
        validated_at = now(), validated_by = actor_login
    where p.caserne_id = p_caserne_id and p.period_month = p_period_month
    returning * into saved;
  insert into public.agai_indemnity_period_audit
    (caserne_id, period_month, action, old_close_on, new_close_on, actor_login)
  values (p_caserne_id, p_period_month, 'validate', saved.close_on, saved.close_on, actor_login);
  return saved;
end;
$$;

revoke all on function public.agai_plan_indemnity_period(text,date,date) from public, anon;
revoke all on function public.agai_validate_indemnity_period(text,date,date,jsonb) from public, anon;
grant execute on function public.agai_plan_indemnity_period(text,date,date) to authenticated;
grant execute on function public.agai_validate_indemnity_period(text,date,date,jsonb) to authenticated;
