-- Qualify row columns: actor.caserne_id = caserne_id was a tautology in RLS.
begin;
set local lock_timeout='2s';
drop policy agai_weekend_station_settings_read
  on public.agai_weekend_station_settings;
create policy agai_weekend_station_settings_read
  on public.agai_weekend_station_settings for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (actor.app_role='superadmin'
        or actor.caserne_id=agai_weekend_station_settings.caserne_id))
  );
drop policy agai_weekend_crews_read on public.agai_weekend_crews;
create policy agai_weekend_crews_read on public.agai_weekend_crews
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (actor.caserne_id=agai_weekend_crews.caserne_id
        or actor.app_role='superadmin'))
  );
drop policy agai_weekend_requests_read on public.agai_weekend_requests;
create policy agai_weekend_requests_read on public.agai_weekend_requests
  for select to authenticated using (
    exists (select 1 from agai_private.current_access() actor
      where actor.can_login and (
        actor.app_role='superadmin'
        or actor.caserne_id=agai_weekend_requests.caserne_id and (
          actor.login in (source_login,candidate_login)
          or actor.app_role='administrateur_caserne'
          or exists (select 1 from public.records e
            where e.id=agai_weekend_requests.caserne_id||'__equipe__'
              ||agai_weekend_requests.team_id and not e.deleted
              and e.data->>'resp'=actor.login)
        )
      ))
  );
commit;
