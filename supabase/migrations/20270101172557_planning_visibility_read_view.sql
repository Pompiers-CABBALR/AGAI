-- Étape additive : préparer la lecture filtrée avant de publier le client.
-- Aucune écriture de fiche, disponibilité, validation ou piquet.
create function agai_private.planning_read_context()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare actor record; published jsonb:='{}'::jsonb; staff_all boolean; staff_station boolean;
begin
  if (select auth.uid()) is null then return '{}'::jsonb; end if;
  select * into actor from agai_private.current_access();
  if not found or not actor.can_login then return '{}'::jsonb; end if;
  staff_all:=actor.app_role in ('superadmin','chef_corps','administrateur_caserne');
  staff_station:=actor.can_operate
    and agai_private.team_lead_piquet_scope(actor.caserne_id,'config');
  if not staff_all and not staff_station then
    select coalesce(jsonb_object_agg(v.key,'true'::jsonb),'{}'::jsonb) into published
    from public.records cfg
    cross join lateral jsonb_each(case when jsonb_typeof(cfg.data->'piquetsValidated')='object'
      then cfg.data->'piquetsValidated' else '{}'::jsonb end) v
    where cfg.caserne=actor.caserne_id and cfg.type='config' and not cfg.deleted
      and v.key ~ '^[0-9]{8}$' and v.value='true'::jsonb
      and cfg.data->'disposValidated'->v.key='true'::jsonb;
  end if;
  return jsonb_build_object('login',actor.login,'caserne',actor.caserne_id,
    'staffAll',staff_all,'staffStation',staff_station,'published',published);
end;
$$;

create function agai_private.planning_record_visible(p_caserne text,p_type text,p_data jsonb,p_context jsonb)
returns boolean language sql immutable set search_path=''
as $$
  select coalesce(nullif(p_context->>'login','') is not null and (
    case when p_type='config' then
      p_context->'staffAll'='true'::jsonb
        or (p_context->'staffStation'='true'::jsonb and p_context->>'caserne'=p_caserne)
    when p_type in ('dispo','dispoRequest') then
      p_context->'staffAll'='true'::jsonb
        or (p_context->'staffStation'='true'::jsonb and p_context->>'caserne'=p_caserne)
        or (p_context->>'caserne'=p_caserne and (
          p_data->>'login'=p_context->>'login'
          or p_context->'published'->(p_data->>'wk')='true'::jsonb))
    else true end),false);
$$;

create function agai_private.planning_mask_piquets(p_piquets jsonb,p_published jsonb)
returns jsonb language sql immutable set search_path=''
as $$
  select coalesce((select jsonb_object_agg(e.key,e.value)
    from jsonb_each(case when jsonb_typeof(p_piquets)='object' then p_piquets else '{}'::jsonb end) e
    where e.key ~ '^[0-9]{8}$' and p_published->e.key='true'::jsonb),'{}'::jsonb)
    || jsonb_build_object('_log',coalesce((select jsonb_object_agg(e.key,e.value)
      from jsonb_each(case when jsonb_typeof(p_piquets->'_log')='object'
        then p_piquets->'_log' else '{}'::jsonb end) e
      where e.key ~ '^[0-9]{8}$' and p_published->e.key='true'::jsonb),'{}'::jsonb))
    || case when p_piquets ? '_replacementRevision'
      then jsonb_build_object('_replacementRevision',p_piquets->'_replacementRevision') else '{}'::jsonb end;
$$;

create function agai_private.planning_masked_station_config()
returns setof public.records language plpgsql stable security definer set search_path=''
as $$
declare ctx jsonb; row_value public.records;
begin
  -- current_access vérifie la vraie session, l'état du compte, le mot de
  -- passe provisoire et l'activation des pouvoirs administrateur par PIN.
  ctx:=agai_private.planning_read_context();
  if nullif(ctx->>'login','') is null or ctx->'staffAll'='true'::jsonb
    or ctx->'staffStation'='true'::jsonb then return; end if;
  for row_value in select * from public.records r where not r.deleted
    and r.type='config' and r.caserne=ctx->>'caserne'
  loop
    row_value.data:=row_value.data || jsonb_build_object(
      'piquets',agai_private.planning_mask_piquets(row_value.data->'piquets',ctx->'published'),
      '_planningRead',jsonb_build_object('restricted',true));
    return next row_value;
  end loop;
end;
$$;

revoke all on function agai_private.planning_read_context() from public,anon,authenticated;
revoke all on function agai_private.planning_record_visible(text,text,jsonb,jsonb) from public,anon,authenticated;
revoke all on function agai_private.planning_mask_piquets(jsonb,jsonb) from public,anon,authenticated;
revoke all on function agai_private.planning_masked_station_config() from public,anon,authenticated;
grant execute on function agai_private.planning_read_context() to authenticated;
grant execute on function agai_private.planning_record_visible(text,text,jsonb,jsonb) to authenticated;
grant execute on function agai_private.planning_masked_station_config() to authenticated;

create view public.agai_records_sync with (security_invoker=true) as
  select r.* from public.records r
  where agai_private.planning_record_visible(r.caserne,r.type,r.data,
    (select agai_private.planning_read_context()))
  union all
  select * from agai_private.planning_masked_station_config();
revoke all on public.agai_records_sync from public,anon,authenticated;
grant select on public.agai_records_sync to authenticated;
notify pgrst,'reload schema';
