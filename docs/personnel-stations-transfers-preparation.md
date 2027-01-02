# Préparation des rattachements, mutations et statistiques

Préparation locale à partir de la production **V202701_0070**, commit `6bbd590c4fbb3152337d0a138d8954b090857eea`. Les changements sont dans la copie isolée `C:\Users\thiba\.codex\visualizations\2026\12\22\01a29e9f-767a-7c53-b034-d1b002b17a3a\agai-multicasernes-mutations-v70`.

**Aucune publication et aucune écriture de production. Aucun rattachement réel de Valéry ni aucune mutation réelle. Aucun projet Supabase, abonnement ou tâche planifiée créé.** Une dépendance de test existante a été réutilisée depuis le cache local, sans téléchargement.

## Rattachement de Valéry à plusieurs casernes

La carte du responsable formation dans l’État-major propose les **Casernes d’activité**. Le superadmin peut autoriser ou retirer, caserne par caserne, l’astreinte téléphonique, la prise d’appel et la participation aux interventions. L’historique des autorisations est conservé côté serveur et consultable dans cette carte.

Le compte, son identifiant et sa caserne de rattachement principale restent uniques. Les casernes supplémentaires reçoivent une projection de sélection opérationnelle, pas une copie de compte. Cette projection est exclue des sauvegardes et des envois de fiches de personnel.

Valéry dispose d’un choix de caserne d’activité. Les appels, départs et renforts sont enregistrés dans la caserne choisie avec son identité. Dans une caserne supplémentaire, les autorisations ne donnent pas l’administration du personnel, la préparation des formations ou l’accès aux disponibilités non publiées des autres agents.

Le serveur vérifie l’autorisation sur chaque opération. Le retrait du droit ou du rôle responsable formation interdit les nouveaux usages concernés et ne réactive pas automatiquement les anciennes autorisations si le rôle est redonné. Les permanences et interventions déjà enregistrées restent conservées.

Le changement de caserne attend la fin de la saisie et de la synchronisation de la caserne active. Une file conservée pour une autre caserne n’empêche pas d’y retourner pour la reprendre. Le contexte précédent est rétabli si le chargement échoue. Une réponse arrivée après un changement de compte ne remplace pas les données du nouveau titulaire.

## Mutation et conservation du dossier

La gestion du personnel permet d’ouvrir **Dossier de carrière et mutations** depuis le suivi d’un agent. Un administrateur de la caserne de départ ou le superadmin prépare la demande ; **seul le superadmin avec ses pouvoirs actifs la confirme**.

Une demande peut être préparée avec une date future. La confirmation effective est permise **le jour prévu**, après relecture du dossier récent. Aucun dossier d’accueil ni droit d’accès n’est créé à l’avance. Si la date est dépassée, il faut annuler la demande et en préparer une nouvelle avec la date correcte. Il n’y a pas de nouvelle tâche automatique en arrière-plan.

La confirmation effectue dans une seule transaction l’archivage source, le dossier d’accueil et la mise à jour des liaisons d’accès. Une interruption ne laisse pas un transfert à moitié effectué. Une nouvelle tentative après perte de réponse ne crée pas une deuxième mutation.

| Caserne de départ | Caserne d’accueil |
| --- | --- |
| Garde le dossier archivé et protégé contre les anciennes copies locales. | Reçoit les grades et dates d’effet, qualifications, périodes d’arrêt et décisions antérieures. |
| Garde les dates du passage, la destination et l’auteur de la décision. | Poursuit le suivi du dossier à partir de la date effective. |
| Garde ses interventions, activités et statistiques historiques. | Peut consulter le journal administratif de cet agent, avec pagination. |
| Ne voit pas les événements ajoutés dans la nouvelle caserne après le départ. | Conserve un arrêt en cours et les restrictions correspondantes jusqu’à sa fin. |

Les désignations de responsable formation et les droits d’administration propres à l’ancienne caserne sont retirés. Les qualifications personnelles, dont les fonctions de formateur, sont conservées. Les transferts successifs et le retour dans une ancienne caserne conservent les passages précédents ; l’ancien dossier n’est pas écrasé sans archive.

Le journal complet et les décisions du dossier restent réservés aux gestionnaires habilités. Un collègue reçoit les informations utiles aux sélections opérationnelles ; il ne télécharge pas le journal ou le motif des arrêts importés. Les plages d’indisponibilité peuvent rester nécessaires au planning, sans leur nature médicale.

Le compte Auth conserve son identité et son mot de passe. Une adresse technique d’authentification stable permet de changer de caserne sans recréer le compte. Le parcours du mot de passe provisoire utilise aussi cette adresse après une mutation. Les anciennes métadonnées peuvent être réparées à la connexion sans modifier le mot de passe.

Une reconnexion automatique ne ferme pas une saisie ou une file locale encore en attente. L’appareil affiche une indication et conserve son contenu ; une ancienne saisie concernant la caserne de départ peut nécessiter l’aide d’un administrateur pour sa reprise. Aucun brouillon local n’est envoyé dans la nouvelle caserne sous prétexte de la mutation.

## Refus qui protègent les données

La mutation est refusée si le dossier a changé depuis sa consultation, si un dossier actif existe déjà à l’arrivée, si une intervention est ouverte pour cet agent, si des piquets ou une permanence téléphonique restent à examiner, ou si une ancienne responsabilité d’équipe à l’arrivée exige une décision séparée.

**Ces refus ne modifient pas les piquets, les équipes, les permanences ou les validations.** La mutation ne recalcule et ne réaffecte aucun équipage. Les modules de calcul et d’enregistrement des piquets existants restent identiques à la base de préparation.

## Statistiques « Dispos/semaine »

Selon la précision confirmée par l’utilisateur :

- les semaines terminées sont comptées ;
- la semaine en cours est comptée uniquement lorsque son planning est publié après validation des disponibilités et des piquets ;
- **les semaines futures sont exclues, même déjà validées**, jusqu’à leur début.

Les tableaux de disponibilités et d’heures de piquet de cette rubrique appliquent le même filtre. L’heure de début de semaine configurée est respectée, ainsi que les semaines qui chevauchent deux années. Aucune disponibilité, affectation ou validation n’est modifiée. Les autres rubriques statistiques conservent leurs calculs.

## Vérifications réalisées

Les tests couvrent les autorisations par caserne, les vrais contrôles SQL de session et de PIN, les refus d’accès, les données de sélection minimales, les appels et départs via les fonctions opérationnelles existantes, le refus d’un double engagement et le départ en renfort avec le nom et le grade de l’agent.

Les essais de mutation utilisent des agents fictifs avec plusieurs grades datés, des qualifications, un arrêt en cours et des décisions antérieures. Ils vérifient les deux dossiers, les passages successifs, le retour dans une ancienne caserne, les anciennes copies locales, les refus de dates, la pagination du journal, la confidentialité et une panne injectée après la première écriture. Les configurations, piquets, validations et activités protégées sont comparés avant et après.

Les éléments réels de l’interface et leurs gestionnaires sont testés dans des profils Chromium neufs aux dimensions iPhone, Android et ordinateur. Les essais conservent un texte modifié et un brouillon IndexedDB lors des refus de changement de caserne. Ils contrôlent aussi les cases de rattachement et la conservation du formulaire après un refus de demande de mutation.

Le 02/01/2027, une validation supplémentaire a utilisé **la vraie authentification Supabase Auth (GoTrue)**, PostgreSQL 17.12, PostgREST 16.8 et le gestionnaire TypeScript AGAI préparé, exécuté avec Deno 2.9.10 et supabase-js 2.121.0. Les sept identités sont fictives, mais leurs comptes, mots de passe, sessions, jetons et contrôles de droits sont réellement gérés par GoTrue. Le code officiel Auth v2.200.0 déjà installé est adapté seulement pour son écoute réseau sous Windows ; les migrations et le fonctionnement d’authentification sont conservés.

**25 scénarios d’intégration réussis, aucun échec.** Ils couvrent les autorisations par caserne, le PIN lié à une session réelle, les appels et départs, les renforts, le retrait immédiat d’un rattachement, les arrêts, la confidentialité, les mutations et retours successifs, la reconnexion avec la même identité et le même mot de passe, la réparation des métadonnées et le renouvellement de session. Deux requêtes réellement simultanées vérifient l’absence de double attribution et de double mutation. Une réponse HTTP perdue et une panne de mise à jour des métadonnées sont également testées.

Le parcours du mot de passe provisoire est vérifié après une mutation : expiration à 24 heures, absence d’accès métier avant changement, reprise après une panne de lecture de l’identité stable, conservation du même compte et révocation des anciennes sessions après le changement volontaire du mot de passe fictif. Le changement de mot de passe observé dans ce seul scénario est attendu ; les mutations et reconnexions ordinaires ne changent aucun mot de passe.

Tous les services et toutes les requêtes de ces essais sont limités à `127.0.0.1`. Une nouvelle base locale a été créée uniquement avec des dossiers fictifs et les définitions SQL de référence conservées localement. Les configurations, piquets et validations de test restent identiques. Les services sont arrêtés et leurs cinq ports sont fermés à la fin. Aucun téléchargement, projet distant ou abonnement n’a été nécessaire.

La suite utilise un schéma applicatif reconstitué localement, pas une copie de la base de production. Storage, Realtime et les tâches planifiées Supabase ne font pas partie de cette validation. Les contrôles d’interface existants utilisent Chromium ; aucun appareil physique iPhone ou Android, ni WebKit, n’est piloté.

Les rapports complets et les empreintes des fichiers préparés sont consignés dans `artifacts/preparation-rattachements-mutations-stats-2027-01-02.json`.

Vérification finale : **1 258 tests réussis sur les modules, 1 258 sur l’application assemblée, 81 tests SQL réussis et 25 scénarios supplémentaires avec la vraie authentification**, aucun échec ni test ignoré. Les 40 fichiers JavaScript de l’application et les deux nouveaux scripts de validation passent l’analyse de syntaxe ; l’application assemblée correspond exactement aux modules. Les 445 fichiers de départ ont été comparés : 15 sont modifiés et 15 fichiers sont ajoutés. Les modules de piquets, d’intervention, de PILP et de protection des rapports listés dans le rapport conservent leurs empreintes d’origine. La validation Auth n’a nécessité aucun changement supplémentaire du correctif applicatif ou de sa migration.

Le rapport Auth est conservé dans `artifacts/validation-rattachements-mutations-auth-reelle-2027-01-02.json`. Les scripts reproductibles sont `tests/native/run-personnel-real-auth.cjs` et `tests/native/personnel-real-auth-scenarios.cjs` dans la copie préparée. Ils demandent les chemins locaux `AGAI_NATIVE_ROOT` (outils déjà installés) et `AGAI_BASELINE_REPO` (fixtures techniques déjà conservées dans le dossier du projet) ; ils n’installent aucun service distant.

## Installation et retour arrière préparés, non exécutés

- Migration locale : `supabase/migrations/20270102170659_personnel_station_grants_and_career_transfers.sql`.
- Activation distincte : `supabase/activation/personnel-stations-transfers.sql`.
- Retour arrière : `supabase/rollback/20270102170659_personnel_station_grants_and_career_transfers.sql`.

La migration seule laisse les nouveaux parcours **désactivés**. Une publication ultérieure devra d’abord vérifier l’état réel du serveur, puis installer le schéma et la fonction de connexion compatibles, publier le client, vérifier que les postes d’administration actifs sont à jour et au repos, et seulement ensuite activer les nouveaux parcours. Le numéro de publication sera calculé à ce moment avec `operations/prochaine-version-agai.cjs` et l’heure de Paris ; aucun numéro n’est réservé ni aucune version renumérotée ici.

La validation avec GoTrue, PostgreSQL, PostgREST et le gestionnaire de connexion réel est terminée. Une installation native locale existante a permis ce contrôle sans Docker et sans frais supplémentaires. La publication et l’activation en production restent à effectuer uniquement sur instruction distincte de l’utilisateur, après vérification de l’état du serveur et des postes d’administration.

Le retour arrière désactive les nouveaux rattachements et mutations et rétablit les fonctions de contrôle d’accès et de renfort antérieures. Il conserve les dossiers, les archives et les mutations déjà confirmées. Il maintient la protection de lecture des historiques importés. Si une mutation réelle a eu lieu après une publication future, il faut conserver la compatibilité `auth_email_station` dans la fonction de connexion ; revenir à une ancienne fonction ignorant ce champ pourrait empêcher la connexion de l’agent. Aucun retour arrière n’inverse silencieusement une mutation ni n’efface un dossier.

Le correctif préventif de récupération de synchronisation de Pascal reste dans sa copie distincte et n’est pas inclus dans cette préparation.
