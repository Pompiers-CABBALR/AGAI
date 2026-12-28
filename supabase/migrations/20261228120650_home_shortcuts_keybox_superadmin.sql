-- Administrateur ou superadmin actif, pour sa propre caserne. Ne remplace aucun code enregistré et ne modifie aucun piquet.
begin;
set local lock_timeout='2s';
set local statement_timeout='30s';
do $agai_keybox_guard$
declare f record;
begin
 select p.prosrc,p.prosecdef,p.proconfig,p.proacl::text as acl,pg_get_userbyid(p.proowner) as owner into f
 from pg_proc p where p.oid=to_regprocedure('agai_private.station_keybox_set(text,text)');
 if not found or md5(f.prosrc) not in ('95fb387c9f7cf925eeeaa08d4af37ab1','1e3ee074358cf00ab2057873170b4d1e')
  or not f.prosecdef or f.proconfig is distinct from array['search_path=""']::text[]
  or f.acl is distinct from '{postgres=X/postgres,authenticated=X/postgres}' or f.owner<>'postgres'
 then raise exception 'AGAI_KEYBOX_FUNCTION_CHANGED';end if;
end;
$agai_keybox_guard$;
CREATE OR REPLACE FUNCTION agai_private.station_keybox_set(p_station text, p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record; sid uuid;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role not in ('administrateur_caserne','superadmin')
    or actor.caserne_id is distinct from p_station
    or not exists(select 1 from public.agai_auth_links link
      where link.auth_user_id=(select auth.uid()) and link.login=actor.login
        and link.caserne_id=p_station)
    or p_station is null
    or not agai_private.fmpa_station_exists(p_station)
    or not exists(select 1 from public.agai_station_options o
      where o.caserne_id=p_station and o.keybox_enabled) then
    raise exception 'AGAI_KEYBOX_ADMIN_REQUIRED' using errcode='42501';
  end if;
  if p_code is null or length(p_code) not between 4 and 32
    or p_code<>btrim(p_code) or p_code ~ '[[:cntrl:]]' then
    raise exception 'AGAI_KEYBOX_CODE_INVALID' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_KEYBOX_'||p_station));
  select secret_id into sid from agai_private.station_keybox
    where caserne_id=p_station for update;
  if sid is null then
    sid:=vault.create_secret(p_code,'agai_keybox_'||p_station,
      'Code d’accès à la boîte à clés AGAI · '||p_station);
    insert into agai_private.station_keybox(caserne_id,secret_id,updated_by)
      values(p_station,sid,actor.login);
  else
    perform vault.update_secret(sid,p_code);
    update agai_private.station_keybox set updated_at=now(),updated_by=actor.login
      where caserne_id=p_station;
  end if;
  insert into agai_private.station_keybox_audit(caserne_id,actor_login,action)
    values(p_station,actor.login,'set');
  return jsonb_build_object('configured',true);
end;
$function$;
commit;
