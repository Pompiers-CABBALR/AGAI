-- Retour arrière des droits de lecture uniquement. Aucune donnée modifiée.
drop policy if exists agai_records_planning_visibility on public.records;
notify pgrst,'reload schema';
