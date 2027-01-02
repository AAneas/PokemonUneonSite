# Sections précises

## 4. Modèle de données

Tables minimales recommandées :

```text
users
groups
group_members
campaigns
campaign_members
pokemon_species
pokemon_forms
pokemon_moves
pokemon_abilities
items
types
zones
encounters
shops
drops
berry_plantations
characters
owned_pokemon
teams
pc_pokemon
combat_sessions
combat_turns
quests
social_posts
feedback
image_sources
translations
```

Chaque progression utilise des identifiants techniques stables ; les noms français/anglais sont des traductions, pas des clés.

Les lignes issues de la colonne A du Pokédex doivent conserver un identifiant comme `3`, `M6`, `G6`, `U...` ou `S...`. Ajouter un U au début des identifiants des Pokémon de Uneon. Séparation des données conseillée :

- forme officielle/Uneon/Sinnoh
- types
- noms
- talent normal et talent Starter
- niveaux d'évolution
- pierres évolutives (conditions d'évolution)
- nage/vol
- description
- BST
- taille en centimètres
- masse en grammes
- groupes d'œufs
- ratio sexuel
- taux de capture
- légendaire/fabuleux
- direction de l'illustration
- emoji
- liens d'images

<!--docx before="5. Pokedex"-->
**Compléments demandés par `a_coder.pdf`**

- Préfixes : « U » pour les Pokémon de Uneon, « S » pour ceux de Sinnoh (colonne A).
- Noms : français (E) et anglais (F), plus allemand, japonais (katakana et rōmaji du nom déposé), coréen, italien, espagnol, portugais, chinois cantonais et chinois mandarin, à récupérer sur Bulbapedia et/ou Poképédia. Même règle pour les objets et les capacités.
- Le type officiel « Électrik » devient « Électrique » ; les types du projet (dont Divin) font foi.
- Talent (I) : « Starter : [talent] » est le talent quand c'est le premier Pokémon d'un joueur ; sinon le talent est noté seul ou avant « .Starter ».
- Évolution (J) : niveau entre « Nv » et « , » ; objet après la virgule, parmi Bloc de Tourbe, Pierre Ovale, Sachet Senteur, Joyau Insecte, Pierre Foudre, Protecteur, Joyau Psy, Roche Royale, Pierre Aube, Écaille Draco, Pierre Feu, Pierre Eau, Pierre Plante, Pierre Éclat, Pierre Glace, Pierre Lune, Peau Métal, Pierre Nuit. Les autres méthodes sont à me faire confirmer (question 5).
- Milieu (K) : nage et/ou vol, aisément ou difficilement.
- Habitat (M) : indicatif ; la relation détaillée vient de la table des rencontres (ID du Pokémon, ID de zone, endroit dans la zone, conditions, probabilité).
- Taille en centimètres et Masse en grammes (le mot « Poids » n'est pas utilisé dans le projet) ; les variations de taille et de masse ne sont pas stockées.
- Groupes d'Œuf, Ratio Sexe, Taux de capture ; booléen Légendaire vrai pour un Légendaire, un Fabuleux ou une Ultra-Chimère.
- Direction : booléen vrai si l'illustration regarde vers la droite (sert à la mettre en miroir en combat).
- Emoji : repris de `Protagonistes.xlsx` et de l'onglet 🎰Casino, sinon choisi d'après ce que représente le Pokémon.
- Modificateurs de forme (« De nuit »/« De jour », « Été »/« Hiver »/« Automne »…) qui changent le type, l'apparence ou les statistiques : stockés comme des formes.
- Une Méga-évolution sans ligne Gigamax (ou l'inverse) réutilise l'illustration de la ligne qui existe.

**Tables supplémentaires**

```text
user_preferences       phobia_tags            feedback_suggestions
character_history      inventory_items        held_items
badges                 reputation_ledger      purchase_log
move_slots             learnsets              tm_owned
evolution_rules        field_abilities        world_berry_trees
ranger_center_stays    eggs                   contacts
photos                 memos                  schedules
music_tracks           mass_outbreaks         minigame_results
city_investments       cards (après la V1)
```

Règle de partage : les arbres à baies sont communs à tous les groupes, car ils évoluent dans le même univers ; tout le reste appartient à une table (question 9). Le Centre Ranger fonctionne par table (décision du 25/12/2026) : en le visitant, les joueurs aperçoivent dans une autre zone, sans pouvoir agir, les Pokémon des autres tables.

<a id="s10-identifiants"></a>
#### S10 — Identifiant canonique des formes

**Suggestion** : un `canonical_id` = région + numéro + suffixe de forme (par exemple `U-0133-jour`, `S-0447`, `0006-mega-x`), distinct de l'identifiant source de la colonne A. Les 9 groupes d'identifiants dupliqués (annexe A.5) reçoivent chacun un suffixe explicite. **Réponse (25/12/2026) : Modifiée** : on garde le numéro de la colonne A comme identifiant. Tu corriges toi-même les 9 numéros en double dans le tableur (annexe A.5 : 66, 67 et 68 avec les formes de Sinnoh de Machoc, Machopeur et Mackogneur ; 463 avec Coudlangue de Sinnoh ; 405 avec Luxray Gigamax ; M359F et M359T avec Absol Yin et Yang Gigamax ; 937S pour Fauchevalier et Malvalame de Sinnoh ; 936F pour Ragnardent et Dragardien). L'import refuse tout numéro encore en double.

<a id="s11-pokeapi"></a>
#### S11 — Source des données officielles

**Suggestion** : importer les données officielles (noms dans 11 langues, taille, masse, groupes d'œufs, ratio, taux de capture, familles d'évolution) depuis les fichiers ouverts de PokéAPI, puis les recouper avec Poképédia et Bulbapedia, plutôt que d'aspirer ces sites page par page. Les écarts sont listés dans le rapport d'import. **Réponse (25/12/2026) : Validée.**
<!--/docx-->

## 5. Pokédex

**V1**

- Trois listes fixes : Pokémon officiels, Uneon, Sinnoh.
- Recherche française/anglaise.
- Formes, chromatiques et illustrations alternatives.
- Types, talent, évolution, lieux, BST, taille, masse, groupes d'œufs et sexes.
- Pokédex personnalisé avec inclusion/exclusion.

**Création d'un Pokémon**

- Toutes les propriétés essentielles.
- Zone de rencontre, conditions, niveau.
- Capacités apprenables automatiques ou modifiables.
- Générateur de noms-valises selon les champs lexicaux et les langues cochées.
- Choix du Pokédex ou d'un Pokédex personnel.

**Tests**

- Une espèce peut avoir plusieurs formes sans modifier son identifiant technique.
- Un nom absent en anglais n'efface pas le nom français.
- Un filtre Sinnoh ne change pas les formes officielles choisies.
- Les illustrations phobiques sont envoyées floutées selon les préférences utilisateur ; la version nette n'est envoyée que si le joueur la défloute.

<!--docx before="6. Combat"-->
**Compléments demandés par `a_coder.pdf`**

- Les trois listes : « Pokémon » (officiels, données reprises de Bulbapedia/Poképédia), « Uneon » (la plupart des lignes de l'onglet) et « Sinnoh » (formes « de Sinnoh », débloquées quand les joueurs y accèdent). Le meneur choisit les listes jouées par sa table.
- Lignes 1 à 21 et colonnes B et O de l'onglet 📕Pokédex : indicatives, non importées (sauf la ligne 1, qui donne les titres de colonnes).
- Recherche par nom dans toutes les langues, avec auto-complétion (langue active d'abord, puis anglais), et par critères : types, volant/nageur, talent, habitat (zone et conditions), faiblesses, résistances, immunités, objet et niveau d'évolution, emoji.
- Fiche d'espèce : emoji, noms dans toutes les langues, description, types, talent et sa description, niveau et objet d'évolution, autres méthodes, faiblesses, résistances et immunités, habitat (Uneon, puis Sinnoh une fois débloqué), illustrations (principale, secondaires et chromatique en petit), taille, masse, groupes d'œufs, ratio sexe, taux de capture, famille d'évolution cliquable.
- Un individu scanné affiche ses propres valeurs (sexe, taille ou masse hors moyenne), qui priment sur celles de l'espèce.
- Liste des Pokémon d'une zone déjà visitée, avec totaux par type et recherche ; un clic sur un nom ouvre la fiche.
- Mode édition : modifier les informations d'une espèce. Vue « à l'échelle » : le personnage et N illustrations (11 par défaut, paramétrable) rangées par taille ou par masse, avec des animaux réels comme repères ; défilement horizontal qui charge les suivantes ; glisser-déposer pour réordonner, la valeur devient alors la moyenne de ses deux voisins ; champ de saisie sous chaque illustration.
- Mode « scan de zone » : soit deux Pokémon visibles en instantané (un clic lance le combat), soit, en mode hebdomadaire, la silhouette noire d'un Pokémon de la zone (tout lieu, contexte et condition) incrustée dans une image de la zone (jour, nuit ou eau), que les joueurs doivent retrouver parmi le Pokédex des régions de la table (Uneon, Sinnoh, classique).
- Création de Pokémon : toutes les données de l'espèce, zone et conditions de rencontre, capacités apprenables générées selon la logique des autres listes (modifiables, S27), choix d'un Pokédex (hors officiel) ou d'un Pokédex personnel nommé librement, inclus ou non avec les autres.
- Famille d'évolution : déduite de Poképédia/Bulbapedia et de l'ordre des lignes du Pokédex ; les cas douteux me sont soumis.

**Tests supplémentaires**

- Une saisie en coréen ou en katakana trouve l'espèce ; les résultats dans la langue active apparaissent en premier.
- Un glisser-déposer entre deux Pokémon de 40 et 60 cm donne 50 cm.
- Une forme Sinnoh reste masquée tant que la table n'a pas débloqué Sinnoh.
- La famille d'évolution permet de passer d'une fiche à l'autre.

<a id="s12-noms-valises"></a>
#### S12 — Générateur de noms-valises

**Suggestion** : pour chaque langue cochée, découper les mots des champs lexicaux en syllabes, puis assembler le début d'un mot et la fin d'un autre en privilégiant un chevauchement de lettres ou de sons (par exemple « Salamèche » = salamandre + mèche). Les propositions sont classées par facilité de prononciation et celles qui existent déjà dans le Pokédex sont écartées. **Réponse (25/12/2026) : Validée.**

<a id="s13-reperes-taille"></a>
#### S13 — Repères de taille

**Suggestion** : une dizaine d'animaux réels de référence (fourmi, souris, chat, chien, humain adulte, cheval, éléphant, baleine bleue…), avec taille et masse sourcées, affichés à la même échelle et marqués comme repères non déplaçables. **Réponse (25/12/2026) : Validée.**
<!--/docx-->

## 6. Combat

**V1**

- Types Divin + 18 types projetés.
- PV, attaques, défenses, résistances, dégâts, critique, STAB, météo et statuts.
- Plusieurs Pokémon par camp pour les combats sauvages.
- Accélération des tours simultanés.
- Combat officiel avec format 1v1 ou équipes définies.

**V2**

- Conditions météorologiques multi-tours.
- Objets tenus.
- Effets avec pourcentage, nombre de coups, altérations multiples.

**V3**

- Méga-évolution.
- Téracristallisation.

**Tests**

- Reproductibilité avec graine aléatoire.
- Même calcul pour attaque directe et attaque reçue.
- Historique complet d'un tour.
- Une attaque sans cible ne consomme pas de tour.

<!--docx before="7. Rencontre"-->
**Compléments demandés par `a_coder.pdf`**

- Sections : les Pokémon visibles forment une section, chaque groupement de hautes herbes une autre, chaque point d'eau (surf) une autre ; un Pokémon pêché ou un dresseur se combat seul (ou à deux pour un combat double paramétré). Pokémon pêché (30/12) : en V1, le combat se lance aussitôt, seul avec le pêcheur, qui attaque forcément en premier au premier tour (attaque préemptive) ; en V2, le Pokémon est d'abord remonté, puis les joueurs agissent avec lui comme avec un Pokémon visible, et ceux qui l'attaquent ont l'attaque préemptive. Chaque dresseur envoie un Pokémon dans la section où il a fait la rencontre ; il n'est pas obligé d'engager le combat contre un Pokémon visible.
- Attaque préemptive : si l'adversaire attaque en premier, il vise le Pokémon avec lequel le dresseur se balade (pour commencer : le dernier utilisé s'il est encore dans l'équipe, sinon le premier). Sur le terrain, en vol ou en plongée, une attaque dans le dos d'un Pokémon (sens inverse de son regard) déclenche aussi un combat.
- Ciblage : tout Pokémon d'une section peut viser chaque Pokémon de sa section, sauf ceux en Vol, Plongée ou Tunnel. Cliquer sur une cible trace une flèche depuis l'attaquant ; quand plusieurs cibles sont possibles, les flèches en trop s'effacent et un bouton confirme ; avec une seule cible, le clic lance l'attaque.
- Ordre des tours : vitesse des Pokémon en jeu ; si plusieurs joueurs d'un même camp se suivent, l'action leur est proposée en même temps.
- Côtés : protagonistes à gauche tournés vers la droite, adversaires à droite tournés vers la gauche ; l'illustration est mise en miroir selon le booléen Direction.
- Changement de Pokémon : le Pokémon entrant peut attaquer dans le même tour, à sa place dans l'ordre de vitesse ; Confus, Amoureux et Maudit sont retirés au Pokémon qui sort.
- Combats officiels : nombre total de Pokémon fixé avant le combat (simple ou double), pas de mêlée générale. Duo ; deux contre un pour les boss (décidé avec le dresseur PNJ, très rare en hautes herbes ou dans l'eau).
- Calculateur de dégâts (questionnaire 162, 28/12, inspiré du Damage Calculator de Pokémon Showdown) : en V1, outil de préparation réservé au meneur ; il choisit un attaquant, une capacité et une cible et voit la fourchette de dégâts, avec les formules de combat du site.
- Défis entre joueurs ou contre des PNJ : le joueur (ou le meneur pour un PNJ) accepte ou refuse.
- K.O. : les PV descendent jusqu'à 0, jamais en dessous ; le Pokémon ne peut plus rien faire (combat, assistance au Capstick, capacités de terrain comme Vol ou Doux Parfum). Seuls Rappel, Rappel Max, le Centre Pokémon ou Ranger et le PC le soignent (exception : Osselait qui évolue en Ossatué au Cimetière Rance, annexe H). Les PV ne dépassent jamais les PV max.
- Météo : celle de la zone s'applique au combat, et une météo lancée en combat s'applique à la zone. Hors météo constante d'une zone, le site tire la météo de chaque zone à chaque nouveau jour du jeu, selon les probabilités de la zone ; le meneur peut la changer (01/01/2027).
- Fin de combat : drop aléatoire de la zone pour un Pokémon sauvage battu ou capturé ; le site propose au meneur un niveau pour les Pokémon du vainqueur, y compris ceux de l'équipe qui n'ont pas combattu (S15).
- Attaque reçue : tant que les movepools ne sont pas tous définis, le joueur saisit la puissance, la catégorie, le type et la précision de la capacité adverse ; l'attaque, le niveau et la précision adverses sont repris du Pokémon rencontré et cachés au joueur. À terme, il sélectionne directement la capacité adverse.
- Bouton de jets : autant de jets de précision, puis de critique, puis d'effet que de coups ; le résultat vaut 0 si la précision rate ; l'effet de la capacité et/ou du talent s'affiche et s'applique.
- Disposition : pendant un combat, le terrain se réduit et l'écran d'équipe s'agrandit à côté (§10).

**Tests supplémentaires**

- Deux joueurs consécutifs du même camp reçoivent la proposition d'action en même temps.
- Un Pokémon en Tunnel ne peut pas être ciblé ; il redevient ciblable au tour suivant.
- Le Pokémon entrant après un changement agit dans le même tour, à sa vitesse.
- Une météo lancée en combat change l'affichage de la zone.
- Un Pokémon K.O. n'est proposé ni pour le Capstick ni pour Vol.

<a id="s14-visibilite"></a>
#### S14 — Visibilité progressive des informations

**Suggestion** : quatre paliers d'expertise par dresseur. Débutant : état des PV en texte et en couleur (« en pleine forme », « fatigué », « à bout de forces »). Confirmé : PV exacts de ses Pokémon. Avancé : PV exacts des alliés. Expert : PV des adversaires et statistiques de ses Pokémon. Le meneur fait passer les paliers ; le serveur ne transmet au navigateur que ce que le joueur a le droit d'afficher. **Réponse (25/12/2026) : Validée.**

<a id="s15-niveau-conseille"></a>
#### S15 — Niveau conseillé après une victoire ou une ellipse

**Suggestion** : le niveau proposé interpole entre le niveau moyen de la zone (onglets de zones, colonne K) et celui du prochain champion d'arène (`Pokemon_idees.txt`), selon l'avancement du groupe sur la route ; le meneur peut toujours le modifier. Les PV actuels montent en proportion des PV max.

**Réponse (24/12/2026)** : le meneur décide toujours ; le site vise le niveau conseillé contre le prochain boss, fait monter plus lentement les pseudo-légendaires et ne propose plus rien au-delà du niveau 100. Un Pokémon d'un personnage commun à plusieurs tables qui dépasse déjà le niveau conseillé d'une table n'y monte plus de niveau.

<a id="s16-moteur-combat"></a>
#### S16 — Moteur de combat à événements

**Suggestion** : chaque action produit un événement (« attaque déclarée », « jet de précision », « dégâts appliqués »…) tiré avec une graine partagée. Ce journal permet de rejouer un tour, d'annuler une erreur de saisie du meneur, de synchroniser les écrans en temps réel et d'enregistrer les « films » de la slice 33. **Réponse (25/12/2026) : Validée.**
<!--/docx-->

## 7. Rencontre

- Deux Pokémon visibles par zone et par jour de jeu (01/01/2027), indépendamment du nombre de joueurs.
- Un Pokémon sauvage pour chaque joueur en hautes herbes.
- Jour/nuit et eau/herbe/visible.
- Chromatique sur 777, ou sur 1000 avec le Charme Chroma.
- Chromatique persistant après évolution.
- Apparitions massives via jours, zone, notification sociale.
<!--docx replace="Hexades ou autres apparitions spéciales"-->
- Apparitions massives « en horde » (« Hexades » était une coquille) : en entrant dans la zone, 4 Pokémon de l'espèce du jour et 1 Pokémon tiré au hasard attaquent ; une seconde vague a lieu si l'on fouille les hautes herbes ; ensuite la zone redevient normale (slice 17). Les apparitions spéciales dépendent des drapeaux du scénario (Hoopa déchaîné ou relibéré, lieux construits au Hameau de lait…).
<!--/docx-->

**Tests**

<!--docx replace="Même tirage ne redresse pas le joueur."-->
- Un même tirage (même graine) redonne la même rencontre : un joueur ne peut pas relancer pour obtenir mieux.
<!--/docx-->
- La même espèce rencontrée plusieurs fois est gérée sans erreur de doublon.
- Les modificateurs Capstick sont cumulatifs et lisibles.

<!--docx before="8. Exploration"-->
**Compléments demandés par `a_coder.pdf`**

- Onglets de zones : A et B = plage du dé pour cette rencontre ; C = ID du Pokémon ; K = niveau, qui peut varier de 10 % ; P = conditions (Visible, Hautes herbes, Dans l'eau, de jour, de nuit…). Une ligne avec un hyperlien en P est un Pokémon de combat de dresseur.
- Zones et identifiants (onglet ❗Rencontres, colonnes S et T, qui relient aussi chaque zone à ses Drops et Magasins) : Bourg Saint Fines-Herbes V1, Plaine Conscience R1, Coin Plante-au-feu V2, Forêt Alizé R2, Regroupement Chantier V3, Mine de rien R3, Métropole Igone V4, Ligne Ifuge R4, Volcan Fer D1, Côte Eau V5, Canal Terre R5, Épave Enture D2, Val Sahérienne V6, Désert aux ions R6, Bourgade Âge-Lointain V7, Marais Veur R7, Cité Les Viseurs V8, Pente Nue R8, Commune Hiver V9, Mont Struosité D3, Cimetière Rance R9, Hameau Diable V10, Sinnoh S, Monde distorsion MD (V = ville, R = route, D = détour).
- Rencontres simultanées : plusieurs Pokémon s'affichent à la fois ; les visibles ensemble dans une section, ceux des hautes herbes dans une autre, les Pokémon pêchés et les dresseurs à part.
- Miel ou Doux Parfum hors combat : fait apparaître un Pokémon visible. Doux Parfum s'utilise sans limite ; le Miel est consommé (31/12). Repousse (31/12) : en V1, elle évite au personnage qui l'utilise, et à lui seul, la rencontre obligatoire des premières hautes herbes de la zone ; il voit tout de suite le bouton pour fouiller, au lieu d'un combat lancé d'office. Elle dure jusqu'à la sortie de la zone. Plus tard : elle écartera les sauvages 10 niveaux sous la moyenne de l'équipe, ou 7 niveaux sous son Pokémon le plus faible, et l'on verra par simulation si elle protège tout le groupe.
- Chromaticité : chaque fois qu'un nouveau Pokémon devient visible, un d1000 est lancé ; 777 donne un chromatique, et 1000 aussi si un joueur du groupe a le Charme Chroma (question 1). Le tirage appartient à l'individu : un Pokémon déjà tiré n'est pas relancé, mais un autre individu de la même espèce l'est.
- Objets au sol qui sont parfois des Pokémon (Baie Nanab = Limonde de Uneon, Petit champignon = Trompignon, Spododo…, Perle = Coquiperle…) : la correspondance complète est dans `a_coder.pdf` et sera extraite en données (annexe G). Seuls les Pokémon trouvables dans la zone sont retenus, avec la rareté des chromatiques ; battre ou capturer le Pokémon donne l'objet en drop. Précisions (31/12) : le site tire chaque jour de jeu un objet au sol par zone, dans les drops de la zone ; si cet objet correspond à un Pokémon de la zone, il y a 1 chance sur 10 que ce soit lui (à régler plus tard par simulation).
- Sapereau et Excavarenne ne lancent pas de combat immédiat : ils proposent un troc (slice 14).

**Tests supplémentaires**

- Avec le Charme Chroma, un 1000 au d1000 donne un chromatique ; sans lui, seul 777 en donne un.
- Un individu déjà visible garde sa chromaticité quand il réapparaît.
- Avec une Repousse, les premières hautes herbes de la zone montrent le bouton pour fouiller au lieu de lancer un combat ; les autres personnages gardent leur rencontre obligatoire. L'effet cesse à la sortie de la zone.
- Le niveau tiré reste à ± 10 % du niveau de la ligne.
- Une ligne avec hyperlien en P n'apparaît jamais comme Pokémon sauvage.

<a id="s17-tirages"></a>
#### S17 — Tirages centralisés

**Suggestion** : tous les tirages de rencontre, de chromaticité et de drop sont faits par le serveur (fonction Supabase) et diffusés à la table, pour que chaque joueur voie le même résultat et que personne ne puisse relancer depuis son navigateur.

**Réponse (24/12/2026)** : personne ne voit les dés, meneur compris ; le journal de partie n'affiche que les résultats (rencontre, chromatique, drop, dégâts).
<!--/docx-->

## 8. Exploration

Modules indépendants :

- carte de zone ;
- plantation de baies ;
- pêche ;
- camping ;
- bricolage ;
- Pokémon suiveur (plus tard, pas en V1) ;
- ellipse ;
- quêtes ;
- échanges ;
- magasins ;
- drops ;
- Centre Pokémon ;
- Centre Ranger.

Certaines mécaniques utilisent une horloge de jeu et des données partagées par table.

**Tests**

- Une baie récoltée laisse son plant actif.
<!--docx replace="Citrus et Prine prennent 1"-->
- Sitrus et Prine prennent 1,5 fois plus de temps (orthographe « Sitrus » retenue le 25/12/2026).
<!--/docx-->
- L'engrais accélère uniquement la première maturation.
- Dans une recette, `|` signifie OU et `+` signifie ET.

<!--docx before="9. Smartphone"-->
**Carte de zone (« maps avec sprites »)**

- Terrain construit avec les sprites de Pokémon Platine (The Spriters Resource), dont l'aspect dépend de l'heure et de la météo (Zénith, Grêle, Tempête de sable, Pluie ou aucune).
- Les protagonistes s'y déplacent ; plus tard (pas en V1), avec leur Pokémon suiveur, qui ramassera parfois des objets (davantage avec le talent Ramassage). Les lieux intéressants et les personnages viennent de l'onglet 🪧Lieu (zone choisie en B10) et des descriptions de routes de `Scenario.docx`.
- Se déplacer fait un peu passer le temps : quand la table change de zone, le site propose +1 h au meneur (01/01/2027). Sur chaque Route, de chaque entrée, il faut traverser des hautes herbes pour atteindre les autres sorties ; les premières hautes herbes d'un personnage depuis son entrée dans la zone lancent une rencontre obligatoire dès qu'il marche dessus, même sans s'y arrêter et même si c'est un meneur qui le déplace. Jamais en ville. Fuir ramène le personnage à la dernière case hors des herbes. Un personnage ne bouge plus tant que sa rencontre, obligatoire ou non, n'est pas finie.
- Un clic sur un lieu mène le personnage à son entrée, puis le lieu s'ouvre ; s'il ne peut pas marcher (combat, camp, aucun meneur connecté), le lieu s'ouvre aussitôt. Un joueur ne déplace que son personnage ; un meneur choisit qui il déplace (01/01/2027).
- Éléments : Pokémon visibles, hautes herbes, points d'eau, sols meubles, objets au sol, obstacles infranchissables (les hautes herbes n'en sont pas).
- Surf : possible avec un Pokémon Eau ; il déclenche un combat « Dans l'eau » avec les Pokémon nageurs, et le Pokémon qui porte le dresseur a un malus s'il combat : Attaque, Attaque Spé et Vitesse ×0,75, ou ×0,9 avec le titre Surfer dans l'eau ou Dresseur Aérien dans les airs (questionnaire 135, 27/12 ; valeurs provisoires, à vérifier par simulation).
- CS (Coupe, Éclate-Roc, Anti-Brume, Surf, Force, Flash, Escalade) : certains obstacles demandent d'avoir débloqué la capacité hors combat ; il suffit d'un Pokémon du bon type ou du bon milieu (Volant/Nageur), sans que la capacité soit dans son movepool.
- Ellipse : en sortant d'une route, avant la ville suivante, les Pokémon montent de niveau sans trop perdre de PV ; le site propose un niveau au meneur (S15).
- Sous-vues de l'onglet 🪧Lieu à reprendre : Carte (contenu au-dessus du M blanc de l'onglet Magasin de la zone), Magasin (contenu en dessous), Rencontres, Baies, Football, Atelier, Échanges.

**Jardinage**

- Planter une baie dans un sol meuble (un emplacement par joueur de la table dans chaque zone, questionnaire 122) la retire du sac ou d'un Pokémon choisi.
- Engrais et arrosage (capacité Eau ou pluie) accélèrent la pousse : l'arbre pousse d'abord, puis les baies, pas forcément en même temps, jusqu'à 3 par arbre (2 pour Sitrus et Prine, qui mettent 1,5 fois plus de temps).
- Cueillir retire les baies mûres de l'arbre et les met dans le sac ou sur le Pokémon voulu ; l'arbre reste. Les baies mûres finissent par tomber, puis par pourrir.
- Les arbres et l'état des baies sont communs à tous les groupes. L'onglet 🌱Plantation donne la zone, la baie (Oran, Sitrus, Nanab, Fraive, Ceriz, Prine), l'engrais et le jour de plantation (« J » + numéro du jour de jeu depuis la première session) ; la colonne E est indicative.
- Plus tard, un pot de fleurs transportable par joueur : un arbuste, 2 baies maximum, détruit à la cueillette (mais pas au pourrissement).

**Tests supplémentaires**

- Un sol meuble plein refuse une nouvelle plantation.
- La pluie compte comme un arrosage pour tous les arbres de la zone.
- Une baie mûre non cueillie tombe puis pourrit selon les durées choisies.
- Le pot de fleurs disparaît à la cueillette mais pas quand ses baies pourrissent.

<a id="s18-cartes-zone"></a>
#### S18 — Cartes de zone dessinées en tuiles

**Suggestion** : plutôt qu'une génération automatique, un petit éditeur de cartes en tuiles (format compatible avec l'éditeur Tiled) où chaque zone est dessinée à partir des sprites de Platine avec ses éléments prédéfinis ; le meneur peut en ajouter pendant la partie. **Réponse (25/12/2026) : Validée.**

<a id="s19-baies"></a>
#### S19 — Durées de pousse des baies

**Suggestion** : valeurs de départ à affiner par simulation : arbre 1 jour de jeu, baie 12 h (18 h pour Sitrus et Prine), chute 24 h après maturité, pourriture 24 h plus tard ; l'engrais divise par 2 la pousse de l'arbre et la première maturation. Un script de simulation montre combien de baies une table obtient par semaine. **Réponse (25/12/2026) : Modifiée** : durées doublées pour rendre les baies plus rares. Arbre 2 jours de jeu ; baie 24 h (36 h pour Sitrus et Prine) ; chute 48 h après maturité ; pourriture 48 h plus tard. L'engrais divise toujours par 2 la pousse de l'arbre et la première maturation. Réglage final par simulation.
<!--/docx-->

## 9. Smartphone

Applications minimales :

- Pokédex
- réseaux sociaux
- appareil photo
- internet
- mémo
- lampe
- carte
- horloge
- générateur aléatoire

Les applications peuvent être implémentées comme composants indépendants dans une fenêtre téléphone.

**Tests**

- Le Smartphone affiche les personnages autorisés.
- Un joueur ne peut pas lire le mémo privé d'un autre joueur.
- Le même nombre aléatoire peut être partagé avec l'historique du meneur.
- La carte utilise les zones actuellement visitées.

<!--docx before="10. Affichage global"-->
**Compléments demandés par `a_coder.pdf`**

- Un Smartphone par personnage (collectif par groupe dans le tableur, individuel dans le site), utilisable à tout moment, en combat ou non. En combat, une icône l'ouvre directement sur les Pokémon de la section, en commençant par le Pokémon du joueur et son adversaire.
- Apparences au choix : v1 et v2 du dossier Objets, et les trois modèles Drive cités dans `a_coder.pdf`.
- Scanner (précision du questionnaire 138, 27/12) : le scan indique aussi si le Pokémon est plutôt fort ou plutôt faible par rapport à l'équipe, sur plusieurs degrés. Sur la fiche d'un Pokémon, un bouton en forme de carte ouvre la carte de la région : zones où il ne se trouve pas grisées, zones où il se trouve colorées avec son emoji ou son illustration selon le mode spoiler.
- Scanner : un Pokémon est scannable s'il est visible (en combat : hors Plongée, Vol ou Tunnel ; hors combat : Pokémon visibles, et plus tard suiveurs). Toucher le champ de recherche affiche le terrain derrière le téléphone comme un appareil photo ; passer le téléphone sur un Pokémon affiche sa fiche.
- Contacts : emoji (lien vers l'illustration), nom (lien vers la fiche) et courte description des personnages dont le contact a été obtenu ; par défaut au moins tous les joueurs du groupe, sans le personnage lui-même ; recherche par nom et par critères.
- Centre Ranger / PC / Pension : ID, surnom, dresseur, niveau, espèce, illustration (ou emoji si trop lourd), sexe ; groupe d'œufs caché.
- Dés : accès aux lancers (dé à N faces, d100 de capture, d1000 de chromaticité).
- Réseaux sociaux : consulter et gagner des PtdR, contacter les personnages rencontrés dont on a demandé le contact ; par défaut, abonnement au podcast audio du père d'un protagoniste et contacts des parents et des camarades ; les PNJ peuvent proposer un combat ou un échange ; notification quotidienne des apparitions massives. Publications des joueurs, visibilité et réactions : slice 10.
- Appareil photo : photographier les environs et les Pokémon visibles pour publier sur le réseau du jeu et gagner des PtdR ; certains lieux rapportent plus (inspiré de Pokémon Snap, New Pokémon Snap et du mode photo de Soleil/Lune et Ultra-Soleil/Ultra-Lune).
- Internet : informations sur la ville, la route, les actualités, tutoriels sur les mécaniques, efficacité des types, reproductions possibles entre espèces, questions au meneur.
- Mémo privé (lieux de plantation…) ; Contact Centre Ranger (Centre Ranger, PC, Pension) ; Lumière (lampe pour mieux voir sur le terrain ou en photo) ; Horloge plus précise que la barre jour/nuit au-dessus du ciel ; Générateur de nombre de 1 à N.
- Carte : carte de la ville (vers ses lieux et son magasin) et carte de la région. La région est découpée de façon invisible en grandes zones ; des logos montrent où sont les personnages, et la carte de zone a son équivalent sur la carte de région pour les placer plus précisément. Toute la carte est visible ; le cadre et le nom d'une zone n'apparaissent qu'au survol, au clavier, menu ouvert, ou si un personnage de la table s'y trouve (un PNJ compte si la case PNJ est cochée). Zoom à la molette ou en pinçant, de la carte entière à 6 fois, et déplacement au doigt ou à la souris, double-clic pour la remettre entière, pour la zone comme pour la région (01/01/2027) ; « Pokémon de la zone » ne s'ouvre que pour une zone déjà visitée par la table (31/12).
- Emploi du temps (§20).

**Tests supplémentaires**

- Un Pokémon en Plongée n'est pas scannable ; il le redevient en sortant.
- Le scanner affiche la taille de l'individu quand elle diffère de la moyenne de l'espèce.
- Un joueur ne voit pas les contacts d'un autre personnage.
- Changer d'apparence ne change ni les applications ni les données.

<a id="s20-apps-smartphone"></a>
#### S20 — Applications du Smartphone en modules

**Suggestion** : chaque application déclare un manifeste (icône, permissions, données lues) et s'affiche dans la coque choisie. Le scanner « appareil photo » est une superposition sur le terrain de jeu, sans accès à la vraie caméra de l'appareil. **Réponse (25/12/2026) : Validée.**

<a id="s21-photos"></a>
#### S21 — Barème des photos

**Suggestion** : PtdR = base du lieu × rareté du Pokémon × qualité (Pokémon centré, net, en action, plusieurs Pokémon), plafonnés par jour de jeu pour éviter les gains à répétition. **Réponse (25/12/2026) : Modifiée** : le barème calcule une proposition ; le meneur peut la changer avant de valider les PtdR de chaque photo. **Précision (01/01/2027)** : pas de limite du nombre de photos ; le gain proposé baisse quand la même espèce est reprise au même lieu le même jour de jeu.
<!--/docx-->

## 10. Affichage global

Disposition cible :

```text
+--------------------------------------------------+
| Barre du meneur / notifications / langue          |
+--------------------------+-----------------------+
| Carte de zone            |                       |
| Terrain / combat         | Smartphone            |
+--------------------------+-----------------------+
| Actions, logs, inventaire                         |
+--------------------------------------------------+
```

Les éléments peuvent être déplacés et redimensionnés par l'utilisateur. Le bouton de réinitialisation doit restaurer les valeurs initiales sans supprimer les données.

**Tests**

- Une réinitialisation ne supprime pas le contenu.
- Les fenêtres restent visibles à toutes les tailles.
- Les positions sont sauvegardées par utilisateur.
- Mode contraste élevé et taille de police persistants.

<!--docx before="11. Base de donnees"-->
**Compléments demandés par `a_coder.pdf`**

- Le terrain de jeu « carte de la zone » occupe le centre ; le meneur y ajoute des éléments (chaque zone a des éléments prédéfinis). Dessous, la zone de combat ; à droite, le Smartphone qui sert de menu (équipe, Pokédex, etc.).
- En combat, le terrain se réduit et l'écran d'équipe s'agrandit à côté.
- Le style mêle les jeux vidéo Pokémon (cadres, polices, sprites, sons) et un site web lisible.
- Personnalisation par utilisateur, sur toutes les pages : déplacer les éléments, agrandir la police, changer les couleurs ; un bouton remet l'état initial.
- Une barre jour/nuit est affichée au-dessus du ciel du terrain.

**Zone de jeu sur ordinateur (4 croquis de l'utilisateur, 30/12)**

- **Barre de l'heure** (en haut, sur toute la largeur de la zone de jeu) : à gauche le début du jour, à droite la fin de la nuit ; dégradé de couleur (bleu ciel ou jaune le jour, bleu nuit la nuit) ; emojis au passage jour/nuit, à midi et à minuit ; un curseur montre l'heure actuelle. En V1, la barre commence à 6 h. La nuit commence à 18 h (31/12). Plus tard, peut-être un début selon la saison : le meneur choisirait alors, avec les horaires affichés et l'indication que cela avantage les apparitions de jour ou de nuit pendant la saison en cours.
- **Terrain** (dessous) : déplacement des personnages, décor, PNJ, hautes herbes, points d'eau, Pokémon visibles. Par défaut il suit le personnage du joueur (le groupe pour le meneur) ; on peut le faire défiler, puis un bouton fait de nouveau suivre le personnage. Les placements des croquis sont indicatifs.
- **Tiroir du Smartphone** (bande grise à droite) : repliable et dépliable ; replié, il cache le Smartphone et agrandit le terrain.
- **Smartphone** (dans le tiroir) : on peut le sortir et le poser n'importe où sur l'écran ; posé assez près du tiroir, il s'y range (aimantation). Hors du tiroir, replier le tiroir ne le cache pas.
- **Fenêtre de scan** (rectangle transparent en haut du Smartphone) : montre ce qui est derrière ; posée sur un Pokémon (au moins 80 % du Pokémon dans la fenêtre, ou 80 % de la fenêtre couverte par le Pokémon), elle ouvre sa fiche. Elle agit sur tout Pokémon, sur le terrain comme dans la zone de combat (pas sur les personnages ni les PNJ).
- **Mémorisation** : position du Smartphone, tiroir ouvert ou fermé et partage terrain/combat sont retenus par utilisateur sur tous ses appareils, avec un réglage distinct pour le téléphone et pour l'ordinateur ou la tablette.
- **Zone de combat** (noire) : en combat elle monte depuis le bas, ce qui réduit le terrain et le zoome sur la rencontre. Le partage de hauteur entre terrain et zone de combat est réglable par chaque utilisateur. Un joueur qui ne combat pas voit aussi la zone, avec les sections des autres. Elle est divisée en sections séparées par un trait orange ; chaque ligne montre un Pokémon de dresseur face à son adversaire. La section du joueur est en premier, les autres dessous dans l'ordre d'entrée en combat ; le meneur voit toutes les sections dans cet ordre.
- **Ciblage** : un Pokémon ne vise que les Pokémon de sa section (certaines capacités en touchent plusieurs, d'autres ne visent pas le lanceur). Exemple des croquis : deux joueurs et deux sauvages des mêmes hautes herbes forment une section ; un joueur contre un Pokémon visible en forme une autre.
- **Côtés** : dans la zone de combat, la règle reste « joueurs à gauche, sauvages à droite ». Sur le terrain, les Pokémon sont placés indépendamment des personnages, sauf une rencontre dans les hautes herbes, affichée près du personnage.
- **Menu d'un Pokémon visible** : cliquer dessus ouvre un petit menu, même s'il n'a qu'une entrée, selon ce que le joueur possède : l'affronter, lui donner une Baie Nanab, le capsticker, et en V2 lancer directement une Ball. En cas d'échec, le meneur choisit si le Pokémon attaque ou fuit (le site propose un choix).
- **Rejoindre** : « Affronter » sur un Pokémon visible fait entrer dans sa section ; un joueur qui a fini son combat peut ainsi rejoindre celle d'un autre (croquis 4, avec un Pokémon pêché remonté, donc en V2) et viser alors tous ses Pokémon. Le Pokémon sauvage reste lié au joueur qui l'a rencontré : s'il est battu alors que ce joueur est encore en combat à la fin, c'est ce joueur qui reçoit son objet.
- Sur le terrain, en combat, les personnages et les sauvages d'une même section sont rassemblés à l'endroit de la rencontre (dans les hautes herbes, au bord de l'eau).

**Tests supplémentaires**

- Une couleur choisie par un joueur n'apparaît pas chez les autres.
- Passer en combat puis revenir à l'exploration restaure la disposition personnalisée.

**Affichage sur téléphone (maquette D, idée générale validée le 25/12/2026)**

- En haut : le nom de la zone, la météo et l'heure du jeu, puis une barre d'outils (journal, couleurs, phobies, son, boîte à propositions, mon compte…).
- Hors combat : pas de zone de combat ; la carte de la zone occupe tout l'écran sous la barre d'outils et défile en glissant le doigt.
- En combat : la carte se réduit à ce qui entoure le personnage du joueur (elle défile toujours au doigt) et la zone de combat s'affiche dessous.
- Un bouton 📱 rond en bas à droite ouvre le Smartphone par-dessus le terrain ; une fenêtre transparente y laisse voir le terrain dessous, pour scanner. La croix ✕, ou un appui hors du Smartphone, le referme et fait revenir le bouton. Le bouton ne doit cacher aucune action du combat.
- Le détail des applications du Smartphone dessiné sur la maquette n'est pas validé : voir « Smartphone : ordre des applications » (annexe I.7).
<!--/docx-->

![Maquette D : affichage sur téléphone hors combat, en combat et Smartphone ouvert](docs/maquettes/telephone-maquette-D.png)

## 11. Base de données

Recommandation : une base PostgreSQL gérée, avec authentification et RLS.

La première version doit être hébergée sur :

- GitHub Pages pour le front statique ;
- PostgreSQL/Storage/Auth sur Supabase, ou Firebase si une implémentation plus rapide est préférée.

GitHub Pages ne peut pas stocker un mot de passe ni exécuter une base. Le mot de passe doit être géré par le fournisseur d'authentification, jamais stocké chiffré dans une table locale.

<!--docx before="12. Multilingue"-->
**Compléments demandés par `a_coder.pdf`**

- `a_coder.pdf` demande un mot de passe « stocké en chiffré » : Supabase Auth le stocke haché (bcrypt), ce qui y répond sans aucun mot de passe dans nos tables.
- L'auto-complétion du pseudonyme passe par une vue publique qui n'expose que les pseudonymes, jamais les adresses ni les identifiants internes.
- Les images ne sont jamais stockées en base : seulement leur chemin dans la source principale et leur URL Drive (source secondaire).
- Monde partagé : les arbres à baies sont communs à toutes les tables ; le Centre Ranger fonctionne par table, avec une zone où l'on aperçoit les Pokémon des autres tables ; le reste est cloisonné par table, sauf les personnages, rattachés au compte (équipe, sac et PtdR communs à toutes leurs tables ; position et heure par table).

**Tests supplémentaires**

- La vue des pseudonymes ne renvoie aucune autre colonne.
- Un joueur de la table A ne lit aucune donnée de la table B, en dehors du monde partagé.

<a id="s22-autocompletion"></a>
#### S22 — Auto-complétion sans fuite

**Suggestion** : proposer des pseudonymes à partir de 2 caractères seulement, limiter à 5 résultats et à un appel toutes les 300 ms, pour qu'on ne puisse pas lister tous les comptes. **Réponse (25/12/2026) : Validée.**
<!--/docx-->

## 12. Multilingue

- FR-FR : langue principale.
- EN : anglais.
- FR-CA : français québécois, avec les noms des Pokémon et de certains personnages en anglais, là où ils sont définis.
- Les autres langues seront ajoutées sans modifier les clés.

Utiliser un `localeKey` technique, jamais du texte français comme clé.

<!--docx before="Slices verticales supplémentaires"-->
**Compléments demandés par `a_coder.pdf`**

- FR-CA : entièrement en français, sauf les noms de Pokémon et de certains personnages, qui sont en anglais.
- Les noms de Pokémon, d'objets et de capacités sont stockés dans 12 langues (§4) même si l'interface n'en propose que 3 ; les autres langues d'interface viendront une fois le site fini.
- Les noms de capacités sont normalisés : apostrophes différentes et caractères spéciaux sont rassemblés.

**Tests supplémentaires**

- En FR-CA, la fiche de Bulbizarre affiche « Bulbasaur » et des libellés en français.
- « Groz'Yeux » et « Groz’Yeux » désignent la même capacité.

## 13. Compte, préférences, phobies et « Proposez des améliorations »

**Travail**

- Connexion par pseudonyme (auto-complété depuis la base) et mot de passe.
- Inscription libre, mineurs acceptés, sans adresse e-mail (réponse du 24/12/2026). Pour un mot de passe oublié, le meneur génère un code temporaire de réinitialisation, seulement pour les joueurs de ses tables, sans jamais voir le mot de passe.
- Signalement d'un contenu ou d'un joueur, traité par un administrateur.
- Les phobies ne sont visibles que du joueur et, en récapitulatif par table, de son meneur.
- Préférences : langue, apparence du Smartphone, couleurs, taille de police, disposition, volume, phobies.
- Phobies : l'utilisateur coche des catégories parmi les 21 de l'[annexe L](#annexe-l) (araignées, insectes, clowns, faucheuse, squelettes, etc.) ; les Pokémon dont le design y fait référence ont leur illustration floutée partout (Pokédex, rencontres, combats, cartes). Un clic défloute ou refloute l'illustration, et ce choix est gardé en mémoire par Pokémon dans ses préférences (réponse du 25/12/2026). Les associations sont dans `src/data/phobias.json` et dans le champ `phobias` du Pokédex.
- Section anonyme « Proposez des améliorations » : texte libre, catégorie facultative, sans lien avec le compte ; le meneur ou l'administrateur les lit et change leur statut.
- Pièces jointes d'une proposition (questionnaire 130, annexe I) : jusqu'à 3 images, des blocs HTML désignés en mode inspection et des extraits du journal, chacun retirable par une croix ; brouillon gardé dans le navigateur pour chaque compte jusqu'à ce que tout soit vidé ou envoyé.

**Tests**

- Pour un joueur qui a coché « squelettes », l'illustration nette d'un Pokémon tagué « squelettes » n'est pas envoyée au navigateur tant qu'il ne l'a pas défloutée (vérifié sur le réseau, pas seulement à l'affichage) ; après un clic, le choix est retrouvé à la reconnexion.
- Une suggestion d'amélioration enregistrée ne contient ni identifiant d'utilisateur ni adresse IP, pas plus que ses images envoyées en fichier.
- En mode inspection, un clic court sur un bouton ne déclenche rien ; un appui long revient à la boîte avec le HTML de l'élément, valeurs saisies comprises.
- Une proposition commencée (texte, image ou bloc) se retrouve après la fermeture de la boîte et après un rechargement, pour ce compte seulement ; elle disparaît quand tout est vidé.
- Un joueur ne voit pas les blocs HTML ni les extraits du journal ; un meneur les voit.

<a id="s23-phobies"></a>
#### S23 — Remplacement des Pokémon phobiques

**Suggestion** : à la place de l'illustration, une silhouette neutre (Poké Ball grisée) avec le nom et les types, pour que le combat reste jouable. Les tags sont stockés par forme ; je propose une première liste de tags à valider plutôt que de tout taguer à la main (question 10).

**Réponse (25/12/2026)** : illustration floutée, que le joueur peut déflouter ou reflouter au clic, choix gardé en mémoire.

**Réponse (24/12/2026)** : chaque joueur note ses phobies ; elles s'appliquent à toutes les tables où il joue, et le meneur voit un récapitulatif par table. Les associations Pokémon ↔ phobies te seront proposées à partir de mots-clés trouvés sur Internet pour chaque Pokémon, puis validées par toi.

<a id="s24-moderation"></a>
#### S24 — Suivi des suggestions d'amélioration

**Suggestion** : un statut (nouvelle, retenue, faite, refusée) et une réponse publique facultative, visible par tous sans révéler l'auteur. **Réponse (25/12/2026) : Validée.**

## 14. Personnage : création et fiche

**Création (écran bloquant tant que la fiche n'est pas complète)**

- Le joueur choisit d'abord le groupe qu'il veut rejoindre, ou « En recherche de partie » (région Uneon uniquement, question 12).
- Premier Pokémon : choisi dans le Pokédex du Smartphone parmi la liste de départ du document « Scénario » (`src/data/starters.json`, avec leurs types Uneon) ; un d1000 unique décide s'il est chromatique (777).
- Région du Pokémon (Uneon, Classique, Alola, Galar, Paldea, Hisui), surnom facultatif (sinon le nom de l'espèce, qui suit l'évolution), sexe.
- Dresseur : nom, âge, taille, genre (facultatif, « indéterminé » par défaut), histoire et rencontre avec son Pokémon (facultatif), en indiquant sur la carte la zone de Uneon où ce Pokémon vit pour le groupe, ou sinon qu'il vient d'une région étrangère.
- Illustration facultative : lien, copier-coller, fichier local, ou choix parmi les personnages du dossier « pouvant être pris par les protagonistes ».
- La progression est sauvegardée, mais rien d'autre n'est accessible tant que des champs obligatoires manquent ; ils sont surlignés et un son négatif est joué.
- Niveau de départ selon le scénario choisi : 1 (prologue 2), 2 (prologue 1), 5 (campagne). Capacités : les 4 dernières apprenables par montée de niveau.
- Le meneur peut aussi créer des fiches de PNJ, joués par lui ou automatiquement par l'application.

**Fiche**

- Identité : emoji de genre (fille, garçon ou indéterminé) et illustration en lien sur l'emoji ou le nom ; nom ; âge (illustrations différentes possibles selon l'âge) ; taille.
- Titre (classe de dresseur) et description de son effet, appliqué par le code, sur fond jaune quand il s'active.
- Valeurs des titres (questionnaires 138 et 139, 27/12 ; toutes à vérifier par simulation) : titres de type (Exorciste, Karatéka, Kinésiste, Loubard, Marin, Mécano, Ornithologue, Pokémaniac, Savant Fou, Scout, Crache-Feu, Électricien, Skieur, Aromathérapeute, Dracologue, Ruinophile, Montagnard, Sage) ×1,2 sur les capacités du type ; Combattant : capacités physiques ×1,1 ; Topdresseur : toutes les attaques ×1,2 ; Champion d'arène : ×1,25 sur le type de prédilection de son arène ; Complice : ×1,1 en combat à plusieurs ; Policier : ×1,5 contre les membres d'une Team ; Touriste : ×1,2 sur les attaques des Pokémon officiels ; Héritier de la Méga-Évolution : statistiques du Pokémon méga-évolué ×1,1 ; Téracristalliseur : STAB du type Téra ×1,5 au lieu de ×1,25 ; Éleveur : le site propose une montée de niveau plus souvent ; Évolueur : niveau d'évolution ×0,9 (arrondi à l'inférieur) ; Infirmier : soins ×1,5 ; Collectionneur : bonus de capture MIN(20 ; MAX(10 ; Pokémon possédés / 2)) ; Chanceux : +5 points sur les jets favorables (critique, effet secondaire, chromatique), −5 sur les défavorables ; Pillard : plage bonus au dé des objets après combat (objets plus rares) ; Pokémon Ranger : plage bonus au dé du Capstick (d120 → d140) ; Pokéfan : plage bonus de même taille pour les sauvages rares, soit le quart des Pokémon évolués les moins probables de la zone, et ceux qui ne se trouvent dans aucune autre zone (02/01/2027) ; Jardinier : baies deux fois plus rapides ; Arlequin : +50 % de réputation à chaque gain ; Star : +1 point de performance en concours (sur 10) ; Kimono : ×1,2 sur les attaques des évolutions d'Évoli et ×1,1 pour Évoli ; Médium : en cliquant sur un dresseur hors combat, on voit le type de son premier Pokémon ; Partenaire : le Pokémon de tête choisi une fois pour toutes a ses statistiques ×1,1 et n'est jamais touché par la phobie ou la désobéissance (obtenu en jouant longtemps avec le même Pokémon de tête) ; Artiste : +1 aux critères du barème photo et +1 sur 10 au costume de concours (obtenu en prenant beaucoup de photos ou en gagnant en costume). Statik est retiré : doublon d'Électricien. Le site propose un titre après 10 occurrences de l'action (20 pour les combats).
- Badges (8 maximum) : un clic sur un badge affiche le champion d'arène lié.
- PtdR actuels.
- Sac : objets uniques (rares) avec emoji et illustration ; objets avec emoji, nom, illustration et quantité ; CT.
- Résumé de l'histoire : origines, rencontre avec le premier Pokémon, puis ce qu'il a fait au cours de l'aventure, en restant synthétique.
- Listes : Pokémon possédés (cachée), Pokémon battus (visible depuis le Smartphone), Pokémon au PC ou au Centre Ranger (illustration ou emoji, surnom, niveau, espèce, types).
- Boutons : dé à N faces ; d100 (capture) ; d1000 (chromaticité) ; monter d'un niveau toute l'équipe active (PV actuels augmentés en proportion des PV max) ; soigner toute l'équipe active (PV au maximum, statut retiré).
- Capacités apprenables de chaque Pokémon, par niveau ou par CT (un emoji pour chaque mode) : niveau ou CT, nom, type, catégorie, puissance, précision et effet ; affichées avec le surnom du Pokémon, mais reliées par son ID.

**Tests**

- Un champ obligatoire vide bloque l'accès au reste et déclenche le son négatif.
- Un Pokémon de départ choisi pour la campagne arrive au niveau 5 avec les 4 dernières capacités apprenables à ce niveau.
- Un surnom vide affiche le nom de l'espèce, qui change après évolution.
- Le bonus de titre s'applique au calcul et colore sa description en jaune.
- « Soigner l'équipe » retire les statuts et remet les PV au maximum, sans toucher aux Pokémon du PC.

<a id="s25-creation-personnage"></a>
#### S25 — Création en brouillon et liste de départ en données

**Suggestion** : la création est un assistant en étapes, enregistré en brouillon à chaque champ. La liste des Pokémon de départ est extraite de `a_coder.pdf` vers un fichier de données versionné (annexe G), relu une fois par toi, pour ne plus dépendre du PDF. **Réponse (25/12/2026) : Validée.**

## 15. Équipe, PC, Centre Ranger et évolution

**Travail**

- Équipe active de 6 Pokémon maximum. Bloc par Pokémon : emoji, numéro dans l'équipe, surnom, espèce, sexe, bouton « monter d'un niveau », niveau, niveau d'évolution (visible quand l'évolution est possible), types, statut et sa description, talent et sa description (fond jaune quand il s'active), objet tenu et sa description, PV actuels, statistiques, illustration, 4 capacités (nom, type, catégorie, puissance, précision, effet).
- Faiblesses, résistances et immunités : calculées mais pas affichées sur le bloc ; le joueur passe par le Pokédex du Smartphone. Deux faiblesses x2 donnent x4, deux résistances x0,5 donnent x0,25, une faiblesse et une résistance s'annulent, une immunité x0 l'emporte.
- Statistiques cachées au joueur tant que son dresseur n'est pas expert (S14).
- Une seule illustration à la fois : la secondaire remplace la principale quand elle prend effet (pendant une attaque pour l'illustration « attaquant », jour/nuit, saison…).
- Évolution : quand elle est possible, une lumière clignote sur le Capstick ; le dresseur sort le Pokémon de sa Ball et l'encourage pour la déclencher.
- Capacités : 4 au maximum ; hors combat, on peut en remplacer une par une capacité apprenable ou une CT.
- Depuis l'écran d'équipe : capacités de terrain (Vol, Doux Parfum, etc.), soins, montée de niveau.
- Objet tenu : le donner décrémente le sac, le retirer ou le remplacer le réincrémente. Fond rouge quand son effet est conseillé. Le joueur décide quand une baie est consommée ; elle fait son effet, quitte l'objet tenu et ne revient pas au sac. Les autres objets ne sont pas consommés et s'activent seuls.
- Statuts : tous retirés après un jour passé au PC ou au Centre Ranger ; le Centre Pokémon (ou équivalent) soigne tout, K.O. compris.
- Équipe : un joueur garde toujours au moins un Pokémon dans l'équipe ; seul le meneur peut la vider (01/01/2027).
- PC de tous les dresseurs, PNJ compris : fiche complète d'un Pokémon (onglet 💻PC, annexe B.2). Le sexe sert à l'Attraction et à la reproduction (hors légendaires).
- Centre Ranger (31/12) : il remplace le PC dès que le personnage reçoit le Capstick ; il fonctionne comme lui, sans limite de places, avec les missions, les niveaux et les œufs en plus. Il ne coûte aucun PtdR : les missions en rapportent (slice 19). Des œufs peuvent apparaître selon les groupes d'œufs, entre Pokémon des joueurs de la table (20 % de chances par jour de jeu et par table, S26) ; un œuf récupéré met du temps à éclore. Les protagonistes peuvent aussi y faire des missions avec des Pokémon d'autres Rangers pour gagner des niveaux et des PtdR.

**Tests**

- Un 7e Pokémon ne peut pas entrer dans l'équipe sans qu'un autre en sorte.
- Donner puis retirer un objet tenu laisse la quantité du sac inchangée.
- Une baie consommée disparaît de l'objet tenu et ne revient pas au sac.
- Le Centre Ranger fait gagner des niveaux sans action du joueur et ne débite aucun PtdR ; un Pokémon en mission progresse plus vite que les autres.
- Deux Pokémon compatibles appartenant à des groupes différents peuvent produire un œuf.

<a id="s26-centre-ranger"></a>
#### S26 — Progression au Centre Ranger

**Suggestion** : +1 niveau par jour de jeu passé au Centre Ranger, plafonné au niveau du Pokémon le plus fort de l'équipe du dresseur, pour 50 PtdR par jour ; 10 % de chances d'œuf par jour et par paire compatible. Valeurs à ajuster par simulation. **Réponse (25/12/2026) : Modifiée** : la montée de niveau suit à peu près celle de l'équipe (proposition : +1 niveau par jour de jeu tant que le Pokémon reste sous le niveau moyen de l'équipe de son dresseur, jamais au-dessus du niveau conseillé de la table). Le coût par jour est plus élevé que 50 PtdR (proposition : 100, à régler par simulation). Œufs : 20 % de chances par jour de jeu et par table. **Remplacé en partie le 31/12/2026** : aucun coût par jour ; tous les Pokémon du Centre gagnent des niveaux, plus vite en mission ; les plafonds ci-dessus et les œufs ne changent pas.

## 16. Statistiques, capacités et CT

**Travail**

- Statistiques au niveau courant depuis les BST (formule de l'onglet 📊Stats, annexe A.3) ; EV/IV plus tard.
- Movepools (onglet 📊Stats) : un bloc par groupe de Pokémon partageant la même liste, jusqu'à la ligne entièrement vide suivante. D = niveau d'apprentissage ; E = nom ; F = type (en cas de conflit, la dernière ligne gagne) ; G = catégorie (vide = Statut) ; H = puissance (« x » ou « + » = plusieurs coups) ; I = précision (« - » = ne rate jamais) ; J = effet (pour un même effet formulé différemment, garder le dernier). Photocopie copie une capacité employée. Colonnes B, C et K et suivantes : annexe A.7.
- Une capacité oubliée se réapprend hors combat.
- CT : à usage illimité ; utilisables par tout joueur du groupe avec l'accord de son propriétaire. Toute capacité apprenable par niveau l'est aussi par CT, sans condition de niveau ; certaines ne s'apprennent que par CT.
- Trocs et dons d'objets possibles entre joueurs ; les vols aussi, mais ils font perdre des PtdR au voleur.
- Movepool d'un Pokémon créé : généré automatiquement selon la logique des listes existantes (S27).
- Méga-évolution : +100 points répartis dans les BST (valeurs du Pokédex si la Méga y figure, sinon au prorata des BST actuels) ; type et illustration peuvent changer.

**Tests**

- Gourmelet niveau 5 (BST 50, 50, 45, 30, 40, 39) donne 24 PV, 12, 11, 10, 11 et 10, comme en haut de l'onglet 📊Stats.
- Les fixtures Kylian, Purple et Yellow (annexe B.4) gardent leurs types, talents et capacités.
- Une capacité présente deux fois avec deux types différents prend le type de la dernière ligne.
- Une capacité de catégorie vide est traitée comme Statut.
- Un Pokémon de niveau 10 apprend par CT une capacité de son movepool de niveau 50.

<a id="s27-movepool"></a>
#### S27 — Génération du movepool d'un Pokémon créé

**Suggestion** : partir du movepool de la forme existante la plus proche (mêmes types, même stade d'évolution, BST voisins), remplacer les capacités hors type par des capacités des types du nouveau Pokémon de puissance comparable, et garder la répartition des niveaux d'apprentissage. Le résultat reste modifiable. **Réponse (25/12/2026) : Validée.**

## 17. Objets, sac, réputation, magasins, drops et atelier

**Travail**

- Objets (onglet 🎁Objets, colonnes A à G) ; pour la case B4, ne garder que « Bracelet Téra-Méga ».
- PtdR (Points de réputation) : monnaie du jeu. Ils montent avec les victoires, ventes, publications et bonnes actions ; ils baissent avec les défaites, achats et méfaits (vol, parasitage, missions de Team).
- Le solde de PtdR peut toujours devenir négatif, achats compris (réponse du 24/12/2026). Une seule limite (31/12/2026) : un achat est refusé s'il fait passer le solde sous −5 000 PtdR.
- Prix d'achat et de revente identiques, sauf (31/12/2026) : une CT se revend à la moitié de son prix d'achat ; un objet fabriqué à l'atelier se revend à la valeur des objets réellement utilisés pour le fabriquer, sans dépasser le prix de l'objet. La revente d'un trésor fossile au musée ou d'un trésor végétal au jardin rapporte davantage (S29).
- Objets fabriqués (31/12/2026) : le sac compte à part les exemplaires d'un objet fabriqués à l'atelier. À la revente, ils ont leur ligne, juste sous l'objet au prix complet ; quand l'objet sert, ce sont eux qui partent en premier.
- Journal des achats avec retour arrière en cas de mauvais clic.
- Magasins (onglets « Magasin [IDZone] ») : au-dessus du M blanc, les lieux de la zone (le panneau liste les zones alentour et le chemin pour les rejoindre) ; en dessous, les objets achetables. « CT (diverses) » ne servait qu'au tableur, pour rappeler que la zone vend des CT : ce n'est une ligne nulle part, ni au magasin ni dans les drops (31/12/2026).
- Au magasin (31/12/2026) : on n'achète et ne vend qu'en s'y rendant, donc hors combat pour le personnage. Une visite se termine en fermant la fenêtre du magasin, sans limite de durée. Tant qu'elle est ouverte, la page du dessous ne défile plus. Les objets suivent l'ordre de la liste des objets à donner, puis viennent les Leurres, puis les CT en dernier ; la poche « Trésors » s'y appelle « Exploration », dans le magasin seulement.
- Le Motisma de Uneon (Pokémon U479), niveau 25, est en vente à la Métropole Igone (31/12/2026) ; 10 000 PtdR, 50 000 pour la version chromatique, autant qu'on en veut par achat.
- Drops (onglets « Drops [IDZone] ») : objet obtenu après un combat gagné, selon la plage du dé. Sans « CT (diverses) », le dé a 309 faces en V1, 333 en V2, 113 en V3 et 117 en V4 ; les autres objets gardent leur nombre de faces (31/12/2026).
- Prix des CT (onglet « Prix (tmp) », indicatif) : 400 + Puissance × (Puissance − 30), plus cher si l'effet est positif, moins cher s'il est négatif (S28).
- Atelier (bricolage), hors combat, au Regroupement Chantier ou avec l'atelier portable (l'objet « Atelier Pokéball » du sac : un clic dessus ouvre l'atelier, sans menu « Utiliser… »). Les recettes sont cachées aux joueurs dont le sac n'a pas cet objet ; un meneur les voit toujours (31/12/2026). Recettes de l'onglet 🎁Objets (colonne G : « | » = ou, « + » = et, prioritaire, nombre = quantité) et liste de `a_coder.pdf` :

| Objet créé | Ingrédients |
|---|---|
| Potion | Baie Oran |
| Super Potion | Baie Oran + Baie Sitrus, ou Potion + Baie Sitrus |
| Hyper Potion | 4 Super Potion |
| Guérison | 3 Hyper Potion |
| Rappel | Guérison |
| Rappel Max | 2 Rappel |
| Repousse | Engrais |
| Miel | Baie Nanab (pas à l'atelier du Regroupement Chantier) |
| Poké Ball | Baie Fraive ou Baie Ceriz |
| Super Ball | Baie Sitrus ou Super Potion ou Épice bonus |
| Hyper Ball | Baie Prine ou Hyper Potion ou Rappel ou Super Bonbon |
| Faiblo Ball | Baie Nanab ou Repousse ou Petit Champignon |
| Soin Ball | Baie Oran ou Potion ou Miel |
| Filet Ball | Engrais ou Leurre |
| Chrono Ball | Lait Meumeu |
| Rapide Ball | Guérison ou Rappel Max |
| Leurre d'un type (le temps d'une partie de pêche) | Badge du type, non consommé, mais indisponible pour la Téracristallisation de ce combat |

**Tests**

- « Baie Oran | Potion + Baie Sitrus » se lit Baie Oran OU (Potion ET Baie Sitrus).
- Annuler le dernier achat rend l'objet au magasin et les PtdR au joueur.
- Un achat qui ferait passer le solde sous −5 000 PtdR est refusé.
- Une CT se revend à la moitié de son prix d'achat ; un objet fabriqué se revend à la valeur des objets réellement utilisés pour le fabriquer, sans dépasser le prix de l'objet, et il part du sac avant les autres.
- Un personnage en combat n'entre pas dans un magasin.
- Un joueur dont le sac n'a pas l'Atelier Pokéball ne lit pas les recettes ; un meneur les lit toujours.
- Un vol entre joueurs déplace l'objet et retire des PtdR au voleur.
- Le Miel n'apparaît pas dans les recettes de l'atelier du Regroupement Chantier.

<a id="s28-prix-ct"></a>
#### S28 — Prix des CT

**Suggestion** : 400 + P × (P − 30), arrondi à la cinquantaine, × 1,2 si l'effet est favorable au lanceur, × 0,8 s'il le dessert ; 1 000 PtdR pour une capacité de statut. **Réponse (25/12/2026) : Modifiée** : les prix déjà écrits dans le tableur font foi ; la formule ne sert qu'à compléter les CT sans prix.

<a id="s29-revente"></a>
#### S29 — Revente des trésors

**Suggestion** : un fossile revendu au musée ou un trésor végétal revendu au jardin rapporte 1,5 fois son prix ; ailleurs, le prix normal. **Réponse (25/12/2026) : Modifiée** : les prix déjà écrits dans le tableur font foi ; la règle du × 1,5 ne sert qu'à compléter les objets sans prix de revente. **Précisions (31/12/2026)** : le Musée paie 1,5 fois leur prix les fossiles, la Pépite, la Maxi Pépite, la Perle, l'Os Rare, la Grande Perle, le Morceau d'Étoile, la Perle Triple et le Morceau de Comète ; aucun jardin n'existe encore dans le site, donc rien de plus pour un trésor végétal. Une CT se revend à la moitié de son prix d'achat ; un objet fabriqué à l'atelier, au prix de ses ingrédients.

<a id="s30-journal-ptdr"></a>
#### S30 — Journal des PtdR

**Suggestion** : un registre où l'on ne fait qu'ajouter des lignes (gain ou perte, motif, auteur) ; le solde est la somme du registre. Annuler un achat écrit une ligne inverse, ce qui garde un historique lisible par le meneur. **Réponse (25/12/2026) : Validée.**

## 18. Images, illustrations et chromatiques

**Travail**

- Résolveur : source principale (les fichiers de `C:\Users\alank\Documents\Pokémon JDR`), puis URL Google Drive (source secondaire) ; dès qu'une image ne se charge pas depuis la source principale, toute la session bascule sur la source secondaire.
- Images à reprendre du poste ou du Drive et à référencer en base : badges, types, dresseurs, objets, personnages.
- Pokémon : illustration principale (lien de la colonne E), chromatique (lien « * » de la colonne C, et variantes « attaquant », « mâle », « femelle »), illustrations supplémentaires (colonne D).
- Chromatique : couleur et image différentes, petite animation d'étoiles de temps en temps sur l'illustration.
- Miroir selon le booléen Direction en combat.
- Après la V1 : outil de recoloration d'un chromatique par le joueur (S32).

**Tests**

- Une erreur sur la première image de la source principale bascule toutes les images suivantes sur Drive, sans nouvel essai sur la source principale pendant la session.
- L'animation d'étoiles ne s'affiche que sur les chromatiques.
- Un Pokémon dont l'illustration regarde vers la droite est mis en miroir quand il est placé à droite.

<a id="s31-source-images"></a>
#### S31 — Source principale accessible depuis le site

**Contrainte** : une page publiée sur GitHub Pages ne peut pas lire un dossier `C:\…` du poste. **Suggestion** : la source principale devient une copie des images publiée avec le site (synchronisée depuis tes fichiers par un script), et Drive reste la source secondaire. Si le volume est trop gros pour GitHub Pages, la source principale devient un petit serveur local lancé pendant les parties (question 11).

**Réponse (24/12/2026)** : **Google Drive seulement**. Il n'y a plus de source locale ni de copie publiée avec le site ; la bascule de session disparaît.

<a id="s32-recoloration"></a>
#### S32 — Recoloration des chromatiques (après la V1)

**Suggestion** : extraire la palette de l'illustration non chromatique (8 à 12 couleurs), proposer un sélecteur par couleur et un curseur global qui écrase les autres, avec un rendu immédiat ; l'illustration d'origine et la chromatique par défaut restent visibles en petit. Seule la palette est enregistrée, jamais une nouvelle image. **Réponse (25/12/2026) : Modifiée** : les deux méthodes, au choix du joueur : recoloration par palette, ou image chromatique importée depuis Google Drive.

## 19. Audio : musique et sons

**Travail**

- Le meneur ajoute une URL de vidéo ou de playlist YouTube et coche les zones concernées (individuellement, ou « toutes ») et les gameplays (exploration, combat, Capstick, mini-jeu).
- En entrant dans une zone ou un gameplay, une playlist gérée en local se lance en ordre aléatoire : d'abord les musiques de cette zone, puis les musiques multi-zones qui l'incluent ; arrivée au bout, elle recommence.
- Une table neuve part d'une liste de base, fournie par l'utilisateur par zone et par situation ; chaque meneur la modifie pour sa table (01/01/2027).
- Mode « musique libre » : le joueur choisit ses morceaux par URL ou par mots-clés.
- Un petit réglage de volume est disponible sur tous les écrans.

**Tests**

- Entrer en combat dans la Forêt Alizé joue d'abord les musiques « Forêt Alizé + combat ».
- La playlist recommence après le dernier morceau.
- Le volume choisi est conservé d'un écran à l'autre.

<a id="s33-youtube"></a>
#### S33 — Lecteur YouTube

**Suggestion** : lecteur officiel de YouTube (IFrame API), caché derrière un mini-lecteur aux couleurs du site. La recherche par mots-clés demande une clé d'API YouTube, qui ne doit pas être dans le navigateur (S9) : elle passe par une fonction Supabase ; en attendant, le mode libre n'accepte que des URL. **Réponse (25/12/2026) : Validée.**

## 20. Emploi du temps

**Travail**

- Chaque joueur indique quand il est disponible pour une partie, de manière récurrente (par exemple tous les jeudis soir) ou ponctuelle.
- Vue commune de la table : les créneaux où tout le monde est disponible.
- Date fixée, puis un joueur n'est plus disponible : le meneur est prévenu dans le site, avec les autres créneaux communs ; il garde la date ou en choisit une autre (01/01/2027).

**Tests**

- Une disponibilité récurrente apparaît chaque semaine ; une exception ponctuelle la remplace.
- Les fuseaux horaires des joueurs (France, Québec) sont convertis correctement.

<a id="s34-emploi-du-temps"></a>
#### S34 — Créneaux communs

**Suggestion** : stocker les récurrences au format iCalendar, afficher les créneaux communs en vert et permettre l'export `.ics` vers l'agenda de chacun. **Réponse (25/12/2026) : Validée.**
<!--/docx-->

---
