# AGAI — consignes du projet

## Numérotation des versions

L’utilisateur a précisé le 01/01/2027 que le compteur des versions doit recommencer à un à chaque nouveau mois.

- Employer le format `VAAAAMM_NNNN`, avec le mois de publication en heure de Paris.
- À la première publication d’un nouveau mois, repartir à `0001`, puis `0002`, `0003`, etc. Ne pas prolonger le compteur du mois précédent.
- Calculer le prochain numéro avec `node operations/prochaine-version-agai.cjs VERSION_PRÉCÉDENTE`, à partir de la version réellement publiée. Le calcul utilise l’heure de Paris ; ne pas incrémenter manuellement le compteur du mois précédent lors d’un changement de mois.
- Dans un mois déjà publié, garder un numéro strictement supérieur à la dernière version de ce mois. Ne jamais renuméroter rétroactivement une version diffusée.
- La première publication de janvier aurait dû être `V202701_0001`, mais `V202701_0063` a déjà été diffusée. L’utilisateur a explicitement accepté cette exception pour janvier le 01/01/2027. Conserver son identité et son historique ; les éventuelles publications restantes de janvier restent croissantes. Dès février, appliquer la règle normale : `V202702_0001`.
- Avant publication, synchroniser tous les numéros de version et de cache, puis vérifier les transitions entre mois et entre années, y compris avec le compteur initial `0001`.
- En intégration continue, la vérification existante `node scripts/build-app-bundle.cjs --check` contrôle aussi la transition depuis la version précédente et bloque une numérotation mensuelle incorrecte avant le déploiement.

Voir [VERSIONNEMENT.md](VERSIONNEMENT.md) pour les exemples et les précautions de compatibilité. Ces règles concernent aussi les copies de travail isolées utilisées pour préparer les publications AGAI.
