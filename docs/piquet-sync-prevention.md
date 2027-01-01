# Synchronisation préventive des piquets — V202701_0067

Le compte permanent administrateur ou superadministrateur ne représente pas les droits activés dans la session. En mode normal, un responsable possédant ce compte utilisait auparavant un UPSERT complet de configuration, refusé par le contrôle serveur avant résolution du conflit d’insertion. Le refus restait isolé et empêchait les prochains envois.

## Comportement

- Les droits de configuration complète suivent le mode administrateur réellement actif.
- Toute édition de piquets par un responsable conserve sa base initiale, même en mode administrateur. Un brouillon limité à des semaines non validées utilise le RPC existant `agai_save_unvalidated_piquet_week` ; aucune nouvelle permission serveur.
- Le contenu courant, la base de comparaison et la dernière tentative sont conservés ensemble dans la file IndexedDB du titulaire avant l’envoi. La reprise fonctionne lorsque le cache localStorage est saturé. Une trace durable plus récente prévaut sur un ancien suivi localStorage ; une nouvelle saisie après acquittement repart de sa base courante.
- Après une réponse réseau perdue, seule une version serveur correspondant à la base initiale, à la tentative durable ou au contenu demandé autorise la reprise automatique. Aucune fusion aveugle avec la version d’un collègue.
- La confirmation concerne le contenu envoyé ; une édition survenue pendant l’envoi reste en attente. Un lot partiellement reçu reprend seulement les semaines restantes.
- L’ordre des créneaux dans le tableau d’une semaine ne provoque plus de faux conflit. Les membres, notes et horaires individuels restent significatifs ; les données enregistrées ne sont pas triées ni réécrites par cette comparaison.
- Une modification d’une autre semaine, de la révision globale de remplacement ou d’un paramètre serveur n’entraîne pas le renvoi d’une ancienne configuration : le RPC ne modifie que la semaine ciblée.
- Un conflit réel ou une semaine déjà validée reste protégé et isolé sans boucle de tentatives. Le badge ouvre une comparaison utilisable en mode responsable. Pour une base connue, le responsable peut conserver la feuille du serveur ou confirmer l’envoi de ses piquets après sauvegarde relue des deux versions. Une nouvelle modification serveur pendant la comparaison interrompt la reprise. Une ancienne file sans base connue reste soumise à la procédure de récupération existante.

Une coupure réseau ou un conflit réel entre deux personnes reste possible. L’application conserve alors la saisie et explique la reprise ; elle ne promet pas une réussite réseau permanente ni un remplacement silencieux d’une feuille officielle.

## Validation et limites

Tests des sources et du fichier assemblé : rôles et modes, expiration PIN, réponses perdues après COMMIT, poursuite de saisie, redémarrage avec quota localStorage, conflits sur la même semaine et sur des semaines distinctes, validations, ordre de 78 créneaux synthétiques, changement de titulaire, reprise avec sauvegarde et refus des copies devenues obsolètes. Les anciens tests de confidentialité, rapports validés et PILP restent exécutés.

Des essais sur PostgreSQL, Supabase Auth et PostgREST locaux utilisent des comptes fictifs, les fonctions et les politiques de production pertinentes pour les configurations. Ils reproduisent le refus V66 et testent le client V67 avec de vraies sessions, les contrôles d’accès et le verrou transactionnel. Ce banc ciblé ne constitue pas un clone intégral de production. Les interfaces mobiles et mises à jour sont testées dans Chromium isolé ; aucune affirmation de contrôle de tous les téléphones physiques.

Publication des fichiers statiques uniquement. Aucune migration, écriture de piquets, validation, nouvelle instance ou ressource payante. Les empreintes des configurations en production sont comparées avant et après publication, dont les 78 créneaux de la semaine du 4 au 10 janvier 2027.

## Retour arrière

Republier les fichiers de la V66 depuis le commit `1d08b448453a4fba9fab341942cc769b53acc676`, avec un nouveau numéro calculé par l’outil mensuel. Conserver les files locales et leurs sauvegardes. Aucun retour arrière SQL ni restauration de données n’est requis. La V66 ne sait pas exploiter les nouvelles métadonnées locales ; elles doivent rester conservées jusqu’au retour à une version compatible.
