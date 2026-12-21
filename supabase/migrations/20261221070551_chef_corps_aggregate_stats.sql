-- Le tableau de bord État-Major reçoit des comptages, jamais les fiches.
-- La restriction RLS des fiches complètes sera activée après adoption du client.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create function agai_private.chef_corps_stat_date(p_data jsonb)
returns text language plpgsql stable set search_path = ''
as $$
declare
  inherited text;
  departure text;
  reference_stamp text;
  compact text;
  start_time text;
  start_minutes integer;
  reference_minutes integer;
begin
  inherited := pg_catalog.regexp_replace(coalesce(p_data->>'_departureInheritedDate',''),
    '[^0-9]','','g');
  if inherited ~ '^20[0-9]{6}' then return pg_catalog.left(inherited,8); end if;
  select entry->>'h' into departure
    from pg_catalog.jsonb_array_elements(case
      when pg_catalog.jsonb_typeof(p_data->'tl')='array'
      then p_data->'tl' else '[]'::jsonb end) entry
    where entry->>'s'='en-cours' and entry->>'h' ~ '^20[0-9]{6}'
    limit 1;
  reference_stamp := coalesce(departure,p_data->>'h','');
  if reference_stamp !~ '^20[0-9]{6}' then return ''; end if;
  compact := pg_catalog.left(reference_stamp,8);
  start_time := case when p_data->>'_sdis'='true' and coalesce(p_data->>'_hAcquis','')<>''
    then p_data->>'_hAcquis' else coalesce(nullif(p_data->>'_hDebut',''),
      nullif(p_data->>'_hDebutReelle',''),p_data->>'_hDebutInitiale','') end;
  if start_time !~ '^[0-9]{1,2}:[0-9]{2}$'
    or reference_stamp !~ '^20[0-9]{6}_[0-9]{4}' then return compact; end if;
  start_minutes := pg_catalog.split_part(start_time,':',1)::integer*60
    + pg_catalog.split_part(start_time,':',2)::integer;
  reference_minutes := pg_catalog.substr(reference_stamp,10,2)::integer*60
    + pg_catalog.substr(reference_stamp,12,2)::integer;
  if start_minutes not between 0 and 1439
    or reference_minutes not between 0 and 1439 then return compact; end if;
  if departure is null and reference_minutes-start_minutes>720 then
    return pg_catalog.to_char(pg_catalog.to_date(compact,'YYYYMMDD')+1,'YYYYMMDD');
  elsif start_minutes>reference_minutes
    and reference_minutes+1440-start_minutes<=15 then
    return pg_catalog.to_char(pg_catalog.to_date(compact,'YYYYMMDD')-1,'YYYYMMDD');
  end if;
  return compact;
end;
$$;
revoke all on function agai_private.chef_corps_stat_date(jsonb)
  from public, anon, authenticated;

create function agai_private.chef_corps_aggregate_stats(p_year integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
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
$$;
revoke all on function agai_private.chef_corps_aggregate_stats(integer)
  from public, anon;
grant execute on function agai_private.chef_corps_aggregate_stats(integer)
  to authenticated;

create function public.agai_chef_corps_aggregate_stats(p_year integer)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select agai_private.chef_corps_aggregate_stats(p_year); $$;
revoke all on function public.agai_chef_corps_aggregate_stats(integer)
  from public, anon;
grant execute on function public.agai_chef_corps_aggregate_stats(integer)
  to authenticated;
commit;
