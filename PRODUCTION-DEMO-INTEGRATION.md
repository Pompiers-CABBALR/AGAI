# Intégration de la démonstration vers AGAI production

État : préparation sur branche isolée. Aucun changement de cette branche n'est déployé.

## Écart constaté

- Production examinée : V202612_0020. Démonstration examinée : V202612_0054.
- Cinq modules de démonstration n'existent pas en production : accès État-Major multi-casernes, notifications web, calendrier FMPA, équipages prévisionnels du week-end, paramètres d'astreinte par caserne.
- Vingt modules communs ont divergé. Une copie globale écraserait des règles de synchronisation, de droits et d'interventions propres à la production.
- La démonstration conserve encore la photo de nid dans `_frelonData.photo` et dans le rapport PDF. L'envoi sans stockage n'est pas implémenté dans cette source.

## Ordre de livraison

1. **Socle et droits** : migrer les tables/RPC État-Major et les accès multi-casernes, sans donner accès à la vue superadmin. Vérifier prise d'appel, création, modification et suivi d'intervention dans chaque caserne autorisée ; les heures personnelles restent imputées à l'État-Major selon le barème de l'intervention.
2. **Formation** : calendrier FMPA partagé et dates communes, priorité visuelle à la caserne courante, thèmes séparés des dates (une FMPA de février peut être tenue en janvier), horaires gérés uniquement par la caserne. Chef de corps : effectifs par situation ; responsable formation : formateurs par caserne.
3. **Astreintes** : vocabulaire et paramètres par caserne, consultation selon les droits, équipage prévisionnel du week-end activable par caserne, planning annuel, verrouillage à J−7 et relève exceptionnelle tracée.
4. **Interventions et rapports** : reprendre chaque changement de la démonstration avec tests de non-régression. Priorité manuelle avec motif obligatoire côté interface et serveur. Retirer le bandeau « ORIGINAL N°… » de l'impression, mais conserver le registre serveur.
5. **Photos de nids** : nouveau parcours, non présent dans la démo : pièces jointes envoyées par une fonction serveur depuis l'adresse générique vers le chef de centre ET l'adjoint, après contrôle des destinataires enregistrés. Ne conserver ni base64 dans `records`, ni photo dans le PDF. Prévoir un accusé d'envoi et un traitement explicite des échecs sans perte silencieuse.
6. **Notifications et code de boîte à clés** : paramètres initiaux définis par superadmin puis réglables par les admins de leur caserne. Seuil des interventions en attente : 10, puis +5 par défaut ; notification unique par palier et caserne, sans doublon après reconnexion. Code de boîte à clés dans un coffre serveur séparé des données synchronisées ; lecture limitée aux personnels actifs ou en arrêt de travail de la caserne, activation explicite, journal d'accès, révocation immédiate. Jamais sur l'accueil ni dans une réponse publique.

## Contrôles de mise en production

- Migrer de façon additive ; les anciens appareils continuent à lire/écrire pendant le déploiement. Aucun rechargement forcé.
- Tester les droits négatifs : agent, responsable d'équipe, admin local, responsable formation, chef de corps, superadmin, autre caserne.
- Vérifier les migrations et les transactions sur environnement isolé avant toute application à la base réelle.
- Exécuter les tests de l'application assemblée, les tests de base et un essai fonctionnel sur appareils ; suivre les erreurs de synchronisation après chaque lot.
- Publier par lots réversibles avec critères de retour arrière. Ne pas supprimer de données existantes par migration.

La priorité manuelle et le retrait du bandeau d'impression sont publiés depuis V202612_0020. Les vues des effectifs et formateurs, puis les statistiques agrégées du chef de corps sont publiées en V21 à V24. Le calendrier FMPA partagé est préparé ici : mois pédagogique distinct de la date réelle, demandes et décisions, horaires de caserne et journal d'audit. Les événements communs et son intégration au planning annuel restent à faire. Les accès opérationnels multi-casernes ne sont pas encore déployés.

## Fonction État-Major et caserne de rattachement

- Le responsable formation exerce une fonction de gestion à l'État-Major, sans changer de caserne de rattachement. Son compte, ses disponibilités, ses piquets et ses interventions restent à Lapugnoy. Aucun transfert physique ni copie de fiches n'est nécessaire.
- Le rôle serveur `responsable_formation` donne accès aux vues de gestion prévues pour l'État-Major. Son rattachement CIS05 donne déjà accès à Lapugnoy ; seules les autres casernes d'exercice exigent une attribution explicite par le superadministrateur, avec historique et révocation. Le chef de corps conserve son rattachement EMAJ et ses attributions explicites.
- À partir de la mise en service, les heures du responsable formation doivent être imputées à l'État-Major, même si les activités et interventions ont lieu à Lapugnoy. Ce changement de destination comptable ne doit pas modifier les fiches historiques ni le barème de chaque intervention. Le calcul actuel des indemnités par caserne ne sait pas encore agréger ces heures : ce point reste bloquant avant fusion et mise en production.
- La lecture et l'écriture d'une caserne d'exercice sont limitées par le serveur aux interventions, PILP et renforts ; les fiches de personnel, paramètres et journaux ne doivent jamais être ouverts par ce seul droit. Le sélecteur et la prise d'appel nécessitent encore un répertoire opérationnel minimal sécurisé, puis un essai de bout en bout avant fusion. Les droits ne sont pas attribués implicitement par la migration.
