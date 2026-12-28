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
create table if not exists agai_private.pilp_onsite_permits(
 transaction_id bigint not null,record_id text not null,actor_login text not null,
 classification jsonb not null,primary key(transaction_id,record_id)
);
alter table agai_private.pilp_onsite_permits enable row level security;
revoke all on agai_private.pilp_onsite_permits from public,anon,authenticated;

create or replace function agai_private.pilp_onsite_classification(p_data jsonb)
returns jsonb language sql immutable set search_path=''
as $onsite_signature$
 select jsonb_build_array(
   case when p_data->>'n' ~* '[—–-][[:space:]]*PILP[[:space:]]*$' then p_data->'n' end,
   p_data->'_pilpSurPlace',p_data->'_pilpTireur',p_data->'_pilpSurPlaceBy',
   p_data->'_pilpSurPlaceAt',p_data->'_pilpSurPlaceAction',
   (select coalesce(jsonb_agg(x.entry order by x.ordinal),'[]'::jsonb)
     from jsonb_array_elements(case when jsonb_typeof(p_data->'tl')='array' then p_data->'tl' else '[]'::jsonb end)
       with ordinality as x(entry,ordinal)
     where x.entry->>'pilpOnsiteAction'=p_data->>'_pilpSurPlaceAction'));
$onsite_signature$;
revoke all on function agai_private.pilp_onsite_classification(jsonb) from public,anon,authenticated;

create or replace function agai_private.guard_pilp_onsite_classification()
returns trigger language plpgsql security definer set search_path=''
as $onsite_guard$
declare previous jsonb; incoming jsonb; previous_data jsonb; actor record;
begin
 if new.type<>'iv' or auth.role() is distinct from 'authenticated' then return new;end if;
 if tg_op='UPDATE' then previous_data:=old.data;
 else select r.data into previous_data from public.records r where r.id=new.id and r.type='iv';end if;
 -- INSERT ... ON CONFLICT passe d'abord dans BEFORE INSERT : comparer aussi
 -- la fiche existante pour permettre une synchronisation sans reclassement.
 previous:=agai_private.pilp_onsite_classification(coalesce(previous_data,'{}'::jsonb));
 incoming:=agai_private.pilp_onsite_classification(new.data);
 if previous is not distinct from incoming then return new;end if;
 select * into actor from agai_private.current_access();
 if not found or not exists(select 1 from agai_private.pilp_onsite_permits p
   where p.transaction_id=pg_catalog.txid_current() and p.record_id=new.id
    and p.actor_login=actor.login and p.classification=incoming) then
   raise exception 'AGAI_PILP_ONSITE_REQUIRES_RPC' using errcode='42501';
 end if;
 return new;
end;
$onsite_guard$;
revoke all on function agai_private.guard_pilp_onsite_classification() from public,anon,authenticated;
drop trigger if exists agai_guard_pilp_onsite_classification on public.records;
create trigger agai_guard_pilp_onsite_classification before insert or update on public.records
 for each row execute function agai_private.guard_pilp_onsite_classification();

create or replace function agai_private.reclassify_pilp_onsite(
 p_record_id text,p_shooter text,p_equipment_available boolean,p_expected_revision bigint,p_action_key uuid
) returns jsonb language plpgsql security definer set search_path=''
as $onsite_rpc$
declare actor record; target public.records%rowtype; next_data jsonb; result jsonb;
 day_local date:=(now() at time zone 'Europe/Paris')::date;
begin
 if auth.role() is distinct from 'authenticated' or auth.uid() is null then
  raise exception 'AGAI_AUTH_REQUIRED' using errcode='42501';end if;
 select * into actor from agai_private.current_access();
 if not found or not coalesce(actor.can_login and actor.can_operate,false) then
  raise exception 'AGAI_PILP_ONSITE_FORBIDDEN' using errcode='42501';end if;
 if p_record_id is null or length(p_record_id)>180 or p_shooter is null
  or length(p_shooter) not between 1 and 120 or p_equipment_available is distinct from true
  or p_expected_revision is null or p_expected_revision<0 or p_action_key is null then
  raise exception 'AGAI_PILP_ONSITE_INVALID' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('agai-record:'||p_record_id));
 select * into target from public.records where id=p_record_id and type='iv' and not deleted for update;
 if not found or target.caserne is distinct from actor.caserne_id
  or not exists(select 1 from public.agai_auth_links a where a.auth_user_id=auth.uid()
    and a.login=actor.login and a.caserne_id=target.caserne) then
  raise exception 'AGAI_PILP_ONSITE_FORBIDDEN' using errcode='42501';end if;
 if actor.app_role not in ('administrateur_caserne','superadmin') and (
   actor.login is distinct from target.data->>'agr' and actor.login is distinct from target.data->>'_agr2'
   or not exists(select 1 from public.records u where u.id=target.caserne||'__user__'||actor.login
     and u.type='user' and not u.deleted and jsonb_typeof(u.data->'rights')='array'
     and (u.data->'rights') ? 'Chef d''agrès')) then
  raise exception 'AGAI_PILP_ONSITE_FORBIDDEN' using errcode='42501';end if;
 if target.data->>'_pilpSurPlaceAction'=p_action_key::text
   and target.data->>'_pilpSurPlaceBy'=actor.login and target.data->>'_pilpTireur'=p_shooter then
  return jsonb_build_object('ok',true,'id',target.id,'data',target.data,'replayed',true);
 end if;
 if target.data->>'s' is distinct from 'en-cours' or target.data->>'_crValide'='true'
   or target.data->>'_isPilip'='true' or target.data->>'_isRenfort'='true'
   or target.data->>'_sdis'='true' or target.data->>'_lienPilp'='true'
   or nullif(target.data->>'_pilpId','') is not null or target.data->>'_pilpSurPlace'='true'
   or nullif(target.data->>'_lienPilpSourceId','') is not null then
  raise exception 'AGAI_PILP_ONSITE_STATE' using errcode='22023';end if;
 if coalesce(nullif(target.data->>'_serverRevision','')::bigint,0)<>p_expected_revision then
  raise exception 'AGAI_PILP_ONSITE_CHANGED' using errcode='PT409';end if;
 if not (p_shooter=coalesce(target.data->>'agr','') or p_shooter=coalesce(target.data->>'_agr2','')
   or exists(select 1 from jsonb_array_elements(
      (case when jsonb_typeof(target.data->'_equipage1')='array' then target.data->'_equipage1' else '[]'::jsonb end)
      ||(case when jsonb_typeof(target.data->'_equipage2')='array' then target.data->'_equipage2' else '[]'::jsonb end)) m
     where m->>'login'=p_shooter and coalesce(m->>'hRetour','')='' and coalesce(m->>'hFin','')=''))
   or not exists(select 1 from public.records u where u.id=target.caserne||'__user__'||p_shooter
    and u.type='user' and not u.deleted and jsonb_typeof(u.data->'rights')='array'
    and (u.data->'rights') ? 'Tireur PILP')
   or not coalesce(public.agai_personnel_can_operate(p_shooter,day_local),false) then
  raise exception 'AGAI_PILP_ONSITE_SHOOTER_REQUIRED' using errcode='42501';end if;
 next_data:=target.data||jsonb_build_object('n','Nid de frelons asiatiques — PILP',
   '_pilpSurPlace',true,'_pilpTireur',p_shooter,'_pilpSurPlaceBy',actor.login,
   '_pilpSurPlaceAt',to_char(now() at time zone 'Europe/Paris','YYYYMMDD_HH24MI'),
   '_pilpSurPlaceAction',p_action_key::text,
   'tl',(case when jsonb_typeof(target.data->'tl')='array' then target.data->'tl' else '[]'::jsonb end)
    ||jsonb_build_array(jsonb_build_object('s','reclasse','who',actor.login,'pilpOnsiteAction',p_action_key::text,
      'h',to_char(now() at time zone 'Europe/Paris','YYYYMMDD_HH24MI'),
      'note',coalesce(target.data->>'n','')||' → Nid de frelons asiatiques — PILP ; tireur de l’équipage : '
       ||p_shooter||' ; matériel PILP déclaré disponible')));
 insert into agai_private.pilp_onsite_permits values(pg_catalog.txid_current(),target.id,actor.login,
   agai_private.pilp_onsite_classification(next_data));
 result:=public.agai_atomic_upsert_record(target.id,target.caserne,'iv',next_data,false,actor.login,
   coalesce(nullif(target.data->>'_statusRevision','')::bigint,0),p_expected_revision,
   '','pilp-onsite','pilp-onsite:'||p_action_key::text);
 delete from agai_private.pilp_onsite_permits where transaction_id=pg_catalog.txid_current() and record_id=target.id;
 return result;
end;
$onsite_rpc$;
revoke all on function agai_private.reclassify_pilp_onsite(text,text,boolean,bigint,uuid) from public,anon;
grant execute on function agai_private.reclassify_pilp_onsite(text,text,boolean,bigint,uuid) to authenticated;

create or replace function public.agai_reclassify_pilp_onsite(
 p_record_id text,p_shooter text,p_equipment_available boolean,p_expected_revision bigint,p_action_key uuid
) returns jsonb language sql security invoker set search_path=''
as $onsite_public$ select agai_private.reclassify_pilp_onsite($1,$2,$3,$4,$5); $onsite_public$;
revoke all on function public.agai_reclassify_pilp_onsite(text,text,boolean,bigint,uuid) from public,anon;
grant execute on function public.agai_reclassify_pilp_onsite(text,text,boolean,bigint,uuid) to authenticated;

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
    select distinct on(r.caserne,coalesce(nullif(r.data->>'id',''),r.id)) r.caserne,
      r.data||jsonb_build_object('n',case when r.type='pilp' or r.data->>'_pilpSurPlace'='true'
        or r.data->>'n' ~* '[—–-][[:space:]]*PILP[[:space:]]*$' then 'Nid de frelons asiatiques — PILP'
        else coalesce(r.data->>'n','') end) as data,
      agai_private.chef_corps_stat_date(r.data) as date_key
    from public.records r
    where r.type in ('iv','pilp') and not r.deleted and r.caserne ~ '^CIS[0-9]{2,}$'
      and r.data->>'s'='terminee'
      and (r.type='pilp' or coalesce(r.data->>'_isPilip','false')<>'true')
      and coalesce(r.data->>'_lienPilpSourceId','')=''
      and coalesce(r.data->>'_isRenfort','false')<>'true'
      and coalesce(r.data->>'_refugeAnimalier','false')<>'true'
    order by r.caserne,coalesce(nullif(r.data->>'id',''),r.id),case when r.type='pilp' then 0 else 1 end,r.id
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
