-- Définitions de production V70, utilisées seulement par les tests embarqués.
CREATE OR REPLACE FUNCTION public.agai_atomic_upsert_record(p_id text, p_caserne text, p_type text, p_data jsonb, p_deleted boolean DEFAULT false, p_updated_by text DEFAULT ''::text, p_expected_revision bigint DEFAULT 0, p_expected_record_revision bigint DEFAULT 0, p_device_id text DEFAULT ''::text, p_app_version text DEFAULT ''::text, p_action_id text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  current_row public.records%rowtype;
  current_exists boolean := false;
  current_revision bigint := 0;
  current_record_revision bigint := 0;
  incoming_revision bigint := 0;
  current_status text := '';
  incoming_status text := coalesce(p_data->>'s','');
  wanted_vehicles text[] := public.agai_record_vehicles(p_data);
  wanted_personnel text[] := public.agai_record_personnel(p_data);
  conflicting_id text;
  numbered_stamp text;
  numbered_year text;
  numbered_month text;
  existing_max bigint;
  allocated_number bigint;
begin
  if p_type not in ('iv','pilp') then
    raise exception using errcode='22023', message='AGAI_TYPE_NOT_ATOMIC';
  end if;
  if p_id is null or p_caserne is null or p_data is null
     or p_id not like p_caserne||'__'||p_type||'__%' then
    raise exception using errcode='22023', message='AGAI_INVALID_RECORD';
  end if;

  -- Une seule transaction peut arbitrer cette fiche à la fois.
  perform pg_advisory_xact_lock(hashtext('agai-record:'||p_id));
  select * into current_row from public.records where id=p_id for update;
  current_exists := found;
  if current_exists then
    current_revision := coalesce(nullif(current_row.data->>'_statusRevision','')::bigint,0);
    current_record_revision := coalesce(nullif(current_row.data->>'_serverRevision','')::bigint,0);
    current_status := coalesce(current_row.data->>'s','');
  end if;
  incoming_revision := coalesce(nullif(p_data->>'_statusRevision','')::bigint,0);

  if current_revision <> coalesce(p_expected_revision,0) then
    raise exception using errcode='PT409',
      message='AGAI_REVISION_CONFLICT',
      detail='expected='||coalesce(p_expected_revision,0)||';current='||current_revision||';record='||p_id;
  end if;
  if current_record_revision <> coalesce(p_expected_record_revision,0) then
    raise exception using errcode='PT409',
      message='AGAI_RECORD_REVISION_CONFLICT',
      detail='expected='||coalesce(p_expected_record_revision,0)||';current='||current_record_revision||';record='||p_id;
  end if;
  if incoming_revision < current_revision then
    raise exception using errcode='PT409', message='AGAI_STALE_STATUS_REVISION';
  end if;
  if current_exists and current_status is distinct from incoming_status and incoming_revision <= current_revision then
    raise exception using errcode='PT409', message='AGAI_STATUS_REVISION_REQUIRED';
  end if;

  if incoming_status='en-cours' and not p_deleted then
    -- Verrou global : deux casernes ne peuvent pas engager le même agent au même instant.
    perform pg_advisory_xact_lock(hashtext('agai-active-engagements'));

    if cardinality(wanted_vehicles)>0 then
      select r.id into conflicting_id
      from public.records r
      where r.id<>p_id and not r.deleted and r.type in ('iv','pilp')
        and r.caserne=p_caserne and r.data->>'s'='en-cours'
        and public.agai_record_vehicles(r.data) && wanted_vehicles
      limit 1;
      if conflicting_id is not null then
        raise exception using errcode='23505', message='AGAI_VEHICLE_ALREADY_ENGAGED', detail=conflicting_id;
      end if;
    end if;

    conflicting_id := null;
    if cardinality(wanted_personnel)>0 then
      select r.id into conflicting_id
      from public.records r
      where r.id<>p_id and not r.deleted and r.type in ('iv','pilp')
        and r.data->>'s'='en-cours'
        and public.agai_record_personnel(r.data) && wanted_personnel
      limit 1;
      if conflicting_id is not null then
        raise exception using errcode='23505', message='AGAI_PERSON_ALREADY_ENGAGED', detail=conflicting_id;
      end if;
    end if;

    -- Les numéros sont contrôlés lors du premier passage En cours.
    if not current_exists or current_status<>'en-cours' then
      perform pg_advisory_xact_lock(hashtext('agai-numbering'));
      numbered_stamp := regexp_replace(coalesce(p_data->>'_numberedAtStart',p_data->>'h',''),'[^0-9]','','g');
      numbered_year := substring(numbered_stamp from 1 for 4);
      numbered_month := substring(numbered_stamp from 1 for 6);

      if coalesce(p_data->>'_isRenfort','false')<>'true' and coalesce(p_data->>'_numCaserne','')<>'' then
        select coalesce(max((r.data->>'_numCaserne')::bigint),0) into existing_max from public.records r
        where r.id<>p_id and not r.deleted and r.type in ('iv','pilp') and r.caserne=p_caserne
          and (r.data->>'_numCaserne')~'^[0-9]+$'
          and substring(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g') from 1 for 4)=numbered_year;
        allocated_number:=public.agai_allocate_number('ut:'||p_caserne,numbered_year,(p_data->>'_numCaserne')::bigint,existing_max);
        p_data:=jsonb_set(p_data,'{_numCaserne}',to_jsonb(allocated_number),true);
      end if;

      if coalesce(p_data->>'_isRenfort','false')<>'true' and coalesce(p_data->>'_numGlobal','')<>'' then
        select coalesce(max((r.data->>'_numGlobal')::bigint),0) into existing_max from public.records r
        where r.id<>p_id and not r.deleted and r.type in ('iv','pilp')
          and (r.data->>'_numGlobal')~'^[0-9]+$'
          and substring(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g') from 1 for 4)=numbered_year;
        allocated_number:=public.agai_allocate_number('global',numbered_year,(p_data->>'_numGlobal')::bigint,existing_max);
        p_data:=jsonb_set(p_data,'{_numGlobal}',to_jsonb(allocated_number),true);
      end if;

      if coalesce(p_data->>'_isRenfort','false')<>'true' and coalesce(p_data->>'_numMois','')<>'' then
        select coalesce(max((r.data->>'_numMois')::bigint),0) into existing_max from public.records r
        where r.id<>p_id and not r.deleted and r.type in ('iv','pilp') and r.caserne=p_caserne
          and (r.data->>'_numMois')~'^[0-9]+$'
          and substring(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g') from 1 for 6)=numbered_month;
        allocated_number:=public.agai_allocate_number('month:'||p_caserne,numbered_month,(p_data->>'_numMois')::bigint,existing_max);
        p_data:=jsonb_set(p_data,'{_numMois}',to_jsonb(allocated_number),true);
      end if;
    end if;
  end if;


  -- AGAI_FINAL_NUMBERING_V1 / AGAI_PILP_LINKED_NUMBERING_V2 / AGAI_COUNTED_NUMBERING_V1 : seuls les dossiers terminés consomment le
  -- compteur définitif. Les numéros reçus au départ restent provisoires.
  if current_exists and current_status='terminee' and incoming_status='terminee'
     and current_row.data->>'_numberFinalized'='true' then
    -- Une ancienne copie hors ligne ne peut pas réécrire le numéro final.
    p_data:=jsonb_set(p_data,'{_numCaserne}',coalesce(current_row.data->'_numCaserne','null'::jsonb),true);
    p_data:=jsonb_set(p_data,'{_numMois}',coalesce(current_row.data->'_numMois','null'::jsonb),true);
    p_data:=jsonb_set(p_data,'{_numGlobal}',coalesce(current_row.data->'_numGlobal','null'::jsonb),true);
    p_data:=jsonb_set(p_data,'{_numberingScheme}',to_jsonb('dual-v1'::text),true);
    p_data:=jsonb_set(p_data,'{_numberFinalized}','true'::jsonb,true);
  end if;
  if incoming_status='terminee' and not coalesce(p_deleted,false)
     and coalesce(p_data->>'_isRenfort','false')<>'true'
     and coalesce(p_data->>'_lienPilpSourceId','')='' and (p_caserne<>'CIS05' or (coalesce(p_data->>'_refugeAnimalier','false')<>'true' and (p_type<>'iv' or coalesce(p_data->>'_isPilip','false')<>'true')))
     and (not current_exists or current_status<>'terminee'
       or (coalesce(current_row.data->>'_numberFinalized','false')<>'true'
           and coalesce(p_data->>'_numberingScheme','')='dual-v1')) then
    perform pg_advisory_xact_lock(hashtext('agai-numbering'));
    numbered_stamp := regexp_replace(coalesce(p_data->>'_numberedAtStart',p_data->>'h',''),'[^0-9]','','g');
    numbered_year := substring(numbered_stamp from 1 for 4);
    numbered_month := substring(numbered_stamp from 1 for 6);
    if numbered_year !~ '^[0-9]{4}$' or numbered_month !~ '^[0-9]{6}$' then
      raise exception using errcode='22023', message='AGAI_INVALID_NUMBERING_PERIOD';
    end if;

    select coalesce(max((r.data->>'_numCaserne')::bigint),0) into existing_max
    from public.records r
    where r.id<>p_id and not r.deleted and r.type in ('iv','pilp')
      and coalesce(r.data->>'_lienPilpSourceId','')='' and (r.caserne<>'CIS05' or (coalesce(r.data->>'_refugeAnimalier','false')<>'true' and coalesce(r.data->>'_isRenfort','false')<>'true' and (r.type<>'iv' or coalesce(r.data->>'_isPilip','false')<>'true'))) and (coalesce(r.data->>'_numberingScheme','')<>'dual-v1' or r.data->>'_numberFinalized'='true')
      and r.caserne=p_caserne and r.data->>'s'='terminee'
      and (r.data->>'_numCaserne')~'^[0-9]+$'
      and substring(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g') from 1 for 4)=numbered_year;
    allocated_number:=public.agai_allocate_number('final-ut:'||p_caserne,numbered_year,1,existing_max);
    p_data:=jsonb_set(p_data,'{_numCaserne}',to_jsonb(allocated_number),true);

    select coalesce(max((r.data->>'_numMois')::bigint),0) into existing_max
    from public.records r
    where r.id<>p_id and not r.deleted and r.type in ('iv','pilp')
      and coalesce(r.data->>'_lienPilpSourceId','')='' and (r.caserne<>'CIS05' or (coalesce(r.data->>'_refugeAnimalier','false')<>'true' and coalesce(r.data->>'_isRenfort','false')<>'true' and (r.type<>'iv' or coalesce(r.data->>'_isPilip','false')<>'true'))) and (coalesce(r.data->>'_numberingScheme','')<>'dual-v1' or r.data->>'_numberFinalized'='true')
      and r.caserne=p_caserne and r.data->>'s'='terminee'
      and (r.data->>'_numMois')~'^[0-9]+$'
      and substring(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g') from 1 for 6)=numbered_month;
    allocated_number:=public.agai_allocate_number('final-month:'||p_caserne,numbered_month,1,existing_max);
    p_data:=jsonb_set(p_data,'{_numMois}',to_jsonb(allocated_number),true);

    if coalesce(p_data->>'_numGlobal',current_row.data->>'_numGlobal','')<>'' then
      select coalesce(max((r.data->>'_numGlobal')::bigint),0) into existing_max
      from public.records r
      where r.id<>p_id and not r.deleted and r.type in ('iv','pilp')
        and coalesce(r.data->>'_lienPilpSourceId','')='' and (r.caserne<>'CIS05' or (coalesce(r.data->>'_refugeAnimalier','false')<>'true' and coalesce(r.data->>'_isRenfort','false')<>'true' and (r.type<>'iv' or coalesce(r.data->>'_isPilip','false')<>'true'))) and (coalesce(r.data->>'_numberingScheme','')<>'dual-v1' or r.data->>'_numberFinalized'='true')
        and r.data->>'s'='terminee'
        and (r.data->>'_numGlobal')~'^[0-9]+$'
        and substring(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g') from 1 for 4)=numbered_year;
      allocated_number:=public.agai_allocate_number('final-global',numbered_year,1,existing_max);
      p_data:=jsonb_set(p_data,'{_numGlobal}',to_jsonb(allocated_number),true);
    end if;
    p_data:=jsonb_set(p_data,'{_numberingScheme}',to_jsonb('dual-v1'::text),true);
    p_data:=jsonb_set(p_data,'{_numberFinalized}','true'::jsonb,true);
  end if;

  p_data := jsonb_set(p_data,'{_serverRevision}',to_jsonb(current_record_revision+1),true);

  insert into public.records(id,caserne,type,data,deleted,updated_by,updated_at)
  values(p_id,p_caserne,p_type,p_data,coalesce(p_deleted,false),coalesce(p_updated_by,''),now())
  on conflict(id) do update set
    caserne=excluded.caserne,type=excluded.type,data=excluded.data,deleted=excluded.deleted,
    updated_by=excluded.updated_by,updated_at=now();

  insert into public.agai_operation_log(
    record_id,caserne,record_type,action_type,previous_status,new_status,
    previous_revision,new_revision,updated_by,device_id,app_version,action_id
  ) values (
    p_id,p_caserne,p_type,
    case when current_status is distinct from incoming_status then 'status-transition' else 'update' end,
    nullif(current_status,''),nullif(incoming_status,''),current_revision,incoming_revision,
    p_updated_by,p_device_id,p_app_version,p_action_id
  );

  return jsonb_build_object('ok',true,'id',p_id,'revision',incoming_revision,'recordRevision',current_record_revision+1,'status',incoming_status,'data',p_data);
end;
$function$;

CREATE OR REPLACE FUNCTION agai_private.start_renfort(p_id uuid, p_members text[], p_vehicle text, p_action_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor record;
  request_row public.agai_renfort_requests%rowtype;
  source_row public.records%rowtype;
  local_id text;
  local_data jsonb;
  crew_data jsonb;
  member_count integer;
  valid_members integer;
  started_at_local text := to_char(now() at time zone 'Europe/Paris','YYYYMMDD_HH24MI');
  started_hour text := to_char(now() at time zone 'Europe/Paris','HH24:MI');
  clean_vehicle text := btrim(coalesce(p_vehicle,''));
  renfort_year text;
  existing_renfort_max bigint;
  allocated_renfort_number bigint;
begin
  if (select auth.role()) is distinct from 'authenticated'
     or (select auth.uid()) is null then
    raise exception 'AGAI_AUTH_REQUIRED';
  end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_operate,false) then
    raise exception 'AGAI_RENFORT_ACCESS_DENIED';
  end if;
  select * into request_row from public.agai_renfort_requests
    where id=p_id;
  if not found or (
    request_row.destination_caserne<>actor.caserne_id
    and actor.app_role<>'superadmin'
  ) then
    raise exception 'AGAI_RENFORT_ACCESS_DENIED';
  end if;
  select * into source_row from public.records
    where id=request_row.source_record_id for update;
  select * into request_row from public.agai_renfort_requests
    where id=p_id for update;
  if not found
     or (request_row.destination_caserne<>actor.caserne_id
         and actor.app_role<>'superadmin')
     or request_row.source_record_id is distinct from source_row.id then
    raise exception 'AGAI_RENFORT_SOURCE_CHANGED';
  end if;
  select * into source_row from public.records
    where id=request_row.source_record_id for update;
  if not found or source_row.id is distinct from request_row.source_record_id then
    raise exception 'AGAI_RENFORT_SOURCE_CHANGED';
  end if;
  if not found or (
    request_row.destination_caserne<>actor.caserne_id
    and actor.app_role<>'superadmin'
  ) then
    raise exception 'AGAI_RENFORT_ACCESS_DENIED';
  end if;
  if request_row.status='en-cours' and request_row.start_key=p_action_key
     and p_action_key is not null then
    return jsonb_build_object('ok',true,'id',p_id,'status','en-cours',
                              'localRecordId',request_row.local_record_id);
  end if;
  if request_row.status<>'accepte' or p_action_key is null then
    raise exception 'AGAI_RENFORT_ALREADY_PROCESSED';
  end if;
  member_count:=coalesce(cardinality(p_members),0);
  if member_count<1 or member_count>4
     or (select count(distinct m) from unnest(p_members) m)<>member_count
     or exists(select 1 from unnest(p_members) m
               where m is null or m !~ '^[a-z0-9._-]{3,80}$')
     or length(clean_vehicle)>60
     or (request_row.kind='complet' and clean_vehicle='')
     or (request_row.kind='personnel' and clean_vehicle<>'') then
    raise exception 'AGAI_RENFORT_INVALID_CREW';
  end if;
  select count(*) into valid_members
  from unnest(p_members) member
  join public.agai_identity_credentials credentials
    on credentials.login=member
   and credentials.caserne_id=request_row.destination_caserne
   and credentials.active
  left join public.agai_personnel_access personnel on personnel.login=member
  where not (
    coalesce(personnel.status,'actif') in
      ('arret','disponibilite','suspension','demission','licenciement','retraite','mutation')
    and personnel.starts_on <= (now() at time zone 'Europe/Paris')::date
    and (personnel.ends_on is null
         or (now() at time zone 'Europe/Paris')::date <= personnel.ends_on)
  );
  if valid_members<>member_count then
    raise exception 'AGAI_RENFORT_PERSONNEL_UNAVAILABLE';
  end if;
  if source_row.id is null or source_row.deleted
     or source_row.type<>'iv'
     or source_row.caserne<>request_row.source_caserne
     or source_row.data->>'s' not in ('selectionne','en-cours') then
    raise exception 'AGAI_RENFORT_SOURCE_CLOSED';
  end if;
  if clean_vehicle<>'' and not exists (
    select 1 from public.records configuration
    cross join lateral jsonb_array_elements_text(
      case when jsonb_typeof(configuration.data->'astrConfig'->'engins')='array'
        then configuration.data->'astrConfig'->'engins'
        else '[]'::jsonb end) configured(name)
    where configuration.id=request_row.destination_caserne||'__config__main'
      and configuration.caserne=request_row.destination_caserne
      and configuration.type='config' and not configuration.deleted
      and lower(btrim(configured.name))=lower(clean_vehicle)
  ) then
    raise exception 'AGAI_RENFORT_VEHICLE_UNKNOWN';
  end if;
  -- Un seul départ de renfort à la fois par caserne, puis contrôle
  -- des ressources sur les fiches actives enregistrées côté serveur.
  perform pg_advisory_xact_lock(hashtext(
    'agai-renfort-start-station:'||request_row.destination_caserne));
  if exists (
    select 1 from public.records active
    where active.caserne=request_row.destination_caserne
      and active.type in ('iv','pilp') and not active.deleted
      and active.data->>'s'='en-cours'
      and (
        agai_private.renfort_active_member_logins(active.data) && p_members
        or (clean_vehicle<>''
          and lower(clean_vehicle)=any(
            agai_private.renfort_active_vehicle_names(active.data)))
      )
  ) then
    raise exception 'AGAI_RENFORT_RESOURCES_BUSY';
  end if;
  select jsonb_agg(jsonb_build_object(
    'login',member,
    'role',case member_order when 1 then 'Chef d’agrès'
                         when 2 then 'Conducteur' else 'Équipier' end,
    'nom',coalesce(person.data->>'nom',''),
    'prenom',coalesce(person.data->>'prenom',''),
    'grade',coalesce(person.data->>'grade',''),
    'hDebut',started_hour
  ) order by member_order) into crew_data
  from unnest(p_members) with ordinality as members(member,member_order)
  left join public.records person
    on person.id=request_row.destination_caserne||'__user__'||members.member
   and person.type='user' and not person.deleted;

  renfort_year:=left(started_at_local,4);
  select coalesce(max(case
    when (r.data->>'_numRenfort')~'^[0-9]{1,12}$'
    then (r.data->>'_numRenfort')::bigint else 0 end),0)
    into existing_renfort_max
  from public.records r
  where r.caserne=request_row.destination_caserne
    and r.type='iv' and not r.deleted
    and r.data->>'_isRenfort'='true'
    and r.data->>'s' in ('en-cours','terminee')
    and left(regexp_replace(coalesce(r.data->>'_numberedAtStart',r.data->>'h',''),'[^0-9]','','g'),4)=renfort_year;
  allocated_renfort_number:=public.agai_allocate_number(
    'renfort:'||request_row.destination_caserne,renfort_year,1,existing_renfort_max);
  local_id:=request_row.destination_caserne||'__iv__RENFORT_'||replace(p_id::text,'-','');
  local_data:=jsonb_build_object(
    'id','RENFORT_'||replace(p_id::text,'-',''),
    '_isRenfort',true,
    '_renfortId',p_id::text,
    '_caserneSource',request_row.source_caserne,
    '_ivSourceId',request_row.source_snapshot->>'ivId',
    'h',started_at_local,
    '_numberedAtStart',started_at_local,
    '_numRenfort',allocated_renfort_number,
    '_numGlobal',source_row.data->'_numGlobal',
    'n',request_row.source_snapshot->>'ivNature',
    'com',request_row.source_snapshot->>'ivCommune',
    'adr',request_row.source_snapshot->>'ivAdresse',
    'addr',request_row.source_snapshot->>'ivAdresse',
    'req',request_row.source_snapshot->>'requerant',
    'tel',request_row.source_snapshot->>'telephone',
    's','en-cours',
    '_statusRevision',1,
    'agr',p_members[1],
    '_hDebut',started_hour,
    '_equipage1',crew_data,
    '_personnel',to_jsonb(p_members),
    'eng',clean_vehicle,
    'op',actor.login,
    'tl',jsonb_build_array(jsonb_build_object(
      's','en-cours','h',started_at_local,'who',actor.login,
      'note','Renfort depuis '||request_row.source_caserne))
  );
  perform public.agai_atomic_upsert_record_auth(
    local_id,request_row.destination_caserne,'iv',local_data,false,
    actor.login,0,0,'','renfort-auth','renfort-start:'||p_action_key::text);
  update public.agai_renfort_requests
    set status='en-cours',start_key=p_action_key,local_record_id=local_id,
        crew=crew_data,vehicle=clean_vehicle,started_by=actor.login,
        started_at=now(),updated_at=now()
    where id=p_id;
  return jsonb_build_object('ok',true,'id',p_id,'status','en-cours',
                            'localRecordId',local_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.agai_atomic_upsert_record_auth(p_id text, p_caserne text, p_type text, p_data jsonb, p_deleted boolean DEFAULT false, p_updated_by text DEFAULT ''::text, p_expected_revision bigint DEFAULT 0, p_expected_record_revision bigint DEFAULT 0, p_device_id text DEFAULT ''::text, p_app_version text DEFAULT ''::text, p_action_id text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor record;
  target public.records%rowtype;
begin
  if auth.role() is distinct from 'authenticated' then
    raise exception 'AGAI_AUTH_REQUIRED';
  end if;
  if p_type not in ('iv','pilp') or p_id is null or p_caserne is null
     or p_data is null or left(p_id,length(p_caserne||'__'||p_type||'__'))
       <> p_caserne||'__'||p_type||'__' then
    raise exception 'AGAI_INVALID_RECORD';
  end if;
  if exists (select 1 from agai_private.purged_operational_record_ids
    where id=p_id) then
    raise exception 'AGAI_PURGED_RECORD';
  end if;
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_operate,false)
     or (actor.caserne_id<>p_caserne and actor.app_role<>'superadmin') then
    raise exception 'AGAI_WRITE_FORBIDDEN';
  end if;

  if coalesce(p_deleted,false) then
    if actor.app_role<>'superadmin' then
      raise exception 'AGAI_SUPERADMIN_REQUIRED';
    end if;
    select * into target from public.records where id=p_id;
    if not found or target.caserne<>p_caserne or target.type<>p_type
       or target.data->>'id' is distinct from p_data->>'id' then
      raise exception 'AGAI_DELETE_TARGET_MISMATCH';
    end if;
    if not target.deleted and target.data->>'s'='terminee'
       and ((target.data->>'_numCaserne') ~ '^[1-9][0-9]*$'
         or (target.data->>'_numMois') ~ '^[1-9][0-9]*$') then
      raise exception 'AGAI_DELETE_NUMBERED_RECORD_REQUIRES_REVIEW';
    end if;
  end if;

  return public.agai_atomic_upsert_record(
    p_id,p_caserne,p_type,p_data,p_deleted,actor.login,
    p_expected_revision,p_expected_record_revision,p_device_id,p_app_version,p_action_id
  );
end;
$function$;
