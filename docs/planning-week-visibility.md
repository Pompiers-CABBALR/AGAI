# Publication du planning hebdomadaire après validation

Correctif préparé depuis la production V202701_0064, sans modification de données.

La compatibilité des semaines déjà validées avant V65 est corrigée dans V66 : voir [Semaines déjà validées](planning-legacy-validated-weeks.md). Cette exception historique reste bornée au 28 décembre 2026 ; les semaines suivantes conservent la validation conjointe décrite ci-dessous.

## Règle demandée

Pour une semaine non validée avec ses piquets, un agent voit uniquement ses propres disponibilités. Le planning complet et les piquets en préparation restent masqués. Un responsable d’équipe conserve l’accès aux saisies et à la préparation dans son mode normal. Les pouvoirs administrateur activés conservent leurs accès habituels.

Le planning complet devient visible pour le personnel lorsque `disposValidated[semaine]` **et** `piquetsValidated[semaine]` valent strictement `true`. L’action existante de validation des piquets valide ces deux éléments ensemble. La date limite de saisie et le passage dans une semaine passée ne publient jamais la semaine. Une annulation de validation la masque de nouveau.

Exemple : du 4 au 10 janvier 2027, la fin des saisies vendredi à 22 h ne suffit pas à publier. Samedi à 22 h ne suffit pas non plus si un responsable n’a pas validé la semaine et ses piquets.

## Contrôles de lecture

Le planning, l’onglet Piquets, les bandeaux d’accueil et les accès directs aux grilles appliquent la même règle. Les filtres d’équipe ne donnent pas accès aux autres agents avant validation. L’affichage d’une semaine ne modifie aucun indicateur de validation.

Une vue de synchronisation avec les droits de l’appelant conserve la pagination existante. Les comptes agents reçoivent leurs propres disponibilités, les disponibilités des semaines publiées et une configuration dont les piquets et le journal sont filtrés par semaine. Les responsables reçoivent les saisies préparatoires. La politique restrictive de lecture bloque aussi l’accès direct aux anciennes lignes non filtrées. Les règles d’écriture existantes restent en place.

Le contexte de lecture repose sur l’identité serveur, l’état du compte, la composition effective des équipes et, pour les administrateurs, les pouvoirs activés dans leur vraie session. Il ne repose pas sur une case ou un rôle envoyé par le navigateur. Les restrictions de mot de passe provisoire restent appliquées.

La fusion de synchronisation ne transforme pas les anciennes copies de lecture des autres agents en nouvelles disponibilités à envoyer. Les files de saisies en attente, les brouillons, les rapports et les historiques ne sont pas supprimés.

## Ordre de publication à respecter

1. Vérifier la version réellement publiée, les définitions des fonctions d’accès et l’absence de demandes de disponibilité dans l’ancien objet global. Le contrôle de préparation du 1er janvier a confirmé l’absence de cet ancien contenu et l’absence des nouveaux objets serveur.
2. Appliquer uniquement `20270101172557_planning_visibility_read_view.sql` : ajout de la lecture filtrée, sans toucher aux données ni aux accès des anciens clients.
3. Publier le client compatible et vérifier les fichiers réellement servis. La version préparée est V202701_0065 ; la recalculer si le mois ou la dernière publication change.
4. Appliquer `20270101172558_planning_visibility_enforce_reads.sql` pour protéger aussi la lecture directe. La migration refuse l’activation si un ancien objet global contient encore des demandes nécessitant examen.
5. Vérifier avec les comptes autorisés la lecture personnelle, la lecture d’un responsable en mode normal et la réception des semaines déjà validées. Ne créer ni modifier de piquet pour ce contrôle.

L’application déjà ouverte sur un appareil ancien peut encore contenir des copies qu’elle avait reçues auparavant. La nouvelle présentation exige le client mis à jour. La mise à jour automatique conserve l’attente tant qu’une saisie ou une action locale est en cours ; aucun rechargement forcé ni effacement du stockage n’est prévu.

## Retour arrière

Retirer d’abord la politique restrictive avec le retour arrière `20270101172558_planning_visibility_enforce_reads.sql`, puis revenir au client précédent. Conserver la vue additive tant qu’un client compatible peut encore l’utiliser. Le retour arrière de la première migration est prévu uniquement après cette transition. Ces opérations ne restaurent et ne suppriment aucune fiche métier ; les piquets restent inchangés.

## Validation préparatoire

Les tests de l’interface couvrent les échéances de l’exemple, les deux indicateurs de validation, les semaines passées, l’annulation de validation, l’accès normal du responsable, les anciennes copies de lecture et les piquets masqués sur l’accueil. Les tests existants de synchronisation et de conservation des saisies restent exécutés.

Des essais ciblés avec PostgreSQL, Supabase Auth et PostgREST sur cet ordinateur vérifient les lectures avec de vraies sessions, les refus d’accès, les disponibilités personnelles modifiables, la validation de la semaine et les retours arrière. Il s’agit d’un schéma de test ciblé et de données fictives, pas d’une copie complète de la production. Aucun appareil physique n’est utilisé pour ces essais.
