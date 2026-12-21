-- Demande de relève, accord du remplaçant, décision tracée.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create function agai_private.weekend_request(
  p_date date,p_role text,p_candidate text,p_reason text)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; crew record; result jsonb; new_id uuid;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false)
    or actor.caserne_id <> 'CIS05' then
    raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  if p_role not in ('chief','driver') or p_date is null
    or length(btrim(coalesce(p_reason,''))) not between 3 and 500
    or (now() at time zone 'Europe/Paris') >=
      p_date::timestamp + interval '7 hours' then
    raise exception 'AGAI_WEEKEND_REQUEST_INVALID' using errcode = '22023';
  end if;
  select * into crew from public.agai_weekend_crews
    where service_date = p_date for update;
  if not found or (p_role = 'chief' and crew.chief_login <> actor.login)
    or (p_role = 'driver' and crew.driver_login <> actor.login) then
    raise exception 'AGAI_WEEKEND_NOT_ASSIGNED' using errcode = '42501';
  end if;
  if nullif(p_candidate,'') is null or p_candidate = actor.login
    or p_candidate in (crew.chief_login,crew.driver_login)
    or not agai_private.weekend_user_ok(p_candidate,p_role = 'chief') then
    raise exception 'AGAI_WEEKEND_CANDIDATE_INVALID' using errcode = '22023';
  end if;
  insert into public.agai_weekend_requests
    (service_date,role_key,team_id,source_login,candidate_login,
      expected_revision,reason,created_by)
    values(p_date,p_role,crew.team_id,actor.login,p_candidate,
      crew.revision,btrim(p_reason),actor.login)
    returning id into new_id;
  select to_jsonb(r) into result from public.agai_weekend_requests r
    where r.id = new_id;
  insert into agai_private.weekend_audit
    (service_date,action,actor_login,before_value,after_value)
    values(p_date,'request',actor.login,null,result);
  return result;
end;
$$;

create function agai_private.weekend_respond(p_id uuid,p_accept boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; request_row record; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false) then
    raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  select * into request_row from public.agai_weekend_requests
    where id = p_id and status = 'candidate_pending' for update;
  if not found or p_accept is null or request_row.candidate_login <> actor.login
    or (now() at time zone 'Europe/Paris') >=
      request_row.service_date::timestamp + interval '7 hours' then
    raise exception 'AGAI_WEEKEND_RESPONSE_FORBIDDEN' using errcode = '42501';
  end if;
  previous := to_jsonb(request_row);
  update public.agai_weekend_requests set
    status = case when p_accept then 'approval_pending' else 'declined' end,
    updated_at = now() where id = p_id;
  select to_jsonb(r) into result from public.agai_weekend_requests r where id = p_id;
  insert into agai_private.weekend_audit
    (service_date,action,actor_login,before_value,after_value)
    values(request_row.service_date,
      case when p_accept then 'candidate_accept' else 'candidate_decline' end,
      actor.login,previous,result);
  return result;
end;
$$;

create function agai_private.weekend_decide(p_id uuid,p_approve boolean)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare actor record; req record; crew record; team jsonb;
  previous_request jsonb; previous_crew jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not coalesce(actor.can_login and actor.can_operate,false) then
    raise exception 'AGAI_WEEKEND_LOGIN_REQUIRED' using errcode = '42501';
  end if;
  select * into req from public.agai_weekend_requests
    where id = p_id and status = 'approval_pending' for update;
  if not found or p_approve is null or (now() at time zone 'Europe/Paris') >=
      req.service_date::timestamp + interval '7 hours' then
    raise exception 'AGAI_WEEKEND_DECISION_INVALID' using errcode = '22023';
  end if;
  team := agai_private.weekend_team(req.service_date);
  if team is null or team->>'team_id' <> req.team_id then
    raise exception 'AGAI_WEEKEND_TEAM_CHANGED' using errcode = '40001';
  end if;
  if not (actor.app_role = 'superadmin'
    or actor.caserne_id = 'CIS05' and (
      actor.login = team->>'responsible'
      or actor.app_role = 'administrateur_caserne'
      or exists (select 1 from public.records u
        where u.id = 'CIS05__user__' || actor.login and not u.deleted
          and u.data->'rights' ? 'Administration'))) then
    raise exception 'AGAI_WEEKEND_MANAGER_REQUIRED' using errcode = '42501';
  end if;
  previous_request := to_jsonb(req);
  if p_approve then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('AGAI_WEEKEND_' || req.service_date::text));
    select * into crew from public.agai_weekend_crews
      where service_date = req.service_date for update;
    if not found or crew.revision <> req.expected_revision
      or (req.role_key = 'chief' and crew.chief_login <> req.source_login)
      or (req.role_key = 'driver' and crew.driver_login <> req.source_login)
      or req.candidate_login in (crew.chief_login,crew.driver_login)
      or not agai_private.weekend_user_ok(
        req.candidate_login,req.role_key = 'chief') then
      raise exception 'AGAI_WEEKEND_STALE' using errcode = '40001';
    end if;
    previous_crew := to_jsonb(crew);
    update public.agai_weekend_crews set
      chief_login = case when req.role_key = 'chief'
        then req.candidate_login else chief_login end,
      driver_login = case when req.role_key = 'driver'
        then req.candidate_login else driver_login end,
      revision = revision + 1,updated_by = actor.login,updated_at = now()
      where service_date = req.service_date;
    insert into agai_private.weekend_audit
      (service_date,action,actor_login,before_value,after_value)
      select req.service_date,'replacement',actor.login,previous_crew,to_jsonb(c)
      from public.agai_weekend_crews c
      where c.service_date = req.service_date;
  end if;
  update public.agai_weekend_requests set
    status = case when p_approve then 'approved' else 'declined' end,
    decided_by = actor.login,updated_at = now() where id = p_id;
  select to_jsonb(r) into result from public.agai_weekend_requests r
    where id = p_id;
  insert into agai_private.weekend_audit
    (service_date,action,actor_login,before_value,after_value)
    values(req.service_date,case when p_approve then 'approve' else 'decline' end,
      actor.login,previous_request,result);
  return result;
end;
$$;

revoke all on function agai_private.weekend_request(date,text,text,text)
  from public, anon, authenticated;
revoke all on function agai_private.weekend_respond(uuid,boolean)
  from public, anon, authenticated;
revoke all on function agai_private.weekend_decide(uuid,boolean)
  from public, anon, authenticated;
grant execute on function agai_private.weekend_request(date,text,text,text),
  agai_private.weekend_respond(uuid,boolean),
  agai_private.weekend_decide(uuid,boolean) to authenticated;

create function public.agai_weekend_request(
  p_date date,p_role text,p_candidate text,p_reason text)
returns jsonb language sql security invoker set search_path to ''
as $$ select agai_private.weekend_request(
  p_date,p_role,p_candidate,p_reason); $$;
create function public.agai_weekend_respond(p_id uuid,p_accept boolean)
returns jsonb language sql security invoker set search_path to ''
as $$ select agai_private.weekend_respond(p_id,p_accept); $$;
create function public.agai_weekend_decide(p_id uuid,p_approve boolean)
returns jsonb language sql security invoker set search_path to ''
as $$ select agai_private.weekend_decide(p_id,p_approve); $$;
revoke all on function public.agai_weekend_request(date,text,text,text)
  from public, anon, authenticated;
revoke all on function public.agai_weekend_respond(uuid,boolean)
  from public, anon, authenticated;
revoke all on function public.agai_weekend_decide(uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.agai_weekend_request(date,text,text,text),
  public.agai_weekend_respond(uuid,boolean),
  public.agai_weekend_decide(uuid,boolean) to authenticated;

commit;
