-- Compatibilité de lecture uniquement : ne change aucune validation ni aucun piquet.
create function agai_private.planning_week_is_published(p_week text,p_data jsonb)
returns boolean language sql immutable set search_path=''
as $$
  select coalesce(p_week ~ '^[0-9]{8}$'
    and p_data->'disposValidated'->p_week='true'::jsonb
    and (p_data->'piquetsValidated'->p_week='true'::jsonb
      or (p_week<='20261228'
        and not coalesce(p_data->'piquetsValidated' ? p_week,false)
        and jsonb_array_length(case when jsonb_typeof(p_data->'piquets'->p_week)='array'
          then p_data->'piquets'->p_week else '[]'::jsonb end)>0)),false);
$$;
revoke all on function agai_private.planning_week_is_published(text,jsonb) from public,anon,authenticated;

create or replace function agai_private.planning_read_context()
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
    cross join lateral jsonb_each(case when jsonb_typeof(cfg.data->'disposValidated')='object'
      then cfg.data->'disposValidated' else '{}'::jsonb end) v
    where cfg.caserne=actor.caserne_id and cfg.type='config' and not cfg.deleted
      and agai_private.planning_week_is_published(v.key,cfg.data);
  end if;
  return jsonb_build_object('login',actor.login,'caserne',actor.caserne_id,
    'staffAll',staff_all,'staffStation',staff_station,'published',published);
end;
$$;
notify pgrst,'reload schema';
