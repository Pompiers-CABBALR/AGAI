# Prévisionnel du week-end : conflits sans reprise automatique

Correctif serveur appliqué le 23 décembre 2026 à 20 h 51 (Paris).
La version de l'interface reste V202612_0042.

Un refus métier avec SQLSTATE `40001` entraînait des reprises de transaction
sur l'API hébergée PostgREST 14.5. Les contrôles de révision et de changement
d'équipe restent identiques ; leurs six erreurs deviennent `PT409` (HTTP 409)
dans les quatre fonctions de sauvegarde et de décision, publiques et privées.
Le message `AGAI_WEEKEND_STALE` reste compris par le client existant.

La migration vérifie les empreintes des fonctions avant de les modifier.
Elle conserve les propriétaires, droits, modes de sécurité et search_path.
Elle ne réécrit aucune ligne d'équipage, demande, réglage ou historique.
Les gardes des dates passées et la fenêtre J−7 sont conservées.

- Source créée avec le CLI : `20261223194656_weekend_forecast_conflicts_no_retry.sql`.
- Historique Supabase après application : `20261223195152`,
  nom `weekend_forecast_conflicts_no_retry`.
- Validation locale : 6 nouveaux scénarios SQL et 8 scénarios année/dates ;
  11 scénarios HTTP avec les vrais services Auth, PostgREST et l'Edge AGAI.
- Trois requêtes de conflit locales produisent trois erreurs HTTP, sans reprise.
- Production : les trois connexions identifiées ne sont plus présentes.
  Les 17 équipages, 0 demande, 31 lignes d'historique et 1 réglage sont identiques
  avant/après, empreintes de contenu comprises.
- Aucune ressource cloud ni option payante ajoutée.

Le fichier `supabase/rollback/20261223194656_weekend_forecast_conflicts_no_retry.sql`
est un **repli sûr** : il emploie `P0001` (HTTP 400) avec les mêmes contrôles et
messages, sans réintroduire `40001`. Il est testé, mais n'a pas été appliqué
en production. Les données restent conservées lors du repli et de la réapplication.

Les erreurs `40001` d'autres modules ne sont pas modifiées par ce correctif ciblé.

Référence :
[problème et résolution Supabase](https://supabase.com/kb/troubleshooting/high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b).
