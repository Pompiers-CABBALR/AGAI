-- Retour des annuaires uniquement ; conserve les conflits bornés PT409.
begin;
set local lock_timeout='2s';
set local statement_timeout='30s';
CREATE OR REPLACE FUNCTION public.agai_emaj_role_roster()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
    or actor.app_role not in ('chef_corps','superadmin','responsable_formation') then
    raise exception 'AGAI_EMAJ_ROSTER_FORBIDDEN' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'login',c.login,'firstName',c.first_name,'lastName',c.last_name,
    'stationId',c.caserne_id,'role',c.app_role,
    'fonction2',coalesce(r.data->>'fonction2',''),
    'grade',coalesce(r.data->>'grade',''),
    'fonctions',coalesce(r.data->'fonctionsFormateur','[]'::jsonb))
    order by c.app_role,c.last_name),'[]'::jsonb) into result
  from public.agai_identity_credentials c
  left join lateral (
    select item.data from public.records item
      where item.id=c.caserne_id||'__user__'||c.login
        and item.type='user' and not item.deleted limit 1
  ) r on true
  where c.active and c.app_role in ('chef_corps','responsable_formation');
  return result;
end;
$function$
;
CREATE OR REPLACE FUNCTION agai_private.training_roster()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record;
declare result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
     or actor.app_role not in ('responsable_formation','superadmin') then
    raise exception 'AGAI_TRAINING_ROSTER_FORBIDDEN' using errcode = '42501';
  end if;

  with roster as (
    select r.caserne as station,
      coalesce(r.data->>'nom','') as nom,
      coalesce(r.data->>'prenom','') as prenom,
      coalesce(r.data->>'grade','') as grade,
      r.data->'fonctionsFormateur' as fonctions,
      null::text as fonction,
      null::text as caserne_exercice
    from public.records r
    where r.type = 'user' and not r.deleted and r.caserne ~ '^CIS[0-9]+$'
      and jsonb_array_length(case
        when jsonb_typeof(r.data->'fonctionsFormateur') = 'array'
        then r.data->'fonctionsFormateur' else '[]'::jsonb end) > 0
      and not exists (
        select 1 from public.agai_identity_credentials c
        where c.login = r.data->>'l'
          and c.app_role in ('chef_corps','responsable_formation')
      )
    union all
    select 'EMAJ'::text,
      coalesce(nullif(u.data->>'nom',''),nullif(g.data->>'nom',''),c.last_name,''),
      coalesce(nullif(u.data->>'prenom',''),nullif(g.data->>'prenom',''),c.first_name,''),
      coalesce(nullif(u.data->>'grade',''),nullif(g.data->>'grade',''),''),
      case when jsonb_array_length(case
          when jsonb_typeof(u.data->'fonctionsFormateur') = 'array'
          then u.data->'fonctionsFormateur' else '[]'::jsonb end) > 0
        then u.data->'fonctionsFormateur'
        else jsonb_build_array('Formateur') end,
      case c.app_role when 'chef_corps' then 'Chef de corps'
        else 'Responsable formation' end,
      c.caserne_id
    from public.agai_identity_credentials c
    left join lateral (
      select r.data from public.records r
      where r.type = 'user' and not r.deleted and r.data->>'l' = c.login
      order by (r.caserne = c.caserne_id) desc, r.id limit 1
    ) u on true
    left join lateral (
      select account.value as data
      from public.records r
      cross join lateral jsonb_array_elements(case
        when jsonb_typeof(r.data->'GLOBAL_ACCOUNTS') = 'array'
        then r.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) account
      where r.caserne = '_GLOBAL' and r.type = 'global' and not r.deleted
        and account.value->>'l' = c.login
      limit 1
    ) g on true
    where c.active and c.app_role in ('chef_corps','responsable_formation')
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'caserne_id',station,'nom',nom,'prenom',prenom,'grade',grade,
    'fonctions',fonctions,'fonction',fonction,
    'caserne_exercice',caserne_exercice)
    order by station,nom,prenom),'[]'::jsonb)
  into result from roster;
  return result;
end;
$function$
;
notify pgrst,'reload schema';
commit;
