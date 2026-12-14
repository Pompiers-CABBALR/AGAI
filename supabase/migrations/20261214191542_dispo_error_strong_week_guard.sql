-- Une disponibilité erronée d'un agent de l'astreinte forte passe
-- obligatoirement par une demande avec remplaçant, même depuis un ancien client.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';
create or replace function agai_private.guard_dispo_error_strong_week()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  week_key text;
  requester text;
  rotation jsonb;
  strong_team_id text;
  strong_member boolean := false;
begin
  if new.type <> 'dispoRequest' or new.deleted
    or new.data->>'kind' <> 'erreur'
    or (tg_op = 'UPDATE' and new.data->>'statut' = 'refuse')
  then return new; end if;

  week_key := new.data->>'wk';
  requester := new.data->>'login';
  if week_key is null or requester is null then return new; end if;
  select cfg.data->'planningRotations'->week_key into rotation
    from public.records cfg
    where cfg.id = new.caserne||'__config__main'
      and cfg.caserne = new.caserne and cfg.type = 'config' and not cfg.deleted;
  strong_team_id := case
    when pg_catalog.jsonb_typeof(rotation) = 'array' then rotation->>0
    when pg_catalog.jsonb_typeof(rotation) = 'string' then trim(both '"' from rotation::text)
    else null end;
  if strong_team_id is null or strong_team_id = '' then return new; end if;

  select coalesce(agai_private.team_roster_at(team.data,week_key)->'membres' ? requester,false)
    into strong_member
    from public.records team
    where team.id = new.caserne||'__equipe__'||strong_team_id
      and team.caserne = new.caserne and team.type = 'equipe' and not team.deleted;
  if coalesce(strong_member,false)
  then raise exception 'AGAI_DISPO_ERROR_STRONG_REQUIRES_REPLACEMENT'; end if;
  return new;
end;
$$;
revoke all on function agai_private.guard_dispo_error_strong_week()
  from public,anon,authenticated;

drop trigger if exists m_agai_guard_dispo_error_strong_week on public.records;
create trigger m_agai_guard_dispo_error_strong_week
  before insert or update on public.records
  for each row when (new.type = 'dispoRequest')
  execute function agai_private.guard_dispo_error_strong_week();
commit;
