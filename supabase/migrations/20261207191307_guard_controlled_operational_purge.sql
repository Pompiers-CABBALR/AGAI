-- Protection minimale pour une suppression physique contrôlée d'interventions.
-- Cette table ne conserve ni fiche, ni rapport, ni journal opérationnel.
-- Elle interdit uniquement qu'une ancienne copie réinsère le même identifiant.
create table if not exists agai_private.purged_operational_record_ids (
  id text primary key,
  caserne text not null,
  record_type text not null check (record_type in ('iv', 'pilp')),
  purged_at timestamptz not null default now(),
  purged_by text not null
);

alter table agai_private.purged_operational_record_ids enable row level security;
revoke all on agai_private.purged_operational_record_ids from public, anon, authenticated;

create or replace function agai_private.reject_purged_operational_record()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.type in ('iv', 'pilp') and exists (
    select 1 from agai_private.purged_operational_record_ids p
    where p.id = new.id
  ) then
    raise exception using errcode = 'P0001', message = 'AGAI_PURGED_RECORD';
  end if;
  return new;
end;
$$;

revoke execute on function agai_private.reject_purged_operational_record()
  from public, anon, authenticated;

drop trigger if exists agai_reject_purged_operational_record on public.records;
create trigger agai_reject_purged_operational_record
  before insert on public.records
  for each row execute function agai_private.reject_purged_operational_record();

