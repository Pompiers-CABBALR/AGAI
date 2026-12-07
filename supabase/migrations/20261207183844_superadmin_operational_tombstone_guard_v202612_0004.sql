-- V202612_0004 : les suppressions d'interventions passent uniquement par le
-- RPC atomique et sont réservées au superadmin. Les dossiers terminés et
-- numérotés restent protégés en attendant une procédure de purge dédiée.
create or replace function public.agai_atomic_upsert_record_auth(
  p_id text,
  p_caserne text,
  p_type text,
  p_data jsonb,
  p_deleted boolean default false,
  p_updated_by text default '',
  p_expected_revision bigint default 0,
  p_expected_record_revision bigint default 0,
  p_device_id text default '',
  p_app_version text default '',
  p_action_id text default ''
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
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
$$;
