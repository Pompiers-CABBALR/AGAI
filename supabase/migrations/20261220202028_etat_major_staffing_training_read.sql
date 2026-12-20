-- Lectures minimales pour l'État-Major : totaux de personnel et répertoire
-- des formateurs, sans exposer les fiches utilisateur ni les données médicales.
begin;

create or replace function agai_private.staffing_overview()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor record;
declare today date := (now() at time zone 'Europe/Paris')::date;
declare result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
     or actor.app_role not in ('chef_corps','superadmin') then
    raise exception 'AGAI_STAFFING_READ_FORBIDDEN' using errcode = '42501';
  end if;

  with personnel as (
    select r.caserne as station,
      case when status.starts_on <= today
          and (status.ends_on is null or status.ends_on >= today)
        then coalesce(status.status,'actif') else 'actif' end as situation
    from public.records r
    left join public.agai_personnel_access status
      on status.login = r.data->>'l'
    where r.type = 'user' and not r.deleted and r.caserne ~ '^CIS[0-9]+$'
  ), counts as (
    select station,
      count(*) filter (where situation = 'actif') as actifs,
      count(*) filter (where situation = 'arret') as arrets,
      count(*) filter (where situation = 'disponibilite') as disponibilites,
      count(*) filter (where situation not in ('actif','arret','disponibilite')) as autres
    from personnel group by station
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'caserne_id',station,'actifs',actifs,'arrets',arrets,
    'disponibilites',disponibilites,'autres',autres) order by station),'[]'::jsonb)
  into result from counts;
  return result;
end;
$$;
revoke all on function agai_private.staffing_overview() from public, anon;
grant execute on function agai_private.staffing_overview() to authenticated;

create or replace function public.agai_staffing_overview()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select agai_private.staffing_overview(); $$;
revoke all on function public.agai_staffing_overview() from public, anon;
grant execute on function public.agai_staffing_overview() to authenticated;

create or replace function agai_private.training_roster()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor record;
declare result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login
     or actor.app_role not in ('responsable_formation','chef_corps','superadmin') then
    raise exception 'AGAI_TRAINING_ROSTER_FORBIDDEN' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'caserne_id',r.caserne,'login',r.data->>'l',
    'nom',coalesce(r.data->>'nom',''),
    'prenom',coalesce(r.data->>'prenom',''),
    'grade',coalesce(r.data->>'grade',''),
    'fonctions',r.data->'fonctionsFormateur')
    order by r.caserne,r.data->>'nom',r.data->>'prenom'),'[]'::jsonb)
  into result
  from public.records r
  where r.type = 'user' and not r.deleted and r.caserne ~ '^CIS[0-9]+$'
    and jsonb_array_length(case
      when jsonb_typeof(r.data->'fonctionsFormateur') = 'array'
      then r.data->'fonctionsFormateur' else '[]'::jsonb end) > 0;
  return result;
end;
$$;
revoke all on function agai_private.training_roster() from public, anon;
grant execute on function agai_private.training_roster() to authenticated;

create or replace function public.agai_training_roster()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select agai_private.training_roster(); $$;
revoke all on function public.agai_training_roster() from public, anon;
grant execute on function public.agai_training_roster() to authenticated;

commit;
