-- Le code n'est jamais stocké dans records ni dans le navigateur : Vault uniquement.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table agai_private.station_keybox (
  caserne_id text primary key check (caserne_id ~ '^CIS[0-9]{2,}$'),
  secret_id uuid not null unique,
  updated_at timestamptz not null default now(),
  updated_by text not null
);
alter table agai_private.station_keybox enable row level security;
revoke all on agai_private.station_keybox from public,anon,authenticated;

create table agai_private.station_keybox_audit (
  id bigint generated always as identity primary key,
  caserne_id text not null,
  actor_login text not null,
  action text not null check (action in ('set','read')),
  happened_at timestamptz not null default now()
);
alter table agai_private.station_keybox_audit enable row level security;
revoke all on agai_private.station_keybox_audit from public,anon,authenticated;

create function agai_private.station_keybox_set(p_station text,p_code text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; sid uuid;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or not (actor.app_role='superadmin' or
      actor.app_role='administrateur_caserne' and actor.caserne_id=p_station
        and exists(select 1 from public.agai_auth_links link
          where link.auth_user_id=(select auth.uid()) and link.login=actor.login
            and link.caserne_id=p_station))
    or p_station is null
    or not agai_private.fmpa_station_exists(p_station)
    or not exists(select 1 from public.agai_station_options o
      where o.caserne_id=p_station and o.keybox_enabled) then
    raise exception 'AGAI_KEYBOX_ADMIN_REQUIRED' using errcode='42501';
  end if;
  if p_code is null or length(p_code) not between 4 and 32
    or p_code<>btrim(p_code) or p_code ~ '[[:cntrl:]]' then
    raise exception 'AGAI_KEYBOX_CODE_INVALID' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_KEYBOX_'||p_station));
  select secret_id into sid from agai_private.station_keybox
    where caserne_id=p_station for update;
  if sid is null then
    sid:=vault.create_secret(p_code,'agai_keybox_'||p_station,
      'Code d’accès à la boîte à clés AGAI · '||p_station);
    insert into agai_private.station_keybox(caserne_id,secret_id,updated_by)
      values(p_station,sid,actor.login);
  else
    perform vault.update_secret(sid,p_code);
    update agai_private.station_keybox set updated_at=now(),updated_by=actor.login
      where caserne_id=p_station;
  end if;
  insert into agai_private.station_keybox_audit(caserne_id,actor_login,action)
    values(p_station,actor.login,'set');
  return jsonb_build_object('configured',true);
end;
$$;
revoke all on function agai_private.station_keybox_set(text,text)
  from public,anon,authenticated;
grant execute on function agai_private.station_keybox_set(text,text)
  to authenticated;
create function public.agai_station_keybox_set(p_station text,p_code text)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.station_keybox_set(p_station,p_code); $$;
revoke all on function public.agai_station_keybox_set(text,text)
  from public,anon,authenticated;
grant execute on function public.agai_station_keybox_set(text,text)
  to authenticated;

create function agai_private.station_keybox_read(p_station text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; sid uuid; code text;
begin
  select * into actor from agai_private.current_access();
  -- can_login inclut les agents en arrêt de travail, mais exclut les autres sorties.
  if not found or not coalesce(actor.can_login,false)
    or actor.caserne_id is distinct from p_station
    or not exists(select 1 from public.agai_auth_links link
      where link.auth_user_id=(select auth.uid()) and link.login=actor.login
        and link.caserne_id=p_station)
    or not exists(select 1 from public.agai_station_options o
      where o.caserne_id=p_station and o.keybox_enabled) then
    raise exception 'AGAI_KEYBOX_ACCESS_DENIED' using errcode='42501';
  end if;
  select secret_id into sid from agai_private.station_keybox
    where caserne_id=p_station;
  if sid is null then return jsonb_build_object('configured',false); end if;
  select decrypted_secret into code from vault.decrypted_secrets where id=sid;
  if code is null then raise exception 'AGAI_KEYBOX_SECRET_UNAVAILABLE'; end if;
  insert into agai_private.station_keybox_audit(caserne_id,actor_login,action)
    values(p_station,actor.login,'read');
  return jsonb_build_object('configured',true,'code',code);
end;
$$;
revoke all on function agai_private.station_keybox_read(text)
  from public,anon,authenticated;
grant execute on function agai_private.station_keybox_read(text)
  to authenticated;
create function public.agai_station_keybox_read(p_station text)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.station_keybox_read(p_station); $$;
revoke all on function public.agai_station_keybox_read(text)
  from public,anon,authenticated;
grant execute on function public.agai_station_keybox_read(text)
  to authenticated;
commit;

