-- La priorité déclarée à la prise d'appel doit toujours avoir un motif,
-- y compris lorsque l'écriture arrive par une ancienne copie ou par RPC.
begin;

create or replace function agai_private.guard_call_manual_priority()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if new.type not in ('iv','pilp') or new.deleted then
    return new;
  end if;

  if coalesce(new.data->>'_prioritaire','false') = 'true' then
    if jsonb_typeof(new.data->'_prioriteMotif') is distinct from 'string'
       or length(btrim(coalesce(new.data->>'_prioriteMotif',''))) = 0
       or length(new.data->>'_prioriteMotif') > 1000 then
      raise exception 'AGAI_PRIORITY_REASON_REQUIRED' using errcode = '23514';
    end if;
    if coalesce(new.data->>'_urgence','false') <> 'true' then
      raise exception 'AGAI_PRIORITY_FLAG_INCONSISTENT' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function agai_private.guard_call_manual_priority() from public, anon, authenticated;
create trigger agai_guard_call_manual_priority
before insert or update of data,deleted,type on public.records
for each row execute function agai_private.guard_call_manual_priority();

commit;
