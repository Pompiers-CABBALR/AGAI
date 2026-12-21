-- Le code personnel est verifie par la fonction serveur, jamais par le navigateur.
-- Les droits eleves sont lies a une session Auth et expirent rapidement.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

create table agai_private.profile_pins (
  login text primary key references public.agai_identity_credentials(login) on delete cascade,
  pin_mac text not null,
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 5),
  locked_until timestamptz,
  changed_at timestamptz not null default now()
);
alter table agai_private.profile_pins enable row level security;
revoke all on agai_private.profile_pins from public, anon, authenticated;
grant select,insert,update,delete on agai_private.profile_pins to service_role;

create table agai_private.profile_pin_grants (
  login text not null references public.agai_identity_credentials(login) on delete cascade,
  auth_user_id uuid not null,
  session_id uuid not null,
  scope text not null check (scope in ('profile','admin','superadmin')),
  expires_at timestamptz not null,
  primary key (login, session_id, scope)
);
create index profile_pin_grants_expiry_idx on agai_private.profile_pin_grants(expires_at);
alter table agai_private.profile_pin_grants enable row level security;
revoke all on agai_private.profile_pin_grants from public, anon, authenticated;
grant select,insert,update,delete on agai_private.profile_pin_grants to service_role;

create table agai_private.profile_pin_audit (
  id bigint generated always as identity primary key,
  login text not null,
  actor_login text not null,
  action text not null check (action in ('create','change','reset')),
  recorded_at timestamptz not null default now()
);
alter table agai_private.profile_pin_audit enable row level security;
revoke all on agai_private.profile_pin_audit from public, anon, authenticated;
grant select,insert on agai_private.profile_pin_audit to service_role;
grant usage,select on sequence agai_private.profile_pin_audit_id_seq to service_role;
grant usage on schema agai_private to service_role;

create table agai_private.profile_pin_policy (
  singleton boolean primary key default true check (singleton),
  enforced boolean not null default false
);
insert into agai_private.profile_pin_policy(singleton,enforced) values(true,false);
alter table agai_private.profile_pin_policy enable row level security;
revoke all on agai_private.profile_pin_policy from public,anon,authenticated;
grant select on agai_private.profile_pin_policy to service_role;

create function public.agai_profile_pin_enforced()
returns boolean language sql stable security invoker set search_path = ''
as $$ select coalesce((select enforced from agai_private.profile_pin_policy where singleton),false) $$;
revoke execute on function public.agai_profile_pin_enforced() from public,anon,authenticated;
grant execute on function public.agai_profile_pin_enforced() to service_role;

create function public.agai_profile_pin_state(p_login text, p_user uuid, p_session uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'configured',exists(select 1 from agai_private.profile_pins p where p.login=p_login),
    'profile',exists(select 1 from agai_private.profile_pin_grants g
      where g.login=p_login and g.auth_user_id=p_user and g.session_id=p_session
        and g.scope='profile' and g.expires_at>now()),
    'admin',exists(select 1 from agai_private.profile_pin_grants g
      where g.login=p_login and g.auth_user_id=p_user and g.session_id=p_session
        and g.scope='admin' and g.expires_at>now()),
    'superadmin',exists(select 1 from agai_private.profile_pin_grants g
      where g.login=p_login and g.auth_user_id=p_user and g.session_id=p_session
        and g.scope='superadmin' and g.expires_at>now())
  );
$$;

create function public.agai_profile_pin_verify(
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
        ('administrateur_caserne','superadmin') or p_scope='superadmin'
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
  values(p_login,p_user,p_session,p_scope,now()+interval '10 minutes')
  on conflict (login,session_id,scope) do update set
    expires_at=excluded.expires_at,auth_user_id=excluded.auth_user_id;
  return 'verified';
end;
$$;

create function public.agai_profile_pin_set(
  p_login text, p_user uuid, p_session uuid, p_mac text
) returns text language plpgsql security invoker set search_path = ''
as $$
declare v_existing boolean;
begin
  if p_mac !~ '^[0-9a-f]{64}$' or p_user is null or p_session is null
    then return 'invalid'; end if;
  if not exists(select 1 from public.agai_auth_links l where l.login=p_login
    and l.auth_user_id=p_user) then return 'forbidden'; end if;
  select exists(select 1 from agai_private.profile_pins where login=p_login) into v_existing;
  if v_existing and not exists(select 1 from agai_private.profile_pin_grants g
    where g.login=p_login and g.auth_user_id=p_user and g.session_id=p_session
      and g.scope='profile' and g.expires_at>now()) then return 'verification_required'; end if;
  insert into agai_private.profile_pins(login,pin_mac)
    values(p_login,p_mac)
  on conflict (login) do update set pin_mac=excluded.pin_mac,changed_at=now(),
    failed_attempts=0,locked_until=null;
  delete from agai_private.profile_pin_grants where login=p_login;
  insert into agai_private.profile_pin_audit(login,actor_login,action)
    values(p_login,p_login,case when v_existing then 'change' else 'create' end);
  return 'set';
end;
$$;

create function public.agai_profile_pin_reset(
  p_actor text, p_actor_user uuid, p_session uuid, p_target text
) returns text language plpgsql security invoker set search_path = ''
as $$
declare v_actor public.agai_identity_credentials%rowtype;
  v_target public.agai_identity_credentials%rowtype;
begin
  select * into v_actor from public.agai_identity_credentials where login=p_actor and active;
  select * into v_target from public.agai_identity_credentials where login=p_target and active;
  if not found or p_actor=p_target or v_actor.login is null then return 'forbidden'; end if;
  if not exists(select 1 from public.agai_auth_links l
    where l.login=p_actor and l.auth_user_id=p_actor_user)
    then return 'forbidden'; end if;
  if not (v_actor.app_role='superadmin' and exists(
      select 1 from agai_private.profile_pin_grants g where g.login=p_actor
        and g.auth_user_id=p_actor_user and g.session_id=p_session
        and g.scope='superadmin' and g.expires_at>now())
    or v_actor.app_role='administrateur_caserne'
      and v_actor.caserne_id=v_target.caserne_id
      and v_target.app_role not in ('superadmin','administrateur_caserne','chef_corps')
      and exists(select 1 from agai_private.profile_pin_grants g where g.login=p_actor
        and g.auth_user_id=p_actor_user and g.session_id=p_session
        and g.scope='admin' and g.expires_at>now()))
    then return 'forbidden'; end if;
  delete from agai_private.profile_pins where login=p_target;
  delete from agai_private.profile_pin_grants where login=p_target;
  insert into agai_private.profile_pin_audit(login,actor_login,action)
    values(p_target,p_actor,'reset');
  return 'reset';
end;
$$;

create function public.agai_profile_pin_revoke(
  p_login text, p_user uuid, p_session uuid, p_scope text
) returns void language sql security invoker set search_path = ''
as $$
  delete from agai_private.profile_pin_grants where login=p_login
    and auth_user_id=p_user and session_id=p_session and scope=p_scope;
$$;

revoke execute on function public.agai_profile_pin_state(text,uuid,uuid) from public,anon,authenticated;
revoke execute on function public.agai_profile_pin_verify(text,uuid,uuid,text,text) from public,anon,authenticated;
revoke execute on function public.agai_profile_pin_set(text,uuid,uuid,text) from public,anon,authenticated;
revoke execute on function public.agai_profile_pin_reset(text,uuid,uuid,text) from public,anon,authenticated;
revoke execute on function public.agai_profile_pin_revoke(text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.agai_profile_pin_state(text,uuid,uuid) to service_role;
grant execute on function public.agai_profile_pin_verify(text,uuid,uuid,text,text) to service_role;
grant execute on function public.agai_profile_pin_set(text,uuid,uuid,text) to service_role;
grant execute on function public.agai_profile_pin_reset(text,uuid,uuid,text) to service_role;
grant execute on function public.agai_profile_pin_revoke(text,uuid,uuid,text) to service_role;

commit;
