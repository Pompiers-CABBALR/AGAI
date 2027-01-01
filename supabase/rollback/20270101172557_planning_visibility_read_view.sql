-- À exécuter seulement après retour au client antérieur et retrait de la
-- politique restrictive. Sinon conserver la vue additive pour les clients V65.
drop view if exists public.agai_records_sync;
drop function if exists agai_private.planning_masked_station_config();
drop function if exists agai_private.planning_mask_piquets(jsonb,jsonb);
drop function if exists agai_private.planning_record_visible(text,text,jsonb,jsonb);
drop function if exists agai_private.planning_read_context();
notify pgrst,'reload schema';
