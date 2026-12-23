# V202612_0042 — années du prévisionnel saisi par les responsables d'équipe

Correctif validé dans une copie isolée de la version de production,
à partir du commit `aa98670d8b275136483a6851ccc37781be5e9532`.
Ordre de publication : migration serveur, puis interface GitHub Pages.

Le responsable peut choisir l'année du prévisionnel du week-end dans une liste,
ou passer à l'année précédente/suivante. Les années AGAI 2026 à 2099 sont
prises en charge. La première ouverture garde 2027 tant que l'année courante
est antérieure ; ensuite elle suit l'année courante.
Les équipages, demandes de relève, libellés, deux semestres et détails du
calendrier annuel utilisent l'année sélectionnée. Les caches restent séparés
par année et par caserne ; une réponse réseau tardive ne change pas la sélection.

Toute date antérieure au jour courant, calculé à Paris, reste consultable
uniquement, sans exception pour un responsable, administrateur ou superadmin.
L'interface masque les actions de saisie, de demande et de décision sur ces
dates. Le serveur bloque aussi INSERT, UPDATE et DELETE sur les équipages et
demandes de relève passés ; changer la date d'une ancienne fiche est refusé.
Le jour courant n'est pas bloqué par cette règle de date passée. Les fenêtres
métier existantes restent applicables : édition directe jusqu'à J−7, puis
parcours de relève avant le début du service.

Les droits par caserne, responsable d'équipe, qualifications, équipages
partiels, révisions et validations restent ceux de production. Aucun piquet
ou calcul d'indemnité n'est créé par l'affichage ou le changement d'année.
La démonstration n'est pas modifiée.

## Migration nécessaire avant publication du client

`supabase/migrations/20261223142031_weekend_forecast_multiple_years.sql`
élargit la contrainte de date et la RPC active de sauvegarde, puis ajoute
les deux gardes des dates passées. Aucun enregistrement existant n'est réécrit,
aucun droit client n'est ajouté. Un contrôle préalable refuse une fonction
ou une contrainte différente des versions examinées. Transaction unique,
attente de verrou de deux secondes et durée d'instruction limitée à une minute.

La migration est indépendante du correctif des rapports validés préparé
dans l'autre dossier de travail. Ne pas les déployer ensemble implicitement.
Les fichiers de déploiement ne sont pas exécutés par les essais locaux.

## Retour arrière sans perte de planning

`supabase/rollback/20261223142031_weekend_forecast_multiple_years.sql`
restaure la règle 2027 et l'ancienne fonction uniquement si aucun équipage
d'une autre année n'a été enregistré. Sinon, il échoue entièrement, sans
effacer de fiche ni désactiver les gardes. Revenir au client précédent peut
se faire en conservant la migration serveur et les données des autres années.
Le fichier de retour arrière est hors du dossier des migrations automatiques.

## Vérification

Les tests de `tests/test-weekend-forecast-prod.cjs` couvrent le changement
d'année, l'année bissextile 2028, les caches, les réponses réseau tardives,
les dates de Paris autour de minuit et la consultation des dates passées.
`tests/local-db/test-weekend-forecast-years.cjs` rejoue les sept migrations
existantes sur un PostgreSQL PGlite isolé, puis le correctif. Les données
sont fictives et la résolution de l'acteur est simulée pour ces tests SQL.
Les permissions et règles métier sont celles des fonctions existantes.

Les essais vérifient l'enregistrement d'une autre année par un responsable,
les refus entre casernes, le responsable non affecté, les qualifications,
les révisions, le délai J−7, le blocage des dates passées même via un writer
SQL privilégié, la lecture de l'historique et le retour arrière.

Pendant la préparation, la base de production a uniquement été lue dans ses
catalogues pour confirmer les fonctions et contraintes ; les tests n'utilisent
aucune fiche réelle. La migration de publication ne réécrit pas les équipages.
