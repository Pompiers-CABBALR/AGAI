-- Prepared locally only. No password, subscription or operational row is reset by installation.
begin;
set local lock_timeout='2s';
set local statement_timeout='60s';

create table agai_private.password_recovery_policy (
  singleton boolean primary key default true check(singleton),
  issuing_enabled boolean not null default true,
  original_current_access text not null,
  original_pre_request text
);
alter table agai_private.password_recovery_policy enable row level security;
revoke all on agai_private.password_recovery_policy from public,anon,authenticated,service_role;

do $migration$
declare definition text; previous_hook text;
begin
  select substring(config.value from length('pgrst.db_pre_request=')+1) into previous_hook
    from pg_roles r cross join lateral unnest(r.rolconfig) config(value)
    where r.rolname='authenticator' and config.value like 'pgrst.db_pre_request=%';
  if nullif(previous_hook,'') is not null then
    raise exception 'AGAI_RECOVERY_EXISTING_PRE_REQUEST_REQUIRES_REVIEW';
  end if;
  if exists(select 1 from pg_db_role_setting s cross join lateral unnest(s.setconfig) config(value)
    where s.setdatabase=(select oid from pg_database where datname=current_database())
      and s.setrole in (0,(select oid from pg_roles where rolname='authenticator'))
      and config.value like 'pgrst.db_pre_request=%') then
    raise exception 'AGAI_RECOVERY_DATABASE_PRE_REQUEST_REQUIRES_REVIEW';
  end if;
  definition:=pg_get_functiondef('agai_private.current_access()'::regprocedure);
  if (length(definition)-length(replace(definition,'where l.auth_user_id=(select auth.uid())','')))
      /length('where l.auth_user_id=(select auth.uid())')<>1 then
    raise exception 'AGAI_RECOVERY_CURRENT_ACCESS_SOURCE_DRIFT';
  end if;
  insert into agai_private.password_recovery_policy(singleton,original_current_access,original_pre_request)
    values(true,definition,previous_hook);
end;
$migration$;

create table agai_private.password_recoveries (
  login text primary key references public.agai_identity_credentials(login) on update cascade,
  auth_user_id uuid not null references auth.users(id),
  reset_id uuid not null,
  state text not null check(state in ('pending','completing','completed')),
  temporary_hash text,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  completed_at timestamptz,
  challenge_hash text,
  challenge_expires_at timestamptz,
  claim_id uuid,
  claim_expires_at timestamptz,
  check(expires_at=issued_at+interval '24 hours'),
  check((state='completed')=(completed_at is not null)),
  check(state<>'completed' or (temporary_hash is null and challenge_hash is null)),
  check(temporary_hash is null or temporary_hash ~ '^[0-9a-f]{32}:[0-9a-f]{64}$'),
  check(challenge_hash is null or challenge_hash ~ '^[0-9a-f]{64}$')
);
create unique index password_recoveries_user_idx on agai_private.password_recoveries(auth_user_id);
alter table agai_private.password_recoveries enable row level security;
revoke all on agai_private.password_recoveries from public,anon,authenticated,service_role;

create table agai_private.password_recovery_audit (
  id bigint generated always as identity primary key,
  reset_id uuid not null,
  target_login text not null,
  actor_login text not null,
  action text not null check(action in ('issued','completed')),
  created_at timestamptz not null default clock_timestamp()
);
alter table agai_private.password_recovery_audit enable row level security;
revoke all on agai_private.password_recovery_audit from public,anon,authenticated,service_role;
revoke all on sequence agai_private.password_recovery_audit_id_seq from public,anon,authenticated,service_role;

create function agai_private.password_session_allowed(p_user uuid,p_session text)
returns boolean language sql stable security definer set search_path=''
as $function$
  select not exists(select 1 from agai_private.password_recoveries r where r.auth_user_id=p_user)
    or exists(select 1 from agai_private.password_recoveries r
      join auth.sessions s on s.user_id=r.auth_user_id and s.id::text=p_session
      where r.auth_user_id=p_user and r.state='completed');
$function$;
revoke all on function agai_private.password_session_allowed(uuid,text) from public,anon;
grant execute on function agai_private.password_session_allowed(uuid,text) to authenticated,service_role;

create function public.agai_password_pre_request()
returns void language plpgsql security invoker set search_path=''
as $function$
begin
  if (select auth.uid()) is null then return; end if;
  if not agai_private.password_session_allowed((select auth.uid()),(select auth.jwt())->>'session_id') then
    raise sqlstate 'PT403' using message='AGAI_PASSWORD_CHANGE_REQUIRED_OR_SESSION_REVOKED';
  end if;
end;
$function$;
revoke all on function public.agai_password_pre_request() from public;
grant execute on function public.agai_password_pre_request() to anon,authenticated,service_role;

-- Gate all REST calls, including SECURITY DEFINER RPCs. Existing policies remain in force.
alter role authenticator set pgrst.db_pre_request='public.agai_password_pre_request';
do $migration$
declare definition text; item record;
begin
  select original_current_access into definition from agai_private.password_recovery_policy where singleton;
  execute replace(definition,'where l.auth_user_id=(select auth.uid())',
    'where agai_private.password_session_allowed((select auth.uid()),(select auth.jwt())->>''session_id'') and l.auth_user_id=(select auth.uid())');
  -- Restrictive policies also protect direct table reads and Realtime RLS checks.
  for item in select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') and c.relrowsecurity
  loop
    execute format('create policy agai_password_recovery_guard on %I.%I as restrictive for all to authenticated using ((select agai_private.password_session_allowed((select auth.uid()),(select auth.jwt())->>''session_id''))) with check ((select agai_private.password_session_allowed((select auth.uid()),(select auth.jwt())->>''session_id'')))',item.nspname,item.relname);
  end loop;
end;
$migration$;

-- Only the existing server function may call this entry point. Each issue also
-- verifies the administrator's live Auth session, PIN grant and station scope in SQL.
create function agai_private.password_recovery_service(p_action text,p_args jsonb)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  row_state agai_private.password_recoveries%rowtype;
  actor public.agai_identity_credentials%rowtype;
  target public.agai_identity_credentials%rowtype;
  target_user uuid; actor_user uuid; actor_session uuid;
  recoverable_user uuid; matching_users integer;
  actor_role text; actor_station text; pin_state jsonb;
  target_login text:=lower(btrim(coalesce(p_args->>'login','')));
  stamp timestamptz:=clock_timestamp(); generation uuid; claim uuid;
begin
  if p_action='allowed' then
    return to_jsonb(agai_private.password_session_allowed((p_args->>'user')::uuid,p_args->>'session'));
  end if;
  if p_action='status' then
    select * into row_state from agai_private.password_recoveries where login=target_login;
    if not found or row_state.state='completed' then return jsonb_build_object('required',false); end if;
    return jsonb_build_object('required',true,'state',row_state.state,'resetId',row_state.reset_id,
      'temporaryHash',row_state.temporary_hash,'expiresAt',row_state.expires_at);
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('agai-password-recovery:'||target_login,0));
  if p_action in ('prepare_issue','issue') then
    if not coalesce((select issuing_enabled from agai_private.password_recovery_policy where singleton),false) then
      raise sqlstate 'PT403' using message='password_reset_issuing_disabled';
    end if;
    actor_user:=(p_args->>'actorUser')::uuid;actor_session:=(p_args->>'actorSession')::uuid;
    select c.* into actor from public.agai_identity_credentials c
      join public.agai_auth_links l on l.login=c.login and l.auth_user_id=actor_user
        and l.caserne_id=c.caserne_id and l.app_role=c.app_role
      join auth.sessions s on s.id=actor_session and s.user_id=actor_user
      where c.login=p_args->>'actorLogin' and c.active;
    if not found or not coalesce(public.agai_personnel_can_login(actor.login),false)
      or not agai_private.password_session_allowed(actor_user,actor_session::text) then
      raise sqlstate 'PT403' using message='forbidden';
    end if;
    pin_state:=public.agai_profile_pin_state(actor.login,actor_user,actor_session);
    actor_role:=case
      when actor.app_role='superadmin' and (pin_state->>'superadmin')::boolean then 'superadmin'
      when actor.app_role in ('administrateur_caserne','superadmin') and (pin_state->>'admin')::boolean then 'administrateur_caserne'
      else 'agent' end;
    actor_station:=coalesce(nullif(p_args->>'actorStation',''),actor.caserne_id);
    if actor_station<>actor.caserne_id and actor_role<>'superadmin' and not exists(
      select 1 from public.agai_admin_station_grants g where g.login=actor.login and g.caserne_id=actor_station and g.active
    ) then raise sqlstate 'PT403' using message='forbidden'; end if;
    select c.* into target from public.agai_identity_credentials c where c.login=target_login and c.active for update;
    if not found or target.login=actor.login or actor_role not in ('superadmin','administrateur_caserne')
      or (actor_role<>'superadmin' and (target.caserne_id<>actor_station or target.app_role in ('superadmin','chef_corps','administrateur_caserne')))
    then raise sqlstate 'PT403' using message='forbidden'; end if;
    select l.auth_user_id into target_user from public.agai_auth_links l
      where l.login=target_login and l.caserne_id=target.caserne_id and l.app_role=target.app_role;
    if p_action='prepare_issue' then
      if target_user is null then
        select count(*),min(u.id::text)::uuid into matching_users,recoverable_user from auth.users u
          where u.raw_app_meta_data->>'agai_login'=target_login
            and u.raw_app_meta_data->>'caserne_id'=target.caserne_id
            and u.raw_app_meta_data->>'app_role'=target.app_role;
        if matching_users>1 then raise sqlstate 'PT409' using message='identity_link_ambiguous'; end if;
      end if;
      return jsonb_build_object('authUserId',target_user,'caserneId',target.caserne_id,
        'appRole',target.app_role,'firstName',target.first_name,'lastName',target.last_name,
        'recoverableAuthUserId',recoverable_user);
    end if;
    if target_user is null then
      select u.id into target_user from auth.users u where u.id=(p_args->>'authUserId')::uuid
        and u.raw_app_meta_data->>'agai_login'=target_login
        and u.raw_app_meta_data->>'caserne_id'=target.caserne_id and u.raw_app_meta_data->>'app_role'=target.app_role;
      if target_user is null then raise sqlstate 'PT409' using message='identity_link_missing'; end if;
      insert into public.agai_auth_links(login,auth_user_id,caserne_id,app_role)
        values(target_login,target_user,target.caserne_id,target.app_role);
    end if;
    if coalesce(p_args->>'temporaryHash','') !~ '^[0-9a-f]{32}:[0-9a-f]{64}$' then
      raise sqlstate 'PT400' using message='invalid_reset_parameters';
    end if;
    select * into row_state from agai_private.password_recoveries where login=target_login for update;
    if found and row_state.state='completing' and row_state.claim_expires_at>stamp then
      raise sqlstate 'PT409' using message='password_reset_busy';
    end if;
    generation:=extensions.gen_random_uuid();
    insert into agai_private.password_recoveries(login,auth_user_id,reset_id,state,temporary_hash,issued_at,expires_at)
      values(target_login,target_user,generation,'pending',p_args->>'temporaryHash',stamp,stamp+interval '24 hours')
      on conflict(login) do update set auth_user_id=excluded.auth_user_id,reset_id=excluded.reset_id,
        state='pending',temporary_hash=excluded.temporary_hash,issued_at=excluded.issued_at,expires_at=excluded.expires_at,
        completed_at=null,challenge_hash=null,challenge_expires_at=null,claim_id=null,claim_expires_at=null;
    delete from agai_private.profile_pin_grants where login=target_login;
    insert into agai_private.password_recovery_audit(reset_id,target_login,actor_login,action)
      values(generation,target_login,actor.login,'issued');
    return jsonb_build_object('resetId',generation,'expiresAt',stamp+interval '24 hours');
  end if;
  select * into row_state from agai_private.password_recoveries where login=target_login for update;
  if not found or row_state.state='completed' then
    raise sqlstate 'PT403' using message='password_reset_invalid';
  end if;
  if p_action='release' then
    if row_state.claim_id::text=p_args->>'claimId' then
      update agai_private.password_recoveries set state='pending',claim_id=null,claim_expires_at=null where login=target_login;
    end if;
    return '{}'::jsonb;
  end if;
  if stamp>=row_state.expires_at then raise sqlstate 'PT410' using message='password_reset_expired'; end if;
  if p_action='challenge' then
    if row_state.reset_id::text is distinct from p_args->>'resetId' then raise sqlstate 'PT403' using message='password_reset_invalid'; end if;
    if row_state.state='completing' and row_state.claim_expires_at>stamp then
      raise sqlstate 'PT409' using message='password_reset_busy';
    end if;
    if coalesce(p_args->>'challengeHash','') !~ '^[0-9a-f]{64}$' then
      raise sqlstate 'PT400' using message='invalid_reset_parameters';
    end if;
    update agai_private.password_recoveries set state='pending',claim_id=null,claim_expires_at=null,
      challenge_hash=p_args->>'challengeHash',challenge_expires_at=least(expires_at,stamp+interval '15 minutes')
      where login=target_login;
    return jsonb_build_object('expiresAt',least(row_state.expires_at,stamp+interval '15 minutes'));
  end if;
  if p_action='claim' then
    if row_state.challenge_hash is null or row_state.challenge_hash is distinct from p_args->>'challengeHash'
      or row_state.challenge_expires_at<=stamp then raise sqlstate 'PT403' using message='password_reset_invalid'; end if;
    if row_state.state='completing' and row_state.claim_expires_at>stamp then
      raise sqlstate 'PT409' using message='password_reset_busy';
    end if;
    select * into target from public.agai_identity_credentials where login=target_login and active;
    if not found or not exists(select 1 from public.agai_auth_links l where l.login=target_login
      and l.auth_user_id=row_state.auth_user_id and l.caserne_id=target.caserne_id and l.app_role=target.app_role)
    then raise sqlstate 'PT403' using message='account_unavailable'; end if;
    claim:=extensions.gen_random_uuid();
    update agai_private.password_recoveries set state='completing',claim_id=claim,
      claim_expires_at=stamp+interval '60 seconds' where login=target_login;
    return jsonb_build_object('claimId',claim,'authUserId',row_state.auth_user_id,
      'temporaryHash',row_state.temporary_hash,'emailStation',target.caserne_id);
  end if;
  if p_action='finish' then
    if row_state.state<>'completing' or row_state.claim_id::text is distinct from p_args->>'claimId'
      or row_state.claim_expires_at<=stamp then raise sqlstate 'PT409' using message='password_reset_busy'; end if;
    if exists(select 1 from auth.sessions s where s.user_id=row_state.auth_user_id) then
      raise sqlstate 'PT409' using message='password_reset_sessions_not_revoked';
    end if;
    if coalesce(p_args->>'passwordHash','') !~ '^[0-9a-f]{32}:[0-9a-f]{64}$' then
      raise sqlstate 'PT400' using message='invalid_reset_parameters';
    end if;
    if not exists(select 1 from public.agai_identity_credentials c join public.agai_auth_links l on l.login=c.login
      where c.login=target_login and c.active and l.auth_user_id=row_state.auth_user_id
        and l.caserne_id=c.caserne_id and l.app_role=c.app_role)
      then raise sqlstate 'PT403' using message='account_unavailable'; end if;
    update public.agai_identity_credentials set password_hash=p_args->>'passwordHash',source_updated_at=stamp where login=target_login;
    update agai_private.password_recoveries set state='completed',completed_at=stamp,
      temporary_hash=null,challenge_hash=null,challenge_expires_at=null,claim_id=null,claim_expires_at=null where login=target_login;
    insert into agai_private.password_recovery_audit(reset_id,target_login,actor_login,action)
      values(row_state.reset_id,target_login,target_login,'completed');
    return jsonb_build_object('status','password_updated');
  end if;
  raise sqlstate 'PT400' using message='unsupported_reset_action';
end;
$function$;
revoke all on function agai_private.password_recovery_service(text,jsonb) from public,anon,authenticated;
grant execute on function agai_private.password_recovery_service(text,jsonb) to service_role;
create function public.agai_password_recovery_service(p_action text,p_args jsonb)
returns jsonb language sql security invoker set search_path=''
as $function$ select agai_private.password_recovery_service(p_action,p_args); $function$;
revoke all on function public.agai_password_recovery_service(text,jsonb) from public,anon,authenticated;
grant execute on function public.agai_password_recovery_service(text,jsonb) to service_role;

notify pgrst,'reload config';
notify pgrst,'reload schema';
commit;
