-- Préparé, non exécuté en production.
-- À exécuter uniquement après publication du client compatible et de la
-- fonction de connexion conservant auth_email_station. Vérifier que les postes
-- d'administration actifs sont à jour et au repos avant d'ouvrir les mutations.
begin;
set local lock_timeout='2s';
update agai_private.personnel_feature_policy set enabled=true where singleton;
commit;
