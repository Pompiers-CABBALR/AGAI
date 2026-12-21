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

La priorité manuelle et le retrait du bandeau d'impression sont publiés depuis V202612_0020. Les vues des effectifs et formateurs, puis les statistiques agrégées du chef de corps sont publiées en V21 à V24. Le calendrier FMPA partagé est préparé ici : mois pédagogique distinct de la date réelle, demandes et décisions, horaires de caserne et journal d'audit. Les événements communs et son intégration au planning annuel restent à faire. Les accès opérationnels multi-casernes et le transfert du responsable formation vers l'État-Major ne sont pas encore réalisés.

## Transfert du responsable formation : garde-fou

- Le compte technique de Valéry Leriche appartient encore à CIS05. Le transfert physique immédiat n'est pas sûr : il conserve des disponibilités de Lapugnoy pour les semaines récentes ou futures, en plus de ses interventions historiques. La consigne est de **conserver** ces engagements, pas de les annuler ou de les déplacer dans les archives.
- La migration `20261221080529_formation_emaj_transfer_preflight.sql` ajoute uniquement un diagnostic en lecture seule, accessible au superadministrateur. Il compte les fiches historiques et les engagements encore liés à la caserne d'origine, vérifie le compte Auth et la fiche source, et signale explicitement qu'un transfert direct n'est pas prêt. Aucun appel de cette fonction ne modifie les données.
- Le rattachement métier daté à l'État-Major doit être séparé de la caserne d'exercice. Avant de l'activer, il faut faire dépendre les sélecteurs d'équipage, la disponibilité, les astreintes téléphoniques et les statistiques/indemnités de cette double relation, avec une date d'effet sans rétroactivité. La caserne d'exercice Lapugnoy restera accordée. Le code de cette branche ne prétend pas effectuer ce basculement.
