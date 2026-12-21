-- Habilitation du chef de corps pour la permanence téléphonique de chaque UT.
-- Son compte reste à l'État-Major ; aucun compte local n'est dupliqué.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create table public.agai_chief_phone_station_grants (
  login text not null,
  caserne_id text not null check (caserne_id ~ '^CIS[0-9]{2,}$'),
  active boolean not null default false,
  changed_at timestamptz not null default now(),
  changed_by text not null,
  primary key (login,caserne_id)
);
alter table public.agai_chief_phone_station_grants enable row level security;
revoke all on public.agai_chief_phone_station_grants from public,anon,authenticated;
create index agai_chief_phone_station_grants_active_idx
  on public.agai_chief_phone_station_grants(caserne_id,login) where active;

create table agai_private.chief_phone_grant_audit (
  id bigint generated always as identity primary key,
  login text not null,
  caserne_id text not null,
  old_active boolean,
  new_active boolean not null,
  changed_by text not null,
  changed_at timestamptz not null default now()
);
alter table agai_private.chief_phone_grant_audit enable row level security;
revoke all on agai_private.chief_phone_grant_audit from public,anon,authenticated;

create function agai_private.chief_phone_grants_read()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false) then
    raise exception 'AGAI_CHIEF_PHONE_ACCESS_DENIED' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'login',g.login,'caserne_id',g.caserne_id,'active',g.active,
    'changed_at',g.changed_at,'nom',c.last_name,'prenom',c.first_name)
    order by g.caserne_id),'[]'::jsonb) into result
  from public.agai_chief_phone_station_grants g
  join public.agai_identity_credentials c on c.login=g.login
    and c.app_role='chef_corps' and c.caserne_id='EMAJ' and c.active
  where actor.app_role='superadmin'
    or actor.app_role='administrateur_caserne' and actor.caserne_id=g.caserne_id
    or actor.app_role='chef_corps' and actor.login=g.login;
  return result;
end;
$$;
revoke all on function agai_private.chief_phone_grants_read() from public,anon,authenticated;
grant execute on function agai_private.chief_phone_grants_read() to authenticated;
create function public.agai_chief_phone_grants_read()
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.chief_phone_grants_read(); $$;
revoke all on function public.agai_chief_phone_grants_read() from public,anon,authenticated;
grant execute on function public.agai_chief_phone_grants_read() to authenticated;

create function agai_private.chief_phone_grant_set(p_login text,p_station text,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare actor record; previous boolean;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login and actor.can_operate,false)
    or actor.app_role<>'superadmin' then
    raise exception 'AGAI_CHIEF_PHONE_SUPERADMIN_REQUIRED' using errcode='42501';
  end if;
  if p_enabled is null or p_station is null or p_station !~ '^CIS[0-9]{2,}$'
    or not agai_private.fmpa_station_exists(p_station)
    or not exists(select 1 from public.agai_identity_credentials c
      where c.login=p_login and c.app_role='chef_corps'
        and c.caserne_id='EMAJ' and c.active)
    or not exists(select 1 from public.records r
      cross join lateral jsonb_array_elements(case
        when jsonb_typeof(r.data->'GLOBAL_ACCOUNTS')='array'
        then r.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) account
      where r.id='_GLOBAL__global__main' and r.caserne='_GLOBAL'
        and r.type='global' and not r.deleted
        and account->>'role'='chef_corps' and account->>'l'=p_login) then
    raise exception 'AGAI_CHIEF_PHONE_INVALID_ASSIGNMENT' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('AGAI_CHIEF_PHONE_'||p_login||'_'||p_station));
  select active into previous from public.agai_chief_phone_station_grants
    where login=p_login and caserne_id=p_station for update;
  if found and previous is not distinct from p_enabled then
    return jsonb_build_object('active',p_enabled);
  end if;
  insert into public.agai_chief_phone_station_grants
    (login,caserne_id,active,changed_at,changed_by)
    values(p_login,p_station,p_enabled,now(),actor.login)
    on conflict(login,caserne_id) do update set active=excluded.active,
      changed_at=excluded.changed_at,changed_by=excluded.changed_by;
  insert into agai_private.chief_phone_grant_audit
    (login,caserne_id,old_active,new_active,changed_by)
    values(p_login,p_station,previous,p_enabled,actor.login);
  return jsonb_build_object('active',p_enabled);
end;
$$;
revoke all on function agai_private.chief_phone_grant_set(text,text,boolean)
  from public,anon,authenticated;
grant execute on function agai_private.chief_phone_grant_set(text,text,boolean)
  to authenticated;
create function public.agai_chief_phone_grant_set(p_login text,p_station text,p_enabled boolean)
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.chief_phone_grant_set(p_login,p_station,p_enabled); $$;
revoke all on function public.agai_chief_phone_grant_set(text,text,boolean)
  from public,anon,authenticated;
grant execute on function public.agai_chief_phone_grant_set(text,text,boolean)
  to authenticated;

create function agai_private.chief_phone_grants_revoke_on_reassignment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare old_chief text; new_chief text; changed record;
begin
  select account->>'l' into old_chief
    from jsonb_array_elements(case when jsonb_typeof(old.data->'GLOBAL_ACCOUNTS')='array'
      then old.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) account
    where account->>'role'='chef_corps' limit 1;
  select account->>'l' into new_chief
    from jsonb_array_elements(case when jsonb_typeof(new.data->'GLOBAL_ACCOUNTS')='array'
      then new.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) account
    where account->>'role'='chef_corps' limit 1;
  if old_chief is not distinct from new_chief then return new; end if;
  for changed in update public.agai_chief_phone_station_grants
    set active=false,changed_by='reassignment',changed_at=now()
    where active and login in (old_chief,new_chief)
    returning login,caserne_id
  loop
    insert into agai_private.chief_phone_grant_audit
      (login,caserne_id,old_active,new_active,changed_by)
      values(changed.login,changed.caserne_id,true,false,'reassignment');
  end loop;
  return new;
end;
$$;
revoke all on function agai_private.chief_phone_grants_revoke_on_reassignment()
  from public,anon,authenticated;
create trigger agai_chief_phone_grants_revoke_on_reassignment
  after update of data on public.records
  for each row when (new.id='_GLOBAL__global__main')
  execute function agai_private.chief_phone_grants_revoke_on_reassignment();

create function agai_private.chief_phone_duty_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare duty_login text;
begin
  if new.type<>'astrTelDuty' or new.deleted then return new; end if;
  duty_login:=new.data->>'login';
  if not exists(select 1 from public.agai_identity_credentials c
    where c.login=duty_login and c.app_role='chef_corps') then return new; end if;
  -- Un ancien service peut rester lisible après retrait du droit ; une
  -- nouvelle attribution ou un changement de titulaire exige le droit actif.
  if tg_op='UPDATE' then
    if old.type='astrTelDuty' and not old.deleted
      and old.data->>'login'=duty_login then return new; end if;
  end if;
  if not exists(select 1 from public.agai_chief_phone_station_grants g
    where g.login=duty_login and g.caserne_id=new.caserne and g.active) then
    raise exception 'AGAI_CHIEF_PHONE_STATION_NOT_GRANTED' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function agai_private.chief_phone_duty_guard()
  from public,anon,authenticated;
create trigger agai_chief_phone_duty_guard before insert or update of data,deleted
  on public.records for each row when (new.type='astrTelDuty')
  execute function agai_private.chief_phone_duty_guard();

-- Projection des seules cellules téléphoniques du chef, pour comptabiliser
-- ses heures à l'État-Major sans importer les données des autres casernes.
create function agai_private.chief_phone_hours_read()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor record; chief_login text; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false)
    or actor.app_role not in ('superadmin','chef_corps') then
    raise exception 'AGAI_CHIEF_PHONE_HOURS_FORBIDDEN' using errcode='42501';
  end if;
  select account->>'l' into chief_login
  from public.records global_config
  cross join lateral jsonb_array_elements(case
    when jsonb_typeof(global_config.data->'GLOBAL_ACCOUNTS')='array'
    then global_config.data->'GLOBAL_ACCOUNTS' else '[]'::jsonb end) account
  where global_config.id='_GLOBAL__global__main' and not global_config.deleted
    and account->>'role'='chef_corps' limit 1;
  if chief_login is null then return '[]'::jsonb; end if;
  if actor.app_role='chef_corps' and actor.login<>chief_login then
    raise exception 'AGAI_CHIEF_PHONE_HOURS_FORBIDDEN' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('caserne_id',config.caserne,
    'login',chief_login,'months',filtered.months)),'[]'::jsonb) into result
  from public.records config
  cross join lateral (
    select jsonb_object_agg(cell.key,cell.value) as months
    from jsonb_each(case when jsonb_typeof(config.data->'astrTelData')='object'
      then config.data->'astrTelData' else '{}'::jsonb end) cell(key,value)
    where left(cell.key,length(chief_login)+1)=chief_login||'_'
      and jsonb_typeof(cell.value)='object'
  ) filtered
  where config.type='config' and not config.deleted
    and config.caserne ~ '^CIS[0-9]{2,}$' and filtered.months is not null;
  return result;
end;
$$;
revoke all on function agai_private.chief_phone_hours_read()
  from public,anon,authenticated;
grant execute on function agai_private.chief_phone_hours_read() to authenticated;
create function public.agai_chief_phone_hours_read()
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.chief_phone_hours_read(); $$;
revoke all on function public.agai_chief_phone_hours_read()
  from public,anon,authenticated;
grant execute on function public.agai_chief_phone_hours_read() to authenticated;

create function agai_private.chief_phone_duties_read()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare actor record; result jsonb;
begin
  select * into actor from agai_private.current_access();
  if not found or not coalesce(actor.can_login,false)
    or actor.app_role<>'chef_corps' then
    raise exception 'AGAI_CHIEF_PHONE_DUTIES_FORBIDDEN' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('caserne_id',r.caserne,
    'start',r.data->>'start','end',r.data->>'end')
    order by r.data->>'start'),'[]'::jsonb) into result
  from public.records r where r.type='astrTelDuty' and not r.deleted
    and r.data->>'login'=actor.login
    and r.caserne ~ '^CIS[0-9]{2,}$';
  return result;
end;
$$;
revoke all on function agai_private.chief_phone_duties_read()
  from public,anon,authenticated;
grant execute on function agai_private.chief_phone_duties_read() to authenticated;
create function public.agai_chief_phone_duties_read()
returns jsonb language sql security invoker set search_path = ''
as $$ select agai_private.chief_phone_duties_read(); $$;
revoke all on function public.agai_chief_phone_duties_read()
  from public,anon,authenticated;
grant execute on function public.agai_chief_phone_duties_read() to authenticated;
commit;
