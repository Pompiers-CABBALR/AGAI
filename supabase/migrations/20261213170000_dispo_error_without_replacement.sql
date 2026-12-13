-- À appliquer après vérification des tests et confirmation qu'aucune
-- intervention/saisie n'est en cours.
-- Une correction retire des heures erronées, sans remplaçant, après décision
-- du responsable de l'astreinte forte. Le piquet est conservé et devient
-- incomplet sur les seules heures concernées.

create or replace function agai_private.project_dispo_error_week(
  p_piquets jsonb, p_request jsonb, p_week_start integer, p_granularity integer
) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  sentinel constant text := '__AGAI_DISPO_ERROR_UNASSIGNED__';
  projected jsonb;
  result jsonb := '[]'::jsonb;
  piquet jsonb;
  members jsonb;
  next_piquet jsonb;
  shortcut text;
begin
  if p_request->>'kind'<>'erreur'
    or coalesce(p_request->>'replacementLogin','')<>''
  then raise exception 'AGAI_DISPO_ERROR_INVALID_REQUEST'; end if;
  projected:=agai_private.project_replacement_week(
    p_piquets,p_request||pg_catalog.jsonb_build_object('replacementLogin',sentinel),
    p_week_start,p_granularity);
  for piquet in select value from pg_catalog.jsonb_array_elements(projected)
  loop
    next_piquet:=piquet;
    if pg_catalog.jsonb_typeof(piquet->'membres')='array' then
      select coalesce(pg_catalog.jsonb_agg(value order by ordinality),'[]'::jsonb)
        into members
        from pg_catalog.jsonb_array_elements(piquet->'membres')
          with ordinality as item(value,ordinality)
        where value->>'login' is distinct from sentinel;
      next_piquet:=pg_catalog.jsonb_set(next_piquet,'{membres}',members,true);
    end if;
    foreach shortcut in array array['chefAgres','conducteur','chefEquipe','stagiaire']
    loop
      if next_piquet->>shortcut=sentinel then next_piquet:=next_piquet-shortcut; end if;
    end loop;
    result:=result||pg_catalog.jsonb_build_array(next_piquet);
  end loop;
  return result;
end;
$$;
revoke all on function agai_private.project_dispo_error_week(jsonb,jsonb,integer,integer)
  from public,anon,authenticated;

create or replace function public.agai_resolve_dispo_error(
  p_request_id text, p_decision text, p_expected_piquets jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor record;
  preview public.records%rowtype;
  request_row public.records%rowtype;
  config_row public.records%rowtype;
  source_row public.records%rowtype;
  locked_row public.records%rowtype;
  station text;
  week text;
  source_login text;
  rotation jsonb;
  strong_team_id text;
  leader text;
  schedule_entry jsonb;
  week_start integer;
  gran integer;
  selected_slot jsonb;
  slot_parts text[];
  slot_start timestamp;
  source_keys text[] := array[]::text[];
  source_slots jsonb;
  next_request jsonb;
  next_source jsonb;
  next_config jsonb;
  piquets jsonb;
  projected jsonb;
  piquet_log jsonb;
  event_at timestamptz := pg_catalog.clock_timestamp();
begin
  if (select auth.uid()) is null or p_decision not in ('accepte','refuse')
    or pg_catalog.jsonb_typeof(p_expected_piquets)<>'array'
  then raise exception 'AGAI_DISPO_ERROR_AUTH_REQUIRED'; end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_operate,false)
  then raise exception 'AGAI_DISPO_ERROR_ACCESS_DENIED'; end if;
  station:=actor.caserne_id;
  select * into preview from public.records
    where id=p_request_id and caserne=station and type='dispoRequest' and not deleted;
  if not found or preview.data->>'kind'<>'erreur'
    or preview.data->>'statut'<>'en-attente'
    or coalesce(preview.data->>'replacementLogin','')<>''
    or preview.id is distinct from station||'__dispoRequest__'||(preview.data->>'id')
  then raise exception 'AGAI_DISPO_ERROR_INVALID_REQUEST'; end if;
  week:=preview.data->>'wk';
  source_login:=preview.data->>'login';
  if week !~ '^20[0-9]{6}$'
    or pg_catalog.to_char(pg_catalog.to_date(week,'YYYYMMDD'),'YYYYMMDD')<>week
    or extract(isodow from pg_catalog.to_date(week,'YYYYMMDD'))<>1
    or source_login is null or source_login=''
  then raise exception 'AGAI_DISPO_ERROR_INVALID_REQUEST'; end if;

  -- Même verrou de semaine que la relève avec remplaçant : aucune décision
  -- concurrente ne peut produire une ancienne copie des piquets.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('agai-replacement:'||station||':'||week));
  for locked_row in select * from public.records
    where id in (p_request_id,station||'__config__main',
      station||'__dispo__'||week||'__'||source_login)
    order by id for update
  loop null; end loop;
  select * into request_row from public.records where id=p_request_id;
  select * into config_row from public.records where id=station||'__config__main';
  select * into source_row from public.records
    where id=station||'__dispo__'||week||'__'||source_login;
  if request_row.data is distinct from preview.data
    or request_row.data->>'statut'<>'en-attente'
    or config_row.id is null or config_row.deleted
    or source_row.id is null or source_row.deleted
    or source_row.data->>'wk' is distinct from week
    or source_row.data->>'login' is distinct from source_login
  then raise exception 'AGAI_DISPO_ERROR_REVISION_CONFLICT'; end if;
  piquets:=coalesce(config_row.data->'piquets'->week,'[]'::jsonb);
  if piquets is distinct from p_expected_piquets
  then raise exception 'AGAI_DISPO_ERROR_PIQUET_REVISION_CONFLICT'; end if;
  rotation:=config_row.data->'planningRotations'->week;
  strong_team_id:=case when pg_catalog.jsonb_typeof(rotation)='array' then rotation->>0
    when pg_catalog.jsonb_typeof(rotation)='string' then trim(both '"' from rotation::text)
    else null end;
  select agai_private.team_roster_at(team.data,week)->>'resp' into leader
    from public.records team
    where team.id=station||'__equipe__'||strong_team_id
      and team.caserne=station and team.type='equipe' and not team.deleted;
  if leader is null or actor.login is distinct from leader
  then raise exception 'AGAI_DISPO_ERROR_STRONG_LEAD_REQUIRED'; end if;
  if pg_catalog.jsonb_typeof(request_row.data->'slots')<>'array'
    or pg_catalog.jsonb_array_length(request_row.data->'slots')=0
    or pg_catalog.jsonb_array_length(request_row.data->'slots')>10080
  then raise exception 'AGAI_DISPO_ERROR_INVALID_SLOTS'; end if;
  week_start:=coalesce((config_row.data->'astrConfig'->>'weekStartHour')::integer,8);
  select value into schedule_entry from pg_catalog.jsonb_array_elements(
    case when pg_catalog.jsonb_typeof(config_row.data->'astrConfig'->'scheduleHistory')='array'
      then config_row.data->'astrConfig'->'scheduleHistory' else '[]'::jsonb end)
    where value->>'effectiveWeek'<=week
    order by value->>'effectiveWeek' desc limit 1;
  if schedule_entry is not null
  then week_start:=(schedule_entry->>'weekStartHour')::integer; end if;
  if week_start not between 0 and 23
  then raise exception 'AGAI_DISPO_ERROR_INVALID_SCHEDULE'; end if;
  gran:=coalesce((config_row.data->'astrConfig'->>'granularity')::integer,60);
  gran:=agai_private.replacement_team_granularity(station,source_login,gran);
  if gran<1 or 1440%gran<>0
  then raise exception 'AGAI_DISPO_ERROR_INVALID_SCHEDULE'; end if;
  if pg_catalog.jsonb_array_length(request_row.data->'slots')>10080/gran
  then raise exception 'AGAI_DISPO_ERROR_INVALID_SLOTS'; end if;
  source_slots:=source_row.data->'slots';
  if pg_catalog.jsonb_typeof(source_slots)<>'object'
  then raise exception 'AGAI_DISPO_ERROR_SOURCE_CHANGED'; end if;
  for selected_slot in select value from pg_catalog.jsonb_array_elements(request_row.data->'slots')
  loop
    if selected_slot->>'newVal'<>'false'
      or coalesce(selected_slot->>'key','') !~ '^[0-6]_[0-9]{1,4}$'
    then raise exception 'AGAI_DISPO_ERROR_INVALID_SLOTS'; end if;
    slot_parts:=pg_catalog.string_to_array(selected_slot->>'key','_');
    if slot_parts[2]::integer >= 1440/gran
      or selected_slot->>'key'=any(source_keys)
    then raise exception 'AGAI_DISPO_ERROR_INVALID_SLOTS'; end if;
    slot_start:=pg_catalog.to_date(week,'YYYYMMDD')::timestamp
      +pg_catalog.make_interval(days=>slot_parts[1]::integer,
        mins=>week_start*60+slot_parts[2]::integer*gran);
    if p_decision='accepte' then
      if slot_start < (event_at at time zone 'Europe/Paris')
      then raise exception 'AGAI_DISPO_ERROR_PAST_SLOT'; end if;
      if source_slots->(selected_slot->>'key') is distinct from 'true'::jsonb
      then raise exception 'AGAI_DISPO_ERROR_SOURCE_CHANGED'; end if;
    end if;
    source_keys:=pg_catalog.array_append(source_keys,selected_slot->>'key');
    if p_decision='accepte' then
      source_slots:=pg_catalog.jsonb_set(source_slots,
        array[selected_slot->>'key'],'false'::jsonb,true);
    end if;
  end loop;
  next_request:=request_row.data||pg_catalog.jsonb_build_object(
    'statut',case when p_decision='accepte' then 'accepte' else 'refuse' end,
    'reponduPar',actor.login,
    'reponduAt',event_at,
    'dateReponse',pg_catalog.to_char(event_at at time zone 'Europe/Paris','DD/MM/YYYY'),
    'hReponse',pg_catalog.to_char(event_at at time zone 'Europe/Paris','HH24:MI'),
    'historique',coalesce(request_row.data->'historique','[]'::jsonb)
      ||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'action',case when p_decision='accepte' then 'correction-validee' else 'correction-refusee' end,
        'acteur',actor.login,'at',event_at,'heures',source_keys)));
  perform agai_private.permit_replacement_write(
    request_row.id,request_row.data,next_request,actor.login);
  if p_decision='refuse' then
    update public.records set data=next_request where id=request_row.id;
    delete from agai_private.replacement_write_permits
      where transaction_id=pg_catalog.txid_current();
    return pg_catalog.jsonb_build_object('request',next_request);
  end if;
  projected:=agai_private.project_dispo_error_week(
    piquets,request_row.data,week_start,gran);
  next_source:=pg_catalog.jsonb_set(source_row.data,'{slots}',
    agai_private.stamp_replacement_slots(source_slots,source_keys,actor.login),true);
  next_config:=config_row.data;
  if projected is distinct from piquets then
    next_config:=pg_catalog.jsonb_set(next_config,array['piquets',week],projected,true);
    next_config:=pg_catalog.jsonb_set(next_config,'{piquets,_replacementRevision}',
      pg_catalog.to_jsonb(
        coalesce((config_row.data->'piquets'->>'_replacementRevision')::bigint,0)+1),true);
    if config_row.data->'piquetsValidated'->>week='true' then
      piquet_log:=case when pg_catalog.jsonb_typeof(next_config->'piquets'->'_log'->week)='array'
        then next_config->'piquets'->'_log'->week else '[]'::jsonb end;
      next_config:=pg_catalog.jsonb_set(next_config,'{piquets,_log}',
        case when pg_catalog.jsonb_typeof(next_config->'piquets'->'_log')='object'
          then next_config->'piquets'->'_log' else '{}'::jsonb end,true);
      next_config:=pg_catalog.jsonb_set(next_config,array['piquets','_log',week],
        piquet_log||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'apresValidation',true,
          'date',pg_catalog.to_char(event_at at time zone 'Europe/Paris','DD/MM/YYYY HH24:MI:SS'),
          'auteur',actor.login,'action','correction de disponibilité saisie par erreur',
          'piquet','Semaine du '||week,'membres',source_login,
          'details','Demande '||(request_row.data->>'id')||' ; heures : '
            ||pg_catalog.array_to_string(source_keys,', '))),true);
    end if;
    perform agai_private.permit_replacement_write(
      config_row.id,config_row.data,next_config,actor.login);
  end if;
  perform agai_private.permit_replacement_write(
    source_row.id,source_row.data,next_source,actor.login);
  update public.records set data=next_source where id=source_row.id;
  if projected is distinct from piquets then
    update public.records set data=next_config where id=config_row.id;
  end if;
  update public.records set data=next_request where id=request_row.id;
  delete from agai_private.replacement_write_permits
    where transaction_id=pg_catalog.txid_current();
  return pg_catalog.jsonb_build_object(
    'request',next_request,'sourceDispo',next_source,'piquets',projected,
    'piquetLog',next_config->'piquets'->'_log'->week,
    'piquetRevision',next_config->'piquets'->'_replacementRevision');
end;
$$;
revoke all on function public.agai_resolve_dispo_error(text,text,jsonb) from public,anon;
grant execute on function public.agai_resolve_dispo_error(text,text,jsonb) to authenticated;

-- Un client ancien ou un autre responsable ne peut pas valider directement
-- la ligne de demande : seule la transaction RPC dispose du permis exact.
create or replace function agai_private.guard_dispo_error_write()
returns trigger
language plpgsql set search_path = ''
as $$
declare actor_login text;
begin
  if auth.role() is distinct from 'authenticated' then return new; end if;
  if (old.data->>'kind'='erreur' or new.data->>'kind'='erreur')
    and (old.data is distinct from new.data or old.deleted is distinct from new.deleted)
  then
    select login into actor_login from agai_private.current_access() where can_login;
    if actor_login is null or not agai_private.replacement_write_allowed(
      new.id,old.data,new.data,actor_login)
    then raise exception 'AGAI_DISPO_ERROR_REQUIRES_RPC'; end if;
  end if;
  return new;
end;
$$;
revoke all on function agai_private.guard_dispo_error_write()
  from public,anon,authenticated;
drop trigger if exists n_agai_guard_dispo_error_write on public.records;
create trigger n_agai_guard_dispo_error_write
  before update of data,deleted on public.records
  for each row when (new.type='dispoRequest')
  execute function agai_private.guard_dispo_error_write();
