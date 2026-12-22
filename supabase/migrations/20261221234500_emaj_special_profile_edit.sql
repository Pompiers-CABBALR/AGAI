-- Édition ciblée des fonctions secondaires/formateur des deux rôles État-Major.
-- Valéry conserve sa fiche opérationnelle dans sa caserne d'origine.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '30s';

create function agai_private.emaj_profile_get(p_login text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare actor record; credential record; profile jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login or actor.app_role not in ('superadmin','chef_corps')
    or (actor.app_role='chef_corps' and (actor.login<>p_login or not exists (
      select 1 from agai_private.profile_pin_grants grant_row
      where grant_row.login=actor.login and grant_row.auth_user_id=(select auth.uid())
        and grant_row.session_id=((select auth.jwt())->>'session_id')::uuid
        and grant_row.scope='profile' and grant_row.expires_at>now()))) then
    raise exception 'AGAI_EMAJ_PROFILE_FORBIDDEN' using errcode='42501';
  end if;
  select c.login,c.caserne_id,c.app_role into credential
    from public.agai_identity_credentials c where c.login=p_login and c.active;
  if not found or credential.app_role not in ('chef_corps','responsable_formation')
    or (actor.app_role='chef_corps' and credential.app_role<>'chef_corps') then
    raise exception 'AGAI_EMAJ_PROFILE_UNKNOWN' using errcode='22023';
  end if;
  if credential.app_role='chef_corps' then
    if credential.caserne_id<>'EMAJ' then
      raise exception 'AGAI_EMAJ_PROFILE_UNKNOWN' using errcode='22023';
    end if;
    select account into profile from public.records row_data
      cross join lateral pg_catalog.jsonb_array_elements(row_data.data->'GLOBAL_ACCOUNTS') account
      where row_data.id='_GLOBAL__global__main' and not row_data.deleted
        and account->>'l'=p_login and account->>'role'='chef_corps';
  else
    select row_data.data into profile from public.records row_data
      where row_data.id=credential.caserne_id||'__user__'||p_login
        and row_data.caserne=credential.caserne_id and row_data.type='user'
        and not row_data.deleted and row_data.data->>'l'=p_login
        and row_data.data->>'responsableFormation'='true';
  end if;
  if profile is null then raise exception 'AGAI_EMAJ_PROFILE_MISSING' using errcode='22023'; end if;
  return pg_catalog.jsonb_build_object(
    'login',p_login,'role',credential.app_role,
    'prenom',coalesce(profile->>'prenom',''),'nom',coalesce(profile->>'nom',''),
    'grade',coalesce(profile->>'grade',''),
    'matricule',coalesce(profile->>'matricule',''),
    'fonction2',coalesce(profile->>'fonction2',''),
    'fonctionsFormateur',case when pg_catalog.jsonb_typeof(profile->'fonctionsFormateur')='array'
      then profile->'fonctionsFormateur' else '[]'::jsonb end);
end;
$function$;
revoke all on function agai_private.emaj_profile_get(text) from public,anon;
grant execute on function agai_private.emaj_profile_get(text) to authenticated;
create function public.agai_emaj_profile_get(p_login text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select agai_private.emaj_profile_get(p_login) $$;
revoke all on function public.agai_emaj_profile_get(text) from public,anon;
grant execute on function public.agai_emaj_profile_get(text) to authenticated;

create function agai_private.emaj_profile_update(
  p_login text,p_fonction2 text,p_fonctions_formateur jsonb,
  p_expected_fonction2 text,p_expected_fonctions_formateur jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare actor record; credential record; row_data public.records%rowtype;
  profile jsonb; accounts jsonb; position integer; previous_secondary text;
  previous_trainers jsonb; changes jsonb := '{}'::jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' then
    raise exception 'AGAI_EMAJ_PROFILE_FORBIDDEN' using errcode='42501';
  end if;
  if p_fonction2 is null or p_fonction2 not in
    ('','Chef d''agrès tout engin','Chef d''agrès 1 équipe','Chef d''équipe','Équipier')
    or coalesce(pg_catalog.jsonb_typeof(p_fonctions_formateur),'')<>'array'
    or pg_catalog.jsonb_array_length(p_fonctions_formateur)>7
    or coalesce(pg_catalog.jsonb_typeof(p_expected_fonctions_formateur),'')<>'array'
    or exists (select 1 from pg_catalog.jsonb_array_elements_text(p_fonctions_formateur) as entry(value)
      where entry.value not in ('EAP 1','EAP 2','EAP 3','ACCPRO','FOR ACC','FPS','FFPS'))
    or (select count(*) from pg_catalog.jsonb_array_elements_text(p_fonctions_formateur))
      <> (select count(distinct entry.value) from
        pg_catalog.jsonb_array_elements_text(p_fonctions_formateur) as entry(value))
  then raise exception 'AGAI_EMAJ_PROFILE_INVALID' using errcode='22023'; end if;
  select c.login,c.caserne_id,c.app_role into credential
    from public.agai_identity_credentials c where c.login=p_login and c.active;
  if not found or credential.app_role not in ('chef_corps','responsable_formation') then
    raise exception 'AGAI_EMAJ_PROFILE_UNKNOWN' using errcode='22023';
  end if;
  if credential.app_role='chef_corps' then
    if credential.caserne_id<>'EMAJ' then
      raise exception 'AGAI_EMAJ_PROFILE_UNKNOWN' using errcode='22023'; end if;
    select * into row_data from public.records r where r.id='_GLOBAL__global__main'
      and r.caserne='_GLOBAL' and r.type='global' and not r.deleted for update;
    if not found then raise exception 'AGAI_EMAJ_PROFILE_MISSING' using errcode='22023'; end if;
    select entry.value,entry.ordinality::integer-1 into profile,position
      from pg_catalog.jsonb_array_elements(row_data.data->'GLOBAL_ACCOUNTS')
        with ordinality as entry(value,ordinality)
      where entry.value->>'l'=p_login and entry.value->>'role'='chef_corps';
  else
    select * into row_data from public.records r
      where r.id=credential.caserne_id||'__user__'||p_login
        and r.caserne=credential.caserne_id and r.type='user' and not r.deleted
        and r.data->>'l'=p_login and r.data->>'responsableFormation'='true'
      for update;
    profile:=row_data.data;
  end if;
  if profile is null then raise exception 'AGAI_EMAJ_PROFILE_MISSING' using errcode='22023'; end if;
  previous_secondary:=coalesce(profile->>'fonction2','');
  previous_trainers:=case when pg_catalog.jsonb_typeof(profile->'fonctionsFormateur')='array'
    then profile->'fonctionsFormateur' else '[]'::jsonb end;
  if previous_secondary is distinct from coalesce(p_expected_fonction2,'')
    or previous_trainers is distinct from p_expected_fonctions_formateur then
    raise exception 'AGAI_EMAJ_PROFILE_CHANGED' using errcode='40001'; end if;
  if previous_secondary=p_fonction2 and previous_trainers=p_fonctions_formateur then
    return agai_private.emaj_profile_get(p_login); end if;
  profile:=profile||pg_catalog.jsonb_build_object('fonction2',p_fonction2,
    'fonctionsFormateur',p_fonctions_formateur);
  if credential.app_role='chef_corps' then
    accounts:=pg_catalog.jsonb_set(row_data.data->'GLOBAL_ACCOUNTS',
      array[position::text],profile,false);
    update public.records set data=pg_catalog.jsonb_set(row_data.data,
      '{GLOBAL_ACCOUNTS}',accounts,false),updated_by=actor.login,updated_at=now()
      where id=row_data.id;
    if previous_secondary is distinct from p_fonction2 then
      changes:=changes||pg_catalog.jsonb_build_object('fonction2',
        pg_catalog.jsonb_build_object('avant',previous_secondary,'apres',p_fonction2)); end if;
    if previous_trainers is distinct from p_fonctions_formateur then
      changes:=changes||pg_catalog.jsonb_build_object('fonctionsFormateur',
        pg_catalog.jsonb_build_object('avant',previous_trainers,'apres',p_fonctions_formateur)); end if;
    insert into public.agai_personnel_audit(caserne_id,target_login,actor_login,action,changes)
      values('EMAJ',p_login,actor.login,'update',changes);
  else
    update public.records set data=profile,updated_by=actor.login,updated_at=now()
      where id=row_data.id;
    -- Le déclencheur du dossier personnel inscrit l'historique de cette fiche.
  end if;
  return agai_private.emaj_profile_get(p_login);
end;
$function$;
revoke all on function agai_private.emaj_profile_update(text,text,jsonb,text,jsonb) from public,anon;
grant execute on function agai_private.emaj_profile_update(text,text,jsonb,text,jsonb) to authenticated;
create function public.agai_emaj_profile_update(
  p_login text,p_fonction2 text,p_fonctions_formateur jsonb,
  p_expected_fonction2 text,p_expected_fonctions_formateur jsonb)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.emaj_profile_update($1,$2,$3,$4,$5) $$;
revoke all on function public.agai_emaj_profile_update(text,text,jsonb,text,jsonb) from public,anon;
grant execute on function public.agai_emaj_profile_update(text,text,jsonb,text,jsonb) to authenticated;
commit;
