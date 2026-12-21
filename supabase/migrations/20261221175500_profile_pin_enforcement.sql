-- A appliquer seulement apres deploiement de l'interface et de la fonction
-- avec AGAI_PIN_ENFORCED=true. Les anciens clients perdent les pouvoirs A/SA.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

update agai_private.profile_pin_policy set enforced=true where singleton;

create or replace function agai_private.current_access()
returns table(login text, caserne_id text, app_role text,
  can_login boolean, can_operate boolean)
language sql stable security definer set search_path = ''
as $function$
  with requested as (
    select nullif((coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb
      ->>'x-agai-admin-caserne'),'') as caserne_id
  )
  select c.login,
    case when c.app_role='administrateur_caserne'
           and requested.caserne_id is not null
      then requested.caserne_id else c.caserne_id end,
    case
      when c.app_role='superadmin' and exists (
        select 1 from agai_private.profile_pin_grants g
        where g.login=c.login and g.auth_user_id=(select auth.uid())
          and g.session_id=((select auth.jwt())->>'session_id')::uuid
          and g.scope='superadmin' and g.expires_at>now()
          and exists(select 1 from auth.sessions s where s.id=g.session_id
            and s.user_id=g.auth_user_id)
      ) then 'superadmin'
      when c.app_role in ('administrateur_caserne','superadmin') and exists (
        select 1 from agai_private.profile_pin_grants g
        where g.login=c.login and g.auth_user_id=(select auth.uid())
          and g.session_id=((select auth.jwt())->>'session_id')::uuid
          and g.scope='admin' and g.expires_at>now()
          and exists(select 1 from auth.sessions s where s.id=g.session_id
            and s.user_id=g.auth_user_id)
      ) then 'administrateur_caserne'
      when c.app_role in ('administrateur_caserne','superadmin') then 'agent'
      else c.app_role
    end,
    c.active and not (
      coalesce(s.status,'actif') in
        ('disponibilite','suspension','demission','licenciement','retraite','mutation')
      and s.starts_on <= (now() at time zone 'Europe/Paris')::date
      and (s.ends_on is null or (now() at time zone 'Europe/Paris')::date <= s.ends_on)
    ) as can_login,
    c.active and not (
      coalesce(s.status,'actif') in
        ('arret','disponibilite','suspension','demission','licenciement','retraite','mutation')
      and s.starts_on <= (now() at time zone 'Europe/Paris')::date
      and (s.ends_on is null or (now() at time zone 'Europe/Paris')::date <= s.ends_on)
    ) as can_operate
  from public.agai_auth_links l
  join public.agai_identity_credentials c on c.login=l.login
  left join public.agai_personnel_access s on s.login=c.login
  cross join requested
  where l.auth_user_id=(select auth.uid())
    and l.caserne_id=c.caserne_id and l.app_role=c.app_role
    and (requested.caserne_id is null
      or requested.caserne_id=c.caserne_id
      or c.app_role='superadmin'
      or (c.app_role='administrateur_caserne' and exists (
        select 1 from public.agai_admin_station_grants g
        where g.login=c.login and g.caserne_id=requested.caserne_id and g.active
      )))
  limit 1;
$function$;
commit;
