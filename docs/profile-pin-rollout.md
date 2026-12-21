# Code personnel et pouvoirs A/SA — mise en service

Le code personnel à six chiffres n'est jamais conservé dans le navigateur ou en clair en base. La fonction serveur calcule un HMAC avec `AGAI_PIN_PEPPER` si ce secret est configuré, sinon avec la clé serveur Supabase déjà présente. Ne jamais mettre ces secrets dans le dépôt, dans `runtime-config.js` ou dans une capture. Si la clé utilisée est remplacée, les codes existants devront être réinitialisés.

La protection est liée au `session_id` Supabase, séparée pour le profil, le pouvoir A et le pouvoir SA, et expire après dix minutes. Cinq erreurs verrouillent le code pendant quinze minutes. Le mot de passe actuel est exigé pour créer/changer le code et pour changer le mot de passe. Un administrateur peut réinitialiser le code d'un agent de sa caserne ; un superadministrateur peut réinitialiser celui de tout autre compte. Une réinitialisation révoque immédiatement les octrois en cours et laisse le mot de passe intact. Les réinitialisations sont journalisées.

Le superadministrateur ne peut pas réinitialiser son propre code oublié : le déblocage de son compte exige une procédure d'exploitation distincte, contrôlée hors de la tablette. Ne pas contourner le code par le navigateur.

## Ordre impératif

1. Tester sur une base de démonstration isolée, y compris connexion sur deux appareils, tablette partagée, expiration, code oublié, compte suspendu et actions A/SA directes sur l'API.
2. Si possible, créer un secret dédié `AGAI_PIN_PEPPER` (au moins 32 caractères, différent entre production et démonstration). Sinon la fonction utilise la clé de service Supabase déjà configurée.
3. Appliquer uniquement `20261221173655_profile_pin_elevation.sql` (tables et fonctions sans changement des droits existants).
4. Déployer `agai-account-link` avec le nouveau code. La politique en base reste inactive : vérifier que les opérations existantes fonctionnent toujours.
5. Publier l'interface : à sa prochaine connexion, chaque utilisateur doit créer son premier code avant de poursuivre ; un refus le déconnecte. Vérifier qu'un administrateur puis un superadministrateur peuvent activer/désactiver leurs pouvoirs, et qu'une réinitialisation d'agent fonctionne. Prévenir les autres utilisateurs de la mise à jour ; aucune saisie en cours ne doit être effacée ou rechargée de force.
6. Vérifier avant la bascule qu'aucune ancienne permission d'écriture anonyme ne permet une opération administrative hors de `current_access()`.
7. Appliquer `20261221175500_profile_pin_enforcement.sql` : la politique Edge et la fonction SQL basculent dans la même transaction. Vérifier une action privilégiée autorisée après code et refusée sans code, sur une session neuve et une ancienne copie.

Ne pas appliquer directement la seconde migration : les utilisateurs d'une ancienne version verraient encore les boutons A/SA, mais toutes les actions protégées par `current_access()` seraient refusées. Tant que les deux verrous (Edge et SQL) ne sont pas actifs, la protection n'est **pas** complète.

Si le verrouillage provoque un incident, désactiver la politique `agai_private.profile_pin_policy.enforced` et restaurer la définition précédente de `agai_private.current_access()` de `20261106210444_admin_multi_station_access_v202611_0013.sql` dans une même transaction. Conserver les codes et le journal ; ne supprimer aucune donnée opérationnelle. La restauration doit être validée sur une copie de test avant exécution sur la production.
