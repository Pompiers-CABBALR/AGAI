-- Référentiels globaux : changements datés, appliqués par le serveur et historisés.
-- Les fiches d'intervention existantes conservent leurs libellés historiques.
begin;

create table public.agai_reference_changes (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('COM','NAT','ACT_TYPES','REPORT_TYPES')),
  before_value jsonb,
  after_value jsonb,
  effective_date date not null,
  requested_at timestamptz not null default now(),
  requested_by text not null,
  applied_at timestamptz,
  status text not null default 'planned' check (status in ('planned','applied','conflict','cancelled')),
  error_code text,
  constraint agai_reference_change_has_side check (before_value is not null or after_value is not null),
  constraint agai_reference_change_objects check (
    (before_value is null or jsonb_typeof(before_value)='object')
    and (after_value is null or jsonb_typeof(after_value)='object')
  )
);
create index agai_reference_changes_due_idx on public.agai_reference_changes(effective_date,id)
  where status='planned';
create index agai_reference_changes_history_idx on public.agai_reference_changes(requested_at desc,id desc);
alter table public.agai_reference_changes enable row level security;
revoke all on public.agai_reference_changes from public,anon,authenticated;
grant select on public.agai_reference_changes to authenticated;
create policy agai_reference_changes_superadmin_read on public.agai_reference_changes
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() a
      where a.can_login and a.can_operate and a.app_role='superadmin')
  );

-- Une ancienne copie de l'application ne doit pas modifier ces quatre listes
-- sans produire de trace serveur et sans respecter une date d'effet.
create function agai_private.guard_reference_catalogue() returns trigger
language plpgsql set search_path = '' as $function$
begin
  if new.id='_GLOBAL__global__main' and new.type='global'
    and (old.data->'COM' is distinct from new.data->'COM'
      or old.data->'NAT' is distinct from new.data->'NAT'
      or old.data->'ACT_TYPES' is distinct from new.data->'ACT_TYPES'
      or old.data->'REPORT_TYPES' is distinct from new.data->'REPORT_TYPES')
    and current_setting('agai.reference_change',true) is distinct from 'allowed'
  then raise exception 'AGAI_REFERENCE_CHANGE_REQUIRES_RPC' using errcode='42501'; end if;
  return new;
end;
$function$;
revoke all on function agai_private.guard_reference_catalogue() from public,anon,authenticated;
create trigger agai_guard_reference_catalogue before update of data on public.records
  for each row when (new.id='_GLOBAL__global__main')
  execute function agai_private.guard_reference_catalogue();

create function agai_private.apply_reference_change(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare
  change_row public.agai_reference_changes%rowtype;
  catalogue jsonb;
  items jsonb;
  updated_items jsonb;
  matches integer;
  key_name text;
  label text;
begin
  select * into change_row from public.agai_reference_changes where id=p_id for update;
  if not found or change_row.status<>'planned' then return null; end if;
  if change_row.effective_date>(clock_timestamp() at time zone 'Europe/Paris')::date then return null; end if;
  select data into catalogue from public.records
    where id='_GLOBAL__global__main' and caserne='_GLOBAL' and type='global' and not deleted
    for update;
  if not found then raise exception 'AGAI_REFERENCE_CATALOGUE_MISSING'; end if;
  items:=catalogue->change_row.kind;
  if jsonb_typeof(items)<>'array' then raise exception 'AGAI_REFERENCE_CATALOGUE_INVALID'; end if;
  key_name:=case change_row.kind when 'COM' then 'nom' when 'REPORT_TYPES' then 'k' else 'l' end;
  if change_row.before_value is not null then
    select count(*) into matches from jsonb_array_elements(items) as entries(value)
      where value=change_row.before_value;
    if matches<>1 then raise exception 'AGAI_REFERENCE_CONFLICT'; end if;
  end if;
  if change_row.after_value is not null then
    label:=nullif(btrim(change_row.after_value->>key_name),'');
    if label is null or length(label)>160 or label ~ '[<>]' then
      raise exception 'AGAI_REFERENCE_INVALID';
    end if;
    if change_row.kind='REPORT_TYPES' and change_row.before_value is not null
      and (change_row.after_value->>'k' is distinct from change_row.before_value->>'k'
        or change_row.after_value->>'code' is distinct from change_row.before_value->>'code')
    then raise exception 'AGAI_REFERENCE_CODE_IMMUTABLE'; end if;
    if exists (select 1 from jsonb_array_elements(items) as entries(value)
      where lower(value->>key_name)=lower(label)
        and (change_row.before_value is null or value<>change_row.before_value))
    then raise exception 'AGAI_REFERENCE_DUPLICATE'; end if;
  end if;
  if change_row.before_value is null then
    updated_items:=items||jsonb_build_array(change_row.after_value);
  else
    select coalesce(jsonb_agg(
      case when item=change_row.before_value then change_row.after_value else item end order by ordinal),
      '[]'::jsonb) into updated_items
    from jsonb_array_elements(items) with ordinality as entries(item,ordinal)
    where item<>change_row.before_value or change_row.after_value is not null;
  end if;
  perform pg_catalog.set_config('agai.reference_change','allowed',true);
  update public.records
    set data=jsonb_set(catalogue,array[change_row.kind],updated_items),
      updated_at=clock_timestamp(),updated_by=change_row.requested_by
    where id='_GLOBAL__global__main' and caserne='_GLOBAL' and type='global' and not deleted;
  perform pg_catalog.set_config('agai.reference_change','',true);
  update public.agai_reference_changes set status='applied',applied_at=clock_timestamp(),error_code=null
    where id=p_id;
  return updated_items;
end;
$function$;
revoke all on function agai_private.apply_reference_change(bigint) from public,anon,authenticated;

create function public.agai_schedule_reference_change(
  p_kind text,p_before jsonb,p_after jsonb,p_effective_date date
) returns jsonb
language plpgsql security definer set search_path = '' as $function$
declare
  actor record;
  saved public.agai_reference_changes%rowtype;
  active_values jsonb;
  today_paris date:=(clock_timestamp() at time zone 'Europe/Paris')::date;
begin
  select * into actor from agai_private.current_access();
  if not found or actor.app_role<>'superadmin' or not actor.can_login or not actor.can_operate
    then raise exception 'AGAI_REFERENCE_FORBIDDEN' using errcode='42501'; end if;
  if p_kind not in ('COM','NAT','ACT_TYPES','REPORT_TYPES')
    or p_effective_date is null or p_effective_date<today_paris
    or (p_before is null and p_after is null)
    or (p_before is not null and jsonb_typeof(p_before)<>'object')
    or (p_after is not null and jsonb_typeof(p_after)<>'object')
    or p_before is not distinct from p_after
    then raise exception 'AGAI_REFERENCE_INVALID' using errcode='22023'; end if;
  -- Aucune modification du code stable d'un type de rapport, même programmée.
  if p_kind='REPORT_TYPES' and p_before is not null and
    (p_after is null or p_after->>'k' is distinct from p_before->>'k'
      or p_after->>'code' is distinct from p_before->>'code')
    then raise exception 'AGAI_REFERENCE_CODE_IMMUTABLE' using errcode='22023'; end if;
  if p_after is not null and
    (length(coalesce(p_after::text,''))>2000
      or coalesce(p_after->>case p_kind when 'COM' then 'nom' when 'REPORT_TYPES' then 'k' else 'l' end,'') ~ '[<>]')
    then raise exception 'AGAI_REFERENCE_INVALID' using errcode='22023'; end if;
  insert into public.agai_reference_changes
    (kind,before_value,after_value,effective_date,requested_by)
  values (p_kind,p_before,p_after,p_effective_date,actor.login)
  returning * into saved;
  if p_effective_date=today_paris then
    active_values:=agai_private.apply_reference_change(saved.id);
  end if;
  return jsonb_build_object('id',saved.id,'status',case when active_values is null then 'planned' else 'applied' end,
    'values',active_values,'effective_date',p_effective_date);
end;
$function$;
revoke all on function public.agai_schedule_reference_change(text,jsonb,jsonb,date) from public,anon,authenticated;
grant execute on function public.agai_schedule_reference_change(text,jsonb,jsonb,date) to authenticated;

create function public.agai_cancel_reference_change(p_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $function$
declare actor record;
begin
  select * into actor from agai_private.current_access();
  if not found or actor.app_role<>'superadmin' or not actor.can_login or not actor.can_operate
    then raise exception 'AGAI_REFERENCE_FORBIDDEN' using errcode='42501'; end if;
  update public.agai_reference_changes set status='cancelled'
    where id=p_id and status='planned';
  return found;
end;
$function$;
revoke all on function public.agai_cancel_reference_change(bigint) from public,anon,authenticated;
grant execute on function public.agai_cancel_reference_change(bigint) to authenticated;

create function agai_private.apply_due_reference_changes() returns integer
language plpgsql security definer set search_path = '' as $function$
declare item record; applied_count integer:=0;
begin
  for item in select id from public.agai_reference_changes
    where status='planned' and effective_date<=(clock_timestamp() at time zone 'Europe/Paris')::date
    order by effective_date,id
  loop
    begin
      perform agai_private.apply_reference_change(item.id);
      applied_count:=applied_count+1;
    exception when others then
      update public.agai_reference_changes set status='conflict',error_code=sqlstate
        where id=item.id and status='planned';
    end;
  end loop;
  return applied_count;
end;
$function$;
revoke all on function agai_private.apply_due_reference_changes() from public,anon,authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('agai-apply-reference-changes','*/5 * * * *',
  'select agai_private.apply_due_reference_changes()');
commit;
