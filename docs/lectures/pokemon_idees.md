# Lecture de `Pokemon_idees.txt` pour le site Pokémon Uneon

Les numéros de ligne renvoient au fichier `Pokemon_idees.txt` (4 635 lignes, dont 3 603 non vides). Les « § » et « slice » renvoient à `DOCUMENT_CODAGE.md` (relu par recherches ciblées : table des matières, §6, §7, §8, §14, §15, slices 7, 12, 13, 15, 18, 22, 26, 31, 33 à 36, annexes A.6, D, G et H).

Précision de méthode : j'ai lu en entier les lignes 1 à 2 120 et toutes les lignes de texte libre jusqu'à 4 635. Les lignes qui sont des catalogues de Pokémon (numéro de Pokédex puis nom, types et liens d'illustrations, soit environ 1 800 lignes entre 1 809 et 2 600, et 3 196 à 4 563) ont été parcourues par filtre : j'ai gardé les remarques d'évolution, de forme et de lieu, pas les liens.

---

## 1. Résumé du document

1. Lignes 1 à 225 : pense-bête personnel (liste de tâches, illustrations à faire, tableau des tenues par personnage, idées d'images IA). Peu utile pour le site.
2. Lignes 226 à 581 : plan du jeu (zones dans l'ordre, niveau de chaque zone, mission, mécaniques), règles de capture, d'attaque, statuts, natures (tableau 5 × 4) et liste de « classes de dresseur ».
3. Lignes 585 à 760 : tables de rencontre de départ (dés de 150, 125 et 10), famille du joueur, liste des fonctions du Smartphone, énorme liste des Pokémon de départ possibles (l. 753).
4. Lignes 768 à 1 625 : scénario détaillé ville par ville et route par route, avec **les équipes des champions (équipe d'arène puis « vraie équipe »)**, des rivaux, de Loupblanc et de la Maîtresse de la Ligue.
5. Lignes 1 653 à 1 797 : idées aléatoires (modes de jeu, qualité de vie, Poké-tactiques).
6. Lignes 1 798 à 2 600 : catalogue des Pokémon de Uneon (formes, évolutions, liens d'images), puis Mechas (2 600 à 2 659), Métamorph (2 660 à 2 716), idées de Poké Balls, badges, personnages (2 747 à 2 851).
7. Lignes 2 853 à 2 857 : variantes pour le jeu de rôle sur table.
8. Lignes 2 887 à 3 093 : pour chaque zone, niveau et liste des Pokémon rencontrables (jour, nuit, eau, saison), sans plages de dé ; 3 097 à 3 103 : listes d'emprunt de la Team des Teams.
9. Lignes 3 195 à 4 563 : index inverse « Pokémon : lieux où on le trouve ».
10. Lignes 4 564 à 4 635 : idée « style Breath of the Wild » (non retenue a priori) et début d'une liste de talents Plante classés nuls, OK, forts.

---

## 2. Boss et champions

Légende. « Niveau zone » = ligne `Nv` sous le titre de la ville ou de la route. « Niveau équipe » = `Nv` ou `~Nv` écrit au-dessus de l'équipe du champion. Le fichier ne donne **aucun niveau par Pokémon** : un seul niveau par équipe (voir questions Q2, Q3). Chaque champion a deux listes : une équipe d'arène (« Équipe ») et une « Vraie équipe [Téra tout] ». Le fichier ne dit pas quand la vraie équipe sert (voir Q1).

Le nom de badge n'est jamais donné dans ce fichier (seulement des liens d'images, l. 2 750 à 2 773). Les noms (Piment, Fossile, Mineur, etc.) viennent de `DOCUMENT_CODAGE.md` slice 18.

### 2.1 Champions d'arène, dans l'ordre de la route

| Ordre | Champion(s) | Lieu (ID CODAGE) | Types | Niveau zone | Niveau équipe | Badge (selon le fichier) | Lignes |
|---|---|---|---|---|---|---|---|
| 1 | **Solal** (Eau/Feu/Plante). Faux champion : la rivale Rose combat d'abord (Kokiyas de rivière + Tritonde prêté) | Coin Plante-au-feu (V2) | Eau, Feu, Plante | 10 | ~11 | « le champion nous donne un badge » (l. 853) | 842 à 875 |
| 2 | **Dwayne** (Roche, Uneon) ou **Charles** (Acier, Sinnoh, père de Dwayne) : on choisit lequel affronter | Regroupement Chantier (V3) | Roche ; Acier | 22 | 22 (les deux) | Badge + **orbe Téracristal** (le type dépend du badge inséré) + œuf de Mucuscule Feu (l. 999) | 990 à 1 053, 1 069 |
| 3 | **Limus** (Sol, Uneon) ou **Bastien** (Combat, Hoenn) | Côte Eau (V5) | Sol ; Combat | 38 | ~38 (les deux) | « 3ᵉ badge », combat sur des îlots, thème Surf (l. 1 159) | 1 151 à 1 202 |
| 4 | **Roy / Drago** (Dragon, Uneon) ou **Éole / Carolina** (Vol, Unys) | Val Sahérienne (V6) | Dragon ; Vol | 49 | ~49 (les deux) | Badge ; le champion propose d'apprendre la Méga-évolution (l. 1 262) | 1 252 à 1 303 |
| 5 | **Marie-Line** (Fée, Uneon) ou **Jeannine** (Poison, Kanto, sa petite-fille) | Bourgade Âge-Lointain (V7) | Fée ; Poison | 57 | 57 (les deux) | 5ᵉ badge (l. 1 331). Marie-Line meurt dans le scénario après le combat (l. 1 334) | 1 325 à 1 375 |
| 6 | **Wayne** (Ténèbres, Uneon, joue « le coupable ») ou **Violette** (Insecte, Kalos, « l'innocente » si on l'accuse à tort) | Cité Les Viseurs (V8) | Ténèbres ; Insecte | 64 | ~66 (les deux) | « Obtention du 6ème badge » (l. 1 396) | 1 386 à 1 440 |
| 7 | **Polaris** (Glace, Uneon) ; **Inezia** (Électrique, Unys) participe au concours | Commune Hiver (V9) | Glace ; Électrique | 71 | ~73 (les deux) | Non précisé (arène = concours, bonus ou malus selon les juges, l. 1 468) | 1 460 à 1 495 |
| 8 | **Adèle** (Spectre) + **Arthéon** (Normal), ou **Lévy et Tatia** (Psy, Hoenn) : combat en duo | Hameau Diable (V10) | Spectre + Normal ; Psy | 77 | 77 (les deux) | « dernier badge » (l. 1 512) | 1 507 à 1 565 |

Remarques :

- Dans chaque ville, le fichier prévoit **deux champions interchangeables** (un de Uneon, un venu d'une autre région). Le plan de départ (l. 231 à 245) le dit aussi : « ville arène 3 (sol) ou Bastien (combat) », etc.
- Ville 4 : l. 1 261 hésite sur qui est « le champion de la ville » (Éole, Vol) et qui est « le visiteur » (Roy, Dragon). Les l. 1 262 et 1 288 parlent de Drago (Dragon) et Carolina (Vol). Les noms Roy et Drago désignent probablement le même personnage (hypothèse, à confirmer, Q5).
- Ville 7 : l. 1 349 appelle la « vraie équipe » de Marie-Line « utilisée par Jeannine ».
- Ville 7, Inezia : une seule liste de 6 Pokémon, notée « ~Nv 73 et vraie équipe » (l. 1 489), sans équipe d'arène distincte.
- Ville 8 : les équipes sont écrites avec des suffixes `g` (gentil, Arthéon) et `f` (fantôme, Adèle) ; ex. « 1g. Kangourex mâle / 1f. Kangourex femelle » (l. 1 516 à 1 547). Les Pokémon alternatifs sont entre parenthèses.
- Téracristal des champions : Solal non précisé ; Dwayne et Charles [Téra Roche, Sol ou Acier] ; Limus et Bastien [Téra Sol, Eau ou Combat] ; Éole et Roy [Téra Vol ou Dragon] ; Marie-Line [Fée, Vol ou Poison] ; Jeannine [Fée ou Poison] ; Wayne [Ténèbres, Combat, Normal et Spectre] ; Violette [Insecte et Plante] ; Polaris [Glace ou Eau] ; Inezia [Électrique ou Acier] ; ville 8 [Téra tout]. Les « vraies équipes » sont toutes en [Téra tout].

### 2.2 Autres combats importants avec équipe ou rôle précisé

| Boss | Lieu | Équipe ou description | Niveau | Lignes |
|---|---|---|---|---|
| **Luther (rival)**, équipe du début | Bourg Saint Fines-Herbes | Ponyta, Pâtachiot, Lilliterelle, Emiga, Vivaldaim mâle, Frigodo | non précisé (zone Nv 5) | 924 à 930 |
| Luther, « route amitié » | fin de partie | Décolla, Panteckel (Méga), Gambex héros, Dramolga, Cryptidaim, Glaivodo | non précisé | 932 à 938 |
| Luther, « route solitaire » | fin de partie | Trépa (ou Cavalypse s'il revient sur le droit chemin), Briochien, Gambex ninja, Dramolga, Cryptidaim, Glaivodo (Méga) | non précisé | 940 à 946 |
| Luther, combat « raid » : tous les joueurs contre lui avec un seul Pokémon chacun, car il a de l'essence d'Éthernatos | Val Sahérienne | non précisé | zone Nv 49 | 1 257 |
| **Rose (rivale)** au fil de l'aventure | divers | Pijako→Harpaon, Kokiyas de rivière→Crustatrice (voie artistique), Mammochon, Évoli (évolution au choix du meneur), Chaglam→Chadorable, Gribouraigne→Tag-Tag→Gorifitti (voie artistique) | non précisé | 976 à 983 |
| **Loupblanc** (antagoniste) | « d'ici la fin du jeu » | Avada→Kedavra, Ho-Oh de Uneon, Hoopa déchaîné de Uneon, Celebi de Uneon, Éthernatos forme boost, Yveltal forme vitale | non précisé | 1 057 à 1 063 |
| **Athéna**, Maîtresse de la Ligue | Ligue (après 8 badges, cf. CODAGE slice 12) | Gardevoir fusionné (Méga, forme changeante), Feuvalier (Méga ou Gigamax), Munja (Méga), Exagide (Méga), Aphrodisc (Méga), Dogrino (monture). Elle se bat à dos de Dogrino | non précisé | 1 594 à 1 604 |
| **Sherman**, pêcheur légendaire (équipe de boss secret) | Bourg Saint Fines-Herbes puis bataille finale | Pokémon cités l. 792 à 802 : Léviator de rivière chromatique, Wailoch, Milobellus de rivière, Carchacrok ressuscité, Phione, Froussardine, Hastacuda, Hyporoi, Piratross, Tropius femelle, Sepiatroce de rivière | non précisé | 791 à 802 |
| Boss de l'Épave Enture : Mosamort | Épave Enture (D2) | seulement le nom | zone Nv 60 | 1 249 |
| Boss final : Arceus (puis Giratina-Éthernatos) | Colonnes Lances, Monde distorsion | combat « raid » où Arceus perd des PV à chaque tour ; 18 Pokémon des 18 types pour renforcer les plaques d'Arceus (l. 1 612) | zone Nv 80 puis « Nv 90 ? » | 1 588, 1 612 à 1 615 |
| Boss Team Rocket avec Métamorph, Hélios (Galaxie), Max (Magma), Arthur (Aqua), Nikolaï (Plasma), Elsa-Mina (Æther), Dianthéa, N, Lysandre (Flare) | sur la route | seulement des rôles dans l'histoire | non précisé | 1 158, 1 262, 1 444, 1 466, 1 572 |

### 2.3 Niveaux et ordre des zones (pour le niveau conseillé, S15)

Les niveaux de zone sont **déjà indiqués deux fois** dans le fichier : plan (l. 270 à 449) et liste des Pokémon par zone (l. 2 887 à 3 093). Ils concordent.

| Ordre CODAGE | Zone | ID | Niveau | Remarque | Lignes |
|---|---|---|---|---|---|
| 1 | Bourg Saint Fines-Herbes | V1 | 5 | | 273, 2 888 |
| 2 | Plaine Conscience | R1 | 8 puis 13 (deux passages) | l. 2 880 propose aussi un niveau selon le nombre et le niveau des Pokémon du joueur | 280, 2 895 |
| 3 | Coin Plante-au-feu | V2 | 10 | champion ~11 | 288, 2 903 |
| 4 | Forêt Alizé | R2 | 18 | | 294, 2 911 |
| 5 | Regroupement Chantier | V3 | 22 | champions 22 | 301, 2 920 |
| 6 | Mine de rien | R3 | 26 | | 309, 2 928 |
| 7 | Métropole Igone | V4 | 30 | pas d'arène (concours) | 316, 2 935 |
| 8 | Ligne Ifuge | R4 | 34 | | 332, 2 950 |
| 9 | Volcan Fer | D1 | 45 | détour facultatif | 342, 2 958 |
| 10 | Côte Eau | V5 | 38 | champions ~38 | 345, 2 964 |
| 11 | Canal Terre | R5 | 45 | | 351, 2 972 |
| 12 | Épave Enture | D2 | 60 | détour, boss Mosamort | 363, 2 981 |
| 13 | Val Sahérienne | V6 | 49 | champions ~49 | 370, 2 987 |
| 14 | Désert aux ions | R6 | 53 | | 380, 2 994 |
| 15 | Bourgade Âge-Lointain | V7 | 57 | champions 57 | 390, 3 002 |
| 16 | Marais Veur | R7 | 60 | | 398, 3 010 |
| 17 | Cité Les Viseurs | V8 | 64 | champions ~66 | 403, 3 017 |
| 18 | Pente Nue | R8 | 68 | | 413, 3 024 |
| 19 | Commune Hiver | V9 | 71 | championnes ~73 | 418, 3 031 |
| 20 | Mont Strueux (écrit « Mont Struosité » dans le CODAGE) | D3 | 85 | détour, grêle constante | 424, 3 038 |
| 21 | Cimetière Rance | R9 | 74 | | 427, 3 047 |
| 22 | Hameau Diable | V10 | 77 | champions 77 | 431, 3 053 |
| (hors liste) | Fondation Æther (île) | — | non précisé | seulement Type:0, Genesect | 437, 3 060 |
| 23 | Colonnes Lances | S | 80 | Dialga + Arceus | 442, 3 063 |
| 24 | Monde distorsion | MD | 90 ? | point d'interrogation dans le fichier | 448, 3 068 |
| (créée par le joueur) | Hameau de lait | — | « Nv ?? » | dépend des zones construites | 359, 3 071 |

Observation : sur la route principale, le niveau de zone et celui du champion de la ville suivante vont de 5, 10, 22, 38, 49, 57, 64, 71, 77, 80 : les routes se situent entre deux (R1 8 à 13, R3 26, R4 34, R6 53, R7 60, R8 68, R9 74). Les détours (Volcan Fer 45, Épave 60, Mont Strueux 85) sont **au-dessus** du niveau où on les rencontre.

---

## 3. Exigences du site non couvertes par `DOCUMENT_CODAGE.md`

Format : « citation courte » (ligne) → section de rattachement → ce qu'il faut ajouter.

### 3.1 Boss, niveaux et progression (priorité)

| # | Exigence | Rattachement | À ajouter |
|---|---|---|---|
| B1 | Les équipes de tous les champions, rivaux, Athéna, Loupblanc, Sherman (l. 855 à 1 604). Le CODAGE ne décrit que la règle « équipe N badges » (slice 12, test l. 1 255) et S15 renvoie à `Pokemon_idees.txt` pour le niveau du prochain champion | S15, §6, slice 12 | Un fichier `bosses.json` (voir section 6) avec, par champion, **deux équipes** (arène / vraie équipe), les types Téra possibles, le niveau d'équipe. Préciser quelle équipe sert à quel moment (Q1) |
| B2 | « champion d'arène : rematches » (l. 1 738), « arènes pas uniquement selon le type, mais aussi une mécanique, un thème, un mini-jeu » (l. 1 734) | slice 12, slice 36 | Rematch : champion avec équipe de niveau supérieur. Thème d'arène par ville (Q9) |
| B3 | « open world, avec niveau des Poké et dresseurs et champions dépendant du niveau du héros » (l. 1 730) | S15 | Décider si le niveau du champion s'adapte au niveau moyen des joueurs de la table (voir Q3). Sinon le niveau conseillé de S15 est une valeur fixe par champion |
| B4 | « il faut 8 badges pour entrer dans la ligue » alors que « peut-être plus de 8 arènes » (l. 1 736) | slice 12, §14 (badges 8 maximum) | Le CODAGE (slice 18) prévoit **15 badges Téra**, pour 8 villes (8 villes, 15 champions). Définir : un badge par champion ou par ville (Q4) |
| B5 | Deux champions par ville dont on affronte « celui qu'on veut » (l. 1 069) | slice 12 | Le meneur choisit quel champion joue ; les équipes des deux sont stockées. Combat en duo possible : ville 8 (l. 1 512) |
| B6 | Combat « raid » : « Être obligé de s'y mettre à plusieurs pour battre Luther », « un seul Pokémon contre toute l'équipe » (l. 1 257) ; Arceus perd des PV à chaque tour (l. 1 615) | §6 (« deux contre un pour les boss »), slice 31 | Un mode « raid » : un Pokémon par joueur, plusieurs joueurs contre un boss, PV du boss qui baissent à chaque tour |
| B7 | Combats en enchaînement : « plutôt que x combats de 1 pokémon, faire un combat de x pokémon » (l. 1 775) | §6 | Option « enchaînement de dresseurs en un seul combat » |
| B8 | Variations de l'équipe du rival selon l'amitié (routes amitié / solitaire, l. 924 à 946 ; évolutions par amitié, l. 921) | slice 10 (amitié) | Données du rival Luther par route ; le niveau d'amitié est déjà noté par le meneur (CODAGE l. 1205). Ajouter les deux équipes de fin de partie |
| B9 | « Pouvoir passer le tuto de capture » (l. 820 à 821) ; « pouvoir skip les tutos » (l. 1 742) | Tutoriel | Un réglage « sauter le tutoriel » par dialogue (le CODAGE cite le Tutoriel, mais pas ce choix) |

### 3.2 Zones, scénario, lieux

| # | Exigence | Rattachement | À ajouter |
|---|---|---|---|
| Z1 | Tables de rencontre de départ en d150 / d125 / d10, avec **quatre variantes** (jour/nuit × printemps-été / automne-hiver), visibles et eau séparés (l. 590 à 716) | §7 | Les saisons font changer les rencontres (Larveyette, Couverdure, probabilités). Vérifier que l'import des onglets de zones sait lire une condition de saison (CODAGE A.4 ne cite que visible / hautes herbes / eau / jour / nuit). Les tables du fichier sont des exemples pour V1 ; comparer avec le tableur |
| Z2 | Météo constante par zone : Zénith (Ligne Ifuge, l. 2 951), Pluie (Côte Eau, l. 2 965), Tempête de sable (Désert, l. 2 995), Grêle (Mont Strueux, l. 3 039) | §8 (météo de zone) | `weather` par zone dans `zones.json` |
| Z3 | Rencontres selon un scénario précis : Mewtwo (Métropole, l. 2 941), Mew (l. 3 103), Genesect et Type:0 (Fondation Æther, l. 3 061), Oizarbi « si secret dévoilé » (l. 2 999), Jirachi « si on a construit toutes les zones » (l. 3 076) | §7 (drapeaux de scénario), slice 12 | Condition `flag` sur une ligne de rencontre (au-delà de jour/nuit) |
| Z4 | Retour arrière : « pour revenir dans une zone déjà visitée, on peut capsticker un Pokémon Vol… le vol ne peut se faire qu'en arrière » (l. 472, 1 139) | Slice 29 | Déjà couvert par la slice 29. Ajouter seulement la règle « zone déjà visitée » (drapeau de visite par table) |
| Z5 | Fondation Æther : île avec infiltration, Type:0, clé USB, Genesect (l. 437 à 440, 1 568 à 1 576) | §7 (liste de zones, l. 596) | Zone sans identifiant dans la liste de zones du CODAGE ; ajouter un ID (ex. `E`) et son scénario d'infiltration (Q6) |
| Z6 | Mini-jeu à Métropole Igone : « Tour de Combat : combats de plus en plus durs avec des règles spéciales selon étage (poké d'emprunt, efficacité des types inversée, affliction d'état aléatoire, perte de vie au fur et à mesure, attaques aléatoires, horde 5v1) » (l. 320) | Slice 22 / S43 | S43 propose des séries de 7 combats à niveau 50. Ajouter les règles spéciales par étage et la récompense à chaque étage |
| Z7 | Casino : machine à sous, blackjack, roulette, dés, **pari de course de Pokémon**, loterie, poker, mémoire ; planque de la Team des Teams ; entrée avec une fausse moustache du concours ou le foulard Team Skull (l. 319, 1 112) | Slice 21, 26 | L'accès par objet (moustache, foulard) n'est pas dans le CODAGE (slice 26 parle du rang). Ajouter la clé d'accès au repaire |
| Z8 | Train : « course train : stat de vitesse du pké + résultat à un minijeu » (l. 335, 355) ; plus course Pokéathlon | Slices 11, 24 | Formule de course : vitesse du Pokémon + résultat du mini-jeu (le CODAGE slice 24 ne parle que de poursuite) |
| Z9 | Épave Enture : aventure avec des pirates qui sont des fantômes, pépites vendues plus cher au musée, mini-jeux qui font jouer la taille ou le milieu du Pokémon (l. 365 à 367) | Slice 28 | Tableau « caractéristique du Pokémon : utilité » (petit = se faufiler, volant, nageur) |
| Z10 | Pokémonture / monture par zone : Tropius (mer), Lokhlass (désert), « Pokémonture ? » (montagne) (l. 915, 1 455) | Slice 25, 13 | Une monture de montagne n'est pas définie (Q7) |
| Z11 | Cartes en pixel art, « bulles au-dessus des personnages qui ont quelque chose à dire » (l. 471, 1 716), PNJ de la « Métropole » à partir des illustrations « 2mi_ » (l. 326) | §8, S18 | Indicateur de dialogue disponible sur la carte ; liste des figurants |
| Z12 | Ville d'origine : « la rendre off limit au bout d'un moment », la détruire et la reconstruire, puis la retrouver nostalgique (l. 731, 766) | Slice 12 | Drapeaux de scénario « ville d'origine accessible / détruite » (« pas sûr » dans le fichier) |
| Z13 | Mini-jeu mine, Mini-jeu ranch, festival, enquête, tower defense, théâtre | Slices 15, 13, 30, 33 à 35 | Couverts. Le fichier ajoute seulement : mine avec Porygon (1 PV), Charbambin (9 à 10 PV) etc. (l. 1 002 à 1 008), identique au CODAGE sauf plage 2 à 10 vs 9 à 10 (déjà tranché Q8 du CODAGE) |

### 3.3 Capstick, Ranger, Team

| # | Exigence | Rattachement | À ajouter |
|---|---|---|---|
| C1 | **Calendrier des améliorations du Capstick par Centre Ranger** : R2 (contrôle temporaire, détection d'évolution, +5, numérisation vers le PC), R5 (+10, eau, double-types), R6 (laser, snatching, purification, analyse du taux de capture), R8 (+15, capture à plusieurs, recherche d'un Pokémon précis, numérisation du PC vers le terrain) (l. 298, 352, 381, 414) ; +20 ensuite (l. 495) | Slice 13 (« ordre à fixer avec le scénario ») | `capstick-upgrades.json` : ordre fixé par le fichier. Voir Q10 |
| C2 | « capture à plusieurs (nécessaire à la capture de Légendaire+) » (l. 1 454) ; légendaires capturables seulement avec l'amélioration finale | §4 (CODAGE l. 250), slice 13 | Lier l'amélioration « capture à plusieurs » (R8) à la capture des Légendaires |
| C3 | Pokémon obscurs, snatching, purification, Pokéballs d'emprunt verrouillées si on trahit la Team (l. 902, 1 320 à 1 321) | Slice 26 | Aucune mention de « Pokémon obscur » dans le CODAGE : état « obscur » (plus fort, moins contrôlable, snatchable par les Rangers), verrou des Poké Balls d'emprunt et quête pour le lever |
| C4 | Centre Ranger = pension : 2 Pokémon laissés pour des missions, « en échange de points de réputation », œuf possible (l. 905) | §15 / S26 | Concordant. Le fichier dit **2 Pokémon** maximum ; le CODAGE ne donne pas de limite |
| C5 | Capstick « encens » : plage de dé bonus (d120→d150, résultat 121 à 150 = type recherché) (l. 904) | Slice 13 | Algorithme précis de la plage bonus (le CODAGE dit « plage bonus de rencontre » sans formule) |
| C6 | Appel à un contact en mission discrète → horde (l. 1 075) ; mission Ranger par ville et route (« une mission ranger secondaire » dans toutes les villes et routes, l. 207) | Slice 10 | Données de missions Ranger par zone (rien dans le CODAGE : 2 occurrences seulement de « mission Ranger ») |
| C7 | Rangers nommés par route : Primo et Clara, Seth (R2), Azurien et Laurie, Fran et Roger (R5), Mona et Gérard (R6), Lunick et Solana (R8) (l. 885, 1 212, 1 242, 1 311, 1 456) | Slice 13 | Personnages des camps |

### 3.4 Règles de jeu

| # | Exigence | Rattachement | À ajouter |
|---|---|---|---|
| R1 | **Obéissance** à la 6G+, soins de statuts, esquive selon bonheur / amitié du Pokémon (l. 391, 1 708) | §6, tableau « Obéissance » (l. 1 950) | Le CODAGE gère l'obéissance par badges. Ajouter la mécanique « amitié du Pokémon » (cours de Hula, l. 391) : soigner un statut, éviter une attaque. Aucun « bonheur » dans le CODAGE |
| R2 | Capture automatiquement réussie « si le Pokémon souhaite rejoindre l'équipe (pas forcé par le Capstick) » (l. 497) ; baisse de difficulté en « comprenant leur mode de vie » (nourriture qu'ils aiment, l. 4 568) | §4, slice 2 | Un drapeau « veut rejoindre » par Pokémon sauvage, décidé par le meneur |
| R3 | Natures : 10 % d'avoir une nature à la capture, tableau 5 × 4 numéroté 1 à 20 (+ une stat, − une stat) (l. 515 à 521) ; 12 natures « braves » et 13 « lâches » (l. 2 256, 2 257, 3 931, 3 932) | Décision « natures plus tard » (l. 1 945) | Fichier `natures.json` prêt pour plus tard. Les listes braves / lâches servent à l'évolution des Scalpion (Nature Braves : acier/combat ; lâches : acier) |
| R4 | **Classes de dresseur par type dominant** (Exorciste Spectre, Karatéka Combat, Kinésiste Psy, Loubard Ténèbres, Marin Eau, Mécano Acier, Ornithologue Vol, Pokémaniac Normal, Savant Fou Poison, Scout Insecte, Crache-Feu Feu, Électricien, Skieur, Aromathérapeute, Dracologue ; Ruinophile ; Montagnard ; Sage Fée ; Kimono ; Touriste) (l. 556 à 576) | Slice 12 / §14 | Le CODAGE liste 25 titres + « etc. » et **aucun titre par type**. Ajouter ces 20 titres (condition : majorité d'au moins deux Pokémon du type) |
| R5 | Titres du fichier absents du CODAGE : Partenaire (???), Artiste (???), Médium, Saltimbanque, Écolier (apprend Faux-Chage, Téra Explosion…), Top dresseur (8 badges et aucun type en majorité), Complice, Pokéfan, Surfer… (l. 523 à 555) | §14 | Comparer. Le CODAGE a en plus Mineur, Arlequin, Dénicheur (nouveaux). Voir Q11 |
| R6 | Poké-tactiques : Prépare !, Esquive !, Contre-attaque !, Tu peux le faire ! (l. 1 781) | S51 | Concordant. Aucune action |
| R7 | Idées de modes : Nuzlocke avec légendaire maudit (Méga-Yveltal, l. 1 722 ; shinigami uniquement en Nuzlocke, l. 1 663), mode « équipe randomisée après chaque combat » (l. 1 752), boss avec 4 types de Métronome (l. 1 753) | Slice 36 | Le CODAGE couvre le Nuzlocke simple. Ajouter la malédiction qui touche seulement le personnage, et le mode randomisé (en option, après la V1) |
| R8 | Un « Pokédex partiellement rempli dès le début » et utilisable en combat (l. 1 728) ; « jugement de la force du Pokémon (plutôt faible / fort), est-il prêt d'évoluer, lieux de rencontre » (l. 741) | §5, §9 | Le CODAGE n'a ni jugement de force ni « prêt à évoluer » dans le Pokédex du Smartphone |
| R9 | Pokédex : échange de données avec des PNJ dex-holders sur des Pokémon d'autres régions (l. 1 726) ; professeurs qui réagissent à la complétion, certificats, Charme Chroma, Charme Œuf, zone de Pokémon rares si tous vus (l. 1 748) | §5, §17 | Récompenses de complétion du Pokédex (absentes du CODAGE) |
| R10 | Choix du premier Pokémon envoyé en combat (équipe ou à chaque combat, capacité à débloquer) ; partage d'expérience activable (l. 1 673, 1 675) ; surnom = montée d'XP plus rapide | §6, §15 | Option « premier envoyé » et partage d'XP (le CODAGE ne parle ni de Multi Exp ni de surnom) |
| R11 | Miel ou Doux Parfum : zone bonus du dé de rencontre, puis dé pour les visibles (l. 488, 728) | §7 | Le CODAGE dit « fait apparaître un Pokémon visible ». Reprendre la formule en zone bonus |
| R12 | Efficacité des types affichée sur l'attaque (7G) ou table des types dans les objets (l. 1 712) | §6 | Option d'affichage |
| R13 | Talents : liste des talents Plante classés Nuls / OK / Forts (l. 4 617 à 4 634) | §16 | Tableau `ability-tiers.json` (volontairement partiel : seul le type Plante est écrit) |
| R14 | « ajouter l'épice bonus dans les statuts ? » (l. 202) ; épice bonus obtenue au jardin public, bonus à la cuisine du camping (l. 784) | §17, slice 9 | Décider si l'épice bonus apparaît sur la fiche du Pokémon (Q non tranchée dans le fichier) |

### 3.5 Récompenses, objets, économie

| # | Exigence | Rattachement | À ajouter |
|---|---|---|---|
| O1 | Objets de départ : 2 Faiblo Ball, 2 Potion, 1 CT, 1 Repousse ; Canne à pêche + 1 leurre d'un type aléatoire (Sherman) ; CT Faux-Chage (dresseurs de la route 1) ; Soin Ball (infirmière Joëlle) (l. 780 à 789, 833) | §14, §17 | Inventaire de départ et récompenses des premiers PNJ. Le CODAGE ne cite pas Faux-Chage (0 occurrence) |
| O2 | Charme Ovale = récompense de concours de Métropole Igone, Charme Chroma = concours de Commune Hiver, « autres propositions Charme Exp » (l. 1 111) | Slice 11 | Récompense par concours. Le CODAGE ne cite le Charme Ovale qu'une fois (non rattaché au concours). « Charme Ovale permettant aussi d'avoir des œufs d'une espèce spécifique ? » (l. 205) |
| O3 | Orbe Téracristal + œuf de Mucuscule Feu donnés par les champions de V3 (l. 999) ; Mégaphone du père ; foulard Team Skull ; fausse moustache ; Rouleaux Wushours au Pokéathlon ; cartouches de Motisma (magasins, casino) (l. 319, 587, 733, 2 944) | Slices 15, 18, 26 | Liste d'objets-clés à relier à leurs événements |
| O4 | Magasins : leurres de pêche, baies, cartouches de Motisma, Nectar Plumeline, masques d'Ogerpon, bonbons Mordudor, fossiles, citrouilles Verpom, Roche Royale (Couronne Roigada), Trousselin (l. 587) | Slice 5 | À répartir dans les magasins par ville (le CODAGE renvoie au tableur) |
| O5 | **Points de réputation** : gagnés en battant des dresseurs ou en bonnes actions ; perdus en perdant un combat ou en prenant des objets au magasin (l. 782) | §17 | Règles de perte de PtdR sur défaite et sur vol. Le CODAGE a « Équipe entière K.O. : le meneur choisit si le joueur perd des PtdR » ; ajouter le vol en magasin |
| O6 | Drop : « les pokémon battus ou capturés laissent tomber un objet » (l. 727) ; drops de Pokémon (champignon de Paras, l. 4 601) | §6 | Couvert (drop de zone) |
| O7 | Travailleurs récupérés « comme dans BotW » pour construire la ville ; pétitions pour construire (l. 1 219, 1 238) | Slice 27 | Source de main-d'œuvre : PNJ recrutés (le CODAGE ne parle que d'argent et de lieux) |

### 3.6 Narration, PNJ et personnages

| # | Exigence | Rattachement | À ajouter |
|---|---|---|---|
| N1 | Famille du protagoniste : mère Professeur Cerise (Roucool de Uneon), père Framboisier (animateur radio, Mégaphone), sœur Pomme ; rival Luther, rivale Rose, héros « Johnny/Unity » par défaut (l. 733 à 738) | Slice 12, §14 | Données de PNJ de la famille et noms par défaut du héros. 0 occurrence de Luther et de Cerise dans le CODAGE (3 de Rose) |
| N2 | Marché de départ : enquête sur un Chacripan voleur (nuit : filature ; jour : il dort) (l. 782) | Slice 12 | Quête d'entrée du scénario |
| N3 | Tuto pêche avec le pêcheur Sherman, légendaire, boss secret, qui aide à la bataille finale (l. 789 à 802) | Slice 7 | Le CODAGE ne nomme pas Sherman |
| N4 | « selon à quel point on befriend des dresseurs, il y aura une pseudo-solo run et une friendly run » (l. 1 585 à 1 590) ; conseil des 4 (Sherman, Cerise, Crystal, Beladonis) (l. 1 592) | Slice 10, 31 | Nombre de combats du combat final dépendant du nombre de PNJ aidés |
| N5 | Rejoindre ou non la Team : « les personnages gentils se comporteront en antagonistes s'il est habillé en Team Skull/Rocket » (l. 1 320) | Slice 26 | Drapeau « en uniforme de Team » qui change l'attitude des PNJ |
| N6 | Phobies : demander lesquelles avant d'envoyer des illustrations de Pokémon (l. 482) | §13 | Couvert (filtre de phobies) |
| N7 | Réseau social : « photos postées pour gagner des points de réputation » (l. 474) ; bonus « Saltimbanque » | §9, S21 | Couvert |
| N8 | Statistiques de dresseur (« est-ce que je fais un système de stats pour le dresseur ? », l. 485) | §14 | Question ouverte du propriétaire, non tranchée (Q12) |
| N9 | Sauvegardes automatiques + manuelles, plusieurs slots (l. 1 698, 1 744), reprise avec résumé du scénario (l. 1 718) | §11, slice 12 | Couvert pour la sauvegarde ; ajouter le « résumé du scénario à la reprise » |

### 3.7 Idées à écarter ou à repousser (pour mémoire)

- « Style de jeu Breath of the Wild » (l. 4 564 à 4 603) : fusion de Pokémon, capacités liées aux types, craft. Rien de cela n'est repris dans le CODAGE ; à confirmer comme hors périmètre (Q13).
- Mode multijoueur, mini-jeu avec Pokémon jouable, nostalgia goggles, sprites des régions passées (l. 1 684, 1 694, 1 696) : hors périmètre de la V1.
- « dans pokedex, mettre pourcentage de rencontre ? (ça m'a l'air chiant et lourd) » (l. 113) : rejeté par le propriétaire lui-même.

---

## 4. Contradictions avec `DOCUMENT_CODAGE.md`

| # | `Pokemon_idees.txt` | `DOCUMENT_CODAGE.md` | Commentaire |
|---|---|---|---|
| K1 | « Brûlure : 2d3 dommages à chaque tour. Les attaques font 2 dégâts de moins » ; « Gel : 1d3, sur un 3 : dégèle » ; « Paralysie : 1d3, sur un 1, ne peut pas attaquer » ; « Confusion… 5 dommages » (l. 505 à 511) | « Brûlure 1/16 des PV max par tour et puissance × 0,75 ; Gel 20 % de dégel ; Paralysie 25 % ; Confusion… 1/12 des PV max » (l. 293) | Deux versions des statuts. Poison (1/8), Poison grave, Sommeil (d3 + 1) et Amour (pair) concordent. Le CODAGE cite « version tableur de Mecaniques.docx », donc plus récente |
| K2 | Capture : PV < 75 % +10, 50 % +20, 25 % +30, 1 PV +35 (l. 493, 721) | Capture : + arrondi((PV max − PV) / 2,7) (l. 244, 2 133) | Formules différentes. Le CODAGE tient compte du tableur et de `Mecaniques.docx` |
| K3 | Détour 3 s'appelle **Mont Strueux** (l. 424, 1 497, 3 038) | « Mont Struosité » (l. 596) | Une des deux graphies est une coquille |
| K4 | Capture automatiquement réussie « si le Pokémon souhaite rejoindre l'équipe (pas forcé par le capstick) » (l. 497) | Capture réussie si résultat ≥ 90 (l. 244), sans exception | Le CODAGE n'a pas d'exception « veut rejoindre » (voir R2) |
| K5 | Tour de Combat avec règles spéciales par étage (l. 320) | S43 : 7 combats, tous les Pokémon à niveau 50, sans soin (l. 1 418) | S43 est une suggestion à valider ; elle ignore les règles spéciales |
| K6 | À la fin du jeu : « tournoi pour décider du nouveau Maître de la Ligue parmi les joueurs, idem pour le champion de l'arène du Hameau De Lait » (l. 1 620) | Slice 36 : le joueur devient Champion d'arène de la **Bourgade Âge-Lointain**, ou du Hameau de lait (l. 1 645) | Bourgade Âge-Lointain a pour champion Marie-Line, qui meurt dans le scénario (l. 1 334) : cohérent, mais le tournoi de la Ligue n'est pas dans le CODAGE |
| K7 | « il faut 8 badges pour entrer dans la ligue » ; « un badge » par ville (l. 853, 1 736) ; « badge d'arène inséré dans l'orbe » | 15 badges Téra (slice 18, l. 1 353), badges « 8 maximum » (l. 867), obéissance X × 11 (jusqu'à 88 avec 8 badges) | Le CODAGE a 15 badges pour 15 champions mais limite l'affichage à 8 ; le fichier prévoit deux champions par ville dont **un seul** est affronté (l. 1 069). Si on gagne 1 badge par ville, la formule X × 11 va jusqu'à 88 |
| K8 | Niveau de départ : le joueur choisit un starter, le niveau de la zone de départ est 5 (l. 274) | Niveau de départ : 1, 2 ou 5 selon le scénario (l. 860) | Concordant pour la campagne (5) |
| K9 | Starter : « n'importe quel Pokémon de Uneon (ou non ?), non évolué… ni Type:0 ni Métamorph de Uneon » (l. 738) ; « le starter aura Faux-Chage par défaut » (l. 2 854) | Région du starter : Uneon, Classique, Alola, Galar, Paldea ou Hisui (l. 856) ; Faux-Chage non cité | Le fichier lui-même hésite (« ou non ? ») ; les évolutions et légendaires exclus ne sont pas listés dans le CODAGE |
| K10 | « Il y a autant de Pokémon sauvages par combat qui apparaissent que de joueurs… peuvent demander de re-roll » (l. 2 855) | « Personne ne voit les dés » (S17, l. 616), tirage unique par le serveur, « un joueur ne peut pas relancer pour obtenir mieux » (l. 589) | Le re-roll demandé par les joueurs contredit la règle « pas de relance ». À arbitrer (Q14) |
| K11 | Titres (classes) : « Kimono (bonus évolutions) », « Touriste », « Médium », « Saltimbanque » (l. 575 à 576, 543, 550) | Liste de 28 titres sans ceux-là mais avec Mineur, Arlequin, Dénicheur (l. 1 251) | Les deux listes ne coïncident pas ; Mecaniques.docx est plus récent |
| K12 | Départ : « 2 Faiblo Ball, 2 Potion, 1 CT, 1 Repousse » (l. 781) | Faiblo Ball : bonus +10 si niveau ≤ 20, etc. (l. 2 135) ; rien sur l'inventaire de départ | Pas de contradiction, simple donnée manquante |
| K13 | Champions : Roy et Drago, Éole et Carolina désignés tantôt « champion de la ville », tantôt « visiteur » (l. 1 261, 1 262) | Aucun nom de champion dans le CODAGE | Contradiction interne au fichier |

---

## 5. Questions à poser au propriétaire

Chaque question est suivie d'une proposition de réponse par défaut.

- **Q1. Quand utiliser « l'équipe » et quand utiliser la « vraie équipe » d'un champion ?** Défaut : l'équipe d'arène sert au premier combat du badge ; la vraie équipe sert pour les revanches (rematches, l. 1 738) et pour le combat final, avec Téra libre.
- **Q2. Quel niveau pour chaque Pokémon d'un boss ?** Le fichier ne donne qu'un niveau par équipe (~Nv 11, 22, 38…). Défaut : tous les Pokémon d'une équipe d'arène au niveau d'équipe, la « vraie équipe » 5 niveaux au-dessus, le dernier Pokémon (« Ace ») +2.
- **Q3. Le niveau du champion s'adapte-t-il au niveau moyen des joueurs ?** (l. 1 730 : « niveau des champions dépendant du niveau du héros »). Défaut : non, valeur fixe du fichier ; le site compare le niveau moyen de la table au niveau du prochain champion (c'est le « niveau conseillé » de S15).
- **Q4. Un badge par champion (15) ou par ville (8) ?** Défaut : un badge par champion vaincu (les badges Téra du CODAGE en ont 15), et « 8 badges » pour la Ligue = 8 villes avec au moins un champion vaincu. Pour l'obéissance (X × 11) compter les villes (8 × 11 = 88).
- **Q5. Roy et Drago sont-ils le même champion ? Éole est-il le champion Vol de Uneon et Carolina la visiteuse ?** Défaut : Roy = Drago (Dragon, Uneon) ; Éole = Vol (Uneon) ; Carolina = Vol (Unys, visiteuse). Les deux Vol ont la même équipe.
- **Q6. Fondation Æther : zone à part (nouvel ID) ou scène dans Hameau Diable ?** Défaut : zone « E » entre V10 et S, sans rencontres sauvages sauf Type:0 et Genesect.
- **Q7. Quelle monture de montagne (« Pokémonture ? ») ?** Défaut : à ne pas coder avant d'avoir décidé (liste du fichier : Rhinos, Galegon, Torterra, Luxray, Frison, Chevroum).
- **Q8. Les rivaux ont-ils des niveaux ?** Aucun niveau écrit pour Luther, Rose, Loupblanc, Athéna. Défaut : niveau du champion de la ville où a lieu le combat (V2 : 11, V3 : 22…), et Athéna niveau 90, Loupblanc niveau 85.
- **Q9. Veux-tu des thèmes ou mini-jeux d'arène** (V1 types, V3 mine, V5 surf, V6 combat aérien, V7 forêt + Celebi, V8 enquête, V9 concours, V10 duo) comme données des champions ? Défaut : oui, un champ `theme` texte affiché au meneur.
- **Q10. L'ordre des améliorations du Capstick suit-il bien R2, R5, R6, R8 ?** Défaut : oui (voir C1), avec +20 de capture à placer au Monde distorsion ou à Sinnoh.
- **Q11. Faut-il ajouter au site les 20 titres par type et ceux qui manquent (Médium, Kimono, Saltimbanque, Touriste) ?** Défaut : oui pour les titres par type (condition : au moins deux Pokémon du type en majorité) ; les titres marqués « ??? » restent ouverts.
- **Q12. Faut-il des statistiques de dresseur ?** Défaut : non en V1 (le CODAGE a des titres, pas de classes à statistiques).
- **Q13. Le « style Breath of the Wild » est-il abandonné ?** Défaut : oui.
- **Q14. Les joueurs peuvent-ils demander un « re-roll » de rencontre pour éviter les doublons (l. 2 855) ?** Défaut : non en tirage normal ; le meneur peut relancer (tout le monde voit le résultat final).
- **Q15. Les tables de rencontre du fichier (V1 : d150, d125, d10, par saison) doivent-elles remplacer celles du tableur ?** Défaut : non, le tableur reste la source ; le fichier sert de contrôle (cf. Annexe C du CODAGE).
- **Q16. Les listes « Empruntable » (l. 3 098 à 3 103) sont-elles les mêmes que celles de `a_coder.pdf` (annexe G, `team-loans.json`) ?** Défaut : oui, les comparer à l'import et signaler les écarts.

---

## 6. Données à extraire en JSON

Tous ces fichiers seraient générés une fois par script depuis `Pokemon_idees.txt`, puis relus par le propriétaire (même méthode que S52). Format d'une ligne de Pokémon dans le fichier : `NNN-Nom [de Uneon|de Sinnoh|...] (type1/type2)`, avec préfixes `[Méga-]`, suffixes `+1` ou `-1` (nouvelles évolutions : `078+1-Décolla`, `037-1-Pixune`), `*` (`354*-Marionnetriste`), sexe `mâle|femelle`, et préfixes `1g.`/`1f.` pour le duo de la ville 8.

| Fichier proposé | Contenu | Champs | Lignes sources |
|---|---|---|---|
| `src/data/bosses.json` | Champions, rivaux, Ligue, Loupblanc, Sherman, boss de zone | `id`, `ordre`, `zone_id`, `nom`, `role` (champion, duo, rival, ligue, antagoniste, boss_secret, boss_zone), `region_origine`, `remplacant_de` (l'autre champion de la ville), `types_arene`, `theme`, `badge_id`, `tera_possibles[]`, `niveau_equipe`, `equipes[]` = `{ type: "arene"\|"vraie"\|"route_amitie"\|"route_solitaire", pokemon[] = { dex_id, nom, forme, types[], mega: bool, gigamax: bool, partenaire: "g"\|"f"\|null, alternatif: bool } }`, `ligne_source` | 855 à 1 604 |
| `src/data/zone-levels.json` | Niveau et météo par zone | `zone_id`, `nom`, `type` (ville, route, detour), `ordre`, `niveau` (nombre ou liste), `meteo_constante`, `prochain_boss_id` | 273 à 449, 2 887 à 3 075 |
| `src/data/boss-order.json` | Ordre des 8 villes avec champions interchangeables | `ville_n`, `zone_id`, `champions_ids[]`, `badge_ids[]`, `evenement` | 231 à 245, 842 à 1 565 |
| `src/data/rivals.json` | Équipes de Luther et Rose et conditions | `rival`, `route`, `condition` (amitié, solitaire, voie artistique), `equipe[]`, `evolutions_conditionnelles[]` | 924 à 983 |
| `src/data/capstick-upgrades.json` | Améliorations par Centre Ranger | `zone_id`, `centre_ranger`, `ameliorations[]` (`id`, `nom`, `effet`, `bonus_capture`), `emprunt` (Tropius, Lokhlass), `rangers[]` | 298, 352, 381, 414, 904 à 906, 915 |
| `src/data/trainer-titles-types.json` | Titres par type dominant et titres du fichier | `id`, `nom`, `type`, `condition`, `effet`, `source_ligne` | 523 à 576 |
| `src/data/natures.json` | Tableau des 20 natures et listes braves / lâches | `numero`, `plus`, `moins`, `groupe` (brave, lâche) | 515 à 521, 2 256 à 2 257, 3 931 à 3 932 |
| `src/data/start-encounters.json` | Tables de rencontre de Bourg Saint Fines-Herbes (contrôle du tableur) | `zone_id`, `section` (hautes_herbes, visible, eau), `periode` (jour, nuit), `saison` (printemps_ete, hiver_automne), `de`, `plage_min`, `plage_max`, `dex_id`, `nom`, `types[]` | 590 à 716 |
| `src/data/zone-pokemon.json` | Pokémon par zone et condition (sans plages de dé) | `zone_id`, `condition` (jour, nuit, eau, hiver…), `dex_id`, `nom`, `types[]` | 2 887 à 3 093 |
| `src/data/pokemon-locations.json` | Index inverse (contrôle de cohérence) | `dex_id`, `nom`, `lieux[]` (`zone_id`, `condition`), `empruntable_rang`, `hameau_zone`, `echange_crystal` | 3 195 à 4 563 |
| `src/data/team-loans.json` (existe déjà dans le plan, annexe G) | À comparer | `rang`, `dex_id`, `nom`, `types[]` | 3 097 à 3 103 |
| `src/data/hameau-zones.json` (idem) | Zones de la ville du joueur | `type`, `batiment` | 1 220 à 1 237 |
| `src/data/ability-tiers.json` | Talents Plante par palier | `talent`, `palier` (nul, ok, fort), `effet` | 4 617 à 4 634 |
| `src/data/special-events.json` | Événements de scénario par zone (courts) | `zone_id`, `titre`, `drapeau_pose`, `drapeau_requis`, `pnj[]`, `recompenses[]`, `ligne_source` | 836 à 1 625 |

Remarques pour l'extraction :

- Les lignes de rencontres par zone (2 887 à 3 093) mélangent espèces séparées par des virgules et ranges `NNN,NNN,NNN-` (familles) ; il faut éclater `043,044,045,182-Mystherbe, Ortide, Rafflésia et Joliflor` en quatre Pokémon.
- Les lignes du catalogue (1 809 à 2 600) contiennent des liens d'images à ignorer ; ne garder que les remarques d'évolution en parenthèses (ex. l. 1 828 « Évolution selon le type de la dernière attaque… » pour Abo).
- Le fichier ne contient pas de niveaux individuels de Pokémon, ni de statistiques de boss.
