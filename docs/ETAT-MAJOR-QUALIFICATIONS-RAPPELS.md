# Qualifications État-Major et rappels — V202612_0043

Les fonctions du chef de corps sont bien enregistrées dans le compte global.
L'annuaire des formateurs consultait cependant sa fiche de caserne historique,
et la liste État-Major cherchait une fiche user inexistante. Les deux lectures
utilisent désormais la même source que l'éditeur. La qualification secondaire
et les rôles de formateur apparaissent aussi dans les sélections de son espace
grâce à une copie virtuelle, exclue de la synchronisation des fiches user.

La migration `20261224172451_emaj_qualification_rosters.sql` ne réécrit aucune
fiche et conserve les permissions et vérifications d'identité existantes.
Le conflit de modification du profil retourne PT409 afin de terminer la requête.
Le retour arrière des annuaires conserve cette protection contre les relances.

Les horaires des rappels et leur autorisation générale sont deux réglages
distincts. Le panneau des horaires affiche maintenant le blocage si la catégorie,
la caserne ou les destinataires ne sont pas activés. Les tests d'appareil
enregistrent leur résultat comme les envois opérationnels. L'interface distingue
une demande acceptée par le service de notification d'un affichage confirmé
par le destinataire.

Validation : régressions modules et bundle, cas de reproduction SQL avant/après,
sélections formateur/chef sans duplication de fiche, scénarios de programmation
hebdomadaire, transports Apple/Google simulés et essais locaux avec la vraie
authentification Supabase. Aucun test ne contacte un fournisseur push réel.

Déploiement : migration, fonction Edge, puis interface. La publication du code
n'active aucune catégorie. L'activation des catégories et les tests sur un
appareil réel font l'objet d'une décision distincte sur leurs destinataires.
