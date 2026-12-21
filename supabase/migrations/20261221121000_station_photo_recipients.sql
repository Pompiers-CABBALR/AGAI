-- Adresses distinctes de l'adresse générique d'envoi, conservées côté serveur.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table agai_private.station_photo_recipients (
  caserne_id text primary key check (caserne_id ~ '^CIS[0-9]{2,}$'),
  chief_email text not null default '',
  deputy_email text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null
);
alter table agai_private.station_photo_recipients enable row level security;
revoke all on agai_private.station_photo_recipients from public,anon,authenticated;

create table agai_private.station_photo_recipients_audit (
  id bigint generated always as identity primary key,
  caserne_id text not null,
  changed_by text not null,
  old_value jsonb,
  new_value jsonb,
  changed_at timestamptz not null default now()
);
alter table agai_private.station_photo_recipients_audit enable row level security;
revoke all on agai_private.station_photo_recipients_audit from public,anon,authenticated;

create function agai_private.station_photo_recipients_read()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false)
    or actor.app_role<>'superadmin' then
    raise exception 'AGAI_STATION_CONTACTS_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('caserne_id',caserne_id,
    'chief_email',chief_email,'deputy_email',deputy_email)
    order by caserne_id),'[]'::jsonb) into result
  from agai_private.station_photo_recipients;
  return result;
end;
$$;
revoke all on function agai_private.station_photo_recipients_read()
  from public,anon,authenticated;
grant execute on function agai_private.station_photo_recipients_read() to authenticated;
create function public.agai_station_photo_recipients_read()
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.station_photo_recipients_read(); $$;
revoke all on function public.agai_station_photo_recipients_read()
  from public,anon,authenticated;
grant execute on function public.agai_station_photo_recipients_read() to authenticated;

create function agai_private.station_photo_recipients_set(
  p_station text,p_chief_email text,p_deputy_email text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; before_row jsonb; after_row jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' or p_station is null
    or not agai_private.fmpa_station_exists(p_station) then
    raise exception 'AGAI_STATION_CONTACTS_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  p_chief_email:=btrim(coalesce(p_chief_email,''));
  p_deputy_email:=btrim(coalesce(p_deputy_email,''));
  if length(p_chief_email)>254 or length(p_deputy_email)>254
    or p_chief_email<>'' and p_chief_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
    or p_deputy_email<>'' and p_deputy_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
    raise exception 'AGAI_STATION_CONTACTS_EMAIL_INVALID' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_STATION_CONTACTS_'||p_station));
  select to_jsonb(recipient) into before_row from agai_private.station_photo_recipients recipient
    where caserne_id=p_station for update;
  insert into agai_private.station_photo_recipients
    (caserne_id,chief_email,deputy_email,updated_by)
    values(p_station,p_chief_email,p_deputy_email,actor.login)
    on conflict(caserne_id) do update set chief_email=excluded.chief_email,
      deputy_email=excluded.deputy_email,updated_at=now(),updated_by=excluded.updated_by;
  select to_jsonb(recipient) into after_row from agai_private.station_photo_recipients recipient
    where caserne_id=p_station;
  if before_row is distinct from after_row then
    insert into agai_private.station_photo_recipients_audit
      (caserne_id,changed_by,old_value,new_value)
      values(p_station,actor.login,before_row,after_row);
  end if;
  return jsonb_build_object('saved',true);
end;
$$;
revoke all on function agai_private.station_photo_recipients_set(text,text,text)
  from public,anon,authenticated;
grant execute on function agai_private.station_photo_recipients_set(text,text,text)
  to authenticated;
create function public.agai_station_photo_recipients_set(
  p_station text,p_chief_email text,p_deputy_email text)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.station_photo_recipients_set(
  p_station,p_chief_email,p_deputy_email); $$;
revoke all on function public.agai_station_photo_recipients_set(text,text,text)
  from public,anon,authenticated;
grant execute on function public.agai_station_photo_recipients_set(text,text,text)
  to authenticated;
commit;
