# Semaines déjà validées avant la confidentialité du planning

## Régression constatée dans V65

Une ancienne semaine pouvait avoir des disponibilités validées et une feuille de piquets déjà utilisée, sans indicateur distinct de validation des piquets. V65 exigeait les deux indicateurs. Elle masquait donc le planning complet tout en affichant « Dispos validées ». Les disponibilités personnelles restaient enregistrées sur le serveur.

## Compatibilité de lecture V66

Les semaines jusqu’au **28 décembre 2026 inclus** gardent leur visibilité lorsque les disponibilités sont explicitement validées, qu’aucun indicateur de validation des piquets n’existe pour cette semaine et qu’une feuille de piquets non vide est présente. Un indicateur explicitement faux ou nul ne bénéficie pas de cette compatibilité. Retirer la validation des disponibilités masque de nouveau la semaine.

La borne est fixe : le passage du temps ne rend jamais une nouvelle semaine historique. Pour la semaine du 4 au 10 janvier 2027 et les suivantes, la validation des disponibilités et des piquets reste obligatoire avant publication au personnel. Les propres disponibilités de l’agent restent accessibles avant cette publication.

Le navigateur, la fusion des copies locales et le contexte de lecture du serveur appliquent la même règle. Le badge précise désormais si seules les disponibilités sont validées et que les piquets restent à valider.

## Déploiement et conservation des données

La migration ne modifie aucun piquet, aucune disponibilité, aucune rotation ni aucun indicateur de validation. Elle ajoute un prédicat privé sans accès public et met à jour le calcul des semaines publiées. Les politiques et autorisations existantes restent en place. Le client V66 corrige l’affichage et conserve le mécanisme de mise à jour différée pendant les saisies.

Ordre : tests de reproduction et de correction, migration de compatibilité de lecture, publication V66, contrôle des fichiers publics et des lectures sous rôle agent, notamment sur la semaine signalée. Ne pas revalider une semaine ni réécrire sa feuille pour contourner ce défaut d’affichage.

Le retour arrière SQL rétablit le calcul V65 sans modifier les données. Le retour arrière du client ne nécessite aucune restauration de piquet ou de disponibilité.
