# Mot de passe provisoire : préparation et exploitation

Correctif préparé depuis la production V202612_0043, commit
`77308e3ce0f45bef28133bc86bd6edbe9bc457ee`. Proposition V202612_0045.
Aucune opération n’a été effectuée sur le projet Supabase de production.
Le lot des notifications (PR 156, V202612_0044) reste séparé ; les deux lots
devront être réunis et leur version vérifiée avant une publication commune.

## Parcours prévu

L’administrateur utilise « Provisoire 24 h » après vérification de l’identité de
l’agent. Le serveur génère le mot de passe ; il est affiché pour transmission
confidentielle puis effacé à la fermeture de la fenêtre. Un administrateur garde
son périmètre de caserne et les restrictions sur les comptes privilégiés.
Le superadministrateur conserve son périmètre global. Les pouvoirs doivent être
activés par le code personnel et vérifiés par le serveur.

La première connexion au provisoire ouvre uniquement les champs du nouveau mot
de passe et de sa confirmation. L’agent enregistre son mot de passe personnel,
différent du provisoire, puis se reconnecte normalement. Les anciennes sessions
et le provisoire ne permettent plus d’accéder aux données.

La durée est exactement 24 heures à partir de l’émission, selon l’horloge de la
base. Un provisoire expiré laisse le compte en récupération jusqu’à une nouvelle
émission ; il ne réactive pas l’ancien mot de passe. Le formulaire dispose d’un
droit limité à 15 minutes, dans la limite des 24 heures. Une nouvelle connexion
au provisoire peut renouveler ce formulaire sans prolonger le provisoire.

## Contrôles serveur

- Aucun JWT Auth ou profil métier n’est renvoyé lors d’une connexion provisoire.
  Le provisoire n’est jamais défini comme mot de passe Supabase Auth.
- Le droit de récupération est aléatoire, conservé uniquement en mémoire côté
  client, enregistré sous forme d’empreinte côté serveur et consommé au succès.
- Le changement obligatoire est contrôlé par un verrou Data API, le contrôle
  d’accès existant et des politiques RLS restrictives sur les tables publiques.
  Les anciens JWT restent refusés après la récupération parce que leur session
  Auth n’existe plus.
- La finalisation vérifie l’invalidation des sessions avant de mettre à jour,
  dans une transaction SQL, l’empreinte métier et l’état de récupération.
- Un verrou par compte et un droit de finalisation de 60 secondes empêchent
  deux changements concurrents. Un échec conserve le verrou d’accès et permet
  de reprendre la procédure. Les écritures dans les données métier ne sont pas
  nécessaires.
- Un compte jamais connecté peut être lié à une identité technique avec un secret
  serveur non communiqué. La liaison et le verrou de récupération sont enregistrés
  ensemble. Une création technique interrompue est réutilisable lors d’une reprise.
- L’ancienne action `admin_reset`, qui acceptait un mot de passe définitif choisi
  par l’administrateur, renvoie HTTP 426. Les clients doivent être actualisés.
  Le changement volontaire de son propre mot de passe conserve ses contrôles.
- L’audit contient la cible, l’auteur, l’opération et sa date. Aucun mot de passe,
  droit de formulaire ou empreinte de mot de passe n’y est inscrit.

Ces choix s’appuient sur les recommandations
[OWASP de récupération des comptes](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html),
le [contrôle des sessions Supabase](https://supabase.com/docs/guides/auth/sessions)
et les [contrôles Data API](https://supabase.com/docs/guides/api/securing-your-api).

## Ressources et conservation

Aucun service payant, projet hébergé, SMS, envoi d’email, tâche périodique ou
augmentation de capacité n’est ajouté. Le délai est vérifié lors des requêtes.
Le SDK existant est fixé à la version testée `@supabase/supabase-js@2.121.0`,
avec sa configuration et son fichier de verrouillage Deno.

L’installation ne réinitialise aucun compte et ne modifie aucun rapport, PILP,
planning, profil, qualification ou abonnement de notification. Une réinitialisation
concerne uniquement les droits de connexion du compte explicitement choisi.
Les codes personnels restent configurés ; leurs élévations de droits sont révoquées.

## Validation

Voir `validation.json`. Les données sont fictives et les services de test restent
sur la boucle locale : PostgreSQL 17.12, Supabase Auth 2.200.0, PostgREST 16.8 et
Deno 2.9.10. Aucun mot de passe ou compte réel de production n’est utilisé.

Les scénarios couvrent les périmètres administrateurs, les anciens JWT, les appels
directs, l’échéance exacte, la confirmation, le provisoire réutilisé comme nouveau
mot de passe, les reprises après erreur Auth/révocation/finalisation, les requêtes
concurrentes, les comptes jamais connectés et le retour arrière.

Les suites JavaScript sont exécutées dans les modes modules et bundle. Les
scénarios SQL sont inclus dans les deux workflows existants. L’interface de
récupération a été contrôlée aux largeurs 390 et 1366 px dans Chrome local.
Les services locaux sont arrêtés à la fin des scénarios Auth.

## Publication future

1. Recontrôler le commit courant et les modifications de `agai-account-link` pour
   conserver les corrections déjà publiées. Réunir les éventuels lots validés
   depuis le commit de départ et relancer leurs contrôles.
2. Vérifier les réglages `pgrst.db_pre_request` et les schémas exposés. La migration
   refuse de remplacer un contrôle existant, y compris au niveau de la base,
   ou une fonction d’accès dont la structure attendue a changé.
3. Appliquer uniquement `20261225175838_password_recovery_24h.sql`, puis attendre
   le rechargement du cache Data API. Aucune récupération n’est créée par ce SQL.
4. Déployer la fonction `agai-account-link` préparée avec son `deno.json` et son
   `deno.lock`, en conservant ses secrets et son réglage de vérification JWT.
   Contrôler l’accès normal avant de publier l’interface et `version.json`.
5. Publier l’interface, vérifier la version et tester une récupération autorisée
   sur un compte prévu à cet effet. Ne pas réinitialiser tous les agents.

La migration doit précéder la fonction Edge : cette dernière refuse les connexions
si son service de contrôle SQL est indisponible. Les clients anciens ne peuvent
pas contourner l’obligation de changement.

## Retour arrière

Avant toute utilisation, la restauration de la fonction et de l’interface peut
être accompagnée de `supabase/rollback/20261225175838_password_recovery_24h.sql`.
Le script restaure la définition d’accès sauvegardée et le réglage de la Data API.

Dès qu’une récupération ou une identité technique de récupération existe, le
retour arrière SQL est refusé pour conserver les protections, l’audit et les
nouveaux mots de passe. Pour suspendre de nouvelles émissions, le mainteneur peut
désactiver `issuing_enabled` dans `agai_private.password_recovery_policy`, en
conservant les écrans et le service qui terminent les récupérations en cours.
La remise en service se fait ensuite par correctif ; les anciens mots de passe
ne doivent jamais être restaurés.
