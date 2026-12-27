# Rapport de relecture : Mecaniques.docx, Tutoriel.pdf, illustrations_speciales.txt

Conventions. DC = DOCUMENT_CODAGE.md (numéros de ligne du fichier à la date du 27/12/2026). "Meca L.n" = paragraphe n de Mecaniques.docx
(texte extrait paragraphe par paragraphe, une ligne par paragraphe ; copie : scratchpad/meca.txt). "Illus L.n" = ligne n de
illustrations_speciales.txt. "Tuto" = Tutoriel.pdf (lu en entier, relu contre docs/lectures/tutoriel.md).

Constat général. DC a déjà absorbé presque tout Mecaniques.docx (statuts version tableur, capture, Téra/Méga, apparitions massives,
camping, bricolage, concours, Centre Ranger, Capstick, échanges, quêtes, ellipse, hautes herbes, 60 titres dans la migration 0010).
Les 13 questions du rapport tutoriel.md sont toutes tranchées (DC 2548, 2692-2694, 2749-2752). Le reste ci-dessous est donc court :
ce qui manque vraiment, ce qui appuie un point resté ouvert, et quelques tensions.

---

## A. Réponses ou appuis pour des points ouverts

A1. Slice 24 (DC 1496) : « une liste à établir » des Pokémon chevauchables, « volants qui portent sans difficulté d'office ».
- Source : Meca L.90 « [Mécanique : combats aériens] Malus pour les Pokémon sur lesquels on vole. Voir la liste des Pokémon sur lesquels on peut voler. »
  et L.92 (même phrase pour « sur lesquels on surfe ») ; Meca L.65 (Capstick) « il pourra faire quelques actions (bouger ou soulever des objets lourds,
  transporter des personnages, nager…) ». Le document ne contient pas ces listes : elles sont censées exister ailleurs (colonne K du Pokédex).
- Donnée du dépôt (src/data/pokedex.json, vérifiée) : champ `movement` = « Volant » 470, « Volant, Nageur » 85, « Mâle volant » 1, « Nageur » 196 ;
  la mention « Vole difficilement » est dans le champ `description` de 26 espèces (toutes « Volant »). Donc volants sans difficulté = 555 − 26 = 529 espèces
  (+ le « Mâle volant »). Réponse par défaut : monture aérienne = `movement` contient Volant ET description ≠ « Vole difficilement » ; monture marine = Nageur ;
  monture terrestre = liste courte à écrire à la main (voir Z10 de docs/lectures/pokemon_idees.md : Tropius en mer, Lokhlass dans le désert, montagne :
  Rhinos, Galegon, Torterra, Luxray, Frison, Chevroum ; DC 2748 dit « monture de montagne : rien à coder »).
- Appui pour « capsticker un sauvage qui court à côté du train pour le chevaucher » : Meca L.65 (le Capstick fait « transporter des personnages »). Rien ne le contredit.
- Appui pour le malus du Pokémon-monture dans la poursuite : Meca L.90/92 (malus pour le Pokémon qui porte). DC l'a déjà pour vol et surf (1561, 1576) ; à reprendre
  tel quel si le sbire ou le joueur combat à dos de Pokémon sur le train.

A2. DC 1274 : « Les titres marqués « ??? » restent à définir » (Partenaire, Artiste, Médium).
- Source : Meca L.18 « Partenaire (???) », « Artiste (???) », « Médium (??? : devine le type du premier Pokémon du dresseur adverse) ».
  Seule la CONDITION d'obtention est inconnue pour les trois ; Médium a un effet connu (déjà dans la migration 0010 : « devine le type du premier Pokémon du dresseur adverse »).
  Partenaire et Artiste n'ont ni condition ni effet (désactivés dans la 0010, cf. DC 2573).
- Indice seulement (non écrit comme tel dans la source) : Meca L.32 donne aux rivaux des voies d'évolution : « pour la rivale, soit la voie de dresseuse, soit la voie d'artiste »
  (aussi DC 2653). « Artiste » pourrait donc se rattacher à la voie d'artiste de Rose, et « Partenaire » à une voie liée à l'amitié ; à ne proposer que comme question.

A3. Capstick et équilibrage (DC 248 : « +5, puis +10, +15 et +20 »).
- Source : Meca L.143 « Bonus Capstick : +5, +10, +15, +20 selon puissance capstick (refaire les calculs pour voir si c'est trop fort) » et L.146 « (à voir si c'est trop fort) ».
  L'auteur lui-même demande une vérification de ces valeurs ; DC 1916 prévoit des simulations à graine fixe mais ne cite pas la capture/Capstick dans la liste
  « baies, Centre Ranger, Crystal, Casino, cartes, prix des CT ». Appui pour ajouter « capture avec Capstick niveau 4 (+20) » aux simulations.

A4. DC 1995 / 3048 / 2450 : « natures, EV et IV plus tard ».
- Source : Meca L.148 à L.179 « [Mécanique : nature du Pokémon] (-+10% à la capture) Lancer D20 », grille 5 lignes (+Attaque principale, +Défense, +Défense Spé, +Vitesse, +PV)
  par 4 colonnes (-Attaque principale, -Défense, -Défense Spé, -Vitesse), cases numérotées 1 à 20 (1-4, 5-8, 9-12, 13-16, 17-20). La nature est « optionnelle ».
  Cela confirme que les natures de Uneon seront un tirage d20 sur 20 combinaisons (+ une stat, - une autre) et non les 25 natures officielles, et que leur effet de jeu
  de table est surtout sur la capture. DC ne note ni la grille ni l'effet (voir B3).

A5. DC 3048 : « Amitié … plus tard » (amitié Pokémon-dresseur, évolution de Briochien).
- Aucun appui dans ces sources : « amitié » dans Meca L.9 et L.32 est l'amitié PNJ-protagonistes (déjà en slice 10, DC 1213-1226). Pas de contradiction.

---

## B. Éléments absents de DC (ou seulement implicites), par section

### B-§14 / slice 12 : titres de dresseur (Meca L.17 à L.22)

B1. Aucune valeur chiffrée ni condition précise pour 53 titres sur 60.
- Constat dans le code : migration 0010, `numeric_effect` non nul seulement pour Dénicheur, Maudit, Mineur, Prof, Richard, Statik, Stratège. DC ne garde qu'une liste de noms (DC 1274 : « … etc. »)
  et quelques effets épars (Campeur et Cuisinier ×1,5, Échangeur ±30 %, Athlète ×1,2, Star ×1,2, Dénicheur, Pokéfan, Mineur, Surfer, Dresseur Aérien).
- Sans valeur dans DC ni dans le code : Combattant (« bonus force des attaques »), Éleveur (« montée de niveau plus rapide »), Infirmier (« soins rendant plus de PV »),
  Collectionneur (« bonus capture »), Évolueur (« niveau d'évolution requis baissé »), Chanceux, Pêcheur (zone bonus), Écolier, Héritier de la Méga-Évolution,
  Téracristalliseur, Pillard, Pokéfan, Pokémon Ranger (« zone bonus de Capstick »), Dresseur Aérien, Arlequin, Complice, Topdresseur (« bonus toutes attaques »), Champion d'arène,
  Touriste, et les 17 titres de type.
- Question possible : « Quelle valeur pour les titres encore sans chiffre ? »
  Réponse par défaut tirée de la source et des précédents de DC : titres de type (Exorciste, Karatéka, Kinésiste, Loubard, Marin, Mécano, Ornithologue, Pokémaniac, Savant Fou,
  Scout, Crache-Feu, Électricien, Skieur, Aromathérapeute, Dracologue, Ruinophile, Montagnard, Sage) = capacités de ce type ×1,2 (comme Statik, DC 2567-2568) ;
  Combattant et Topdresseur = ×1,1 sur toutes les attaques (à régler par simulation) ; Collectionneur +5 au jet de capture ; Éleveur +1 niveau par tranche de montée
  à la fin d'un combat ; Infirmier soins ×1,5 (comme Campeur) ; Évolueur niveau d'évolution −3 ; Arlequin ×1,2 sur chaque gain de PtdR. Tous ces chiffres sont à valider : la source n'en donne aucun.

B2. Conditions d'obtention (le site « propose », le meneur attribue, DC 1272 et 2797) : la source donne le critère mais pas le seuil.
- Citations Meca L.18-22 : « fait beaucoup de combats », « soigne souvent », « capture beaucoup de Pokémon », « utilise souvent les Poké-Tactiques », « fait souvent des échanges »,
  « pêche souvent », « campe souvent », etc. ; type : « Posséder une majorité de Pokémon de ce type (au moins deux) » ; Topdresseur : « avoir huit badges et aucun type en majorité
  dans son équipe » ; Champion d'arène : « devenir champion d'arène » ; Policier : « s'éloigne du scénario principal pour traquer les membres de Team ».
  DC n'a que l'exemple « majorité de Pokémon de type Fée » (2797).
- Question possible : « À partir de combien d'occurrences le site propose-t-il un titre ? » Défaut : compteurs sur le journal de table (DC 1272), proposition à 10 occurrences
  pour les titres « souvent / beaucoup », 20 pour « beaucoup de combats » ; titres de type : au moins 2 Pokémon de ce type et strictement plus que tout autre type dans l'équipe active.

B3. Coquilles de la source à trancher (Meca L.18-22).
- « Téracristalliseur (utilise souvent la Méga-Évolution : bonus de dommage pour attaque STABée de Pokémon Téracristalisé) » : la condition recopie celle de l'Héritier ;
  probablement « utilise souvent la Téracristallisation ». DC 1392 ne précise pas la condition. Défaut : condition = Téracristallisation fréquente.
- « Kimono (bonus évolitions) » : le mot « évolitions » désigne les évolutions d'Évoli dans le classeur (DC 2868 : bloc « evoli & evolitions »). Défaut : Kimono = bonus lié aux évolutions
  d'Évoli (valeur à définir).
- « Écolier (visite les écoles des différentes villes : apprend certaines attaques à volonté (Faux-Chage, Téra Explosion, …)) » : DC ne décrit aucune école ni liste d'attaques
  (seule mention : DC 2272, « écoles » comme type de lieu de 🪧Lieu). Question possible : « Quelles écoles, quelles attaques, une seule fois par école ? » Défaut : une école
  par ville (lieu du meneur), le meneur choisit 1 à 3 attaques « à volonté » parmi Faux-Chage et Téra Explosion et celles qu'il ajoute ; « à volonté » = enseignables hors CT, sans limite d'usage.
- Maudit : la formule (niveau de Menos au lancer de rencontre, 5+(NvMenos/5) sur Spectre) est dans la 0010 et trainerTitleForms.json mais pas dans DC. Défaut : la reporter en annexe
  de DC (slice 12) telle quelle (Meca L.22).

### B-§9 Smartphone / Pokédex (Meca L.8)

B4. « Si on demande au MJ jugement de la force (niveau) d'un Pokémon sauvage (dire s'il est plutôt faible ou fort selon son niveau par rapport aux autres Pokémon de la zone) ».
- Absent de DC (§5 et §9 ne parlent que de la fiche d'espèce, du scanner et du niveau conseillé). Question possible : « Le Pokédex du Smartphone propose-t-il une mention
  « faible / moyen / fort » pour un sauvage visible, validée par le meneur ? » Défaut : oui, calculée d'après le niveau du sauvage comparé aux niveaux de la zone
  (rencontres + visibles), affichée sur le scanner ; le meneur peut la changer ou la masquer.

B5. Meca L.13 « Carte : carte de la ville menant à l'onglet contenant les lieux de la ville et du magasin. Et Carte de la région sur le mot « Habitat » ». DC 716 a la carte de ville
et de région mais pas le raccourci depuis la fiche d'espèce (le mot « Habitat » du Pokédex ouvre la carte de la région). Défaut : oui, un clic sur « Habitat » ouvre la carte de région
avec les zones de l'espèce surlignées (seulement celles déjà visitées).

B6. Meca L.15 : générateur de nombres « équivalent de la commande .dXXX sur discord » avec « * , s, sh, shiny » ou case vide = d1000. L'alias est dans DC 2692 ; la commande textuelle
(.d20, .d1000) ne l'est pas. Question basse priorité : « Un champ de saisie rapide accepte-t-il « .d20 » ? » Défaut : non, boutons et champ N suffisent.

### B-§8 Exploration / slice 8-9 (Meca L.26-36)

B7. Ellipse (Meca L.34) : « Des objets, dégâts et niveaux supplémentaires pourront être donnés afin d'émuler cela, sans trop en faire non plus. » DC 654 et S15 ne traitent que
les niveaux et « sans trop perdre de PV ». Question possible : « L'ellipse propose-t-elle aussi des objets (drop de la route) et des PV perdus ? » Défaut : le bouton d'ellipse propose
au meneur un niveau (S15), un tirage dans les Drops de la zone d'arrivée et une perte de PV de 0 à 25 % ; tout reste modifiable.

B8. Pokémon sauvages blessés (Meca L.86 « les Pokémon sauvages peuvent se battre entre eux ou commencer le combat déjà blessés »). DC a les PV partiels pour des PNJ (2647) mais pas pour
des sauvages. Défaut : le meneur peut baisser les PV actuels d'un sauvage avant le combat (champ déjà éditable) ; pas de combat sauvage contre sauvage automatique en V1.

### B-§6/§16 Combat

B9. Flying Press : Tuto « seul Flying Press possède deux types » et DC 2692 l'a mis au plan, mais src/data/capacitesOfficiels.json le stocke avec un seul type (« Combat »)
et DC 950 ne prévoit que « type de la dernière ligne ». À signaler : le type Vol de Flying Press n'existe pas encore dans les données. Défaut : champ « type secondaire » de la capacité ;
les dégâts multiplient les efficacités des deux types sur la cible.

B10. Critique : Meca L.99 « Si 20 /d20, coup critique : puissance de l'attaque x1,5 » (c'est la puissance qui est multipliée) ; DC 286 multiplie les dégâts. Équivalent pour la plupart des cas ;
signaler seulement si le calcul diffère après arrondis (le 8 et 12 des exemples 💥Combats donnent le même résultat).

### B-§11 / slice 11 Concours (Meca L.194)

B11. Éléments non repris : (a) « Rose (dans sa tenue de concours) pourra inciter les protagonistes à prendre des photos avec son Évoli * pour les poster sur les réseaux sociaux » ;
(b) « Ingrid … expliquera qu'elle rentre à Sinnoh » si elle gagne ; (c) la peintre Actale « vient de la Commune Hiver où se trouvent les concours les plus prestigieux d'Uneon » ;
(d) « Inventez des performances pour les PNJ » (DC 1240 reprend les notes mais pas la consigne d'invention). Défaut : trois notes de scène au meneur (texte à dire), sans code.

### Scénario / événement d'ouverture (Meca L.63, mal rangé dans « Échanges »)

B12. Le paragraphe de L.63 (placé après le texte sur Crystal) décrit une scène du scénario : terrasse du café, « le propriétaire (Thierry) montera le son », « le professeur Séko s'étonnera … le Combat des Légendes »,
combat Dynamax alimenté par l'énergie d'Éthernatos, « Plateau Mnipotence » en haut du « Mont Struosité », « il ne peut pas y avoir de spectateurs directs, le combat doit être filmé de loin pour être diffusé
à la télévision », « Cynthia de Sinnoh et la maîtresse de la ligue de Uneon, Athéna ». DC ne contient ni Cynthia, ni Thierry, ni Séko, ni l'événement (seule mention : DC 2640, « Combat des Légendes » dans la liste du contenu de Scenario.docx).
Le Scenario.docx (paragraphes 495, 524-527, 539, cités ici à titre de renvoi, autre source) contient la même scène et l'équipe de Cynthia (Spiritomb, Méga-Lucario, Roserade, Milobellus, Givrali, Méga-Carchacrok).
Question possible : « Le Combat des Légendes est-il un événement scripté (drapeau + texte à dire) joué à la Métropole Igone ? » Défaut : oui, un événement E-n à la Métropole Igone (café, V4) qui pose un drapeau
`combat_legendes_vu` et, ensuite, déclenche le message de M. Framboisier sur les apparitions massives (Scenario 539, lié à la slice 17) ; pas de combat jouable (le Dynamax reste après la V1, slice 38).

### Illustrations spéciales (illustrations_speciales.txt) : §18 et annexe A.2 colonnes C et D

B13. DC n'écrit que « chromatique (colonne C) et variantes « attaquant », « mâle », « femelle » » (DC 1021, 2093). Les règles confirmées le 24/12 ne sont nulle part dans DC. À ajouter en §18 (défaut : tel quel).
- Lettres de la colonne D (classique) et C (chromatique) : * chromatique, a attaquant, m mâle, f femelle (déjà connues, Illus L.4) ; b brillant (Galopa, Décolla) / bleu (Bargantua) / brisé (Méga-Bekaglaçon) ;
  c chargé (Altaria orageux) ; d défense (Pomdrapi) / déguisé (Gambex héros) ; e électrifié (Ectoplasma Gigamax) ; j jaune (Salarsen, Méga-Salarsen) ; n nageant (Otarlette) ; p percé (Bekaglaçon) / pêche (Pêchaminus) ;
  r se reposant (Phyllali) / info (Silvallié primordial) / fiche (Écaïd) ; s scanner (Viridium) ; t totem (Méga-Tokopisco) ; u sans masque (Trépa) ; v volant (Tropius mâle, Genesect) ;
  1 et 2 apparences de Lombre ; chromatiques partiels des fusions (C Charbambin, R Rexilius, T Trépa, G Gardevoir, H Hexagel seuls) ; F « all shiny » (Muplodocus de Sinnoh) ; E et B chromatiques de Zacian et Zamazenta Gigamax.
- Règles (Illus L.8-24) : « Comptent comme « attaquant » (bouton « A » de la fiche, à la suite de l'illustration « a » s'il y en a une) : chargé, volant, scanner, nageant, totem, défense, pêche, et le « v » de Superdofin » ;
  « percé » (Bekaglaçon) et « brisé » (Méga-Bekaglaçon) restent sous le bouton « Autre » ; toutes les autres lettres restent sous « Autre » avec leur nom sous l'image ; Bouquetagne : le « e » est ignoré ;
  Ogerpon ténèbres : « v » = sans masque ; Méga/Gigamax : si l'un a une illustration particulière et pas l'autre, elle sert pour les deux (DC 425 et 1393 le disent déjà).
- Métamorph (Illus L.11-17) : « t » = transformé ; apparences = fichiers « 132+<numéro>.<k>-Métamorph-<nom> » du dossier Drive (90 au 24/12/2026), liste déroulante dans la fiche, absentes du classeur
  (passer la liste du dossier au script avec --drive-listing) ; un fichier « … Métamorph-<nom> attaquant … » est la version attaquante de l'apparence ; le bouton « A » n'apparaît que pendant qu'une apparence qui en a une est
  affichée (Parasect, Méga-Ectoplasma, Rayquaza) ; Métamorph lui-même n'a pas de version attaquante.
- Total : 32 Pokémon concernés. Anomalies corrigées : « * » de Tropius mâle, Méga-Harpaon, Déflaisan Gigamax ; deux fichiers « 132+445 » renommés Carchacrok ; Packdeux (ligne 1785) colonne C « *m », colonne D « *f », un lien chacun ;
  fichiers de Méga-Salarsen nommés « Salarsen … Gigamax ».
- Question possible : « Ces règles passent-elles dans le cahier (§18) comme spécification de la fiche (boutons A et Autre, liste d'apparences de Métamorph) ? » Défaut : oui.
- Points restés avec « ? » dans la source (Illus L.223, L.228) : « B : Zamazenta chromatique (bouclier ?) », « E : Zacian chromatique (épée ?) ». Défaut : E = Zacian, B = Zamazenta d'après les noms de fichiers
  (888.3 et 889.2), sans autre conséquence.
- Colonne O (illustrations d'origine, Illus L.252-269) : DC 481 la déclare indicative et non importée ; rien à ajouter.

### Tutoriel.pdf : apports résiduels (le reste est déjà tranché)

B14. Le seul élément non repéré dans docs/lectures/tutoriel.md : Tuto « (le logo de Pokéball dans le prologue one-shot permet de rappeler quel personnage possède des Pokéball) » est dans la question 11 du rapport ;
DC 2749-2752 ne dit pas s'il est repris. Défaut du rapport existant : indicateur facultatif propre au prologue. Je n'ai pas trouvé de décision dans DC.
Tout le reste du tutoriel (dé 1000 par défaut, jets séparés, mode manuel, sexe, capacités fond bleu, faiblesses, zone du Pokédex choisie par le meneur, tutoriel intégré) est tranché (DC 2548, 2692-2694, 2749-2752).

---

## C. Contradictions avec une décision notée (ou tensions internes révélées par les sources)

C1. Chromatique « 1 » ou « 1000 » avec le Charme Chroma. Source : Meca L.78 « sur un 1 il est chromatique si le joueur le rencontrant possède le Charme Chroma » ; L.83 « sur un 1000 (et 500 si … Charme Chroma) ».
DC 583, 600, 1956 : 777, et 1000 avec le Charme en général ; 1 et 500 avec le Charme pendant une apparition massive (« Proposition retenue »). Décision déjà prise, écart connu ; aucune question à reposer.

C2. Pokémon suiveur. DC 2882 : « Choisi par le joueur, comme dans Pokémon Let's Go ; pas en V1, à voir plus tard ». Mais DC 649 et 709 décrivent déjà un suiveur sur la carte qui ramasse des objets et qu'on peut scanner,
et Meca L.30 : « Si un Pokémon est sorti de sa Pokéball, il pourrait trouver des objets dans les différentes routes ». À clarifier avant de coder la slice 8 : suiveur = Pokémon sorti de sa Ball en V1 (pas de choix),
ou rien en V1 ? Défaut : le suiveur est « le Pokémon avec lequel le dresseur se balade » (DC 539), sans fonction de ramassage avant la décision.

C3. Capstick et laser. Meca L.65 : « Utiliser le laser sur https://excalidraw.com/ pour les sessions en ligne » (mini-jeu : pointer l'image du Pokémon avec un laser ou une lampe-torche). DC S7 (1859) :
« Oublie le laser et la lampe torche, prends ce qui est dans capture-styler-autonome.html ». Pas de contradiction réelle : la source décrit le jeu de table, le site le remplace par Capture Styler. À noter seulement pour ne pas reposer la question.

C4. Statuts. Meca L.119-129 donne une seconde version « sur table » (Brûlure 2d3 dommages, capacités −3 dégâts ; Gel d3 ; Paralysie d3 ; Confusion 5 dommages fixes). DC 294 et 1958 gardent la version tableur (« R : Oui, version tableur »).
Brûlure : la source dit « 75 % de leur puissance », DC retient Attaque × 0,75 (décision du 25/12). Pas à reposer.

C5. Source principale des images. DC 1019 (§18) décrit encore le résolveur « source principale (fichiers de C:\Users\alank\…) puis Drive », alors que S31 (DC 1033 et 1037, 24/12) tranche « Google Drive seulement, la bascule disparaît »,
et que illustrations_speciales.txt (Illus L.13-14) parle du dossier Google Drive. Tension interne de DC (le test de bascule de la source principale, DC 1028, est obsolète). À corriger dans DC, pas à demander.

C6. Chrono Ball. Meca L.140 « Chrono Ball bonus selon la durée du combat, à vous de choisir » vs formule L.146 « Chrono Ball +30 ». DC 246 a retenu +5 par tour plafonné à +30 (DC 2184). Cohérent, rien à faire.

Résultats de recherche négatifs utiles : aucune contradiction avec DC sur Bricolage (liste identique ; « Baie Citrus » devient « Baie Sitrus », DC 2629), Camping, Apparitions massives, Centre Ranger, Concours (notes 7+9, 7+4, 4+5, 8+7 reprises), Échanges (Crystal), Quêtes, Arène, Capture (formule), Téra/Méga (une utilisation par combat).
