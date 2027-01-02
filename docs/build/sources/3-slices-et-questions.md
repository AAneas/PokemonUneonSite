# Slices verticales supplémentaires

## Slice 4 — PC

Finir équipe, surnoms, stockage, niveau, type, talents, objets et PC.

<!--docx before="Slice 5 — Boutique"-->
**Compléments** (détail en §14, §15 et §16)

- PC de chaque dresseur, PNJ compris, avec la fiche complète d'un Pokémon (onglet 💻PC, annexe B.2).
- Au Centre Pokémon : soins sans perte de PtdR et échange entre l'équipe et le PC. Certains centres ont une boutique, mais pas celui du Bourg Saint Fines-Herbes.
- Au-delà de 6 Pokémon, numérisation de la Ball vers le PC ou le Centre Ranger avec le Capstick (slice 13).
- Centre Pokémon (31/12) : le joueur entre, soigne et échange seul pour son personnage, comme au magasin (hors combat, un meneur connecté) ; le meneur peut le faire aussi. La table doit être dans une zone qui a un Centre.
- Ball fermée sans Capstick (31/12) : on peut l'envoyer au PC depuis le PC du Centre Pokémon, mais pas l'ouvrir. Ailleurs, il faut toujours le Capstick.
- Objet tenu d'un Pokémon envoyé au PC (31/12) : le site demande s'il le garde ou si l'objet revient au sac, avec une coche « Toujours effectuer ce choix ».
- Fenêtre du PC (01/01/2027) : un seul bouton passe de la liste à la promenade. Fond de la promenade : une grille virtuelle tant que le personnage n'a pas le Capstick, la plaine ensuite ; on fait défiler le terrain en tirant son fond à la souris. Glisser-déposer de l'équipe au PC, et du PC à l'équipe s'il y reste une place ; les deux listes se réorganisent en glissant, et l'ordre du PC est gardé avec le personnage (tri « Mon ordre »). L'apparence des fiches s'y choisit à part de celle des fiches de personnage. Le bouton s'appelle « Intervertir » ; « Échanger » est réservé aux échanges entre personnages.
- Une fois au PC, la Ball d'un Pokémon n'est plus fermée (01/01/2027).
- Emojis (01/01/2027) : 🏪 pour la boutique du Centre Pokémon, 💖 pour le Centre.
- L'échange au Capstick exige un meneur connecté, comme au Centre (31/12). Le meneur a lui aussi besoin d'une zone à Centre, sauf si le personnage a le Capstick ; un PNJ déplace ses Pokémon n'importe où (01/01/2027).
- Promenade et fiches (01/01/2027) : le terrain grandit avec le nombre de Pokémon qui s'y promènent (100 au plus) ; une barre à glisser règle la largeur des deux fiches, un double-clic la remet au milieu (pas sur téléphone).
- Formes qui dépendent de l'heure ou de la saison (« De jour »/« De nuit », « Été »/« Hiver »…) : type, illustration et statistiques suivent l'horloge du jeu. Un Pokémon « de jour » devient « de nuit » la nuit, et inversement : il garde son pourcentage de PV (jamais 0 s'il n'était pas déjà à 0), objet, statut, niveau, sexe, surnom et améliorations (01/01/2027). Cela vaut aussi pour un Pokémon sauvage, et en combat, si le meneur change l'heure pendant celui-ci (les deux côtés, réserve comprise).

**Tests supplémentaires**

- Échanger un Pokémon de l'équipe avec un Pokémon du PC au Centre Pokémon ne coûte aucun PtdR.
- Sans Capstick, une Ball fermée part au PC depuis un Centre Pokémon, et pas ailleurs.
- Une Ball fermée envoyée au PC en ressort ouverte.
- Glisser un Pokémon du PC vers une équipe de 6 est refusé.
- Avec « Toujours effectuer ce choix » coché, la question sur l'objet tenu n'est plus posée.
- Le PC d'un PNJ n'est visible que des meneurs (questionnaire 120) ; un joueur ne le voit pas.
- Un Pokémon « De jour » change de type et d'illustration à la tombée de la nuit.
<!--/docx-->

## Slice 5 — Boutique

Afficher magasins, prix PtdR, synthèse des recettes, achats et ventes.

<!--docx before="Slice 6 — Rencontre complète"-->
**Compléments** (détail en §17)

- Magasin de la zone (onglet « Magasin [IDZone] », sous le M blanc), journal des achats avec annulation, prix des CT (S28), revente des trésors (S29), journal des PtdR (S30).
- Atelier : recettes de l'onglet 🎁Objets et de `a_coder.pdf` (tableau du §17), au Regroupement Chantier ou avec l'atelier portable.
- Drops : objet tiré dans « Drops [IDZone] » après un combat gagné ; le titre Dénicheur lance deux fois le dé et garde l'objet le plus rare.
- Précisions (30/12) : la boutique s'ouvre d'un clic sur le magasin du terrain. Achat par panier : quantités réglables ou saisies, puis validation de l'ensemble ; quitter le magasin avec un panier non vide ouvre une fenêtre Oui/Non qui propose d'acheter ou d'annuler. Revente : tout sauf les objets uniques. Drop : ajouté directement au sac, sans bouton d'annulation ; au besoin, le meneur corrige sur la fiche du personnage.
- Précisions (31/12, décisions de l'utilisateur codées par « Code », migration 0022) : on n'achète et ne vend qu'en se rendant au magasin, donc hors combat pour le personnage ; une visite se termine en fermant la fenêtre du magasin (la limite d'une heure n'existe plus) ; magasin ouvert, la page du dessous ne défile plus.
- Ordre du magasin (31/12) : celui de la liste des objets à donner, puis les Leurres, puis les CT en dernier. La poche « Trésors » s'y appelle « Exploration », dans le magasin seulement.
- Solde (31/12) : un achat est refusé s'il fait passer le solde sous −5 000 PtdR.
- Revente (31/12) : une CT à la moitié de son prix d'achat ; un objet fabriqué à la valeur des objets réellement utilisés pour le fabriquer, sans dépasser le prix de l'objet (0023) ; chaque exemplaire garde sa valeur, avec une ligne par valeur dans le magasin, juste sous l'objet au prix complet, et les exemplaires fabriqués sont consommés en premier. Musée (×1,5) : fossiles, Pépite, Maxi Pépite, Perle, Os Rare, Grande Perle, Morceau d'Étoile, Perle Triple, Morceau de Comète.
- Motisma de Uneon (U479), niveau 25 : en vente à la Métropole Igone (31/12) ; 10 000 PtdR, version chromatique 5 fois plus chère (50 000), autant qu'on en veut par achat ; le meneur ne fixe plus de prix (0023). Emoji 🕹️ devant la poche « Pokémon ».
- « CT (diverses) » (31/12) : ne servait qu'au tableur ; aucune ligne nulle part, drops compris. Dés des drops : 309 faces en V1, 333 en V2, 113 en V3, 117 en V4 ; les autres objets gardent leur nombre de faces.
- Atelier (31/12) : un clic sur l'objet « Atelier Pokéball » du sac ouvre l'atelier, sans menu « Utiliser… ». Les recettes sont cachées aux joueurs dont le sac n'a pas cet objet ; un meneur les voit toujours.

**Tests supplémentaires**

- Un achat débite les PtdR et ajoute l'objet au sac ; l'annulation fait l'inverse.
- Un drop tiré avec la même graine donne toujours le même objet.
- Le titre Dénicheur garde le plus rare des deux tirages.
- Un achat qui ferait passer le solde sous −5 000 PtdR est refusé.
- Une CT se revend à la moitié de son prix d'achat ; un objet fabriqué, à la valeur des objets réellement utilisés pour le fabriquer, sans dépasser le prix de l'objet.
- Un personnage en combat n'entre pas dans un magasin.
- Aucun drop ne donne « CT (diverses) ».
<!--/docx-->

## Slice 6 — Rencontre complète

Relier zone, condition, lancer, chromatique, hautes herbes et visible.

<!--docx before="Slice 7 — Pêche"-->
**Compléments** (détail en §6 et §7)

- Hautes herbes : un Pokémon par joueur ; tant qu'un joueur n'a pas choisi le Pokémon visible ou la pêche, il peut affronter ou capturer n'importe quel Pokémon découvert par le groupe. Si le même Pokémon sort plusieurs fois, le meneur peut relancer.
- Objets au sol qui sont des Pokémon, Miel, Doux Parfum et Repousse (§7) ; troc de Sapereau et d'Excavarenne (slice 14).
- Le titre Pokéfan ajoute une plage bonus de recherche de Pokémon sauvages.
- Zones sans onglet dans le tableur (31/12) : un écran du site permet au meneur de saisir leurs rencontres. Une fois la saisie faite, demander à Claude de juger la répartition : au début du scénario, Pokémon faibles probables et Pokémon forts peu probables ; à la fin, l'inverse ; transition graduelle entre les deux ; légendaires très rares.
- Drops de ces zones (31/12) : l'utilisateur fera les onglets dans le tableur ; pas de drop dans une zone tant que son onglet n'existe pas.

**Tests supplémentaires**

- Le joueur 1 fait apparaître un Roucool ; le joueur 2 peut l'affronter tant qu'il n'a pas choisi le Pokémon visible.
- Seul le meneur voit le bouton « relancer » quand un doublon sort.
- Un objet au sol ne devient qu'un Pokémon trouvable dans la zone.
<!--/docx-->

## Slice 7 — Pêche

Faire tenir les dominos, récupérer rapidement, puis ouvrir le combat.

<!--docx before="Slice 8 — Plantation"-->
**Règles du site** (`a_coder.pdf` ; les dominos sont la version sur table de `Mecaniques.docx`)

- Lancement : cliquer sur un point d'eau de la carte avec une Canne à Pêche (01/01/2027).
- Il faut la Canne à Pêche ; on clique sur un point d'eau accessible.
- Leurre facultatif, lié à un type, choisi dans le sac et mémorisé sur la canne : les Pokémon de ce type sont un peu attirés par l'hameçon et apparaissent un peu plus souvent.
- Ligne blanche un peu difficile à contrôler (souris, flèches, ZQSD ou WASD), avec l'hameçon et le leurre au bout.
- En bas de l'écran : silhouettes d'objets bleu très foncé, en partie cachées par des algues, rochers et coraux.
- De temps en temps, des silhouettes bleu foncé de Pokémon « Dans l'eau » de la zone traversent l'écran, plutôt à l'horizontale, avec plusieurs types de déplacement ; ils évitent l'hameçon, sauf leurre de leur type.
- Les Pokémon qui passent près du fil le font vaciller. Un Pokémon ferré tire pour s'échapper (barre de vie), puis repart bien plus vite qu'il n'est arrivé ; résistance et fuite sont plus faibles s'il a le type du leurre.
- Remonter : clic dans le sens inverse de celui du Pokémon, ou espace + flèche horizontale inverse, sans aller trop vite : la silhouette devient rouge.
- Avec l'amélioration amphibie, le Capstick s'utilise sous l'eau.
- Les objets du fond sont tirés dans les Drops de la zone (questionnaire 122). Un objet remonté est récupéré ; un Pokémon remonté peut être affronté, et le pêcheur attaque en premier (sans le malus du Surf).
- Un Pokémon remonté coupe le mini-jeu, pour que le joueur choisisse de l'affronter (combat lancé d'office si la case est cochée) ; sinon le mini-jeu ne s'arrête qu'avec le bouton d'arrêt. Le joueur relance la pêche autant de fois qu'il veut dès qu'il a la Canne ; avant, cliquer sur l'eau déclenche le dialogue avec Sherman (questionnaire 122). Plus tard : Pokémon assist. Le titre Pêcheur ajoute une plage bonus de tirage qui donne des Pokémon rares de l'eau, comme le Pokéfan pour les hautes herbes.
- Base de départ : `public/peche-minijeu.html`.

**Tests supplémentaires**

- Sans Canne à Pêche, un point d'eau ne lance pas la pêche mais le dialogue avec Sherman.
- Le leurre reste attaché à la canne d'une partie à l'autre.
- Sur une simulation à graine fixe, un leurre Eau augmente la part des Pokémon Eau.
- Le combat qui suit une prise commence par l'action du pêcheur.
- Après un objet remonté, le mini-jeu continue ; après un Pokémon remonté, il s'arrête et propose le combat.

<a id="s35-peche"></a>
#### S35 — Moteur de pêche

**Suggestion** : reprendre `peche-minijeu.html` dans le module `fishing`, avec une physique (fil, hameçon, tension) séparée du dessin pour pouvoir la tester. Le Pokémon qui passe est tiré parmi les lignes « Dans l'eau » de la zone, avec un poids doublé pour le type du leurre. Valeurs à régler par simulation. **Réponse (25/12/2026) : Modifiée** : comme le prototype `peche-minijeu.html`. Seuls les boss ont une barre de tension ; le rouge y ajoute une pénalité de traction, le fil ne casse jamais. À l'Épave Enture, tous les Pokémon pêchés sont des boss. Détails du prototype en [annexe I.5](#annexe-i5).
<!--/docx-->

## Slice 8 — Plantation

Partage en table, temps de jeu, engrais, récolte et effets.

<!--docx before="Slice 9 — Campement et bricolage"-->
**Compléments** (détail en §8 et S19)

- Correction : les arbres à baies ne sont pas partagés seulement par la table, mais par **tous les groupes**, qui évoluent dans le même univers.
- Le pot de fleurs, lui, est personnel.
- Le titre Jardinier fait pousser les baies plus vite ; le titre Cuisinier renforce leur effet.

**Tests supplémentaires**

- Une baie plantée par la table A est visible par la table B dans la même zone.
- Le pot de fleurs d'un joueur n'est visible que de lui.
<!--/docx-->

## Slice 9 — Campement et bricolage

Recettes, repas, épice temporaire, passage jour/nuit et soins.

<!--docx before="Slice 10 — Echanger"-->
**Camping et cuisine** (`a_coder.pdf` et `Mecaniques.docx`)

- Il faut la Tente. Camper fait passer immédiatement au début du jour ou de la nuit.
- Cuisiner fait regagner quelques PV aux Pokémon (si les joueurs n'abusent pas de la mécanique) et donne une Épice bonus, qui confère un bonus momentané (gain d'XP, attaque, défense, etc.).
- L'Épice bonus ne se donne pas directement : il faut consommer un objet comestible (baies, champignons, miel, lait), dont l'effet s'applique. Chaque joueur fait son propre repas : un aliment par joueur donne une épice pour tous ses Pokémon.
- Mini-jeu : gérer le feu de la marmite et faire tourner la mixture. Les capacités des Pokémon aident (Feu, vent, Eau et Glace pour la température). Le bonus de l'épice dépend du résultat.
- Le titre Campeur redonne plus de PV en camping (×1,5) ; le titre Cuisinier renforce l'effet des baies (×1,5).
- Précisions (questionnaire 123) : PV rendus selon le score de cuisine (0 à 100 → jusqu'à 50 % des PV max, une fois par jour de jeu) ; la Tente se plante partout (le meneur valide) ; plusieurs joueurs peuvent aider sur le même mini-jeu de cuisine, avec les Pokémon de leur équipe : un bouton par effet (« Chauffer » si un Pokémon connaît une capacité Feu ou Électrique, « Refroidir » pour Vol, Eau ou Glace), et non un bouton par capacité.

**Tests supplémentaires**

- Sans Tente, le camping n'est pas proposé ; sans aliment, la cuisine non plus.
- Camper la nuit passe au début du jour, et inversement.
- L'épice d'un joueur s'applique à tous ses Pokémon et à aucun de ceux des autres.
- Une capacité Feu d'un Pokémon de l'équipe fait monter la température de la marmite.

<a id="s36-cuisine"></a>
#### S36 — Mini-jeu de cuisine

**Suggestion** : une jauge de température à garder dans une zone verte et un mouvement circulaire régulier (souris ou tactile) ; score de 0 à 100. Le joueur choisit l'effet de l'épice (XP, Attaque, Défense…) ; le score en fixe la force (+10 %, +20 % ou +30 %), jusqu'au prochain camping. Les PV ne sont rendus qu'une fois par jour de jeu, pour éviter les abus. **Réponse (25/12/2026) : Validée.**
<!--/docx-->

## Slice 10 — Échanges, quêtes et réseau social

Contacts, amitié, publications, revanches, quêtes et échanges.

<!--docx before="Slice 11 — Concours et Pokéathlon"-->
**Compléments**

- Échanges entre joueurs : possibles s'ils s'accordent tous les deux. Pokémon et objets seulement, jamais de PtdR (31/12). Le Pokémon de départ s'échange ou se donne comme les autres (02/01/2027).
- Publications d'un joueur (31/12) : le meneur décide des PtdR gagnés ; les publications passées en rapportent ensuite une petite part avec le temps, plus grande si elles ont beaucoup de « J'aime » ; en tout, au plus une fois et demie le gain donné par le meneur (02/01/2027). Visibles au choix du joueur, par défaut des personnages qui ont le sien en contact. Contenu en V0.1 : un texte et, au choix, un Pokémon vu ou possédé (02/01/2027) ; les photos viennent avec l'appareil photo (V0.5).
- Réactions (31/12) : « J'aime » et commentaires, au nom du personnage ; le meneur peut commenter au nom d'un PNJ et supprimer un commentaire. Les PNJ que l'auteur a en contact donnent aussi des « J'aime », tout seuls, au fil des jours de jeu, plus souvent s'ils sont amis ; le meneur peut en ajouter (02/01/2027).
- PNJ : si les joueurs conversent bien avec un PNJ, le meneur peut débloquer les échanges avec lui. Les joueurs voient alors sa liste de Pokémon et proposent un des leurs contre un des siens ; l'un des deux côtés peut être vide (c'est un don). Le meneur accepte ou refuse. Lieu : mêmes règles qu'entre joueurs, même zone que le PNJ pour un Pokémon de l'équipe ou un objet, à distance par les contacts pour un Pokémon du PC ou du Centre Ranger (02/01/2027).
- Crystal : sa liste de Pokémon dépend du nombre de badges du joueur (onglet 🪧Lieu, case C10). Les équivalences sont à fixer par simulation, et l'échange doit sembler équitable. Il se fait en personne, par le PC ou par le Capstick (amélioration future). Pas de limite au nombre d'échanges (31/12). Le Pokémon reçu a le niveau du Pokémon donné ; aucun échange avant 2 badges (02/01/2027).
- Réseau social et amitié (`Mecaniques.docx`) : publications, appels de contacts, conseils, propositions d'échange et de revanche. Un PNJ peut rejoindre momentanément l'équipe sur une route, avec un inventaire limité. Le meneur note le niveau d'amitié, qui décide de la présence des PNJ au combat final ; chaque rival a deux voies possibles selon les interactions.
- Quêtes visibles des joueurs (31/12) : dans le Smartphone, celles que le meneur a données à la table ou au personnage, en cours et terminées ; les autres restent cachées.
- Quêtes secondaires : services facultatifs contre récompense ; elles renforcent les liens et peuvent simplifier le jeu (apparition d'un Pokémon rare, par exemple).
- Le titre Échangeur permet d'obtenir de meilleurs Pokémon par échange : Crystal et les PNJ acceptent ± 30 % au lieu de ± 15 % (questionnaire 124).
- Évolution par échange : les Pokémon officiels qui évoluent par échange (Kadabra, Machopeur, Gravalanch, Spectrum…) évoluent à l'échange, avec un joueur comme avec un PNJ ; pas ceux de Uneon.
- PNJ qui rejoint l'équipe : l'« inventaire limité » est un simple conseil au meneur (lui donner quelques objets), rien à coder.
- Récompenses de quête : PtdR obligatoires (proposés par le site, ajustés et validés par le meneur) ; en plus, au choix du meneur : objets, amitié avec le PNJ, œuf de Pokémon.

**Tests supplémentaires**

- Un échange n'a lieu que si les deux parties valident ; un don avec un côté vide est accepté.
- La liste de Crystal change quand le joueur gagne un badge.
- Un PNJ dont les échanges ne sont pas débloqués n'en propose pas.
- Après un échange, le Pokémon change de dresseur sans perdre surnom, niveau ni chromaticité.
- Seul le meneur voit le niveau d'amitié.
- Un échange entre joueurs n'accepte pas de PtdR.
- Par défaut, un personnage qui n'a pas l'auteur en contact ne voit pas sa publication.

<a id="s37-echanges"></a>
#### S37 — Équivalences des échanges avec Crystal

**Suggestion** : une « valeur d'échange » par forme = BST × rareté dans les rencontres × 1,5 si chromatique. Crystal accepte un échange si les deux valeurs sont à ± 15 % l'une de l'autre. Sa liste s'agrandit d'un palier par badge (familles de niveau croissant). Les seuils sont réglés par simulation. **Réponse (25/12/2026) : Modifiée** : la liste de Crystal s'agrandit à 2, 4, 6 et 8 badges (classeur Protagonistes) ; la règle des ± 15 % est validée.
<!--/docx-->

## Slice 11 — Concours et Pokéathlon

Inscription, performance, juges, récompense, costume et accessoires.

<!--docx before="Slice 12 — Campagne complète"-->
**Concours** (inspirés des concours des générations 3, 4 et de leurs remakes, et du Poké-studio de Noir et Blanc)

- Étape 1 : vêtements et accessoires pour le dresseur et son Pokémon (dessin ou collage sur l'illustration, import d'image, ressources de la base), coupe de cheveux (coiffeuse-maquilleuse Élise). Les accessoires des Pokémon sont conservés et ajoutés à la fiche. Les photos des tenues se publient sur le réseau social (PtdR). On rencontre les concurrentes : Ingrid et Chaglam, Béatrice et Picassaut, Paula et Baudrive ; entre les deux étapes, la peintre Actale propose un portrait.
- Étape 2 : utiliser des capacités avec élégance pour impressionner les juges Geneviève, Penny, Severina et Kurt ; le dresseur peut participer. Au dôme de Commune Hiver, deux Pokémon font une attaque combinée. Les PNJ concourent aussi (notes de référence de `Mecaniques.docx`, costume + performance sur 10 : Ingrid 7 + 9, Béatrice 7 + 4, Paula 4 + 5, Rose 8 + 7).
- Participation (31/12) : sans limite, mais chaque récompense ne se gagne qu'une fois.
- Récompenses : Métropole Igone, Charme Ovale ; Commune Hiver, Charme Chroma à la première victoire, puis Charme Stabilité, puis Charme Exp. D'autres concours dans la métropole opposent d'autres coordinateurs (illustrations dans le dossier Drive). La Boîte à costumes permet ensuite de se déguiser n'importe où. Le titre Star donne un bonus en concours.
- Précisions (questionnaire 125) : la note du costume est donnée par le meneur seul (pas de proposition du site) ; la performance est une attaque combinée, notée une fois (proposition du site, validée par le meneur) ; titres Star (note du concours) et Athlète (score du Pokéathlon) : ×1,2 pour commencer, à régler par simulation ; participation du dresseur en V1 : bonus de mise en scène donné par le meneur (0 à +2), mini-jeu de rythme étudié plus tard.

**Pokéathlon**

- Football à 4 (2 contre 2) au Bourg Saint Fines-Herbes (slice 16).
- Côte Eau : épreuves inspirées du Pokéathlon de HeartGold et SoulSilver et des Jeux olympiques, dont le football à 12 (6 contre 6). En V1 : 4 épreuves simples sur le moteur S44, plus le football à 12 ; les autres épreuves viendront plus tard (questionnaire 158, 28/12).
- Commune Hiver : épreuves des Jeux olympiques d'hiver (ski, luge…). En V1, une seule épreuve, par exemple la luge sur le même moteur que la Patinoire du Hameau (questionnaire 158, 28/12).
- Le titre Athlète donne un bonus au Pokéathlon. Les épreuves utilisent le moteur commun S44.

**Tests supplémentaires**

- Score = costume + performance : les PNJ de référence obtiennent 16, 11, 9 et 15.
- À Commune Hiver, les victoires successives donnent Charme Chroma, puis Charme Stabilité, puis Charme Exp.
- Un accessoire de Pokémon reste sur la fiche après le concours.
- À Commune Hiver, la performance exige une attaque combinée de deux Pokémon.

<a id="s38-concours"></a>
#### S38 — Notation des concours

**Suggestion** : costume noté sur 10 par vote des autres joueurs et des juges PNJ ; performance sur 10 = adéquation de la capacité à la catégorie du concours (catégories officielles Sang-froid, Beauté, Grâce, Intelligence et Robustesse, attribuées à chaque capacité d'après son type et son effet), bonus d'enchaînement et d'attaque combinée. Chaque juge note un critère. Les accessoires sont des calques posés sur l'illustration, sans modifier l'image d'origine. **Réponse (25/12/2026) : Modifiée** : pas de catégorie pour commencer (à ajouter plus tard). Seuls les juges PNJ notent ; leurs notes sont proposées automatiquement, puis le meneur les modifie ou les valide.
<!--/docx-->

## Slice 12 — Campagne complète

Scénario, rivalités, badges, ligue, provinces débloquées, sauvegarde finale.

<!--docx before="Suggestions détaillées à valider"-->
**Compléments** (slice construite en dernier dans l'étage 4, une fois les slices 17 à 35 prêtes)

- Prologue 1 (niveau de départ 2) et prologue 2 (niveau 1). Dans le prologue 2, on récupère des Pokémon et des personnages pour former une équipe dont les caractéristiques changent le scénario.
- Campagne principale (à partir de « Début de l'histoire »), avec un scénario enfants et un scénario adultes dans le même univers : les actions des uns ont des répercussions sur les autres, souvent les adultes font des bêtises que les enfants réparent. Réponse du 24/12/2026 : c'est une simple indication, le meneur décide en jouant ; rien à coder.
- Drapeaux de scénario qui débloquent zones et gameplays : Groudon/Kyogre, Hoopa déchaîné ou relibéré, Loupblanc arrêté, Cité Les Viseurs atteinte, Hameau Diable visité, Sinnoh et Monde distorsion débloqués…
- Précisions (questionnaire 126, 27/12) : les drapeaux sont posés d'office par les actions suivies par le site, et le meneur peut en poser ou en retirer à la main. Titres : le site propose, le meneur attribue ; un personnage n'a qu'un titre, en recevoir un autre remplace l'ancien, donc le nouveau doit être plus mérité. Ligue : un événement aux Colonnes Lance lance les combats du Conseil 4 puis d'Athéna ; membres pas encore décidés (probablement Sherman ; au choix du dresseur Professeur Cerise ou Monsieur Framboisier ; Beladonis ou Cathy ; Rose ou Luther, avec une autre option si aucun rival n'est présent) ; ne pas se fier au nom « Conseil des 4 » du classeur Protagonistes, qui n'est qu'un nom de table ; soins entre les combats à décider par simulation. Sauvegarde finale : un Panthéon qui garde l'équipe et les fiches à la victoire finale, consultable ensuite.
- Arènes : le champion adapte son équipe au nombre de badges du challenger ; le nombre de Pokémon est fixé avant le combat ; avec 8 badges, on peut défier la Maîtresse de la Ligue.
- Combat de champion à plusieurs (questionnaire 144, 27/12) : duels un par un, éventuellement simultanés, chaque challenger affrontant sa propre copie du champion ; chaque copie prend l'équipe qui correspond aux badges de son challenger ; seul le vainqueur de son duel gagne le badge. Le challenger propose le nombre de Pokémon, le meneur le modifie ou le valide.
- Précisions (questionnaire 145, 27/12) : comme dans tout combat hors JcJ, le site propose les actions des copies du champion et le meneur les joue ; une case « Auto » fait jouer le site à sa place, et la décocher rend la main dès ce tour. Après une défaite, le meneur décide quand le challenger peut retenter. À la 1re arène, après une défaite, le site propose de donner quand même le badge et le meneur valide ; ce combat peut aussi être proposé par un rival (Rose ou Luther) et se jouer en JcJ. Objets du sac permis comme dans les autres combats.
- Précisions (questionnaire 146, 27/12) : en V1, quand un rival (Rose ou Luther) propose le combat de la 1re arène, il remplace le champion. Plus tard, peut-être : le joueur proposerait au rival d'affronter le champion à deux contre un en combat duo (le champion avec 2 Pokémon en même temps), à décider à ce moment-là. Pas de case « Auto » côté joueur en combat de champion ou de Ligue. Ligue (réponse déjà donnée, notée ici) : probablement le Conseil des 4 puis la Maîtresse, le meneur décide ; soins entre les combats : le meneur décide pour l'instant, à revoir par simulation.
- Ligue, défaite contre un membre du Conseil des 4 : le personnage reprend où il a perdu, les membres déjà battus le restent (02/01/2027).
- Branches des rivaux (questionnaire 147, 27/12) : voie décidée par un peu des trois (compteur d'interactions, drapeaux du scénario, choix du meneur), à affiner quand le codage aura avancé ; **V1 simple** : le meneur note la voie à la main. Évoli de Rose : par défaut proposé au joueur qui l'a le plus encouragée si la fonction est codée, mais probablement réglé à l'oral hors site ; puis l'équipe choisit par vote, et sans majorité le meneur tranche. Même règle pour les œufs.
- Titres (classes de dresseur) de `Mecaniques.docx`, appliqués par le code (§14) : Combattant, Éleveur, Infirmier, Collectionneur, Évolueur, Échangeur, Stratège, Chanceux, Pêcheur, Campeur, Cuisinier, Jardinier, Écolier, Pillard, Policier, Prof, Pokéfan, Surfer, Mineur, Pokémon Ranger, Dresseur Aérien, Arlequin, Dénicheur, Athlète, Star, Complice, Topdresseur, Champion d'arène, etc. Les titres marqués « ??? » restent à définir.

**Tests supplémentaires**

- Un champion affronté avec 3 badges utilise son équipe « 3 badges ».
- Débloquer Sinnoh rend visibles les formes « S » du Pokédex.
- Un drapeau commun aux scénarios enfants et adultes est lu par les deux.
- Chaque titre applique son effet (par exemple Collectionneur : bonus de capture).

## Slice 13 — Capstick avancé et Ranch

**Travail**

- Améliorations au fil de l'aventure, une par Centre Ranger (questionnaire 138, 27/12, d'après `Pokemon_idees.txt`) : R2 : +5 à la capture, contrôle temporaire, détection d'évolution, envoi au PC ; R5 : +10, sous l'eau, Pokémon à deux types ; R6 : laser pour les volants, analyse du taux de capture ; R8 : +15, capture à plusieurs (obligatoire pour les Légendaires), retour du PC vers l'équipe, plage bonus d150 au lieu de d120. Au niveau 1, le Capstick ne marche pas sur l'eau ni sur les Pokémon volants, et ne ramène pas un Pokémon du PC vers l'équipe. Ensuite : meilleur bonus de capture (+5 jusqu'à +20), plage bonus de rencontre (parfum de petites plantes, brindilles et cailloux qui attire certains types), amphibie, Pokémon volants, retrait du PC, matérialisation pour les échanges, amélioration finale (Légendaires).
- Pokémon capstické : +5 à la capture et actions hors combat (déplacer ou soulever des objets lourds, détruire un obstacle, transporter des personnages, nager).
- Appel à l'aide : si toute l'équipe est K.O., le Capstick envoie la géolocalisation aux Rangers.
- Lumière qui clignote quand un Pokémon peut évoluer (§15) ; numérisation au-delà de 6 Pokémon.
- Pokémon de soutien (Poké assist) selon l'équipe du joueur et ses capacités : **pas en V1** ; ce sera un Pokémon de l'équipe qui aide (questionnaire 152, 28/12).
- Précisions (questionnaire 127, 27/12) : le contrôle d'un Pokémon capstické prend fin à la première de ces trois choses : sortie de la zone, une action faite (hors combat ou combat), ou « Libérer » cliqué par le meneur. Ses actions hors combat sont proposées d'après ses capacités et ses mentions « Nageur » et « Volant » ; le meneur peut cocher ou décocher des actions possibles, puis valide. Appel à l'aide : le bouton prévient le meneur, qui décide de la suite.
- Ranch, précisions (questionnaire 152, 28/12) : récompense en PtdR selon le temps, puis un mini-jeu de traite donne du Lait Meumeu selon le nombre d'Écrémeuh rameutés ; limite de la partie (temps ou autre) à déterminer quand le mini-jeu sera fait.
- Ranch « rameuter le troupeau » : à Val Sahérienne (`Pokemon_idees.txt`, confirmé le 27/12) ; nouveau mode du Capture Styler, où l'on guide un troupeau vers une zone du terrain avec un Poké assist et le Capstick.

**Tests**

- Au niveau 1, le Capstick refuse un Pokémon volant et l'eau.
- Chaque amélioration débloque exactement sa capacité.
- Une équipe entièrement K.O. affiche le bouton d'appel à l'aide.
- Ranch : la partie est gagnée quand tout le troupeau est dans la zone cible.

## Slice 14 — Troc de baies (Sapereau et Excavarenne)

**Travail**

- Quand le Pokémon qui apparaît est Sapereau ou Excavarenne, même dans les hautes herbes, le combat ne se lance pas tout de suite : le Pokémon propose d'échanger un objet contre une Baie Nanab (« Nabab » dans `a_coder.pdf`).
- Les deux ont des Baies Oran, Fraive et Ceriz et des Petits Champignons ; seul Excavarenne a aussi 1 Baie Sitrus, 1 Baie Prine, 1 Double Extra, 1 Esquive Extra et 1 Épice bonus. Un objet échangé n'est plus disponible chez ce Pokémon ; un autre Sapereau ou Excavarenne rencontré a de nouveau tout son stock (réponse du 25/12/2026).
- Si le joueur refuse ou n'a pas de Baie Nanab, le Pokémon refuse et fuit : pas de combat (réponse du 25/12/2026).
- Précisions (questionnaire 148, 28/12) : autant d'échanges que le joueur a de Baies Nanab (les objets uniques restent uniques par Pokémon) ; c'est le joueur qui arrête le troc. Ensuite, le Pokémon reste tant qu'un joueur est dans la zone : on peut relancer le troc, l'affronter, le capturer ou le capsticker.

**Tests**

- Excavarenne ne propose sa Baie Prine qu'une fois ; elle disparaît de son offre après l'échange.
- Sapereau ne propose jamais d'Épice bonus.
- L'échange retire une Baie Nanab du sac et ajoute l'objet choisi.

## Slice 15 — Minage et fossiles

**Travail**

- À la Mine de rien (puis à Sinnoh), une fois par jour de jeu : avec une petite pioche et un gros marteau, casser un mur pour dévoiler des objets avant qu'il ne s'effondre (principe du minage des souterrains de Diamant, Perle et Platine).
- Rareté selon les PV restants du mur quand le joueur arrête de miner (à rapprocher du minage de Diamant/Perle une fois le mini-jeu codé) : 1 = Porygon ou Porygon2 chromatique ; 2 à 10 = objet d'évolution de Charbambin (Lance électrique, Armure enflammée, Casque kabuto, Shuriken sombres) ; 11 à 20 = fossile (Dôme, Nautile, Vieil Ambre, Racine, Griffe, Crâne, Armure, Plume, Plaque, Mâchoire, Nageoire, Oiseau, Aileron, Poisson, Dragon) ; 21 à 50 = pierre évolutive (les 18 objets de la colonne J) ; 51 à 60 = Morceau de Comète ; 61 à 70 = Maxi Pépite ; 71 à 80 = Pépite ; 81 à 90 = Morceau d'Étoile ; 91 à 100 = Os Rare ; partie perdue = Poussière d'Étoile.
- Revitalisation : on donne le fossile au laboratoire du musée et on attend une demi-journée. Le Pokémon est de Uneon s'il vient de la Mine de rien, officiel s'il vient de Sinnoh. Certains ont une petite chance d'être « mal ressuscités » ; Tyranocif de Uneon peut aussi y être ressuscité.
- Le titre Mineur connaît exactement les PV restants du mur.
- Précisions (questionnaire 128, 27/12) : une partie par personnage et par jour de jeu ; fossile « mal ressuscité » : 10 % ; revitalisation sans autre coût que le fossile lui-même, rendu au musée, et la demi-journée d'attente. Coups du mur en V1 (repris de `Scenario.docx`, confirmés le 27/12) : mur de 100 PV ; pioche 1d5 PV (un 5 compte pour 10) ; marteau 1d10 + 15 PV ; état de la roche décrit en texte après chaque coup (PV exacts pour le titre Mineur seulement) ; à 0 PV ou moins, le mur s'effondre.

**Tests**

- Une deuxième partie le même jour de jeu est refusée.
- Quand le mur s'effondre, les objets non dégagés sont perdus ; si rien n'a été dégagé, le joueur reçoit une Poussière d'Étoile.
- Un fossile de la Mine de rien donne la forme de Uneon ; la revitalisation dure 12 h de jeu.

<a id="s39-minage"></a>
#### S39 — Mécanique du minage

**Suggestion** : une grille de 13 × 10 cases, de 2 à 4 couches de roche par case, et 2 à 4 objets de tailles différentes cachés dessous. La pioche creuse 1 case et use peu le mur ; le marteau creuse une croix et l'use davantage ; une jauge de stabilité montre l'usure. Probabilité d'un fossile « mal ressuscité » : 10 %. Les visuels sont propres au projet. **Réponse (25/12/2026) : Modifiée** : la V1 suit le minage de `Scenario.docx` (PV et dés, [annexe I.1](#annexe-i1)) ; la V2 passe à la grille de cette suggestion, façon Diamant/Perle.

## Slice 16 — Football

**Travail**

- Mini-jeu de football avec un nombre maximal de Pokémon footballeurs variable : 2 contre 2 au Bourg Saint Fines-Herbes, 6 contre 6 au Pokéathlon de la Côte Eau.
- Vitesse, Attaque et Défense des Pokémon influencent le jeu ; les capacités servent d'actions spéciales.
- Précisions (questionnaire 129, 27/12) : chaque joueur aligne des Pokémon de son équipe ; un tour se résout quand tous ont choisi, sans limite de temps, et le meneur peut choisir pour un joueur ; le camp vainqueur gagne des PtdR (proposés par le site, validés par le meneur).
- Règle retenue (décision de l'utilisateur, 27/12, après simulations, voir I.7) : le « dé de la valeur ». Chaque camp lance un dé qui a autant de faces que sa valeur ; le plus haut gagne ; l'égalité va au camp qui défend (défenseur ou gardien).
- 2 contre 2 (Bourg Saint Fines-Herbes) : la règle de `Scenario.docx`, avec ce dé à la place des d20 et d50. Un gardien et un joueur de champ (buteur ou défenseur) par camp. Coup d'envoi au joueur de champ le plus rapide. Dribble : d(Vitesse) contre d(Vitesse) du défenseur ; raté, le défenseur prend le ballon. Tir : d(Puissance d'une capacité + Attaque, ou Attaque Spé selon la capacité) contre d(Puissance d'une capacité du gardien + Défense, ou Défense Spé selon la capacité du tireur). Après chaque tir, le ballon passe à l'autre camp. 2 buts gagnent. Pas de passe en 2 contre 2. Perdants : pas de perte de PtdR ; tous les Pokémon gagnent de l'expérience (au plus un niveau par jour) ; des PNJ peuvent prêter leurs Pokémon.
- 6 contre 6 (Pokéathlon de la Côte Eau) : le jeu à trois lignes. Chaque camp a un gardien et 5 joueurs répartis en Défense, Milieu et Attaque, au moins un par ligne (par exemple 2-2-1). Chaque ligne fait face à la ligne opposée : l'Attaque d'un camp contre la Défense de l'autre, Milieu contre Milieu.
- 6 contre 6, un tour : le camp qui a le ballon choisit le porteur dans la ligne du ballon et son action, dribble (d(Vitesse) contre d(Vitesse)) ou passe (d(Attaque Spé) contre d(Défense Spé)) ; en même temps, l'autre camp choisit qui intervient dans la ligne d'en face. Réussite : le ballon avance d'une ligne ; depuis l'Attaque, c'est le tir contre le gardien, comme en 2 contre 2. Échec : le vainqueur du duel prend le ballon dans sa ligne.
- 6 contre 6, remises en jeu et durée : après un but, le camp qui l'a encaissé engage au Milieu ; après un arrêt, le camp du gardien relance depuis sa Défense. 2 mi-temps de 16 tours, puis 5 tirs au but chacun et mort subite en cas d'égalité. Coup d'envoi du match (proposition, comme dans les simulations) : au camp qui a le Pokémon le plus rapide au Milieu.
- Titre Athlète au football (décision de l'utilisateur, 27/12) : ×1,2 sur les statistiques du premier Pokémon que le personnage aligne dans le match, ×1,1 sur ses Pokémon suivants.
- Un seul moteur : le 2 contre 2 est le même jeu avec une seule ligne ; un 4 contre 4 aurait trois lignes d'un joueur.
- Multiplicateur de type (décision de l'utilisateur, 27/12) : ×1,5 sur le tir et sur l'arrêt du gardien, rien sur les dribbles et les passes. Le tireur choisit une de ses capacités contre les types du gardien, le gardien une des siennes contre les types du tireur ; la valeur lancée (Puissance + statistique) est multipliée par 1,5 si la capacité est super efficace et par 2,25 en double faiblesse, divisée par 1,5 si elle est peu efficace et par 2,25 en double résistance ou en cas d'immunité (quel que soit le second type). Le site réutilise `typeMultiplierAgainst` (type Divin compris). Aussi aux tirs au but.

**Tests**

- Les équipes de 1 contre 1 à 6 contre 6 sont jouables.
- Un but est compté une seule fois et affiché aux deux camps.
- Un match rejoué avec la même graine et les mêmes actions donne le même score.
- Dé de la valeur : un Pokémon deux fois plus rapide gagne environ 3 dribbles sur 4, à tout niveau ; une égalité va au camp qui défend.
- 6 contre 6 : le match dure 2 × 16 tours ; à égalité, 5 tirs au but chacun puis mort subite ; après un but, le camp qui l'a encaissé engage au Milieu ; après un arrêt, le camp du gardien relance depuis sa Défense.

<a id="s40-football"></a>
#### S40 — Football au tour par tour simultané

**Suggestion** : terrain en grille vu de dessus. Toutes les 5 secondes, chaque joueur choisit l'action de son Pokémon (se déplacer, passer, tirer, tacler, capacité spéciale une fois par mi-temps), puis tout se résout en même temps. Ce format supporte la latence du réseau et colle au jeu de rôle ; l'ordinateur contrôle les Pokémon sans joueur. **Réponse (24/12/2026)** : on commence en tour par tour, le gameplay pourra évoluer ensuite. **Mise à jour (27/12/2026)** : la grille et le choix toutes les 5 secondes sont remplacés par le jeu à trois lignes de la slice 16, et un tour se résout quand tous ont choisi (questionnaire 129).

## Slice 17 — Apparitions massives

**Travail**

- Actives tant que Hoopa est déchaîné, puis de nouveau quand il est relibéré (slice 31) ; elles cessent à la fin du jeu, après l'arrestation de Loupblanc.
- Chaque jour de jeu, tirage d'une espèce (dé dont le nombre de faces = nombre de Pokémon). On relance si le tirage donne une forme spéciale, ou un Légendaire, Fabuleux, Paradoxe ou Ultra-Chimère encore impossible à capturer. Le lieu doit être accessible pendant la session (bientôt découvert, ou atteignable en volant), si possible un habitat naturel du Pokémon. Si les joueurs possèdent Hoopa, ils choisissent l'espèce. Le meneur peut modifier le tirage.
- Notification quotidienne sur le réseau social pour les abonnés.
- Chaque table a ses propres apparitions massives (réponse à la question 9).
- Pokémon unique ou très rare : un seul exemplaire. Sinon, en entrant dans la zone, 4 exemplaires et 1 Pokémon tiré parmi tous ceux du jeu attaquent ; si l'on fouille les hautes herbes, une dernière vague de 4 + 1 (différent du premier) ; puis la zone redevient normale.
- Chromaticité améliorée pour ces 10 Pokémon (question 1).
- Précisions (questionnaire 131, 27/12) : une vague se joue en combat de horde, les 5 Pokémon sauvages en même temps contre l'équipe active ; les vagues sont partagées par la table : le premier personnage qui entre dans la zone les déclenche, et ceux qui sont présents peuvent combattre ensemble.
- Précisions (02/01/2027) : une Ball se lance à tout moment, sur n'importe lequel des Pokémon de la vague. Niveau : le plus haut entre le niveau de la zone et un peu en dessous du niveau moyen de la table (5 niveaux, choisis par simulation). Un Légendaire est unique : il ne vient que comme cinquième Pokémon, différent des autres, une fois le Capstick au dernier niveau ; jamais comme espèce du jour, même choisie par le meneur ou par Hoopa. Vague fuie ou perdue : elle attend, avec les Pokémon restants, jusqu'à la fin du jour de jeu, puis elle est perdue.

**Tests**

- Une forme spéciale tirée est relancée ; sur une simulation, chaque espèce a la même probabilité.
- Exactement 4 + 1 Pokémon à l'entrée, 4 + 1 après la fouille, puis les rencontres habituelles.
- Une espèce unique n'apparaît qu'en un exemplaire.
- Quand les joueurs possèdent Hoopa, le choix leur est proposé.

## Slice 18 — Téracristallisation et Méga-évolution

**Travail**

- Bracelet Téra-Méga : une seule utilisation par combat, Téracristallisation ou Méga-évolution, car il doit se recharger. Le Bracelet Téracristal est reçu au Regroupement Chantier et devient Téra-Méga à Val Sahérienne (02/01/2027).
- Téracristallisation : tout Pokémon prend, le temps d'un combat, le type du badge inséré. Piment = Plante, Eau ou Feu ; Fossile = Roche ; Mineur = Acier ; Boue = Sol ; Poing = Combat ; Draconique = Dragon ; Valkyrie = Vol ; Pixie = Fée ; Kunai = Poison ; Cinéma = Ténèbres ; Papillon = Insecte ; Diadème = Glace ; Microphone = Électrique ; Masque = Spectre ou Normal ; Pensées = Psy. Un badge prêté pour fabriquer un Leurre reste utilisable en combat (02/01/2027).
- Méga-évolution : +100 points de BST (§16), changement possible de type et d'illustration.
- Les titres Héritier de la Méga-Évolution et Téracristalliseur ajoutent leurs bonus.
- Précisions (questionnaire 131, 27/12) : le Bracelet suffit pour méga-évoluer, sans Méga-Gemme, et tout Pokémon peut méga-évoluer, même sans ligne Méga au Pokédex : il garde alors son illustration, et ses BST gagnent 100 points répartis au prorata de ses BST actuels. Si un Pokémon a une illustration Méga ou Gigamax mais pas l'autre, elle sert pour les deux. Téracristallisation : le STAB (×1,25) s'applique aux capacités du type Téra, même si le Pokémon n'avait pas ce type ; sans cumul s'il l'avait déjà.

**Tests**

- Après une Téracristallisation, la Méga-évolution est refusée dans le même combat, et inversement ; les deux redeviennent possibles au combat suivant.
- Le Badge Piment propose trois types, le Badge Masque deux.
- Une Méga sans ligne au Pokédex répartit exactement +100 au prorata des BST.
- En fin de combat, type et statistiques d'origine sont rétablis.
- Un Pokémon sans ligne Méga méga-évolue avec le Bracelet seul : même illustration, BST + 100 au prorata.
- Un Pokémon téracristallisé reçoit ×1,25 sur ses capacités du type Téra, jamais ×1,25 × 1,25.

## Slice 19 — Centre Ranger, œufs et éclosion

**Travail** (détail en §15 et S26)

- Le PC devient le Centre Ranger quand le personnage reçoit le Capstick (31/12) : même fonctionnement, sans limite de Pokémon, avec des fonctions en plus. Tous les Pokémon qui s'y trouvent gagnent des niveaux, plus vite pour ceux en mission.
- Missions (31/12, comme au PC de Pokémon Épée et Bouclier) : le site propose quelques missions par jour de jeu (durée, nombre de places, type recherché) ; le joueur choisit qui il envoie. Elles rapportent des PtdR, davantage avec des Pokémon du bon type, et parfois un objet ; le Centre ne coûte rien. Le dresseur peut reprendre un Pokémon avant la fin : il perd la récompense, et la mission continue avec les autres, ou s'arrête s'il était seul (02/01/2027).
- Missions des protagonistes avec les Pokémon d'autres Rangers (la plupart des Rangers ont peu de Pokémon, puisqu'ils les capstickent).
- Œufs selon les groupes d'œufs, entre Pokémon des joueurs de la table (le Centre Ranger fonctionne par table depuis le 25/12/2026) ; jamais pour les Légendaires. Le meneur choisit l'espèce de l'œuf parmi tous les parents compatibles, et le groupe décide à quel joueur de la table il revient (réponse du 25/12/2026). La durée d'éclosion peut être ajustée par le meneur.
- Précisions (questionnaire 132, 27/12) : la durée d'éclosion dépend de l'espèce (cycles officiels convertis en jours de jeu), et certains talents d'un Pokémon de l'équipe l'accélèrent, comme dans les jeux (Corps Ardent, Armumagma…). Un œuf ne prend pas de place dans l'équipe : il est dans le sac.

**Tests**

- Recevoir le Capstick change le PC en Centre Ranger sans déplacer ni perdre un Pokémon.
- À équipe égale, une mission avec des Pokémon du type recherché rapporte plus de PtdR.
- Aucun œuf entre deux groupes d'œufs incompatibles, ni avec un Légendaire.
- L'œuf éclot après la durée prévue ; le Pokémon né est au niveau 1 et fait son d1000 de chromaticité.

## Slice 20 — Quiz

**Travail**

- Quiz sur le monde Pokémon, avec en priorité des questions sur Uneon et ses Pokémon ; ils rapportent des PtdR.
- Précision (questionnaire 132, 27/12) : une bonne réponse rapporte 5, 10 ou 20 PtdR selon la difficulté (facile, moyenne, difficile).

**Tests**

- Chaque question a exactement une bonne réponse.
- Tant que Sinnoh n'est pas débloqué, aucune question ne porte sur ses formes.
- Les PtdR gagnés par jour de jeu sont plafonnés.

<a id="s41-quiz"></a>
#### S41 — Questions générées depuis les données

**Suggestion** : générer automatiquement des questions à partir du Pokédex (type, talent, zone, évolution, silhouette à reconnaître), avec 3 mauvaises réponses du même genre, et y ajouter les questions écrites par le meneur. Trois niveaux de difficulté ; au plus 10 questions rémunérées par jour de jeu. **Réponse (25/12/2026) : Validée.**

## Slice 21 — Casino et arcades

**Travail**

- Mini-jeux inspirés des casinos et des bornes d'arcade, surtout celles des jeux Pokémon, qui rapportent des jetons, une monnaie distincte des PtdR.
- Jeux en V1 (31/12) : machine à sous, « plus ou moins », grille de cases à retourner, plus roulette et dés, blackjack et course de Pokémon (mise sur un Pokémon ; Vitesse + Attaque ou Attaque Spé + dé, d'après `Scenario.docx`).
- Vendre un Pokémon au Casino (31/12) : contre des jetons, au quart du prix auquel le Casino le vendrait ; c'est le moyen de retrouver des jetons. Le Pokémon vendu devient empruntable au Repère φ2 (slice 26), par les personnages de la même table seulement, à partir d'un rang de la Team d'autant plus haut que le Pokémon est fort (01/01/2027 ; seuils : slice 26). Les objets ne s'y vendent pas.
- Prix uniquement au Casino, sans vente d'objets (onglet 🎰Casino : objets au-dessus de la ligne de Motisma, Pokémon en dessous) ; prix des Pokémon à fixer par simulation.
- Le repaire caché de la Team des Teams est dans le Casino (slice 26).
- Précision (questionnaire 132, 27/12) : les premiers jetons sont donnés au guichet du Casino, la première fois qu'on lui parle ; leur nombre sera fixé par simulation, une fois les jeux du Casino décidés.

**Tests**

- Aucune vente d'objet n'est possible au Casino.
- Un Pokémon vendu rapporte le quart de son prix au Casino et apparaît dans les Pokémon empruntables du Repère φ2.
- Les jetons ne se convertissent pas en PtdR.
- Sur une simulation, chaque jeu rend en moyenne moins de jetons qu'il n'en coûte.

<a id="s42-casino"></a>
#### S42 — Jetons et jeux du Casino

**Suggestion** : jetons achetables avec des PtdR à un taux fixe (1 PtdR = 1 jeton), jamais reconvertibles. Trois jeux originaux pour commencer : machine à sous avec les emojis de l'onglet 🎰Casino, « plus ou moins » sur les BST des cartes Pokémon, et une grille de cases à retourner. Prix d'un Pokémon = fonction de ses BST et de sa rareté, réglée par simulation. Tirages faits par le serveur (S17). **Réponse (25/12/2026) : Modifiée** : validée, mais la V1 n'a aucune conversion entre PtdR et jetons, dans un sens comme dans l'autre (proposition : jetons donnés par le meneur ou gagnés au casino, à confirmer).

## Slice 22 — Tour de combat

**Travail**

- Lieu de combats spéciaux et difficiles, inspiré des Zones de Combat des jeux officiels ; réutilise le moteur de combat (S16).
- On monte seul ou à deux, en combats duo (31/12) ; plusieurs séries peuvent avancer en même temps à la table.
- Précision (questionnaire 132, 27/12) : une série gagnée rapporte des PtdR, croissants à chaque série consécutive, plus un objet rare tiré d'une liste (Pierres, Charmes…), validé par le meneur.
- Précision (questionnaire 134, 27/12) : pour l'instant, récompense par étage (petit gain de PtdR) et par série (PtdR croissants et objet rare) ; des simulations départageront plus tard les deux formules.

**Tests**

- Le niveau ramené pour la série ne modifie pas les Pokémon de l'équipe après la sortie.
- Une série abandonnée ne donne pas la récompense de série ; les étages déjà franchis restent payés.
- Les adversaires d'une série sont reproductibles avec la même graine.

<a id="s43-tour-combat"></a>
#### S43 — Format de la Tour de combat

**Suggestion** : séries de 7 combats contre des dresseurs PNJ générés depuis le Pokédex, tous les Pokémon ramenés au niveau 50, sans soin entre les combats, récompense en PtdR et en objets rares à chaque série gagnée. D'autres variantes (pyramide, usine de location) viendront plus tard. **Réponse (25/12/2026) : Modifiée** : format validé, plus les règles spéciales de `Pokemon_idees.txt` comme variantes choisies par le meneur ([annexe I.2](#annexe-i2)). Dans un premier temps, les niveaux des Pokémon ne sont pas modifiés (pas de passage au niveau 50).

## Slice 23 — Braquage du musée

**Travail**

- Les personnages aident à braquer le musée ou à le protéger, dans une scène d'infiltration ou de course-poursuite.
- Braquer est un méfait (perte de PtdR) ; protéger rapporte des PtdR. Le résultat pose un drapeau de scénario.
- Alerte (31/12) : un braqueur repéré par un garde ou par un joueur du camp d'en face est poursuivi ; il doit sortir avec le butin ; rattrapé, un combat de dresseur décide de la suite.
- Précision (questionnaire 133, 27/12) : le site propose les PtdR perdus ou gagnés selon le résultat, le meneur valide.

**Tests**

- Être vu par un garde déclenche l'alerte et la poursuite ; être rattrapé lance un combat de dresseur.
- Protéger rapporte des PtdR, braquer en retire.

<a id="s44-moteur-action"></a>
#### S44 — Moteur commun des mini-jeux d'action

**Suggestion** : un seul moteur 2D vu de dessus, partagé avec les cartes de zone (S18) : boucle à pas fixe, collisions, caméra, contrôles clavier, souris et tactile, personnage ou Pokémon contrôlable, ennemis qui suivent un chemin ou un cône de vision. Le braquage, le train, le désert, le vol, les lanternes, la plongée, le donjon, le Pokéathlon et le Tower Defense ne codent que leurs règles. La simulation est séparée du dessin, ce qui permet de tester chaque mini-jeu sans affichage. **Réponse (25/12/2026) : Validée.**

## Slice 24 — Course-poursuite en train

**Travail**

- Traverser un train en mouvement par l'intérieur et par le toit pour rattraper un sbire qui s'enfuit (précision de l'utilisateur, 27/12 : ce sont les joueurs qui poursuivent le sbire ; les Pokémon sauvages courent à côté du train, ils ne poursuivent personne).
- Les joueurs peuvent chevaucher leurs Pokémon chevauchables pour aller plus vite : une liste à établir, où les Pokémon volants qui portent sans difficulté figurent d'office. Ils peuvent aussi capsticker un Pokémon sauvage qui court à côté du train pour le chevaucher.
- Le sbire peut lui aussi chevaucher ses Pokémon, et en envoyer pour dresser des obstacles ; les joueurs utilisent leurs Pokémon ou des Pokémon capstickés pour briser ou franchir ces obstacles.
- Précisions (questionnaire 150, 28/12) : tous les joueurs sont ensemble dans la même scène, et le premier qui touche le sbire réussit pour tous. Rattrapé, le sbire est affronté en combat de dresseur. S'il n'est pas rattrapé à temps, il s'échappe et le scénario continue autrement.

**Tests**

- Tomber du toit ramène au début du wagon.
- Un Pokémon sauvage capstické à côté du train peut être chevauché.
- Un obstacle envoyé par le sbire bloque la progression jusqu'à ce qu'un Pokémon le brise ou le fasse franchir.
- Rattraper le sbire lance un combat de dresseur contre lui.
- Si personne ne le rattrape, il s'échappe.

## Slice 25 — Chaleur du désert

**Travail**

- Au Désert aux ions, une jauge de soif se gère avec les capacités Eau et les cactus rencontrés.
- Emprunter un Lokhlass mâle de Uneon ralentit la jauge. Il est prêté à Val Sahérienne, au début du désert, suit une route fixe et se rend au Centre Ranger de la fin du désert (Route 6), comme dans `Pokemon_idees.txt` (questionnaire 134, 27/12). Pour aller au Volcan Fer, il faut le quitter : il continue d'avancer sur sa route ; si les joueurs ne sont pas restés trop longtemps dans le volcan, ils le retrouvent plus loin dans la zone. Proposition : il avance au même rythme qu'avec les joueurs ; arrivé au Centre Ranger, il y est rendu.
- Une jauge pleine n'a pas d'effet automatique : le meneur décide de la conséquence (réponse du 25/12/2026).
- Précision (questionnaire 133, 27/12) : la soif monte selon la distance parcourue dans la zone.
- Précision (questionnaire 149, 28/12) : une jauge de soif par personnage.

**Tests**

- Une capacité Eau fait baisser la soif.
- Sur le Lokhlass, la jauge monte moins vite.
- Pendant que les joueurs sont au Volcan Fer, le Lokhlass continue sa route ; après un long séjour, il est déjà rendu au Centre Ranger de la Route 6.

## Slice 26 — Team des Teams et Métamorph de Uneon

**Travail**

- Rejoindre la Team des Teams est un choix. Il faut faire des missions déguisé pour monter en rang, ce qui fait perdre des PtdR et lance la police aux trousses du joueur (titre Policier pour l'autre camp). Montée en rang : selon le scénario, par des missions précises (questionnaire 133, 27/12). Un personnage peut quitter la Team quand il veut : il perd son rang et rend ses emprunts. La police est jouée par le meneur seul en V1, rien d'automatique (questionnaire 158, 28/12).
- Un Pokémon vendu au Casino par un joueur devient empruntable ici (31/12), pour la même table. Rang : celui des listes ci-dessous si l'espèce y figure ; sinon selon le total de ses statistiques de base : jusqu'à 360, rang 1 ; jusqu'à 490, rang 2 ; jusqu'à 545, rang 3 ; au-delà, rang Max (02/01/2027).
- L'appartenance à la Team n'est visible que du meneur, du joueur et des autres membres de la Team (02/01/2027).
- Accès au repaire caché du Casino et emprunt gratuit de Pokémon au Repère φ2 selon le rang : listes « Empruntable Nv 1 », « Nv 2 », « Nv 3 » et « Nv Max » de `a_coder.pdf`, plus Mew de Uneon pour un scénario précis (extraites en données, annexe G). Le Pokémon emprunté est rendu quand le joueur le rend ; autant d'emprunts que souhaité ; le meneur peut demander de rendre chaque Pokémon (réponse déjà donnée, la proposition « rendu à la fin de la mission » est abandonnée).
- Dès le rang 2 : Métamorph de Uneon vole le Pokémon adverse en le paralysant, comme un symbiote. L'hybride garde un des types du Pokémon parasité, plus le type Poison si ce n'est pas déjà son seul type ; le possesseur du Métamorph le contrôle. Certains hybrides ont déjà une illustration et des types dans le dossier Drive ; ils ne sont pas recherchables dans le Pokédex, mais restent scannables tant qu'ils sont visibles. Le parasitage fait aussi perdre des PtdR. Précisions (31/12) : il réussit dès que la capacité touche ; le joueur relâche le Pokémon parasité quand il veut, ce qui rend au Métamorph sa forme de base ; il peut parasiter autant de fois qu'il veut, tant qu'il est en forme de base.

**Tests**

- Un membre de rang 2 peut emprunter dans les listes Nv 1 et Nv 2, pas dans Nv 3.
- Un Pokémon parasité Poison pur donne un hybride Poison pur.
- Un Métamorph déjà hybride ne peut pas parasiter ; après avoir relâché le Pokémon, il le peut de nouveau.
- L'hybride n'apparaît pas dans la recherche du Pokédex mais se scanne.
- Chaque mission et chaque parasitage retirent des PtdR.

## Slice 27 — Création de ville au Hameau de lait

**Travail**

- Ville vide, accessible depuis le Canal Terre après le combat entre Groudon et Kyogre, sur une terre nouvelle créée par ce combat ; la Côte Eau reste une ville à part, avec son arène (questionnaire 135, 27/12). Des investisseurs (joueurs et PNJ) proposent des lieux et y investissent des PtdR. Plus l'investissement est important, plus la construction est courte (elle reste plutôt longue) et plus le lieu choisi par le plus gros investisseur a de chances d'être construit. Le classement des investisseurs est consultable.
- PtdR investis sur un lieu qui n'est pas tiré : gardés sur ce lieu pour le tirage suivant (02/01/2027).
- Chantiers en même temps (31/12) : un seul au départ, puis un de plus tous les 3 travailleurs recrutés.
- On recrute aussi des travailleurs humains et Pokémon au fil du jeu, et l'on peut aider soi-même (comme dans Zelda: Breath of the Wild).
- Lieux possibles : Musée (et laboratoire), Arène, Centre Pokémon (et magasin), Dôme de concours, Zone de combat d'après-jeu, Réserve ou Centre Ranger, Réserve naturelle ou Parc Safari (tous les Pokémon de l'île, qu'on ne peut pas attaquer et qui peuvent fuir), bâtiment d'épuration de l'eau (plongée, trésors). On nomme la ville.
- Chaque lieu construit ajoute des bâtiments et des zones d'apparition thématiques (hautes herbes, visibles, dans l'eau), avec le bonus de chromaticité des apparitions massives : Sol/Plage, Normal/Ferme, Combat/Dojo, Insecte/Jardin, Poison/Décharge, Roche/Carrière, Électrique/Salle d'arcade, Vol/Cabanes à oiseaux, Psy/École, Plante/Potager, Acier/Usine, Feu/Désert près d'Onsen, Ténèbres/Prison, Spectre/Cimetière, Glace/Patinoire, Eau/Rivière, Fée/Temple. Partout : Latias et Latios de Uneon ; de jour ou de nuit : Mordudor de Uneon ; toutes les zones construites : Jirachi de rêve ou de cauchemar. Listes extraites en données (annexe G).
- Les lieux comptent comme des zones (questionnaire 135, 27/12) : on y investit de la même façon, et ils comptent pour Jirachi (8 lieux et 17 zones thématiques, soit 25 zones).
- Effets des zones (questionnaire 135, 27/12 ; quantités à fixer par simulation, chaque effet quotidien une fois par jour de jeu et par personnage) : Dojo (Combat) : montée de niveau, au plus un niveau par jour et par Pokémon, comme le football ; Potager (Plante) : emplacements de plantation de baies ; Décharge (Poison) : objets au sol tirés dans les Drops ; Centre Ranger : expérience pour les Pokémon hors équipe ; Prison (Ténèbres) : note au meneur, qui joue l'interrogatoire des membres des Teams ; Plage (Sol) : fouiller le sable, un objet par jour ; Ferme (Normal) : un œuf d'un Pokémon tiré parmi tous les Pokémon sauvages accessibles au Hameau selon ce qui est construit (proposition : un œuf par jour de jeu pour la table), et du Lait Meumeu à acheter ; Jardin (Insecte) : un Miel par jour ; Carrière (Roche) : minage, une fois par jour ; Salle d'arcade (Électrique) : jeux du Casino avec jetons ; Cabanes à oiseaux (Vol) : parcours aérien avec le moteur du vol (slice 29), anneaux à traverser et Pokémon volants à éviter ou à affronter en combat aérien, chronométré, PtdR selon le temps, une fois par jour ; École (Psy) : leçons sur les règles avancées (combats doubles, aériens et marins, Méga, Téra, Dynamax), PtdR à la première leçon de chaque sujet, quiz, et attaques « à volonté » du titre Écolier comme dans les autres écoles ; Usine (Acier) : bricolage moins cher ; Sources thermales (Feu) : couveuse (un œuf déposé éclot deux fois plus vite) et bain revigorant (une fois par jour, le Pokémon commence son prochain combat avec +1 en Vitesse et sans statut) ; Cimetière (Spectre) : vaut le Cimetière Rance pour les évolutions (Osselait, Charbambin), variante du Tower Defense à voir ; Patinoire (Glace) : épreuve de glisse qui rapporte des PtdR ; Rivière (Eau) : pêche ; Temple (Fée) : purification (retire Malédiction, Amour et Confusion, et protège de la Malédiction pendant un jour) et bénédiction (une fois par jour, +5 à la capture jusqu'à la fin du jour de jeu). Les autres lieux gardent leur rôle (Musée, Arène, Centre Pokémon, Dôme, Zone de combat, Parc Safari, épuration de l'eau).
- Magasin du Centre Pokémon du Hameau (questionnaire 135) : chaque zone thématique construite ajoute les CT de son type.
- Parc Safari (questionnaire 135) : Safari Balls reçues à l'entrée (payantes en PtdR), appâts (moins de fuite, capture plus dure), cailloux (capture plus facile, plus de fuite) et d'autres objets à proposer ; le Capstick donne un bonus de capture. Valeurs à fixer par simulation.

**Tests**

- Plus d'investissement raccourcit la construction, sans descendre sous un minimum.
- Sur une simulation, le lieu construit suit la part d'investissement de chaque proposition.
- Un lieu construit ajoute ses rencontres à la ville.
- Jirachi n'apparaît que lorsque toutes les zones, lieux compris, sont construites.
- La Ferme ne donne que des œufs de Pokémon sauvages accessibles au Hameau d'après les zones construites.
- Un œuf déposé aux Sources thermales éclot deux fois plus vite.
- Au magasin du Centre Pokémon du Hameau, construire la zone Feu ajoute les CT Feu.

<a id="s45-hameau"></a>
#### S45 — Règles d'investissement

**Suggestion** : durée = durée de base / (1 + PtdR investis / seuil), avec un plancher ; chaque proposition a une chance proportionnelle à ses PtdR ; chaque travailleur recruté réduit la durée de 5 % ; les PNJ investissent un peu à chaque jour de jeu. Le Hameau est propre à chaque table (réponse à la question 9). **Réponse (25/12/2026) : Validée.**

## Slice 28 — Plongée et Bateau fantôme

**Travail**

- Pendant le surf, plonger pour récupérer des trésors, avec des combats contre les Pokémon « Dans l'eau » de la zone. Un Pokémon en Plongée n'est ni ciblable ni scannable. Le titre Surfer réduit le malus du Pokémon qui porte le dresseur (valeurs au §8).
- Précisions (questionnaire 149, 28/12) : en V1, les trésors de plongée sont d'abord tirés au hasard à chaque plongée, puis trouvés par un mini-jeu sur le principe de la pêche ; en V2, un mini-jeu d'exploration. Une jauge d'air limite le temps sous l'eau (vide : remontée forcée ; durée à fixer par simulation). Le Bateau fantôme réapparaît avec une chance à chaque passage, ou quand le meneur le décide, et il est forcément visible si une horde s'y trouve.
- Bateau fantôme : depuis le Canal Terre, à la première visite, en s'éloignant du chemin habituel (en descendant du Tropius femelle de Uneon prêté). Il disparaît quand on le quitte et réapparaît parfois. Trésors tirés au hasard parmi la liste de `a_coder.pdf` (Balls, soins, objets tenus, trésors, Leurres des 18 types), avec une rareté à peu près proportionnelle au prix, sauf les étoiles, comètes et leurres, plus rares que leur prix ne l'indique.
- Épave Enture (détour D2, niveau 60, d'après `Pokemon_idees.txt`, questionnaire 135, 27/12) : aventure avec des pirates qui se révèlent être des fantômes ; boss Mosamort niveau 60 ; en cas de réussite, ils révèlent leur trésor caché, des pépites vendues ×1,5 au musée (comme les fossiles) ; passages réservés selon la taille et les mentions Nageur ou Volant (les petits se faufilent, d'autres volent ou nagent), validés par le meneur.

**Tests**

- Sur une simulation, les trésors chers sortent moins souvent que les autres.
- Les morceaux d'étoile, de comète et les Leurres sont plus rares que des objets de même prix.
- Le Bateau fantôme est garanti à la première visite seulement.
- Une pépite de l'Épave vendue au musée rapporte 1,5 fois son prix.

## Slice 29 — Vol vers une zone visitée et combats aériens

**Travail**

- Depuis le menu d'équipe ou la carte de la région, voler sur un Pokémon « Volant » vers une zone déjà visitée.
- Mini-jeu : on se déplace dans le ciel et l'on évite (ou percute) les Pokémon volants visibles des zones de départ, d'arrivée et du trajet ; une collision déclenche un combat aérien.
- Combat aérien : seuls les Pokémon « Volant » y participent ; le Pokémon qui porte le dresseur a un malus s'il combat (valeurs au §8) ; la topologie et les obstacles de la zone comptent. Le titre Dresseur Aérien réduit ce malus.
- Une attaque dans le dos (vol, plongée ou terrain) est une attaque préemptive qui ouvre le combat (§6).
- En V1, la table reste ensemble dans une seule zone (31/12) : on vole donc en groupe. Plus tard, le groupe pourra se séparer si le meneur le permet.
- Précisions (questionnaire 148, 28/12) : il faut un Pokémon « Volant » (pas « Vole difficilement ») par personnage, sauf si le meneur accepte de faire voler le groupe. Chaque joueur joue sa partie du mini-jeu ; ceux acceptés sans Pokémon volant regardent sans jouer (les faire aider : à voir en V2).

**Tests**

- Un Pokémon qui n'est pas « Volant » ne peut pas entrer dans un combat aérien.
- Une zone non visitée n'est pas proposée comme destination.
- Toucher un Pokémon dans le dos lui fait subir l'attaque préemptive.

## Slice 30 — Festival de lanternes

**Travail**

- Allumer le feu de la lanterne pour qu'elle décolle sans exploser, la diriger par un fil comme un cerf-volant pour éviter les Pokémon volants visibles de la zone ; la partie est gagnée à une certaine hauteur.
- Toutes les phases de `Pokemon_idees.txt` (questionnaire 136, 27/12) : après la montée, on attrape une lanterne au lasso, en lançant la ficelle autour d'un objet qui bouge (comme le palet du jeu Klask) ; la lanterne attrapée devient un cerf-volant offert à un enfant, contre des PtdR.

**Tests**

- Une flamme au-dessus du seuil fait exploser la lanterne.
- Une collision avec un Pokémon volant fait perdre de la hauteur.
- Atteindre la hauteur cible lance la phase du lasso.
- Une lanterne attrapée au lasso donne un cerf-volant et des PtdR.

<a id="s46-lanternes"></a>
#### S46 — Idées pour enrichir les lanternes

**Suggestion** :

- Un vent changeant, rendu visible par des particules.
- Un Pokémon Feu de l'équipe règle la flamme : trop chaud, la lanterne explose ; trop froid, elle redescend.
- Des anneaux de lumière à traverser rapportent des PtdR.
- En mode coopératif, les lanternes des joueurs forment une constellation sans se percuter.
- Une photo finale se publie sur le réseau social.
- Certains Pokémon volants sont attirés par la lumière.

**Réponse (25/12/2026) : Validée** : toutes les idées sont gardées, plus une : un Pokémon Vol de l'équipe crée des courants d'air qui déplacent les lanternes horizontalement.

## Slice 31 — Temple des Zarbi, Monde Distorsion et combat final

**Travail**

- Des indices écrits en Zarbi demandent de faire méga-évoluer un Xatu de Uneon dans un temple du Désert aux ions (seule condition pour l'instant, d'autres pourront s'ajouter plus tard, questionnaire 136), ce qui débloque l'évolution de Zarbi. Après le jeu, Hoopa et son Vase Scellé s'y trouvent : l'affronter et tenter de le capturer relance les apparitions massives.
- Monde Distorsion : plateformes volantes, parfois retournées à 90° ; les évolutions de Zarbi et les Pokémon capturés ou capstickés aident à le traverser (nager, voler, briser des obstacles).
- Combat final contre Giratina-Éthernatos : Arceus prend sa forme divine. Le protagoniste mène et coordonne le combat en rassemblant 18 Pokémon des 18 types pour renforcer les attaques d'Arceus (ses plaques) ; les personnes présentes peuvent prêter leurs Pokémon. Il faut combattre des Ultra-Chimères en progressant.
- Table de rencontres « Monde Distorsion » (niveau 90, questionnaire 136, 27/12) : les 37 Pokémon « distordus » de `Pokemon_idees.txt` (Créhelf, Créfollet, Créfadet, Giratina affaibli, Cresselia, Ultra-Chimères, Paradoxes), importée comme les autres et modifiable par le meneur. Latias et Latios n'y apparaissent pas (alors qu'ils sont « partout » ailleurs, questionnaire 138).
- Étapes du combat final, d'après `Pokemon_idees.txt` (questionnaire 136) ; chacune est une scène avec ses drapeaux : montée des Colonnes Lances avec des combats contre les antagonistes et des alliés, plus ou moins nombreux selon l'amitié avec les PNJ, jugée par le meneur ; joueurs séparés dans le Monde Distorsion, qui doivent se réunir ; combats contre Hoopa, Celebi, Kyogre, Groudon, Palkia et Dialga, puis Giratina-Éthernatos (moteur commun) ; Loupblanc capture Arceus, choix entre Xerneas (forme mortelle) et Yveltal (retour à la forme vitale pour soigner les alliés) ; combat « raid » contre Arceus : à chaque tour, Arceus perd un pourcentage fixe de ses PV max par allié présent (le site propose, par exemple 2 %, le meneur valide ; chiffre à simuler), seul si les rivaux sont fâchés, à plusieurs sinon ; épilogue et crédits.
- Récompenses d'après-jeu (questionnaire 136) : Orbes Perlé et Adamant et Plaque Légende aux Colonnes Lances, Orbe Platiné au Monde Distorsion, avec leurs effets des jeux (renforcer Dialga, Palkia et Giratina et changer leur forme ; changer le type d'Arceus).
- Combat des Légendes (questionnaire 136) : le Maître de la Ligue de Uneon (Athéna) contre un Maître étranger (Cynthia ou Dianthéa) dont le Pokémon est Gigamaxé par Éthernatos ; Loupblanc sort d'un anneau de Hoopa pour capturer Éthernatos. Scène regardée : le site la rejoue en mode Auto avec le moteur de combat, sans action des joueurs ; plus tard, une vidéo YouTube pourra servir de cinématique.
- Alliés du combat final (02/01/2027) : un PNJ vient à partir de 50 d'amitié sur 100, et le meneur peut aussi choisir qui vient, sur un écran qui affiche le score d'amitié de chaque PNJ (à coder avec cette slice).
- Précisions (questionnaire 154, 28/12) : bonus des 18 types aux attaques d'Arceus à fixer par simulation ; Monde Distorsion joué en V1 dans la zone de jeu d'exploration (mini-jeu propre peut-être plus tard) ; chaque joueur choisit pour lui entre Xerneas et Yveltal.
- Défaite de toute la table contre Giratina-Éthernatos (02/01/2027) : les PNJ amis relèvent l'équipe une fois ; à la deuxième défaite, le combat recommence, équipes soignées (point de restauration automatique).
- Après les crédits, la table continue sans limite (zones, récompenses d'après-jeu, Hoopa, tournoi) ; le meneur la termine quand il veut (02/01/2027).
- Après la victoire, Arceus reprend sa forme normale, ramène tout le monde dans le monde réel (sauf les Ultra-Chimères et les Pokémon Paradoxes) et ferme l'accès au Monde Distorsion.

**Tests**

- Zarbi n'évolue pas tant que le drapeau « Xatu méga-évolué au temple » n'est pas posé.
- Chaque type apporté renforce l'attaque correspondante d'Arceus.
- Après le combat, Ultra-Chimères et Paradoxes restent dans le Monde Distorsion.
- Pendant le raid, Arceus perd à chaque tour le pourcentage validé multiplié par le nombre d'alliés présents.

## Slice 32 — Forêt Donjon Mystère (Marais Veur)

**Travail**

- Tant que le groupe n'a pas atteint la Cité Les Viseurs, le Marais Veur se joue à la façon de Pokémon Donjon Mystère : seul le Pokémon de plus haut niveau de l'équipe est joué par le joueur.
- Ensuite le gameplay redevient classique ; le donjon ne revient que si l'on utilise du Miel ou Doux Parfum dans le Marais Veur. Précision (28/12) : au retour dans le Marais Veur après avoir gagné le mini-jeu, Miel ou Doux Parfum y lance le donjon au lieu d'ajouter un Pokémon visible (leur effet habituel ailleurs).
- Précisions (questionnaire 155, 28/12) : un Pokémon joué mis K.O. est à sauver par les autres joueurs ; si tout le groupe perd, il sort du donjon avec une perte de PtdR. Nombre d'étages par défaut fixé par simulation une fois le mini-jeu fait, réglable par le meneur, avec probablement un boss au bout. En V1, tour de groupe (chaque joueur agit une fois, puis les ennemis) ; plus tard, peut-être un jeu plus libre, sans tour par tour.
- « Bois Perdus » (questionnaire 136) : pas en V1 ; en V2, certains étages ont plusieurs sorties, la mauvaise ramène à l'étage précédent, des indices montrent le bon chemin.
- Nectar Plumeline (objet du Marais Veur, questionnaire 136) : un seul nectar ; donné à Plumeline de Uneon, il l'échange contre la forme officielle de Plumeline choisie par le joueur (Flamenco, Pom-Pom, Hula, Buyō), et inversement.

**Tests**

- Avant la Cité Les Viseurs, entrer au Marais Veur lance le donjon avec le Pokémon de plus haut niveau (en cas d'égalité, le premier de l'équipe).
- Après, le donjon ne se lance qu'avec Miel ou Doux Parfum.

<a id="s47-donjon"></a>
#### S47 — Donjon au tour par tour

**Suggestion** : grille où chaque action du joueur donne un tour aux ennemis ; étages générés à partir d'une graine, avec escaliers, objets au sol et Pokémon sauvages du Marais Veur ; pas de jauge de faim en V1 ; les combats utilisent le moteur commun (S16). **Réponse (25/12/2026) : Validée.**

## Slice 33 — Enquête, film et Mechas

**Travail**

- Gameplay qui mélange RPG Maker, Détective Pikachu, Zero Escape et Phoenix Wright : Ace Attorney. Les joueurs cherchent des indices pour découvrir comment un vol a eu lieu, en tenant compte des capacités des Pokémon des suspects, de leurs alibis et motifs, des témoignages et des rapports de police.
- L'enquête mène à un décor de cinéma sur fond vert : le combat est enregistré, des événements surviennent entre les tours, puis le film est projeté avec un décor à la place du fond vert et des effets.
- Précisions (questionnaire 156, 28/12) : enquête et film **en V1**. Une mauvaise accusation ou une mauvaise contradiction coûte des PtdR **et** baisse une jauge de crédibilité ; jauge vide = enquête ratée. Événements du tournage entre les tours : en V1, tirés au hasard par le site ; plus tard, une liste écrite dans le scénario.
- Films suivants sur d'autres thèmes, dont les Mechas : versions robots de Pokémon classiques (dossier `a_confirmer\mecha` et Drive), avec +10 à chaque statistique de base et le type Acier en plus.
- Où trouver les Mechas (questionnaire 136, 27/12) : dans les films et, en rencontre décidée par le meneur, amenés par une Team ennemie (Mecha-Dialga, Mecha-Palkia, Mecha-Arceus). Les Légendaires robotisés sont moins forts que les vrais : proposition, statistiques de base du Légendaire ×0,9 au lieu de +10, chiffre à simuler. La robotisation reste réservée à Pikachu fantôme et Type:0.

**Tests**

- Le film rejoue exactement le combat enregistré (même journal, même graine).
- Un Mecha a +10 dans chaque BST et le type Acier.

<a id="s48-enquete"></a>
#### S48 — Enquête et film

**Suggestion** : l'enquête est un graphe d'indices : chaque déduction combine deux indices (par exemple un témoignage et une capacité) ; pendant l'interrogatoire, on présente une contradiction. Le film rejoue le journal d'événements du combat (S16). Pour les Mechas déjà à deux types, Acier remplace le second type. **Réponse (25/12/2026) : Validée.**

## Slice 34 — Tower Defense et survie (Cimetière Rance)

**Travail**

- Tant que le groupe n'a pas atteint le Hameau Diable, le Cimetière Rance se joue entre Tower Defense (Bloons Tower Defense, Plants vs. Zombies) et jeu de survie à la Vampire Survivors (Holocure, Jujutsu Kaisen Rumble: Survivaton).
- Les joueurs posent les Pokémon de leur équipe comme des tours dont les capacités attaquent des vagues de Pokémon de plus en plus forts, qui suivent un chemin fixe vers les protagonistes. Les vagues viennent des Pokémon de la zone, en privilégiant les Spectre et ceux au thème Halloween ou zombie (questionnaire 137).
- Télésiège (questionnaire 137, d'après `Pokemon_idees.txt`) : un télésiège relie la Commune Hiver au Hameau Diable ; la première fois, des Pokémon Spectre font tomber les protagonistes, qui doivent traverser le Cimetière Rance. Au Hameau Diable, les champions révèlent que c'était une illusion, un test mental avant d'affronter Loupblanc (note de scène). Ensuite, le télésiège est un raccourci.
- Le Pokémon de plus bas niveau de l'équipe se pose gratuitement (lecture confirmée par l'utilisateur, questionnaire 137, 27/12) ; les autres coûtent de la « réputation spectrale », la monnaie du mini-jeu. Une fois posés tous les Pokémon de l'équipe qui ne sont pas au niveau maximum, l'achat suivant donne un Pokémon contrôlable (partie survie).
- Améliorations des tours avec la réputation spectrale ; du Pokémon contrôlable avec l'« expérience spectrale » (à chaque niveau, le jeu se met en pause et propose 3 améliorations).
- Chaque partie démarre à 0. Une fois le projet complet, la réputation spectrale restante achètera des améliorations permanentes (rogue-lite). Rien n'affecte les PtdR ni les niveaux de l'équipe en jeu normal.
- Précisions (questionnaire 157, 28/12) : chaque ennemi qui atteint les protagonistes retire des PV au groupe ; à 0, en V1, la partie est perdue (un combat ou autre chose de spécial pourra être envisagé plus tard, probablement pas). Nombre de vagues par défaut fixé par simulation et réglable par le meneur ; un mode sans fin se débloque en achetant l'amélioration dans le menu méta (rogue-lite). Partie survie : un seul Pokémon contrôlable au début, pour le premier joueur qui le pose ; une amélioration du menu méta augmente ce nombre.
- Moteur commun S44.

**Tests**

- Une partie démarre avec 0 réputation et 0 expérience spectrale.
- Le Pokémon gratuit est celui de plus bas niveau.
- Une montée de niveau met le jeu en pause et propose exactement 3 choix.
- Après la partie, les PtdR et les niveaux de l'équipe sont inchangés.
- Le premier trajet en télésiège mène au Cimetière Rance ; après le Hameau Diable, il mène directement d'une ville à l'autre.

## Slice 35 — Théâtre (Hameau Diable)

**Travail**

- Au théâtre du Hameau Diable, en combat double : un mélange simple de concours (S38) et de scènes jouées entre les tours (comme le film de l'enquête, S48).
- Le théâtre est l'arène (questionnaire 137, 27/12) : le badge se gagne au théâtre, en combat duo contre Adèle et Arthéon. Arthéon (mage blanc, Normal) joue les soins et les renforcements, Adèle (mage noire, Spectre) les attaques : conseil au meneur et règle du mode Auto.
- Précisions (questionnaire 151, 28/12) : le challenger combat seul avec 2 Pokémon ou à deux joueurs (un Pokémon chacun), au choix : il propose, le meneur valide. Le côté concours se résume aux scènes jouées entre les tours (proposées par le site, entrée libre au-dessus) : une scène bien jouée, notée par le meneur, donne un bonus de style au tour suivant et rapporte des points ; le badge demande de gagner le combat **et** d'atteindre un score minimal (valeurs à fixer par simulation).

**Tests**

- Le théâtre impose un combat double.
- Une scène s'insère entre chaque tour.

## Slice 36 — Gestion d'arène et mode Nuzlocke (après la V1)

**Travail**

- À la fin du jeu, un joueur devient Champion d'arène de la Bourgade Âge-Lointain, ou du Hameau de lait s'il est construit et qu'il le préfère. Des dresseurs viennent le défier ou le contactent par le Smartphone ; il accepte ou refuse, et peut décorer l'arène.
- Tournoi entre joueurs (questionnaire 137, 27/12, d'après `Pokemon_idees.txt`) : **en V1**, à la fin du jeu, un tournoi à élimination entre les personnages de la table, en combats entre joueurs, désigne le nouveau Maître de la Ligue (nouveau titre) ; un tournoi peut de même désigner le Champion de l'arène du Hameau de lait. Précisions (questionnaire 159, 28/12) : équipes réelles, niveaux compris ; élimination simple (avec un nombre impair, un joueur passe le tour ; le site propose de compléter à 4 ou 8 avec des PNJ, Luther, Rose et d'autres dresseurs rencontrés, et le meneur valide, 02/01/2027) ; nombre de Pokémon comme en arène (les joueurs proposent, le meneur valide). La gestion d'arène reste après la V1.
- Mode Nuzlocke, par personnage, activable et désactivable à tout moment (questionnaire 159, 28/12) : un Pokémon K.O. n'est plus jamais utilisable (il va au « cimetière », grisé sur la fiche ; le meneur peut annuler un K.O. par erreur, noté au journal), et l'on ne peut capturer qu'un Pokémon par lieu, contexte et condition de chaque zone ; clauses « doublon » et « chromatique » au choix du joueur, pas de surnom obligatoire (questionnaire 96).

**Tests**

- En Nuzlocke, un Pokémon K.O. reste inutilisable même après le Centre Pokémon.
- En Nuzlocke, une deuxième capture dans la même zone et la même condition est refusée.
- Mode désactivé : les règles normales s'appliquent.

## Slice 37 — Collection et jeu de cartes (après la V1)

**Travail** (structure de données à préparer dès la V1)

- Sur sa fiche Smartphone, chaque joueur a une liste de cartes liée à son compte, avec des exemplaires multiples.
- Une carte « unique » = une ligne du Pokédex : les formes différentes, dont Méga et Gigamax, sont des cartes différentes ; les illustrations alternatives (attaquant, mâle ou femelle) et la version chromatique sont des variantes de la même carte.
- Cartes brillantes ou simples. De haut en bas : logo de région (Poké Ball pour les officiels, dé-Poké Ball pour Uneon), nom, types ; illustration ; talent et sa description, description, faiblesses, résistances et immunités. Pas d'autre champ pour l'instant (questionnaire 137) : **à reposer** (stade, numéro du Pokédex, statistiques, rareté, capacité du jeu de cartes) quand une première version des cartes, voire du jeu de cartes, existera.
- Lot de 5 cartes : bouton du meneur, combat gagné (capture ou K.O.), Capstick réussi (un seul lot, à la capture ou à la libération), validation de la création du personnage. La première carte est l'espèce rencontrée, brillante si elle a été capturée ou si c'est le Pokémon de départ. Avec son bouton, le meneur choisit le Pokémon garanti brillant, peut le garantir chromatique et peut transformer une carte d'un joueur.
- Les autres cartes sont tirées au hasard. Rareté par stade, du plus commun au plus rare : 0/2, 0/1, 1/2 et 0/0, 1/1, 2/2, Méga et Gigamax, Légendaire/Fabuleux. Bonus aux Pokémon des zones découvertes (non cumulatif ; Latios et Latias seulement après le Hameau Diable) et aux types de prédilection de l'équipe (les 6 de l'équipe, puis tous les Pokémon possédés si un type domine nettement). Pour un doublon, une illustration non possédée est privilégiée.
- Chromatique : 1/250 avec le Charme Chroma, sinon 1/500. Brillante (hors garanties) : 1/50 avec le Charme, sinon 1/100.
- Fusions : 2 simples identiques donnent 1 brillante ; 2 brillantes identiques donnent 1 chromatique simple.
- Échanges et ventes entre joueurs, validés par les deux.
- Plus tard, un jeu de cartes : une victoire donne un lot avec une carte du deck adverse garantie brillante ; une défaite, 3 cartes sans garantie.

**Tests**

- Une Méga et sa forme de base sont deux cartes ; un mâle et une femelle de même type, deux variantes d'une carte.
- Le Capstick suivi d'une capture ne donne qu'un lot.
- Sur 100 000 tirages, les taux chromatique et brillant respectent 1/500 et 1/100 (et 1/250 et 1/50 avec le Charme) à ± 10 %.
- Une fusion consomme exactement les deux cartes.

<a id="s49-cartes-donnees"></a>
#### S49 — Données des cartes dès la V1

**Suggestion** : créer dès la V1 les tables `cards` (une ligne par forme) et `card_instances` (exemplaires, brillance, chromaticité, variante), sans écran. Poids de tirage = poids du stade × 2 si zone découverte × 1,5 si type de prédilection, réglé par simulation. **Réponse (25/12/2026) : Validée.**

<a id="s50-jeu-cartes"></a>
#### S50 — Proposition de jeu de cartes

**Suggestion** de gameplay simple et complet :

- Deck de 20 cartes (2 exemplaires maximum, 1 seul Légendaire) ; main de départ de 5 cartes ; 3 emplacements actifs par joueur.
- À chaque tour : piocher 1 carte ; poser un Pokémon de stade 0 ou faire évoluer un Pokémon posé avec la carte du stade suivant ; jouer une carte de soutien ; attaquer avec chaque Pokémon actif.
- PV, attaque et défense de la carte = statistiques du Pokémon au niveau 50 ; il attaque avec la capacité offensive la plus forte de son movepool à ce niveau, et les dégâts suivent la formule du jeu et la table des types.
- Cartes de soutien tirées des objets du jeu : Potion, Épice bonus, Repousse (empêche une attaque) et Poké Ball, qui tente de capturer une carte adverse affaiblie avec la formule de capture (la carte change de camp jusqu'à la fin de la partie).
- Victoire : 3 cartes adverses mises K.O., ou adversaire sans carte à piocher.
- Variante rapide : chaque joueur révèle une carte, la meilleure efficacité de type l'emporte.

**Réponse (25/12/2026) : Validée.**

## Slice 38 — Extensions après la V1

**Travail**

- Poké-tactiques (S51), Dynamax et Gigamax (et peut-être les capacités Z), EV et IV, nouvelles langues d'interface, recoloration des chromatiques (S32), Pokémon assist pour la pêche, améliorations permanentes du Tower Defense.
- Échanges entre tables, façon GTS des jeux officiels (31/12) : après la V1, au centre d'échange de la Métropole Igone, ouverts à tous les personnages du site, sans la condition de Hoopa notée le 27/12. En V1, pas de centre d'échange : Crystal et les PNJ suffisent.
- Difficulté des mini-jeux d'adresse (31/12) : la même pour tous en V1 ; plus tard, un réglage par joueur (les réglages du meneur déjà prévus pour la pêche et le Capture Styler restent).
- Mode spectateur (regarder une table sans y jouer) et résumé de la séance précédente au début d'une séance (« Précédemment… ») : après la V1 (questionnaire 160, 28/12). Pas de sondage dans le site : les votes se font à l'oral. Dés animés : après la V1 (résultat direct en V1). Après la V1 aussi (questionnaire 162) : faiblesses et résistances de l'équipe entière par type sur la fiche ; comparaison de deux Pokémon côte à côte, pour le meneur. Entraînement d'un joueur hors séance (questionnaire 163, 28/12) : après la V1, à une machine de simulation dans le jeu (par exemple au Casino, à la Cité ou dans une zone créée au Hameau de lait). Pas d'équipes types enregistrées : on change ses Pokémon un par un. Indicateur de présence (qui est connecté à la table) : après la V1 (questionnaire 164, 28/12). Pas d'échange de Pokémon entre tables différentes, ni de recherche globale : chaque écran garde sa propre recherche. Pas de réactions emoji en séance ni de galerie des moments forts : les joueurs publient eux-mêmes sur le réseau social du jeu (questionnaire 161, 28/12).
- Après-jeu (post-game), éventuellement, dans une version finale du site : combats contre les fusions de Necrozma et/ou de Zygarde (27/12).

**Tests**

- Chaque extension est derrière un drapeau de fonctionnalité, désactivé par défaut.
- Désactivée, une extension ne modifie aucune donnée existante.

<a id="s51-poke-tactiques"></a>
#### S51 — Poké-tactiques

**Suggestion** : une Poké-tactique par combat (deux pour le titre Stratège, comme le prévoit `Mecaniques.docx`), choisie parmi Prépare ! (l'attaque passe en dernier mais devient super efficace), Esquive ! (évite l'attaque), Contre-attaque ! (subit l'attaque et renvoie les dégâts) et Tu peux le faire ! (augmente les statistiques). Effets réglés par simulation. **Réponse (25/12/2026) : Validée pour après la V1.**
<!--/docx-->

---

# Suggestions détaillées à valider

<a id="s1-architecture"></a>
## S1 — Architecture statique + services gérés

**Suggestion**

Construire une SPA TypeScript/Vite statique, déployée sur GitHub Pages, avec Supabase pour Auth/PostgreSQL/Storage. Le stockage des images reste sur le dossier local et/ou Google Drive, pas dans PostgreSQL.

**Alternative**

Firebase avec Auth/Firestore/Storage offre une intégration simple, mais rend moins bien les relations complexes des tableurs.

**Questions de validation**

- Q : Préférez-vous un backend relationnel ou une base NoSQL ? **R : Choisis ce qui te semble le mieux.**
- Q : Voulez-vous autoriser plusieurs sauvegardes concurrentes pour une même table ? **R : Explique-moi davantage.**
<!--docx after="Q : Voulez-vous autoriser plusieurs sauvegardes concurrentes"-->
**Explication (24/12/2026)** : une « sauvegarde concurrente » serait une deuxième version de la même partie qui avance en parallèle (par exemple, rejouer un combat d'une autre façon sans perdre la première). Ma proposition : **une seule sauvegarde vivante par table**, enregistrée en continu et synchronisée en temps réel ; le meneur peut créer des **points de restauration** (avant un combat de champion, en fin de séance) et revenir à l'un d'eux, ce qui remplace la sauvegarde vivante après confirmation. Un joueur qui veut une autre aventure rejoint ou crée une **autre table**, puisque plusieurs tables simultanées sont autorisées, chacune avec sa propre sauvegarde. Les éléments du monde partagé (arbres à baies, Centre Ranger) ne sont pas concernés par la restauration. **Choix retenu : Supabase (PostgreSQL), relationnel.**

**Mise à jour (questionnaire complet du 24/12/2026)** : un même personnage peut jouer à plusieurs tables, avec la même équipe, le même sac et les mêmes PtdR. La sauvegarde est donc séparée en deux : les données du **compte** (personnage, équipe, sac, PtdR) et celles de la **table** (position, heure, Hameau, apparitions massives, journal, points de restauration). Un retour à un point de restauration remet les données de la table et les personnages qui y jouaient (fiche, équipe, PC, PtdR ; un personnage supprimé revient si son joueur est encore membre de la table) : demande de l'utilisateur à « Code », 27/12/2026, qui remplace « ne touche que les données de la table ». Un meneur ne peut annuler ou modifier que les actions faites à sa propre table ; un retour fait exception, puisqu'il change aussi un personnage commun dans ses autres tables (conséquence rappelée à l'utilisateur, voir I.7). Voir les [décisions du questionnaire complet](#questionnaire-complet).

**Récupération au choix (01/01/2027)** : le fichier de sauvegarde se recharge sur la même table. Pour ce fichier comme pour un point de restauration, le meneur choisit quoi récupérer : un élément, une section, un personnage, ou tout. Si un Pokémon récupéré est passé depuis à un autre personnage, le site montre où il est et le meneur choisit : le reprendre ou le laisser ; jamais de copie.
<!--/docx-->

<a id="s2-donnees"></a>
## S2 — Modèle de données par table

**Suggestion**

Créer des snapshots importés depuis les tableurs, puis des données relationnelles normalisées. Chaque groupe possède une copie de sa progression, pas une copie brute du classeur.

**Amélioration possible**

Conserver une source `originSheet`, `originRow` et `originColumn` pour faciliter les mises à jour depuis les futurs tableurs.

**R : Choisis ce qui te semble le mieux.**

<a id="s3-langues"></a>
## S3 — Clés de traduction

**Suggestion**

Données techniques sans texte humain. Chaque libellé utilise `translationKey`, `fr-FR`, `fr-CA`, `en`.

**Amélioration possible**

Ajouter une interface de traduction pour le meneur, pour les données personnalisées.

**R : Oui.**

<a id="s4-modules"></a>
## S4 — Modules isolés

**Suggestion**

Chaque mécanique garde son propre domaine, ses composants, ses tests et son contrat d'entrée/sortie. Aucun module ne lit directement le `localStorage` d'un autre module.

**Amélioration possible**

Ajouter une interface `GameEventBus` pour les journaux, les succès, la réputation, les quêtes et les notifications.

**R : Choisis ce qui te semble le mieux.**

<a id="s5-images"></a>
## S5 — Images locales et Drive

**Suggestion**

Le résolveur essaie d'abord la source principale locale/montée, puis bascule sur la source Drive pour toute la session dès la première image indisponible. Il n'écrit pas ces fichiers dans la base.

**Amélioration possible**

Ajouter une miniature/un cache local, sans convertir les originaux en copie dans la base de données.

**R : Choisis ce qui te semble le mieux.** Voir aussi S31 (accès à la source principale depuis GitHub Pages).

<a id="s6-table"></a>
## S6 — Slice « table » en premier

**Suggestion**

Commencer par l'authentification, le groupe, le personnage, un Pokédex léger et un combat minimal. Cela valide le multijoueur et les relations les plus importantes avant les mini-jeux secondaires.

**Amélioration possible**

Un mode local sans base peut tester l'interface avant d'activer l'authentification.

**R : Choisis ce qui te semble le mieux.**

<a id="s7-capstick"></a>
## S7 — Réutiliser Capture Styler

**Suggestion**

Extraire les valeurs, fonctions Canvas, PeerJS et écrans du prototype HTML dans des modules TypeScript. Conserver le moteur visuel, puis remplacer les variables globales par des objets de contexte.

**Amélioration possible**

Ajouter un mode laser souris/tactile pour remplacer temporairement la lampe torche.

**R : Oublie le laser et la lampe torche, prends ce qui est dans `capture-styler-autonome.html`.**

<a id="s8-import"></a>
## S8 — Import en deux passes

**Suggestion**

Passe 1 : importer Pokédex, objets, zones, rencontres, magasins et capacités. Passe 2 : importer personnages, fiches, cartes et configurations scénaristiques.

**Amélioration possible**

Ajouter un rapport d'import listant les lignes ignorées, les liens invalides et les identifiants en double.

**R : Oui.**

<a id="s9-securite"></a>
## S9 — Sécurité par défaut

**Suggestion**

Activer RLS/permissions sur toutes les tables. Les joueurs ne peuvent modifier que leurs personnages et les données autorisées.

**Amélioration possible**

Ajouter une vérification côté serveur de l'état du meneur, des achats et des récompenses, pour empêcher les modifications faites depuis le navigateur.

**R : Oui.**

# Priorités recommandées

- Socle TypeScript, déploiement, thèmes et navigation.
- Authentification, groupes et rôles.
- Import Pokédex/objets/types/capacités.
- Fiche personnage et équipe.
- Slice capture simple.
- Slice combat minimal.
- Carte, zones et rencontres.
- Extraction du Capstick actuel.
- PC, Smartphone, boutiques et Centre.
- Exploration secondaire.
- Quêtes, social, concours et campagne.
<!--docx after="Quêtes, social, concours et campagne."-->
- Ordre détaillé : la feuille de route du §3 bis (étages 0 à 5). Selon tes réponses, l'import initial se limite au Pokédex et la première tranche est « socle + authentification + groupes ».
- Les briques transverses (dés, horloge, visibilité, filtre de phobies, audio, journal des PtdR) sont codées au premier étage qui en a besoin, jamais dans un mini-jeu.
- Mini-jeux du quotidien (étage 3), puis contenus de campagne (étage 4), une slice à la fois ; l'étage 5 attend la fin de la V1.
<!--/docx-->

# Stratégie de tests globale

- Tests unitaires pour les règles déterministes.
- Tests de composants pour les écrans.
- Tests d'accessibilité.
- Tests de base avec politiques RLS.
- Tests multijoueur avec deux joueurs et un meneur.
- Tests de reprise après interruption réseau.
- Tests d'import tableur sur fichiers réels.
- Tests visuels Desktop et Mobile.
- Tests des routes GitHub Pages.
- Tests de changement de langue et de restauration de la disposition.
<!--docx after="Tests de changement de langue"-->
- Simulations à graine fixe pour les réglages à équilibrer (baies, Centre Ranger, Crystal, Casino, cartes, prix des CT) : un script par réglage, résultat versionné.
- Tests de non-fuite : vérifier les réponses réseau, et pas seulement l'affichage, pour les données cachées (PV adverses, statistiques, mémos) et les illustrations nettes des Pokémon phobiques.
- Tests de chaque mini-jeu sans affichage, grâce à la simulation séparée du dessin (S44).
<!--/docx-->

Chaque slice verticale doit passer son lot de tests avant la suivante. Un bug commun au combat doit être résolu dans le module commun, pas dupliqué dans les mini-jeux.

# Critères de fin

- Une partie complète peut créer une table, inviter des joueurs et reprendre sa sauvegarde.
- Le meneur peut préparer une zone et déclencher une rencontre.
- Un Pokémon peut être rencontré, affronté, capturé et ajouté au PC/à l'équipe.
- Les dégâts, types, statuts, niveaux, XP, objets, réputation et drops sont cohérents.
- Les images locales/Drive sont résolues.
- Toutes les données partagées sont disponibles après une reconnexion.
- Les textes FR-FR, FR-CA et EN utilisent les clés prévues.
- Les fonctionnalités restent décomposables par dossier/module.
<!--docx after="Les fonctionnalités restent décomposables par dossier/module."-->
- Chaque mini-jeu des étages 3 et 4 passe ses tests et renvoie un `MiniGameResult`.
- Aucune donnée cachée et aucune illustration phobique nette (non défloutée) n'est envoyée au navigateur d'un joueur qui n'y a pas droit.
- Les listes de données de `a_coder.pdf` (annexe G) sont dans `src/data/` et ont été relues.
- Chaque suggestion S1 à S52 est validée, refusée ou modifiée, et ce document est à jour.
<!--/docx-->

# Questions de clarification

Avant toute implémentation, je dois valider :

1. Quel provider backend préférez-vous : Supabase, Firebase ou un autre ? **R : Choisis ce qui te semble le mieux.**
2. Voulez-vous conserver l'authentification avec mot de passe stocké exclusivement par le provider, sans mot de passe personnalisé dans la base ? **R : Choisis ce qui te semble le mieux.**
3. Quelle version du design est prioritaire : [v1 Smartphone](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v1.png>) ou [v2 Smartphone](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v2.png>) ? **R : Crée les deux, l'utilisateur pour choisir l'apparence qu'il veut.**
4. Le Capture Styler actuel doit-il être conservé en PeerJS P2P, migré vers le backend ou supporter les deux ? **R : Choisis ce qui te semble le mieux.**
5. Jusqu'où importer immédiatement : Pokédex seul, Pokédex + objets, ou toutes les zones et tableurs dès la version initiale ? **R : Pokédex.**
6. Les joueurs peuvent-ils avoir plusieurs tables simultanées ou une seule session active ? **R : Ils peuvent avoir plusieurs tables simultanées.**
7. Quelle priorité entre synchronisation temps réel et fonctionnement hors ligne ? **R : Synchronisation temps réel.**
8. Quelle est la première fonction à coder après validation du document ? **R : Choisis ce qui te semble le mieux.**
9. Les règles des noms-valises et de génération automatique sont-elles suffisamment définies pour une version initiale, ou faut-il les concevoir après les Pokédex ? **R : Faire selon la définition d'un mot-valise (« portmanteau » en anglais).**

<!--docx before="Annexe A — Intégration des deux classeurs fournis"-->
<a id="nouvelles-questions"></a>
# Nouvelles questions de clarification (24/12/2026)

Questions posées après la relecture complète de `a_coder.pdf`, des deux classeurs et de `Mecaniques.docx`. Tes réponses du 24/12/2026 sont notées « R : » et reportées dans les sections concernées.

1. **Charme Chroma.** En général, `a_coder.pdf` donne un chromatique sur 777, et aussi sur 1000 avec le Charme Chroma. Pour les apparitions massives, il écrit « 777 (et 1 avec Charme Chroma) », plus 1000 (et 500 avec le Charme). Proposition : 777 et 1000 avec le Charme en général ; pendant une apparition massive, 777 et 1000 pour tous, plus 1 et 500 avec le Charme. **R : Proposition retenue.**
2. **Capture.** `Mecaniques.docx` fixe la réussite à 90 et limite la Rapide Ball (avant toute attaque) et la Filet Ball (Insecte, Eau, Fée) ; l'onglet 💥Combats donne +25 sans condition et +30 fixe à la Chrono Ball. Proposition : suivre `Mecaniques.docx`, avec une Chrono Ball à +5 par tour écoulé, plafonnée à +30. **R : Mecaniques.docx retenu.**
3. **Statuts.** `Mecaniques.docx` décrit deux versions des altérations d'état. J'ai retenu la version « tableur » (slice 2). Est-ce la bonne ? **R : Oui, version tableur.**
4. **Météo.** Les effets du tableur (Glace × 1,5 et Plante × 0,5 sous la Grêle, Sol × 1,5 et Vol × 0,5 sous la Tempête de sable) diffèrent des jeux officiels, et il n'y a pas de dégâts de fin de tour. Proposition : les garder tels quels. **R : Garder le tableur et ajouter des dégâts de fin de tour.**
5. **Évolutions particulières.** 45 valeurs de la colonne J sortent du format « NvX, objet » : 23 donnent plusieurs objets (évolutions en branches, par exemple « Nv40, Pierre Lune, Pierre Éclat ») et 22 ont une condition spéciale (« Nv22 ou K.O. par attaque super efficace », « K.O. dans le Cimetière Rance », « Robotisé, Peau Métal », « Nv80 ou 1 bonbon de chaque lieu », « Rouleau du Feu ou Rouleau du Dragon », « Montée de niveau avec Pitrouille »…). Proposition : je te soumets ces 22 lignes dans un tableau à compléter. **R : Oui, tableau à compléter.** Recompté : 10 lignes à une seule évolution, 21 à plusieurs évolutions, 14 à condition spéciale ; règles validées en [annexe H](#annexe-h).
6. **Scénario enfants/adultes.** Cette mise à jour part de `a_coder.pdf` ; `Scenario.docx` et `Pokemon_idees.txt` (présents dans le dépôt) n'ont pas encore été découpés. Proposition : avant la slice 12, je te soumets un tableau chapitre par chapitre (enfants, adultes ou commun) à valider, comme le demande `a_coder.pdf` en cas de doute. **R : Ce n'est qu'une indication ; le meneur décidera selon sa façon de jouer le scénario, rien à coder.**
7. **Badge Draconique.** En Téracristallisation, il donne le type Vol, comme le Badge Valkyrie. Proposition : Dragon. **R : Dragon.**
8. **Minage.** Les résultats 2 à 8 du d100 n'ont pas d'objet. Proposition : étendre la plage 9-10 (objets de Charbambin) à 2-10. **R : Oui, mais la rareté dépend des PV restants du mur quand le joueur arrête de miner, pas d'un d100 ; à rapprocher de Diamant/Perle une fois le mini-jeu codé.**
9. **Monde partagé.** Les arbres à baies et le Centre Ranger sont communs à tous les groupes. Les apparitions massives du jour et le Hameau de lait le sont-ils aussi ? Proposition : apparition massive commune (même univers), Hameau de lait par table. **R : Les deux par table.**
10. **Phobies.** Qui associe les Pokémon aux phobies ? Proposition : une première liste que je prépare et que tu relis, puis chaque meneur la complète (S23). **R : Chaque joueur note ses phobies, valables pour toutes ses tables, avec un récapitulatif par table pour le meneur ; je propose les associations Pokémon ↔ phobies à partir de mots-clés trouvés sur Internet.**
11. **Images.** GitHub Pages ne peut pas lire `C:\Users\alank\…`. Proposition : publier une copie des images avec le site, et lancer un petit serveur local seulement si le volume est trop gros (S31). **R : Google Drive seulement.**
12. **« En recherche de partie ».** Comment un joueur sans groupe en rejoint-il un ? Proposition : une liste d'attente visible des meneurs, qui invitent les joueurs. **R : Le meneur donne un code, déjà codé dans la page « Mes tables ».**
13. **Football.** Temps réel ou tour par tour ? Proposition : tour par tour simultané (S40). **R : Tour par tour pour commencer, évolution possible ensuite.**
14. **Colonnes de 📊Stats.** Lesquelles des colonnes B, C et K à T garder ? Proposition : voir l'annexe A.7. **R : B et K à M : me demander case par case pendant l'import ; C : utilisée à l'import ; O à T : ignorer « Étreinte ».**
15. **PtdR négatifs.** Les PtdR peuvent-ils passer sous zéro (défaite, vol, parasitage) ? Proposition : oui pour les pertes ; un achat plus cher que le solde est refusé. **R : Toujours, achats compris.** Précision du 31/12/2026 : un achat est refusé s'il fait passer le solde sous −5 000 PtdR.

<a id="questionnaire-complet"></a>
# Décisions du questionnaire complet (24/12/2026)

Questionnaire posé après les 15 questions précédentes, en s'inspirant d'autres sites de jeu de rôle en ligne, des jeux Pokémon officiels et des jeux de société. Ces décisions priment sur les sections plus anciennes ; les sections touchées renvoient ici.

## Déroulement et horloge

| Thème | Décision |
|---|---|
| Rythme | On joue surtout en séance avec le meneur. |
| Mini-jeu solo hebdomadaire | Une fois par semaine, le joueur devine la silhouette d'un Pokémon de sa zone actuelle, en 3 essais au plus, faits depuis l'affichage du Pokédex. S'il trouve, il peut le combattre ou le capturer. |
| Horloge | Le meneur la contrôle. Après un combat, un repos au camp ou un mini-jeu, un petit logo sous la barre du temps propose d'avancer l'heure. La barre du temps est en haut de la zone de jeu, sauf pendant les mini-jeux. Une table commence le jour 1 à 7 h, à 14 h pour le prologue 1 ; le jour de jeu change à « Minuit » (par défaut) ou au « Début de la journée (6h) », au choix du meneur entre ces deux seules valeurs (01/01/2027). Précisions (31/12/2026) : jour de 6 h à 18 h, nuit de 18 h à 6 h ; avance proposée de 1 h après un combat ou un mini-jeu, de 8 h après un repos au camp ; le meneur peut choisir une autre heure en cliquant sur l'horloge. Une rencontre suit l'heure de la table : plus de choix « Jour » ou « Nuit » au moment de la lancer. |
| Joueurs par table | Pas de limite. |
| Appareils | Ordinateur d'abord, puis tablette, puis téléphone. |
| Première vraie séance | Il faut au minimum : fiches et équipes, combat et capture, carte de zone, Smartphone et Pokédex. |

## Progression et combat

| Thème | Décision |
|---|---|
| Niveaux | Le meneur décide. Le site propose un niveau par Pokémon, calé sur le niveau conseillé contre le prochain boss ([S15](#s15-niveau-conseille)). Les pseudo-légendaires montent plus lentement. |
| Plafond | Aucun : le meneur décide, mais le site ne propose plus de niveau au-delà de 100. |
| PP | Pas de PP. |
| Mécaniques | Priorité des capacités et paliers de statistiques dès le début ; natures, EV et IV plus tard. |
| PNJ et Pokémon sauvages | Joués par le meneur. Chaque Pokémon qui n'appartient pas à un joueur a une case « Auto » qui le fait jouer par le site. |
| Durée d'un tour | Pas de minuteur : le meneur relance. |
| Objets | Utiliser un objet ne consomme pas le tour (à revoir plus tard). |
| Équipe entière K.O. | Le meneur choisit si le joueur perd des PtdR. Ses alliés peuvent le sauver, puis le meneur décide de la suite. |
| Obéissance | Recommandation seulement, le meneur décide sur le moment. Modifiée le 25/12/2026 : on compte les arènes dont le dresseur a au moins un badge (un badge par champion, deux champions par ville). Sans badge : jusqu'au niveau 11 ; badge de la 1re arène : 22 ; un ou deux badges de la 2e arène : 33 ; et ainsi de suite ; badges des 8 arènes : obéissance totale. |
| Évolution | Elle ne se fait jamais seule : c'est le joueur qui la déclenche quand les conditions sont remplies. |

## Dés, communication et outils du meneur

| Thème | Décision |
|---|---|
| Dés | Personne ne voit les jets, seulement leurs résultats ([S17](#s17-tirages)). |
| Communication | Un journal de partie uniquement, sans messagerie. |
| Panneau du meneur | Un écran à part, distinct de la vue des joueurs. |
| Corrections | Le meneur peut annuler pas à pas et modifier directement, mais seulement les actions faites à sa propre table. |
| Outils | Éditeur de carte, éditeur de rencontres, bibliothèque de PNJ, import depuis le tableur. |
| Contenu du meneur | Partagé par défaut entre toutes ses tables, avec une case à cocher par table. Les autres meneurs peuvent le récupérer s'ils le veulent. |

## Comptes, joueurs et personnages

| Thème | Décision |
|---|---|
| Inscription | Libre. Les mineurs sont acceptés. |
| Identifiants | Pseudo et mot de passe, sans e-mail (§13). |
| Mot de passe oublié | Le meneur génère un code temporaire de réinitialisation, seulement pour les joueurs de ses tables ; il ne voit jamais le mot de passe. |
| Modération | Signalement d'un contenu ou d'un joueur, traité par un administrateur. |
| Personnages | Un joueur peut en avoir plusieurs, même à une seule table. |
| Personnage commun à plusieurs tables | Équipe, sac et PtdR sont les mêmes partout. La position et l'heure sont propres à chaque table. |
| Niveaux d'un personnage commun | Un Pokémon déjà au-dessus du niveau prévu par le meneur d'une autre table n'y monte plus de niveau tant que le niveau conseillé de cette table ne l'a pas rattrapé. |
| Récompenses | Statistiques de joueur uniquement (pas de succès ni de cosmétiques pour l'instant). |

## Économie et Pokémon

| Thème | Décision |
|---|---|
| PtdR de départ | Fixés par le meneur. |
| Boutique | Stock illimité. |
| Relâcher | Un Pokémon relâché retourne dans sa zone d'origine. |
| Doublons | Tous permis, légendaires compris. |

## Présentation et sons

| Thème | Décision |
|---|---|
| Combat | Illustrations face à face en rangées, animations simples, aucun flash. |
| Sons | Bruitages d'interface ; musique lancée par le meneur pour toute la table. |

## Export

| Thème | Décision |
|---|---|
| Fiche de personnage | Imprimable (PDF par le navigateur). |
| Sauvegarde de la table | Fichier téléchargeable par le meneur, qui peut le recharger sur la même table en choisissant quoi récupérer ([S1](#s1-architecture), 01/01/2027). |
| Export vers le tableur | Fichier `.xlsx` à télécharger, organisé comme le tableur actuel (pas d'écriture directe dans Google Sheets, qui demanderait l'API Google). Option « Exporter mes tables » dans le cadre « Exporter mes données » de « Mon compte » : on coche la ou les tables à exporter ; l'option n'apparaît pas sans table où l'on est meneur (demande de l'utilisateur à « Code », 27/12/2026, qui remplace le Konami code). Le serveur vérifie quand même que la personne est meneur de chaque table. |

## Conséquences sur le reste du document

- **Modèle de sauvegarde** ([S1](#s1-architecture)) : les données sont séparées entre le compte (personnage, équipe, sac, PtdR) et la table (position, heure, Hameau, apparitions massives, journal, points de restauration). Une restauration remet aussi les personnages qui jouaient à la table (fiche, équipe, PC, PtdR), depuis le 27/12/2026.
- **Tirages** ([S17](#s17-tirages)) : le journal de partie affiche les résultats, jamais les valeurs des dés.
- **Comptes** (§13) : pas d'e-mail ; les phobies, données sensibles surtout pour des mineurs, ne sont visibles que du joueur et, sous forme de récapitulatif par table, de son meneur.

**Tests ajoutés**

- Un meneur de la table B ne peut ni annuler ni modifier une action faite à la table A, même sur un personnage commun (sauf par un retour à un point de restauration de sa table, depuis le 27/12/2026).
- Un Pokémon au-dessus du niveau conseillé de la table B ne gagne pas de niveau à cette table.
- L'option « Exporter mes tables » n'apparaît pas pour un compte qui ne mène aucune table, et l'appel direct au serveur est refusé.
- Avec les badges des deux champions de la 1re arène et d'un champion de la 2e, le site recommande l'obéissance jusqu'au niveau 33.
- Aucune réponse du serveur ne contient la valeur d'un dé.
<!--/docx-->
