# Repères de départ dans le planning — V202701_0069

Le planning affiche **X1** pour un piquet du premier départ et **X2** pour le deuxième. Le rang suit l’ordre existant du catalogue VTU ou VPI, comme les libellés de départ de la feuille des piquets. Les couleurs de disponibilité et d’équipe continuent de porter leur sens habituel. Le survol et le libellé accessible précisent le départ concerné.

Les horaires individuels des membres et les limites de nuit restent ceux du calcul existant. Une affectation incohérente avec les disponibilités conserve son avertissement, par exemple X2!. Une absence ou une formation garde son affichage prioritaire. Plusieurs rangs présents sur une même case sont tous indiqués, sans modifier la feuille ; les noms historiques non identifiables conservent X avec une précision dans le libellé.

La légende et l’export PDF utilisent les mêmes repères. Dans une cellule étroite de l’export, plusieurs rangs sont placés sur des lignes distinctes pour rester visibles. Le comptage continue de compter une personne par créneau, sans additionner ses rangs.

Changement de présentation uniquement. Aucune affectation, disponibilité, validation ou fonction d’écriture des piquets n’est modifiée. Les règles de confidentialité avant publication de la semaine sont conservées. Aucune migration ni nouvelle permission serveur, tâche planifiée ou ressource payante.

Les tests couvrent les rangs par type d’engin, l’ordre du catalogue, les horaires individuels, la nuit, les affectations multiples et incohérentes, les absences, les anciens noms d’engin et les pas de 15/30/60 minutes. Un vrai PDF de sept pages est généré en mémoire et contrôlé. Les parcours Chromium isolés vérifient la lisibilité et la capture du planning pour le PDF à des largeurs de 320 à 1200 pixels ; ces parcours utilisent des données fictives.

Avant et après publication, les empreintes des configurations, piquets et validations de production sont contrôlées en lecture seule. La mise à jour conserve le mécanisme existant de protection des saisies en cours. Un retour arrière éventuel reprend les fichiers de présentation précédents avec un nouveau numéro calculé par l’outil mensuel ; aucune restauration SQL n’est nécessaire.
