-- Définitions en lecture seule de la production V70 ; aucun dossier réel.
-- Le fichier est utilisé exclusivement par la base embarquée des tests.
CREATE OR REPLACE FUNCTION agai_private.current_access()
 RETURNS TABLE(login text, caserne_id text, app_role text, can_login boolean, can_operate boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with requested as (
    select nullif((coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb
      ->>'x-agai-admin-caserne'),'') as caserne_id
  )
  select c.login,
    case when c.app_role='administrateur_caserne'
           and requested.caserne_id is not null
      then requested.caserne_id else c.caserne_id end,
    case
      when c.app_role='superadmin' and exists (
        select 1 from agai_private.profile_pin_grants g
        where g.login=c.login and g.auth_user_id=(select auth.uid())
          and g.session_id=((select auth.jwt())->>'session_id')::uuid
          and g.scope='superadmin' and g.expires_at>now()
          and exists(select 1 from auth.sessions s where s.id=g.session_id
            and s.user_id=g.auth_user_id)
      ) then 'superadmin'
      when c.app_role in ('administrateur_caserne','superadmin') and exists (
        select 1 from agai_private.profile_pin_grants g
        where g.login=c.login and g.auth_user_id=(select auth.uid())
          and g.session_id=((select auth.jwt())->>'session_id')::uuid
          and g.scope='admin' and g.expires_at>now()
          and exists(select 1 from auth.sessions s where s.id=g.session_id
            and s.user_id=g.auth_user_id)
      ) then 'administrateur_caserne'
      when c.app_role in ('administrateur_caserne','superadmin') then 'agent'
      else c.app_role
    end,
    c.active and not (
      coalesce(s.status,'actif') in
        ('disponibilite','suspension','demission','licenciement','retraite','mutation')
      and s.starts_on <= (now() at time zone 'Europe/Paris')::date
      and (s.ends_on is null or (now() at time zone 'Europe/Paris')::date <= s.ends_on)
    ) as can_login,
    c.active and not (
      coalesce(s.status,'actif') in
        ('arret','disponibilite','suspension','demission','licenciement','retraite','mutation')
      and s.starts_on <= (now() at time zone 'Europe/Paris')::date
      and (s.ends_on is null or (now() at time zone 'Europe/Paris')::date <= s.ends_on)
    ) as can_operate
  from public.agai_auth_links l
  join public.agai_identity_credentials c on c.login=l.login
  left join public.agai_personnel_access s on s.login=c.login
  cross join requested
  where agai_private.password_session_allowed((select auth.uid()),(select auth.jwt())->>'session_id') and l.auth_user_id=(select auth.uid())
    and l.caserne_id=c.caserne_id and l.app_role=c.app_role
    and (requested.caserne_id is null
      or requested.caserne_id=c.caserne_id
      or c.app_role='superadmin'
      or (c.app_role='administrateur_caserne' and exists (
        select 1 from public.agai_admin_station_grants g
        where g.login=c.login and g.caserne_id=requested.caserne_id and g.active
      )))
  limit 1;
$function$;

CREATE OR REPLACE FUNCTION agai_private.can_write_record(p_id text, p_caserne text, p_type text, p_data jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if not found or p_id is null or p_caserne is null or p_type is null or p_data is null
    or coalesce(actor.can_login,false)=false
    or pg_catalog.left(p_id,pg_catalog.length(p_caserne||'__'||p_type||'__'))
      <>p_caserne||'__'||p_type||'__' then return false; end if;
  if p_type='login' then
    return p_data->>'login'=actor.login
      and (p_caserne=actor.caserne_id
        or p_caserne='_GLOBAL' and actor.app_role in ('superadmin','chef_corps'));
  end if;
  if coalesce(actor.can_operate,false)=false then return false; end if;
  if p_type='user' and p_data ?| array['p','password_hash','passwordHash'] then return false; end if;
  if p_type='global' then
    if actor.app_role<>'superadmin' or p_caserne<>'_GLOBAL'
      or pg_catalog.jsonb_typeof(p_data->'GLOBAL_ACCOUNTS')<>'array'
      or exists(select 1 from pg_catalog.jsonb_array_elements(p_data->'GLOBAL_ACCOUNTS') account
        where account ?| array['p','password_hash','passwordHash']) then return false; end if;
    return true;
  end if;
  if actor.app_role='superadmin' then return true; end if;
  if p_caserne<>actor.caserne_id then
    if p_type='iv'
      and not exists(select 1 from public.records existing where existing.id=p_id)
      and exists(select 1 from agai_private.transfer_events event
        where event.destination_record_id=p_id and event.destination_caserne=p_caserne
          and event.source_caserne=actor.caserne_id
          and event.source_caserne=p_data->>'_transfertDe'
          and event.actor_login=actor.login and event.actor_login=p_data->>'op'
          and event.source_record_id=p_data->>'_transfertSourceRecordId'
          and event.apl=p_data->>'_numApl' and event.reason=p_data->>'_transfertMotif'
          and event.action_key::text=p_data->>'_aplReservationKey'
          and p_data->>'s'='en-attente') then return true; end if;
    return false;
  end if;
  if p_type='dispoRequest' then
    if p_id<>p_caserne||'__dispoRequest__'||coalesce(p_data->>'id','')
      or coalesce(p_data->>'caserneId','')<>p_caserne
      or coalesce(p_data->>'wk','') !~ '^[0-9]{8}$'
      or coalesce(p_data->>'login','')=''
      or coalesce(pg_catalog.jsonb_typeof(p_data->'slots'),'')<>'array'
      or not exists(select 1 from public.records personnel
        where personnel.id=p_caserne||'__user__'||(p_data->>'login')
          and personnel.caserne=p_caserne and personnel.type='user' and not personnel.deleted)
      then return false; end if;
    if p_data->>'login'=actor.login then
      return p_data->>'statut' in ('en-attente','annulee')
        and nullif(p_data->>'reponduPar','') is null;
    end if;
    if actor.app_role='administrateur_caserne' then
      return p_data->>'statut' in ('en-attente','accepte','refuse','annulee');
    end if;
    return p_data->>'statut' in ('en-attente','accepte','refuse','annulee')
      and exists(select 1 from public.records team
        where team.caserne=p_caserne and team.type='equipe' and not team.deleted
          and agai_private.team_roster_at(team.data,p_data->>'wk')->>'resp'=actor.login);
  end if;
  if p_type='dispo' then
    if p_data->>'login'=actor.login or actor.app_role='administrateur_caserne' then return true; end if;
    return p_id=p_caserne||'__dispo__'||(p_data->>'wk')||'__'||(p_data->>'login')
      and exists(select 1 from public.records team
        where team.caserne=p_caserne and team.type='equipe' and not team.deleted
          and agai_private.team_roster_at(team.data,p_data->>'wk')->>'resp'=actor.login)
      and exists(select 1 from public.records personnel
        where personnel.id=p_caserne||'__user__'||(p_data->>'login')
          and personnel.caserne=p_caserne and personnel.type='user' and not personnel.deleted);
  end if;
  if p_type in ('iv','pilp','activite','renfort') then return true; end if;
  if p_type in ('fmpa','formStag','formForm') then
    return actor.app_role in ('administrateur_caserne','responsable_formation');
  end if;
  if p_type in ('user','config','equipe','astrTelDuty') then
    return actor.app_role='administrateur_caserne'
      and (p_type<>'user' or coalesce(p_data->>'appRole','agent') not in ('superadmin','chef_corps'));
  end if;
  return false;
end;
$function$;

CREATE OR REPLACE FUNCTION agai_private.audit_personnel_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor text;
  target text;
  event_action text;
  delta jsonb := '{}'::jsonb;
  field_name text;
  old_admins text[];
  new_admins text[];
begin
  -- updated_by est défini par le serveur pour les écritures authentifiées.
  actor := case when auth.role() = 'authenticated' then new.updated_by else 'système' end;
  if actor is null or actor = '' then actor := 'système'; end if;

  if new.type = 'config' then
    if tg_op <> 'UPDATE' then return new; end if;
    if old.data->'adminLogins' is not distinct from new.data->'adminLogins' then return new; end if;
    select array_agg(value) into old_admins
      from jsonb_array_elements_text(case when jsonb_typeof(old.data->'adminLogins')='array'
        then old.data->'adminLogins' else '[]'::jsonb end) value;
    select array_agg(value) into new_admins
      from jsonb_array_elements_text(case when jsonb_typeof(new.data->'adminLogins')='array'
        then new.data->'adminLogins' else '[]'::jsonb end) value;
    old_admins := coalesce(old_admins, array[]::text[]);
    new_admins := coalesce(new_admins, array[]::text[]);
    foreach target in array new_admins loop
      if not target = any(old_admins) then
        insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action)
          values (new.caserne,target,actor,'admin_grant');
      end if;
    end loop;
    foreach target in array old_admins loop
      if not target = any(new_admins) then
        insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action)
          values (new.caserne,target,actor,'admin_revoke');
      end if;
    end loop;
    return new;
  end if;

  if new.type <> 'user' then return new; end if;
  if tg_op = 'INSERT' then
    target := coalesce(new.data->>'l', new.data->>'id');
  else
    target := coalesce(new.data->>'l', new.data->>'id', old.data->>'l', old.data->>'id');
  end if;
  if target is null or target = '' then return new; end if;
  if tg_op = 'INSERT' and new.deleted then
    event_action := 'delete';
  elsif tg_op = 'INSERT' then
    event_action := 'create';
  elsif new.deleted and not old.deleted then
    event_action := 'delete';
  elsif old.deleted and not new.deleted then
    event_action := 'create';
  elsif new.deleted then
    return new;
  else
    event_action := 'update';
    foreach field_name in array array['nom','prenom','matricule','grade','fonction','fonction2',
      'rights','fonctionsFormateur','responsableFormation','appRole'] loop
      if old.data->field_name is distinct from new.data->field_name then
        delta := delta || jsonb_build_object(field_name,
          jsonb_build_object('avant',old.data->field_name,'apres',new.data->field_name));
      end if;
    end loop;
    if old.data->'gradeHistory' is distinct from new.data->'gradeHistory' then
      delta := delta || '{"gradeHistory":{"changed":true}}'::jsonb;
    end if;
    if old.data->'p' is distinct from new.data->'p' then
      delta := delta || '{"p":{"changed":true}}'::jsonb;
    end if;
    if delta = '{}'::jsonb then return new; end if;
  end if;
  insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes)
    values (new.caserne,target,actor,event_action,delta);
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION agai_private.fmpa_station_exists(p_station text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(p_station ~ '^CIS[0-9]{2,}$',false) and exists (
    select 1 from public.records config
    cross join lateral jsonb_array_elements(coalesce(config.data->'CASERNES','[]'::jsonb)) station
    where config.id = '_GLOBAL__global__main' and not config.deleted
      and station->>'id' = p_station
  );
$function$;

CREATE OR REPLACE FUNCTION agai_private.stamp_record_writer()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  actor_login text;
  jwt_role text := auth.role();
  normal_write boolean;
  team_piquet_write boolean := false;
  replacement_write boolean := false;
begin
  if jwt_role is distinct from 'authenticated' then
    return case when tg_op='DELETE' then old else new end;
  end if;
  if tg_op='DELETE' then raise exception 'AGAI_HARD_DELETE_FORBIDDEN'; end if;
  if new.type in ('iv','pilp') and current_user not in ('postgres','supabase_admin') then
    raise exception 'AGAI_OPERATION_REQUIRES_RPC';
  end if;
  if tg_op='UPDATE' and
    (new.id is distinct from old.id or new.caserne is distinct from old.caserne
      or new.type is distinct from old.type) then
    raise exception 'AGAI_RECORD_IDENTITY_IMMUTABLE';
  end if;
  select access.login into actor_login from agai_private.current_access() access
    where access.can_login;
  if actor_login is null then raise exception 'AGAI_AUTH_REQUIRED'; end if;
  replacement_write := agai_private.replacement_write_allowed(
    new.id,case when tg_op='UPDATE' then old.data else null end,new.data,actor_login);
  -- Un ancien navigateur admin possède encore une ancienne copie complète
  -- de config. La révision, issue du serveur, empêche son envoi d'annuler
  -- silencieusement les nouveaux piquets validés lors de la relève.
  if tg_op='UPDATE' and new.type='config' and not replacement_write
    and coalesce(old.data->'piquets'->>'_replacementRevision','0')
      is distinct from coalesce(new.data->'piquets'->>'_replacementRevision','0')
  then raise exception 'AGAI_PIQUET_STALE_REPLACEMENT'; end if;
  if tg_op='UPDATE' and new.type='dispoRequest' and not replacement_write
    and (old.data->>'kind'='remplacement' or new.data->>'kind'='remplacement')
    and (old.data->>'statut' is distinct from new.data->>'statut'
      or old.data->'historique' is distinct from new.data->'historique'
      or old.deleted is distinct from new.deleted)
  then raise exception 'AGAI_REPLACEMENT_REQUIRES_RPC'; end if;
  normal_write := agai_private.can_write_record(new.id,new.caserne,new.type,new.data)
    and (tg_op<>'UPDATE' or agai_private.can_write_record(old.id,old.caserne,old.type,old.data));
  if tg_op='UPDATE' and new.type='config' and not normal_write then
    team_piquet_write := not old.deleted and not new.deleted
      and agai_private.team_lead_piquet_update(new.id,new.caserne,new.type,new.data);
  end if;
  if not normal_write and not team_piquet_write and not replacement_write then
    raise exception 'AGAI_WRITE_FORBIDDEN';
  end if;
  new.updated_by := actor_login;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.agai_record_personnel(p_data jsonb)
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  with members(login) as (
    select coalesce(p_data->>'agr','')
    union all select coalesce(p_data->>'_agr2','')
    union all
      select coalesce(member->>'login','')
      from jsonb_array_elements(
        case when jsonb_typeof(p_data->'_equipage1')='array' then p_data->'_equipage1' else '[]'::jsonb end
      ) member
    union all
      select coalesce(member->>'login','')
      from jsonb_array_elements(
        case when jsonb_typeof(p_data->'_equipage2')='array' then p_data->'_equipage2' else '[]'::jsonb end
      ) member
  )
  select coalesce(array_agg(distinct login) filter (where login <> ''), array[]::text[]) from members;
$function$;
