begin;
set local lock_timeout='2s';
set local statement_timeout='30s';
do $guard$ declare f record;begin
 select prosrc,prosecdef,proconfig,proacl::text as acl,pg_get_userbyid(proowner) as owner into f from pg_proc where oid='agai_private.chef_corps_aggregate_stats(integer)'::regprocedure;
 if md5(f.prosrc) not in ('e711e9363ab3345d432e946cbd1a8445','fb514fb1ac7f931375634431f2ae3b5b') or not f.prosecdef or f.proconfig is distinct from array['search_path=""']::text[] or f.owner<>'postgres' or f.acl is distinct from '{postgres=X/postgres,authenticated=X/postgres}' then raise exception 'AGAI_PILP_STATS_FUNCTION_CHANGED';end if;
 if to_regprocedure('agai_private.pilp_onsite_classification(jsonb)') is not null and (select md5(prosrc) from pg_proc where oid=to_regprocedure('agai_private.pilp_onsite_classification(jsonb)'))<>'11d84d84dfb359dc11fe10b4ff45bd53' then raise exception 'AGAI_PILP_ONSITE_FUNCTION_CHANGED';end if;
 if to_regprocedure('agai_private.guard_pilp_onsite_classification()') is not null and (select md5(prosrc) from pg_proc where oid=to_regprocedure('agai_private.guard_pilp_onsite_classification()'))<>'1a4120da0d9882adf71559eb7a2e7565' then raise exception 'AGAI_PILP_ONSITE_FUNCTION_CHANGED';end if;
 if to_regprocedure('agai_private.reclassify_pilp_onsite(text,text,boolean,bigint,uuid)') is not null and (select md5(prosrc) from pg_proc where oid=to_regprocedure('agai_private.reclassify_pilp_onsite(text,text,boolean,bigint,uuid)'))<>'c860217c28fff9a942e9784c39f55c6d' then raise exception 'AGAI_PILP_ONSITE_FUNCTION_CHANGED';end if;
 if to_regprocedure('public.agai_reclassify_pilp_onsite(text,text,boolean,bigint,uuid)') is not null and (select md5(prosrc) from pg_proc where oid=to_regprocedure('public.agai_reclassify_pilp_onsite(text,text,boolean,bigint,uuid)'))<>'1cdafc9f0937ac601ae36efb39871f46' then raise exception 'AGAI_PILP_ONSITE_FUNCTION_CHANGED';end if;
end;$guard$;
do $empty$ begin if exists(select 1 from agai_private.pilp_onsite_permits) then raise exception 'AGAI_PILP_ONSITE_PERMITS_NOT_EMPTY';end if;end;$empty$;
drop trigger agai_guard_pilp_onsite_classification on public.records;
drop function public.agai_reclassify_pilp_onsite(text,text,boolean,bigint,uuid);
drop function agai_private.reclassify_pilp_onsite(text,text,boolean,bigint,uuid);
drop function agai_private.guard_pilp_onsite_classification();
drop function agai_private.pilp_onsite_classification(jsonb);
drop table agai_private.pilp_onsite_permits;
CREATE OR REPLACE FUNCTION agai_private.chef_corps_aggregate_stats(p_year integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
    or actor.app_role not in ('chef_corps','superadmin') then
    raise exception 'AGAI_CHEF_CORPS_STATS_FORBIDDEN' using errcode='42501';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'AGAI_CHEF_CORPS_STATS_YEAR_INVALID' using errcode='22023';
  end if;
  with source as (
    select r.caserne, r.data,
      agai_private.chef_corps_stat_date(r.data) as date_key
    from public.records r
    where r.type='iv' and not r.deleted and r.caserne ~ '^CIS[0-9]{2,}$'
      and r.data->>'s'='terminee'
      and coalesce(r.data->>'_isPilip','false')<>'true'
      and coalesce(r.data->>'_isRenfort','false')<>'true'
      and coalesce(r.data->>'_refugeAnimalier','false')<>'true'
  ), grouped as (
    select caserne, pg_catalog.substr(date_key,5,2)::integer as month,
      coalesce(data->>'n','') as nature,
      coalesce(data->>'com','') as commune,
      pg_catalog.count(*)::integer as total
    from source where date_key ~ '^20[0-9]{6}'
      and pg_catalog.left(date_key,4)=p_year::text
    group by caserne,pg_catalog.substr(date_key,5,2),data->>'n',data->>'com'
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'caserne_id',caserne,'month',month,'nature',nature,
    'commune',commune,'total',total)
    order by caserne,month,nature,commune),'[]'::jsonb)
  into result from grouped;
  return result;
end;
$function$;
notify pgrst,'reload schema';
commit;
