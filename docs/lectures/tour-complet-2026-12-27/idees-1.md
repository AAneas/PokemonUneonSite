# Rapport : Pokemon_idees.txt, lignes 1 à 1550

Méthode. J'ai lu les lignes 1 à 1550 (les listes d'équipes numérotées et les tables de rencontre de la ligne 590 à 716 ont été parcourues, pas relues Pokémon par Pokémon). J'ai relu `docs/lectures/pokemon_idees.md` et je n'en reprends que ce qui reste utile. Chaque élément « absent » a été cherché dans tout `DOCUMENT_CODAGE.md` par plusieurs mots-clés. Les numéros « l. N » sont ceux de `Pokemon_idees.txt` ; « DC N » désigne la ligne N de `DOCUMENT_CODAGE.md`.

Constat général : le document de codage a déjà absorbé les champions, niveaux, titres, tables de rencontre, mine, minage, Hameau (zones thématiques), Team des Teams, Métamorph, Tour de combat, quiz, football. Les manques sont donc surtout des **listes de Pokémon**, des **règles fines du Capstick**, des **PNJ nommés**, des **détails de lieux des slices 27 à 35** et quelques **points où la source donne un autre ordre ou une autre règle**.

---

## A. Réponses ou appuis pour des points ouverts

**A1. « Une liste à établir » de Pokémon chevauchables (slice 24, DC 1496 ; DC 2519).**
La source donne les montures prévues et une liste de volants prêtables :
- Montures par zone : Tropius au début de la mer (l. 915, 1 212, 1 242, 1 455), Lokhlass mâle de Uneon pour le désert (l. 1 308-1 309 : « Pour se déplacer dans le désert, on nous propose des montures : 131-Lokhlass mâle de Uneon (sol/roche) »), « Pokémonture ? » pour la montagne avec comme candidats « Rhinos ? Galegon ? Torterra ? Luxray ? Frison ? Chevroum ? » (l. 1 455), Mammochon de la rivale (« Rivale sur le dos de son Mammochon », l. 1 084 et 1 094). Dogrino sert de monture à Athéna (l. 1 600, hors de ma tranche).
- Volants prêtables « à compléter » (l. 1 305-1 306), 37 formes : Dracaufeu de Uneon, Papillusion (femelle, mâle) de Uneon, Dardargnan de Uneon, Roucarnage de Uneon, Grodoudou de Uneon, Cowboyticho, Cizayox de Uneon, Draco de Uneon, Noarfright, Togekiss mâle de Uneon, Xatu de Uneon (mâle, femelle), Yanmega de Uneon, Corboss de Uneon, Insoatl, Démanta de Uneon, Hélédelle de Uneon, Piratross, Vibraninf de Uneon, Altaria de Uneon, Tropius mâle de Uneon, Étouraptor de Uneon, Grodrive de Uneon, Harpaon, Déflaisan de Uneon, Dragula de Uneon, Lakmécygne de Uneon, Vaututrice de Uneon, Flambusard de Uneon, Bazoucan de Uneon, Comèterreur, Dispareptil de Uneon, Pygargne, Lestombaile (mâle, femelle de Uneon), Flamenrouge de Uneon.
- Ces noms sont absents de DC (Cowboyticho, Flamenrouge : 0 occurrence ; Pygargne : une seule, DC 2977, sans rapport).
- Proposition de règle, cohérente avec la décision du 27/12 (« les volants qui portent sans difficulté y figurent d'office ») : chevauchable = colonne K « Volant » (pas « Vole difficilement ») + Tropius, Lokhlass, Mammochon, Dogrino + les 6 candidats montagne si l'utilisateur les valide. La liste l. 1 306 sert de contrôle : tout Pokémon de cette liste devrait être « Volant » en colonne K.

**A2. Capstick : « ordre à fixer avec le scénario » (slice 13, DC 1287).**
La source fixe l'ordre, par Centre Ranger (déjà évoqué à DC 2681 en une ligne, mais sans le détail) :
- R2 Forêt Alizé (l. 908, 298) : contrôle temporaire, détection d'évolution, bonus +5, numérisation des Pokémon vers le PC.
- R5 Canal Terre (l. 352, 1 209) : bonus +10, utilisation sur l'eau, recherche de doubles-types ; Tropius prêtable.
- R6 Désert aux ions (l. 381, 1 315) : « capstick laser (rayon de lumière vertical pour capsticker les Poké volants), le snatching, la purification des Pokémon obscurs, analyse de la catchrate d'un Poké » ; Lokhlass à rendre.
- R8 Pente Nue (l. 414, 1 454) : bonus +15, « capture à plusieurs (nécessaire à la capture de Légendaire+) », recherche d'un Pokémon précis, « numérisation des Poké du PC au terrain ».
- Cohérence avec DC 1287 : « au niveau 1, pas d'eau (R5), pas de volants (R6), pas de retrait du PC (R8) » colle exactement. Cohérence avec DC 2538 (« d'abord envoyer au PC, puis aussi recevoir ») : R2 puis R8. Le « +20 » (l. 495) n'a pas de lieu : par défaut avec l'amélioration finale des Légendaires.
- À noter : le laser du Capstick de la source est une amélioration du jeu (volants), à ne pas confondre avec le mode laser du prototype, écarté (DC 1857-1859).

**A3. « Plage bonus de rencontre » du Capstick (DC 1287) : la formule existe (l. 904).**
« Capstick encens : … au lieu de lancer un dé à 120 faces, on en lancera à 150 faces, et si on tombe sur un résultat entre 121 et 150 alors ça sera forcément un Poké correspondant à la description recherchée ». Les améliorations de l'encens : eau, doubles-types, Pokémon précis (l. 904). Compatible avec les titres Pokéfan et Pêcheur (plages bonus, DC 1125, 1148).

**A4. « Capture à plusieurs » (slice 13 : seulement « amélioration finale (Légendaires) »).**
La source donne le principe (l. 902) : « compléter les cercles des autres / ou si au moins un joueur a sa lumière sur l'image du Pokémon ». Le prototype a déjà le « mode multijoueur (boucle commune) » (DC 1855, annexe I.5) : la règle consiste donc à débloquer ce mode avec l'amélioration R8, obligatoire pour les Légendaires et au-delà (l. 1 454).

**A5. « Amitié : plus tard » (DC 2735, 3048).**
La source confirme que l'effet d'amitié du Pokémon est un bonus : cours de Hula, « débloquer amitié Pokémon (soigner des status / éviter attaque / etc... poké selon bonheur/amitié à la 6G+) » (l. 391, 1 327) et la Poké-récré qui fait de l'EV training, avec la réserve de l'auteur : « pas sûr qu'on mette ça en place dans le jdr » (l. 1 332). Appui pour garder « plus tard ».

**A6. Équivalences de Crystal « à fixer par simulation » (DC 1212, S37).**
Règle de l'auteur (l. 1 263, répétée l. 1 392) : « si 2 badges, elle échange des Poké Nv10 qu'elle aura en plusieurs fois, tandis qu'aux niveaux du dessus elle comprend qu'on est des bons et importants dresseurs, et proposera des Pokés au même niveau que celui proposé pour l'échange, elle peut accepter n'importe quel Pokémon si ça ne lui semble pas abusé ». Cela appuie la réponse de S37 (liste en paliers de badges, ± 15 %) ; en plus : le niveau du Pokémon proposé par Crystal suit celui du Pokémon offert.

**A7. Hameau de lait : « Plus d'investissement raccourcit… » (slice 27).**
La source ne donne pas de formule mais confirme l'esprit : « en mettant de l'argent les bâtiments apparaîtront plus vite » (l. 1 220) ; « Pétitions pour construire » (l. 1 219) ; main-d'œuvre récupérée au fil du jeu « style zelda botw » (l. 1 238). Aucun chiffre à reprendre ; S45 reste une pure suggestion validée.

**A8. Slice 12, membres du Conseil, « pas encore décidés » (DC 1272).**
La source (l. 1 592, hors de ma tranche mais citée pour mémoire par le rapport précédent) propose Sherman, Prof Cerise, Crystal, Beladonis. Dans ma tranche : Beladonis est inspecteur de Sinnoh de la police internationale qui a connu la championne Marie-Line (l. 1 335) ; Cathy n'y apparaît pas.

---

## B. Éléments absents de DOCUMENT_CODAGE, par slice ou section

Pour chaque élément : source, question possible, réponse par défaut tirée de la source.

### B.1 Slice 12 et PNJ (le fichier de PNJ est annoncé « après la V1 », DC 2547)

Liste de PNJ nommés dans ma tranche et **absents** de DC (grep négatif) :
- Famille et village : Pomme, grande sœur (l. 733) ; Framboisier appelle son enfant « avec un Mégaphone » (l. 733) ; Melvin et Hermione au marché (l. 783) ; Jamel et Camélia au parc (l. 784) ; élèves Cémalia, Matt, Colin et Minnie (l. 788) ; Professeur Séko (visiteur de Hoenn, 4 Zigzaton : Hoenn mâle et femelle, Galar, Uneon, l. 736) ; nom de héros par défaut « Johnny/Unity » (l. 736).
- Route 2 à 8 : Rangers Primo et Clara, Seth (l. 885-886), Azurien et Laurie (l. 1 212), Fran et Roger (l. 1 242), Mona et Gérard (l. 1 311), Lunick et Solana (l. 1 456).
- Villes : Hammond (directeur du musée), Agent Jenny, Arslân Loupblanc (l. 1 001) ; Zino (casino, l. 1 112) ; Actale (Ingrid est déjà dans DC 1239) ; Richard de Richelieu (Hameau, l. 1 239) ; Médolie (gala de la Cité Les Viseurs, l. 1 393, avec point d'interrogation) ; Mimi, enfant de la récré (l. 1 332 ; « Mimi » de DC 3165 est une autre chose, une espèce) ; N, Nikolaï, Dianthéa, Lysandre, Hélios, Max, Arthur (DC n'en cite aucun) ; Cynthia (« Cynthia (ou Dianthea ?) », l. 1 113).
- Question : « Faut-il les noter dès maintenant dans les contacts et PNJ de départ ? » Défaut : non, uniquement dans le futur fichier de PNJ (DC 2547) ; seuls Pomme et Mégaphone entrent dans la fiche des parents (contacts de départ DC 2542 : Cerise, Tomate Cerise, Framboisier).

Éléments de scénario sans équivalent dans DC (notes de scène du meneur, DC 2728) :
- **Ville d'origine** : s'y attacher, la rendre inaccessible, la détruire et la reconstruire, retour nostalgique (l. 731, 766, « pas sûr »). 0 occurrence dans DC. Question : un drapeau « ville d'origine accessible » ? Défaut : non, note de scène seulement (la source dit elle-même « pas sûr »).
- **Reconnaissance progressive du héros** : témoin, puis « fils de la Professeur », puis « celui qui a aidé lors de tel événement », puis plus besoin de présentation (l. 913). Défaut : note au meneur, rien à coder. Même case : éviter les événements déjà réglés à l'arrivée (l. 912).
- **Les champions ne combattent plus toujours dans leur arène** une fois les enjeux posés (Combat des Légendes, l. 1 115) : ils proposent « des combats officiels » au détour d'un événement. DC 2648 prévoit déjà que le meneur donne un badge hors arène : aucune règle à ajouter, mais l'intention (badge gagné en dehors de l'arène, par combat officiel) est confirmée.
- **Combat des Légendes** (l. 1 113) : Maître de la Ligue de Uneon (Athéna) contre un Maître étranger « buffé par le Pokémon légendaire (style Gigamax) », filmé de loin ; Cynthia ou Dianthéa en adversaire ; Loupblanc sort d'un anneau de Hoopa pour capturer Éthernatos. DC ne le cite qu'une fois (DC 2640). Question : le combat se joue-t-il (équipes des deux Maîtres) ou n'est-il qu'une scène ? Défaut : scène regardée sur écran, sans combat codé ; Athéna reste l'adversaire de la Ligue (DC 2546).
- **Portails de Hoopa et Teams officielles** qui arrivent « plus tard dans le jeu » (l. 1 117) : Galaxie, Flare, Magma, Aqua, Plasma… DC ne nomme aucune de ces Teams (0 occurrence de Aqua, Magma, Galaxie, Flare, Plasma). Défaut : listées comme PNJ de scénario ; pas de mécanique.
- **Tapatoès** (l. 998) : déjà dans l'annexe H (DC 2654), rien à ajouter.

### B.2 Slice 13 et Centre Ranger (§15, S26)

1. **Limite de deux Pokémon au Centre Ranger** (l. 905 : « on peut laisser deux Pokémon au centre Ranger pour qu'ils effectuent des missions »). DC 932 et 920 ne donnent aucune limite. Question : combien de Pokémon un joueur peut-il y déposer ? Défaut : 2 par personnage.
2. **« Chaque base de Ranger est aussi une pension… missions de breeder (nouveau gameplay : éleveur) »** (l. 902). Le mot « breeder » est absent de DC ; le titre Éleveur existe déjà. Défaut : couvert par le Centre Ranger et ses œufs, rien à ajouter.
3. **Appel à un Ranger** : « le capstick permet d'envoyer sa géolocalisation aux rangers pour recevoir de l'aide » (l. 889). Couvert (DC 1289).
4. **Retrouver Crystal en d'autres lieux** : cérémonie de Val Sahérienne et Cité Les Viseurs (l. 1 263, 1 392) ; elle se doute de quelque chose si on lui échange un Pokémon emprunté à la Team Rocket. DC 1212 ne la place qu'à la Métropole Igone. Question : que se passe-t-il si on lui échange un Pokémon emprunté ? Défaut : le meneur décide (perte d'amitié ou de PtdR), pas de règle codée.
5. **Hula et Poké-récré** : voir A5, rien à ajouter en V1.
6. **Capture critique** (l. 499 : « Capture Critique ? Charme Stabilité avec ou sans ? »). Absente de DC (« Capture critique » : 0 occurrence). Question : veut-on une capture critique ? Défaut : non en V1 ; le Charme Stabilité reste une récompense de concours (DC 1241).

### B.3 Slice 17 (apparitions massives) et sauvages
- **Pas de hautes herbes dans le Désert aux ions** (l. 385). DC ne le dit pas (slice 25). Défaut : la zone R6 n'a que des Pokémon visibles et de l'eau ; à vérifier contre l'onglet de zone du tableur.
- **Chaleur et soif au début de la mer** : « emprunt Tropius pour ne pas avoir à gérer la chaleur+soif » (l. 1 242). DC place la jauge de soif uniquement au désert (slice 25). Question : la jauge existe-t-elle aussi sur la mer ? Défaut : non, seulement au désert ; le Tropius sert surtout à traverser l'eau.

### B.4 Slices 21 et 22 (Casino, Tour de combat)
- **Entrée du repaire du casino** : fausse moustache gardée du concours, ou foulard de la Team Skull (l. 1 112). DC 2648 cite déjà `foulard_team_skull` ; la **moustache** est absente de DC (1 occurrence, annexe I.2). Défaut : deux objets-clés, tous deux ouvrent la section Rocket ; le foulard est donné au moment du sabotage du train (l. 1 136 : « proposition de rejoindre la Team en jetant son foulard »).
- **Luther au casino** (l. 1 143) : « selon si les protagonistes l'aident ou non, soit il se fera endoctriner par la Team ou il sera contre eux (s'il est contre eux, il volera de l'essence d'Ethernatos sans savoir ce que c'est) ». Lien avec le combat de raid de Val Sahérienne (l. 1 256-1 257, « il aura volé ou obtenu de l'essence d'Ethernatos à la Team »). DC ne contient pas le mot « essence ». Les branches de rivalité (DC 2653) ne mentionnent pas ce point de bascule. Défaut : drapeau `luther_aide_au_casino` posé à la main par le meneur ; Luther « endoctriné » ou « contre eux » décide s'il combat au raid de Val Sahérienne.
- **Casino** (l. 1 112) : jeux cités « loterie, blackjack, poker, memory » + lots (objets et Pokémon) ; machine à sous, blackjack, roulette, dés, pari de course de Pokémon (l. 319). DC 1453 (S42) propose machine à sous, « plus ou moins », cases à retourner : blackjack, roulette, poker, loterie, mémoire et paris de course ne sont pas retenus. Défaut : ajouter blackjack et pari de course comme jeux possibles après la V1 (le pari de course s'appuie sur la formule de course de B.5).
- **Tour de combat** : « récompense à chaque étage » (l. 320) alors que DC 1455 (S43) donne une récompense par série. Voir C3.

### B.5 Slice 24 (train)
- Source (l. 1 135-1 139 et 335, 355) : aventures dans le train avec professeur, père, rivale ; la rivale donne un œuf d'Évoli ; sabotage par la Team Skull ; vol du starter ; « train scène d'action où capsticker des pokémon rapides pour course poursuite pour éviter cambriolage, mais train finit par dérailler » ; « course train : stat de vitesse du pké + résultat à un minijeu ».
- Absent de DC : le **déraillement** (conséquence du ratage, 0 occurrence de « dérail ») et la **formule de course** vitesse + mini-jeu (aussi au Pokéathlon, l. 355). Le déraillement justifie le retour en arrière par le vol (l. 472 : « pendant que le rail est cassé »). Question : que se passe-t-il si le sbire n'est pas rattrapé ? Défaut : le train déraille quand même (le scénario l'exige, l. 1 138) ; la réussite ne change que les PtdR et ce que le sbire emporte (le starter, l. 1 136, 1 320).
- Pokémon « rapides » capsticks : ceux qui courent à côté du train (précision du 27/12) : cohérent, pas de contradiction. Pour le calcul de vitesse, défaut : d(Vitesse) du Pokémon monté contre d(Vitesse) du sbire, comme le dribble du football (DC 1345).

### B.6 Slice 25 (désert)
- **Mission Ranger au désert** : retrouver des rangers disparus et leur apporter des vivres, rencontre de la Team Snatch (l. 384, 1 318) : 0 occurrence de « Team Snatch ». Défaut : note de scène, les vivres sont des baies ou de l'eau du sac.
- **Dessins de Loupblanc sur les murs du temple** (l. 387) et énigme « Méga-Xatu (+ téracristal ?) + zarbi (+ psykokwak + spiritomb ?) » (l. 386) : DC (slice 31) ne retient que le Xatu méga-évolué. Question : Psykokwak et Spiritomb font-ils partie de l'énigme ? Défaut : non, point d'interrogation de l'auteur. Récompense du temple : Oizarbi, et Hoopa après le jeu avec « possibilité de choisir les hordes » (l. 386) : couvert (DC 1383).

### B.7 Slice 26 (Team des Teams, Métamorph)
- **Vol du Pokémon du joueur par le Métamorph** (l. 1 320, 1 322) : un membre de la Team Skull vole « le starter ou un Pokémon ayant des accessoires » avec un Métamorph (symbiote) ; il ne le rend que quand la Team le décide (si le joueur a rejoint) ou quand le joueur reprend le Pokémon en combat. Autre vol : le Pokémon préféré du protagoniste à Bourgade Âge-Lointain, récupéré « plus tard dans l'histoire » (l. 1 334). DC 1527 décrit le parasitage par le joueur et par le rang 2, pas le vol d'un Pokémon de joueur par un PNJ. Question : que fait le site pendant qu'un Pokémon du joueur est volé ? Défaut : le meneur marque le Pokémon « volé » (hors équipe, mais gardé dans le PC) et le restitue par un bouton.
- **Pokémon obscurs, snatching, purification** : déjà décidés « pas en V1 » (DC 2744, 3048). La source place snatching et purification en R6 (A2). Appui pour garder plus tard.
- **Verrou automatique des Poké Balls d'emprunt** si le joueur trahit la Team, avec quêtes secondaires pour le lever (l. 1 321). DC 1526 dit que le Pokémon est rendu à la fin de la mission, pas de verrou. Défaut : pas de verrou codé, le meneur décide.
- **Personnages gentils hostiles si le joueur est en tenue de Team** (l. 1 320) : note de scène.
- **Rangers ne se battent jamais seuls** : développeurs, opérateurs, rangers (l. 1 448). Flavor, rien à coder.

### B.8 Slice 27 (Hameau de lait)
- **Emplacement** : la source dit que le combat de Groudon et Kyogre « aura détruit un peu la ville et créé une terre où il n'y a pas encore de constructions » (l. 1 220) et, côté Côte Eau, « une ville qui sera détruite et qu'on pourra reconstruire comme on veut en apportant des gens, et de l'argent » (l. 1 158). DC 1538 : « Ville vide, accessible depuis le Canal Terre ». Question : le Hameau est-il sur la Côte Eau détruite ou sur une terre nouvelle ? Défaut : terre nouvelle à côté, accessible depuis le Canal Terre (DC inchangé) ; la Côte Eau reste ravagée, avec les champions Limus et Bastien.
- **Effets des lieux déjà listés en DC mais sans leur effet de jeu** (l. 1 221-1 237) : Combat/Dojo « où l'on pourra level up » ; Poison/Décharge « où l'on pourra trouver des objets par terre » ; Plante/Potager « où l'on pourra planter des baies » ; Ténèbres/Prison « où l'on pourra interroger des membres de Teams » ; Feu/« Sources thermales entourées par un désert » ; Musée (+labo), Centre Pokémon (+magasin, « dont les CT sont selon les zones construites ? »), Réserve ou Centre Ranger « faire XP ses Pokémon hors équipe », Parc Safari (Pokémon non attaquables, qui fuient). DC 1543 ne donne que les noms. Question : ces effets sont-ils codés ? Défaut : oui pour Dojo (montée de niveau), Potager (plantation de baies), Décharge (objets au sol) ; Prison (interrogatoire) en note au meneur ; CT du magasin selon les types construits (réponse au « ? » de la source).
- **Zone Combat/Dojo : montée de niveau** : DC 1345 limite à « au plus un niveau par jour » dans le football ; défaut identique pour le Dojo.
- **Travailleurs** (l. 1 238) : DC 1541 les cite. Couvert.

### B.9 Slice 28 (Plongée, Bateau fantôme, Épave Enture)
- Épave Enture (détour D2, niveau 60) : « aventure avec des pirates, mais à la fin, on apprend que c'étaient des fantômes et qu'on est sur une épave ; si on réussit, ils disent comment accéder à leur trésor caché (des pépites) (vendues plus cher au musée) ; mini jeux qui feront intervenir différentes caractéristiques des Pokémon (les petits se faufilent, certaines volent, nagent, etc.) ; boss : Mosamort ; Team Aqua/Magma ? Pirates ? » (l. 365-367, 1 247-1 249).
- Absents de DC : « pirate » (0), « se faufil » (0), « Mosamort » (0). Le Tropius est prêté par les Rangers plutôt que capstické, car il s'éloigne trop du QG (l. 1 214) : contrairement à DC 1562 qui dit « Tropius prêté », sans le motif.
- Questions : (a) l'épave a-t-elle un boss Mosamort ? Défaut : oui, boss de zone au niveau 60 sans équipe notée. (b) « Pépites vendues plus cher au musée » : S29 (DC 1006) donne déjà ×1,5 pour fossile au musée ; défaut : appliquer ×1,5 aux pépites vendues au musée (note : la source dit « plus cher » sans chiffre). (c) Mini-jeux selon la taille du Pokémon : défaut : le meneur décide, appuyé sur la taille et sur les mentions Nageur et Volant de la colonne K (DC 2546).

### B.10 Slice 29 (vol et combats aériens)
- **Moyens de revenir en arrière** (l. 1 139) : « Vol via ses propres Pokémon, ou sauvages capsitckés attirés avec du miel, ou avec des Pokémon volants envoyés par les Rangers ; le vol ne peut se faire qu'en arrière car les Pokémon doivent sentir la confiance des dresseurs donnant les directions vers un lieu déjà visité ». DC 1572 : « voler sur un Pokémon Volant vers une zone déjà visitée » ; il n'y a ni miel (le miel en slice 29 : 0), ni Pokémon des Rangers, ni la règle « seulement vers l'arrière ». Défaut : conserver DC (zone visitée) ; ajouter en option le Pokémon volant prêté par un Ranger si le joueur n'en a aucun.
- **Arène aérienne de Val Sahérienne** (l. 1 262 et 1 305) : il faut un Pokémon « pouvant tenir dans les airs (voler ou léviter) » ; si le joueur n'a que 6 volants ils se battent « combinés contre 3 Poké de chaque champion » ; sinon, « proposer des Pokémon empruntables » (liste en A1) ; on peut capturer des volants « dans le canyon voisin » ; nuages où les volants se cachent (l. 372-373 du plan). Absent de DC (0 occurrence de « canyon » et « nuage »). Question : qui prête les volants à l'arène ? Défaut : la liste de l. 1 306 (A1), prêtée gratuitement pour le combat.
- **Pokéathlon et Rouleaux Wushours** : déjà DC 2495.

### B.11 Slice 30 (Festival de lanternes)
- Source (l. 1 266-1 267) : « allumer des lanternes, les faire s'envoler, puis les attraper au lasso pour en faire des cerf-volants pour les enfants ; lancer la ficelle de Kluster autour de quelque chose comme le striker de Klask que quelqu'un ferait bouger ». DC 1589 décrit « diriger par un fil comme un cerf-volant ». Éléments absents : l'étape de **capture au lasso** de la lanterne, et le ressort du jeu (ficelle de Kluster qui s'enroule autour d'un objet mobile).
- Question : la lanterne est-elle attrapée au lasso à la fin ? Défaut : oui, deuxième phase après la hauteur atteinte, avec un objet à contourner qui bouge (idée de S46).

### B.12 Slice 31 (Temple des Zarbi, Monde distorsion, combat final)
(hors de ma tranche pour l'essentiel ; dans la tranche :)
- **Pangée** : Hélios (Team Galaxie) capture Palkia et s'enfuit en laissant des distorsions spatiales (l. 1 262) ; Groudon et Kyogre manipulés pour « faire dériver les continents pour créer une pangée » (l. 1 158) ; « Primo-résurgence inversée » pour inverser Aqua et Magma. DC : 0 occurrence de « Pangée », « Primo-résurgence », « Hélios ». Défaut : scénario du meneur, drapeau `palkia_capturé_par_helios` (nom proposé) pour les zones reliées par distorsions.
- **Colonnes Lances** (l. 443-448 du plan) : « Teams antagonistes VS alliés », Dialga + Arceus ; « Orbes Perlé & Adamant, Plaque Légende post game » ; Monde distorsion : « Giratina + Ultra-chimères », « Orbe Platiné post game ». DC ne contient aucun de ces orbes (Adamant, Perlé, Platiné : 0). Question : veut-on ces objets post-game ? Défaut : récompenses de post-game, à ajouter à l'annexe des objets quand le plan de la slice 38 sera précisé.

### B.13 Slice 32 (Marais Veur, donjon)
- **Nectar Plumeline** (l. 400, 1 381) : objet de la zone, 0 occurrence dans DC. Question : à quoi sert-il ? Défaut : objet de la zone, effet à décider avec le tableur (la source ne le dit pas) ; liste des objets de boutique, voir aussi l. 587.
- **« en faire un donjon mystère bois perdus (trouver une mécanique que fait PDM) »** (l. 1 382) : la mécanique qui fait revenir le joueur (Bois Perdus) est absente de DC (« bois perdus » : 0). Défaut : S47 (étages générés) suffit ; ajouter, si l'utilisateur le veut, un retour en arrière forcé quand le joueur prend le mauvais chemin.
- **Lien avec la découverte d'un enfant dessinateur** : question de scénario, non codée.

### B.14 Slice 33 (enquête, film, Mechas)
- **Cité Les Viseurs** (l. 1 393-1 398) : un inconnu (Médolie ?) invite le héros à un gala ; Pikachu qui parle « grâce à un micro caché dans sa casquette » ; témoins, suspects, voyante, police ; le coupable dépend de l'accusé : Wayne (rôle de méchant) ou Violette, innocente ; le combat se déroule dans un bâtiment fond vert ; après « Et... coupez ! », le héros obtient le 6e badge ; Violette propose de faire de la photo de Pokémon qu'elle achète et expose (« Faire gameplay à la Pokémon Snap ») ; « On pourra se re-présenter autant qu'on veut au studio pour faire des films avec nos Pokémon ou des Pokémon d'emprunts ». DC 1647-1653 couvre l'enquête, le film et le fond vert, mais pas : la **voyante**, la **casquette-micro**, la **vente de photos à Violette**, et le **studio réutilisable**. Questions : (a) les films sont-ils rejouables à volonté ? Défaut : oui, depuis le studio, avec ses Pokémon ou des Pokémon d'emprunt. (b) Le film est-il projeté avant le Combat des Légendes (scénario alternatif, l. 1 398) ? Défaut : au choix du meneur.
- **Quiz Game show** dans la ville (l. 1 390) : DC 1417 (slice 20) a le quiz mais sans l'habillage de jeu télévisé. Défaut : même mini-jeu, présentation « game show ».
- **N, Nikolaï et Loupblanc** (l. 1 442-1 447) : N cherche à soigner Éthernatos, Loupblanc double l'a suivi, deux Loupblanc et deux Celebi, remontée dans le temps. Infirmière Joëlle accompagne le joueur pour soigner « sur le chemin vers le Pokémon ». Aucun de ces noms n'est dans DC ; Joëlle y apparaît seulement comme personnage à orthographe variable (DC 2737). Défaut : scène du meneur.

### B.15 Slice 34 (Cimetière Rance)
- Source (l. 1 504-1 512) : attaque de fantômes, zombies, monstres d'Halloween ; la ville fantôme est « peut-être détruite par une expérience de la fondation » ; au Hameau Diable les champions expliquent que « c'était une illusion, un test pour vérifier que le protagoniste avait ce qu'il fallait mentalement pour affronter Loupblanc ». DC 1661-1669 (slice 34) ne dit pas que la zone est une **illusion** (0 occurrence de « illusion ») : conséquence possible : aucune perte réelle (« Rien n'affecte les PtdR ni les niveaux », DC 1669), déjà décidé. Appui : la défaite au Tower Defense n'a pas de conséquence durable parce que c'est une illusion.
- Question : un Pokémon de l'équipe peut-il être « tué » dans la partie ? Défaut : non (illusion, aucun effet sur l'équipe).

### B.16 Slice 35 (Théâtre, Hameau Diable)
- Source (l. 1 512) : « Ils lui proposeront un combat duo pour le dernier badge. Les designs des champions d'arène rappelleront un peu un mage blanc (type normal, soin) (Arthéon) et mage noir (type spectre, attaque) (Adèle) » ; spectacles (l. 1 510). DC 1683 : « combat double ; mélange de concours et de scènes entre les tours ». Absents : le **rôle des deux champions** (Arthéon soigne, Adèle attaque), la suffixe `g` (gentil) et `f` (fantôme) des équipes (déjà signalée au rapport précédent), et le **combat en duo pour le badge d'arène** (DC 2677 indique seulement « duo »). Question : le duo Adèle + Arthéon se joue-t-il comme un double (2 contre 2 des joueurs) ? Défaut : oui, combat double ; Arthéon joue les soins et boosts, Adèle les attaques (suggestion pour le meneur).
- **Objets d'évolution de Charbambin** à ce niveau (l. 1 511) : déjà dans le minage (DC 1321).

### B.17 Boss, arènes (rappel de ce que DC n'a pas encore, sans refaire le rapport précédent)
- **Arène de Commune Hiver** (l. 1 468) : « bonus ou malus selon les juges de concours et la beauté des attaques ». Lien possible avec la note de concours (DC 1242, 1261). Défaut : le meneur ajoute un bonus ou malus à l'équipe de Polaris selon la note du concours, sans règle codée.
- **Arène de Cité Les Viseurs** : si le joueur accuse Violette, Violette combat (« l'innocente ») ; si Wayne, il joue « le coupable » (l. 1 395). DC ne donne que « Wayne ou Violette ». Défaut : le choix suit l'accusation (drapeau posé par l'enquête).
- **Arène de Val Sahérienne** : Méga-évolution enseignée par le champion (l. 1 262) ; Méga-Dracolosse fétiche du champion « bien trop fort » (l. 1 262) : 0 occurrence de « Dracolosse ». Défaut : combat optionnel hors niveau, note de scène.
- **Sherman** : « Léviator de rivière shiny (fée/dragon), Wailoch, Milobellus de rivière, Carchacrok ressuscité, Phione, Froussardine, Hastacuda, Hyporoi, Piratross, Tropius femelle, Sepiatroce de rivière » (l. 790-802) : équipe de boss secret en onze entrées ; DC cite Sherman 7 fois sans cette liste (DC 3178 cite seulement des Pokémon d'une catégorie de pêche). Défaut : équipe de six tirée de cette liste (le meneur choisit).

---

## C. Contradictions avec une décision notée

**C1. Miel et Doux Parfum (DC 599, 2893 : décision du questionnaire 53).**
- Décision : « Miel ou Doux Parfum hors combat : fait apparaître un Pokémon visible ».
- Source (l. 488 et 727) : « Utiliser du Miel ou Doux Parfum ajoute une zone bonus pour le lancer de dé de rencontre hautes herbes, et si on tombe dedans, on jette un dé pour les Pokémon visibles ».
- Autre usage de la source (l. 1 139) : le miel attire des Pokémon volants sauvages que l'on capsticke pour revenir en arrière.
- Défaut : garder la décision notée (questionnaire 53, plus récente) ; l'usage « attire un volant à capsticker » peut s'ajouter à la slice 29.

**C2. Lokhlass : lieu et trajet (slice 25, DC 1511).**
- Décision : « il suit une route fixe entre la Métropole Igone et la Côte Eau ; pour aller au détour Volcan Fer, il faut le quitter ».
- Source : le Lokhlass est la monture du désert (« Pour se déplacer dans le désert, on nous propose des montures : 131-Lokhlass mâle de Uneon », l. 1 308-1 309), emprunté à Val Sahérienne et à « rendre à la fin du désert » (Centre Ranger R6, l. 915, 1 242, 1 315, 1 455). Le Volcan Fer (D1) est entre la Ligne Ifuge et la Côte Eau (l. 342-345), loin du désert.
- Si la décision vient de `a_coder.pdf`, la contradiction tient à l'ordre des zones, pas à la source seule. Question : le Lokhlass sert-il entre la Métropole Igone et la Côte Eau, ou entre Val Sahérienne et la Bourgade Âge-Lointain ? Défaut : suivre la source (Val Sahérienne vers le Désert aux ions, rendu au Centre Ranger R6) ; le « Volcan Fer » ne fait alors plus partie du trajet du Lokhlass.

**C3. Tour de combat : récompense (DC 1455, 1469 S43).**
- Décision (questionnaire 132, DC 1459) : une série gagnée rapporte des PtdR croissants plus un objet rare.
- Source (l. 320) : « combats de plus en plus durs … avec récompense à chaque étage ». Écart faible : récompense à chaque combat plutôt que par série. Défaut : garder la décision.

**C4. Origine du vol du Pokémon du joueur (slice 26, DC 1527).**
- Décision : seul le possesseur du Métamorph (rang 2) vole le Pokémon adverse.
- Source : le vol d'un Pokémon du joueur par un PNJ avec Métamorph est un événement de scénario (R6 et Bourgade Âge-Lointain, l. 1 320, 1 334) ; le Pokémon revient « plus tard dans l'histoire ». Pas de contradiction stricte, mais il faut un état « volé » ; voir B.7.

**C5. Emplacement du Hameau (DC 1538).** Écart possible (terre nouvelle ou ville détruite) : voir B.8.

**C6. Natures et statuts (déjà vus au rapport précédent, rappel).** Statuts et capture de l. 500-510 et 721-726 : version plus ancienne que le tableur, déjà arbitrée (DC 2681). Rien de nouveau.

---

## Vérifications faites (pour ne pas les refaire)
Absents de DC (grep négatif) : Pomme, Séko, Johnny, Mégaphone, Hammond, Jenny, Arslân, Zino, Médolie, Richelieu, Aqua/Magma/Galaxie/Flare/Plasma (en tant que Teams), Lysandre, Dianthéa, Cynthia, Nikolaï, Mosamort, pirate, canyon, nuage, illusion, voyante, casquette, Nectar Plumeline, Pangée, Primo-résurgence, Adamant/Perlé/Platiné, Team Snatch, cercle (capture à plusieurs), breeder, essence (d'Éthernatos), Cowboyticho, Flamenrouge, Pokémonture, capture critique, rail cassé.
Présents et donc non repris : champions, niveaux, équipes (annexe I.2 et I.7), titres, minage (DC 1321), zones thématiques du Hameau (DC 1543), Tapatoès, Tropius et Lokhlass, Centre Ranger R2/R5/R6/R8 (DC 2681), foulard Team Skull (DC 2648), Combat des Légendes (une mention), Crystal (DC 1212, S37), podcast du père (DC 713), quiz, lanternes, cerf-volant, Zénith/pluie/sable/grêle.
