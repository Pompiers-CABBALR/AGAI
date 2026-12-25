# Motifs des notifications et accès depuis l’accueil

Correctif préparé depuis `77308e3ce0f45bef28133bc86bd6edbe9bc457ee`
(production V202612_0043), proposé en V202612_0044. Aucune publication en
production n’a été effectuée pendant cette préparation.

## Comportement

Le bandeau Apple et Android affiche le motif : « AGAI — Disponibilités à saisir »,
« AGAI — Semaine à valider » ou « AGAI — Piquets à valider ». Les autres catégories
possèdent également un libellé fixe. Aucun nom, adresse, titre d’événement libre,
contenu de rapport ou détail d’intervention n’est placé dans le bandeau.

L’accueil présente « Mes notifications » immédiatement avant « Mes rapports » :
trois notifications récentes, les non lues en priorité, leur état et une action
« Consulter ». « Voir toutes » ouvre la boîte existante. Une lecture doit être
marquée explicitement. Les liens des trois rappels ouvrent la semaine et l’onglet
concernés, sans saisie ni validation automatique ; les restrictions sur les dates
passées restent actives.

Un clic sur le bandeau revient au bloc de l’accueil, après connexion si nécessaire.
Une fiche ouverte ou une saisie modifiée reste à l’écran ; un message indique alors
où consulter la notification. Les réponses d’un ancien compte sont ignorées et
son cache est effacé à la déconnexion. Les notifications ne sont pas conservées
dans un nouveau stockage local.

## Envoi et charge

L’envoi utilise les clés VAPID et les abonnements existants. Seuls une version de
format, une catégorie autorisée et éventuellement un identifiant d’événement sont
chiffrés en `aes128gcm`. Le code `http_ece` 1.2.0 est inclus avec son intégrité,
ses empreintes et sa licence ; aucun téléchargement n’a lieu à l’exécution.
L’intégration suit l’utilisation de cette bibliothèque dans
[web-push](https://github.com/web-push-libs/web-push/blob/master/src/encryption-helper.js).
Le test d’interopérabilité utilise l’exemple publié dans la
[RFC 8291, section 5](https://datatracker.ietf.org/doc/html/rfc8291#section-5).

L’accueil et la boîte partagent un cache et une requête. Le rafraîchissement
existant à 120 secondes est conservé ; les retours au premier plan sont regroupés
sur 30 secondes. Aucun service payant, projet Supabase, plan ou capacité de calcul
n’est ajouté. Aucune migration SQL, modification de règle ou relance de rappel
déjà envoyé n’est nécessaire.

## Validation

La synthèse figure dans `validation.json`. Les tests couvrent les services Apple
et Google simulés, le déchiffrement du motif, la signature VAPID, le contenu
autorisé, les anciennes alertes vides, la navigation, la lecture explicite,
l’isolation entre comptes et l’absence de blocage si le worker tarde à démarrer.

Les deux modes JavaScript et les contrôles SQL de CI ont été vérifiés. Deno 2.9.10
exécute les tests d’interopérabilité sans permission réseau. Quatorze scénarios
passent également avec PostgreSQL 17.12, Supabase Auth 2.200.0, PostgREST 16.8 et
les fonctions Edge locales ; les jetons Auth sont réels et les données fictives.
Les services locaux sont arrêtés à l’issue du test.

Commandes portables :

```text
node scripts/build-app-bundle.cjs --check
node --test tests/*.cjs
AGAI_TEST_BUNDLE=1 node --test tests/*.cjs
deno test --no-remote --allow-env tests/edge/notification-payload.deno.mjs
```

Des vues à 390 × 844 et 1366 × 1000 ont été contrôlées dans Chrome local avec
des données fictives. Les nouveaux bandeaux n’ont pas encore été observés sur
un appareil physique. La réception réelle sur l’iPhone de Thibaut à 18 h, avant
ce correctif, a été confirmée par l’utilisateur.

## Publication prévue

1. Recontrôler le commit de production, la fonction Edge actuellement installée
   et les vérifications de la demande de fusion.
2. Déployer uniquement `agai-notifications/index.mjs` et ses trois fichiers
   `vendor/` sur le projet production existant. Conserver `verify_jwt=false` :
   le contrôle Auth/HMAC interne reste en place. Conserver tous les secrets.
3. Publier les fichiers statiques V202612_0044 après validation de la demande de
   fusion. L’ouverture d’AGAI actualise le worker existant ; aucune réinscription
   des appareils ou rotation des clés n’est prévue.
4. Vérifier la connexion, la boîte et les trois destinations de rappel. Pour
   confirmer le nouveau bandeau sur un appareil, utiliser son test personnel ou
   le prochain rappel réellement dû. Ne pas envoyer de tests à tous les agents.

Les deux versions du worker tolèrent la transition : les anciens workers
continuent leur bandeau générique, les nouveaux acceptent aussi les anciennes
alertes vides. Les corrections de qualifications/PILP déjà autorisées sont
conservées ; les correctifs de rapports et la mémoire restent hors de ce lot.

## Retour arrière

Restaurer seulement la fonction Edge V5 depuis le commit de base ci-dessus,
puis rétablir les modifications statiques de ce lot si nécessaire. Pour un retour
de l’interface, publier un numéro de version supérieur à V202612_0044 afin que
les appareils actualisent leurs fichiers. Les règles de rappel, les préférences,
les abonnements, les clés VAPID et les notifications déjà reçues sont conservés.
Il n’y a aucune table à supprimer, migration à inverser ou restauration de données
à effectuer. Un retour arrière n’annule pas les lectures explicitement faites
par les utilisateurs.
