-- Le chef de corps peut activer A pour les seuls comptes ordinaires de l'État-Major.
-- Les pouvoirs A/SA expirent après 30 minutes ; le profil reste à 10 minutes.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

create or replace function public.agai_profile_pin_verify(
  p_login text, p_user uuid, p_session uuid, p_mac text, p_scope text
) returns text language plpgsql security invoker set search_path = ''
as $$
declare v_pin agai_private.profile_pins%rowtype;
begin
  if p_scope not in ('profile','admin','superadmin') or p_mac !~ '^[0-9a-f]{64}$'
    or p_session is null or p_user is null then return 'invalid'; end if;
  if not exists(select 1 from public.agai_auth_links l
    join public.agai_identity_credentials c on c.login=l.login
    where l.login=p_login and l.auth_user_id=p_user and c.active
      and (p_scope='profile' or p_scope='admin' and c.app_role in
        ('administrateur_caserne','superadmin','chef_corps') or p_scope='superadmin'
        and c.app_role='superadmin')) then return 'forbidden'; end if;
  select * into v_pin from agai_private.profile_pins where login=p_login for update;
  if not found then return 'setup_required'; end if;
  if v_pin.locked_until>now() then return 'locked'; end if;
  if v_pin.pin_mac<>p_mac then
    update agai_private.profile_pins set failed_attempts=least(failed_attempts+1,5),
      locked_until=case when failed_attempts+1>=5 then now()+interval '15 minutes' else null end
    where login=p_login;
    return 'invalid';
  end if;
  update agai_private.profile_pins set failed_attempts=0,locked_until=null where login=p_login;
  insert into agai_private.profile_pin_grants(login,auth_user_id,session_id,scope,expires_at)
  values(p_login,p_user,p_session,p_scope,
    now()+case when p_scope='profile' then interval '10 minutes' else interval '30 minutes' end)
  on conflict (login,session_id,scope) do update set
    expires_at=excluded.expires_at,auth_user_id=excluded.auth_user_id;
  return 'verified';
end;
$$;

create function agai_private.chef_corps_admin_pin_active()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from agai_private.current_access() a
    join agai_private.profile_pin_grants g on g.login=a.login
    where a.app_role='chef_corps' and a.caserne_id='EMAJ'
      and a.can_login and a.can_operate
      and g.auth_user_id=(select auth.uid())
      and g.session_id=((select auth.jwt())->>'session_id')::uuid
      and g.scope='admin' and g.expires_at>now()
      and exists(select 1 from auth.sessions s where s.id=g.session_id
        and s.user_id=g.auth_user_id)
  );
$$;
revoke all on function agai_private.chef_corps_admin_pin_active() from public,anon;
grant execute on function agai_private.chef_corps_admin_pin_active() to authenticated;

create policy agai_records_emaj_chef_user_insert on public.records
  for insert to authenticated with check (
    caserne='EMAJ' and type='user' and not deleted
    and id='EMAJ__user__'||(data->>'l')
    and coalesce(data->>'appRole','agent')='agent'
    and not (coalesce(data->'rights','[]'::jsonb) ? 'Administration')
    and agai_private.chef_corps_admin_pin_active()
  );
create policy agai_records_emaj_chef_user_update on public.records
  for update to authenticated using (
    caserne='EMAJ' and type='user' and not deleted
    and coalesce(data->>'appRole','agent')='agent'
    and not (coalesce(data->'rights','[]'::jsonb) ? 'Administration')
    and agai_private.chef_corps_admin_pin_active()
  ) with check (
    caserne='EMAJ' and type='user' and not deleted
    and id='EMAJ__user__'||(data->>'l')
    and coalesce(data->>'appRole','agent')='agent'
    and not (coalesce(data->'rights','[]'::jsonb) ? 'Administration')
    and agai_private.chef_corps_admin_pin_active()
  );

create function public.agai_emaj_role_roster()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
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
$$;
revoke all on function public.agai_emaj_role_roster() from public,anon;
grant execute on function public.agai_emaj_role_roster() to authenticated;
commit;
