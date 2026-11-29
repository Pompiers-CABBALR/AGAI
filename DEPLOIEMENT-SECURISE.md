# AGAI — déploiement sécurisé

## V202611_0049 — classement des avis de passage

Le bouton « Classer » sur une intervention déjà terminée lit d'abord sa fiche
sur le serveur, puis appelle `agai_classify_completed_notice` avec contrôle de
révision. Cette fonction fait un UPDATE ciblé : l'ancien UPSERT déclenchait
à tort le contrôle de validation tardive du rapport au stade BEFORE INSERT.
Les autres fiches de la file locale ne partent plus avec l'avis. L'avis ne
disparaît de l'écran qu'après confirmation du serveur ; un refus le conserve
en attente. Le rapport, les horaires et le numéro restent inchangés ; la trace
« avis classé » est ajoutée une fois par le serveur.
Le parcours ancien des avis encore au statut « avis-passage » est conservé.
Cette version ne classe aucun avis existant automatiquement. Installer d'abord
la migration `20261129165000_classify_completed_notices.sql`, vérifier la
fonction et son droit d'exécution, puis publier l'interface. Attendre l'absence
d'intervention et de saisie, ainsi que « Sync OK », avant ces opérations ;
contrôler ensuite un classement réel.

## V202611_0041 — piquets du jour et demandes de disponibilité

Le volet « Piquets du jour » ne nomme plus VTU-01 / VTU-02 : il présente
seulement les rangs 1er et 2e départ, indépendamment du camion engagé.
Son état ouvert est conservé lors des rafraîchissements de l'accueil.
Les avertissements de présence partielle sont recalculés depuis les heures
individuelles : l'ajout d'un CA ne laisse plus afficher d'anciennes heures.
Une nouvelle demande de disponibilité n'annule plus les demandes en attente ;
les créneaux déjà demandés sont exclus d'une nouvelle demande. Le responsable
de l'équipe du demandeur et celui de l'astreinte forte reçoivent le rappel.
Cette version ne change ni les piquets ni la relève automatique, qui requiert
un traitement serveur atomique distinct.

## V202611_0040 — équipages des piquets du jour sur l'accueil

Le volet « Piquets du jour » sépare les 1er et 2e départs en deux colonnes,
y compris sur smartphone. Il affiche l'horaire propre à chaque agent lorsque
celui-ci diffère du créneau de l'engin et reprend l'avertissement de présence
partielle déjà enregistré sur le piquet. Les horaires, les équipages et les
validations des piquets restent inchangés sur le serveur.

## V202611_0039 — liste des natures d'appel sur iPhone

Le catalogue serveur contient toujours les 26 natures d'appel. Sur certains
écrans mobiles, le calcul de hauteur de l'étape Nature pouvait réduire la
liste à une bande invisible. Le calcul tient maintenant compte du décalage
du viewport ; si l'espace mesuré reste trop petit ou si la liste est écrasée,
la page reprend un défilement normal et conserve une liste visible. Aucun
appel, catalogue ni enregistrement serveur n'est modifié.

## V202611_0038 — pouvoir superadmin sur les piquets

Le bouton SA actif donne déjà le droit administratif via
`isAdminModeActive()`, même lorsque le bouton A est désactivé. L'onglet
Piquets et la proposition hebdomadaire utilisaient à tort seulement
`hasRight('Administration')` : les actions restaient masquées au
superadministrateur. Ces trois contrôles utilisent maintenant le pouvoir
administratif actif. Le responsable d'équipe sans pouvoir admin garde son
parcours de validation serveur ; les semaines passées restent en lecture seule.
La modification ne change ni piquet enregistré ni règle serveur.

## V202611_0037 — validation hebdomadaire avec réserves

La règle serveur `agai_validate_piquet_week` autorise déjà les piquets
incomplets : elle garde le contrôle de caserne, de semaine, de droits et de
révision, puis refuse une liste vide ou un élément qui n'est pas un objet.
Cette version n'applique aucune nouvelle migration. Elle permet au responsable
de confirmer une semaine contenant des piquets incomplets, avec le nombre et
« départ non garanti » affichés avant l'envoi et après l'accusé serveur.
Les fiches de piquet et les disponibilités ne sont pas modifiées par le seul
affichage de la confirmation ; la validation passe toujours par le RPC.

V202611_0036 doit être publiée et vérifiée en premier : son contrôle de
chargement et son test navigateur couvrent Astreintes et les pouvoirs A/SA.
Ne republier V202611_0037 qu'après confirmation qu'aucune intervention ni
saisie n'est en cours et que les appareils affichent « Sync OK ».

## Correctif serveur du rapport de renfort SDIS lié — 7 novembre 2026

Un rapport déjà créé passe par `INSERT ... ON CONFLICT UPDATE` lors de sa
sauvegarde et de sa validation. La règle V202611_0022 refusait le passage
préliminaire `BEFORE INSERT`, avant de voir la mise à jour, avec HTTP 400.
La correction laisse ce passage continuer seulement si la fiche de renfort
existe déjà, est active et appartient à la même caserne. Le déclencheur
`BEFORE UPDATE` continue à contrôler les droits, les heures, l’équipage et
le verrouillage définitif. Aucune fiche existante n’est modifiée par la
migration et aucune actualisation de l’application n’est nécessaire.

La validation elle-même passe désormais par un `UPDATE` unique, car le
déclencheur général de validation inscrirait deux audits avec un UPSERT
(passage `BEFORE INSERT`, puis `BEFORE UPDATE`). La fonction conserve le
contrôle de révision, la trace d’opération et la vraie identité du
validateur, avec une seule entrée d’audit.

Vérifier l’absence de saisie en cours et « Sync OK » avant d’appliquer la
migration. Après installation, confirmer la définition du déclencheur et
observer la prochaine validation réelle ; ne pas créer de rapport fictif.

## V202611_0022 — rapport de renfort de personnel lié à une intervention SDIS

Le chef d’agrès du rapport SDIS principal, un administrateur aux pouvoirs
actifs ou le superadmin peut préparer un second rapport sur la même fiche,
sans créer une nouvelle intervention ni un nouveau numéro. Chaque agent
hors équipage reçoit ses minutes réelles depuis l’heure de début choisie,
plafonnées à 60 minutes et à « Opération terminée ». Le barème RENF confirmé
par le responsable s’applique. Aucune heure n’est créditée avant validation
du rapport de renfort. Le chef d’agrès en est le responsable ; une validation
exceptionnelle par un admin est horodatée sous le nom réel de cet admin.

La migration verrouille les heures et l’équipage de la fiche source dès qu’un
rapport lié est créé, refuse un agent déjà présent dans l’équipage ou une
relève, et rend le renfort définitif après validation. Installer la migration
dans une transaction, puis vérifier ses fonctions, déclencheurs et avis de
sécurité avant de publier l’interface. Ne publier qu’après confirmation
qu’aucune intervention ou saisie n’est en cours et que les appareils affichent
« Sync OK ». Vérifier ensuite avec le prochain renfort réel, sans créer
d’intervention fictive en production. Si le serveur refuse, aucune fiche
locale supplémentaire n’est créée et le brouillon de texte est conservé.

## V202611_0006 — chef de corps visible dans le personnel de l'État-major

La liste « Gestion Utilisateur » de l'État-major affiche le chef de corps
depuis son compte global, même lorsqu'elle est ouverte par le superadmin.
La ligne comporte les mêmes colonnes que les autres personnels, mais les
droits y sont en lecture seule. Seul le superadmin aux pouvoirs actifs peut
ouvrir la modification du compte global. Aucune fiche utilisateur de l'État-
major n'est créée, et le compte ne peut pas apparaître deux fois.

Publication purement visuelle : attendre l'absence d'intervention et de
saisie en cours ainsi que « Sync OK » avant de mettre en ligne. Le
rechargement de la nouvelle version reste proposé manuellement.

## Protection serveur — attribution des droits administrateur

Seul le superadministrateur peut ajouter ou retirer un administrateur de
caserne. L'interface et le service de gestion des comptes appliquent déjà
cette règle. Le serveur préserve désormais aussi les affectations
administrateur enregistrées lorsqu'un administrateur de caserne synchronise
une fiche utilisateur ou les paramètres de sa caserne. Les autres champs de
la fiche continuent à être synchronisés normalement. Aucune affectation
existante n'est modifiée par la migration.

La migration est indépendante de la version de l'interface : il n'est pas
nécessaire de recharger les appareils. Vérifier après installation que les
champs protégés restent identiques avec des données fictives, et que les
droits effectifs ainsi que le journal des affectations existantes sont intacts.

## V202611_0005 — classement et requalification PILP avant départ

À la prise d'appel d'un nid de frelons asiatiques, l'opérateur peut choisir
directement la liste PILP après avoir renseigné la hauteur annoncée. Son nom
est conservé ; la reconnaissance sur place reste « non réalisée ».

Pour un appel normal encore en attente, un administrateur ou superadmin aux
pouvoirs actifs peut demander une requalification en PILP. La hauteur annoncée
et l'opérateur initial sont obligatoires. Le serveur crée la PILP avec le même
numéro d'appel et son historique, puis archive la fiche normale dans une seule
transaction. Aucun nouveau numéro d'appel ni reconnaissance fictive n'est créé.
Une fiche sélectionnée, commencée ou clôturée ne peut pas suivre ce parcours.

Installer d'abord la migration de requalification, puis vérifier ses droits.
Ne publier la V202611_0005 qu'après confirmation qu'aucune intervention ou
saisie n'est en cours et que les appareils utilisés affichent « Sync OK ».
Vérifier avec une prochaine requalification réelle, sans appel de test en
production. En cas d'échec serveur, la fiche normale reste inchangée.

## V202611_0004 — compteurs plus compacts sur smartphone

Les cinq compteurs de l'accueil gardent deux lignes sur smartphone, avec
des chiffres, libellés, espacements et marges intérieures réduits. Les
informations restent complètes et la présentation sur ordinateur est
inchangée. La carte PILP conserve sa ligne distincte. Aucun statut ni
aucune donnée d'intervention n'est modifié.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, attendre que
le téléphone propose la nouvelle version puis vérifier l'accueil.

## V202611_0003 — disposition des compteurs de l'accueil

Les cinq compteurs sont alignés sur une seule ligne sur ordinateur. Sur
smartphone, les deux états d'intervention sont sur la première ligne et les
trois récapitulatifs sur la seconde. La carte PILP reste séparée en dessous.
Seul l'affichage change : aucun compteur, filtre ou statut n'est modifié.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, vérifier
l'accueil sur ordinateur et smartphone sans changer de fiche.

## V202611_0002 — accès direct aux interventions depuis l'accueil

L'accueil affiche « En attente » et « En cours » pour les interventions
ordinaires. Ces deux cartes ouvrent le sous-onglet Interventions avec le filtre
correspondant ; les interventions actives restent visibles même si leur appel
date d'un jour précédent. La carte « Interventions PILP en attente » ouvre
directement le sous-onglet PILP, filtré sur les interventions en attente.
Le clic ne modifie aucun statut ni aucune fiche. Les cartes restent en lecture
seule quand le compte n'a pas accès au menu Interventions.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, vérifier les
liens avec les interventions réelles sans changer leur état.

## V202611_0001 — journal des piquets après validation uniquement

Les ajouts, changements et suppressions effectués pendant la préparation
d'une semaine ne créent plus de lignes dans le journal. Dès que les piquets
sont validés, chaque ajout, modification, déplacement ou suppression est
journalisé. L'effacement de toute une semaine validée trace chacun des
créneaux retirés. Le journal reste consultable sur une semaine validée,
y compris passée, pour les responsables d'équipe et les administrateurs.

Les anciennes lignes, qui ne portaient pas de marque indiquant si elles
étaient antérieures ou postérieures à la validation, restent conservées
dans les données mais sont masquées dans ce journal afin de ne pas présenter
des brouillons comme des changements validés. Aucun piquet existant n'est
modifié par la publication.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Ne pas créer de piquet de test
en production ; vérifier le journal lors d'une prochaine modification réelle.

## V202610_0095 — temps de rédaction du compte rendu pour l'équipage

La clôture opérationnelle reste inchangée. Pour une intervention hors SDIS
clôturée après l'instant exact de publication, une validation par le chef
d'agrès dans les dix minutes réelles peut ajouter les minutes écoulées aux
heures indemnisables de l'équipage encore présent à la clôture et à l'export
Excel. Sans validation dans ce délai, sans horodatage fiable ou si une autre
intervention s'enchaîne, aucun complément n'est attribué à cette fiche ;
seule la dernière intervention de la série peut en recevoir un. Les heures
des agents relevés restent arrêtées à leur relève.

L'heure de validation saisie sur le téléphone est conservée même si la
synchronisation arrive plus tard ; l'heure de réception est horodatée par le
serveur. Un contrôle serveur rend ces horodatages immuables et ignore une
heure invalide sans bloquer la clôture ou le rapport. Déployer d'abord la
migration `report_writing_credit_timestamps`, contrôler les déclencheurs et
la synchronisation, puis seulement fixer l'heure de début dans le code et
publier le client. L'heure de début est le 1er novembre 2026 à 20:48:13 UTC.
Aucun rapport antérieur ne doit être recalculé.

Ne pas publier sans absence d'intervention et de saisie en cours et sans
« Sync OK » sur les appareils utilisés. Après publication, vérifier un
rapport réel dans le cours normal du service ; ne pas créer d'intervention
de test en production.

## V202610_0076 — disponibilités partielles et aperçu de reprise des piquets VTU

Les propositions du matin, de l'après-midi, du soir et de la nuit sont
découpées aux limites réelles de disponibilité. Une personne disponible
sur une partie seulement d'une tranche peut participer à un piquet sur
ces seules heures. Chaque portion est proposée avec un chef d'agrès et
un conducteur distincts ; un équipage incomplet n'est pas présenté comme
prêt au départ. Les relais de nuit sont retrouvés à la bonne date,
y compris avant le début de semaine configuré à 08 h.

Pour les semaines déjà renseignées, un volet « Aperçu de reprise » simule
une nouvelle répartition en lecture seule. Il ne remplace ni ne supprime
aucun piquet existant. Toute reprise effective des piquets enregistrés
nécessitera un contrôle distinct et une confirmation explicite.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Vérifier l'aperçu de la semaine
du 26 octobre avant toute saisie réelle ; aucun piquet existant ne doit être
modifié par l'ouverture de cet aperçu.

## V202610_0075 — enregistrement groupé des piquets disponibles

La présence de créneaux sans agent ou d'un piquet existant partiellement
couvrant une tranche ne bloque plus les autres propositions hebdomadaires.
L'aperçu affiche le nombre et les horaires des créneaux laissés de côté.
Après confirmation explicite, seuls les créneaux proposés avec au moins un
agent sont ajoutés en une seule sauvegarde locale ; les piquets existants
ne sont jamais remplacés. Les créneaux laissés de côté et ceux enregistrés
avec un seul agent restent à compléter, sans validation automatique de la
semaine. La configuration, les droits, les piquets et les disponibilités
sont revérifiés au moment de la confirmation.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, ouvrir un
aperçu comportant des créneaux manquants et vérifier les nombres affichés
avant tout enregistrement réel.

## V202610_0074 — proposition VTU selon les rangs de départ

La préparation hebdomadaire couvre maintenant tous les VTU configurés :
28 tranches par rang de départ, chacune avec un chef d'agrès et un conducteur.
Sur un même créneau, les chefs sont affectés aux rangs dans l'ordre avant
les conducteurs ; un agent ne peut pas être proposé sur deux départs
simultanés. Les priorités d'équipe et l'équilibrage des heures restent
appliqués. Un piquet existant est conservé et ses agents sont exclus des
autres propositions qui se chevauchent.

Si les agents disponibles ne suffisent pas, les rangs concernés restent
incomplets et la semaine ne peut pas être validée. La configuration des
véhicules, les droits, les disponibilités et les piquets sont revérifiés
avant l'enregistrement groupé. Aucune donnée n'est modifiée à l'ouverture
de l'aperçu. Vérifier l'absence de saisie en cours et « Sync OK » avant
publication ; contrôler ensuite l'aperçu sans l'enregistrer en production.

## V202610_0073 — préparation complète de la semaine VTU

L'aide aux piquets propose les 28 tranches de la semaine avec exactement deux
rôles VTU : chef d'agrès et conducteur. Les deux choix sont ajustables dans
l'aperçu. La priorité reste l'astreinte forte, puis faible, autres équipes et
sans équipe ; les heures déjà attribuées départagent les agents de même rang.

Les piquets existants ne sont pas remplacés. Une tranche partiellement
couverte par un piquet existant doit être corrigée manuellement. Une nouvelle
tranche avec un seul agent disponible peut être enregistrée comme piquet
incomplet, mais la validation définitive de la semaine reste bloquée tant
qu'un chef ou un conducteur manque. Aucune sauvegarde n'a lieu à l'ouverture
de l'aperçu : le responsable confirme séparément l'enregistrement groupé.
Avant cette confirmation, les droits, la caserne, les piquets et la
disponibilité des agents sont revérifiés. Un seul enregistrement local est
déclenché, avec synchronisation immédiate ; attendre « Sync OK » avant de
considérer la semaine transmise.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, tester la
préparation d'une semaine dans l'aperçu sans l'enregistrer sur la production.

## V202610_0072 — grille d'astreinte téléphonique adaptative

Le tableau mensuel suit maintenant immédiatement la largeur du panneau quand
la fenêtre de l'ordinateur est réduite ou agrandie. Les colonnes des jours
s'étirent avec l'espace disponible ; un défilement horizontal n'apparaît que
si la largeur minimale lisible n'est plus atteinte. Sur téléphone, les
colonnes et les deux repères fixes gardent leur taille tactile. Cette mise à
jour ne modifie ni périodes, ni heures, ni historique de relève.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, ouvrir le
tableau mensuel puis réduire et agrandir la fenêtre sans actualiser la page.

## V202610_0071 — relève explicite dans l'historique du portable

« Historique et périodes prévues » affiche toutes les périodes enregistrées,
sans limiter la liste aux douze dernières. Une relève temporaire est nommée
explicitement (« titulaire initial → remplaçant »), avec ses heures, la
planification initiale et la reprise. La relève du 23/10 enregistrée en V70
est reconnue grâce aux deux périodes jointives, en lecture seule et sans
réécriture des données existantes. Les prochaines relèves conservent en plus
une copie des bornes de la planification initiale dans la fiche de relève.

Le correctif ne crée ni ne modifie aucune permanence à sa publication.
Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, ouvrir la
rubrique d'historique et vérifier la ligne de relève et la période de reprise.

## V202610_0070 — heures de grille au passage à l'heure d'hiver

Le calcul des heures d'astreinte téléphonique suit désormais les heures de
la grille locale lors des changements d'heure. Le dimanche 25/10/2026,
Nicolas jusqu'à 18:00 représente 18 h sur la grille et Valéry à partir de
18:00 représente 6 h, soit 24 h attribuées, même si l'horloge réelle recule
d'une heure. Le changement d'heure de printemps suit la même règle.

Cette correction permet la relève temporaire du 23/10 sans modifier les
périodes enregistrées ni recalculer automatiquement les anciennes fiches.
Les tests couvrent la copie existante (19 h dans l'ancienne fiche, 18 h dans
la grille), les deux périodes jointives du 25/10 et la reprise automatique.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, vérifier la
version et laisser l'administrateur confirmer lui-même la relève dans AGAI.

## V202610_0069 — relève temporaire de l'astreinte téléphonique

Lorsqu'une nouvelle permanence est entièrement incluse dans une seule
période existante, une confirmation annonce les trois périodes : titulaire
initial avant la relève, remplaçant pendant la relève, puis reprise du
titulaire initial jusqu'à l'heure de fin prévue. Les heures sont recalculées
sur chaque journée, y compris si la relève est saisie après son début. Aucun
autre chevauchement n'est accepté automatiquement. Si les données changent
avant la confirmation ou si une journée dépasse 24 heures, l'opération
s'arrête sans sauvegarde.

La relève de Nicolas par Valéry le 23/10 de 13:45 à 21:15 peut ainsi être
enregistrée sans perdre la fin initiale du 25/10 à 18:00. Le correctif
n'altère aucune permanence existante tant qu'un administrateur ne confirme
pas un remplacement dans l'application.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, contrôler les
trois périodes et leurs heures sur la grille, sans nouvelle saisie de test
sur la production.

## V202610_0068 — disponibilités adaptatives à la largeur de la fenêtre

Les grilles de disponibilités n'enregistrent plus une largeur en pixels au
chargement. Leurs colonnes s'étirent ou se resserrent automatiquement quand
la fenêtre d'ordinateur change de taille, sans actualiser AGAI et sans perdre
une saisie en cours. Sous la largeur minimale lisible, chaque grille défile
horizontalement. Le contenu, les couleurs et les règles de saisie restent
inchangés. Aucun changement de schéma ni de données serveur.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, vérifier les
sous-menus « Mes disponibilités », « Mon équipe » et « Autres équipes » en
réduisant puis en agrandissant la fenêtre, sans recharger la page.

## V202610_0067 — priorité du chef d’agrès dans un VTU

Quand plusieurs agents qualifiés chef d’agrès sont disponibles dans le
même équipage VTU proposé, la fonction revient d’abord à un agent de
l’astreinte forte, puis faible, puis des autres équipes, enfin sans équipe.
Cette priorité de rôle ne peut plus être renversée par les heures déjà
attribuées. À priorité égale, la répartition des heures et des nuits reste
prise en compte. Si le chef prioritaire est indisponible ou en conflit,
l’aide passe au suivant. Le conducteur et l’équipier conservent la
répartition pondérée de V202610_0066. Aucun piquet n’est enregistré par
l’aperçu.

Avant publication, confirmer l’absence d’intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, vérifier sur
une semaine de test le cas de deux sergents-chefs dans le même VTU, un de
chaque équipe d’astreinte, sans enregistrer de piquet pour ce seul contrôle.

## V202610_0066 — aide hebdomadaire aux piquets VTU

Le bouton « Préparer la semaine » présente les 28 tranches du lundi au
dimanche (matin, après-midi, soir, nuit). La proposition combine les équipes
en astreinte forte, faible, les autres équipes et les agents sans équipe avec
les heures déjà attribuées, les disponibilités déclarées et les conflits.
Pour le VTU, tout agent disponible peut être proposé conducteur. Un seul
créneau peut être prérempli à la fois ; la disponibilité est recontrôlée
avant l'application et rien n'est enregistré avant « Valider ».

Si seul le chef ou le conducteur est disponible, le créneau est montré comme
incomplet, « départ non garanti ». Les piquets incomplets gardent cet
avertissement dans le planning et empêchent la validation définitive de la
semaine. Aucun changement de schéma ni d'écriture serveur automatique.

Avant publication, confirmer l'absence d'intervention ou de saisie en cours
et « Sync OK » sur les appareils utilisés. Après publication, contrôler
l'aperçu sur une semaine de test, y compris un créneau incomplet, sans
enregistrer de piquet pour ce seul contrôle.

## V202610_0065 — équipes dans la saisie des créneaux

La mini-grille « Disponibilités du jour » du formulaire de créneau affiche
les agents disponibles par astreinte forte, astreinte faible, autres équipes,
puis sans équipe. Les bandeaux rose et jaune-orangé reprennent le planning,
avec un petit repère de la couleur propre à chaque équipe. Les cases vertes
et grises gardent leur signification actuelle. La liste de choix des agents
utilise les mêmes intitulés d'équipe, tout en plaçant les disponibles avant
les autres. Aucune disponibilité, aucun piquet ni donnée serveur ne change.

Cette version reprend V202610_0064. Avant publication, confirmer qu'aucune
intervention ni saisie n'est en cours et que les appareils utilisés affichent
« Sync OK ». Après publication, vérifier l'ordre sur une semaine avec deux
équipes d'astreinte et au moins un agent sans équipe, sans créer de piquet
pour le seul contrôle.

## V202610_0064 — ordre du planning et couleur des équipes

Le planning affiche d'abord l'équipe en astreinte forte (repère rose), puis
l'équipe en astreinte faible (repère jaune-orangé), les autres équipes et
enfin les agents sans équipe. Ces repères indiquent la priorité d'astreinte ;
les couleurs propres aux équipes et le rouge « indisponible » restent
distincts. Dans « Équipes » → « Modifier », la couleur peut désormais être
changée puis enregistrée. Aucun changement de schéma ni de données serveur.

Cette version reprend V202610_0063. Avant publication, confirmer qu'aucune
intervention ni saisie n'est en cours et que les appareils utilisés affichent
« Sync OK ». Après publication, vérifier le nouvel ordre du planning sur une
semaine avec deux équipes d'astreinte, puis le changement de couleur d'une
équipe sur un cas de test autorisé.

## V202610_0060 — finalisation des comptes rendus avant le 5

Migration serveur `20261022210000_report_finalization_deadline.sql` à appliquer
avant la publication des fichiers web. Elle n'altère aucune intervention
existante. Pour les interventions à partir du 01/10/2026, la validation reste
possible jusqu'au 5 du mois suivant inclus (heure de Paris). Dès le 6, seul
le superadministrateur peut valider avec un motif de 10 à 500 caractères.
Chaque validation reçoit l'identité et l'heure du validateur, distinctes de
l'auteur initial, et une entrée dans le journal serveur privé. L'ancien
parcours de synchronisation passe par le même contrôle serveur : aucune
ancienne version ne peut contourner l'échéance.

« Rapports à suivre » permet à un admin actif de compléter et valider le
rapport d'un autre chef d'agrès de sa caserne ; le superadmin peut agir sur
les autres casernes. Le formulaire lit d'abord la fiche serveur et refuse une
version périmée. En cas de réponse réseau perdue, vérifier le suivi avant
toute nouvelle tentative. Les brouillons restent possibles après l'échéance.
Avant la mise en ligne, confirmer l'absence de saisie en cours et « Sync OK »
sur les appareils utilisés. Vérifier ensuite un brouillon sans le valider,
un refus admin après le 5 sur un dossier de test, puis une dérogation
superadmin motivée uniquement sur un dossier de test autorisé.

## V202610_0059 — numéro dans les rappels de rapports

Les rappels « Mes rapports » et les lignes « Rapports à suivre » affichent
désormais le numéro UT ou de renfort, ainsi que la référence APL disponible,
avant la nature et la commune. Un numéro UT encore non confirmé n'est pas
présenté comme définitif. Aucun changement des rapports, des droits, de la
synchronisation ou du serveur. Avant publication, confirmer qu'aucune saisie
n'est en cours et que les appareils concernés affichent « Sync OK ».

## V202610_0058 — ouvrir les lignes du suivi des rapports

Dans « Rapports à suivre », les administrateurs ayant activé leurs pouvoirs
et le superadministrateur peuvent ouvrir chaque ligne. Le responsable d'un
compte rendu non validé dans la caserne active rejoint directement son
formulaire. Les rapports des autres responsables et casernes, ainsi que les
lignes « Originaux non édités », s'ouvrent en consultation seule, sans
validation, modification ni émission d'original.
L'accès et le statut du rappel sont revérifiés au clic. Aucun changement
Supabase ni migration. Avant publication, confirmer qu'aucune saisie n'est en
cours et que les appareils concernés affichent « Sync OK ».

## V202610_0057 — durées de connexion locales

Lors d'une connexion normale, AGAI conserve sur l'appareil les durées de
« Vérification… », de « Chargement… » et de la réception des données.
« Diagnostiquer ma connexion » peut les afficher après une tentative.
La mesure ne contient aucun identifiant, mot de passe, jeton ni contenu de
fiche et n'est jamais envoyée au serveur. Elle expire à l'affichage après
sept jours. Les règles d'accès et la synchronisation ne changent pas.

Aucune migration ni fonction Edge à déployer. Avant publication, confirmer
l'absence de saisie en cours et « Sync OK ». Ne pas demander de connexion
supplémentaire aux collègues : une utilisation normale fournira la mesure.

## Correctif V202610_0056 — attente de vérification bornée

Le délai de huit secondes couvre désormais toute la réponse de connexion,
y compris sa lecture complète après réception des en-têtes. Une réponse
incomplète ne peut plus laisser « Vérification… » affiché indéfiniment :
un message d'indisponibilité apparaît et l'utilisateur peut réessayer sans
perte de sa file locale. Ce correctif n'accélère pas une connexion réseau
réellement lente et ne change ni les droits ni les données serveur.

Aucune migration ni fonction Edge à déployer. Avant publication, confirmer
l'absence de saisie en cours et « Sync OK » ; après publication, contrôler
la version et laisser les connexions normales suivre leur cours. Ne pas
effacer les données du navigateur pour vérifier ce correctif.

## Correctif V202610_0055 — stabilité de connexion et synchronisation

Le contrôle périodique ne déconnecte plus un utilisateur sur un HTTP 403
technique sans refus explicite de compte ou d'identité. Un refus confirmé
continue de fermer la session et les écritures restent soumises aux droits
serveur. Les contrôles simultanés partagent un seul renouvellement de jeton ;
une réponse arrivée après la déconnexion ne peut pas réinstaller la session.
Après actualisation, le renouvellement automatique est réarmé. Le bouton de
connexion passe de « Vérification… » à « Chargement… » une fois l'identité
acceptée, pour distinguer le délai d'authentification de la réception des
données. La fonction Edge lit en parallèle deux tables indépendantes lors de
la connexion, sans modifier les règles de refus ni la limitation des essais.

Diagnostic en lecture seule du 21 octobre : sur les dernières 24 heures,
la fonction `agai-account-link` a répondu en moins de 3,2 secondes pour les
requêtes observées (médiane d'environ 0,4 seconde). CIS05 compte 1 728
enregistrements actifs représentant environ 4,4 Mio de données avant
transport. La lenteur de 30 secondes rapportée sur téléphone doit donc être
mesurée après la vérification d'identité, en particulier pendant la réception
et la reconstruction des données ; ces chiffres agrégés ne prouvent pas la
durée totale vécue par chaque appareil.

Avant publication : exécuter tous les tests, vérifier l'absence de saisie ou
d'intervention en cours et « Sync OK » sur les appareils utilisés. Déployer
la fonction Edge avant le client, puis publier une nouvelle version.
Contrôler ensuite une connexion et une actualisation sur iPhone et Android,
sans créer d'intervention réelle et sans effacer de données locales. Arrêter
le déploiement si une file reste en attente ou si un refus serveur apparaît.

## Correctif V202610_0044 — connexion stable et reprise visible

Sans migration de base ni modification des fiches. L'authentification
réutilise une identité Auth déjà à jour et ne réécrit plus son mot de passe à
chaque connexion. Une identité dont le mot de passe ou les métadonnées ont
réellement divergé est réparée uniquement dans ce cas. Cela évite de révoquer
les sessions d'autres appareils au simple fait de se connecter et enlève un
appel serveur du parcours normal. Après actualisation, une session locale
encore valide affiche « Reprise de votre session… » jusqu'à la fin du contrôle
et du chargement, au lieu de montrer momentanément un formulaire de connexion.
Un accès refusé ou un chargement impossible continue d'ouvrir le formulaire
avec son message ; aucune file locale n'est effacée.

Avant déploiement, confirmer l'absence de saisie en cours et « Sync OK ».
Déployer d'abord la fonction Edge `agai-account-link`, puis publier la page
V202610_0044. Après publication, vérifier sur un appareil connecté qu'une
actualisation revient à l'accueil sans ressaisie des identifiants, et sur un
autre appareil qu'une connexion n'interrompt pas la première session. Ne pas
créer ou modifier de fiche réelle pour ce contrôle. Si la reprise échoue,
recueillir le message exact et ne supprimer aucune donnée du navigateur.

## Correctif V202610_0043 — session restaurée après actualisation

Sans migration Supabase ni modification de fiche. Avec le contrôle d'accès en
ligne, l'initialisation relance désormais la restauration de la session après
chargement des scripts. L'accès est revérifié sur le serveur, les données sont
reçues sous l'identité enregistrée sans envoi préalable de la file locale,
puis l'interface est ouverte avec le même jeton de session applicatif. Un
contrôle temporairement indisponible laisse la session et la file locale en
place ; un refus explicite reste bloquant. Une connexion manuelle lancée au
même moment attend la fin de cette restauration pour éviter une concurrence.
Le test `tests/test-online-session-reload.cjs` couvre l'ordre des opérations,
les interruptions et le refus serveur. Avant publication, vérifier l'absence
de saisie en cours et `Sync OK` sur les appareils concernés ; après publication,
faire actualiser un appareil connecté et vérifier le retour à l'accueil sans
nouvelle connexion, sans modifier d'intervention réelle.

## Correctif V202610_0042 — session conservée lors d'une panne de vérification

Sans migration Supabase. Le contrôle périodique et celui
effectué au retour au premier plan distinguent désormais un refus explicite du
serveur d'une coupure réseau, d'un délai dépassé ou d'une réponse incomplète.
Seul le refus confirmé ferme la session ; une vérification indisponible conserve
la session et reprend au retour du réseau ou au contrôle périodique. Les
écritures restent soumises à l'authentification et aux règles serveur. Une
restauration de session échouant faute de réseau ne supprime plus la session
locale. Le test `tests/test-online-session-check.cjs` couvre ces cas. Avant
publication, vérifier `Sync OK` et l'absence de saisie en cours sur les
appareils concernés ; après publication, contrôler la version, une connexion
stable et un retour réseau sans déconnexion intempestive, sans modifier de
fiche réelle pour cet essai.

## V202610_0006 — ordre des véhicules

Les VTU apparaissent avant les VPI dans les
sélecteurs de véhicules, la programmation PILP, les piquets, leur export et
la configuration administrative. Le tri est uniquement visuel : il ne
change aucune affectation ni donnée enregistrée. Aucune migration Supabase
n'est requise.

## Préparation locale V202610_0005 — enchaînement avec permutation des rôles

**Non déployée par Codex.** Publier le dossier modulaire complet. Un conducteur
qui devient chef d'agrès peut enchaîner avec le même équipage et le même
véhicule jusqu'à 15 minutes après la fin précédente. L'heure affichée reprend
cette fin ; l'heure réelle du second départ reste dans la fiche et l'historique.
Si le délai expire, y compris pendant que le formulaire est ouvert, ou si
l'équipage ou le véhicule change, l'heure héritée est abandonnée et une nouvelle
vérification de présence à la caserne est demandée. Le contrôle suit les
exceptions déjà configurées pour les départs SDIS, le chef de corps, le
superadministrateur et les casernes où la géolocalisation est désactivée.
Vérifier les cas limites à 15 min et 15 min 01 s sur mobile avant usage réel.
Aucune migration Supabase n'est requise.

## Préparation locale V202610_0004 — rappels après avis de passage

**Non déployée par Codex.** Un rappel du requérant crée toujours un nouvel appel,
mais ne constitue plus une nouvelle clôture de l'intervention d'origine.
L'ancienne fiche reste terminée, avec ses numéros et sa date de clôture ;
elle ne réapparaît pas dans la liste des interventions terminées du jour.
La lecture corrige aussi l'affichage des rappels déjà enregistrés avec une
ancienne entrée d'historique mal étiquetée « terminée ». Publier le dossier
modulaire complet, puis vérifier un rappel sur une fiche clôturée la veille :
seul le nouvel appel doit être actif, l'ancienne fiche restant dans
l'historique à sa date d'origine. Aucune migration de base n'est requise.

## Préparation locale — suivi administratif du personnel (4 octobre 2026)

La procédure de préparation pour une mise en service **sur la production,
sans projet de test Supabase**, se trouve dans
`MISE-EN-SERVICE-PERSONNEL-PRODUCTION.md`. Elle conclut actuellement à un
**NO-GO pour l'activation** ; aucun accès ni compte de production n'a été
modifié par cette préparation.

**Non déployée. Aucun projet de test Supabase créé.** Les dossiers peuvent
conserver un historique daté des arrêts, disponibilités et sorties ; la liste
active d'administration sépare les dossiers sortis. Les créneaux de
disponibilité et les piquets refusent localement une nouvelle affectation
durant une absence. Une disponibilité ancienne marquée verte est affichée
indisponible pendant la période concernée, y compris dans la préparation des
piquets. Le déplacement d'un piquet et la modification d'une formation
revérifient aussi les agents concernés. Les contrôles d'accès Internet et
l'interface de décision restent désactivés par les deux verrous
`PERSONNEL_AUTH_CUTOVER_SUPPORTED=false` et
`personnelOnlineGateEnabled: false`.

Ne pas activer ces verrous, déployer la fonction Edge préparée, exécuter le
SQL `supabase-personnel-lifecycle-PREPARATION.sql`, ni désactiver
`cis04.admin` à ce stade. L'accès historique anonyme aux données n'est pas
encore sécurisé, et ce compte générique n'est pas rattaché. Une migration
Auth/RLS et une vérification contrôlée restent nécessaires avant toute mise
en service, même sans projet de test séparé. Le modèle local d'une mutation approuvée est
préparé et testé : l'ancienne fiche reste historique, la nouvelle conserve
les périodes d'absence et perd les droits d'administration propres à la
caserne d'origine. La demande, l'approbation du superadministrateur et le
transfert atomique côté serveur restent à implémenter avant toute utilisation.

## Préparation locale V202610_0003 — libellés des autorisations

**Non déployée par Codex.** Dans une intervention sans nid, vérifier que les
feuilles d’autorisation et d’attestation sont libellées « 1 — … », « 2 — … »
dans la fiche et « 1 sur 2 », « 2 sur 2 » dans le PDF groupé. Une intervention
de nids doit garder ses libellés « Nid 1 — … ».

## Préparation locale V202610_0002 — reconnaissance PILP

**Non déployée par Codex.** Publier le dossier modulaire complet. Sur une
PILP créée depuis une intervention reconnue, vérifier le chef d’agrès et
la hauteur préremplis, puis les corriger depuis la fiche PILP. Sur une
PILP créée directement à la prise d’appel, vérifier l’état « à confirmer »
jusqu’à l’enregistrement du chef ayant réellement reconnu le nid. Après
clôture, une correction de hauteur ou de chef ne doit modifier ni le statut
ni les numéros d’intervention. Si le compte rendu est déjà validé, vérifier
qu’une correction effective le remet à valider sans effacer son texte ; un
enregistrement sans changement ne doit pas le dévalider.

## Préparation locale V202610_0001 — avis de passage PILP

**Non déployée par Codex.** Publier le dossier modulaire complet, puis
vérifier sur un appareil synchronisé que l'avis de l'UT 423 apparaît dans
PILP → Avis de passage. Ouvrir sa fiche doit montrer l'intervention
terminée et proposer « Reprendre cet avis » à un utilisateur autorisé à
prendre les appels. La reprise prépare un nouvel appel et ne modifie pas
la clôture ni les numéros de l'UT 423 ; après validation, vérifier la
nouvelle PILP en attente et la disparition de l'avis de la liste ouverte.

## Préparation locale V202609_0032 — protection des interventions numérotées

**Non déployée par Codex.** Cette version refuse dans l'interface
superadministrateur la suppression d'une intervention terminée et numérotée,
qu'il s'agisse d'une sélection ou d'une remise à zéro de la caserne. Elle
inclut également la correction de file d'attente V202609_0031 ci-dessous.

Les tests locaux du blocage, de la file d'attente et du moteur PostgreSQL
embarqué passent. Ils ne remplacent pas une vérification du code actuellement
publié ni un essai sur le projet Supabase réel. Publier le dossier modulaire
complet, avec `index.html`, `version.json` et les modules. Vérifier que les
appareils opérationnels affichent V202609_0032 et se synchronisent avant
toute installation du garde-fou serveur CIS05. Le SQL serveur, placé dans le
dossier parent `outputs`, est un projet de migration séparé ; ne pas le lancer
en même temps que la publication de l'application.

## Préparation locale V202609_0031 — file d'attente entre casernes

**Non déployée par Codex.** Cette version empêche une action restée en attente
pour CIS05 de bloquer la synchronisation apparente et le pilote de compte d'un
utilisateur CIS02 sur le même navigateur. L'action CIS05 reste conservée et
signalée : elle n'est ni supprimée ni envoyée sous l'identité CIS02.

Avant toute publication, vérifier sur une copie de l'application les trois
scénarios du test `test-file-attente-autre-caserne-v202609-0031.js` : file
étrangère seule, file de la caserne active et vue globale superadministrateur.
Publier **tout** le dossier modulaire, y compris `version.json` et les modules,
uniquement après cette validation. Une fois la version publiée, contrôler la
file CIS05 sur l'appareil qui la détient ; le compteur d'un autre appareil ne
prouve pas que cette ligne a été envoyée.

La bascule Supabase Auth/RLS reste interdite à ce stade. Lire
`AUDIT-AUTH-RLS-V202609-0031.md` et exécuter, si nécessaire, le diagnostic
**en lecture seule** `DIAGNOSTIC-DROITS-SUPABASE-V202609-0031.sql` avant de
concevoir les politiques définitives.

## Préparation V202609_0030 — trois comptes personnels, un compte générique exclu

**Préparée localement, non déployée et sans création de compte par Codex.**
Le pilote précédent a été confirmé rattaché par le contrôle fourni par
l'administrateur. Le mode `canary` reste actif : aucun rattachement automatique
à la connexion AGAI et aucun changement de la synchronisation des données.
Les seuls nouveaux comptes autorisés sont Alicia Millecamps (`CIS02`), Eric
Canneson et Valéry Leriche (`CIS05`). `cis04.admin` (`CIS04`) est volontairement
exclu : aucun chef de centre nommé ne lui est actuellement associé. Son compte
AGAI n'est ni supprimé ni désactivé par cette préparation.

1. Exécuter `DIAGNOSTIC-PILOTES-FINAUX-V202609-0030.sql` en lecture seule.
   Attendre trois lignes : comptes actifs, non rattachés, sans identité Auth
   préexistante, mots de passe AGAI alignés, aucun verrouillage. Si une ligne
   diffère, arrêter et corriger la liste autorisée avant le déploiement.
2. Vérifier une sauvegarde récente, `Sync OK`, une réception récente et une
   file d'actions vide sur les appareils pilotes. Noter le nombre initial de
   comptes rattachés.
3. Déployer la fonction Edge `agai-account-link` V239.5. Son GET doit retourner
   `pilotCreateOnlyLogins` avec exactement les trois logins ci-dessus ;
   `cis04.admin` ne doit pas y figurer. Avant cette réponse, ne pas publier le
   nouveau client.
4. Publier ensemble les fichiers de l'application V202609_0030, notamment
   `runtime-config.js` et `version.json`. Garder `accountLinkMode: 'canary'`.
5. Chaque titulaire se connecte à son compte AGAI et lance une seule fois
   « Rattacher mon compte » depuis « Mon profil ». Il saisit lui-même son mot
   de passe AGAI. Ne pas recueillir ni transmettre ce mot de passe. Les trois
   utilisent la même version, sans nouvelle publication entre eux.
6. Après chaque essai, refaire le diagnostic : pour la ligne concernée,
   `deja_rattache=true`, `identite_auth_deja_presente=true`, `echecs=0`.
   Vérifier que l'application continue à fonctionner. En cas de résultat
   incertain, ne pas retenter sans vérifier la base.

Après les trois rattachements, `cis04.admin` reste potentiellement le seul
compte actif non rattaché. Ne pas activer de règles d'accès qui supposent que
tous les comptes actifs sont liés tant que ce cas n'est pas résolu.


## Préparation V202609_0029 — six rattachements individuels, une publication

**Préparée localement, non déployée et sans création de compte par Codex.**
Hervé est confirmé rattaché par le diagnostic fourni par l'administrateur.
Le mode `canary` reste actif : aucun rattachement automatique à la connexion
AGAI et aucun changement de la synchronisation des données. Six nouveaux
comptes CIS05 sont autorisés : Pascal Douvrin, Sébastien Dumoulin, Laurent
François, Mathis Maerten, Matthis Marien et Enzo Smagliante. Chacun agit depuis sa propre
session ; aucun administrateur ne saisit les mots de passe à leur place.
L'empreinte AGAI d'Enzo a été resynchronisée de façon ciblée ; son état doit
être revérifié avec les cinq autres avant déploiement.

1. Exécuter `DIAGNOSTIC-PILOTES-CIS05-V202609-0029.sql` en lecture seule.
   Attendre six lignes : comptes actifs, non rattachés, aucune identité Auth
   préexistante, mots de passe AGAI alignés, aucun verrouillage. Si une ligne
   diffère, arrêter et corriger la liste autorisée avant le déploiement.
2. Vérifier une sauvegarde récente, `Sync OK`, une réception récente et une
   file d'actions vide. Noter le nombre initial de comptes rattachés.
3. Déployer la fonction Edge `agai-account-link` V239.4. Son GET doit retourner
   `pilotCreateOnlyLogins` avec exactement les six logins ci-dessus. Avant
   cette réponse, ne pas publier le nouveau client.
4. Publier ensemble les fichiers de l'application V202609_0029, notamment
   `runtime-config.js` et `version.json`. Garder `accountLinkMode: 'canary'`.
5. Chaque titulaire se connecte à son compte AGAI et lance une seule fois
   « Rattacher mon compte » depuis « Mon profil ». Il saisit lui-même son mot
   de passe AGAI. Ne pas recueillir ni transmettre ce mot de passe. Les six
   peuvent utiliser la même version, sans nouvelle publication entre eux.
6. Après chaque essai, refaire le diagnostic : pour la ligne concernée,
   `deja_rattache=true`, `identite_auth_deja_presente=true`, `echecs=0`.
   Vérifier que le total a augmenté d'une unité et que l'application continue
   à fonctionner. En cas de résultat incertain, ne pas retenter sans vérifier
   la base. Les autres titulaires peuvent attendre ce contrôle.

Il n'existe pas de bouton administrateur qui crée les six identités d'un
seul coup : la fonction ne reçoit jamais les mots de passe AGAI en clair hors
de la saisie du titulaire.

## Préparation V202609_0028 — pilote Hervé Degryse

**Préparée localement, non déployée et sans création de compte par Codex.**
Le mode `canary` reste actif : aucune liaison automatique à la connexion AGAI
et aucun changement de la synchronisation des données. Le nouveau compte pilote
est uniquement `degryse.herve` (CIS05). Les comptes déjà liés restent limités
à une vérification de leur identité technique ; le mode `pilot_link` ne peut
créer que le compte d'Hervé.

1. Exécuter `DIAGNOSTIC-PILOTE-HERVE-V202609-0028.sql` en lecture seule.
   Attendre une ligne : compte actif, non rattaché, aucune identité Auth
   préexistante, mot de passe AGAI aligné, aucun verrouillage. En cas de
   résultat différent, arrêter le pilote.
2. Vérifier une sauvegarde récente, `Sync OK`, une réception récente et une
   file d'actions vide. Noter le nombre initial de comptes rattachés.
3. Déployer la fonction Edge `agai-account-link` V239.3. Son GET doit répondre
   `pilotCreateOnlyLogin: degryse.herve`. Avant cette réponse, ne pas publier
   le nouveau client.
4. Publier ensemble les fichiers de l'application V202609_0028, notamment
   `runtime-config.js` et `version.json`. Garder `accountLinkMode: 'canary'`.
5. Hervé se connecte à son propre compte AGAI et lance une seule fois
   « Rattacher mon compte » depuis « Mon profil ». Il saisit lui-même son mot
   de passe AGAI. Ne pas recueillir ni transmettre ce mot de passe.
6. Refaire le diagnostic : `deja_rattache=true`,
   `identite_auth_deja_presente=true`, `echecs=0`. Vérifier que le total a
   augmenté d'une unité et que l'application continue à fonctionner.
   En cas de résultat incertain, ne pas retenter sans vérifier la base.

Pascal, Sébastien, Laurent, Mathis et Matthis sont préqualifiés seulement ;
ils ne sont pas autorisés dans ce pilote. Enzo doit d'abord faire l'objet d'une
resynchronisation ciblée de son empreinte AGAI, sans divulgation du mot de passe.

## Préparation V202609_0027 — pilote Léo Accoley

**Préparée localement, non déployée et sans création de compte par Codex.**
Le nouveau compte pilote est uniquement `accoley.leo` (CIS05). Brian et
Thibaut restent dans la liste des comptes déjà testés, mais le mode
`pilot_link` de la fonction Edge n'autorise la création que pour Léo.
Le mode `canary` reste actif ; la synchronisation des données n'utilise
toujours pas les sessions Supabase Auth. La V27 conserve également le
verrou local de suppression des fiches de personnel créé précédemment ;
la gestion des absences et des départs n'est pas incluse.

Avant toute publication :

1. Exécuter `DIAGNOSTIC-PILOTE-LEO-V202609-0027.sql` en lecture seule.
   Continuer uniquement si le compte est actif, non rattaché, sans identité
   Auth préexistante, sans verrouillage et avec mot de passe AGAI aligné.
   Une ligne absente ou un résultat incertain arrête le pilote.
2. Vérifier une sauvegarde récente, `Sync OK`, une réception récente et une
   file d'actions vide. Noter le nombre initial de comptes rattachés.
3. Déployer la fonction Edge `agai-account-link` V239.2 avant le client.
   Son URL GET doit indiquer `pilotCreateOnlyLogin: accoley.leo`.
4. Publier ensemble les fichiers de l'application V202609_0027, notamment
   `runtime-config.js` et `version.json`, sur un appareil pilote. Ne pas
   passer `accountLinkMode` à `on`.
5. Léo se connecte avec son mot de passe AGAI, ouvre « Mon profil » et
   déclenche lui-même « Rattacher mon compte ». Ne saisir ni transmettre ce
   mot de passe à un administrateur. N'effectuer qu'un seul essai ; si le
   résultat est incertain, contrôler la base avant tout nouvel essai.
6. Vérifier que le nombre de comptes rattachés a augmenté d'un seul et que
   les connexions AGAI, les interventions et la synchronisation restent
   normales. Ne pas élargir le pilote le même jour si un contrôle échoue.

Le bouton refuse de modifier un compte déjà lié et ne garde pas sa session
Supabase Auth. Une panne du serveur ou une file non vide bloque le pilote.

## Préparation V202609_0025 — numérotation de l'intervention source PILP

**Préparée localement, non déployée et non exécutée par Codex.** Le cas
`APL_2026_000441` montre une intervention réelle terminée avec
`_lienPilp=true`, mais `_numberFinalized=false`. L'ancienne règle serveur
exclut cette intervention de la numérotation. La V25 exclut uniquement les
copies techniques d'historique (`_lienPilpSourceId`), tout en conservant les
numéros provisoires hors des maxima définitifs et des contrôles de doublons.
Le client refuse désormais d'acquitter une telle clôture si Supabase ne
confirme pas son numéro. « Non confirmé » remplace le message ambigu
« en attente de synchronisation ».

Ordre de préparation avant toute production :

1. Sauvegarder l'état actuel de la base et exporter séparément les deux lignes
   concernées, les compteurs `agai_number_counters` et la définition des
   fonctions atomiques. Ne pas publier ni exécuter en pleine intervention.
2. Tester `supabase-pilp-linked-numbering-v202609-0025.sql` sur une **copie**
   de la base, puis les parcours clôture normale, clôture avec PILP liée et
   PILP terminée. Le correctif SQL ne modifie aucune fiche existante.
3. Après validation, appliquer le correctif serveur avant l'application V25.
   Vérifier que `correctif_pilp_actif=true` puis publier tous les fichiers
   de l'application V25 ensemble. Ne pas rejouer V238 ou V0014.
4. Lancer `DIAGNOSTIC-NUMEROTATION-PILP-V202609-0025.sql` en lecture seule.
   Le fichier `REGULARISATION-PILP-APL_2026_000441-APERCU.sql` est un essai
   transactionnel : il se termine obligatoirement par `ROLLBACK`. Vérifier
   que la fiche reste `numero_confirme=false` après cet essai.
5. **Aucune régularisation persistante n'est incluse.** Elle nécessitera une
   nouvelle validation explicite après examen de l'aperçu et des autres
   éventuelles fiches touchées.

Le numéro définitif attribué tardivement peut être différent des anciens
numéros provisoires UT 394 / M 176 et ne suivra pas forcément l'ordre
chronologique des départs. Ne pas forcer ces valeurs ni renuméroter les
interventions déjà clôturées : cela pourrait créer des doublons ou modifier
les rapports existants. Après une régularisation approuvée, contrôler la
nouvelle fiche depuis deux appareils et l'état de la file de synchronisation.

## Préparation V202609_0024 — rappel d'avis et suite après adresse introuvable

**Préparée localement, non déployée par Codex.** « Reprendre cet avis »
préremplit un nouvel appel à partir d'un avis encore en attente de rappel.
L'opérateur vérifie les informations avec le requérant avant l'enregistrement ;
les anciennes disponibilités ne sont pas recopiées. L'avis est relié au nouvel
appel lors de l'enregistrement, même si l'adresse a été corrigée.

Pour une intervention en cours, le chef d'agrès autorisé peut choisir
« Adresse introuvable : clôturer et créer une suite ». Le motif et les
précisions sont obligatoires, puis la confirmation habituelle de clôture
reste nécessaire. L'intervention initiale conserve son numéro et ses heures ;
la suite est créée en attente, sans équipage, horaires opérationnels ni numéro
d'intervention. Vérifier ces deux parcours sur un appareil de test et contrôler
la file de synchronisation avant publication. Aucun changement SQL ni Edge
Function n'est requis. Publier tous les fichiers V202609_0024 ensemble.

## Préparation V202609_0023 — contacts PILP, GPS, adresse et disponibilités

**Préparée localement, non déployée par Codex.** Une PILP liée reprend
le requérant et les téléphones de l'intervention d'origine, mais pas ses
anciennes dates de disponibilité. Son formulaire permet d'ajouter d'autres
requérants, plusieurs téléphones et un point GPS. Ces éléments restent
modifiables dans « Compléter » sur la fiche. Les disponibilités et
indisponibilités peuvent y être effacées explicitement.

La prise d'appel sépare automatiquement le numéro d'habitation de la rue.
Les liens Maps utilisent l'adresse de base, sans complément ; un point GPS
manuel, lorsqu'il est renseigné, devient la destination prioritaire.
Publier tous les fichiers V202609_0023 ensemble, notamment
`runtime-config.js` et `version.json`. Aucun SQL ou déploiement Edge n'est
nécessaire. Tester d'abord sur un appareil de test, puis vérifier la file de
synchronisation avant d'élargir la publication. Les disponibilités déjà
copiées dans des PILP anciennes ne sont pas effacées automatiquement : les
retirer fiche par fiche après vérification.

## Préparation V202609_0022 — rappel après avis de passage

**Préparée localement, non déployée par Codex.** Cette version corrige le
rapprochement d'une adresse saisie sans espace entre le numéro et la rue
(par exemple `12Rue` et `12 Rue`). Il reste strict sur le numéro, la rue,
la commune et la nature de l'intervention. À la création d'un nouvel appel,
l'avis correspondant est retiré des avis en attente et relié à cet appel.

Publier tous les fichiers de l'application V202609_0022 ensemble, y compris
`runtime-config.js` et `version.json`. Aucun changement SQL ou Edge Function
n'est requis ; la liaison technique pilote des comptes reste inchangée.
Vérifier avec un appel d'essai non opérationnel seulement si un environnement
de test est disponible, puis contrôler que la file de synchronisation reste
vide et que l'envoi et la réception restent récents.

Un avis déjà resté affiché avant cette version n'est pas corrigé
automatiquement : il faut identifier précisément l'ancien avis et le nouvel
appel avant toute régularisation. Ne pas supprimer ou modifier des fiches en
production sur la seule base d'une ressemblance d'adresse.

## Préparation V202609_0021 — pilote Brian, création unique

**Préparée localement, non déployée par Codex.** La V20 reste la version en place
tant que les contrôles ci-dessous ne sont pas terminés. `lericque.brian` est le
seul nouveau compte admis au pilote ; `dacheville.thibaut` conserve uniquement
son bouton de vérification. La connexion AGAI n'effectue aucun appel Auth.

1. Exécuter `DIAGNOSTIC-PILOTE-BRIAN-V202609-0021.sql` dans l'éditeur SQL
   Supabase. Il ne retourne ni mot de passe ni empreinte. Attendre une seule
   ligne avec `actif=true`, `deja_lie=false`,
   `identite_auth_deja_presente=false` et `mot_de_passe_agai_aligne=true`.
   Si un résultat diffère, arrêter : ne pas relancer le SQL v239 et ne pas
   créer de compte à la main.
2. Déployer **uniquement** la fonction Edge `supabase/functions/agai-account-link`
   fournie avec ce paquet. Son GET doit répondre `version: v239.1` et
   `pilotCreateOnlyLogin: lericque.brian` avant la publication de l'application.
   L'ancien mode `login` reste intact ; le nouveau mode `pilot_link` n'accepte
   que Brian et refuse (`409`) toute identité déjà liée sans la modifier.
3. Publier ensuite **tous** les fichiers de la V202609_0021 sur l'hébergement,
   y compris `runtime-config.js` et `version.json`. Sur un seul appareil, Brian
   se connecte lui-même à AGAI et attend une file vide, une réception récente
   et la santé du service pilote « prêt ». Il ouvre ⚙️ → « Mon profil », puis
   déclenche une seule fois « Rattacher mon compte » avec son mot de passe AGAI.
   Ne jamais saisir le mot de passe du tableau de bord Supabase.
4. Vérifier que la liaison passe de 11/24 à 12/24, que la file reste vide et
   que les derniers envoi/réception restent récents. En cas de résultat incertain,
   ne pas répéter l'essai : relancer uniquement le diagnostic en lecture seule.

Le compte technique créé n'est **pas utilisé pour la synchronisation**. Sa
session de test est révoquée localement et aucun jeton n'est conservé. Ne pas
passer `accountLinkMode` à `on` et ne pas activer les RLS restrictives. Pour
arrêter le pilote, mettre `accountLinkMode: 'off'` dans `runtime-config.js` et
republier ce fichier ; cela ne supprime ni file locale ni compte déjà créé.
Ne pas redémarrer Supabase pour ce pilote.

## Préparation V202609_0020 — vérification du compte Supabase déjà lié

**Non déployée en production par cette préparation.** Le diagnostic de production
montre que `dacheville.thibaut` figure déjà parmi les 11 comptes liés sur 24,
sans verrouillage. Il ne faut donc pas relancer la création ou la mise à jour de
son identité. Le mot de passe du tableau de bord Supabase n'est **jamais**
demandé ni utilisé : l'identité technique Auth d'AGAI est distincte du compte
qui administre le projet Supabase. Le pilote V202609_0019 est remplacé : son bouton est désormais
« Vérifier mon compte existant ». Après confirmation locale du mot de passe,
il teste uniquement une connexion Supabase Auth pour l'identité technique déjà
connue, vérifie le login et la caserne renvoyés, puis révoque **uniquement cette
session de test** (`scope=local`). Aucun jeton n'est conservé et aucun appel
n'est envoyé à la fonction Edge de création/mise à jour des comptes.

La vérification reste manuelle, limitée à ce compte et à un appareil dont la
synchronisation est saine. Une panne ou un mot de passe Auth devenu différent du
mot de passe AGAI donne un échec non bloquant ; ne pas corriger les identités ou
rejouer le SQL à l'aveugle. Le lien existant et les 13 comptes non liés restent
inchangés. Les anciennes sessions sur d'autres appareils ne sont pas révoquées.
Après la vérification, contrôler la file, les derniers envoi/réception et les
logs Auth. Le retour arrière demeure `accountLinkMode: 'off'` dans
`runtime-config.js` ; ne pas activer le mode `on` ni les RLS restrictives.

## Archive V202609_0019 — remplacée, ne pas déployer

**Historique uniquement : utiliser la V202609_0020 ci-dessus.** Le dossier modulaire était
configuré en mode `canary`, limité au compte pilote `dacheville.thibaut`.
Contrairement à l'ancien essai, aucune requête Auth n'est envoyée à la connexion
AGAI. Le pilote démarre uniquement par le bouton « Tester ma liaison sur cet
appareil » de la Maintenance, après saisie et vérification locale du mot de
passe AGAI. Le bouton reste désactivé si le serveur de liaison ne répond pas,
si la dernière réception date de plus de 15 minutes, si la file n'est pas vide,
si la synchronisation n'est pas « OK » ou si la protection anti-saturation est
active. Une seule tentative peut être en cours ; un échec suspend les suivantes
pendant 5 minutes. Le résultat n'empêche ni la connexion ni le travail courant.

Le pilote ne garde pas de jeton Auth et n'envoie **aucune** donnée opérationnelle
avec ce jeton. Les interventions continuent d'utiliser l'accès Supabase actuel.
Les changements de mot de passe et la gestion des comptes AGAI ne dépendent pas
du pilote : une liaison existante pourra devoir être réessayée après un
changement de mot de passe. **Ne pas activer les politiques RLS restrictives**
ni passer en mode `on` dans cette phase.

Avant un essai réel, utiliser `DIAGNOSTIC-LIAISON-V202609-0019.sql` pour
vérifier en lecture seule les tables privées, leurs droits et la fonction de
santé ; contrôler aussi la fonction Edge `agai-account-link`. Contrôler la
production **sans rejouer le SQL de migration** : sauvegarde disponible, état
Sync OK, file vide, réception récente,
absence d'erreurs Postgres répétées et charge normale. Publier tous les fichiers
de la même V202609_0019, ouvrir Maintenance sur **un seul appareil**, rafraîchir
la santé puis déclencher l'essai. Vérifier ensuite la connexion AGAI, la file,
les dates d'envoi/réception, les logs Auth/Edge et la charge Supabase. Ne pas
élargir au personnel avant une période d'observation stable.

**Arrêt immédiat du pilote :** remettre `accountLinkMode: 'off'` dans
`runtime-config.js`, republier ce fichier et actualiser l'appareil pilote.
Ne supprimer ni cache, ni file locale, ni comptes ; ne pas redémarrer Supabase.
Le compte Auth déjà créé peut rester lié côté serveur sans être utilisé.

## Correction V202609_0018 — indices UT visibles dans l'historique

La V202609_0017 a été affichée sur un appareil mais les indices « -1 » ne
s'affichaient pas dans l'historique : le code comparait l'identifiant complet
de la ligne Supabase (`CIS05__iv__...`) à l'identifiant de l'intervention
présent dans la fiche (`APL_...`). La V202609_0018 utilise ce dernier, qui est
celui reçu par l'interface. Un test rend réellement les quatre lignes de
l'historique et vérifie les affichages 276, 276-1, 278 et 278-1.

Cette correction ne modifie aucune donnée, aucun numéro technique ni aucune
file locale. Elle ne nécessite pas de SQL ou de redémarrage Supabase. Après
publication complète du dossier modulaire, actualiser les appareils et vérifier
ces quatre lignes dans l'historique. Les deux anomalies historiques signalées
par Supabase resteront visibles, puisque les numéros enregistrés sont inchangés.

## Préparation V202609_0017 — indices d'affichage des doublons UT historiques

**Non déployée en production.** Les quatre interventions terminées du 9 septembre
2026 concernées par les deux doublons UT de CIS05 restent enregistrées sans
modification. La fiche M59 conserve l'affichage **UT 276** et la fiche M62
(départ à 14 h 41) affiche **UT 276-1**. La fiche M60 conserve **UT 278** et
la fiche M64 (départ à 15 h 45 selon l'horodatage de départ) affiche
**UT 278-1**. L'indice est attaché à l'identifiant exact de la fiche, et
seulement si son numéro technique est encore 276 ou 278.

Il s'agit uniquement d'un affichage dans la liste, le détail, l'historique,
les recherches, l'export et les nouveaux PDF. Les champs numériques stockés
dans Supabase, les compteurs, la synchronisation et les anciens PDF restent
inchangés. Le contrôle serveur continuera donc de signaler **2 groupes de
doublons historiques** : ne pas interpréter cette alerte comme un échec de
la V202609_0017. Aucun nouveau SQL ni redémarrage Supabase n'est requis.
Tous les appareils doivent recevoir la même version pour voir les indices.
Vérifier les quatre fiches, l'export et un nouveau PDF sur une copie avant
toute publication. Ne pas modifier les anciennes fiches pour supprimer l'alerte.

## Préparation V202609_0016 — conflits entre interventions et activités

**Non déployée en production.** Lors d'un départ réel (intervention ou renfort),
un chevauchement avec une FMPA, une formation ou une activité de service ne bloque
pas le départ. L'application indique le nom de l'agent, l'activité et ses heures,
ajoute une trace à l'intervention et affiche « Présence à régulariser » dans la
fiche et dans la santé opérationnelle tant que l'intervention est en cours.

La création ou la modification d'une FMPA ou d'une activité de service est en
revanche refusée si un participant ou formateur est déjà engagé sur une
intervention connue aux mêmes heures. La création des formations est soumise au
même contrôle ; les heures du matin ou de l'après-midi sont désormais obligatoires
et complètes. Les anciennes formations sans heures précises sont traitées comme
une présence sur toute la journée, avec mention « horaires à préciser ».

Le contrôle utilise les données déjà présentes et synchronisées sur l'appareil :
il ne lance aucune requête Supabase supplémentaire et ne nécessite ni SQL ni
redémarrage. Il ne peut toutefois pas garantir l'absence de chevauchement si un
autre appareil est hors ligne ou possède des données plus récentes. Vérifier la
liste des alertes et régulariser la présence après synchronisation. La liaison
technique des comptes demeure désactivée. Les prérequis de numérotation V202609_0014
ci-dessous restent obligatoires avant toute publication de cette version.

## Préparation V202609_0015 — clôture protégée contre les fausses manipulations

**Non déployée en production.** Cette version reprend la numérotation préparée
en V202609_0014 et ajoute une étape distincte de vérification avant toute
clôture courante : intervention standard, PILP, renfort UT, saisie directe
superadmin ou clôture demandée après sauvegarde du compte rendu. Le premier
appui ouvre un récapitulatif sans changer le statut ni enregistrer de retour.
Le chef d'agrès doit cocher une case initialement vide, puis appuyer sur
« Clôturer définitivement ». Annuler, fermer la fenêtre ou appuyer deux fois
sur le bouton de la fiche ne clôture pas. Une fiche modifiée entre-temps doit
être rouverte.

La saisie directe superadmin conserve ses validations d'horaires, de véhicule
et d'équipage avant la confirmation ; la clôture ne commence qu'après celle-ci.
Les classements d'avis de passage conservent leur confirmation dédiée.

**Ne pas publier isolément ce fichier HTML.** Le script de numérotation
`supabase-numbering-finalization-v202609-0014.sql` et les scénarios de test
ci-dessous restent préalables sur une copie de la base. La protection
anti-erreur doit aussi être essayée sur mobile : défilement vertical sur le
bouton, annulation, double appui, PILP et renfort. La production et Supabase
n'ont pas été modifiés par cette préparation.

## Préparation V202609_0014 — numérotation provisoire et définitive

**Non déployée en production.** La V202609_0014 prépare un numéro provisoire
pendant « en cours », supprimé au retour « en attente », puis un nouveau numéro
définitif attribué par Supabase lors de la clôture. Un numéro provisoire peut
changer à la clôture ; l'identifiant APL reste stable. Les numéros des fiches
déjà terminées ne sont ni repris ni décalés : les trous historiques, dont M164,
restent visibles. Les nouveaux retours en attente ne consomment plus de numéro
définitif. Une suppression ultérieure de fiche terminée peut encore créer un
trou ; elle doit rester tracée, et non conduire à une renumérotation silencieuse.

Cette version nécessite **d'abord** le script
`supabase-numbering-finalization-v202609-0014.sql`, sur une copie de la base.
Il vérifie la définition actuelle des fonctions et s'arrête sans changement si
elle diffère. La version ne doit être publiée qu'après un essai complet sur
une base de test : deux départs simultanés, retour en attente de l'un, clôture
de l'autre, reprise du premier, clôture des deux, puis vérification de la
numérotation depuis deux appareils. Contrôler également une panne réseau :
la clôture reste dans la file locale et le rapport PDF attend le numéro final.

Avant une éventuelle mise en production, obtenir une sauvegarde vérifiée, une
file « Sync OK » sur les appareils concernés et un créneau sans intervention en
cours. Appliquer le SQL, confirmer que sa dernière requête renvoie `true`, puis
publier l'application. Ne pas redémarrer Supabase ni effacer les caches ou files
locales. La liaison technique des comptes reste désactivée.

## Décision actuelle — V202609_0013

La V202609_0013 corrige uniquement le faux conflit de révision des interventions
historiques : la comparaison avec Supabase utilise désormais la révision réellement
stockée avant toute normalisation locale. Le cas observé en production était
`_statusRevision = NULL` et `_serverRevision = 1`. Un ajout d'information ou une
sélection pouvait être refusé avec le message trompeur « modifiée sur un autre
appareil ». Les véritables conflits simultanés restent refusés par le serveur.

La liaison technique des comptes reste **désactivée** dans `runtime-config.js`.
Ne pas publier l'ancien paquet `AGAI-V202609_0012-PILOTE.zip` pendant la correction
opérationnelle. Ce correctif ne demande aucun SQL, aucune suppression de cache et
aucun redémarrage Supabase. Avant publication, conserver une sauvegarde et vérifier
que la file d'attente de l'appareil est connue ; après publication, contrôler une
fiche ancienne par ajout non critique puis une sélection, avec confirmation du
statut depuis un second appareil. Si un conflit réel survient, le message précise
désormais que la modification refusée n'a pas été enregistrée.

## Contexte de sécurité

Les identifiants AGAI existants sont conservés. Le pilote de liaison technique du
compte `dacheville.thibaut` à Supabase Auth reste préparé mais suspendu ; aucun
changement obligatoire de mot de passe n’est activé.

Chaque compte possède désormais un `caserneId` et un `appRole` maintenus
automatiquement par l’application. Cette association structure correctement les
droits applicatifs, mais elle ne constitue pas une barrière de sécurité côté base :
avec une connexion Supabase anonyme, les règles RLS ne peuvent pas identifier
fiablement l’agent connecté.

Le fichier `supabase-security.sql` reste donc une cible future et ne doit pas être
appliqué dans le mode d’authentification actuel.

## Actions urgentes

1. Révoquer la clé Brevo qui figurait dans l’ancienne version.
2. Révoquer la clé maître JSONBin et désactiver le bin s’il n’est plus utilisé.
3. Changer tous les mots de passe initialement livrés dans le fichier.
4. Ne plus publier ni remettre en service l’ancien `index.html`.

La clé Supabase « publishable » peut être publique. Elle n’accorde cependant aucune
protection par elle-même : la sécurité dépend des règles RLS.

## Migration Supabase

### Historique du pilote v239 — remplacé par le protocole V202609_0019 ci-dessus

**Mode pilote V202609_0012 :** `accountLinkMode: 'canary'` n'essaie la liaison que
pour `dacheville.thibaut`. Les autres agents ne lancent aucune requête Auth à la
connexion. La liaison du pilote se déroule après l'ouverture de l'application,
avec un délai maximal de 6 secondes et une pause de 5 minutes en cas d'échec. Son
renouvellement recule progressivement jusqu'à 15 minutes. Ces requêtes sont
séparées du coupe-circuit de la synchronisation des interventions, qui garde la
clé publique historique. Ne pas passer en mode `on` lors de ce pilote.

Avant toute publication :

1. constater **Sync OK**, aucune action en attente et Supabase sain pendant une
   période d'utilisation normale ;
2. conserver une sauvegarde vérifiée des données et de la version actuellement en
   ligne ; ne pas effacer les données locales des appareils ;
3. vérifier que `supabase-account-link-v239.sql` et la fonction Edge
   `agai-account-link` sont déjà installés et répondent correctement ; ne pas
   rejouer à l'aveugle un script SQL en production ;
4. publier V202609_0012 avec le mode `canary` ; seul le compte pilote effectue
   la liaison technique, même si tous les agents reçoivent la nouvelle version.
   Contrôler sa connexion, la création de sa liaison, puis l'envoi et la réception
   d'une modification non critique ; les autres agents continuent leur usage normal ;
5. surveiller pendant au moins une journée les actions en attente, les dates du
   dernier envoi et de la dernière réception, les erreurs 5xx/409 et la charge
   Supabase. Arrêter le pilote dès qu'un de ces indicateurs se dégrade.

**Retour arrière immédiat :** remettre `accountLinkMode: 'off'` dans
`runtime-config.js`, republier ce seul fichier et faire actualiser l'application
au pilote. Ne pas supprimer les données du navigateur, les interventions, les
comptes ou les files d'attente. Le retour arrière ne nécessite pas de redémarrer
Supabase. Il désactive les nouvelles liaisons, sans annuler les identités déjà
créées côté serveur.

**Mode API dégradée v239.4 :** la réception est découpée en pages de 100 lignes au
lieu de 500 et le délai réseau est porté à 45 secondes. Cette adaptation évite qu’un
ralentissement temporaire de l’API Gateway Supabase bloque la récupération complète.

**Reprise ciblée v239.5 :** lorsqu’une file locale existe déjà, l’application ne
charge plus toute la base avant de la traiter. Elle demande uniquement au serveur
les identifiants encore en attente, par groupes de 20, rapproche les réponses puis
envoie au maximum 25 changements. Le chargement global reprend seulement après la
résorption de la file.

**File prioritaire v239.6 :** les événements temps réel et le contrôle périodique
ne peuvent plus lancer une réception globale tant qu’une action locale reste en
attente. La progression et les éventuelles erreurs de la file ne sont donc plus
masquées par un chargement général de toutes les casernes.

**Récupération isolée v239.7 :** l’application utilise une nouvelle clé publique
Supabase. Après validation de cette version sur l’appareil de récupération,
l’ancienne clé publique doit être révoquée afin d’arrêter immédiatement les requêtes
des versions antérieures. Ne jamais placer une clé `sb_secret_` dans le navigateur.

**Correctif v239.2 :** cette version répare la reprise de synchronisation après une
mise à jour. Elle rapproche automatiquement la file locale avec les données déjà
confirmées par Supabase, au lieu de recompter toute la base comme de nouvelles
actions. Les véritables modifications hors ligne restent conservées et sont
envoyées normalement. Les appels de synchronisation possèdent désormais une limite
d’attente : l’application ne peut plus rester indéfiniment sur « Chargement » et
affiche un diagnostic exploitable en cas d’indisponibilité du serveur. Ce correctif
ne demande ni nouveau script SQL ni nouveau déploiement de fonction serveur. Il ne
faut pas effacer l’historique ou les données du navigateur avant sa publication.
Les appareils déjà utilisés sur le terrain ne sont jamais rechargés automatiquement :
un bandeau informe de la nouvelle version et l’utilisateur choisit lui-même le moment
sûr pour l’actualiser.

**Correctif v239.1 :** pendant cette phase progressive, le jeton Supabase rattaché
sert uniquement à la gestion sécurisée du compte. La synchronisation des données
reste sur l’accès historique jusqu’à la v240. Cela évite qu’une politique RLS
intermédiaire transforme toutes les écritures en actions « Sync KO ».

La v239 conserve exactement l’écran de connexion AGAI. Chaque agent continue à
utiliser son identifiant et son mot de passe habituels ; une identité Supabase est
créée silencieusement lors de sa première connexion après activation.

Ordre obligatoire :

1. vérifier que la **Protection serveur v238** est active ;
2. créer un point de restauration dans **Superadmin → Maintenance** ;
3. exécuter `supabase-account-link-v239.sql` dans l’éditeur SQL Supabase ;
4. déployer la fonction Edge située dans `supabase/functions/agai-account-link` en
   conservant le fichier `supabase/config.toml` fourni : la fonction vérifie elle-même
   les identifiants AGAI et applique son propre blocage des tentatives ;
5. vérifier l’adresse `https://<projet>.supabase.co/functions/v1/agai-account-link`, qui doit répondre avec la version `v239` ;
6. pour le pilote seulement, conserver `accountLinkMode: 'canary'` avec le seul
   identifiant prévu ; laisser `accountLinkEndpoint` vide pour utiliser le projet
   configuré ;
7. publier l’application selon la procédure pilote ci-dessus, puis contrôler
   **Liaison des comptes v239** dans la maintenance.

Après une éventuelle extension validée, le compteur augmente au fil des connexions ordinaires. Les agents n’ont aucune
inscription à effectuer et ne voient jamais l’interface Supabase. Les mots de passe
importés sont placés dans une table privée inaccessible aux navigateurs. Les
créations et changements de mot de passe réalisés ensuite depuis AGAI passent par
la fonction serveur.

Ne pas encore appliquer `supabase-security.sql`. Il faut attendre que le compteur
indique que tous les comptes actifs sont rattachés. La fermeture de l’accès anonyme
fera l’objet de la phase suivante, après vérification sur ordinateur, Android et
iPhone Safari.

### Protection atomique et numérotation serveur v238 — compatible avec la connexion actuelle

Le fichier `supabase-atomic-operations-v238.sql` peut être appliqué dès maintenant
dans l’éditeur SQL Supabase. Il ne nécessite pas encore Supabase Auth et ne modifie
aucune intervention existante.

Procédure :

1. créer un point de restauration depuis **Superadmin → Maintenance** ;
2. ouvrir **Supabase → SQL Editor → New query** ;
3. coller tout le contenu de `supabase-atomic-operations-v238.sql` ;
4. exécuter le script une seule fois ; il peut toutefois être réexécuté sans supprimer les données ;
5. ouvrir **Superadmin → Maintenance** et cliquer sur **Actualiser** ;
6. vérifier que « Protection serveur v238 » affiche **Active**.

Une fois actif, le serveur refuse atomiquement :

- une ancienne révision d’intervention ;
- deux modifications concurrentes de la même fiche ;
- l’engagement simultané d’un véhicule dans la même caserne ;
- l’engagement simultané d’un agent, y compris entre deux casernes ;
- les doublons de numéro UT, mensuel ou intercommunal : si deux appareils proposent le même numéro, Supabase leur attribue automatiquement deux numéros successifs.

Chaque écriture protégée est inscrite dans `agai_operation_log`. Cette table n’est
pas lisible depuis le navigateur. Tant que le script n’est pas installé, la v238
continue d’utiliser automatiquement le mécanisme de synchronisation précédent.

Le fichier `supabase-security.sql` décrit la cible recommandée :

- accès anonyme interdit ;
- accès limité à la caserne présente dans le jeton ;
- accès global réservé au superadministrateur et au chef de corps ;
- compteur atomique pour supprimer les doublons entre plusieurs postes.

Ces règles nécessitent Supabase Auth. Il ne faut pas les activer avant d’avoir migré
la connexion AGAI, sinon le client historique ne pourra plus synchroniser.

Les rôles et casernes doivent être placés dans `app_metadata` par une fonction serveur
administrative, jamais modifiés directement par le navigateur :

```json
{
  "app_role": "agent",
  "caserne_id": "CIS05"
}
```

## Passerelle d’e-mail

La copie sécurisée ne contient plus de clé Brevo. Elle attend une URL serveur dans :

```html
<script>
window.AGAI_CONFIG = {
  mailEndpoint: "https://votre-fonction.example/send-mail"
};
</script>
```

Cette configuration doit être placée avant le script principal. La fonction serveur
doit authentifier l’utilisateur, contrôler son rôle, valider le destinataire et la
taille de la pièce jointe, puis appeler Brevo avec la clé conservée côté serveur.

## Vérifications avant mise en production

- tester un agent de chaque caserne ;
- vérifier qu’un agent ne peut lire aucune autre caserne ;
- vérifier qu’un utilisateur normal ne peut modifier les comptes ni les droits ;
- lancer deux clôtures simultanées et contrôler l’unicité des numéros ;
- restaurer une sauvegarde dans un environnement de test ;
- vérifier les parcours hors connexion et après expiration de session.

## Correctif v239.8 — déblocage d'une fiche isolée

Lorsqu'une écriture protégée dépasse le délai serveur, l'application retente
uniquement cette fiche par l'enregistrement standard. L'identifiant stable rend
cette reprise idempotente : elle confirme la même fiche sans en créer une seconde.
Les autres actions de la file peuvent ainsi continuer à être synchronisées.

## Correctif v239.9 — reprise non bloquante

Si la fonction protégée et son écriture de secours dépassent toutes les deux le
délai serveur, la fiche est conservée dans la file durable et isolée pendant cinq
minutes. Les autres actions continuent, la réception des interventions reprend,
puis la fiche isolée est retentée automatiquement. Aucune donnée locale n'est
supprimée pour obtenir un état « Sync OK ».

## Publication GitHub Pages

Le dossier `.github/workflows` fait partie de l'application. Son fichier
`static.yml` déclenche la publication après chaque envoi sur la branche `main`.
Il ne doit pas être supprimé lors d'une mise à jour ; sans lui, les fichiers
peuvent être présents dans le dépôt tandis que le site public affiche 404.

## Correctif v240 — contournement des erreurs Supabase 503

Le rapprochement initial interroge au maximum cinq identifiants à la fois. Si
Supabase répond temporairement 502, 503 ou 504, cette lecture de contrôle ne
fige plus la file : les écritures locales idempotentes reprennent directement,
puis le rapprochement est retenté lors d'une réception ultérieure.

## Correctif v241 — mode dégradé Supabase

Les contrôles préalables de statut, de disponibilités et d'historique de grade
ne figent plus l'ensemble de la file lorsque l'API répond 502, 503 ou 504. Les
interventions continuent vers la protection atomique ; les autres fiches sont
conservées et espacées de cinq minutes. Un lot refusé par Supabase n'est plus
découpé en dizaines de nouvelles requêtes, afin de ne pas aggraver une panne
`PGRST002` du cache de schéma.

## Correctif v242 — date de clôture directe

La clôture directe par le superadministrateur demande désormais la date réelle de
l’intervention. Cette date est utilisée pour les contrôles de disponibilité, les
événements de départ et de retour, l’historique et les statistiques. La date de
création de l’appel reste conservée séparément et ne déplace plus une intervention
réalisée ultérieurement dans le mauvais jour.

## Correctif v243 — date de retour explicite

La clôture directe distingue désormais la date de départ de la date de retour.
Un retour antérieur ou égal au départ est refusé tant que les dates et heures ne
sont pas cohérentes. L’application ne transforme donc plus silencieusement une
erreur de saisie horaire en retour le lendemain, ce qui garantit l’affichage dans
« Terminées » le bon jour.

## Correctif v244 — véhicules disponibles en mode superadmin

La clôture directe ne dépend plus d’une seule copie de la configuration des
engins. La liste est reconstruite à partir de la configuration active, de la
configuration de la caserne, des piquets et des véhicules déjà connus dans ses
interventions. Un chargement tardif de la configuration ne laisse donc plus le
sélecteur vide sur mobile.

## Stabilisation v245 — affichages sans écriture

L’ouverture des écrans Interventions, PILP, Historique et Superadministration est
désormais strictement en lecture seule. Les anciennes réparations automatiques
restent présentes pour une maintenance volontaire, mais ne sont plus lancées
pendant un affichage. Cela évite les renumérotations inattendues et les rafales
d’écritures concurrentes vers Supabase lorsque plusieurs appareils sont connectés.

## Stabilisation v246 — mise à jour avant connexion

Avant toute connexion, l’application compare sa version avec `version.json` et
la page publiée sans utiliser le cache. Si une version plus récente est confirmée,
le bouton de connexion reste bloqué jusqu’au rechargement. Une indisponibilité du
réseau n’interdit toutefois pas l’accès local : la continuité opérationnelle reste
prioritaire et le contrôle sera repris dès le retour de la connexion.

## Stabilisation v247 — diagnostic et reprise ciblée

Le panneau de santé distingue désormais le dernier envoi du dernier chargement,
l’ancienneté de la file, les actions temporairement isolées et les versions encore
actives. Une erreur de synchronisation empêche l’affichage trompeur « Aucune
anomalie détectée ». Le superadministrateur peut relancer une seule fiche sans
vider ni réexpédier toute la file locale.

## Version V202609_0001 — affichage et numérotation mensuelle

La version est maintenant visible sous le bouton de connexion et dans le bandeau
supérieur, après la caserne. La numérotation suit le format `VAAAAMM_NNNN` : le
compteur comporte quatre chiffres et repart à `0001` au début de chaque mois.
Pendant la transition, l’application continue de reconnaître les anciennes
versions afin d’imposer correctement l’actualisation avant connexion.

Dans le menu Superadministration > Connexions, les casernes et les comptes qui
ont été ouverts ou refermés conservent leur état pendant les actualisations
automatiques. La liste ne se replie donc plus toutes les trente secondes.

## Correctif V202609_0002 — véhicules au départ

La liste des véhicules du passage « En cours » ne dépend plus uniquement de la
copie momentanée de la configuration chargée en mémoire. Elle est reconstruite
depuis la configuration de la caserne, les piquets et les véhicules déjà connus
dans les interventions. Le même secours est appliqué aux renforts complets.

## Protection V202609_0003 — contrôle permanent des véhicules

Avant d’ouvrir la composition de l’équipage, l’application vérifie qu’au moins un
véhicule peut être reconstruit pour la caserne. Si toutes les sources sont vides,
le départ est bloqué avec un message explicite au lieu d’afficher une liste vide.
Le panneau « Santé opérationnelle » contrôle également chaque caserne et signale
immédiatement l’absence totale de véhicules. Ce contrôle fait partie des tests
obligatoires exécutés avant chaque livraison.

## Stabilisation V202609_0004 — actions isolées visibles et relançables

Une action différée après une réponse Supabase 502, 503 ou 504 n’est plus
présentée comme une synchronisation complète : le bandeau reste sur « Sync en
attente » jusqu’à la transmission réelle. Un clic sur le bandeau ou sur
« Réessayer toutes les actions » annule immédiatement le délai de reprise et
relance la file. Les suppressions différées restent conservées durablement sans
bloquer la réception des nouvelles interventions ni afficher un faux échec
général de l’application.

## Stabilisation V202609_0005 — coupe-circuit Supabase

Après deux réponses réseau 502, 503 ou 504, l’application suspend désormais ses
requêtes Supabase pendant cinq minutes. Une seule sonde est ensuite autorisée,
ce qui empêche plusieurs onglets de maintenir la base à 100 % de CPU. Les
reconnexions Realtime et le polling de secours sont également espacés.

La présence partagée n’est plus écrite chaque minute, les diagnostics serveur
ne sont exécutés qu’à la demande et un superadministrateur revenu dans une
caserne ne recharge plus automatiquement toutes les autres casernes. Enfin, une
file locale en attente ne bloque plus la réception : les équipes, véhicules et
nouvelles interventions restent chargés pendant la reprise des écritures.

## Protection V202609_0006 — équipes et véhicules critiques

Une liste de personnel reçue partiellement ne peut plus faire considérer une
équipe locale comme étrangère, la masquer puis préparer sa suppression. Seul
le rattachement explicite d'une équipe à une autre caserne permet désormais son
nettoyage.

Si le champ des véhicules d'une caserne est absent ou nul, l'application
reconstitue le catalogue depuis les interventions et les piquets enregistrés.
Toute écriture ultérieure réutilise cette liste reconstruite au lieu d'envoyer
une configuration vide à Supabase.

## Correctif V202609_0007 — ancien cache avec véhicules nuls

L'écran des équipes protège maintenant directement son rendu contre une
ancienne configuration contenant `engins=null`. Les types et les équipes restent
visibles pendant la reconstruction du catalogue, y compris avant la première
réception complète depuis Supabase.

## Correctif V202609_0008 — chef d'agrès du rapport

Avec ses pouvoirs activés, le superadministrateur peut désormais remplacer le
chef d'agrès depuis la correction du véhicule et de l'équipage, même lorsque le
chef initial était le superadministrateur lui-même. La modification met à jour
le responsable opérationnel et reste tracée dans l'historique du rapport.

## Correctif V202609_0009 — disponibilité superadmin inter-caserne

Une disponibilité d'un compte superadmin ne peut plus être enregistrée dans
une caserne différente de sa caserne de rattachement. Les anciennes actions
locales de ce type sont abandonnées automatiquement avant tout envoi, et les
lignes distantes parasites ne sont plus chargées dans l'écran des astreintes.

## Correctif V202609_0010 — faux « Sync en attente » sur iPhone

Le rapprochement entre la file locale Safari et Supabase compare maintenant le
contenu JSON sans dépendre de l'ordre technique des champs. Une disponibilité
déjà présente à l'identique sur le serveur est automatiquement acquittée,
sans suppression de disponibilité ni nettoyage de l'historique Safari.

## Stabilisation V202609_0011 — synchronisation isolée par caserne

- Un appareil dans une caserne écoute uniquement les changements de cette caserne et des paramètres communs. L'espace global superadmin conserve sa vue de toutes les casernes.
- Les changements d'une autre caserne ne modifient plus le cache local et ne déclenchent plus un chargement complet.
- Les actions conservées sur l'appareil pour une autre caserne attendent son propre contexte ; elles ne sont plus envoyées ni superposées aux données de la caserne affichée.
- Les paramètres communs reçus en temps réel sont appliqués directement, sans relire toutes les interventions.
- La lecture par pages reprend à l'identifiant suivant : une insertion concurrente ne peut plus décaler la pagination et faire manquer une fiche.
- Une relecture de sécurité reste prévue toutes les 15 minutes et à la reprise de l'application, pour récupérer les événements manqués après une coupure.
- Les reconnexions en temps réel ralentissent progressivement si Supabase ne répond pas.

Le graphique « Postgres errors » ne permet pas d'identifier seul l'origine des erreurs. Pour la diagnostiquer sans redémarrer Supabase, ouvrir **Logs & Analytics → Logs**, sélectionner **Postgres** et les 15 dernières minutes, puis consulter les messages d'erreur les plus fréquents. Dans l'éditeur SQL des journaux, la source doit être **Logs** et non **Database**.

## Correctif serveur urgent — conflits de révision en boucle

Les journaux du 22/09/2026 montrent environ 100 erreurs `AGAI_REVISION_CONFLICT` par seconde. La fonction atomique utilisait `40001`, que PostgREST interprète comme une erreur transitoire à réessayer automatiquement. Exécuter `supabase-hotfix-revision-conflict.sql` dans le **SQL Editor** de la base Supabase, puis vérifier que les deux colonnes de résultat valent `true`. Cette intervention ne supprime ni fiche ni action en attente et ne nécessite pas de nouvelle version de l'application. Les conflits restent bloqués, avec une réponse HTTP 409.

Après la correction, surveiller les journaux Postgres et l'état de synchronisation. Si les anciennes boucles continuent, identifier leurs `process_id` dans les détails des logs avant de terminer uniquement les sessions correspondantes ; ne redémarrer le projet qu'en dernier recours, à un moment compatible avec les interventions en cours. Ne pas supprimer le cache, la file locale ou l'historique du navigateur.
