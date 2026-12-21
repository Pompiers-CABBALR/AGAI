-- Ajoute la catégorie des tireurs habilités PILP sans modifier les règles existantes.
-- Les notifications restent désactivées tant qu'un superadmin ne sélectionne pas ce rôle.
create or replace function agai_private.notification_rule_set(
  p_station text,p_type text,p_enabled boolean,p_roles text[],p_recipients uuid[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; previous jsonb; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_station is null or p_type is null
    or p_enabled is null or p_roles is null or p_recipients is null
    or not agai_private.fmpa_station_exists(p_station)
    or p_type not in ('intervention_pending','pilp_pending','intervention_started',
      'pilp_started','intervention_review','astreinte_change_requested',
      'renfort_requested','relief_requested','pending_threshold')
    or cardinality(p_roles)>11 or cardinality(p_recipients)>100
    or exists(select 1 from unnest(p_roles) role_code where role_code is null or role_code not in
      ('personnel','administrateur_caserne','chef_centre','adjoint_chef_centre',
       'responsable_equipe','chef_agres','tireur_pilp','responsable_formation','chef_corps',
       'superadmin','astreinte_telephonique'))
    or exists(select 1 from unnest(p_recipients) recipient_id where recipient_id is null)
    or exists(select 1 from unnest(p_recipients) recipient_id where not exists(
      select 1 from public.agai_auth_links link
        where link.auth_user_id=recipient_id and link.caserne_id=p_station)) then
    raise exception 'AGAI_NOTIFICATION_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_NOTIF_RULE_'||p_station||p_type));
  select to_jsonb(rule) into previous from public.agai_notification_rules rule
    where rule.caserne_id=p_station and rule.event_type=p_type for update;
  insert into public.agai_notification_rules
    (caserne_id,event_type,enabled,role_codes,recipient_ids,updated_by)
    values(p_station,p_type,p_enabled,p_roles,p_recipients,actor.login)
    on conflict(caserne_id,event_type) do update set
      enabled=excluded.enabled,role_codes=excluded.role_codes,
      recipient_ids=excluded.recipient_ids,updated_by=excluded.updated_by,updated_at=now();
  select to_jsonb(rule) into result from public.agai_notification_rules rule
    where rule.caserne_id=p_station and rule.event_type=p_type;
  insert into agai_private.notification_rules_audit
    (caserne_id,event_type,actor_login,before_value,after_value)
    values(p_station,p_type,actor.login,previous,result);
  return result;
end;
$$;
