-- Étendre le pilote Lapugnoy à tous les week-ends de 2027.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

alter table public.agai_weekend_crews
  drop constraint agai_weekend_crews_service_date_check;
alter table public.agai_weekend_crews
  add constraint agai_weekend_crews_service_date_check
  check (service_date between date '2027-01-01' and date '2027-12-31');

create or replace function agai_private.weekend_save(
  p_date date,p_chief text,p_driver text,p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; team jsonb; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false) then
    raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if p_date not between date '2027-01-01' and date '2027-12-31'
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

commit;
