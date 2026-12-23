-- Années du prévisionnel saisi par les responsables d'équipe.
-- Même caserne, habilitations, équipages partiels, révisions et verrou J-7.
-- Toute date antérieure au jour courant à Paris est en lecture seule.
-- Aucune donnée existante réécrite, aucun droit client ajouté.
begin;
set local lock_timeout='2s';
set local statement_timeout='60s';
lock table public.agai_weekend_crews,public.agai_weekend_requests in access exclusive mode;
do $preflight$
begin
  if not exists(select 1 from pg_proc where
    oid=to_regprocedure('public.agai_weekend_save_station(text,date,text,text,integer)')
    and md5(replace(prosrc,chr(13),'')) in ('de4a795305434a632685e5a692b66f32','60cf1bde48fe75c3862a08b1fc4c8482')
    and prosecdef and proconfig=array['search_path=""']::text[])
    or not (select relrowsecurity from pg_class where oid='public.agai_weekend_crews'::regclass)
    or not has_function_privilege('authenticated','public.agai_weekend_save_station(text,date,text,text,integer)','execute')
    or has_function_privilege('anon','public.agai_weekend_save_station(text,date,text,text,integer)','execute') then
    raise exception 'AGAI_WEEKEND_YEAR_BASELINE_CHANGED';
  end if;
  if not exists(select 1 from pg_constraint where
    conrelid='public.agai_weekend_crews'::regclass and conname='agai_weekend_crews_service_date_check'
    and pg_get_constraintdef(oid) in (
      'CHECK (((service_date >= ''2027-01-01''::date) AND (service_date <= ''2027-12-31''::date)))',
      'CHECK (((service_date >= ''2026-01-01''::date) AND (service_date <= ''2099-12-31''::date)))')) then
    raise exception 'AGAI_WEEKEND_YEAR_CONSTRAINT_CHANGED';
  end if;
end;
$preflight$;
alter table public.agai_weekend_crews
  drop constraint agai_weekend_crews_service_date_check;
alter table public.agai_weekend_crews
  add constraint agai_weekend_crews_service_date_check
  check (service_date between date '2026-01-01' and date '2099-12-31');

CREATE OR REPLACE FUNCTION public.agai_weekend_save_station(p_station text, p_date date, p_chief text, p_driver text, p_expected_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record; team jsonb; previous jsonb; result jsonb; hour integer;
  v_chief text:=nullif(btrim(p_chief),'');
  v_driver text:=nullif(btrim(p_driver),'');
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    then raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode='42501'; end if;
  if not agai_private.weekend_enabled(p_station)
    then raise exception 'AGAI_WEEKEND_DISABLED' using errcode='42501'; end if;
  hour:=agai_private.weekend_start_hour(p_station,p_date);
  if p_date is null or p_date not between date '2026-01-01' and date '2099-12-31'
    or extract(dow from p_date) not in (0,6)
    or (now() at time zone 'Europe/Paris')>=p_date::timestamp
      +hour*interval '1 hour'-interval '7 days'
  then raise exception 'AGAI_WEEKEND_LOCKED' using errcode='22023'; end if;
  team:=agai_private.weekend_team(p_station,p_date);
  if team is null then raise exception 'AGAI_WEEKEND_NO_STRONG_TEAM' using errcode='22023'; end if;
  if not (actor.app_role='superadmin' or actor.caserne_id=p_station and
    (actor.app_role='administrateur_caserne' or actor.login=team->>'responsible'))
  then raise exception 'AGAI_WEEKEND_MANAGER_REQUIRED' using errcode='42501'; end if;
  if (v_chief is null and v_driver is null)
    or (v_chief is not null and v_chief=v_driver)
    or (v_chief is not null and (
      not (team->'members' ? v_chief)
      or not agai_private.weekend_user_ok(p_station,v_chief,true)))
    or (v_driver is not null and (
      not (team->'members' ? v_driver)
      or not agai_private.weekend_user_ok(p_station,v_driver,false)))
  then raise exception 'AGAI_WEEKEND_CREW_INVALID' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(
    'AGAI_WEEKEND_'||p_station||'_'||p_date::text));
  select to_jsonb(c) into previous from public.agai_weekend_crews c
    where c.caserne_id=p_station and c.service_date=p_date for update;
  if coalesce((previous->>'revision')::integer,0)<>coalesce(p_expected_revision,0)
    then raise exception 'AGAI_WEEKEND_STALE' using errcode='40001'; end if;
  insert into public.agai_weekend_crews
    (caserne_id,service_date,week_key,team_id,chief_login,driver_login,revision,updated_by)
    values(p_station,p_date,team->>'week_key',team->>'team_id',v_chief,v_driver,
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
$function$;

create or replace function agai_private.weekend_block_past_changes()
returns trigger language plpgsql set search_path to ''
as $function$
declare today date:=(now() at time zone 'Europe/Paris')::date;
begin
  -- Aucune exception administrateur : une date passée reste consultable uniquement.
  -- Contrôler aussi OLD empêche de déplacer une fiche passée vers une date future.
  if tg_op in ('UPDATE','DELETE') then
    if old.service_date<today then
      raise exception 'AGAI_WEEKEND_PAST_DATE_READ_ONLY' using errcode='22023';
    end if;
  end if;
  if tg_op in ('INSERT','UPDATE') then
    if new.service_date<today then
      raise exception 'AGAI_WEEKEND_PAST_DATE_READ_ONLY' using errcode='22023';
    end if;
    return new;
  end if;
  return old;
end;
$function$;
revoke all on function agai_private.weekend_block_past_changes() from public,anon,authenticated;
drop trigger if exists agai_weekend_no_past_changes on public.agai_weekend_crews;
create trigger agai_weekend_no_past_changes before insert or update or delete
  on public.agai_weekend_crews for each row
  execute function agai_private.weekend_block_past_changes();
drop trigger if exists agai_weekend_no_past_changes on public.agai_weekend_requests;
create trigger agai_weekend_no_past_changes before insert or update or delete
  on public.agai_weekend_requests for each row
  execute function agai_private.weekend_block_past_changes();

notify pgrst,'reload schema';
commit;
