# Regroupement des notifications reçues — V202701_0068

Correctif de présentation préparé sur une copie isolée exacte de la production V202701_0067. Publication des fichiers statiques uniquement.

## Présentation

L’accueil et la boîte de réception rangent les notifications dans cinq rubriques repliables : validation de la semaine et des piquets, disponibilités et demandes, interventions et PILP, formations et événements, autres notifications. Chaque rubrique indique son nombre d’éléments non lus et son total. L’ouverture d’une rubrique ne déclenche ni lecture ni requête réseau. Son état est conservé pendant les rafraîchissements de la session.

Les rappels de validation de la semaine et des piquets de la même caserne et de la même semaine forment une seule carte « Validation de la semaine et des piquets ». Le compteur de l’accueil, de la cloche et du badge utilise cette même carte. Des semaines ou casernes différentes restent distinctes. Les interventions et les demandes gardent chacune leur consultation.

La consultation de la carte ouvre les piquets de la bonne semaine. Elle marque les rappels du groupe comme lus avec les appels authentifiés existants, sans valider la semaine ni écrire les piquets. Une lecture partiellement refusée conserve le rappel non confirmé. Un nouvel événement reçu pendant la lecture reste non lu ; un changement de compte annule les actions restantes du précédent compte.

## Conservation dans la liste

L’utilisateur a choisi 30 jours pour les notifications lues. Trente jours après leur lecture, elles sont archivées visuellement hors de la liste courante. Un bouton permet de revoir les anciennes notifications lues présentes dans la réponse existante. Les non-lues ne sont jamais archivées par cette règle ; un horodatage de lecture incertain reste visible.

Cet archivage concerne la présentation. Aucune suppression définitive ni politique de purge SQL n’est ajoutée. Le service existant continue de renvoyer ses 40 notifications les plus récentes ; ce correctif n’ajoute pas de pagination ni de comptage global au-delà de cette réponse. Les règles d’envoi et les bandeaux du système Apple/Android restent ceux de production.

## Vérification et publication

Les tests vérifient les compteurs communs, le regroupement par caserne/semaine, les refus de lecture, les réponses en vol, les changements de compte, la navigation et la frontière exacte de l’archivage à 30 jours. Quatre parcours Chromium isolés, à des largeurs de composant de 320, 390, 412 et 1200 pixels, vérifient le repliage, le focus, la lecture groupée et l’accès aux archives. Ces parcours n’utilisent ni compte réel ni notification collective.

Les suites complètes des modules et de l’assemblage sont exécutées. Les modules métier, la synchronisation des piquets, les validations, les protections des rapports, la confidentialité, l’authentification et les fonctions serveur restent identiques à la base publiée. Aucune requête SQL ni écriture de production n’est nécessaire à la préparation.

À la publication, calculer le prochain numéro depuis la version réellement diffusée avec l’outil mensuel, actualiser les références de cache, refaire les contrôles de publication existants et vérifier les fichiers publics. Aucun service payant ni tâche planifiée supplémentaire. Le retour arrière est un retour des seuls fichiers de présentation, publié sous un nouveau numéro ; aucune restauration de données n’est requise.
