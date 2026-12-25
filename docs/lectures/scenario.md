# Lecture de `Scenario.docx` — ce qu'il faut en tirer pour le site

Lecture intégrale du document (713 paragraphes, texte extrait de `word/document.xml` vers `...\lecture\scenario.txt`). Comparaison avec `DOCUMENT_CODAGE.md` (table des matières, slices 1 à 38, annexes A, D, G, H, décisions du 24/12/2026).

Conventions du scénario à connaître pour l'import : un astérisque `*` après un nom signifie « forme de Uneon » (parfois `**`, `a a*`, `f*m*` : coquilles). Les blocs de statistiques sont écrits dans l'ordre **PV / Attaque / Attaque spé / Défense / Défense spé / Vitesse**, alors que `baseStats` de `pokedex.json` est dans l'ordre PV / Attaque / Défense / Attaque spé / Défense spé / Vitesse : ne pas les mélanger. J'ai recalculé 10 blocs avec la formule de l'annexe A.3 : 7 sont exacts ; écarts relevés au §3 (Sabelette, Blizzi, Zigzaton « enfants »).

---

## 1. Résumé du document

1. Notes au meneur : phobies des joueurs, liste des Pokémon de départ possibles (~400 formes, avec types de Uneon), choix de la forme régionale, histoire du Pokémon de départ, rivaux PNJ ou joueurs, message type à envoyer aux joueurs, faux champion d'arène secret.
2. Check-lists « Avant chaque partie » (matériel : dominos pour la pêche, lasers pour le Capstick) et « Après chaque partie » (mettre à jour sauvegarde, joueurs, Pokémon, emoji de badges).
3. **Prologue 1** (spectacle de magie, Cité Les Viseurs, niveaux 2 à 5) et **Prologue 2** (classe de neige, Commune Hiver et Mont Struosité, niveau 1), avec quêtes secondaires et PNJ à effectifs adaptatifs.
4. **Début de l'histoire** : version « adultes » et « enfants » (indication seulement, non reprise), mécaniques répétées (shiny, combats simultanés, attaque, ptdr, smartphone, K.O.).
5. **Bourg Saint Fines-Herbes** (V1) : une dizaine de lieux avec activités, PNJ, récompenses.
6. **Plaine Conscience** (R1) → **Coin Plante-au-feu** (V2, arène 1, Solal) → retour Plaine → **Forêt Alizé** (R2) → **Centre Ranger** (Capstick, titres de dresseur) → **Regroupement Chantier** (V3, arène 2, Dwayne/Charles, mine, atelier, musée, braquage Loupblanc) → **Mine de rien** (R3) → **Métropole Igone** (V4, concours, casino, Combat des Légendes).
7. Une longue liste de **titres de dresseur** (classes) avec condition et bonus.
8. Fin : le Combat des Légendes (Cynthia contre Athéna), l'attaque de Loupblanc/Hoopa, l'arrivée de Groudon et Kyogre, les portails de Hoopa, les Teams des jeux officiels, les apparitions massives.
9. Le document est inachevé : « Cité Les Viseurs, à ajouter plus tard », « décrivez le combat », équipe d'Athéna à choisir, Quizzes et Tour de Combat « à faire », Casino « à finir », football « à affiner / à définir ».

---

## 2. Exigences non couvertes (ou seulement partiellement) par DOCUMENT_CODAGE.md

Légende : **[Slice n]** ou **§n** = endroit de DOCUMENT_CODAGE où l'ajouter. « Couvert » = déjà dit, je ne le répète pas (voir fin de la partie 2).

### 2.1 Nature du contenu scénaristique

**A. Où met-on le texte du scénario ?**
- Citation : « Pensez bien à faire la distinction entre ce qu'il faut dire et montrer aux joueurs et ce qu'il vaut mieux garder pour soi. »
- Section : Slice 12 (« Campagne complète »), §10 (panneau du meneur).
- À ajouter : décider si le site contient des « fiches de scène » par lieu, lisibles par le meneur seul, avec un champ « à dire aux joueurs » et un champ « à garder secret ». Proposition : une table `scene_notes(zone_id, ordre, titre, texte_meneur, texte_joueurs)`, sans logique ; la distinction enfants/adultes n'est qu'une étiquette de texte facultative.

**B. Prologues comme modes de départ**
- Citation : « les Pokémon des protagonistes seront aussi au début au niveau 2 à 4 et ne devront pas dépasser le niveau 5 » (prologue 1) ; « tous les Pokémon sont au niveau 1, et seront niveau 2 pour le prologue 1 ou niveau 5 pour la campagne » (prologue 2) ; « les Pokémon sauvages au niveau 3 et non évolués seulement » ; « Pokéballs : seulement un Pokémon capturé chacun » ; prologue 2 : « ils n'ont pas de Pokéball vides ».
- Section : §14 (niveau de départ 1/2/5), Slice 12 (compléments).
- À ajouter : un « profil de scénario » par table (prologue 1, prologue 2, campagne) qui porte : niveau de départ, plafond de niveau facultatif (5 dans le prologue 1), niveau forcé des sauvages (3), « non évolués seulement », nombre de Pokéballs fournies, capture autorisée ou non, lieux jouables (Cité Les Viseurs, Commune Hiver + auberge + Mont Struosité).

**C. Distribution aux joueurs arrivés tard**
- Citation : « donnera à chaque protagoniste les objets … 5 Soin Balls, 2 Faiblo Ball, 2 Potions, 1 CT (selon le Pokémon de départ), 1 Repousse, 1 sac d'Engrais, 1 Épice Bonus, 2 Baies Oran, 2 Baie Nanab, 1 Baie Fraive et 1 Baie Ceriz … et 500 points de réputation ».
- Section : §14, §17 (PtdR de départ fixés par le meneur).
- À ajouter : un bouton meneur « kit de départ / kit de rattrapage » (liste d'objets + PtdR) appliqué à un personnage, sans passer par la visite du village. Données : `starter-kits.json`.

### 2.2 Zones, lieux et ordre

Le scénario donne l'enchaînement suivant (CODAGE §7 liste les zones mais pas leur ordre de jeu ni leurs lieux) :

| Ordre | Zone (ID §7) | Lieux et activités citées | Niveaux / remarques |
|---|---|---|---|
| Prologue 1 | Cité Les Viseurs (V8) | hôtel, centre Pokémon (infirmière Joëlle), hautes herbes, chapiteau (spectacle) | sauvages Nv3, joueurs Nv2-5 ; chapitre de la ville « à ajouter plus tard » |
| Prologue 2 | Commune Hiver (V9) : auberge de jeunesse (accueil, salon, chambres, cantine, douches, infirmerie, cour) ; Mont Struosité (D3) | 5 étapes de quête (bonnet, sac, sherpa, bonhommes de neige, grotte Macro Cosmos) | Pokémon Nv1 → 2 |
| 1 | Bourg Saint Fines-Herbes (V1) | Centre Pokémon (sans boutique), maison, hautes herbes, marché, parc, terrain de football, jardin public, bâtiment radio, école, maison de Rose, maison de Luther, points d'eau, sortie | Nv3 à 6 (Chacripan 6, Ceriflor 9) |
| 2 | Plaine Conscience (R1) | hautes herbes, rivières, sol meuble, terrier (œufs + Baie Nanab), croisement, dresseurs Sunnie et Owen | moitié nord ≈ Nv13 |
| 3 | Coin Plante-au-feu (V2) | regroupement de tentes (Perry, Kanye, Pinaco : cuisine, camping, Tente), marché (Ross, Hortense, Sapereau/Excavarenne), arène | arène : Nv11 |
| 4 | Forêt Alizé (R2) | hautes herbes, rivières, sol meuble, terrier, arbres (Restes), dresseurs Florence et Philippe | Pifeuil Nv18 |
| 5 | Centre Ranger de la forêt | entraînement, Capstick, classes de dresseur | Blizzi Nv25, Lilliterelle Nv17 |
| 6 | Regroupement Chantier (V3) | Centre Pokémon + boutique, entrepôts, usine à charbon + atelier, mine (mini-jeu), arène, musée (fossiles, boutique de pierres), laboratoire | Dwayne Nv22-24 |
| 7 | Mine de rien (R3) | mini-jeu de minage répétable, matériel minier, dresseurs Armin et Petra, infirmière Joëllie, horde, éboulement | Nv24-28 |
| 8 | Métropole Igone (V4) | hôtel, parc, golf, lieux touristiques, quizzes, Tour de Combat, Dôme de Concours, salles d'arcade/casino, Centre Pokémon + café (Crystal) | « Nv30 » |

À ajouter, par point :
- **Ordre et ouverture des zones** : `zones.json` (annexe G) doit porter `ordre_scenario`, `prérequis` (zone précédente, drapeau) et `lieux[]` (nom, type : centre, boutique, arène, mini-jeu, quête, hautes herbes, rivière, sol meuble, terrier). Section : §7, §8 (sous-vues de l'onglet 🪧Lieu), Slice 12.
- **Éléments de chaque zone** (citation : « Précisez qu'il y a aussi des hautes herbes, des rivières, du sol meuble et un terrier ») : le **terrier** n'existe pas dans la liste des éléments du §8 (Pokémon visibles, hautes herbes, points d'eau, sols meubles, objets au sol, obstacles). À ajouter : élément « terrier » (coquilles d'œuf Pokémon + 1 Baie Nanab, une fois).
- **Bourg Saint Fines-Herbes : pas de boutique** (couvert par Slice 5) mais **marché** avec « achats » contre PtdR et soins gratuits proposés par Ross et Hortense à Plante-au-feu : à ajouter à Slice 5 (le marchand propose de soigner si les Pokémon sont en mauvais état).
- **Heure de la journée liée aux actions** (citation : « selon le nombre d'actions qu'ils ont effectué dans le village, vous pourrez considérer qu'ils sont au crépuscule, la nuit, ou l'aube »). §8 dit que se déplacer fait passer un peu de temps ; ajouter un **compteur d'actions par séjour en ville** qui propose au meneur d'avancer l'horloge.
- **Heure de départ** : « Le jeu commence en début d'après-midi » (adultes) / « en fin d'après-midi » (enfants) ; prologue 1 « en plein après-midi ». À ajouter : heure de départ dans le profil de scénario.
- **Horloge et condition de rencontre** (citation : « choisir la valeur dans la case Condition du tableur ») : couvert (jour/nuit dans les lignes de rencontre).
- **Pokémon visibles plus forts que ceux des hautes herbes** (citation : « un peu plus forts que les Pokémon des hautes herbes ; en ville, ils n'attaquent pas ») : le §7 donne deux visibles par zone mais pas la règle de niveau ni l'inoffensivité en ville. À ajouter : niveau visible = niveau hautes herbes + marge (valeur par défaut à fixer) ; en ville (type de zone « V »), pas de combat déclenché ; sur routes/détours, il faut les éviter.
- **Panneaux indicateurs** (citation : « Un panneau indique … ») : texte de panneau par zone et par sortie dans les données de zone (voir contradiction sur les points cardinaux, §3).

### 2.3 Événements scriptés (à transformer en drapeaux et en scènes)

| # | Citation | Zone | À ajouter (drapeau / effet) |
|---|---|---|---|
| E1 | « des Poké Balls … libérant autant de Pokémon : un Zigzaton …, et s'il y a au moins trois protagonistes, un Zigzaton de Galar … quatre … cinq … six un Medhyèna » | Bourg (début) | Scène d'ouverture dont les adversaires dépendent du **nombre de joueurs** (jusqu'à 6) ; liste ordonnée d'équipes pour 1 à 6 joueurs. Slice 12 |
| E2 | « combats en 1v1 simultanés … Selon le résultat des combats, donnez des points de réputation » | Bourg | Combats 1v1 simultanés entre joueurs et PNJ (couvert §6 pour la simultanéité) ; barème de PtdR par combat. |
| E3 | « Chacripan … vol … +200 pts de réputation … +50 ptdr » ; adultes : Pâtachiot de Mimi puis Luther | Bourg (marché) | Quête avec récompenses chiffrées ; 1 « visible » + (joueurs − 1) Pokémon des hautes herbes ; perte de PtdR si on ne gère pas les Pokémon qui « mettent le bazar ». |
| E4 | « Melvin et Hermione … 1 Faiblo Ball à chaque joueur … potions en échange des baies » | Bourg (marché) | Quête de troc de baies avec Pokémon amateurs de baies qui tiennent des baies (Spoink, Tournicoton, Ceribou, Picassaut, Passerouge, Ceriflor Nv9). Objet tenu à la rencontre, drop = baie tenue. |
| E5 | « rencontre avec sa sœur (Mimi) … une Super Potion, un Rappel et la CT Retour … pour qu'ils les remettent à Luther » | Bourg | **Objets de mission** à remettre à un PNJ plus tard (flag `objets_pour_luther`). Et CT Retour : puissance = amitié Pokémon-dresseur choisie par le meneur. |
| E6 | « Sortie … les professeurs Cerise et Séko, et M. Framboisier croiseront les protagonistes » | Bourg | Événement de sortie (déclenchement libre du meneur). |
| E7 | « sol se paver de lumière arc-en-ciel … Ho-Oh … il vient de se faire capturer » | Plaine | Cinématique ; drapeau `ho_oh_capturé_hors_champ` (scénaristique, utile aux autres tables). Slice 12 |
| E8 | « Si le lancer donne Limonde, Croquine ou Ceriflor, … des baies sont visibles sous les arbres … attaque préemptive » | Plaine, Forêt | Couvert (objets au sol qui sont des Pokémon) ; **ajouter** : Ceribou, Balignon, Spododo, Trompignon, Gaulet pour la forêt, avec « baies / champignons / Pokéball selon l'apparence ». |
| E9 | « Sunnie et Owen … deux Pokémon chacun … prêteront des Pokémon … une baie chacun … Faux-Chage … 1 Filet Ball par joueur » | Plaine | **Pokémon prêtés par un PNJ** pour un combat (le joueur a moins de 2 Pokémon) ; Pokémon de PNJ qui **tiennent une baie** et la mangent en combat (pas de potion : « artificiel ») ; mise à 1 PV via Faux-Chage pour une capture guidée ; contact social. |
| E10 | « Le coin Plante-au-feu … Solal … faux champion » | Coin Plante-au-feu | Voir §2.5 (champion). |
| E11 | « Mammochon … endormi … poussé de l'entrée » ; « capturé » par la rivale ou Solal | Plaine / Forêt | Obstacle d'entrée de forêt qui change de forme selon le déroulement (drapeau `entrée_forêt_dégagée`). |
| E12 | « incendie … Rangers … Pifeuil Nv18 … Tengalice » | Forêt | Scène d'ouverture de la forêt : 1 combat Pifeuil (nombre = joueurs − 1, adultes) ; capture du Tengalice impossible tant qu'il est capstické. |
| E13 | « Si les joueurs … Capstick … sauver Luther » | Centre Ranger | **Branches de rivalité** : voir §2.8 « Amitié et branches ». |
| E14 | « Si Ponyta ou ses évolutions tombe K.O. d'une attaque de type Feu, … lignée de Maudipa » | Centre Ranger | Déclencheur d'évolution lié à un PNJ (couvert pour Ponyta en annexe H pour le joueur ; **à étendre aux Pokémon des PNJ**). |
| E15 | « Luther … Blizzi … le coup tapera dans son poignet … Gambex ninja plutôt que héros » | Centre Ranger | Un événement fixe la forme d'évolution future d'un Pokémon de PNJ (contourne la règle jour/nuit de H.2). |
| E16 | « mission Ranger facultative … Zorua (Zoroark de Uneon si assez haut niveau) qui prend leur apparence » | Forêt | Quête de retour avec Pokémon dépendant du niveau de l'équipe (niveau seuil non précisé). |
| E17 | « Luther gagne … Charles … badge Mineur … combat avec ses Pokémon blessés » | Chantier | Combat contre un PNJ dont les Pokémon commencent **avec des PV partiels** (« 40/61 », « 10/36 », « K.O. si un seul joueur affronte le rival »). Champ `pv_courants` dans l'équipe PNJ. |
| E18 | « Ulysse … prêter un Pokémon de type Feu … Griffe Rasoir chacun ou une pierre évolutive » | Chantier | **Pokémon laissé en dépôt chez un PNJ** (hors équipe, récupérable plus tard) ; récompense à la reprise. |
| E19 | « Crys … défi … Hyper Ball … il apparaîtra forcément » | Chantier / Métropole | Quête qui **force l'apparition** d'un Pokémon non capturé dans les zones qui le contiennent (§7 couvre « quêtes … apparition d'un Pokémon rare » en général ; à préciser). |
| E20 | Musée : carte « Je viendrai voler le Saphir Diancie ce soir. -Arslân Loupblanc », Tapatoès, Gambex ninja, Avada, Vase Scellé, Jenny | Chantier | **Scène nocturne** : nombre de Tapatoès = nombre de pierres évolutives possédées ; course-poursuite (moteur S44) ; drapeau `loupblanc_vase_volé` ; aucune capture du voleur. La slice 23 ne parle que du braquage ; ajouter la version « garde du musée ». |
| E21 | « un œuf de Pokémon * (un seul exemplaire pour tout le groupe …) qui éclora en Mucuscule de Sinnoh » | Chantier | Œuf scénaristique **unique par table**, propriétaire choisi plus tard (slice 19 : œufs entre groupes d'œufs, pas d'œuf-cadeau). |
| E22 | « Fossiles revitalisés … niveau 20 … Tyney : Fossile Oiseau Galvagon, Ayzen : Mâchoire Ptyranidur, Abby : Lance électrique » | Chantier | Table de récompenses par PNJ (voir mining) ; revitalisation à **niveau 20, non évolué** (la slice 15 donne « une demi-journée » mais pas le niveau). |
| E23 | « horde : de jour Rhinolove + 4 Chovsourir ; de nuit Migalos + 4 Mimigal » | Mine | **Rencontre de horde** (5 sauvages) déclenchée par un événement et dépendant du jour/nuit. §7 couvre les apparitions massives mais pas une horde scriptée. |
| E24 | « éboulement … capstickez des Pokémon … (Dolman, Mothracite, Grolem) … faire s'échapper (Mélo, Emiga…) » | Mine | Mission Capstick avec **liste de Pokémon attendus** par objectif (déplacer les rochers, libérer). |
| E25 | « Rose, endormie … Mammochon Nv42 … Raid … Évoli » | Mine | Combat de **raid** : le Mammochon n'attaque qu'un tour sur deux ; sinon 3 Pokémon en combat officiel. |
| E26 | « Tess … Ness … nombre aléatoire avec autant de Pokémon qu'il existe (1025) … relancez » | Métropole | Générateur d'équipe de PNJ **tirée dans tout le Pokédex officiel** en excluant légendaires/etc. (déjà : « relancez ») : ajouter un outil « équipe aléatoire cohérente » dans l'éditeur de rencontres. |
| E27 | Combat des Légendes, Loupblanc + Hoopa, Groudon et Kyogre, portails, Teams officielles | Métropole puis fin | Drapeaux de fin de partie : voir §2.9. |

### 2.4 PNJ

À ajouter : une bibliothèque de PNJ nommés, chacun avec `nom`, `rôle`, `zone`, `équipe` (voir JSON, §5), `contactable` (réseau social), `échange`, `récompense`, `quête`. Citations : « Pour choisir le Pokémon qu'elle aura à chaque combat en 1v1… », « Ils pourront proposer un combat selon les Pokémon qui leur sont attribués dans le tableur ».
- Section : §3 « Outils du meneur : bibliothèque de PNJ », Slice 10, §14 (« Le meneur peut aussi créer des fiches de PNJ »).
- Points qui manquent : (a) PNJ **dont l'équipe dépend du tableur** (Armin, Petra, Florence, Philippe) : tirage dans une liste du tableur selon une préférence (« Florence aime les plantes, Philippe les insectes ») ; (b) PNJ qui **rejoignent momentanément l'équipe** avec inventaire limité (couvert Slice 10) ; (c) **noms par défaut modifiables** : « Professeur Cerise et M. Framboisier (que le joueur pourra nommer comme il le souhaite) » ; (d) **parent d'un protagoniste** (père, nounou, adelphe de Rose) : lien de parenté entre PJ et PNJ ; (e) PNJ pouvant être joués par un joueur ponctuel (couvert §14, « joués par lui ou automatiquement »).

### 2.5 Champions d'arène et combats officiels

| Arène | Champion | Citation | À ajouter |
|---|---|---|---|
| Coin Plante-au-feu | Solal ; faux champion = joueur séparé ou rivale | « la rivale … 090-Kokiyas de rivière Nv10 … Pokémon d'emprunt [Nv11] parmi Tritonde, Ceribou, Germignon, Mystherbe, Sancoki Sud, Grainipiot femelle, Hypotrempe, Loupio de rivière … jusqu'à avoir au maximum deux Pokémon … le Badge Piment … CT Zénith, Danse Pluie et Vampigraine » | Combat à 2 Pokémon (1 si le challenger n'en a qu'un) ; liste de Pokémon d'emprunt ordonnée ; **Tritonde change de type après le premier tour** ; récompense **même en cas de défaite** (« même aux perdants ») ; le faux champion peut garder un Pokémon emprunté ; vrai équipe de Solal Nv ≈13 (Aquali, Phyllali, Méganium, Crapustule, Boumata, Fragilady). |
| Regroupement Chantier | Dwayne (Roche) et Charles (Acier) | « Chaque joueur peut choisir quel champion d'arène affronter. Une fois pour chaque combat, le champion pourra téracristalliser un Pokémon de son choix parmi ses 4 en type Roche, Sol ou Acier » ; « (À partir de ce champion, les protagonistes ne gagnent pas de badge s'ils perdent le combat …) » ; « équipe pour dresseur possédant deux badges (tous ses Pokémon seront niveau 38) » ; badges Fossile / Mineur ; CT Charge Os / Pisto-Poing | **Deux champions pour une arène**, au choix du challenger ; équipe de 4 + remplaçants (« variété » entre parenthèses) ; **Téra du champion** (un Pokémon, type parmi 3) ; **règle de badge** : pas de badge en cas de défaite à partir de la 2e arène (à la 1re, badge même aux perdants) ; **équipe par nombre de badges** (voir contradiction sur Nv38). |
| Métropole Igone | aucune arène en activité | « il n'y a pas d'arène en activité … un huitième champion … de l'autre côté de la forêt » | Marqueur « arène inactive » pour une ville. |
| Fin de jeu | tous | « les combats contre les champions d'arène ne se feront parfois plus dans les arènes … un événement important … combats officiels pour obtenir leur badge » | Le meneur doit pouvoir **attribuer un badge hors arène** après un combat officiel (la fiche §14 relie le badge au champion). |

- Section : Slice 12 (« Arènes : le champion adapte son équipe au nombre de badges »), Slice 36 pour la gestion d'arène, §6 (combats officiels).
- Données : `gyms.json` (voir §5). Seules 2 des 8 arènes sont détaillées ; **les 6 autres arènes, leurs champions et l'équipe « n badges » sont absents du scénario**.

### 2.6 Mini-jeux

- **Pêche (tutoriel avec Sherman)** — « obtention Canne à pêche + 1 leurre de pêche d'un type aléatoire après le mini-jeu … Un Leurre est réutilisable à l'infini » ; « les pêcheurs pourront attaquer en premier ». §Slice 7 : ajouter **le tutoriel obligatoire** (le PNJ y incite avant la sortie du village) et le leurre de type aléatoire permanent (voir contradiction).
- **Minage** — « Pioche = petit coup mais taux de coup critique élevé (d5, mais si le résultat est 5, ça fait une puissance de 10) ; Marteau = gros coup (d10 + 15 dégâts) … il faudra leur décrire à quel point la roche est fracturée » ; « 9-10 PV = objet Charbambin (d4) ; 11-20 fossile (d15) ; 21-50 pierre évolutive (d18) ; 51-100 valeur ; 0 ou moins Poussière d'Étoile » ; « les ressources de la mine sont limitées ; il n'y aura pas besoin de le refaire » pour le musée. Section : Slice 15, S39. Ajouter : PV initiaux du mur (non précisés), dés des coups, **description textuelle de l'état de la roche**, tables d'objets par plage avec dés internes (d4, d15, d18), limitation « ressources limitées » (au lieu de « une fois par jour »).
- **Football 2v2** — règle complète : « sa statistique de vitesse + lancer de dé 20 supérieur au même lancer du défenseur … il lance une attaque puis y ajoute sa statistique d'attaque … puis un dé 50, qui doit être supérieur au lancer du gardien (une de ses capacités + défense + dé 50) … 2 buts … PtdR aux gagnants, expérience pour tous ; maximum un niveau par jour ». Section : Slice 16, S40. À ajouter : ces règles comme **mode « manuel / table »** de référence (la proposition S40, grille avec décision toutes les 5 s, est un autre jeu).
- **Parc** — « les héros pourront sortir leurs Pokémon pour jouer … ce qui fera monter de niveau les Pokémon (faisable une seule fois) … cache-cache … Pâtachiot trouve des Petits champignons » : mini-activité à une seule fois, introduit la notion de Pokémon pisteur. Slice 12.
- **Capstick** (mini-jeu laser/lampe torche, ou cartes) — couvert Slice 3 ; le scénario ajoute : le jeu se joue au laser sur excalidraw.com en ligne (la décision provisoire dit « sans mode laser ni lampe torche », ce qui concerne le prototype, pas ces règles).
- **Quête « classe de neige » (prologue 2)** — enquête à indices (observation, Pokédex, odeur, bruit) avec règles d'aide des Pokémon (pisteur, grimpeur, nageur, nauséabond, bruyant, réchauffant). Aucune slice ne couvre ce type de **quête à capacités de Pokémon** ; proposer : étiquettes de capacité (`pisteur`, `grimpant`, `nageur`, `réchauffant`, `nauséabond`, `bruyant`) dans les données Pokédex (colonne K « milieu » est insuffisante).
- **Concours, casino, quiz, Tour de combat, football, football** — couvert (slices 11, 20, 21, 22). Détails scénario non repris dans les slices : performance du juge (« Ingrid 7+9, Béatrice 7+4, Paula 4+5, Rose 8+7 » : déjà repris), table de paris de course de Poké (« stat de vitesse + stat d'attaque/spé + lancer de dé ») dans le casino, « jeu vidéo Hexadron et mécha », « Zino, croupière ».

### 2.7 Objets et récompenses

À ajouter à `src/data/rewards.json` (ou dans les données de lieux) :
- Bourg : 5 Soin Balls (infirmière Joëlle, 1re visite) ; maison : 2 Faiblo Ball, 2 Potions, 1 CT selon le Pokémon de départ, 1 Repousse ; jardin public : 1 sac d'Engrais, 1 Épice Bonus, 2 Baies Oran, 2 Baies Nanab, 1 Baie Fraive par joueur, 1 Baie Ceriz par joueur ; radio : +300 ptdr, Miel + Baie Nanab ; école : +100 ptdr ; Chacripan : +200 et +50 ptdr ; maison de Luther : Super Potion, Rappel, CT Retour.
- Plaine : CT Faux-Chage (libre), 1 Filet Ball par joueur ; terrier : coquilles + Baie Nanab.
- Coin Plante-au-feu : Badge Piment, CT Zénith, Danse Pluie, Vampigraine ; Hyper Ball ; Tente (Perry) ; échanges Sapereau/Excavarenne (déjà Slice 14).
- Forêt : Restes pour chaque joueur au plus grand arbre ; bocal de Miel (Rangers) ; Capstick (Ranger) ; Leurre/Miel.
- Chantier : Griffe Rasoir (une par joueur, sinon une pierre évolutive) ; Bracelet Téracristal ; badges Fossile/Mineur ; CT Charge Os / Pisto-Poing ; objets minés remis par le musée ; œuf ; fossiles revitalisés.
- Prologues : CT Ruse (magicien), Pierre Foudre (infirmière, prologue 1) ; baies Oran/Prine (sac blanc, prologue 2).
- Section : §17 (drops, magasins), Slice 12. Il manque **la notion de récompense unique par lieu et par personnage** (une seule fois, par joueur ou pour le groupe).

### 2.8 Mécaniques

- **Amitié et branches de rivalité** — « deux évolutions possibles … rival : voie solitaire / voie de rédemption ; rivale : dresseuse / artiste » ; « Luther … deviendra Ranger ou non » ; « Rose … donne son Évoli aux joueurs si on l'encourage à devenir artiste, sinon elle le fait évoluer pour avoir un avantage de type ». Slice 10 dit « chaque rival a deux voies » sans conditions. À ajouter : `rival_voie` par table, actions du meneur qui font avancer une jauge, conséquences (équipe du rival, Pokémon donné, présence au combat final).
- **Classes (titres) supplémentaires** — la liste du scénario contient ~60 titres (Slice 12 n'en cite qu'une trentaine). Absents ou différents : Partenaire (???), Artiste (???), Médium, Saltimbanque, Pokéfan, Héritier de la Méga-Évolution, Téra-Cristaliseur, Pillard, Policier, Prof, Surfer, Mineur, **titres par type** (Exorciste Spectre, Karatéka Combat, Kinésiste Psy, Loubard Ténèbres, Marin Eau, Mécano Acier, Ornithologue Vol, Pokémaniac Normal, Savant Fou Poison, Scout Insecte, Crache-Feu Feu, Électricien, Skieur Glace, Aromathérapeute Plante, Dracologue Dragon, Ruinophile Roche, Montagnard Sol, Sage Fée), Kimono, Touriste, Maudit. Condition générique : « Posséder une majorité de Pokémon de ce type (au moins deux) ». Section : §14, Slice 12, `titles.json`.
- **Une seule classe à la fois, changeable** — « on ne peut avoir qu'une seule classe » ; condition « choisie selon le jugement du maître du jeu ». §14 : ajouter l'unicité et le changement manuel.
- **Évolution bloquée avant le Capstick** — « il faudra attendre d'avoir le Capstick pour débloquer cette mécanique » ; de même « Appel à l'aide » et numérisation. §15 : ajouter un **drapeau `capstick_obtenu`** qui bloque l'évolution, les captures légendaires (« il faudra débloquer la capstick à plusieurs, mais ne le dites pas ») et l'appel à l'aide.
- **Évolutions hors annexe H** : « CT Retour (qui permettra au Briochien de Luther d'évoluer en Panteckel) » (évolution par amitié) ; « Terracool évolue grâce à une Peau Métal » ; « Tapatoès : en contact de Pierre Plante, Eau ou Feu, n'évolue pas mais obtient un type élémentaire supplémentaire » ; Pichu + Pierre Foudre (prologue 1) ; « Prismillon de Uneon ». Annexe H : compléter avec amitié (Briochien) et l'effet « ajoute un type » (Tapatoès).
- **Capacité Retour / amitié Pokémon-dresseur** — non modélisée ; proposer un champ `amitié` (0-255 ou 3 niveaux) tenu par le meneur.
- **Météo à probabilité modifiée** — « davantage de probabilité de Zénith ou Pluie puis rien puis Grêle ou Tempête de sable » ; « débuter les combats par la météo correspondante ». §7 / §6 : ajouter une **météo de départ de combat tirée selon une table de probabilités propre à la zone**, modifiable par un événement (podcast radio).
- **Pokémon choisi pour le suiveur** — « un bon dresseur pourra envoyer au combat, comme premier Pokémon, un Pokémon ayant un avantage de type sur celui sorti de la Pokéball » ; couvert (attaque préemptive vise le suiveur).
- **K.O. de toute l'équipe avant le Capstick** — « demi-tour sur une route … appeler des secours (Police, Infirmières, Rangers) … ne leur précisez pas » ; §6 : ajouter l'action meneur « secours », indépendante du Capstick.
- **Dés et seuils** — « d1000 : 777 ; bouton étoile en C1 ; `*`, `s`, `sh`, `shiny` ou vide = d1000 ; d20 ou d100 ; 1 et 500 avec Charme Chroma » : couvert (§7, §14, Q1).
- **Soins** — « Centre Pokémon : soigner gratuitement » (prologue 1) vs « sans perte de PtdR » (couvert).
- **Carte du smartphone** — « Carte de la ville menant à l'onglet contenant les lieux de la ville et du magasin ; carte de la région sur le mot Habitat » : couvert §9.
- **Mimi, personnage à santé fragile** (absente de l'école) : aucun code.
- **Pokémon prêtés au faux champion** : « jusqu'à deux Pokémon pour le combat, et de tirer parti de Zénith et Danse Pluie » : le meneur peut proposer secrètement à un joueur ; **à ajouter** : un « rôle secret » donné à un joueur par le meneur avec une consigne visible de lui seul (champion d'arène factice), donc un message privé du meneur vers un joueur (le §3 « communication » dit : journal uniquement, sans messagerie ; une **consigne privée** reste à décider).

### 2.9 Conditions de déblocage et drapeaux de scénario

Compléter la liste de la Slice 12 par les drapeaux que le scénario suppose (nom proposé) :

| Drapeau | Effet cité |
|---|---|
| `forêt_dégagée` | Le Mammochon/Tengalice ne bloque plus l'entrée de la Forêt Alizé |
| `capstick_obtenu` (+ niveau d'amélioration) | Évolution, appel à l'aide, numérisation, légendaires capturables |
| `capstick_gagné_par_luther` | Luther devient Ranger ou non |
| `badge_piment`, `badge_fossile`, `badge_mineur` | Téracristallisation, carte, Chantier |
| `bracelet_téracristal` | Tera disponible (à la sortie de l'usine) |
| `loupblanc_vase_volé` | Hammond affolé ; avancement de la Team |
| `éthernatos_blessé` / `combat_des_légendes_vu` | Retour de Hoopa, portails |
| `hoopa_déchaîné` | Active les apparitions massives (couvert) |
| `groudon_kyogre_arrivés` | « ville de l'arène 3 » (l'identifiant de cette ville n'est pas donné) |
| `portails_hoopa` | Apparition des Teams Galaxie, Flare, Magma ; Palkia et Dialga à protéger |
| `foulard_team_skull` | « pouvoir entrer dans la section Rocket du Casino si on porte le foulard de la Team Skull qu'on obtient plus tard » |
| `mewtwo_postgame` | « (post game : Mewtwo) » |
| `quête_secondaire_chorale_finie` | Prologue 2 : déclenche automatiquement la suite et plus d'aides |

Ajouter aussi : **arrêt des combats d'arène standard après la Combat des Légendes** (les champions proposent des combats officiels ad hoc).

### 2.10 Préparation et suivi de la table

- « demander aux joueurs s'ils ont des phobies (animaux, clown, faucheuse, squelette) » : couvert §13, S23 ; le scénario donne les **catégories par défaut** : animaux, clown, faucheuse, squelette (à reprendre comme première liste d'étiquettes).
- « Après chaque partie : mettre à jour les infos sur discord (sauvegarde partie + joueur & poké + emoji badges) » : couvert par la sauvegarde de table ; le **récapitulatif Discord** (texte copiable avec emojis de badges) est nouveau : bouton « Copier le résumé de séance » (§10 ou §13).
- « Quelle heure pensent-ils jouer jusqu'à ? » (rappel d'ouverture de séance) : fonction d'agenda (§20) ; facultatif.
- « Message type à envoyer aux joueurs » avec cases 🔲 / ☑️ / ✅ (fiche, protagoniste ou PNJ ou MJ, Pokémon de départ, nom et âge, histoire, shiny, illustration) : correspond au **suivi de complétion de la fiche** de §14 (couvert pour l'écran bloquant, mais pas l'état « partiellement réalisé » ni les choix « PNJ / protagoniste / MJ »). À ajouter : rôle choisi (protagoniste, PNJ, MJ, ponctuel).
- « Pokémon de départ : le meneur choisit les attaques et niveaux à l'avance » : §14 couvre la génération ; ajouter un **aperçu meneur** du Pokémon de départ avant le début.

### Déjà couvert (non répété ci-dessus)

Shiny 777 et Charme Chroma, hautes herbes (1 Pokémon par joueur), 2 Pokémon visibles, combats simultanés, formule de capture et seuil 90, formule de dégâts, ptdr (gains et pertes), Centre Pokémon, bricolage et ses 17 recettes (la liste du scénario est identique à celle du §17), camping et Épice bonus, plantation, Capstick et ses améliorations, évolution déclenchée par le joueur, K.O. de toute l'équipe, troc Sapereau/Excavarenne, Téracristallisation, revitalisation des fossiles, concours (rivales, juges, récompenses), apparitions massives (règles), Centre Ranger (missions, œufs), échanges avec Crystal, smartphone (8 applications), ellipse, Pokémon suiveur, obéissance (X × 11), classes de dresseur (principe).

---

## 3. Contradictions avec DOCUMENT_CODAGE.md (et internes au scénario)

1. **Jet de précision, sens du seuil.**
   - Scénario prologue 1 / enfants : « si en dessous de la précision, l'attaque ne touche pas ». Scénario adultes : « si au-dessus de la précision, l'attaque ne touche pas ».
   - CODAGE §6 « Règle de référence » : « sous la précision de la capacité, l'attaque rate ». Le sens « sous = rate » est illogique (une précision de 90 ratée sous 90) : probablement une coquille reprise du scénario.
   - À trancher : toucher si jet ≤ précision (d20 : précision en % convertie ; d100 : directement).
2. **Coup critique.**
   - Scénario : « Si 20 /d20, coup critique » (prologue 1, enfants) ; « Si 1/d20 ou 5/d100, coup critique » (adultes).
   - CODAGE §6 : « Critique à 1/20 » (liste V1) **et** « Coup critique : 20 sur le d20 » (règle de référence), donc incohérent aussi. Annexe A.6 : seul le multiplicateur ×1,5 est fixé.
3. **Minage : deux mécaniques.** Scénario : PV de roche, dés (pioche d5, marteau d10+15), objets par plage de PV restants ; CODAGE S39 : grille 13 × 10 avec couches et jauge de stabilité. Q8 a validé « rareté selon les PV restants du mur » : S39 ne décrit pas de PV. Aussi : « Porygon, Porygon2 » (sans mention de chromatique) dans le scénario contre « Porygon ou Porygon2 chromatique » dans la Slice 15 ; plage « 9-10 » dans le scénario contre « 2 à 10 » (Q8 : validé) ; « une fois par jour de jeu » (Slice 15) contre « après un certain intervalle de temps » et « ressources limitées » (scénario).
4. **Football.** Scénario : jets (vitesse + d20 ; attaque + d50 contre capacité + défense + d50 ; 2 buts ; une montée de niveau par jour) ; CODAGE S40 : grille toutes les 5 secondes. Et « jusqu'à 4 Pokémon » (2 contre 2) : scénario cohérent avec Slice 16.
5. **Plafond de niveau.** Décision du 24/12 : « Plafond : aucun ». Scénario prologue 1 : « ne devront pas dépasser le niveau 5 ». À traiter comme **plafond facultatif par scénario**, pas comme règle générale.
6. **Leurre de pêche.** Scénario : « un Leurre est réutilisable à l'infini » (donné par Sherman). CODAGE §17 : « Leurre … Badge du type, non consommé » = **Leurre temporaire** le temps d'une partie de pêche. Deux objets différents ? (question 6).
7. **Niveaux des champions.** Scénario Chantier : champion à 1 badge : Nv22-24 ; « équipe pour dresseur possédant deux badges (tous ses Pokémon seront niveau 38) ». Écart de 14 niveaux entre 1 et 2 badges, incohérent avec la règle d'obéissance « X × 11 » (22 pour 2 badges) et avec les autres niveaux du scénario (Rose Nv25 à la Mine, boss de la Mine Nv28). Probablement une coquille (28 ? 26 ?).
8. **Stats incohérentes** (script de vérification avec A.3) :
   - Zigzaton Nv3 : PV 18 (adultes) contre PV 16 (enfants) : la formule donne 18.
   - Sabelette de Uneon Nv24 : 71/52/17/58/24/30 contre Pokédex 71/52/…(Déf 60, Atq spé 11, Déf spé 26) : écart sur trois statistiques (deux fois dans le scénario : Dwayne et golfeur).
   - Blizzi Nv25 : PV 80 contre 79.
   - Pâtachiot, Pijako, Chacripan, Terracool, Mammochon, Migalos, Ponyta : exacts.
9. **Points cardinaux de la Plaine Conscience.** Premier panneau : « au nord se trouve le Coin Plante-au-feu, et à l'est la Forêt Alizé » ; second : « Est : Coin Plante-au-feu. Nord : Forêt Alizé. Sud : Bourg ». « En allant à l'est … l'entrée de la forêt bloquée … Ils devront donc aller au nord » suppose une forêt à l'est. Les deux panneaux se contredisent ; à corriger avant de dessiner la carte (§8, S18).
10. **Prologues et zones.** Prologue 1 se joue à la Cité Les Viseurs (V8) et le prologue 2 à la Commune Hiver (V9) / Mont Struosité (D3), mais Slice 12 pose des drapeaux « Cité Les Viseurs atteinte » pour la campagne. Un prologue ne doit pas poser ces drapeaux de campagne.
11. **Liste des titres.** Scénario : Saltimbanque ; CODAGE Slice 12 : Arlequin, Dénicheur (qui ne figurent pas dans le scénario). « Téra-Cristaliseur (utilise souvent la Méga-Évolution) » : la condition est probablement « Téracristallisation » (copier-coller).
12. **Noms de PNJ incohérents dans le scénario** (à normaliser avant l'import) : infirmière Joëlle / Noëlle (prologue 2) / Joëllie (mine) ; Régina / Regina ; Rangers Robert et Véronique puis « Véronique et Roger » ; Crystal / Crys ; Forêt Alizé / Alizée ; « Professeure Érable » (prologue 2) alors que le Professeur Cerise est l'enseignant principal ; Cerise est tantôt professeur, tantôt assistante (prologue 2) ; « Kyogre et Groudon … ville de l'arène 3 » (aucune arène numéro 3 n'est décrite).
13. **Plantation, arbres partagés.** Aucun conflit direct.
14. **Capstick sur table.** Scénario : Capstick = laser ou lampe torche (excalidraw) ; décision provisoire du CODAGE : « sans mode laser ni lampe torche » (pour le prototype). Pas de contradiction réelle, mais le scénario suppose le mode physique pour les parties sans site.

---

## 4. Questions à poser au propriétaire (avec une réponse par défaut)

1. **Les textes de scène du scénario doivent-ils être dans le site ?** Défaut : oui, en « notes de scène » par zone visibles du seul meneur, sans logique ; les statistiques et récompenses sont des données à part.
2. **Précision et critique** : toucher si jet ≤ précision ; critique sur 20 au d20 (ou ≥ 96 au d100, soit 5 %). Défaut : oui (corriger la coquille du CODAGE).
3. **Niveau de champion à 2 badges** : 38 est-il voulu ? Défaut : non, remplacer par 28 (à confirmer).
4. **Les 8 arènes** : villes, champions, types, badges, CT et équipes par nombre de badges. Défaut : ne coder que Plante-au-feu et Chantier, laisser le reste en fiches vides à remplir par le meneur.
5. **Règle de badge** (« à partir de ce champion, pas de badge si on perd ») : à partir de la 2e arène, pas de badge en cas de défaite ; le meneur peut donner le badge manuellement. Défaut : oui.
6. **Leurre** : le leurre de Sherman est-il permanent et séparé du leurre « de badge » temporaire ? Défaut : oui, deux objets (`Leurre de type` permanent donné par Sherman ; `Leurre temporaire` fabriqué avec un badge).
7. **Minage** : PV initiaux du mur et choix de la mécanique (dés du scénario ou grille S39) ? Défaut : jeu à PV (par exemple 100) avec pioche d5 (×2 sur 5) et marteau d10 + 15, grille S39 comme présentation ; plage 2-10 pour les objets de Charbambin ; Porygon non chromatique ; limite 1 minage par jour de jeu.
8. **Football** : jets du scénario ou S40 ? Défaut : jets du scénario en mode « manuel » ; S40 reste l'option du site.
9. **Plafond de niveau en prologue** (5) : règle facultative activée par le profil de scénario ? Défaut : oui.
10. **Points cardinaux de la Plaine** : qui est à l'est (forêt ou Plante-au-feu) ? Défaut : Nord = Coin Plante-au-feu, Est = Forêt Alizé (premier panneau, cohérent avec « le chemin mène vers l'est »).
11. **Arène « 3 »** (Groudon et Kyogre) : quelle ville ? Défaut : Côte Eau (V5), l'ordre de §7.
12. **Noms de PNJ** : fixer Joëlle, Régina, Robert, Véronique, Crystal, Cerise (professeure), Érable (prologue 2), Forêt Alizé. Défaut : forme la plus fréquente ; « Professeure Érable » du prologue 2 devient Professeur Cerise.
13. **Pokémon prêtés et déposés** (Sunnie, Owen, usine d'Ulysse) : mécanique « prêt » avec date de retour. Défaut : oui, deux états (`prêté par un PNJ`, `déposé chez un PNJ`), réglés par le meneur.
14. **Évolution par amitié (Briochien) et Tapatoès** : modélisation ? Défaut : champ d'amitié tenu par le meneur ; Tapatoès : l'objet ajoute un type (dans `specialEvolutions.json`, `effet: ajoute_type`).
15. **Capacités des Pokémon pour la quête du prologue 2** (pisteur, grimpant, nageur…) : étiquettes à saisir à la main ? Défaut : étiquettes dans une table `capacités_terrain` renseignée pour les Pokémon cités dans le scénario, éditable par le meneur.
16. **Consigne secrète à un joueur** (faux champion) : message privé du meneur vers un joueur ? Défaut : oui, une « note privée du meneur » visible du seul joueur ciblé (pas de messagerie).
17. **Noms par défaut modifiables** (Professeur Cerise, M. Framboisier) : paramétrables par table ? Défaut : oui, deux champs dans les paramètres de table.
18. **Titres de dresseur** : intégrer les ~60 titres, dont les titres par type, et la règle « une seule classe » ? Défaut : oui ; les titres « ??? » restent désactivés.
19. **Équipe d'Athéna** (note de travail du scénario avec 20 propositions) : à compléter par le propriétaire. Défaut : laisser vide, non codée.
20. **Quizzes, Tour de Combat, Casino** (« à faire », « à finir ») : rien de plus que les slices 20 à 22. Défaut : oui.
21. **Évolution avant Capstick** : bloquer l'évolution tant que le Capstick n'est pas obtenu ? Défaut : oui, drapeau de table que le meneur peut forcer.
22. **Pokémon de Uneon formes spéciales du scénario** (Zigzaton empoisonné, Gloupti glacé, Fantominus glacé/enflammé/électrifié, Doudouvet, Cryptidaim, Panfaon, Shinobscur…) : certains ne sont pas dans `pokedex.json` ? Défaut : vérifier à l'import et lister les absents (rapport d'import S8).

---

## 5. Données à extraire en fichiers JSON

Format commun : tout nom de Pokémon est relié à un `pokedexId` (ex. `U948`) ; un astérisque devient `forme: "uneon"`.

| Fichier proposé | Champs |
|---|---|
| `src/data/scenario/zones-scenario.json` | `zoneId` (V1…), `nom`, `ordreScenario`, `prérequis[]`, `heureArrivée`, `lieux[]` (`id`, `nom`, `type`, `activités[]`), `éléments[]` (`hautesHerbes`, `rivière`, `solMeuble`, `terrier`), `panneaux[]`, `niveauHerbes`, `niveauVisibles`, `sorties[]` (`vers`, `direction`) |
| `src/data/scenario/scene-notes.json` | `id`, `zoneId`, `lieuId`, `titre`, `déclencheur`, `texteMeneur`, `texteJoueurs`, `secret` (booléen), `variante` (étiquette facultative), `drapeauxPosés[]`, `récompenses[]` |
| `src/data/scenario/flags.json` | `id`, `description`, `posePar` (scène), `débloque[]` (zone, mécanique, évolution) |
| `src/data/scenario/npcs.json` | `id`, `nom`, `nomParDéfaut`, `rôle`, `zoneId`, `contactable`, `échange`, `prêtePokémon`, `quêtes[]`, `lienFamilial` |
| `src/data/scenario/npc-teams.json` | `npcId`, `contexte` (arène, rival, route…), `badgesRequis`, `pokémon[]`: `pokedexId`, `forme`, `niveau`, `types`, `pvCourants`, `stats` (PV, Atq, AtqSpé, Déf, DéfSpé, Vit ; **ordre du scénario**), `statsSousMétéo` (Ceriflor Zénith), `capacités[]`, `objetTenu`, `remarque` (ex. « K.O. si un seul joueur ») |
| `src/data/scenario/gyms.json` | `ville`, `champions[]`: `nom`, `typeSpécialité`, `badge`, `ct[]`, `téraTypes[]`, `équipes[]` (par `badges`, `nbPokémon`, `pokémon[]` titulaires et remplaçants), `règleBadgeSiDéfaite`, `fauxChampion` (jouable par joueur ou rivale), `pokémonEmprunt[]` (ordre « du plus logique au moins logique ») |
| `src/data/scenario/loans.json` | `donneur`, `contexte`, `pokémon[]`, `niveau`, `conditionRestitution`, `peutGarder` |
| `src/data/scenario/rewards.json` | `lieuId`, `personnage`, `objet`, `quantité`, `ptdr`, `unique` (par joueur ou par table), `condition` |
| `src/data/scenario/starter-kits.json` | `profil` (rattrapage, départ), `objets[]`, `ptdr`, `ct` (selon le Pokémon de départ) |
| `src/data/starters.json` (annexe G, à compléter) | `pokedexId`, `forme`, `sexe` (`mâle`, `femelle`, `les deux`), `types`, `variante` (jour/nuit, mer/rivière…), `note` (« bien/mal ressuscité », « après minuit ») ; **exclusions** : évolués, légendaires, fabuleux, paradoxes, Ultra-Chimères, Type:0, Métamorph de Uneon |
| `src/data/mining.json` (annexe G, à compléter) | `plageMin`, `plageMax`, `catégorie`, `dé` (d4, d15, d18), `objets[]`, `pokémon[]` (Porygon, Porygon2), `coupPioche` (d5, 10 sur 5), `coupMarteau` (d10 + 15) |
| `src/data/trainer-titles.json` (= `titles.json` de l'annexe G) | `id`, `nom`, `condition`, `conditionType` (jugement du meneur, majorité de type ≥ 2, nombre de badges = 8), `effet` (bonus), `typeAssocié`, `défini` (faux pour « ??? ») |
| `src/data/scenario/hordes.json` | `zoneId`, `déclencheur`, `jour[]`, `nuit[]` (espèce, niveau, effectif) |
| `src/data/scenario/weather-bias.json` | `zoneId`, `poids` (Zénith, Pluie, Rien, Grêle, Tempête de sable), `source` (podcast) |
| `src/data/scenario/berry-trade.json` (Slice 14) | `pnj` (Sapereau/Excavarenne), `demande`, `offre[]`, `exclusifExcavarenne[]` |
| `src/data/scenario/fixtures-stats.json` | blocs de statistiques du scénario servant de **tests** à la formule d'A.3 (à écarter : Zigzaton « enfants », Sabelette, Blizzi) |
| `src/data/scenario/special-evolutions-additions.json` | `Briochien` (amitié, CT Retour → Panteckel), `Terracool` (Peau Métal), `Tapatoès` (pierre → ajoute un type), `Pichu` (Pierre Foudre), `Lilliterelle de Luther` (forcé « ninja ») |
| `src/data/scenario/pnj-names.json` | `défaut`, `remplaçable` (Cerise, Framboisier) |

Ordre d'import conseillé : 1) `zones-scenario`, 2) `npcs` + `npc-teams` + `gyms`, 3) `rewards` + `starter-kits`, 4) `flags` + `scene-notes`, 5) `hordes`, `weather-bias`, `loans`.

---

*Rien n'a été modifié dans le dépôt `PokemonUneonSite`. Le dossier de décompression est `(dossier temporaire de lecture)\scenario\`, le texte extrait `...\lecture\scenario.txt`.*
