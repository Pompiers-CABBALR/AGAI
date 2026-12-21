-- La relève exceptionnelle prend le relais de l'édition directe à J−7.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '60s';

create function agai_private.weekend_request_window()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if (now() at time zone 'Europe/Paris') <
      new.service_date::timestamp + interval '7 hours' - interval '7 days' then
    raise exception 'AGAI_WEEKEND_USE_DIRECT_EDIT_BEFORE_J7'
      using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function agai_private.weekend_request_window()
  from public, anon, authenticated;
create trigger agai_weekend_request_window
  before insert on public.agai_weekend_requests
  for each row execute function agai_private.weekend_request_window();
commit;
