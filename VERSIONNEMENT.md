# Numérotation mensuelle des versions AGAI

Règle précisée par l’utilisateur le **01/01/2027** : faire recommencer le compteur des versions à **un à chaque nouveau mois**, puis l’incrémenter à chaque publication de ce mois.

Le format est `VAAAAMM_NNNN`. Le mois correspond à la date de publication en heure de Paris. La première publication d’un nouveau mois porte `0001`, même si le compteur du mois précédent était élevé. Sans publication, le simple passage au mois suivant ne déclenche aucun déploiement.

| Situation | Numéro attendu |
| --- | --- |
| Première publication de février 2027 | `V202702_0001` |
| Deuxième publication de février 2027 | `V202702_0002` |
| Première publication de mars 2027 | `V202703_0001` |
| Première publication de janvier 2028 | `V202801_0001` |

## Versions déjà diffusées

La première version de janvier 2027 aurait dû être **`V202701_0001`**. La conservation du compteur de décembre dans `V202701_0063` était une erreur de numérotation. L’utilisateur a accepté de conserver cette exception pour janvier, en demandant l’application correcte de la logique pour les autres mois.

La version de janvier `V202701_0063` a déjà été diffusée et observée sur des appareils. Son identité et les preuves de publication sont conservées. La renommer en `V202701_0001` ferait diminuer le numéro au sein du même mois : les applications déjà en `0063` ne la reconnaîtraient pas comme une mise à jour.

Une éventuelle nouvelle publication en janvier doit donc continuer après `0063`. Le compteur repartira à un à la première publication du prochain mois. Cette exception protège les mises à jour en cours ; elle ne change pas la règle mensuelle pour les mois suivants.

## Contrôle avant publication

Le calcul est fourni par [operations/prochaine-version-agai.cjs](operations/prochaine-version-agai.cjs). Il prend la version réellement publiée et la date de publication en heure de Paris : même mois, incrément du compteur ; nouveau mois ou nouvelle année, compteur `0001`. Une date antérieure au mois déjà publié, un numéro invalide ou un dépassement de `9999` dans le même mois est refusé.

Le contrôle [scripts/check-release-version.cjs](scripts/check-release-version.cjs) est appelé automatiquement par la vérification de publication existante `node scripts/build-app-bundle.cjs --check` en intégration continue, avant le déploiement GitHub Pages et lors des demandes de fusion. Il compare le numéro à la version du commit précédent et utilise la date du commit de publication en heure de Paris. Les reconstructions sans nouveau numéro conservent leur version. Un numéro incorrect bloque le déploiement ; aucune renumérotation n’est effectuée sur les appareils.

Exemple pour préparer la première publication de février :

```text
node operations/prochaine-version-agai.cjs V202701_0063 --at 2027-02-01T12:00:00Z
V202702_0001
```

Le contrôle local `node --test tests/test-monthly-release-version.cjs` couvre les changements de mois, d’année et les frontières du mois en heure de Paris, en hiver et en été. Ce calcul ne publie rien et ne crée aucune tâche automatique.

La logique publiée compare d’abord le mois complet `AAAAMM`, puis le compteur. Une version du mois suivant avec `0001` reste donc plus récente qu’une version du mois précédent avec un compteur supérieur. Le changement d’année suit la même règle.

Maintenir un numéro identique dans `version.json`, `APP_VERSION`, les paramètres de cache de la page, l’enregistrement du service worker de notifications et le bundle reconstruit. Les brouillons, les clés de stockage et les historiques sont conservés.

Les contrôles de version doivent couvrir le passage au mois suivant avec le compteur initial `0001`, le passage de décembre à janvier et l’incrément dans un même mois. Aucun changement de la comparaison des versions en production n’est nécessaire pour appliquer cette convention aux prochains mois.
