-- Retour arrière de fonctionnement, sans effacer ni inverser une mutation.
-- Conserver la compatibilité auth_email_station dans la fonction de connexion
-- si des mutations réelles ont été confirmées après une publication future.
begin;
set local lock_timeout='2s';
update agai_private.personnel_feature_policy set enabled=false where singleton;
do $$declare definition text;renfort_definition text;begin
  select original_current_access into definition from agai_private.personnel_feature_policy where singleton;
  if definition is null then raise exception 'AGAI_PERSONNEL_ROLLBACK_BASELINE_MISSING';end if;
  execute definition;
  select original_start_renfort into renfort_definition from agai_private.personnel_feature_policy where singleton;
  if renfort_definition is null then raise exception 'AGAI_PERSONNEL_ROLLBACK_RENFORT_MISSING';end if;
  execute renfort_definition;
end$$;
-- Les dossiers, archives, événements, rattachements d'authentification et
-- autorisations historisées restent conservés. Aucun piquet n'est écrit.
notify pgrst,'reload schema';
commit;
