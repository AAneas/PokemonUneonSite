# Rapport idees-3 : Pokemon_idees.txt, lignes 3101 a 4634

Rapport existant lu : docs/lectures/pokemon_idees.md (il couvre deja : equipes des boss, niveaux, listes d'emprunt l. 3097-3103, talents Plante R13, BotW Q13, natures R3). Je ne le refais pas.

## Nature de la tranche (a savoir avant de lire la suite)

- l. 3101-3103 : fin des listes « Empruntable Nv 3 / Nv Max » et « Specifique a un scenario » (Mew).
- l. 3195-4563 : index inverse « Pokemon : lieux ». C'est **la colonne Habitat (M) du Pokedex du tableur**, recopiee a la main. Verification : `src/data/pokedex.json` contient deja les memes mentions (« Repere φ2 (Phi-deux) », 303 « Crystal si 2 badges », 435 « 4 », 415 « 6 », 9 « 8 », 1 « 1 badges »). Le fichier texte en donne 32 / 36 / 58 / 1 lignes (plus de lignes que d'especes, certaines lignes groupent plusieurs especes ou formes). **Il n'apporte donc pas de donnee nouvelle de lieu** : toute question sur « ou trouve-t-on X » se repond par pokedex.json.
- l. 4564-4603 : idee « Style Breath of the Wild » ; l. 4617-4634 : talents Plante par palier (deja vus dans pokemon_idees.md Q13 / R13).

Ce qui reste utile : des regroupements qui, lus ensemble, repondent a des points ouverts ou precisent des slices 21, 26, 27, 31 (voir plus bas).

---

## A. Reponses ou appuis pour des points ouverts

**A1. Slice 21 (Casino) : « prix des Pokemon a fixer par simulation » (DOCUMENT_CODAGE l. 1440, « onglet 🎰Casino : objets au-dessus de la ligne de Motisma, Pokemon en dessous »).**
La source donne la **liste des Pokemon rattaches au Casino de Metropole Igone** (mention « Casino de Metropole Igone » dans leur habitat) : Salameche, Carapuce, Chenipan, Aspicot, Rattata, Abo, Nosferapti, Ferosinge (male et femelle), Chetiflor, Tentacool, Racaillou, Maudipa (077+1), Grainipiot male, Laporeille, Couaneton, Tritox, Flotillon : 18 especes, toutes « de Uneon », sauf Maudipa. Lignes : 3199, 3202, 3205, 3209, 3221, 3225, 3248, 3268, 3270, 3287, 3290, 3292, 3298, 3568, 3744, 3880, 4072, 4289. Ex. l. 3199 : « 004-Salameche de Uneon (dragon) : Casino de Metropole Igone, Volcan Fer, … ».
Ce sont tous des Pokemon de stade 1 ou communs, aucun legendaire. Appuie l'hypothese que les prix Pokemon du Casino sont de ce niveau (la liste exacte vient de l'onglet Casino, a comparer a l'import). Rien sur les prix en jetons.

**A2. Slice 31 (Monde Distorsion) : « Ultra-Chimeres et Paradoxes restent dans le Monde Distorsion » (l. 1624) et « combattre des Ultra-Chimeres en progressant » (l. 1617).**
La source dit lesquels apparaissent dans le Monde distorsion (37 lignes, l. 3777-3779, 3784-3785, 4116-4122, 4125-4127, 4320-4331, 4341-4342, 4345-4348, 4355-4358). Tous porteurs du suffixe « distordu » :
- Creatures du lac : Crehelf, Crefollet, Crefadet distordus (ténebres/psy) ; Giratina affaibli (spectre) ; Cresselia distordu (psy/fee).
- Ultra-Chimeres : Mouscoto (794), Cancrelove (795), Câblifère (796, « et son Gigamax »), Bamboiselle (797), Katagami (798), Engloutyran (799), Necrozma et Ultra-Necrozma de Uneon (800, dragon/divin), Vemini et Mandrillon (803-804), Ama-Ama (805), Pierroteknik (806).
- Paradoxes (984-995, 1005-1010, 1020-1023) : Fort-Ivoire, Hurle-Queue, Fongus-Furie, Flotte-Meche, Rampe-Ailes, Pelage-Sable, Roue-de-Fer, Hotte-de-Fer, Paume-de-Fer, Tetes-de-Fer, Mite-de-Fer, Epine-de-Fer, Rugit-Lune, Garde-de-Fer, Koraidon, Miraidon, Serpente-Eau, Vert-de-Fer, Feu-Percant, Ire-Foudre, Roc-de-Fer, Chef-de-Fer.
Citation : « 800-Necrozma et Ultra-Necrozma de Uneon (dragon/divin) : Monde distorsion » (l. 4116-4127 selon le bloc). Ce que le DOCUMENT_CODAGE ne dit pas : la liste exacte et le fait que les Paradoxes sont des formes « distordu(e) » (types differents de l'officiel).

**A3. Slice 26 (Team des Teams) et annexe evolutions (l. 2487, 2493) : « Robotisation (evenement declenche par le meneur, lie aux Mechas, slice 33) ».**
La source place la robotisation **au Repere φ2** : « 773-Silvallie robot de Uneon (psy/acier) : Robotisation au Repere Team des Teams : Repere φ2 (Phi-deux) » (l. 4093), alors que Silvallie primordial est « Evolution aux Colonnes Lances » (l. 4092). Appuie : la robotisation se fait au repaire de la Team des Teams (pas seulement par decision du meneur). A concilier avec la formulation actuelle (a proposer au meneur : bouton « Robotiser » disponible au Repere φ2, plus l'evenement meneur).
Meme logique pour Type:0 : « 772-Type:0 de Uneon (psy) : Specifique a un scenario : Fondation Æther, Empruntable Nv Max » (l. 4091). Le Type:0 est donc empruntable au rang Max meme si la Fondation Æther est « laissee de cote » (CODAGE l. 2746).

**A4. Slice 27 (Hameau de lait) : « Partout : Latias et Latios de Uneon » (l. 1543).**
Precision de la source : « 380-Latias de Uneon (vol/fee) : Partout sauf Repere des Teams (unique) », idem Latios (l. 3704-3705). Donc : partout sauf au Repere, et **unique** (un seul exemplaire, comme la regle l. 1382 « Une espece unique n'apparait qu'en un exemplaire »). Latias et Latios sont aussi les seuls avec Rayquaza a porter une mention d'unicite : « 384-Rayquaza de Uneon (dragon/electrique) : Unique : Ville arene dragon : Val Saherienne, Route 6 : Desert aux ions » (l. 3708). Le CODAGE (l. 1371, 1382) a la regle generale mais ne dit pas que ces trois sont les « uniques » marques du tableur.

**A5. Slice 27 : « Feu/Desert pres d'Onsen »** : la source ecrit « Zone Feu : Desert » presque partout, et « Desert pres de Onsen » une seule fois (Malamandre male, l. 4074 ; l'en-tete de la zone est l. 3088, hors tranche). Appui a la graphie du CODAGE, qui retient « Desert pres d'Onsen » : c'est la variante rare, donc probablement un ajout recent. Rien a trancher, juste harmoniser le libelle.

**A6. Slice 10 (Crystal, paliers 2/4/6/8, S37 « Modifiee »).**
Le fichier confirme les 4 paliers (« Echange avec Crystal si 2 badges / 4 / 6 / 8 ») et ajoute deux cas non couverts :
- palier **conditionne par un evenement, pas par les badges** : « 201-Oizarbi (psy/vol) : Dans la zone secrete du Desert aux ions, Echange avec Crystal si zone secrete du Desert aux ions decouverte » (l. 3481) ;
- une ligne **sans palier** : « 363,364,365-Obalie, Phogleur et Kaimorse femelle de Uneon … Echange avec Crystal » (l. 3685), et l'en-tete « XXX-Pokemon pas de Uneon : Echange avec Crystal (ou Pokemon de depart) » (l. 3195) : les Pokemon officiels ne sont pas dans la liste de Crystal sauf Pokemon de depart.
Le CODAGE (l. 1212, 1223, S37) ne cite ni l'echange conditionne par une zone secrete, ni la ligne sans palier. Une seule espece a 8 badges : Dragolourdo (982+1, l. 3956 environ).
Repartition donnee par le texte (a verifier avec pokedex.json, qui compte 9 mentions « 8 badges ») : 2 badges = formes de depart communes (Chenipan, Aspicot, Roucool, Rattata, Mystherbe, Paras, Caninos…) ; 4 = leurs evolutions et Salameche, Pikachu, Goupix, Rondoudou… ; 6 = starters finaux, Nidoran…, Rhinocorne, Lokhlass.

**A7. Slice 26 (emprunts) : paliers de rang.** Comptes de lignes par rang dans l'index : Nv 1 = 189, Nv 2 = 201, Nv 3 = 179, Max = 31 mentions (et 602 mentions du Repere au total). Le CODAGE (l. 2967) donne 183, 190, 166 et 30 (nombre d'especes). Pas de contradiction (lignes != especes) ; simple appui.

**A8. Natures : listes braves / lachees (l. 3931-3932).** Deja dans pokemon_idees.md R3. Precision : les 12 « braves » (Hardi, Solo, Rigide, Mauvais, Brave, Assure, Malin, Foufou, Bizarre, Malpoli, Presse, Serieux) et 13 « lachees » (Docile, Lache, Relax, Modeste, Doux, Pudique, Discret, Calme, Gentil, Prudent, Timide, Jovial, Naif) donnent 25 natures : **les natures officielles sont deja classees**. Le CODAGE (l. 2450, 3048) dit « quand les natures existeront, elles remplaceront cette regle pour Abo » : la regle de depart pour Scalpion/Scalproie/Scalpereur (braves → acier/combat ; lachees → acier, l. 3927-3932) est a ranger avec celle-la. Verification faite : « Scalpion » a 0 occurrence dans DOCUMENT_CODAGE.md (voir B3).

---

## B. Elements absents de la doc (regroupes par slice), avec question et reponse par defaut

**Slice 15 (minage et fossiles)**
- B1. Liste complete des fossiles ressuscitables (l. 3412-3414, 3538, 3654-3655, 3729-3731, 3865-3866, 4006-4008, 4204-4207, etiquette « A faire revivre ») : Amonita/Amonistar, Kabuto/Kabutops, Ptera (« et mal ressuscite (dragon/roche) »), Tyranocif ressuscite (roche/electrique), Lilia/Vacilys, Anorith/Armaldo, Kranidos/Charkos (mal ressuscites roche/spectre ; bien ressuscites acier, acier/poison), Dinoclier/Bastiodon, Carapagos/Megapagos, Arkeapti/Aeropteryx (mal : spectre/glace), Ptyranidur/Rexillius (mal : spectre/dragon), Amagara/Dragmara, Galvagon, Galvagla, Hydragon, Hydragla. Le CODAGE (l. 1322, 1324, 1330) donne la regle (12 h, 10 % de mal ressuscites) mais **pas la liste des 18 lignes ni qui a une version mal ressuscitee**. Dix lignes ont une variante « mal ressuscite ».
  Question : « Quels fossiles donnent quelle espece, et lesquels ont une forme "mal ressuscitee" ? » Defaut : la liste de la source, avec « mal ressuscite » seulement pour Ptera, Kranidos/Charkos, Arkeapti/Aeropteryx et Ptyranidur/Rexillius. A faire verifier : « Kranidos (acier) et Charkos bien ressuscites » (l. 4008) contredit la ligne « mal ressuscites roche/spectre » seulement par le type, c'est bien deux resultats differents.
- B2. Les Pokemon de Galar fossiles (Galvagon, Galvagla, Hydragon, Hydragla) ne sont pas cites dans le CODAGE : defaut, de Uneon (« de Uneon » ecrit dans la source), obtenus dans la Mine de rien.

**Slice 26 / 27 (emprunts, Hameau)**
- B3. Particularite « braves / lachees » : voir A8, a ajouter a l'annexe evolutions avec Scalpion. Question : « Quelle regle pour l'evolution de Scalpion avant l'arrivee des natures ? » Defaut : meme methode que pour Abo (capacites ou tirage serveur), jusqu'aux natures. Scalpion, Scalproie et Scalpereur : 0 occurrence dans DOCUMENT_CODAGE.md (Grep fait) : regle absente.
- B4. Mew : « 151-Mew de Uneon (psy/poison) et tentative ratee (psy/tenebres) : Specifique a un scenario : Repere » (l. 3423). La « tentative ratee » (psy/tenebres) est la version echouee du clone : le CODAGE (l. 1526) ne mentionne que Mew de Uneon. Question : « Mew a une version ratee obtenable aussi ? » Defaut : oui, un second Pokemon scenarise (Mewtwo rate), meneur decide.

**Slice 31 / scenario (apres-jeu et legendaires)**
- B5. Localisation et conditions des Legendaires (zone ou ils sont, jour/nuit), absentes du CODAGE hors Mew, Mewtwo, Jirachi, Latias/Latios, Hoopa, Groudon/Kyogre : Artikodin (Epave Enture), Electhor et Lugia, Regice, Deoxys, Victini, Volcanion, Kyurem de nuit, Blizzeval (Mont Strueux), Sulfura, Reshiram/Zekrom (jour au Val Saherien, nuit au Desert), Zygarde forme vitale (jour) et mortelle (nuit) au Desert aux ions, Raikou (Val Saherien), Entei, Darkrai, Xerneas mortel, Hoopa, Spectreval (nuit, Cimetiere Rance), Suicune et Sylveroy (Foret Alize), Ho-Oh et Shaymin (jour, Plaine Conscience), Regirock (Mine de rien), Registeel, Celebi, Marshadow, Zeraora (Marais Veur), Heatran, Wushours/Demeteros avatar (Ligne Ifuge), Zacian, Zamazenta, Magearna, Regigigas (Hameau Diable), Eternatos « forme boost » (« Plateau Mnipotence pres de Detour 3 : Mont Strueux », l. 4216), Solgaleo et Lunala (Cimetiere Rance), Diancie (trois formes), etc. Lignes 3330-4400 (index). Tout cela est dans le Pokedex (colonne Habitat) donc deja importe ; **a ajouter a la doc seulement comme regle** : les legendaires du tableur ont un lieu fixe, pas de tirage.
  Question : « Un Legendaire de la liste apparait-il comme les autres via le des de zone, ou seulement par evenement ? » Defaut : seulement par evenement du meneur (regle l. 1371 : un Legendaire « encore impossible a capturer » est relance au tirage du jour), tant que l'amelioration « capture a plusieurs » n'est pas atteinte.
- B6. « 251-Celebi de Uneon (fee/vol) : Apres la fin du jeu : Route 7 : Marais Veur » (l. 3542) : Celebi n'apparait qu'apres la fin du jeu, au Marais Veur. Le CODAGE n'a aucune mention de Celebi (verifie : 0 occurrence ; l. 1748 et 2529 parlent d'un post-game « eventuel », fusions Necrozma/Zygarde). Question : « Celebi est-il le premier contenu post-jeu ? » Defaut : oui, a poser comme drapeau « fin du jeu » (deja un drapeau de scenario l. 1271).
- B7. Cosmovum : « Indisponible a l'etat sauvage » (l. 4113). Evolution de Cosmog (Bourgade Age-Lointain, Nv44 avec Joyau Psy dans pokedex.json). Defaut : se gagne par evolution (Cosmog → Cosmovum Nv66), jamais en rencontre.
- B8. Shifours « Introuvable a l'etat sauvage » (l. 4218, 4336) : deja couvert (l. 2495, Rouleaux). Gromago « Introuvable a l'etat sauvage (evolution en recuperant un bonbon de Mordudor de chaque route/ville) » : deja couvert (l. 2498). Rien a ajouter.

**Slice 18 (Tera) / autres**
- B9. Rien de plus dans cette tranche sur les badges ou la Tera.

**Idee « Style Breath of the Wild » (l. 4564-4603)** : deja classee « Projet eventuel futur » (DOCUMENT_CODAGE l. 2745), mais trois elements de cette idee sont repris dans la doc sans etre cites comme tels : « envoyer les Pokemon en trop dans la ville de depart (zoo… se baladent dans la ville) » (l. 4574) ressemble au PC « free roam » (CODAGE l. 2537) ; « chevaucher des Pokemon volants, courants ou nageants » (l. 4592) correspond a la chevauchee du train (CODAGE l. 1496-1502) ; « chaque Pokemon pourra drop des objets utiles… champignon de Paras » (l. 4601) correspond aux drops (couvert). Question possible : « Les capacites de type (nager, planer, grimper, etc., l. 4586-4599) servent-elles de regle de monture (une monture par type) ? » Defaut : non pour la V1 ; la liste des montures chevauchables reste a faire (CODAGE l. 1496, « liste a etablir »). Utile seulement comme point de depart pour cette liste : Normal courir, Vol planer, Eau nager, Roche grimper.

**Talents Plante (l. 4617-4634)** : classes « Nuls » (Fuite, Absorbe-Eau, Benet), « OK » (Chlorophylle, Engrais, Herbivore), « Forts » (Joli Sourire, Medic Nature, Feuille Garde, Don Floral, Murissement). Aucune mention de palier de talent dans le CODAGE (recherches sur « palier », « fort », « Medic Nature » : rien). Question : « Veux-tu une note de puissance par talent (nul / OK / fort) pour choisir les talents des Pokemon crees ou des boss ? » Defaut : non, seulement dans la fiche du Pokemon si tu relis la liste (idee inachevee : seul le type Plante est fait).

---

## C. Contradictions avec une decision notee

Aucune contradiction nouvelle dans cette tranche. Deux points a surveiller :

- C1. **Fondation Æther « laissee de cote pour l'instant »** (CODAGE l. 2746) alors que la source y place Genesect 2.0 (acier/electrique, acier/feu, acier/eau, acier/glace) et Type:0 (« Specifique a un scenario : Fondation Æther », l. 3958, 4091). Pas de conflit tant que la zone n'est pas codee ; mais Type:0 reste obtenable par emprunt Nv Max (l. 4091), donc un Pokemon est deja jouable sans la zone.
- C2. **« Robotisation : evenement declenche par le meneur »** (l. 2487) face a « Robotisation au Repere Team des Teams » (l. 4093) : pas contradictoire, mais le lieu est un precision (voir A3).
- (Pour memoire) Compte « 6 badges » : pokedex.json donne 415 mentions, `docs/lectures/protagonistes.md` en compte 412 : ecart de 3 sans effet, a ne pas trancher.

Limites : l'index inverse est un doublon du Pokedex importe, donc je n'ai pas relu chaque ligne ; j'ai filtre les motifs non standards (mentions sans zone, « Unique », « Indisponible », « Introuvable », « Specifique a un scenario », « Partout sauf », « Robotisation », « Dans la zone secrete », conditions de jour/nuit) et regroupe les lignes par lieu special (Casino, Monde distorsion, Colonnes Lances, fossiles). Les numeros de ligne sont ceux de Pokemon_idees.txt, verifies.
