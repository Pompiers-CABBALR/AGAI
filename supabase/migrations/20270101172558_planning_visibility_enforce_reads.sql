-- Étape d'activation, APRÈS publication du client qui lit agai_records_sync.
-- Les anciens clients restent incapables de lire les disponibilités cachées.
-- Ils doivent recevoir la mise à jour pour récupérer la configuration filtrée.
-- Aucun contenu métier n'est modifié.
do $$
begin
  if exists(select 1 from public.records r where not r.deleted and r.type='global'
    and coalesce(r.data->'DISPO_REQUESTS','{}'::jsonb) not in ('{}'::jsonb,'null'::jsonb)) then
    raise exception 'AGAI_PLANNING_LEGACY_REQUESTS_REVIEW_REQUIRED';
  end if;
end;
$$;
create policy agai_records_planning_visibility on public.records
as restrictive for select to authenticated
using (agai_private.planning_record_visible(caserne,type,data,
  (select agai_private.planning_read_context())));
notify pgrst,'reload schema';
