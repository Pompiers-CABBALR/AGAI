-- PREPARATION LOCALE : aucun appel d'installation sur la production.
-- Les nouvelles fonctions ne modifient jamais les piquets, validations ou équipes.
begin;
set local lock_timeout='2s';
set local statement_timeout='60s';

create table agai_private.personnel_feature_policy(
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  original_current_access text not null,
  original_start_renfort text not null
);
alter table agai_private.personnel_feature_policy enable row level security;
revoke all on agai_private.personnel_feature_policy from public,anon,authenticated,service_role;
insert into agai_private.personnel_feature_policy(singleton,original_current_access,original_start_renfort)
  values(true,pg_get_functiondef('agai_private.current_access()'::regprocedure),
    pg_get_functiondef('agai_private.start_renfort(uuid,text[],text,uuid)'::regprocedure));

-- L'adresse technique d'Auth est stable même après un changement de caserne.
-- Aucun mot de passe, utilisateur Auth ou email existant n'est réinitialisé.
alter table public.agai_identity_credentials add column auth_email_station text;

create table agai_private.training_station_grants(
  login text not null references public.agai_identity_credentials(login),
  caserne_id text not null check(caserne_id ~ '^CIS[0-9]{2,}$'),
  active boolean not null,revision bigint not null default 1,
  changed_at timestamptz not null default clock_timestamp(),changed_by text not null,
  primary key(login,caserne_id)
);
create index training_station_grants_active_idx on agai_private.training_station_grants(caserne_id,login) where active;
create table agai_private.training_station_grant_audit(
  id bigint generated always as identity primary key,
  login text not null,caserne_id text not null,old_active boolean,new_active boolean not null,
  changed_at timestamptz not null default clock_timestamp(),changed_by text not null
);
create table agai_private.career_transfers(
  id uuid primary key default gen_random_uuid(),action_key uuid not null unique,
  login text not null,source_caserne text not null,target_caserne text not null,
  effective_on date not null,requested_by text not null,requested_at timestamptz not null default clock_timestamp(),
  status text not null default 'requested' check(status in ('requested','approved','cancelled')),
  approved_by text,approved_at timestamptz,cancelled_by text,cancelled_at timestamptz,
  source_snapshot jsonb,destination_snapshot jsonb,previous_destination_snapshot jsonb,
  check(source_caserne<>target_caserne)
);
create unique index career_transfers_one_pending_idx on agai_private.career_transfers(login) where status='requested';
create index career_transfers_history_idx on agai_private.career_transfers(login,approved_at,id) where status='approved';
-- Un client ne peut pas fabriquer cette autorisation interne transactionnelle.
create table agai_private.career_transfer_write_scope(
  transaction_id bigint not null,login text not null,source_caserne text not null,target_caserne text not null,
  primary key(transaction_id,login)
);
do $$declare t text;begin
  foreach t in array array['training_station_grants','training_station_grant_audit','career_transfers','career_transfer_write_scope'] loop
    execute format('alter table agai_private.%I enable row level security',t);
    execute format('revoke all on agai_private.%I from public,anon,authenticated,service_role',t);
  end loop;
end$$;

-- Copie exacte du contrôle existant : PIN, statut, mot de passe provisoire et
-- session Auth restent vérifiés avant de considérer un droit supplémentaire.
do $$declare definition text;begin
  select original_current_access into definition from agai_private.personnel_feature_policy where singleton;
  if position('password_session_allowed' in definition)=0 then
    raise exception 'AGAI_PERSONNEL_CURRENT_ACCESS_SOURCE_DRIFT';
  end if;
  definition:=replace(definition,'FUNCTION agai_private.current_access()','FUNCTION agai_private.personnel_base_access()');
  execute definition;
end$$;
revoke all on function agai_private.personnel_base_access() from public,anon,authenticated,service_role;

create function agai_private.operational_context_station()
returns text language sql stable set search_path='' as $$
  select nullif(coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb->>'x-agai-operational-caserne','');
$$;
revoke all on function agai_private.operational_context_station() from public,anon;
grant execute on function agai_private.operational_context_station() to authenticated;

create or replace function agai_private.current_access()
returns table(login text,caserne_id text,app_role text,can_login boolean,can_operate boolean)
language sql stable security definer set search_path='' as $$
  select base.login,
    coalesce(request.station,base.caserne_id),
    case when request.station is not null and request.station<>base.caserne_id then 'agent' else base.app_role end,
    base.can_login,base.can_operate
  from agai_private.personnel_base_access() base
  cross join lateral (select agai_private.operational_context_station() as station) request
  where request.station is null or request.station=base.caserne_id
    or (base.app_role='responsable_formation'
      and exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled)
      and exists(select 1 from agai_private.training_station_grants g
        join public.agai_identity_credentials c on c.login=g.login
        where g.login=base.login and g.caserne_id=request.station and g.active
          and c.active and c.app_role='responsable_formation'));
$$;

create function agai_private.personnel_operational_write(p_station text,p_type text)
returns boolean language sql stable security definer set search_path='' as $$
  select agai_private.operational_context_station() is null
    or exists(select 1 from agai_private.current_access() a where a.can_login and a.can_operate
      and a.caserne_id=p_station and p_type in ('iv','pilp','renfort','login'));
$$;
revoke all on function agai_private.personnel_operational_write(text,text) from public,anon;
grant execute on function agai_private.personnel_operational_write(text,text) to authenticated;
create policy agai_personnel_operational_insert on public.records as restrictive for insert to authenticated
  with check(agai_private.personnel_operational_write(caserne,type));
create policy agai_personnel_operational_update on public.records as restrictive for update to authenticated
  using(agai_private.personnel_operational_write(caserne,type)) with check(agai_private.personnel_operational_write(caserne,type));

create function agai_private.personnel_station_grants(p_login text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.personnel_base_access();
  if not found or not coalesce(actor.can_login,false) then raise exception 'AGAI_PERSONNEL_FORBIDDEN' using errcode='42501';end if;
  if p_login is not null and (actor.app_role<>'superadmin' or not actor.can_operate) then
    raise exception 'AGAI_PERSONNEL_SUPERADMIN_REQUIRED' using errcode='42501';end if;
  select jsonb_build_object('login',c.login,'homeStation',c.caserne_id,
    'stations',jsonb_build_array(c.caserne_id)||coalesce((select jsonb_agg(g.caserne_id order by g.caserne_id)
      from agai_private.training_station_grants g where g.login=c.login and g.active and g.caserne_id<>c.caserne_id),'[]'::jsonb),
    'grants',coalesce((select jsonb_agg(jsonb_build_object('caserne_id',g.caserne_id,'active',g.active,'revision',g.revision)
      order by g.caserne_id) from agai_private.training_station_grants g where g.login=c.login),'[]'::jsonb),
    'history',case when actor.app_role='superadmin' then coalesce((select jsonb_agg(to_jsonb(h) order by h.id desc)
      from agai_private.training_station_grant_audit h where h.login=c.login),'[]'::jsonb) else '[]'::jsonb end) into result
  from public.agai_identity_credentials c
  where c.login=coalesce(p_login,actor.login) and c.active and c.app_role='responsable_formation'
    and exists(select 1 from public.agai_auth_links l where l.login=c.login and l.caserne_id=c.caserne_id and l.app_role=c.app_role)
    and exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled);
  return coalesce(result,'{}'::jsonb);
end;$$;

create function agai_private.personnel_station_grant_set(p_login text,p_station text,p_enabled boolean,p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record; previous agai_private.training_station_grants;
begin
  select * into actor from agai_private.personnel_base_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false) or actor.app_role<>'superadmin' then
    raise exception 'AGAI_PERSONNEL_SUPERADMIN_REQUIRED' using errcode='42501';end if;
  if p_enabled is null or p_expected_revision is null or not agai_private.fmpa_station_exists(p_station)
    or not exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled)
    or not exists(select 1 from public.agai_identity_credentials c join public.agai_auth_links l on l.login=c.login
      where c.login=p_login and c.active and c.app_role='responsable_formation' and c.caserne_id<>p_station
        and l.caserne_id=c.caserne_id and l.app_role=c.app_role) then
    raise exception 'AGAI_PERSONNEL_INVALID_GRANT' using errcode='22023';end if;
  perform pg_advisory_xact_lock(hashtext('AGAI_STAFF_GRANT_'||p_login||'_'||p_station));
  select * into previous from agai_private.training_station_grants where login=p_login and caserne_id=p_station for update;
  -- Une réponse perdue peut être retentée, sans refaire un journal ni réactiver un droit retiré entre-temps.
  if previous.active is not distinct from p_enabled and previous.revision=p_expected_revision+1 then
    return agai_private.personnel_station_grants(p_login);end if;
  if coalesce(previous.revision,0)<>p_expected_revision then raise exception 'AGAI_PERSONNEL_STALE_GRANT' using errcode='40001';end if;
  insert into agai_private.training_station_grants(login,caserne_id,active,changed_by)
    values(p_login,p_station,p_enabled,actor.login)
    on conflict(login,caserne_id) do update set active=excluded.active,revision=agai_private.training_station_grants.revision+1,
      changed_at=clock_timestamp(),changed_by=excluded.changed_by;
  insert into agai_private.training_station_grant_audit(login,caserne_id,old_active,new_active,changed_by)
    values(p_login,p_station,previous.active,p_enabled,actor.login);
  return agai_private.personnel_station_grants(p_login);
end;$$;

create function agai_private.personnel_external_roster(p_station text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false) or (actor.app_role<>'superadmin' and actor.caserne_id<>p_station) then
    raise exception 'AGAI_PERSONNEL_FORBIDDEN' using errcode='42501';end if;
  select coalesce(jsonb_agg(jsonb_build_object('l',c.login,'nom',c.last_name,'prenom',c.first_name,
    'grade',r.data->>'grade','gradeHistory',coalesce(r.data->'gradeHistory','[]'::jsonb),
    'fonction',r.data->>'fonction','fonction2',r.data->>'fonction2',
    'rights',coalesce((select jsonb_agg(v) from jsonb_array_elements_text(coalesce(r.data->'rights','[]'::jsonb)) v
      where v in ('Prise d''appel','Interventions','Chef d''agrès','Tireur PILP','Historique complet')),'[]'::jsonb),
    'caserneId',p_station,'_operationalHome',c.caserne_id,'_operationalExternal',true,
    '_operationalBlocked',not public.agai_personnel_can_operate(c.login,(now() at time zone 'Europe/Paris')::date),
    'appRole','agent','rl','Utilisateur') order by c.login),'[]'::jsonb) into result
  from agai_private.training_station_grants g join public.agai_identity_credentials c on c.login=g.login
  join public.agai_auth_links l on l.login=c.login and l.caserne_id=c.caserne_id and l.app_role=c.app_role
  join public.records r on r.id=c.caserne_id||'__user__'||c.login and r.type='user' and not r.deleted
  where g.caserne_id=p_station and g.active and c.active and c.app_role='responsable_formation' and c.caserne_id<>p_station
    and exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled);
  return result;
end;$$;

create function agai_private.personnel_revoke_training_grants()
returns trigger language plpgsql security definer set search_path='' as $$
declare changed record;actor_login text;
begin
  if new.app_role='responsable_formation' and new.active and new.caserne_id=old.caserne_id then return new;end if;
  select a.login into actor_login from agai_private.personnel_base_access() a where a.can_login;
  for changed in update agai_private.training_station_grants set active=false,revision=revision+1,
      changed_at=clock_timestamp(),changed_by=coalesce(actor_login,'système') where login=new.login and active
      returning caserne_id
  loop
    insert into agai_private.training_station_grant_audit(login,caserne_id,old_active,new_active,changed_by)
      values(new.login,changed.caserne_id,true,false,coalesce(actor_login,'système'));
  end loop;
  return new;
end;$$;
create trigger agai_personnel_revoke_training_grants after update of app_role,active,caserne_id on public.agai_identity_credentials
  for each row execute function agai_private.personnel_revoke_training_grants();

create function agai_private.personnel_piquet_conflicts(p_login text,p_station text,p_on date)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.records cfg
    cross join lateral jsonb_each(coalesce(cfg.data->'piquets','{}'::jsonb)) week
    cross join lateral jsonb_array_elements(case when jsonb_typeof(week.value)='array' then week.value else '[]'::jsonb end) slot
    where cfg.type='config' and cfg.caserne=p_station and not cfg.deleted and week.key ~ '^[0-9]{8}$'
      and to_date(week.key,'YYYYMMDD')+6>=p_on
      and (case when coalesce(slot->>'jour','') ~ '^[0-6]$'
        then to_date(week.key,'YYYYMMDD')+(slot->>'jour')::int+1>=p_on
        when array_position(array['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],slot->>'jour') is not null
        then to_date(week.key,'YYYYMMDD')+array_position(array['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'],slot->>'jour')
          -1+case when coalesce(slot->>'fin','00:00')<=coalesce(slot->>'debut','00:00') then 1 else 0 end>=p_on
        else true end)
      and (slot->>'chefAgres'=p_login or slot->>'conducteur'=p_login or slot->>'chefEquipe'=p_login
        or slot->>'stagiaire'=p_login or exists(select 1 from jsonb_array_elements(
          case when jsonb_typeof(slot->'membres')='array' then slot->'membres' else '[]'::jsonb end) m where m->>'login'=p_login)));
$$;

create function agai_private.personnel_transfer_request(p_login text,p_target text,p_date date,p_action_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;c public.agai_identity_credentials; item agai_private.career_transfers;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false) or actor.app_role not in ('superadmin','administrateur_caserne') then
    raise exception 'AGAI_PERSONNEL_FORBIDDEN' using errcode='42501';end if;
  if p_date is null or p_date<(now() at time zone 'Europe/Paris')::date or p_action_key is null
    or not agai_private.fmpa_station_exists(p_target)
    or not exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled) then
    raise exception 'AGAI_PERSONNEL_INVALID_TRANSFER' using errcode='22023';end if;
  perform pg_advisory_xact_lock(hashtext('AGAI_PERSONNEL_'||p_login));
  select * into item from agai_private.career_transfers where action_key=p_action_key;
  if found then
    if item.login<>p_login or item.target_caserne<>p_target or item.effective_on<>p_date
      or (actor.app_role<>'superadmin' and item.source_caserne<>actor.caserne_id) then
      raise exception 'AGAI_PERSONNEL_ACTION_KEY_REUSED' using errcode='22023';end if;
    return jsonb_build_object('id',item.id,'status',item.status);
  end if;
  select * into c from public.agai_identity_credentials where login=p_login and active for update;
  if not found or c.login=actor.login or c.app_role in ('superadmin','chef_corps') or c.caserne_id=p_target
    or (actor.app_role<>'superadmin' and actor.caserne_id<>c.caserne_id)
    or not exists(select 1 from public.agai_auth_links l where l.login=c.login and l.caserne_id=c.caserne_id and l.app_role=c.app_role)
    or not exists(select 1 from public.records r where r.id=c.caserne_id||'__user__'||c.login and not r.deleted) then
    raise exception 'AGAI_PERSONNEL_INVALID_TRANSFER' using errcode='22023';end if;
  insert into agai_private.career_transfers(action_key,login,source_caserne,target_caserne,effective_on,requested_by)
    values(p_action_key,c.login,c.caserne_id,p_target,p_date,actor.login) returning * into item;
  return jsonb_build_object('id',item.id,'status',item.status);
end;$$;

create function agai_private.personnel_transfers_read()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor record;result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false) or actor.app_role not in ('superadmin','administrateur_caserne') then
    raise exception 'AGAI_PERSONNEL_FORBIDDEN' using errcode='42501';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'login',t.login,'source',t.source_caserne,'target',t.target_caserne,
    'effective_on',t.effective_on,'status',t.status,'requested_by',t.requested_by,'approved_by',t.approved_by,
    'source_updated_at',r.updated_at,'nom',r.data->>'nom','prenom',r.data->>'prenom') order by t.requested_at desc),'[]'::jsonb)
    into result from agai_private.career_transfers t
    left join public.records r on r.id=t.source_caserne||'__user__'||t.login and not r.deleted
    where actor.app_role='superadmin' or actor.caserne_id in (t.source_caserne,t.target_caserne);
  return result;
end;$$;

create function agai_private.personnel_transfer_approve(p_id uuid,p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;t agai_private.career_transfers;c public.agai_identity_credentials;
  src public.records;dst public.records;historical jsonb;incoming jsonb;event jsonb;rights jsonb;member text;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false) or actor.app_role<>'superadmin' then
    raise exception 'AGAI_PERSONNEL_SUPERADMIN_REQUIRED' using errcode='42501';end if;
  if not exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled) then
    raise exception 'AGAI_PERSONNEL_DISABLED';end if;
  -- Même verrou que les départs atomiques existants : le contrôle des
  -- engagements et le changement de caserne ne se croisent pas à mi-écriture.
  perform pg_advisory_xact_lock(hashtext('agai-active-engagements'));
  select * into t from agai_private.career_transfers where id=p_id;
  if not found then raise exception 'AGAI_PERSONNEL_UNKNOWN_TRANSFER';end if;
  perform pg_advisory_xact_lock(hashtext('AGAI_PERSONNEL_'||t.login));
  select * into t from agai_private.career_transfers where id=p_id for update;
  if t.status='approved' then return jsonb_build_object('id',t.id,'status',t.status);end if;
  if t.status<>'requested' or t.effective_on<>(now() at time zone 'Europe/Paris')::date then
    raise exception 'AGAI_PERSONNEL_EFFECTIVE_DATE_REQUIRED';end if;
  select * into c from public.agai_identity_credentials where login=t.login for update;
  if not found or not c.active or c.caserne_id<>t.source_caserne or c.app_role in ('superadmin','chef_corps')
    or c.login=actor.login then raise exception 'AGAI_PERSONNEL_ACCOUNT_CHANGED';end if;
  if exists(select 1 from public.agai_personnel_access s where s.login=t.login
    and s.status in ('demission','licenciement','retraite') and s.starts_on<=t.effective_on
    and (s.ends_on is null or s.ends_on>=t.effective_on)) then
    raise exception 'AGAI_PERSONNEL_ACCOUNT_REACTIVATION_REQUIRED';end if;
  perform 1 from public.agai_auth_links where login=c.login and caserne_id=c.caserne_id and app_role=c.app_role for update;
  if not found then raise exception 'AGAI_PERSONNEL_AUTH_LINK_CHANGED';end if;
  select * into src from public.records where id=t.source_caserne||'__user__'||t.login and not deleted for update;
  if not found or p_expected_updated_at is null or src.updated_at<>p_expected_updated_at
    or src.data ? '_personnelTransferredOut' then raise exception 'AGAI_PERSONNEL_STALE_DOSSIER' using errcode='40001';end if;
  select * into dst from public.records where id=t.target_caserne||'__user__'||t.login for update;
  if found and (dst.deleted or not exists(select 1 from agai_private.career_transfers prior
    where prior.id::text=dst.data->'_personnelTransferredOut'->>'requestId' and prior.status='approved'
      and prior.source_caserne=t.target_caserne and prior.login=t.login)) then
    raise exception 'AGAI_PERSONNEL_TARGET_ALREADY_ACTIVE';end if;
  if agai_private.personnel_piquet_conflicts(t.login,t.source_caserne,t.effective_on)
    or agai_private.personnel_piquet_conflicts(t.login,t.target_caserne,t.effective_on) then
    raise exception 'AGAI_PERSONNEL_FUTURE_PIQUETS_REVIEW_REQUIRED';end if;
  if exists(select 1 from public.records r where r.type in ('iv','pilp') and not r.deleted
    and r.data->>'s' in ('en-cours','selectionne') and t.login=any(public.agai_record_personnel(r.data))) then
    raise exception 'AGAI_PERSONNEL_OPEN_OPERATION';end if;
  if exists(select 1 from public.records r where r.type='astrTelDuty' and r.caserne=t.source_caserne and not r.deleted
    and r.data->>'login'=t.login and left(regexp_replace(coalesce(r.data->>'end','99991231'),'[^0-9]','','g'),8)>=to_char(t.effective_on,'YYYYMMDD')) then
    raise exception 'AGAI_PERSONNEL_FUTURE_PHONE_REVIEW_REQUIRED';end if;
  -- Une ancienne responsabilité d'équipe à l'arrivée doit être examinée
  -- explicitement, jamais réactivée par la seule présence du même identifiant.
  if exists(select 1 from public.records r where r.type='equipe' and r.caserne=t.target_caserne and not r.deleted
    and (r.data->>'resp'=t.login or exists(select 1 from jsonb_array_elements(coalesce(r.data->'compositionHistory','[]'::jsonb)) h
      where h->>'resp'=t.login and coalesce(h->>'effectiveWeek','99999999')>=to_char(t.effective_on-7,'YYYYMMDD')))) then
    raise exception 'AGAI_PERSONNEL_TARGET_TEAM_ROLE_REVIEW_REQUIRED';end if;
  event:=jsonb_build_object('status','mutation','start',t.effective_on,'source',t.source_caserne,'target',t.target_caserne,
    'actor',actor.login,'requestId',t.id,'recordedAt',clock_timestamp());
  historical:=(src.data-array['p','password_hash','passwordHash'])||jsonb_build_object(
    '_personnelTransferredOut',jsonb_build_object('start',t.effective_on,'target',t.target_caserne,'approvedBy',actor.login,'requestId',t.id),
    '_personnelHistory',coalesce(src.data->'_personnelHistory','[]'::jsonb)||jsonb_build_array(event));
  select coalesce(jsonb_agg(v order by ord),'[]'::jsonb) into rights
    from jsonb_array_elements_text(coalesce(src.data->'rights','[]'::jsonb)) with ordinality item(v,ord) where v<>'Administration';
  incoming:=(src.data-array['p','password_hash','passwordHash','_personnelTransferredOut','_personnelTransferRequest','role','_isSA'])
    ||jsonb_build_object('caserneId',t.target_caserne,'appRole','agent','rl','Utilisateur','responsableFormation',false,
      'rights',rights,'_personnelLocalRolesReset',true,
      '_personnelTransferredIn',jsonb_build_object('start',t.effective_on,'source',t.source_caserne,'approvedBy',actor.login,'requestId',t.id),
      '_personnelArrivalId',t.id,'_personnelHistory',historical->'_personnelHistory');
  if incoming->>'fonction' in ('Chef de centre','Adjoint au chef de centre') then
    incoming:=incoming||jsonb_build_object('fonction','Équipier','fonction2','');end if;
  insert into agai_private.career_transfer_write_scope values(txid_current(),t.login,t.source_caserne,t.target_caserne);
  update agai_private.career_transfers set source_snapshot=historical,destination_snapshot=incoming,
    previous_destination_snapshot=dst.data,status='approved',approved_by=actor.login,approved_at=clock_timestamp() where id=t.id;
  update public.records set data=historical,updated_by=actor.login,updated_at=clock_timestamp() where id=src.id;
  insert into public.records(id,caserne,type,data,deleted,updated_at,updated_by)
    values(t.target_caserne||'__user__'||t.login,t.target_caserne,'user',incoming,false,clock_timestamp(),actor.login)
    on conflict(id) do update set data=excluded.data,deleted=false,updated_at=excluded.updated_at,updated_by=excluded.updated_by;
  update public.agai_identity_credentials set auth_email_station=coalesce(auth_email_station,caserne_id),
    caserne_id=t.target_caserne,app_role='agent',source_updated_at=clock_timestamp() where login=t.login;
  update public.agai_auth_links set caserne_id=t.target_caserne,app_role='agent' where login=t.login;
  -- Les statuts et historiques d'absence sont indexés par identité stable : ils
  -- ne sont ni annulés ni réinitialisés lors du changement de caserne.
  update agai_private.training_station_grants set active=false,revision=revision+1,changed_at=clock_timestamp(),changed_by=actor.login
    where login=t.login and active;
  delete from agai_private.career_transfer_write_scope where transaction_id=txid_current() and login=t.login;
  return jsonb_build_object('id',t.id,'status','approved','login',t.login,'source',t.source_caserne,'target',t.target_caserne);
end;$$;

create function agai_private.personnel_transfer_cancel(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor record;t agai_private.career_transfers;
begin
  select * into actor from agai_private.current_access();
  select * into t from agai_private.career_transfers where id=p_id for update;
  if actor.login is null or not coalesce(actor.can_login and actor.can_operate,false)
    or (actor.app_role<>'superadmin' and not (actor.app_role='administrateur_caserne' and actor.caserne_id=t.source_caserne)) then
    raise exception 'AGAI_PERSONNEL_FORBIDDEN' using errcode='42501';end if;
  if t.id is null or t.status='approved' then raise exception 'AGAI_PERSONNEL_ALREADY_PROCESSED';end if;
  update agai_private.career_transfers set status='cancelled',cancelled_by=actor.login,cancelled_at=clock_timestamp() where id=t.id;
  return jsonb_build_object('id',t.id,'status','cancelled');
end;$$;

create function agai_private.personnel_career_read(p_login text,p_station text,p_before bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare actor record;profile jsonb;profile_updated_at timestamptz;cutoff timestamptz;events jsonb;visits jsonb;next_before bigint;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false) or actor.app_role not in ('superadmin','administrateur_caserne')
    or (actor.app_role<>'superadmin' and actor.caserne_id<>p_station) then
    raise exception 'AGAI_PERSONNEL_FORBIDDEN' using errcode='42501';end if;
  select r.data,r.updated_at into profile,profile_updated_at from public.records r where r.id=p_station||'__user__'||p_login and not r.deleted;
  if profile is null then raise exception 'AGAI_PERSONNEL_DOSSIER_NOT_FOUND';end if;
  if profile ? '_personnelTransferredOut' then
    select t.approved_at into cutoff from agai_private.career_transfers t
      where t.id::text=profile->'_personnelTransferredOut'->>'requestId' and t.login=p_login and t.source_caserne=p_station;
    if cutoff is null then raise exception 'AGAI_PERSONNEL_ARCHIVE_REVIEW_REQUIRED';end if;
  else cutoff:=clock_timestamp();end if;
  select coalesce(jsonb_agg(to_jsonb(t)-array['source_snapshot','destination_snapshot','previous_destination_snapshot','action_key']
    order by t.approved_at),'[]'::jsonb) into visits
    from agai_private.career_transfers t where t.login=p_login and t.status='approved' and t.approved_at<=cutoff;
  select coalesce(jsonb_agg(to_jsonb(e) order by e.id desc),'[]'::jsonb),case when count(*)=200 then min(e.id) else null end into events,next_before
    from (select a.id,a.occurred_at,a.caserne_id,a.actor_login,a.action,a.changes
      from public.agai_personnel_audit a where a.target_login=p_login and a.occurred_at<=cutoff
        and (p_before is null or a.id<p_before) order by a.id desc limit 200) e;
  return jsonb_build_object('profile',profile-array['p','password_hash','passwordHash'],'updatedAt',profile_updated_at,'visits',visits,'audit',events,'nextBefore',next_before);
end;$$;

create function agai_private.personnel_dossier_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare internal_write boolean;
begin
  if new.type<>'user' then return new;end if;
  if new.data ? '_operationalExternal' then raise exception 'AGAI_PERSONNEL_VIRTUAL_RECORD_FORBIDDEN';end if;
  select exists(select 1 from agai_private.career_transfer_write_scope s where s.transaction_id=txid_current()
    and s.login=new.data->>'l' and new.caserne in (s.source_caserne,s.target_caserne)) into internal_write;
  if internal_write then return new;end if;
  if tg_op='UPDATE' then
    if old.data ? '_personnelTransferredOut' and (new.data is distinct from old.data or new.deleted is distinct from old.deleted) then
      raise exception 'AGAI_PERSONNEL_ARCHIVE_IMMUTABLE';end if;
    if old.data->'_personnelArrivalId' is distinct from new.data->'_personnelArrivalId'
      or old.data->'_personnelTransferredIn' is distinct from new.data->'_personnelTransferredIn'
      or old.data->'_personnelTransferredOut' is distinct from new.data->'_personnelTransferredOut' then
      raise exception 'AGAI_PERSONNEL_STALE_DOSSIER' using errcode='40001';end if;
    if jsonb_path_query_array(coalesce(old.data->'_personnelHistory','[]'::jsonb),'$[*] ? (@.status == "mutation")')
      is distinct from jsonb_path_query_array(coalesce(new.data->'_personnelHistory','[]'::jsonb),'$[*] ? (@.status == "mutation")') then
      raise exception 'AGAI_PERSONNEL_MUTATION_HISTORY_IMMUTABLE';end if;
  elsif new.data ?| array['_personnelArrivalId','_personnelTransferredIn','_personnelTransferredOut'] then
    raise exception 'AGAI_PERSONNEL_TRANSFER_REQUIRES_RPC';
  end if;
  return new;
end;$$;
create trigger a_agai_personnel_dossier_guard before insert or update on public.records
  for each row when(new.type='user') execute function agai_private.personnel_dossier_guard();

create function agai_private.personnel_external_assignment_guard()
returns trigger language plpgsql security definer set search_path='' as $$
declare members text[];previous_members text[]:=array[]::text[];member text;c record;recheck_all boolean;
begin
  if new.deleted or new.type not in ('iv','pilp','astrTelDuty') then return new;end if;
  members:=case when new.type='astrTelDuty' then array[new.data->>'login'] else public.agai_record_personnel(new.data) end;
  recheck_all:=tg_op='INSERT';
  if tg_op='UPDATE' then
    previous_members:=case when new.type='astrTelDuty' then array[old.data->>'login'] else public.agai_record_personnel(old.data) end;
    recheck_all:=new.data->>'s'='en-cours' and old.data->>'s' is distinct from 'en-cours';
  end if;
  foreach member in array members loop
    if member is null or member='' or (not recheck_all and member=any(previous_members)) then continue;end if;
    select login,caserne_id,app_role,active into c from public.agai_identity_credentials where login=member;
    if not found then continue;end if; -- compatibilité des identifiants historiques
    if c.caserne_id<>new.caserne and (c.app_role='responsable_formation'
      or exists(select 1 from agai_private.career_transfers t where t.login=member and t.status='approved')) then
      if not c.active or c.app_role<>'responsable_formation'
        or not exists(select 1 from agai_private.training_station_grants g
          where g.login=member and g.caserne_id=new.caserne and g.active)
        or not exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled)
        or not public.agai_personnel_can_operate(member,(now() at time zone 'Europe/Paris')::date) then
        raise exception 'AGAI_PERSONNEL_STATION_NOT_GRANTED' using errcode='42501';end if;
    end if;
  end loop;
  return new;
end;$$;
create trigger b_agai_personnel_external_assignment_guard before insert or update on public.records
  for each row when(new.type in ('iv','pilp','astrTelDuty')) execute function agai_private.personnel_external_assignment_guard();

-- Le dossier de carrière importé n'est pas ajouté aux données brutes lisibles
-- par les collègues. La sélection opérationnelle conserve noms, qualifications
-- et plages d'indisponibilité sans le journal, les décisions ou le motif d'arrêt.
create function agai_private.personnel_full_career_visible(p_type text,p_data jsonb)
returns boolean language sql stable security definer set search_path='' as $$
  select p_type<>'user' or not (p_data ?| array['_personnelArrivalId','_personnelTransferredOut'])
    or exists(select 1 from agai_private.current_access() a where a.can_login and
      (a.app_role in ('superadmin','administrateur_caserne','chef_corps') or a.login=p_data->>'l'));
$$;
revoke all on function agai_private.personnel_full_career_visible(text,jsonb) from public,anon;
grant execute on function agai_private.personnel_full_career_visible(text,jsonb) to authenticated;
create policy agai_personnel_career_privacy on public.records as restrictive for select to authenticated
  using(agai_private.personnel_full_career_visible(type,data));

create function agai_private.personnel_public_user_rows()
returns setof public.records language plpgsql stable security definer set search_path='' as $$
declare actor record;r public.records;periods jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false) or actor.app_role in ('superadmin','administrateur_caserne','chef_corps') then return;end if;
  for r in select * from public.records p where p.type='user' and p.caserne=actor.caserne_id and not p.deleted
    and not agai_private.personnel_full_career_visible(p.type,p.data)
  loop
    select coalesce(jsonb_agg(jsonb_build_object('kind','disponibilite','start',item->>'start','end',item->>'end',
      'cancelledFrom',item->>'cancelledFrom')),'[]'::jsonb) into periods
      from jsonb_array_elements(coalesce(r.data->'_personnelPeriods','[]'::jsonb)) item
      where nullif(item->>'cancelledAt','') is null;
    r.data:=(r.data-array['_personnelHistory','_personnelExits','_personnelExit','_personnelPeriods',
      '_personnelTransferredIn','_personnelTransferredOut','_personnelArrivalId'])
      ||jsonb_build_object('_personnelPeriods',periods,'_personnelReadRestricted',true)
      ||case when r.data ? '_personnelTransferredOut' then jsonb_build_object('_personnelTransferredOut',
          jsonb_build_object('start',r.data->'_personnelTransferredOut'->>'start')) else '{}'::jsonb end
      ||case when r.data ? '_personnelTransferredIn' then jsonb_build_object('_personnelTransferredIn',
          jsonb_build_object('start',r.data->'_personnelTransferredIn'->>'start')) else '{}'::jsonb end;
    return next r;
  end loop;
end;$$;
revoke all on function agai_private.personnel_public_user_rows() from public,anon;
grant execute on function agai_private.personnel_public_user_rows() to authenticated;
create or replace view public.agai_records_sync with (security_invoker=true) as
  select r.* from public.records r where agai_private.planning_record_visible(r.caserne,r.type,r.data,
    (select agai_private.planning_read_context()))
  union all select * from agai_private.planning_masked_station_config()
  union all select * from agai_private.personnel_public_user_rows();

-- Le départ en renfort utilise également l'autorisation opérationnelle. Les
-- contrôles existants de statut, d'engagement, d'engin et de numérotation sont
-- intégralement conservés ; seules l'appartenance et la lecture du nom changent.
do $migration$
declare definition text;membership text:='and credentials.caserne_id=request_row.destination_caserne';
  profile_join text:='on person.id=request_row.destination_caserne||''__user__''||members.member';
begin
  select original_start_renfort into definition from agai_private.personnel_feature_policy where singleton;
  if (length(definition)-length(replace(definition,membership,'')))/length(membership)<>1
    or (length(definition)-length(replace(definition,profile_join,'')))/length(profile_join)<>1 then
    raise exception 'AGAI_PERSONNEL_RENFORT_SOURCE_DRIFT';end if;
  definition:=replace(definition,membership,
    'and (credentials.caserne_id=request_row.destination_caserne or (credentials.app_role=''responsable_formation''
      and exists(select 1 from agai_private.training_station_grants g where g.login=credentials.login
        and g.caserne_id=request_row.destination_caserne and g.active)
      and exists(select 1 from agai_private.personnel_feature_policy where singleton and enabled)))');
  definition:=replace(definition,profile_join,
    'on person.id=(select c.caserne_id from public.agai_identity_credentials c where c.login=members.member)||''__user__''||members.member');
  execute definition;
end;
$migration$;

-- Exposer uniquement des façades invoker ; tables et implémentations restent privées.
do $$declare spec record;begin
  for spec in select * from (values
    ('personnel_station_grants','p_login text default null','p_login'),
    ('personnel_station_grant_set','p_login text,p_station text,p_enabled boolean,p_expected_revision bigint','p_login,p_station,p_enabled,p_expected_revision'),
    ('personnel_external_roster','p_station text','p_station'),
    ('personnel_transfer_request','p_login text,p_target text,p_date date,p_action_key uuid','p_login,p_target,p_date,p_action_key'),
    ('personnel_transfers_read','',''),
    ('personnel_transfer_approve','p_id uuid,p_expected_updated_at timestamptz','p_id,p_expected_updated_at'),
    ('personnel_transfer_cancel','p_id uuid','p_id'),
    ('personnel_career_read','p_login text,p_station text,p_before bigint default null','p_login,p_station,p_before')
  ) item(name,args,call_args) loop
    execute format('create function public.agai_%I(%s) returns jsonb language sql security invoker set search_path='''' as $body$ select agai_private.%I(%s); $body$',spec.name,spec.args,spec.name,spec.call_args);
  end loop;
end$$;
do $$declare f record;begin
  for f in select p.oid::regprocedure as signature,n.nspname,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','agai_private') and p.proname in (
      'personnel_station_grants','personnel_station_grant_set','personnel_external_roster','personnel_transfer_request',
      'personnel_transfers_read','personnel_transfer_approve','personnel_transfer_cancel','personnel_career_read',
      'agai_personnel_station_grants','agai_personnel_station_grant_set','agai_personnel_external_roster','agai_personnel_transfer_request',
      'agai_personnel_transfers_read','agai_personnel_transfer_approve','agai_personnel_transfer_cancel','agai_personnel_career_read')
  loop execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
    execute format('grant execute on function %s to authenticated',f.signature);end loop;
end$$;
revoke all on function agai_private.personnel_piquet_conflicts(text,text,date) from public,anon,authenticated,service_role;
revoke all on function agai_private.personnel_dossier_guard() from public,anon,authenticated,service_role;
revoke all on function agai_private.personnel_external_assignment_guard() from public,anon,authenticated,service_role;
revoke all on function agai_private.personnel_revoke_training_grants() from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
