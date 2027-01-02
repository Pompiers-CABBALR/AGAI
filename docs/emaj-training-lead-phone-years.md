# Responsable formation État-major et années d’astreinte téléphonique

Préparation isolée à partir de la production V202701_0069, commit 22fb316db2a00147b3640899bff424d8d6ff80f4. Aucun déploiement ni changement de données de production pendant la préparation.

## Gestion du responsable formation

L’utilisateur a confirmé le compte leriche.valery (Valéry Leriche). La désignation et l’édition des fonctions du responsable formation sont regroupées dans la carte État-major du superadmin. Les anciennes commandes de désignation sont retirées des cartes d’administrateurs de caserne. Le raccourci de gestion ouvre l’espace État-major et reste réservé au superadmin.

La fiche opérationnelle reste à Lapugnoy, avec son identifiant et ses droits actuels de prise d’appel, intervention et chef d’agrès. Elle reste dans USERS et CASERNE_DATA pour les astreintes téléphoniques, équipages et historiques. Aucune duplication de compte, mutation de caserne d’authentification ou réécriture d’historique.

Dans la liste locale, une indication renvoie la gestion formation vers l’État-major. La fonction opérationnelle demeure affichée ; les fonctions secondaires et formateur se gèrent dans l’État-major avec les contrôles serveur existants. La fiche virtuelle État-major est unique, y compris si aucun chef de corps n’est chargé.

Le mécanisme existant de désignation est déplacé dans l’interface, sans ajout de mutation ni modification de permissions serveur. Ce changement ne crée pas une nouvelle règle d’unicité ni un transfert inter-casernes des comptes ; le rattachement opérationnel de Valéry reste CIS05.

## Années de l’astreinte téléphonique

Le champ Année et ses boutons restent visibles dans les vues mensuelle et annuelle. Une année historique ou future peut être saisie directement, sur quatre chiffres. Les années présentes dans les heures, les permanences et les relevés du chef de corps sont proposées. Le passage décembre–janvier met à jour tous les libellés, et les années bissextiles sont prises en compte.

Les règles existantes de verrouillage des mois sont conservées. Consulter une année ne crée pas de sauvegarde métier. Une saisie en cours est terminée dans son mois et son année d’origine avant tout changement de période ; les champs portent leur année et leur mois pour qu’une ancienne temporisation ne déplace pas les heures.

## Heures réelles

La colonne Pondéré et l’indication de taux sont retirées de ce récapitulatif. Elle multipliait les heures d’astreinte par le pourcentage paramétré, et ne représentait donc pas la durée réelle. Les colonnes mois, Total, Restant et Quota restent visibles. Le module des statistiques, ses taux et ses calculs ne changent pas.

## Vérification et publication

Le sous-menu Liste des formateurs est réservé au responsable formation, au chef de corps et au superadmin. Le droit Formation, une fonction de formateur ou un rôle d’administrateur de caserne ne suffisent pas à ouvrir ce répertoire global. Les autres rubriques de formation conservent leurs droits existants.

La même règle est préparée côté serveur dans la migration 20270102075756_trainer_directory_read_roles.sql. Seul le garde de lecture de la fonction existante change ; le contenu renvoyé et les droits EXECUTE restent identiques. Un compte non autorisé à se connecter, un rôle inconnu et les appels anonymes restent refusés. Une réponse arrivée après un changement de compte ou de rôle n’affiche pas l’ancien répertoire. Le retour arrière rétablit exactement la fonction déployée avant cette préparation, sans modifier les fiches.

Les nouvelles régressions vérifient la conservation du compte et de ses droits, le renvoi vers l’État-major, la présence unique du responsable, les deux vues par année, les totaux réels, la navigation et la saisie en cours. Un parcours Chromium utilise le vrai fragment HTML et ses gestionnaires avec des données fictives. Aucun essai d’appel ni d’intervention n’a été créé en production.

Aucune modification de données, permission d’écriture, ressource payante ou tâche planifiée. La migration préparée ajoute uniquement le chef de corps à la règle de lecture du répertoire. Les fonctions d’écriture des piquets et validations restent identiques. La production reste V69 tant qu’une publication n’a pas été demandée. Avant publication, calculer le numéro depuis la version réellement en ligne et l’heure de Paris avec operations/prochaine-version-agai.cjs, puis synchroniser les caches. Appliquer la migration de lecture avant le client qui ouvre le sous-menu au chef de corps.

Le correctif préventif de récupération de Pascal demeure séparé dans la copie agai-config-recovery-pascal ; il n’est pas écrasé par cette préparation.

