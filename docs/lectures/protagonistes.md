# Lecture de `Protagonistes.xlsx` et vérification de l'annexe B

Fichier lu : `Protagonistes.xlsx` (40 onglets, tous visibles). XML décompressés dans `(dossier temporaire de lecture)\protagonistes\`. Scripts : `(dossier temporaire de lecture)\*.mjs`. Fichiers JSON produits : `(dossier temporaire de lecture)\json\` et `(dossier temporaire de lecture)\type-chart.json`.

Chiffres mesurés dans le fichier (méthode : balises XML, valeurs en cache) :

- 40 onglets ; 46 images dans `xl/media` ; 4 « tables » sans titres de colonnes ; 15 fonctions nommées Google Sheets (LAMBDA) : RENCONTRE, ITEMNAME, ECHANGES, CRYSTAL (cassée : `#REF!`), HAUTESHERBES, HABITAT, POKEDEX, CARTE, DISPLAYMAP, SANSACCENT, SINONVIDE, SIZERO, SOIN, EMPTYSECONDVALUE(+PLUS). Elles contiennent des règles de jeu (voir §3).
- Erreurs en cache : 5 `#N/A`, 135 `#DIV/0!`, 127 `#REF!`, 10 `#VALUE!` = 277, comme dans l'annexe B.6. Elles sont dans 📄Vide (8), 🧒 Exemple (5), les fiches (1 à 5 par fiche, `#DIV/0!` du calculateur de dégâts quand aucune capacité n'est saisie, `#REF!` quand la ligne de combat est vide), Dwayne (6), Cerise (2), 📱Smartphone exemple (2).
- Cellules avec formule : 13 446 balises `<f>` (dont 3 926 « COMPUTED_VALUE » = valeurs étalées d'une formule matricielle, et 1 336 formules partagées). Le chiffre 9 847 de l'annexe B.6 n'est pas reproductible avec cette méthode (voir §2).
- 761 appels `IMPORTRANGE` vers le classeur `1uqTzXTIWeFPLipXLtBAQGKkMZc3L_ZtcQV7634HwAp8` (= Unean_Pokemon) : Pokédex (`📕Pokédex!A:N`), `Magasin V<n>`, `🎁Objets`, `❗Rencontres`, `🌱Plantation`, onglets de zones.
- Les cellules « boutons » (ligne 1 des fiches) sont du texte ; les scripts Apps Script ne sont pas dans le .xlsx. Valeurs résiduelles de scripts : `B1 = "NaN /"` (Kylian), `C1 = "🌟100"` (Kylian), `B1=39 / C1=5.0` (Yellow).

---

## 1. Onglets

### 1.1 Vue d'ensemble (ordre du classeur)

L'ordre des onglets donne les tables : une table = un onglet Smartphone suivi (ou précédé) de ses fiches. Je déduis l'appartenance des fiches de cet ordre (le classeur ne l'écrit pas) ; elle est confirmée par les contacts de chaque Smartphone, sauf deux écarts (voir §5, questions 12 et 13).

| N° | Onglet | Rôle | Lignes écrites / dernière ligne |
|---|---|---|---|
| 1 | 🏙️Ville | Vue « Magasin » d'une zone (le contenu vient de l'autre classeur) | 76 / 77 (719 lignes déclarées) |
| 2 | 🪧Lieu | Visionneuse de zone à 6 modes (carte, magasin, rencontres, baies, football, atelier) + liste de tâches | 23 / 23 (63 déclarées) |
| 3 | 💻PC | Registre de tous les Pokémon de tous les dresseurs, PNJ compris | 1 903 / 1 905 ; 118 blocs de 16 lignes |
| 4 | 📄Vide | Modèle de fiche + table des types (AG:AK) | 185 / 188 |
| 5 | 🧒 Exemple | Fiche d'exemple (Red, Pikachu niveau 100) | 181 / 188 |
| 6 | 📱Smartphone exemple | Smartphone de démonstration | 72 / 88 |
| 7 à 9 | 👻Abby, 🐸Ayzen, 🦛Tyney | Fiches de la table « On essaye » | 402, 453, 1 587 lignes |
| 10 | 📱Smartphone "On essaye" | Smartphone de la table | 180 |
| 11 à 15 | 🐺Meredith, 🐑Manora, 🔌Kylian, 🐇Purple, 🦖Yellow | Fiches de la table « Conseil des 4 » | 348, 312, 377, 352, 526 |
| 16 | 📱Smartphone "Conseil des 4" | | 160 |
| 17 à 20 | 👻Alm, 🐸Capucine, 🦎Nathan, 🐊Martin | Fiches de la table « one-shot » | 227, 234, 255, 276 |
| 21 | 📱Smartphone one-shot | | 69 |
| 22 à 24 | 🕷️Diffy, 🦔Lesly, 🐒Thomas | Fiches de la table « Team Racket » | 212, 184, 225 |
| 25 | 📱Smartphone Team Racket | (presque vide) | 22 |
| 26 à 30 | 🐭Loustic, 🦉Cléandre, 🐅Joée, 🐈Kalino, 🐺Ventus | Fiches de la table « S.W.A.G. » | 214, 244, 282, 181, 279 |
| 31 | 📱Smartphone S.W.A.G. | | 143 |
| 32 | Beni | Fiche vide (modèle, sans emoji dans le nom) | 185 |
| 33 | 🐕Valentin | Fiche presque vide, 1 Pokémon | 211 |
| 34 | 🐰Bruno | « Bruno (?) », 1 Pokémon | 232 |
| 35 | 🦉Armand | PNJ (titre « (PNJ) »), frère d'Alm, 2 Pokémon | 183 |
| 36 | 🐢Oscar | Fiche presque vide, 1 Pokémon | 201 |
| 37 | 🐑Maxime | « Maxime ? Hapee ? », 1 Pokémon | 203 |
| 38 | 🪨Dwayne | PNJ en disposition réduite : uniquement des blocs Pokémon (dès la ligne 2), avec les BST saisis dans la colonne E | 83 |
| 39 | 🍒Cerise | PNJ Prof., disposition de fiche normale, 1 Pokémon (Roucool « Myrtille ») | 43 |
| 40 | 🐭Nour | PNJ « Cuisinière », nounou ; 5 Pokémon à confier (« 1Pokémon/Joueur ») | 121 |

Dernière colonne utilisée par onglet : Ville E ; Lieu R ; PC AH ; Vide AK ; fiches J à Q (Tyney AO, Ayzen Z, Loustic/Cléandre/Joée AK, Lesly/Thomas AI).

### 1.2 🏙️Ville (colonnes A à E)

Rôle réel : un tableau « Magasin » d'une seule zone, choisie en `E1` (liste de 14 zones : Caché, Bourg Saint Fines-Herbes, Coin Plante-au-feu, Regroupement Chantier, Métropole Igone, Côte Eau, Val Sahérienne, Bourgade Âge-Lointain, Cité Les Viseurs, Commune Hiver, Hameau Diable, Hameau De Lait, Repère φ2, Casino). `A1`/`B1`/`D1` = numéro de la zone (formule `MATCH`). L'état enregistré est « Regroupement Chantier ». Les formules `A4:E…` recopient l'onglet `Magasin V<n>` de l'autre classeur (`n` = rang de la zone dans la liste − 1 : Bourg = V1 … Hameau Diable = V10, Hameau De Lait = V11, Repère φ2 = V12).

- A emoji ; B nom français ; C nom anglais ; D prix ; E effet. `A1` (tutoriel) et `D2` « Prix max : ? ».
- Lignes 4 à 13 : lieux interactifs de la zone (🪧 Panneau, 💖 Centre Pokémon, 🥬 Hautes herbes, 💧 Points d'eau, 🌳 Sol meuble, 🏚️ Entrepôts, 🏭 Usine à charbon, ⛏️ Mine, 🆚 Arène, 🏛️ Musée). Ligne 14 : « M » (séparateur du magasin). Lignes 15 à 57 : objets achetables (7 Balls, 5 baies, Engrais, Potion, Super Potion, 5 vitamines à 10 000, Repousse, CT « diverses » puis 23 CT nommées de 800 à 10 000). Ligne 59 « Au Musée » : 18 pierres/objets d'évolution à 3 000 (lignes 60 à 77).
- 76 lignes de données ; exemple : `Baie Oran | Oran Berry | 100 | Restaure 10 PV + 1D5`.

### 1.3 🪧Lieu (colonnes A à R)

Rôle réel : maquette d'une visionneuse de zone, avec sa liste de tâches en `A2:A9` (« Faire tableur contenant tout ce qu'on pourrait trouver dans un lieu » ; ✅ Carte, ✅ Magasin, ✅ Hautes herbes/points d'eau/drops (en cours), ◻️ Dresseurs/combats, ✅ Baies, ◻️ Terrain de football).

- `A10` mode (liste : 🗺️Carte, 🏪Magasin, ❗Rencontres, 🫐Baies, ⚽Football, 🛠️Atelier ; la formule traite aussi 💎Échanges, absent de la liste).
- `B10` zone (liste de 27 : Caché + 26 zones, avec emoji : Bourg Saint Fines-Herbes, Plaine Conscience, Coin Plante-au-feu, Forêt Alizé, Regroupement Chantier, Mine de rien, Métropole Igone, Ligne Ifuge, Volcan Fer, Côte Eau, Canal Terre, Épave Enture, Val Sahérienne, Désert aux ions, Bourgade Âge-Lointain, Marais Veur, Cité Les Viseurs, Pente Nue, Commune Hiver, **Mont Strueux**, Cimetière Rance, Hameau Diable, Monde distorsion, Hameau De Lait, Repère φ2, Casino).
- `C10` nombre de badges (liste « 0 badges » à « 8 badges ») : sert aux échanges avec Crystal et, à 8 badges, aux dresseurs.
- `D1` « Bonus » (valeur 0), `E1` catégorie de rencontre (liste `K1:R1` : Hautes herbes de jour en printemps ou été / de jour en hiver ou automne / de nuit en printemps ou été / de nuit en hiver ou automne ; Visibles de jour ; Visibles de nuit ; Dans l'eau), `A1` résultat du dé, `H1` valeur maximale du dé de la catégorie + bonus, `I1` dé de drop (197), `J1` numéro de l'onglet « Drops ».
- Lignes 11 à 23 : mode Carte pour Bourg Saint Fines-Herbes (13 lieux : Panneau, Centre Pokémon, Chez soi, Hautes herbes, Parc, Terrain de football (soccer), Jardin public, Bâtiment radio, École, Maison de Rose, Maison de Luther, Points d'eau, Marché).
- 23 lignes de données. Exemple : `🏫 | École | Pour apprendre`.

### 1.4 💻PC (colonnes A à H ; ligne 1 = dresseurs)

- `B1` « 1 / » ; `C1` 2.0 ; `D1` « (Tutoriel) » ; `E1:AH1` = `TRANSPOSE(GetAllTrainers(...))` (fonction Apps Script) : 30 noms de dresseurs, tous les onglets de fiches dans l'ordre (de 🧒 Exemple à 🐭Nour).
- Blocs de 16 lignes à partir de la ligne 3 (3, 19, 35, … 1891) : 119 blocs = 1 modèle vide (ligne 3), 117 Pokémon, 1 bloc vide (ligne 915). Dernière ligne écrite : 1 905.
- Dans un bloc commençant à la ligne `r` : `A(r−1)` = numéro de ligne dans 📕Pokédex (voir §2, problème P1) ; `Ar` emoji ; `Br` surnom ; `Cr` espèce/forme ; `Dr` sexe (déduit du suffixe « mâle »/« femelle » du nom par formule, sinon « ? » ; saisie possible) ; `Er` dresseur propriétaire (nom d'onglet avec emoji) ; `Fr` même valeur (ou une note de forme : « (forme rouge) », « (forme printemps/été) ») ; `C(r+1)` niveau ; `D(r+1)` « Pas shiny » ou 🌟 ; `B(r+2)`/`C(r+2)` types (« Rien » si un seul) ; `C(r+3)` talent ; `D(r+3)` description du talent ; `C(r+4)` à `I(r+8)` faiblesses x4, x2, x0,5, x0,25, x0 (formule sur le tableau des types) ; `B(r+9)` à `B(r+14)` statistiques au niveau (PV, Atq, Déf, AtqSp, DéfSp, Vit) ; `D(r+9)` à `D(r+14)` BST ; `D(r+8)`/`F(r+8)`/`H(r+8)` illustrations (formule `image(...)`) ; `E(r+9)`, `E(r+10)` liens d'image (principal, chromatique).
- Formules de statistiques (identiques à A.3 du cahier) : PV = `FLOOR((FLOOR(2×BST×niv/100)+niv+10)×1,23)` ; autre = `FLOOR((FLOOR(2×BST×niv/100)+5)×1,27)` ; Vitesse = `FLOOR(FLOOR(2×BST×niv/100)+5)` (sans coefficient). Vérifié : Pikachu niveau 100, BST 45 : PV 246 (valeur du classeur).
- Exemple de bloc (ligne 35) : `👻 | Ezra | Mimiqui | ♂️ | 👻Abby | niv 19 | Spectre/Ténèbres | Fantômasque | 60/49/44/30/55/52 | BST 55/90/80/50/105/96`.
- Répartition des 117 Pokémon : Tyney 36, Ayzen 9, Abby 8, Yellow 8, Meredith 5, Purple 5, Nour 5, Kylian 4, Ventus 4, Dwayne 3, Cléandre 3, Joée 3, Manora 3, Capucine 2, Alm 2, Martin 2, Armand 2, Nathan 2, et 1 pour Exemple, Diffy, Bruno, Valentin, Oscar, Maxime, Cerise, Thomas, Lesly, Kalino, Loustic. 2 chromatiques, niveaux de 1 à 100.
- Ce que le PC ne contient pas : capacités, objet tenu, statut, PV actuels (ils sont dans la fiche du dresseur).

### 1.5 📄Vide, 🧒 Exemple et fiches individuelles (même structure)

Les fiches sont toutes des copies de 📄Vide (modèle, 191 lignes) ; Exemple a la même structure avec des valeurs d'exemple (Red, 11 ans, « Maître Pokémon », « 8 badges de Kanto », PtdR 1,0E14, Pikachu « Pika » niveau 100 avec Vive-Attaque, Fatal-Foudre, Électacle, Queue de fer).

Bloc gauche (colonnes A à I) :

| Cellule | Contenu |
|---|---|
| Ligne 1 | `C1` 🌟, `D1` « Niveaux », `E1` « Soigner tous » (boutons), `G1` « (Tutoriel) » |
| `A2`/`B2` | emoji de genre (👦 👧 🧒) / nom (lien hypertexte vers l'illustration Drive) |
| `B3` | âge, texte libre (« 16 ans », « ~20 ans », « 14 ans et demi », « Âge » si vide) |
| `C4`/`D4` | titre / description de l'effet (lien vers Poképédia sur le titre) |
| `C5` | badges, texte libre (« 8 badges de Kanto » dans Exemple ; vide dans les 27 autres fiches) |
| `D6` | PtdR (nombre ; 2 000 dans le modèle) |
| `C7:E7` | « Sac » : objets uniques, jusqu'à 3 cases, avec lien d'illustration |
| `C8` | résumé de l'histoire |
| `A9`, `B9` | indices techniques (ligne PC du 1er Pokémon) |

Blocs Pokémon (6 emplacements, lignes `r` = 11, 40, 69, 98, 127, 156 ; hauteur 29) :

| Décalage | Contenu |
|---|---|
| `r` | A emoji, B « n. », C surnom, D espèce, E sexe (liste « ?, ♂️, ♀️ »), F « Pas shiny » / 🌟 |
| `r+1` | C niveau, D niveau d'évolution (calculé depuis la colonne J du Pokédex : premier nombre du texte) |
| `r+2` | B type 1, C type 2, D statut (liste : Pas de statut, Brûlé, Empoisonné, Paralysé, Gelé, Endormi, Confus, Amoureux, Maudit), E effet du statut (formule) |
| `r+3` | C talent, D description |
| `r+5` à `r+9` | faiblesses et résistances x4, x2, x0,5, x0,25, x0 (calculées) |
| `r+10` | C objet tenu (liste fermée de 12 objets, voir §3), D description |
| `r+11` | C PV actuels (saisie) |
| `r+12` à `r+17` | B PV max, Atq, Déf, AtqSp, DéfSp, Vit (venant du PC ; Vitesse ×0,5 si Paralysé) |
| `r+19` à `r+22` | 4 capacités : B nom, C type, D catégorie (Physique/Spéciale/Statut), E puissance, F précision, G effet |
| `r+25` | « Attaque faite » : B capacité choisie, C Bonus (multiplicateur, saisi), D Météo (Rien, Pluie, Zénith, Grêle, Tempête de sable), E défense adverse, F/G types de la cible, H lancer de précision (saisi), I dégâts, J effet |
| `r+27` | « Force reçue » : B puissance adverse, C bonus, D catégorie, E attaque adverse, F niveau adverse, G type, H lancer, I dégâts, J précision ennemie, K effet |

Bloc droit (colonnes J à P) : l'inventaire. **La disposition varie** : dans 📄Vide et 🧒 Exemple, colonne K = quantité et L = nom ; dans les fiches de joueurs, K = nom et L = quantité (à lire par le type de la valeur, pas par la colonne). Les sections sont à peu près aux mêmes lignes, mais décalées de 1 à 3 lignes d'une fiche à l'autre (Tyney : CT à la ligne 23, Kylian ligne 20, Yellow ligne 21).

- Balls (Poké Ball, Soin Ball, Faiblo Ball, Filet Ball) ; Soin (Potion ; Lait Meumeu « Rend 100 PV » chez Tyney) ; Baies (Oran, Nanab, Fraive, Ceriz, Sitrus ou « Citrus » chez Tyney, Prine chez Tyney/Nour) ; Engrais, Épice bonus.
- Colonnes N-O (ou M-N) : « Trésors » (Petit champignon 🍄, Champi Suave, Os Rare 🦴, Poussière d'Étoile 💫), « Leurres » (Canne à Pêche, Leurre Glace/Électrique/Fée/Acier/Plante/Spectre/Ténèbres/Roche/Vol), « Apparitions » (Repousse, Miel avec leur effet).
- « CT » : tableau (nom, type, catégorie, puissance, précision, effet) ; 18 CT distinctes dans l'ensemble des fiches.
- « Objet à faire tenir par un Pokémon » (Restes, avec la note « ne disparaissent pas après utilisation ») ; « Pierres évolutives » (nom + quantité + effet, ex. Pierre Plante, Pierre Aube) ; « Bonbons » par zone (Tyney, Kylian, Yellow : Bourg Saint Fines-Herbes, Plaine Conscience, Coin Plante-au-feu, Forêt Alizé, Regroupement Chantier).
- « Pokémon au centre ranger » ou « Pokémon au PC » : liste des Pokémon du dresseur hors équipe (surnom, « Nv n », espèce), avec le total « (n Pokémon capturés) » = équipe + liste. Yellow a aussi « Kills : » (liste d'espèces battues).

Zone basse (lignes 185 et suivantes) : « Capacités que l'on peut apprendre en montant de niveau » : colonnes B Pokémon (surnom), C Nv (ou « CT »), D attaque, E type, F catégorie, G force, H précision, I effet ; icône 📀 pour les CT, 💥 pour le niveau ; `Nv 0` = capacités de départ ; les niveaux suivants sont complétés par « ??? » tant que la capacité n'est pas connue. Dans les fiches remplies, l'ordre des colonnes F-G-H varie d'une ligne à l'autre (par exemple `E=Normal, F=40, G=100, H=Physique` contre l'en-tête `F=Catégorie, G=Force, H=Précision`).

Colonnes à droite de P : `Q` aides (liste des surnoms du PC du dresseur, `Kills :`), `S`/`Z`/`AK:AM` copies de tables, `AG:AI` du modèle = table des types (voir 1.7).

Nombre de lignes de données : 185 (Vide), 181 (Exemple), 402 (Abby), 453 (Ayzen), 1 587 (Tyney) ; les autres fiches : voir 1.1. Exemple de ligne : `👻 | 1. | Ezra | Mimiqui | ♂️` (Abby, ligne 11).

### 1.6 Onglets Smartphone (6)

- Structure : `B2` « Contacts : » (lignes 3 à ~15 : `A` emoji, `B` nom, `C` description ; joueurs + PNJ ; la description « Joueuse » est écrite pour les joueurs) ; à droite « Pokémon au Centre Ranger : » ou « … au PC : » (colonnes K-R dans « On essaye », C-J dans « Conseil des 4 ») : ligne PC, surnom, « d'/de », dresseur, « Nv n », espèce, sexe + groupe d'œufs (par exemple `♀️Terrestre`).
- Liste des Pokémon déposés = union des listes de chaque fiche de la table (`TOCOL(UNIQUE({'👻Abby'!L29:L180; …}))`).
- Fiche Pokédex : `B11` champ de recherche (nom partiel, sans accent, via `SANSACCENT`/`POKEDEX`), `D15` ligne du Pokédex trouvée ; `A11` emoji ; `C11` illustration chromatique ; `D11` illustration ; `E11`/`F11` noms FR/EN ; `G11` description ; `B12:C12` types ; `B13` talents ; `B14` évolution (colonne J) ; faiblesses calculées ; habitat (`HABITAT`, colonne M du Pokédex).
- « Pokémon habitant la zone : » (ligne 45 ou 51) : zone choisie en `D45`/`D51`, une ligne par forme (A marqueur d'illustration `*`, `*m`, `*f`, `*a` ; B nom FR ; C nom EN ; D/E types) et, en `G:H`, le nombre de Pokémon par type de la zone.
- Smartphone exemple : 72 lignes de données ; « On essaye » : 180 ; « Conseil des 4 » : 160 ; « one-shot » : 69 ; « Team Racket » : 22 ; « S.W.A.G. » : 143. Exemple : `A=🍒 | B=Prof. Cerise | C=Prof du Bourg Saint Fines-Herbes et mère de Tyney` (On essaye, ligne 6).
- Les groupes d'œufs sont saisis à la main (valeurs observées : Terrestre, Aérien, Insectoïde, Féerique & Végétal, Humanoïde, Aquatique, Amorphe, Végétal, Aquatique & Terrestre, Monstrueux).

### 1.7 Table des types (📄Vide `AG:AK`)

`AG` type attaquant, `AH` relation (2, 0,5, 0), `AI` type défendant ; lignes 3 à 122 (120 relations : 51 x2, 61 x0,5, 8 x0). `AK2:AK21` liste des 18 types + « Rien ». J'ai comparé les 120 relations à la table officielle à 18 types : **aucune différence**. Pas de type « Divin » dans la table. Fichier : `(dossier temporaire de lecture)\type-chart.json`.

---

## 2. Ce que l'annexe B dit correctement, faussement ou pas du tout

### 2.1 Correct (vérifié dans le fichier)

- 40 onglets ; 6 onglets Smartphone ; modèle 📄Vide à dupliquer ; dimensions déclarées (719, 63, 1994, 191, 188 lignes).
- B.2 : mapping du PC (`A2`, `A3`, `B3`, `C3`, `D3`, `E3`, `C4`, `D4`, `B5:C5`, `C6`, `D6`, `C7:I11`, `B12:B17`, `D12:D17`, `F11`/`H11`, `E12`/`E13`) : exact pour le premier bloc ; règles x4, x0,25, annulation et immunité exactes.
- B.3 : blocs d'équipe aux lignes 11, 40, 69, 98, 127, 156, 29 lignes par bloc ; 4 capacités ; zones « Attaque faite » et « Force reçue » ; contenu de l'inventaire.
- B.4 : les 9 fixtures concordent avec les fiches Kylian, Purple et Yellow (surnom, espèce, niveau, types, talent, capacités). Détails ci-dessous en 2.3.
- B.6 : les 277 erreurs en cache et leur décompte par type (5, 135, 127, 10) sont exacts.
- B.5 : le Smartphone du classeur est collectif par table ; il n'a pas de scanner, d'appareil photo ni de notifications (rien de tel dans le fichier).

### 2.2 Faux ou à corriger

| Passage | Problème constaté |
|---|---|
| B.1 « 🏙️Ville : liste de lieux, objets, magasins, interactions et données de ville » | C'est un affichage d'**une seule zone à la fois** (sélecteur `E1`), qui recopie l'onglet `Magasin V<n>` de l'autre classeur. Seule la zone « Regroupement Chantier » est en cache : 76 lignes réelles sur 719 déclarées. Ce n'est donc pas une source des magasins des autres zones. |
| B.1 « 🪧Lieu : carte, rencontres et magasins » | Incomplet : 6 modes (Carte, Magasin, Rencontres, Baies, Football, Atelier) + échanges Crystal (non listé dans le sélecteur) ; sélecteur de 26 zones ; 23 lignes réelles sur 63. Contient des règles de jeu dans les fonctions nommées (§3). |
| B.2 « A2 : numéro de ligne source du Pokémon dans le Pokédex » | **Ce numéro est périmé.** Sur les 117 Pokémon, 11 ont `A = 21` (valeur de repli : espèce non trouvée), et pour les 101 espèces retrouvées par leur nom exact dans `src/data/pokedex.json`, la ligne `sourceRow` actuelle ne coïncide avec `A` que 9 fois (écarts observés : +1 (26 cas), +2 (7), +3 (15), +6 (5), +7 (3), +8 (34), +1035 (1)). Exemple : `A = 1395` pour Mimiqui, mais la ligne 1395 du Pokédex actuel est « Météno noyau ». Il ne faut pas l'utiliser comme clé : retrouver la forme par le nom du PC (colonne C) puis contrôler types et BST. |
| B.2 « E3 : dresseur propriétaire » | Exact, mais la valeur est le **nom d'onglet avec emoji** (« 👻Abby », « 🧒 Exemple » avec une espace, « Beni » sans emoji), saisi en dur. `F` est soit la même valeur, soit une note de forme (« (forme rouge) », « (forme printemps/été) » en lignes 227 et 275), soit un autre dresseur (ligne 915 : E = Exemple, F = Tyney, bloc vide). Il n'y a pas d'identifiant de personnage. |
| B.2 | Manque : la période de 16 lignes (bloc à la ligne 3 + 16 k), le nombre de Pokémon (117 + 1 modèle + 1 bloc vide), et le fait que **types et BST sont propres à l'individu** : sur 101 espèces retrouvées, 15 ont des types ou BST différents du Pokédex actuel (par exemple Zorua « Freya » Ténèbres contre Plante/Normal dans le Pokédex ; Élekid « Prime » Électrique contre Feu ; Bulbizarre « Balthazar » Plante/Poison contre Glace ; Pikachu de Red BST 45/80/50/75/60/120 contre 35/55/50/50/40/90). Cela confirme la phrase « ne pas recalculer depuis le nom officiel », mais le cahier doit aussi dire que les valeurs du classeur peuvent être périmées par rapport au Pokédex (question 5). |
| B.3 « Sur les fiches Kylian, Purple et Yellow, les blocs… » | Vrai pour **toutes** les fiches de joueurs et de PNJ sauf Dwayne (blocs dès la ligne 2). Les 75 blocs non vides des 29 fiches sont dans `json/team-slots.json`. |
| B.3 liste de l'inventaire | Il manque : les **Bonbons par zone**, la liste **« Kills »** (Pokémon battus), les **Apparitions** (Repousse, Miel), l'**Engrais** et l'**Épice bonus**, le **Lait Meumeu**, les **Leurres par type**, la zone **« Sac »** (objets uniques), le **résumé** et la **liste d'apprentissage** (CT et niveaux) par Pokémon de la fiche. |
| B.4 | Exact, mais sans l'objet tenu (CR7 : Baie Oran ; Menos : Baie Oran ; Électrochaise : Restes) ni le niveau d'évolution affiché. Dans la fiche, « Électrochaise » connaît « **Zenith** » (sans accent) et non « Zénith » ; « Groz’Yeux » a une apostrophe typographique. À ajouter aux fixtures de normalisation. Les emplacements 5 et 6 de Yellow, vides (surnom absent, « Espèce ? »), contiennent des capacités résiduelles (Bluff, Groz’Yeux, Léchouille, Ombre Portée ; Bluff, Danse Flammes, Voix Enjôleuse, Brouillard) : un import ne doit pas les prendre en compte. |
| B.5 | Le Smartphone du classeur est **par table** (collectif) et ses listes de Centre Ranger ne contiennent que les Pokémon de la table ; le cahier (§9, §15) décrit un Centre Ranger commun à toutes les tables. À préciser. |
| B.6 « 9847 cellules contiennent une formule » | Non reproduit : 13 446 balises `<f>` dans `xl/worksheets/*.xml`, dont 12 110 avec un texte de formule et 3 926 « COMPUTED_VALUE ». Il faut soit retirer le chiffre, soit indiquer sa méthode de comptage. |
| B.6 « les fiches s'appuient largement sur IMPORTRANGE » | Vrai (761 appels) mais l'essentiel des règles de jeu est dans les fonctions nommées (§3.8), pas dans les cellules. |

### 2.3 Fixtures B.4 : vérification ligne à ligne

| Fiche | Emplacement | Écart |
|---|---|---|
| Kylian | 1 Prime / Élekid / niv 21 / Électrique / Statik / Poing Éclair, Cage Éclair, Bluff, Onde de Choc | Aucun. Le 3e et le 4e Pokémon (Pifeuil femelle niv 20 Plante/Feu Chlorophylle ; Étourmi niv 19 Roche/Feu Fermeté) n'ont aucune capacité saisie. |
| Kylian | 2 Mustébouée ? / niv 16 / Eau/Glace / Glissade / Aqua-Jet, Éclats Glace | Aucun : la fiche en liste seulement deux. |
| Purple | CR7 Lapyro niv 21 Feu Libéro (Baie Oran) ; Ptitard ? niv 8 Eau/Vol Cuvette ; Dragon céleste Magicarpe de rivière mâle niv 10 Dragon/Eau Agitation | Aucun. Autres emplacements : Leveinard ? niv 19 (Fée, Sérénité), Drill Rototaupe niv 18 (Fée/Sol). |
| Yellow | Menos Embrylex niv 21 Spectre/Roche Tête de roc (Baie Oran) ; Petit Boss Mordudor niv 20 Fée Bons bonbons ; Électrochaise Élecsprint niv 26 Feu/Spectre Corps Ardent (Restes) ; Le GOAT Magicarpe de mer niv 20 Spectre/Eau Phobique | Aucun, sous réserve de « Zenith ». |

---

## 3. Exigences du site non couvertes par DOCUMENT_CODAGE.md

Je cite le classeur, puis la section du cahier concernée et l'ajout proposé. Je n'ai retenu que ce que j'ai vérifié dans le fichier et qui n'apparaît pas (ou apparaît incomplètement) dans le cahier.

### 3.1 Fiche de personnage : identité (cahier §14, « Fiche »)

1. **Âge en texte libre.** Citations : `B3` = « ~20 ans », « 14 ans et demi », « Âge » (valeur par défaut). §14 dit « âge » sans type. Ajout : champ texte court (affichage) + nombre facultatif (calculs) ; « non renseigné » plutôt que le mot « Âge ».
2. **Titre accordé au genre.** Citations : « Collectionneuse » / « Collectionneur », « Infirmière », « Cuisinière », « Dénicheuse », « Dénicheur » dans le cahier. §14 « Titre (classe de dresseur) ». Ajout : `titles.json` avec libellé masculin et féminin (FR-FR), champ « effet » et indicateur `effet_code` (appliqué par le code) ou `effet_meneur` (texte seul).
3. **Titres du classeur absents de la liste du cahier (ligne 1251).** Citations (colonne D = effet affiché) : « Statik : Bonus sur les attaques Électrique » ; « Fou : Perd en réputation quand il dit des dingueries » ; « Touriste : bonus attaques de Pokémon ne venant pas de Uneon » ; « Richard : Commence avec le double de ptdr » ; « Fidèle : Un seul Pokémon mais qui XP plus vite » ; « Maudit » (effet dans la cellule `D2` de Yellow : « Se lie difficilement d'amitié avec les Pokémon, sauf les types Spectre ») ; « Maître Pokémon » (fiche d'exemple) ; « (PNJ) » (Armand) ; « Rien » (Dwayne, erreur de cellule). Ajout : intégrer ces 7 titres (+ « (PNJ) » comme étiquette de PNJ, pas comme titre) et fixer le champ « PtdR de départ ».
4. **Effets de titre chiffrés dans l'inventaire.** Citation (Nour, « Cuisinière ») : Baie Oran « Restaure 15 PV + 1D6 » (contre 10 PV + 1D5), Baie Sitrus « Restaure 30 PV + 1D12 » (contre 25 + 1D10), Baie Fraive soigne aussi « l'attraction », Baie Ceriz aussi « l'intimidation », Baie Prine « Soigne les altérations d'état ». §17 dit seulement que le titre Cuisinier « renforce leur effet ». Ajout : table `berry_effects` avec colonne « version Cuisinier ».
5. **Badges : texte libre.** Citation : `C5` = « 8 badges de Kanto » (Exemple) ; vide dans les 27 autres fiches ; `Lieu!C10` = liste « 0 badges » à « 8 badges ». §14 : « Badges (8 maximum) : un clic affiche le champion ». Ajout : le nombre de badges est dérivé de la liste de badges obtenus (aucun champ texte), et il alimente les échanges Crystal et les combats d'arène.
6. **PtdR : valeurs de départ et négatives.** Citations : `D6` = 2 000 dans 📄Vide ; 4 000 (Ayzen, Martin) ; 275 (Tyney) ; −600 (Kylian) ; « (le nécéssaire) » (Armand, PNJ) ; « ? » (Nour). §17 « le solde peut toujours devenir négatif » ✓, mais la valeur de départ n'est que « fixée par le meneur » (tableau des décisions, ligne 1981). Ajout : valeur proposée par défaut = 2 000 ; PNJ sans solde (« illimité »).

### 3.2 Inventaire (cahier §14 « Sac », §17)

7. **Catégories réelles de la fiche.** Citation : sections Balls (Poké, Soin, Faiblo, Filet), Soin (Potion, Lait Meumeu), Baies (Oran, Nanab, Fraive, Ceriz, Sitrus/Citrus, Prine), Engrais, Épice bonus, Trésors, Leurres, Apparitions, CT, Objets à faire tenir, Pierres évolutives, Bonbons, Sac. Ajout : seed `inventory-template.json` (voir §6) pour que la fiche à la création affiche ces rubriques avec des quantités à 0.
8. **Bonbons par zone.** Citation : « Bonbons » avec 🍬 + nom de zone (Tyney : 4 zones ; Kylian : 2 ; Yellow : 3). Le cahier ne cite les bonbons qu'à l'annexe H (Mordudor). Ajout : liste « bonbons obtenus » (un par zone visitée) dans la fiche, liée à `zones.json`.
9. **Quantité affichée en tête de section.** Citation : `K2 = "("&SUM(K3:K6)&")"`. Ajout : total par rubrique dans l'interface.
10. **Illustrations d'objets externes.** Citation : hyperliens de `K3`, `N3`… vers Bulbagarden, DeviantArt, Serebii, Danbooru (images), `D7`/`B2` vers Drive. §18 : « Drive seulement ». Ajout : décider si les images d'objets sont recopiées sur Drive (droits d'auteur) ; ne pas dépendre d'URL externes.

### 3.3 Combat et calcul dans la fiche (cahier §6, annexe A.6)

11. **Coup critique et précision en pourcentage.** Citation (`I36`) : touche si `lancer ≤ précision × (1,1 avec Loupe)` ; critique si `lancer < 6` (< 13 avec Griffe Rasoir) → ×1,5. Cahier : « jet de d20 (ou pourcentage) ; coup critique : 20 sur le d20 ». Ajout : confirmer le d100 (5 % de critique) comme règle principale, 12 % avec la Griffe Rasoir.
12. **STAB automatique de 1,25.** Citation : `IF(type de l'attaque = type 1 du lanceur, 1,25, 1) × IF(… = type 2, 1,25, 1)`. Cahier ligne 288 : « Bonus : multiplicateur unique qui remplace pour l'instant STAB, objets tenus, talents… ». Ajout : voir contradiction C3 et question 4.
13. **Brûlure.** Citation : l'attaque est multipliée par 0,75 dans la chaîne de calcul, pour les attaques Physiques **et** Spéciales. Cahier ligne 293 : « puissance × 0,75 » (sans catégorie). Ajout : choisir stat ou puissance, une ou deux catégories.
14. **Objets tenus de la liste fermée.** Citation (liste de `C21`) : Rien, Baie Oran, Baie Sitrus, Baie Nanab, Baie Fraive, Baie Ceriz, Baie Prine, Restes, Griffe Rasoir, Bandeau, Grelot Coque, Loupe, Pièce Rune ; hors liste : Poussière d'étoile (Dwayne), Cartouche Motisma (Alm, avec la mention « ne disparaissent pas après utilisation »). Effets codés dans les formules : Restes `FLOOR(PV max / 16)` à la fin du tour ; Loupe précision ×1,1 ; Griffe Rasoir critique si lancer < 13 ; Grelot Coque « Récupère MAX(1, FLOOR(dégâts / 8)) PV ». Bandeau et Pièce Rune n'ont qu'un emoji (🧣, 🪙) et aucun effet. Cahier : §15 « Objet tenu… fond rouge quand son effet est conseillé » sans liste d'effets. Ajout : table `held_items` (§6) avec ces effets et un champ « effet à définir » pour Bandeau et Pièce Rune.
15. **Minimum d'un PV pour les dégâts de statut.** Citation : « Perd MAX(1, FLOOR(PV max/16)) PV chaque tour » (brûlure), `/8` (poison), `/12` (confusion), `/4` (malédiction). Cahier ligne 293 : fractions seulement. Ajout : arrondi inférieur, minimum 1.
16. **Nombre de coups par d20.** Citation : « Sur un d20 : 19-20 touche 5 fois, 18-17 touche 4 fois, 16-9 touche 3 fois, 1-8 touche 2 fois » (Charge Os, Balle Graine, Combo-Griffe). Cahier lignes 291 et 299 : « 2 à 5 coups » sans la répartition. Ajout : table de répartition dans les règles de combat.
17. **Précisions spéciales.** Citation : précisions « Toujours », « ~ », « - », « 70 (50 soleil, - pluie) », « Forcément, puis divisé par 2 à chaque utilisation consécutive » (Abri). Cahier : seulement « - ». Ajout : types de précision (fixe, toujours, dépend de la météo, dégressive).
18. **Capacités de départ (Nv 0) et capacités « ??? ».** Citation : lignes `Nv 0` (capacités à la création), `D = ???` pour les niveaux non révélés. Cahier §16 : movepools et « Capacités : les 4 dernières apprenables » (création). Ajout : règle de visibilité des niveaux futurs (« ??? ») (cahier S14) ; décider si les niveaux futurs sont cachés.

### 3.4 Pokémon et PC (§15, annexe B.2)

19. **Surnom par défaut « Espèce ? ».** Citation : `PC!B3 = IF(C3="Espèce","Surnom ?",C3&" ?")` → « Nirondelle ? », « Ptitard ? ». Cahier : « sinon le nom de l'espèce, qui suit l'évolution » ✓ ; mais les fiches existantes contiennent des surnoms valant « Espèce ? » (11 cas) : à traiter comme « sans surnom » à l'import.
20. **Sexe multiple ou inconnu.** Citation : valeurs `?` (25), `♂️♀️` (3), `♂️♀️?` (2). Cahier : « sexe » (§14). Ajout : valeur `unknown` explicite et `genderless`/`both` à distinguer à l'import.
21. **Pokémon confiés par un PNJ.** Citation : Nour `L3` = « 1Pokémon/Joueur » (5 Pokémon : Mozart, Pitchoune, Croissant, Coco, Mimi). Ajout : mécanisme de don d'un Pokémon par PNJ, limité à 1 par joueur (slice 10 ou 12).
22. **Groupes d'œufs personnalisés.** Citation : Smartphone `R3` = « ♀️Terrestre », `J4` = « ♂️Terrestre », valeurs Terrestre/Aérien/Insectoïde/Féerique & Végétal/Humanoïde/Aquatique/Amorphe/Végétal/Aquatique & Terrestre/Monstrueux. Cahier §4 (S11) : groupes d'œufs officiels depuis PokéAPI. Ajout : question 9.

### 3.5 Lieux et rencontres (§7, §8)

23. **Tables de rencontre saisonnières.** Citation : `Lieu!K1:R1` « Hautes herbes de jour en printemps ou été », « … en hiver ou automne », « … de nuit en printemps ou été », « … de nuit en hiver ou automne », « Visibles de jour », « Visibles de nuit », « Dans l'eau » (+ « Dresseurs : » à 8 badges). Cahier ligne 595 : « P = conditions (Visible, Hautes herbes, Dans l'eau, de jour, de nuit…) » sans saison. Ajout : les tables de rencontre dépendent de la saison (2 saisons) × jour/nuit pour les hautes herbes.
24. **Bonus de rencontre.** Citation : `RENCONTRE(nb, …)` : si `nb > H1 − D1` → « Pokémon rencontré selon bonus » (rencontre bonus, pas un Pokémon de la table) ; `D1` est le « Bonus » saisi. Cahier : plage de dé, bonus des titres (Pokéfan). Ajout : définir le « bonus » comme décalage du plafond du dé de rencontre.
25. **Zones manquantes dans les identifiants.** Citation : zones de `Lieu!B10` : Hameau De Lait, Repère φ2, Casino, avec numéros d'onglet `Magasin V11`, `V12` ; « Casino » a son onglet propre. Cahier ligne 596 : V1 à V10, R1 à R9, D1 à D3, S, MD. Ajout : V11 (Hameau De Lait), V12 (Repère φ2) et un identifiant pour le Casino dans `zones.json`.
26. **Écriture des noms de zones.** Citation : « Mont Strueux » (`Lieu!B10`, 85 occurrences dans `pokedex.json`) et « Mont Struosité » (cahier, 79 occurrences dans le Pokédex). Ajout : une seule forme, rattachée à l'identifiant D3.
27. **Échanges Crystal par paliers.** Citation : `ECHANGES(array, badges)` ne sélectionne que les mentions « 2 badges », « 4 badges », « 6 badges » ou « badges » (8) : donc paliers à 2, 4, 6, 8 badges. Pokédex : 303 mentions « Crystal si 2 badges », 435 « 4 », 412 « 6 », 9 « 8 » et **1** « Crystal si 1 badges » (jamais visible, car 1 < 2). Cahier S37 : « un palier par badge ». Ajout : question 8.

### 3.6 Smartphone (§9)

28. **Contacts par table, avec description.** Citation : `Smartphone On essaye!B3:C15` : « Prof. Cerise », « Tomate Cerise », « M. Framboisier », « Rose », « Luther », « Solal (Champion d'arène du Coin Plante-au-feu) », « Regina », « Seth », « Philippe », « Florence » ; « Conseil des 4 » : Kylian, Meredith, Purple, Yellow, Manoris, Prof. Cerise, Prof. Séko, Luther, Rose, Sherman, Ilario ; « one-shot » : Alm, Judith, Nathan, Martin, Patrick, Nour ; « Team Racket » : Thomas, Diffy, Lesly ; « S.W.A.G. » : Cléandre, Joée, Ventus, Loustic, Kalino, « Parents de Kalino », Prof. Cerise, Tomate Cerise, M. Framboisier, Sunnie, Owen. Cahier ligne 709 : « par défaut au moins tous les joueurs du groupe ». Ajout : `contacts-seed.json` par table (contenu de scénario, à valider).
29. **Contacts dont l'emoji est manquant** (`A6`/`A7` = 👤, 🤱🏻 sans nom dans Team Racket). Ajout : ignorer à l'import.

### 3.7 Mise en page et utilisation des fiches

30. **Boutons de la fiche.** Citation : ligne 1 « 🌟 » (tirage de chromatique), « Niveaux », « Soigner tous ». Cahier §14 : d1000, monter d'un niveau, soigner : ✓. Pas d'ajout, mais noter que la fiche n'a **pas** de bouton « d100 » ni « dé à N faces » (ils sont dans le Smartphone du site).
31. **Fiche « Tutoriel ».** Citation : `G1` « (Tutoriel) » dans 📄Vide, PC, Smartphones, Ville ; hyperliens de `B15` « pkmn.help/defense » (calculateur de défense externe). Cahier : `Tutoriel.pdf` pas encore intégré (D.2). Ajout : prévoir un lien d'aide contextuel par écran.

### 3.8 Règles de jeu contenues dans les fonctions nommées du classeur

32. **Ordre de recherche du Pokédex du Smartphone.** `POKEDEX(pokemon, pokedex)` : recherche de sous-chaîne sans accent ni casse sur FR puis EN ; la première ligne trouvée est affichée. Ajout : cahier §5 : spécifier la recherche « contient, insensible aux accents, FR et EN ».
33. **`HABITAT`** retire de la liste d'habitat les mentions « crée », « Team », « Crystal », « Casino » (non-zones). Ajout : séparer, dans le modèle de données, les vraies zones des mentions (« Échange avec Crystal si N badges », « Ville que l'on crée : … », « Team … », « Casino »).
34. **Paralysie** : `FLOOR.MATH(Vitesse × 0,5)` ✓ cahier ; **Confusion** : « Perd MAX(1, FLOOR(PV max/12)) PV sur un résultat pair et n'attaque pas ; disparaît après 5 tours » (cahier : pari pair/impair ✓).

---

## 4. Contradictions avec DOCUMENT_CODAGE.md

| N° | Cahier | Classeur | Proposition |
|---|---|---|---|
| C1 | B.2 : `A2` = « numéro de ligne source du Pokémon dans le Pokédex » | Valeur périmée (écarts de +1 à +8 lignes, 11 replis à 21) | Corriger B.2 : clé = nom d'espèce du PC ; la ligne n'est qu'un indice à vérifier. |
| C2 | §15 : « Faiblesses, résistances et immunités : calculées mais pas affichées sur le bloc » | Chaque bloc Pokémon affiche les 5 listes (x4, x2, x0,5, x0,25, x0) | Décision à confirmer (question 3). Les annexes B.2 et B.3 ne disent pas non plus qu'elles sont affichées dans la fiche. |
| C3 | Ligne 288 : « Bonus : multiplicateur unique qui remplace pour l'instant STAB… » ; lignes 268 et 278 listent STAB | Les fiches calculent un STAB ×1,25 automatiquement, en plus du « Bonus (multiplicateur) » saisi | Question 4. |
| C4 | Ligne 287 : critique « 20 sur le d20, ×1,5 » | Critique si lancer < 6 (5 %), < 13 avec la Griffe Rasoir ; touche si lancer ≤ précision | Question 4. |
| C5 | Ligne 293 : brûlure « puissance × 0,75 » | Attaque × 0,75 pour les deux catégories | Question 4. |
| C6 | S37 : « Sa liste s'agrandit d'un palier par badge » (Crystal) | Paliers à 2, 4, 6, 8 badges (fonction `ECHANGES`) ; 303 / 435 / 412 / 9 mentions + 1 mention « 1 badges » orpheline | Question 8. |
| C7 | Ligne 1981 : « PtdR de départ : fixés par le meneur » | Modèle : 2 000 ; titre « Richard » = double ; Armand « (le nécéssaire) » | Question 6. |
| C8 | Ligne 596 : « Mont Struosité » ; zones V1 à V10 | « Mont Strueux » ; V11 Hameau De Lait, V12 Repère φ2, Casino | À normaliser (§3, ajouts 25 et 26). |
| C9 | Annexe B.6 : « 9847 cellules contiennent une formule » | 13 446 balises `<f>` (12 110 avec texte) | Retirer ou documenter le chiffre. |
| C10 | §4/S11 : groupes d'œufs depuis PokéAPI | Groupes d'œufs personnalisés, saisis à la main | Question 9. |
| C11 | §15 : « Centre Ranger commun à toutes les tables » (ligne 789) | Listes de Centre Ranger et de PC par table (Smartphone collectif) | Question 10. |
| C12 | Ligne 959 : « Baie Citrus » | « Baie Sitrus » dans 24 onglets (modèle, exemple, 22 fiches) ; « Baie Citrus » dans 3 (Tyney, Ventus, Armand) | Normaliser : question 11. |
| C13 | B.1 : « 🏙️Ville : liste de lieux, objets, magasins… » ; « 🪧Lieu : carte, rencontres, magasins » | Voir §2.2 | Corriger B.1. |

---

## 5. Questions à poser au propriétaire

Chaque question est suivie d'une réponse par défaut, à adopter si le propriétaire ne tranche pas.

1. **Titres hors liste.** Faut-il ajouter Statik, Fou, Maudit, Touriste, Richard, Fidèle et Maître Pokémon à la liste des titres, avec les effets écrits dans le classeur ? *Défaut : oui, avec effet affiché en texte ; effet appliqué par le code seulement pour Collectionneur (bonus de capture), Dénicheur (deux tirages), Cuisinier (effets de baies), Richard (PtdR de départ ×2), Athlète, Arlequin ; les autres sont « appliqués par le meneur ».*
2. **Titres au féminin.** Garde-t-on les deux formes (Collectionneur / Collectionneuse, Infirmier / Infirmière, Cuisinier / Cuisinière, Dénicheur / Dénicheuse), selon le genre du personnage ? *Défaut : oui ; genre « indéterminé » = forme masculine.*
3. **Faiblesses et résistances dans le bloc Pokémon.** Le cahier (§15) dit qu'elles ne sont pas affichées sur le bloc ; toutes les fiches du classeur les affichent. *Défaut : suivre le cahier (Pokédex du Smartphone seulement), sauf si le dresseur est « expert » (palier S14).*
4. **Règles de combat des fiches.** Garder dans le site : STAB ×1,25 automatique en plus du « Bonus » ? tirage d100 (critique sur ≤ 5) plutôt que d20 ? Brûlure ×0,75 sur l'attaque ou sur la puissance, physique seulement ou les deux ? *Défaut : STAB ×1,25 automatique ; d100 côté serveur, critique si lancer ≤ 5 (12 avec la Griffe Rasoir) ; brûlure ×0,75 sur la puissance, physique seulement.*
5. **Types et BST du classeur contre le Pokédex.** Pour les 15 Pokémon dont les valeurs du PC diffèrent du Pokédex actuel (Zorua, Élekid, Bulbizarre, Lapyro, Pikachu de Red…), laquelle fait foi ? *Défaut : la valeur du classeur est conservée par individu (types et BST propres) ; le rapport d'import liste chaque écart.*
6. **PtdR de départ.** Fixer 2 000 par défaut (valeur de 📄Vide), doublé pour Richard, modifiable par le meneur, illimité pour les PNJ ? *Défaut : oui.*
7. **Âge.** Texte libre avec nombre facultatif ? *Défaut : oui.*
8. **Échanges avec Crystal.** Paliers à 2, 4, 6, 8 badges comme dans le classeur (et la mention « 1 badges » à corriger), ou un palier par badge (S37) ? *Défaut : paliers 2/4/6/8 ; la mention « 1 badges » est traitée comme 2.*
9. **Groupes d'œufs.** Garde-t-on les groupes personnalisés du classeur (Terrestre, Aérien, Insectoïde, Féerique & Végétal, Humanoïde, Aquatique, Amorphe, Végétal, Monstrueux) ou les 15 officiels ? Où se trouve la liste complète par espèce (elle est tapée à la main dans les Smartphones) ? *Défaut : officiels (PokéAPI) comme base, et les valeurs du classeur comme surcharge pour les espèces concernées.*
10. **Centre Ranger commun ou par table.** Le Smartphone du classeur ne montre que les Pokémon de la table ; le cahier parle d'un Centre Ranger commun (œufs entre tables). *Défaut : stockage commun, mais le Smartphone n'affiche que les Pokémon des personnages de la table.*
11. **Orthographe à unifier.** Baie Sitrus / Baie Citrus, Zénith / Zenith, Groz'Yeux / Groz’Yeux, Mont Strueux / Mont Struosité, « Os rare » / « Os Rare », « Pierre feu » / « Pierre Feu ». *Défaut : Baie Citrus (comme le cahier), Zénith, apostrophe droite, Mont Struosité, majuscule sur le second mot.*
12. **Table « one-shot ».** Le Smartphone liste « Judith » mais l'onglet est « Capucine » (même rang d'onglet : probablement la même personne) ; « Manoris » dans « Conseil des 4 » et « Manora » dans l'onglet. Même personne ? *Défaut : oui, un seul personnage, avec le nom de l'onglet.*
13. **Fiches sans table.** Beni, Valentin, Bruno, Oscar, Maxime (fiches vides ou presque), Armand, Dwayne, Cerise, Nour (PNJ). Doit-on les importer comme PNJ du meneur, ou ignorer les fiches vides ? *Défaut : importer comme PNJ les 4 qui ont un rôle (Armand, Dwayne, Cerise, Nour) ; ignorer Beni et traiter Valentin, Bruno, Oscar, Maxime comme brouillons de joueurs.*
14. **Bandeau et Pièce Rune.** Quels effets ? *Défaut : aucun effet codé, objets à effet « à définir ».*
15. **Illustrations d'objets.** Les images d'objets viennent de sites externes (Bulbagarden, DeviantArt, Serebii…). Les recopier sur Drive ? *Défaut : oui, sinon objets sans illustration (emoji seul).*
16. **Données de scénario des Smartphones.** Les contacts de chaque table (Prof. Cerise, Solal, Regina…) sont du contenu de scénario : doivent-ils devenir des PNJ de démonstration ? *Défaut : oui, en `contacts-seed.json`, que le meneur peut modifier.*

---

## 6. Données à importer en JSON

Répertoire cible : `src/data/` pour les données de jeu, `tests/fixtures/` (ou équivalent) pour les jeux d'essai. J'ai généré cinq fichiers dans `(dossier temporaire de lecture)\json\` et `(dossier temporaire de lecture)\type-chart.json` ; les autres sont à produire.

| Fichier | Contenu et champs | Source (onglet / colonnes) | État |
|---|---|---|---|
| `src/data/type-chart.json` | 120 relations : `attacker`, `multiplier` (2, 0.5, 0), `defender` | 📄Vide `AG3:AI122` (la formule de faiblesses ne lit que jusqu'à la ligne 121 : la ligne 122 Fée→Poison x0,5 n'est jamais utilisée pour afficher les résistances d'un type Poison) | **Généré** : `lecture/type-chart.json` (identique à la table officielle) |
| `src/data/titles.json` | `id`, `labelMasculine`, `labelFeminine`, `effectText`, `effectKind` (`code`/`meneur`), `examples` | 📄Vide/fiches `C4:D4`, `Yellow!D2` ; effets chiffrés : `Nour!K9:M14` | **Généré à titre indicatif** : `lecture/json/titles-observed.json` (14 titres observés) |
| `src/data/held-items.json` | `id`, `nameFr`, `emoji`, `description`, `effect` (`healPerTurnFraction: 1/16`, `accuracyMultiplier: 1.1`, `critThreshold: 13`, `healOnDamageFraction: 1/8, min 1`, `berry: {restoreHp, die}`), `consumable` | Liste de validation `C21` (13 valeurs) + descriptions `D21` + `Abby!K26:M26` | À produire |
| `src/data/inventory-template.json` | `category` (Balls, Soin, Baies, Engrais, Trésors, Leurres, Apparitions, Pierres, Bonbons, Sac), `items[]` : `nameFr`, `emoji`, `effect`, `imageUrl` | 📄Vide `J2:P26`, hyperliens `xl/worksheets/_rels/sheet7.xml.rels` (liens d'images), `Tyney!R3:V7` (bonbons) | À produire |
| `src/data/berry-effects.json` | `berry`, `restoreHp`, `restoreDie`, `cures[]`, `cookVersion` (`restoreHp`, `restoreDie`, `cures[]`) | 📄Vide `K12:M18`, `Nour!K9:M14` | À produire |
| `src/data/status-conditions.json` | `id` (`burn`, `poison`, `paralysis`, `freeze`, `sleep`, `confusion`, `attraction`, `curse`), `labelFr`, `perTurnFraction` (1/16, 1/8, 1/12, 1/4), `minimum: 1`, `speedMultiplier` (0,5), `durationText` | 📄Vide `D13` (liste) et formule `E13` | À produire |
| `src/data/lieu-modes.json` | modes (`map`, `shop`, `encounters`, `berries`, `football`, `workshop`, `trade`), catégories de rencontre (7 libellés) | 🪧Lieu `A10` (liste), `K1:R1` | À produire |
| `src/data/zones.json` (complément) | `id` (V1…V12, R1…, D1…, `S`, `MD`, `CASINO`), `labelFr`, `emoji`, `shopIndex` (rang d'onglet `Magasin V<n>`) | 🪧Lieu `B10` (liste de 27), 🏙️Ville `E1` (liste de 14) | À produire ; à fusionner avec le fichier du cahier annexe G |
| `src/data/shop-regroupement-chantier.json` | `emoji`, `nameFr`, `nameEn`, `price`, `effect`, `section` (`places`/`shop`/`museum`) | 🏙️Ville `A4:E77` (une seule zone en cache) | À produire ; sert de fixture, la source des magasins reste `Magasin V<n>` du classeur Unean_Pokemon |
| `src/data/contacts-seed.json` | `table`, `emoji`, `name`, `description` | Smartphones : `B3:C15` (On essaye), `B3:B13` (Conseil des 4), `B3:B8` (one-shot), `B3:B5` (Team Racket), `B3:B13` (S.W.A.G.) | À produire |
| `src/data/egg-groups-custom.json` | `species` (nom du PC ou du Pokédex), `groups[]` | Smartphones `R3:R…`, `J3:J6` (valeur sans le symbole de sexe) | À produire après la question 9 |
| `tests/fixtures/pc-pokemon.json` | 117 Pokémon : `pcBlockRow`, `sourceRowIndexDrifted`, `emoji`, `nickname`, `species`, `sex`, `ownerSheet`, `level`, `shiny`, `type1`, `type2`, `ability`, `abilityDescription`, `statsAtLevel[6]`, `bst[6]` | 💻PC, blocs de 16 lignes de la ligne 19 à 1891 (A(r−1), A, B, C, D, E, C(r+1), D(r+1), B(r+2)/C(r+2), C(r+3), D(r+3), B(r+9..r+14), D(r+9..r+14)) | **Généré** : `lecture/json/pc-pokemon.json` |
| `tests/fixtures/team-slots.json` | 75 emplacements de 29 fiches : `sheet`, `slot`, `nickname`, `species`, `sex`, `level`, `evolutionLevelShown`, `status`, `type1`, `type2`, `ability`, `heldItem`, `currentHp`, `stats[6]`, `moves[]` (`name`, `type`, `category`, `power`, `accuracy`, `effect`) | fiches : lignes `r`…`r+22` pour `r` = 11 + 29 k | **Généré** : `lecture/json/team-slots.json` (Dwayne est décalé : les blocs commencent à la ligne 2 ; ses emplacements sont lus à tort : à refaire pour cet onglet) |
| `tests/fixtures/characters-header.json` | 29 fiches : `sourceSheet`, `group` (déduit de l'ordre des onglets), `genderEmoji`, `name`, `age`, `title`, `titleEffect`, `ptdr`, `badges`, `bag[]`, `summary` | fiches `A2:C8`, `D4`, `D6` | **Généré** : `lecture/json/characters-header.json` |
| `tests/fixtures/learnsets-fiches.json` | `sheet`, `pokemon`, `level` (`0`, `CT`, nombre), `moveName`, `type`, `category`, `power`, `accuracy`, `effect`, `known` (faux si « ??? ») | fiches, lignes 186 et suivantes, colonnes B à I (ordre des colonnes F-G-H à détecter par valeur) | À produire (jeu d'essai de l'import, pas une source de vérité) |

Remarques d'import communes à tous ces fichiers :

- Ne rien importer des 277 cellules d'erreur ; ignorer toute capacité d'un emplacement vide (surnom absent ou « Espèce ? »).
- Convertir `50.0` en entier ; garder `-`, `~`, `Toujours`, `25x`, `18x` comme textes de puissance ou de précision.
- La dernière ligne de la table des types et de la fiche est à lire jusqu'à la ligne 122, pas 121.
- Identifier les personnages par le nom d'onglet sans emoji (« Abby », « Tyney », « 🧒 Exemple » → « Exemple ») : le nom du personnage (`B2`) et le nom de l'onglet diffèrent (« Abby Framboisier », « Alm Rolp », « Tyney Cerise »).
