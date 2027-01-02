-- Lecture du répertoire uniquement ; aucune fiche, qualification ou affectation modifiée.
begin;
set local lock_timeout='2s';
set local statement_timeout='30s';
CREATE OR REPLACE FUNCTION agai_private.training_roster()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false)
    or coalesce(actor.app_role,'') not in ('responsable_formation','chef_corps','superadmin') then
    raise exception 'AGAI_TRAINING_ROSTER_FORBIDDEN' using errcode='42501';
  end if;
  with special_profiles as (
    select c.*,case when c.app_role='chef_corps' then g.data else u.data end as profile
    from public.agai_identity_credentials c
    left join lateral (
      select r.data from public.records r
      where r.id=c.caserne_id||'__user__'||c.login
        and r.type='user' and not r.deleted limit 1
    ) u on true
    left join lateral (
      select account.value as data from public.records r
      cross join lateral jsonb_array_elements(case
        when jsonb_typeof(r.data->'GLOBAL_ACCOUNTS')='array'
        then r.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) account
      where r.id='_GLOBAL__global__main' and r.type='global' and not r.deleted
        and account.value->>'l'=c.login and account.value->>'role'='chef_corps'
      limit 1
    ) g on true
    where c.active and c.app_role in ('chef_corps','responsable_formation')
  ), roster as (
    select r.caserne as station,
      coalesce(r.data->>'nom','') as nom,coalesce(r.data->>'prenom','') as prenom,
      coalesce(r.data->>'grade','') as grade,r.data->'fonctionsFormateur' as fonctions,
      null::text as fonction,null::text as caserne_exercice
    from public.records r
    where r.type='user' and not r.deleted and r.caserne ~ '^CIS[0-9]+$'
      and jsonb_array_length(case when jsonb_typeof(r.data->'fonctionsFormateur')='array'
        then r.data->'fonctionsFormateur' else '[]'::jsonb end)>0
      and not exists(select 1 from public.agai_identity_credentials c
        where c.login=r.data->>'l' and c.app_role in ('chef_corps','responsable_formation'))
    union all
    select 'EMAJ'::text,
      coalesce(nullif(profile->>'nom',''),last_name,''),
      coalesce(nullif(profile->>'prenom',''),first_name,''),
      coalesce(profile->>'grade',''),
      case when jsonb_array_length(case
        when jsonb_typeof(profile->'fonctionsFormateur')='array'
        then profile->'fonctionsFormateur' else '[]'::jsonb end)>0
        then profile->'fonctionsFormateur' else jsonb_build_array('Formateur') end,
      case app_role when 'chef_corps' then 'Chef de corps' else 'Responsable formation' end,
      caserne_id
    from special_profiles
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'caserne_id',station,'nom',nom,'prenom',prenom,'grade',grade,
    'fonctions',fonctions,'fonction',fonction,'caserne_exercice',caserne_exercice)
    order by station,nom,prenom),'[]'::jsonb) into result from roster;
  return result;
end;
$function$;
commit;

