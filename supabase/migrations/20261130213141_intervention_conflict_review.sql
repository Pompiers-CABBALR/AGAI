-- Brouillons de conflits d'intervention : aucune fiche officielle n'est
-- modifiée lors du dépôt. La résolution est atomique et révisée.
begin;

create table agai_private.intervention_conflict_drafts (
  id uuid primary key default gen_random_uuid(),
  action_key uuid not null unique,
  record_id text not null,
  caserne text not null,
  record_type text not null check (record_type in ('iv','pilp')),
  submitted_by text not null,
  submitted_uid uuid not null,
  device_id text not null default '',
  base_revision bigint not null check (base_revision >= 0),
  observed_revision bigint not null check (observed_revision > base_revision),
  local_data jsonb not null,
  server_data_at_submit jsonb not null,
  status text not null default 'pending' check (status in ('pending','resolved')),
  submitted_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by text,
  resolution_key uuid,
  resolution_expected_revision bigint,
  resolution_reason text,
  selected_local_keys text[] not null default '{}',
  resolved_record_revision bigint,
  constraint agai_conflict_local_object check (jsonb_typeof(local_data)='object')
);
create index agai_conflict_pending_station_idx
  on agai_private.intervention_conflict_drafts(caserne,submitted_at desc)
  where status='pending';
create index agai_conflict_author_idx
  on agai_private.intervention_conflict_drafts(submitted_uid,submitted_at desc);
alter table agai_private.intervention_conflict_drafts enable row level security;
revoke all on agai_private.intervention_conflict_drafts from public,anon,authenticated;

create function public.agai_submit_intervention_conflict(
  p_action_key uuid,p_record_id text,p_local_data jsonb,p_device_id text default ''
) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare
  actor record;
  live public.records%rowtype;
  prior agai_private.intervention_conflict_drafts%rowtype;
  local_revision bigint;
  remote_revision bigint;
  new_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'AGAI_AUTH_REQUIRED'; end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false) then
    raise exception 'AGAI_CONFLICT_ACCESS_DENIED';
  end if;
  if p_action_key is null or p_record_id is null or p_local_data is null
     or jsonb_typeof(p_local_data)<>'object'
     or pg_catalog.pg_column_size(p_local_data)>524288
     or length(coalesce(p_device_id,''))>120 then
    raise exception 'AGAI_CONFLICT_INVALID_DRAFT';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('agai-conflict:'||p_action_key::text));
  select * into prior from agai_private.intervention_conflict_drafts
    where action_key=p_action_key;
  if found then
    if prior.record_id<>p_record_id or prior.submitted_uid<>(select auth.uid())
       or prior.local_data<>p_local_data then
      raise exception 'AGAI_CONFLICT_KEY_REUSED';
    end if;
    return pg_catalog.jsonb_build_object('id',prior.id,'status',prior.status);
  end if;
  select * into live from public.records
    where id=p_record_id and type in ('iv','pilp') and not deleted;
  if not found or (actor.app_role<>'superadmin' and live.caserne<>actor.caserne_id)
     or p_local_data->>'id' is distinct from live.data->>'id' then
    raise exception 'AGAI_CONFLICT_RECORD_FORBIDDEN';
  end if;
  local_revision:=coalesce(nullif(p_local_data->>'_serverRevision','')::bigint,0);
  remote_revision:=coalesce(nullif(live.data->>'_serverRevision','')::bigint,0);
  if local_revision<0 or remote_revision<=local_revision
     or (p_local_data - '_serverRevision')=(live.data - '_serverRevision') then
    raise exception 'AGAI_CONFLICT_NOT_STALE';
  end if;
  insert into agai_private.intervention_conflict_drafts
    (action_key,record_id,caserne,record_type,submitted_by,submitted_uid,
     device_id,base_revision,observed_revision,local_data,server_data_at_submit)
  values (p_action_key,live.id,live.caserne,live.type,actor.login,(select auth.uid()),
    coalesce(p_device_id,''),local_revision,remote_revision,p_local_data,live.data)
  returning id into new_id;
  return pg_catalog.jsonb_build_object('id',new_id,'status','pending');
end;
$function$;

create function public.agai_list_intervention_conflicts(p_caserne text)
returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare actor record; result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'AGAI_AUTH_REQUIRED'; end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false)
     or actor.app_role not in ('administrateur_caserne','superadmin')
     or (actor.app_role<>'superadmin' and actor.caserne_id<>p_caserne) then
    raise exception 'AGAI_CONFLICT_REVIEW_FORBIDDEN';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',d.id,'recordId',d.record_id,'caserne',d.caserne,
    'submittedBy',d.submitted_by,'submittedAt',d.submitted_at,
    'localData',d.local_data,'serverData',r.data,
    'serverRevision',coalesce(nullif(r.data->>'_serverRevision','')::bigint,0)
  ) order by d.submitted_at desc),'[]'::jsonb) into result
  from (select * from agai_private.intervention_conflict_drafts
        where status='pending' and caserne=p_caserne
        order by submitted_at desc limit 50) d
  join public.records r on r.id=d.record_id and not r.deleted;
  return result;
end;
$function$;

create function public.agai_resolve_intervention_conflict(
  p_conflict_id uuid,p_expected_revision bigint,p_local_keys text[],
  p_reason text,p_action_key uuid
) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare
  actor record;
  draft agai_private.intervention_conflict_drafts%rowtype;
  live public.records%rowtype;
  merged jsonb;
  item text;
  current_revision bigint;
  current_status_revision bigint;
  result jsonb;
  chosen text[]:=coalesce(p_local_keys,array[]::text[]);
begin
  if (select auth.uid()) is null then raise exception 'AGAI_AUTH_REQUIRED'; end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_operate,false)
     or actor.app_role not in ('administrateur_caserne','superadmin') then
    raise exception 'AGAI_CONFLICT_REVIEW_FORBIDDEN';
  end if;
  if p_conflict_id is null or p_action_key is null or p_expected_revision is null
     or p_expected_revision<0 or cardinality(chosen)>100
     or length(btrim(coalesce(p_reason,'')))<5 or length(p_reason)>500 then
    raise exception 'AGAI_CONFLICT_INVALID_DECISION';
  end if;
  select * into draft from agai_private.intervention_conflict_drafts
    where id=p_conflict_id for update;
  if not found or (actor.app_role<>'superadmin' and actor.caserne_id<>draft.caserne) then
    raise exception 'AGAI_CONFLICT_REVIEW_FORBIDDEN';
  end if;
  if draft.status='resolved' then
    if draft.resolution_key=p_action_key
       and draft.resolved_by=actor.login
       and draft.resolution_expected_revision=p_expected_revision
       and draft.selected_local_keys=chosen
       and draft.resolution_reason=btrim(p_reason) then
      return pg_catalog.jsonb_build_object('status','resolved',
        'recordRevision',draft.resolved_record_revision);
    end if;
    raise exception 'AGAI_CONFLICT_ALREADY_RESOLVED';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('agai-record:'||draft.record_id));
  select * into live from public.records where id=draft.record_id
    and not deleted and type=draft.record_type for update;
  if not found then raise exception 'AGAI_CONFLICT_RECORD_MISSING'; end if;
  current_revision:=coalesce(nullif(live.data->>'_serverRevision','')::bigint,0);
  current_status_revision:=coalesce(nullif(live.data->>'_statusRevision','')::bigint,0);
  if current_revision<>p_expected_revision then
    raise exception 'AGAI_CONFLICT_STALE_REVIEW';
  end if;
  if cardinality(chosen)<>(select count(distinct key) from unnest(chosen) key)
     or exists(select 1 from unnest(chosen) key
       where key is null or key<>all(array['det','obs'])
         or not (draft.local_data ? key)
         or key=any(array['id','s','_serverRevision','_statusRevision',
           '_statusChangeId','_numGlobal','_numCaserne','_numMois',
           '_numSDIS','_numberFinalized','_numberingScheme',
           '_crValideAt','_crValidePar','_crDateValidation',
           '_departGeoReview','_departGeoReviewHistory',
           '_departGeoControle','_aplReservationKey','tl'])) then
    raise exception 'AGAI_CONFLICT_INVALID_FIELDS';
  end if;
  merged:=live.data;
  foreach item in array chosen loop
    merged:=pg_catalog.jsonb_set(merged,array[item],draft.local_data->item,true);
  end loop;
  if merged<>live.data then
    result:=public.agai_atomic_upsert_record_auth(
      live.id,live.caserne,live.type,merged,false,actor.login,
      current_status_revision,current_revision,'','',draft.id::text);
    select * into live from public.records where id=draft.record_id;
    current_revision:=coalesce(nullif(live.data->>'_serverRevision','')::bigint,0);
  end if;
  update agai_private.intervention_conflict_drafts set
    status='resolved',resolved_at=now(),resolved_by=actor.login,
    resolution_key=p_action_key,resolution_expected_revision=p_expected_revision,
    resolution_reason=btrim(p_reason),
    selected_local_keys=chosen,resolved_record_revision=current_revision
  where id=draft.id;
  return pg_catalog.jsonb_build_object('status','resolved',
    'recordRevision',current_revision);
end;
$function$;

create function public.agai_intervention_conflict_status(p_conflict_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare actor record; draft agai_private.intervention_conflict_drafts%rowtype;
  live_data jsonb;
begin
  if (select auth.uid()) is null then raise exception 'AGAI_AUTH_REQUIRED'; end if;
  select * into actor from agai_private.current_access();
  select * into draft from agai_private.intervention_conflict_drafts
    where id=p_conflict_id;
  if not found or not coalesce(actor.can_login,false)
     or (actor.app_role<>'superadmin' and actor.caserne_id<>draft.caserne)
     or (draft.submitted_uid<>(select auth.uid())
       and (actor.app_role not in ('administrateur_caserne','superadmin')
         or (actor.app_role<>'superadmin' and actor.caserne_id<>draft.caserne))) then
    raise exception 'AGAI_CONFLICT_STATUS_FORBIDDEN';
  end if;
  if draft.status='resolved' then
    select data into live_data from public.records
      where id=draft.record_id and not deleted;
  end if;
  return pg_catalog.jsonb_build_object('status',draft.status,
    'recordId',draft.record_id,'recordRevision',draft.resolved_record_revision,
    'recordData',live_data);
end;
$function$;

revoke execute on function public.agai_submit_intervention_conflict(uuid,text,jsonb,text)
  from public,anon;
revoke execute on function public.agai_list_intervention_conflicts(text)
  from public,anon;
revoke execute on function public.agai_resolve_intervention_conflict(uuid,bigint,text[],text,uuid)
  from public,anon;
revoke execute on function public.agai_intervention_conflict_status(uuid)
  from public,anon;
grant execute on function public.agai_submit_intervention_conflict(uuid,text,jsonb,text)
  to authenticated;
grant execute on function public.agai_list_intervention_conflicts(text)
  to authenticated;
grant execute on function public.agai_resolve_intervention_conflict(uuid,bigint,text[],text,uuid)
  to authenticated;
grant execute on function public.agai_intervention_conflict_status(uuid)
  to authenticated;

commit;
