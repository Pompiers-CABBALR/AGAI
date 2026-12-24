-- Le chef de corps est enregistré dans le compte global, pas dans une fiche user.
-- Les annuaires doivent relire cette même source après l'édition.
begin;
set local lock_timeout='2s';
set local statement_timeout='30s';

create or replace function public.agai_emaj_role_roster()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
    or actor.app_role not in ('chef_corps','superadmin','responsable_formation') then
    raise exception 'AGAI_EMAJ_ROSTER_FORBIDDEN' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'login',c.login,'firstName',c.first_name,'lastName',c.last_name,
    'stationId',c.caserne_id,'role',c.app_role,
    'fonction2',coalesce(r.data->>'fonction2',''),
    'grade',coalesce(r.data->>'grade',''),
    'fonctions',coalesce(r.data->'fonctionsFormateur','[]'::jsonb))
    order by c.app_role,c.last_name),'[]'::jsonb) into result
  from public.agai_identity_credentials c
  left join lateral (
    select entry.value as data
      from public.records item
      cross join lateral jsonb_array_elements(case
        when jsonb_typeof(item.data->'GLOBAL_ACCOUNTS')='array'
        then item.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) entry
      where c.app_role='chef_corps' and item.id='_GLOBAL__global__main'
        and item.type='global' and not item.deleted
        and entry.value->>'l'=c.login and entry.value->>'role'='chef_corps'
    union all
    select item.data from public.records item
      where c.app_role='responsable_formation'
        and item.id=c.caserne_id||'__user__'||c.login
        and item.type='user' and not item.deleted
    limit 1
  ) r on true
  where c.active and c.app_role in ('chef_corps','responsable_formation');
  return result;
end;
$$;
revoke all on function public.agai_emaj_role_roster() from public,anon;
grant execute on function public.agai_emaj_role_roster() to authenticated;

create or replace function agai_private.training_roster()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
    or actor.app_role not in ('responsable_formation','superadmin') then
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
$$;
revoke all on function agai_private.training_roster() from public,anon;
grant execute on function agai_private.training_roster() to authenticated;

-- Un conflit métier doit finir par un HTTP 409, sans relance automatique.
-- Même correctif que celui déjà validé sur le planning du week-end.
do $$
declare source text;
begin
  source:=pg_get_functiondef('agai_private.emaj_profile_update(text,text,jsonb,text,jsonb)'::regprocedure);
  if (select md5(p.prosrc) from pg_proc p
    where p.oid='agai_private.emaj_profile_update(text,text,jsonb,text,jsonb)'::regprocedure)
      <>'d887c95852e3c5d4d4ebd6f77dee565b' then
    raise exception 'AGAI_EMAJ_PROFILE_SOURCE_CHANGED';
  end if;
  if (length(source)-length(replace(source,'''40001''','')))/length('''40001''')<>1 then
    raise exception 'AGAI_EMAJ_PROFILE_CONFLICT_COUNT_CHANGED';
  end if;
  execute replace(source,'''40001''','''PT409''');
end;
$$;

notify pgrst,'reload schema';
commit;
