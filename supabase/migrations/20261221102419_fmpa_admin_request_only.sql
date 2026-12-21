-- La demande d'une date FMPA est réservée à l'administrateur de sa caserne.
-- Le pouvoir A/SA actif est contrôlé par l'interface ; le serveur contrôle le rôle lié.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

create or replace function agai_private.fmpa_write_role(p_action text, p_station text default null)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login or not actor.can_operate then
    raise exception 'AGAI_FMPA_FORBIDDEN' using errcode = '42501';
  end if;
  if p_action = 'plan' and actor.app_role in ('superadmin','responsable_formation')
    or p_action = 'request' and actor.caserne_id = p_station
      and actor.app_role in ('superadmin','administrateur_caserne')
      and exists (select 1 from public.agai_auth_links link
        where link.auth_user_id = (select auth.uid())
          and link.caserne_id = p_station and link.login = actor.login)
    or p_action = 'hours' and (actor.app_role = 'superadmin'
      or actor.caserne_id = p_station and actor.app_role in
        ('administrateur_caserne','chef_centre','adjoint_chef_centre')) then
    return actor.login;
  end if;
  raise exception 'AGAI_FMPA_FORBIDDEN' using errcode = '42501';
end;
$$;
revoke all on function agai_private.fmpa_write_role(text,text) from public, anon, authenticated;
commit;
