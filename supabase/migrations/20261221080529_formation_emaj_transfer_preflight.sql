-- Diagnostic en lecture seule. La date d'effet d'un éventuel transfert sera
-- celle de son activation, jamais une date reconstruite sur les anciens CR.
-- Ce contrôle ne déplace ni le compte ni les engagements pris à Lapugnoy.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

create function agai_private.formation_emaj_transfer_preflight(p_login text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare
  actor record;
  source_station text;
  day_paris date := (now() at time zone 'Europe/Paris')::date;
  week_floor text;
  historical_operations bigint;
  future_dispos bigint;
  future_piquets bigint;
  future_phone bigint;
  team_refs bigint;
  source_profile boolean;
  destination_profile boolean;
  emaj_configured boolean;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login or not actor.can_operate
    or actor.app_role <> 'superadmin' then
    raise exception 'AGAI_FORMATION_SUPERADMIN_REQUIRED' using errcode = '42501';
  end if;
  if p_login is null or p_login !~ '^[a-z0-9._-]{3,80}$' then
    raise exception 'AGAI_FORMATION_TRANSFER_LOGIN_INVALID' using errcode = '22023';
  end if;
  select c.caserne_id into source_station
    from public.agai_identity_credentials c
    join public.agai_auth_links l on l.login = c.login
      and l.caserne_id = c.caserne_id and l.app_role = c.app_role
    where c.login = p_login and c.active
      and c.app_role = 'responsable_formation'
      and c.caserne_id ~ '^CIS[0-9]{2,}$';
  if source_station is null then
    raise exception 'AGAI_FORMATION_TRANSFER_IDENTITY_INVALID' using errcode = '22023';
  end if;

  week_floor := to_char(day_paris - 6, 'YYYYMMDD');
  select exists (
      select 1 from public.records r
      where r.id = source_station || '__user__' || p_login
        and r.caserne = source_station and r.type = 'user'
        and not r.deleted and r.data->>'l' = p_login
        and r.data->>'responsableFormation' = 'true'),
    exists (
      select 1 from public.records r
      where r.id = 'EMAJ__user__' || p_login and not r.deleted)
    into source_profile, destination_profile;
  select exists (
    select 1 from public.caserne_data d,
      jsonb_array_elements(case when jsonb_typeof(d.data->'CASERNES') = 'array'
        then d.data->'CASERNES' else '[]'::jsonb end) station
    where d.caserne = '_GLOBAL' and station->>'id' = 'EMAJ'
  ) into emaj_configured;
  select count(*) into historical_operations from public.records r
    where r.caserne = source_station and r.type in ('iv','pilp','renfort')
      and not r.deleted and position(p_login in r.data::text) > 0;
  select count(*) into future_dispos from public.records r
    where r.caserne = source_station and r.type = 'dispo'
      and not r.deleted and r.data->>'login' = p_login
      and r.data->>'wk' ~ '^20[0-9]{6}$'
      and r.data->>'wk' >= week_floor;
  select count(*) into future_piquets from public.records r
    cross join lateral jsonb_each(case
      when jsonb_typeof(r.data->'piquets') = 'object'
      then r.data->'piquets' else '{}'::jsonb end) week
    where r.id = source_station || '__config__main' and not r.deleted
      and week.key ~ '^20[0-9]{6}$' and week.key >= week_floor
      and position(p_login in week.value::text) > 0;
  select count(*) into future_phone from public.records r
    where r.caserne = source_station and r.type = 'astrTelDuty'
      and not r.deleted and r.data->>'login' = p_login
      and r.data->>'_deleted' is distinct from 'true'
      and left(r.data->>'end',10) >= day_paris::text;
  select count(*) into team_refs from public.records r
    where r.caserne = source_station and r.type = 'equipe'
      and not r.deleted and position(p_login in r.data::text) > 0;
  return jsonb_build_object(
    'login', p_login, 'source_caserne', source_station,
    'destination_caserne', 'EMAJ', 'effective_on', day_paris,
    'source_profile', source_profile,
    'destination_profile', destination_profile,
    'emaj_configured', emaj_configured,
    'historical_operations', historical_operations,
    'future_dispo_weeks', future_dispos,
    'future_piquet_weeks', future_piquets,
    'future_phone_duties', future_phone,
    'team_references', team_refs,
    'ready_for_direct_transfer', source_profile and not destination_profile
      and emaj_configured and future_dispos = 0 and future_piquets = 0
      and future_phone = 0 and team_refs = 0);
end;
$function$;
revoke all on function agai_private.formation_emaj_transfer_preflight(text)
  from public, anon, authenticated;
grant execute on function agai_private.formation_emaj_transfer_preflight(text)
  to authenticated;

create function public.agai_formation_emaj_transfer_preflight(p_login text)
returns jsonb language sql stable security invoker set search_path = ''
as $function$
  select agai_private.formation_emaj_transfer_preflight(p_login);
$function$;
revoke all on function public.agai_formation_emaj_transfer_preflight(text)
  from public, anon, authenticated;
grant execute on function public.agai_formation_emaj_transfer_preflight(text)
  to authenticated;
commit;
