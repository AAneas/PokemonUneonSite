# Lecture des deux prototypes : Capture Styler et mini-jeu de pêche

Fichiers lus en entier (aucun exécuté, aucun modifié) :

- `capture-styler-autonome.html` (682 lignes, ~88 Ko) ;
- `Styler_index.html` : **identique** octet pour octet, sauf le retour à la ligne final. Une seule version à reprendre ;
- `public/peche-minijeu.html` (879 lignes, ~80 Ko) ; `dist/peche-minijeu.html` en est une copie identique (sortie du build).

Les références « L. n » sont des numéros de ligne du fichier concerné.

---

# PARTIE A. Capture Styler (`capture-styler-autonome.html`)

## A1. Ce que voient et font les joueurs

### Écran d'accueil (L. 50-59)

- Champs : prénom (16 car. max, défaut « Joueur »), code de lobby (8 car. A-Z0-9 ; vide = « partie générale »), 10 pastilles de couleur (`COLS`, L. 98) plus un sélecteur libre.
- Trois boutons : « Rejoindre comme joueur », « Meneur : partie générale », « Meneur : lobby privé ».
- Le code peut venir de l'adresse (`#CODE`, L. 658). Le meneur obtient un lien à copier.
- Si une partie de meneur a été sauvegardée il y a moins de 12 h, un bouton « Reprendre ma partie » apparaît (L. 673-674).

### Rôle joueur (`role="p"`)

1. Il se connecte au meneur (PeerJS). Il voit le terrain (canvas 1000x625 px, adapté à l'écran), la barre de progression « boucles x / besoin », sa barre d'énergie, la liste des joueurs (point de couleur, boucles, énergie).
2. Il appuie sur le canvas et **trace un trait continu** (souris ou doigt). Un point est ajouté quand le pointeur a bougé d'au moins 8 px ; le trait garde au plus `MAXP` = 168 points, les plus anciens disparaissant.
3. Pour **réussir une boucle**, il doit refermer son trait autour du Pokémon, sans toucher le Pokémon, un obstacle ou une attaque.
4. Le trait est coupé s'il touche : le Pokémon (masque de l'image, sinon un cercle de 0,26 x taille), un obstacle bloquant, ou une zone d'attaque rouge en expansion. Le coût est **1 énergie** par coupure. À 0 énergie, il ne peut plus tracer (L. 385). Le meneur peut soigner (« Soigner joueurs »).
5. Relâcher le doigt sans boucle termine le trait (`end("off")`). Une boucle fermée s'efface et le joueur continue sans lever le doigt (`pts=[b]`, L. 335).
6. Bandeau de fin : « Capturé par <nom> » quand la somme des boucles de tous les joueurs atteint le besoin ; « Il s'enfuit... » quand tous les joueurs ont 0 énergie.
7. Effets : traînée fantôme verte (réussite, s'élargit), grise (raté), rouge (coupé), 450 ms ; sons WebAudio (boucle, coupure, victoire, énergie vide, attaque) ; toast « Le capstick n'a plus d'énergie ».

### Rôle meneur (`role="mj"`) (L. 72-93, 375-405)

Panneaux gauche et droit.

- Réglages : boucles à réussir (`nd`, défaut 5, min 1), énergie par joueur (`ne`, défaut 10 ; modifier remet les énergies à l'échelle, `scaleE` L. 151), images de la cible, retrait du contour (curseur 0-100), taille de la cible (40-640, défaut 130 ; Maj + molette), orientation de l'image (`face`), fond (7 choix), type d'obstacle et outil « Placer des obstacles ».
- Outils : clic gauche = déplacer la cible (déplacement vers un but avec recherche de chemin), clic droit = attaque en cône, molette = attaque ronde. On glisse puis on relâche ; si le rayon dépasse 12 px, l'attaque se lance (`launch`).
- « Attaques aléatoires » (touche Espace) = `randAtk`.
- « Attaques auto » (cadence réglable 1-10), « Boss » (voir A2.7), « Mode multi », « Mode test » (le trait ne se termine plus au relâchement), « Nouvelle capture » (`newRound` : boucles à 0, énergie pleine, round +1).
- Choix du **déplacement** du Pokémon : manuel, patrouille, fuite, charges, zigzags, cercles, sauts, roulades, tunnel (devient « Vol » si le Pokémon est volant), aléatoire (change toutes les 5 s).
- Le meneur ne trace pas de boucles : il pilote la cible, les attaques et les obstacles.

## A2. Règles et nombres exacts

### A2.1 Constantes (L. 99)

| Nom | Valeur | Rôle |
|---|---|---|
| `W`, `H` | 1000, 625 | Terrain logique |
| `DUR` | 800 ms | Durée d'expansion d'une attaque ; 500 ms (`DUR/1.6`) en mode boss enragé |
| `MAXP` | 168 | Points max du trait |
| Pas du trait | >= 8 px | `addPt` |
| Attaques simultanées | 40 max | `addAtk` |
| Obstacles | 30 max | `.slice(-30)` |

### A2.2 Fermeture d'une boucle (`check`, L. 331-335)

- Un trait de `n` points >= 4. Le dernier segment (`a`,`b`) est testé contre les segments `0..n-4` (`seg` = intersection stricte).
- Premier croisement trouvé : le polygone est `pts.slice(i+1)`.
- Ou, sans croisement : si `n > 20` et que le dernier point est à moins de **22 px** du premier, le polygone est tout le trait.
- **Aire minimale 3000 px²** (`area`, formule du lacet), ou **40 px²** si la dérive de courant est active (`lowA`).
- Réussite (`"ok"`) si le centre de la cible `tgt` est **dans le polygone** (`inside`, rayon pair/impair) **et** `vis() >= 0,9`. Sinon `"miss"`. Dans les deux cas le trait est consommé.
- `end("ok")` fait `loops += 1`. Le meneur voit `loops` augmenter et publie `lw` (dernier gagnant : nom et couleur, L. 290).
- Victoire : `loops()` = somme des boucles des joueurs >= `need` (L. 107, 613-619).

### A2.3 Coupure (`hazard`, `hit`, L. 366-369 ; `cutMe`, L. 373)

- Échantillonne le trait tous les 6 px et teste `hit(x, y)` :
  1. `onT` : cible touchée si `vis >= 0,9` et le pixel du masque a alpha > 40 (image retournée si `fl<0`) ; sans image, distance < `taille x 0,26` ;
  2. obstacle non « zone » : distance < rayon de la forme (`shp`, `near`) ;
  3. attaque en cours : `q = (now - t0)/du` dans ]0,1[ ; cercle : distance < `r x q` ; cône : distance < `r x q` et écart d'angle <= `f`.
- Contrôle à chaque point ajouté, dans `draw` si joueur (L. 577) et par un `setInterval` de 40 ms (L. 677).
- Coupure : `end("cut")` retire 1 énergie (jamais sous 0). Son « empty » et toast si elle tombe à 0.
- Un trait qui **se croise lui-même de façon valide** n'est pas une coupure : c'est une boucle.

### A2.4 Mode multi (`xcheck`, `comp`, L. 336-373)

- Si `multi` est actif et qu'aucune boucle propre n'est fermée, on cherche si le segment courant croise le trait d'un autre joueur.
- On construit un graphe des croisements (`E0`), on regroupe les contacts contigus (écart <= 3 points), on cherche par parcours en largeur un cycle reliant les traits (jusqu'à 10 essais), on recompose le polygone en suivant chaque trait, et on teste `aire >= 40` puis `inside(tgt)`.
- Le résultat s'applique à tous les participants : le joueur envoie `{t:"cl", q:id, k}` au meneur, qui relaie `{t:"clr", k}` ; les autres joueurs terminent leur trait (`end(k,true)` sans compter de boucle). Seul le joueur qui ferme le cycle gagne la boucle (`nc` = true).
- Une coupure en mode multi propage la coupure à toute la composante connexe de traits liés (`cutMe` et `cx`/`cxr`).
- Les jonctions entre traits sont dessinées (disque de 8 px en dégradé des deux couleurs).

### A2.5 Attaques (L. 148-155, 279-285)

- Forme `k` = `"c"` (cercle, rayon `r`) ou `"k"` (cône : origine x,y ; rayon `r` ; direction `d` en degrés ; demi-ouverture `f`, de 10 à 90, défaut 30).
- Animation : le danger est la zone de rayon `r x q`, `q` allant de 0 à 1 en `du` ms. Avant le départ (délai `dl`), on voit le contour en pointillé.
- Les particules d'effet suivent le type du Pokémon (`TY`, L. 444, 16 effets). Le nombre de particules est `min(50, 6 + round(aire/1800))`.
- `randAtk` : 3 à 5 cercles, centre à >= 80 px des bords, rayon 45 à 95, retard 0 à 600 ms.
- `autoFire` (`attaques auto`), appelé si `now > nextAuto` et `mvis >= 0,9` :
  - prochain tir après `(11000 / fq) x (0,6 à 1,4)` ms (`fq` 1-10, défaut 4), divisé par 1,6 si boss enragé ;
  - tirage `r` : < 0,05 (0,09 enragé) = `randAtk` ; < 0,30 = cercle de rayon 60-110 sur la tête d'un joueur (60 %) ou ailleurs ; sinon cône de rayon 260-420 orienté vers la tête d'un joueur (70 %, 95 % enragé) ou aléatoire, ouverture `ca x (0,6 à 1,4)` bornée 8-90 ;
  - enragé : deux tirs à la fois (le 2e cône avec +/- 30 degrés de bruit).
- Le meneur diffuse l'attaque aux joueurs (`{t:"atk"}`). Les joueurs la calculent localement avec `performance.now()` à la réception (pas d'horloge commune : un écart de latence existe).

### A2.6 Zones laissées par les attaques et obstacles générés (`addZone`, `spawnOb`, L. 220-234)

- Chaque attaque crée une « zone résiduelle » : rayon `r x 0,5` (cercle) ou `r x 0,25` (cône, décalée de `0,5 r` dans la direction), ignorée si < 8 px.
- Elle porte un type d'attaque (`atkType`) : cône = type 1, cercle = type 2 ou 1, sinon déduit de la couleur de l'image (`kindOf`).
- Sous-type d'obstacle (`T2O`) : glace → `ice`, feu/dragon → `lava`, acier → `nails`, combat → `brk` (casse les obstacles), électrique → `elec`, fée/plante/insecte → `bush`, normal/roche/sol → `rock`, poison/psy/spectre/ténèbres → `pois`, vol → `flow`, eau → `water` (ou `flow` sur fond eau).
- **Trois zones du même sous-type qui se recouvrent deux à deux** et ont une intersection commune (`triC`, pas 4 px, marge >= 6) font naître un obstacle `g` de rayon `max(10, 1,05 x rayon inscrit)` ; les trois zones sont retirées. On garde au plus 6 zones récentes (`n < 6`), et un obstacle `g` disparaît après 7 attaques (`o[5]`).
- `brk` détruit les buissons, rochers, clôtures, arbres et `g` bush/rock à portée.

### A2.7 Boss (`boss`, `rg`, L. 239, 580)

- Option du meneur. Le boss est « enragé » (`rg()`) quand il reste moins de la moitié des boucles à réussir (`need - loops < need/2`).
- Effets : attaques 1,6 x plus rapides (`DUR/1.6`, cadence /1,6), `autoFire` plus agressif, halo rouge pulsant, tremblement, anneau « 💢 » pendant 1,6 s.
- Le boss n'a pas de barre de vie propre : seul le nombre de boucles compte.

### A2.8 Déplacements de la cible (`beh`, `moveStep`, L. 240-277)

Boucle `mjTick` toutes les 16 ms ; `dt` plafonné à 0,1 s. Coordonnées de la cible `mp`, envoyées par `sendMv` (`tgt`, `rs`, `vis`, `fy`, `fa`, `nb`, `holes`). Position bornée par `mgn()` = `max(10, taille x 0,1)`.

| Mode | Comportement |
|---|---|
| Manuel | Le but suit le clic du meneur ; chemin A* sur grille de 25 px, 8 voisins, évitant les obstacles (`findPath`) ; vitesse 400 px/s |
| `patrouille` | Points aléatoires, 130 px/s, pause de 0,4 à 1,1 s |
| `fuite` | Se repousse des têtes de joueurs à moins de 380 px, 230 px/s ; sinon errance à 70 px/s |
| `charges` | Attend 900 ms, vise une tête de joueur, fonce jusqu'à 700 ms à 520 px/s, repos 1000 ms, attente 400 ms |
| `zigzags` | Vers un point à 170 px/s, oscillation latérale `sin(5t) x 260` |
| `cercles` | Cercle de rayon 110-190, 1,5 rad/s, vitesse max 330, change de centre toutes les 8 s |
| `sauts` | Repos 450-500 ms, saut de 430 ms sur 110 à 200 px avec arc de hauteur 0,4 x distance + 20 |
| `roulades` | 260 px/s avec rotation à 9 rad/s |
| `tunnel` | Patrouille 3,5-6,5 s à 120 px/s, s'enfonce (450 ms ; 750 pour un volant ; 900 pour spectre), invisible 1,5-3 s, ressort ailleurs ; ensuite patrouille 4-7,5 s. Invisible (`vis < 0,9`) : **les boucles ne comptent pas** |
| `aleatoire` | Tire l'un des 8 modes, 5 s chacun |

- Le Pokémon poussé par un obstacle plus de 0,5 s repart dans une direction opposée +/- 0,6 rad pendant 1,2 s (`mst.force`).
- Collision : cercle de rayon `0,35 x taille` centré à `0,15 x taille` sous la position (`FR`, `FO`).

### A2.9 Types, vol et zones (`canPass`, `zoneAt`, L. 165-187)

- Types lus dans le **nom du fichier image** : `... (type1.type2) ...` (`parseTy`, 2 max, accents ignorés), nom depuis `parseName`, « shiny » si le nom contient `shiny` (L. 446-447, 651-653).
- `PASSALL` = dragon, vol, insecte, fée, spectre : ignorent tous les obstacles et zones, même la glace. Le dessin de la cible passe alors au premier plan (`passer`).
- `FLY` = vol, insecte, dragon, fée : mode « Vol » (sort par le haut) ; `FADE` = spectre : s'efface au lieu de creuser.
- Passage conditionnel : fond volcan, rivière/flaque pour feu ; sinon eau ; lave pour feu, eau pour eau, poison pour poison, électrique pour électrique et sol.
- Zones glissantes (glace, fond neige) : le Pokémon glisse avec décélération (vitesse 75 à 150 px/s, `exp(-0,3 dt)`) ; un joueur qui trace sur la glace continue de glisser à 150 px/s (`slc`). Courants (`flow`, fond eau) : poussée de 100 px/s avec lissage `1-exp(-3 dt)` ; le tracé du joueur dérive (`drift`).

### A2.10 Fonds et obstacles

- 7 fonds : plaine, eau, grotte, ville, désert, neige, volcan (`BGS`, L. 411-440, générés par canvas avec un générateur pseudo-aléatoire graine 1).
- Obstacles manuels (5 types, nom adapté au fond, `OBL`) : `r` rocher, `f` clôture (segment), `t` arbre (collision au tronc ; feuillage dessiné par-dessus), `v` rivière (polyligne, jusqu'à 80 points, pas > 14 px), `p` flaque. Un clic sur un obstacle existant le supprime.
- Les rivières et flaques sont des zones (courant ou glace) sur fonds eau et neige.

### A2.11 Images de la cible (L. 111-147, 645-654)

- Chargement par le meneur de 1 ou 2 PNG : image principale et image « attaquant » (reconnue au mot « attaquant » dans le nom ; affichée pendant les attaques).
- Réduite à 512 px max (`enc`, réduction de 30 % par itération jusqu'à < 1,2 million de caractères). Reçue : refusée si non `data:image/png;base64,` ou > 1,3 million de caractères.
- **Retrait du contour** (`outline1`, curseur 0-100) : inondation depuis le fond transparent ; paramètres `theta = 6 + 36 t`, `D = 3 + 28,5 t` (`t = curseur/50`), seuil de noir `Td = 40`, seuil d'opacité `Ta = 245`, couleur de référence du bord (cases 16 niveaux, >= 6 % du pourtour) tolérance 70, blanc spécial au-delà de 50. Abandonne si > 40 % des pixels opaques seraient effacés (puis essaie avec 80 % de la valeur, 6 fois).
- Masque de collision : alpha >= 140 et hors zone de contour effacé.
- Couleur dominante (`dom`) pour les particules.

## A3. Réseau, stockage, dépendances

- **PeerJS 1.5.4**, CDN `https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js`, courtier PeerJS **public par défaut** (aucun serveur configuré, pas de serveur TURN : certains réseaux d'entreprise ne passeront pas). Seule dépendance externe.
- Identifiants : `styler-uneon-general` (partie générale, un seul meneur au monde) ; `styler-uneon-<CODE>` (lobby privé, code 5 car. aléatoires parmi 32 sans ambiguïté, ou saisi).
- Topologie : étoile, le meneur héberge. Le joueur envoie des `patch` limités à une liste blanche (`clean`, L. 287 : `role, nick, c, loops, pts, fxK, fxN, en`). Le meneur retransmet aux autres.
- Messages : `s` (état complet + images, à la connexion), `p`/`u` (patch d'état), `x` (départ), `img` (images), `atk`, `rs` (nouvelle capture), `sc` (échelle d'énergie), `tst` (mode test), `heal`, `cl`/`clr` (résultat de boucle multi), `cx`/`cxr` (coupure multi).
- **Confiance** : `loops` et `en` sont écrits par le client ; un joueur modifié peut s'attribuer des boucles ou de l'énergie. Aucune validation côté meneur (sauf format). Les `pts` sont limités à 168 points côté joueur, mais non vérifiés côté meneur.
- Throttle de l'envoi des traits : 40 ms (`setP`, L. 109).
- Reconnexion du joueur : `setInterval` 3 s rappelle `conn()` si le lien est tombé. Il se réinscrit avec `loops`, `en`, `nick`, `c`. L'ancien pair est supprimé à la fermeture de l'ancienne connexion (risque de double comptage jusque là).
- Reprise du meneur : l'état (`me` sans `pv, rs, vis, fy, nb, holes`) + images + types + shiny est écrit dans `localStorage` clé `styler-mj` ou `styler-mj-<code>` toutes les 2 s, valable 12 h, ignoré si > 4,5 Mo (images retirées). Si l'identifiant est pris, jusqu'à 12 essais espacés de 2,5 s.
- Autres stockages : aucun (pas de cookie, pas de compte). Pas de thème du site (le prototype suit `prefers-color-scheme`, `data-theme`).
- Son : WebAudio, oscillateurs (aucun fichier). Pas de lampe torche, de laser, de caméra ou de capteur.

## A4. Réutilisable tel quel / à réécrire

**Presque tel quel (fonctions pures, à déplacer dans des modules TypeScript)** :

- géométrie : `cr`, `seg`, `ix`, `sdp`, `segHit`, `area`, `inside` ; `inCone` ; `shp` et `near` (formes) ;
- règles de boucle : `check` (à rendre pure : entrée `pts`, `tgt`, `visible`, `lowArea` → `ok|miss|null` + polygone) ; `xcheck` en version pure (sa dépendance à `state` et `myId` doit devenir paramètre) ;
- `hit`, `hazard`, `onT` (avec masque passé en argument) ;
- `mkps`, `addZone`/`triC`/`spawnOb` (zones résiduelles) ; `T2O`, `K2T`, `atkType` ;
- `beh` (déplacements) : chacun peut devenir `(état, dt, contexte, hasard) → position` ;
- `findPath`, `lineFree`, `blockedAt` (A* sur grille) ;
- `outline1`, `dom`, `kindOf`, `parseTy`, `parseName` ;
- `autoFire` (prendre le générateur aléatoire en paramètre).

**À réécrire** :

- toute la couche d'état : ~40 variables globales (`me`, `state`, `tgt`, `mp`, `mst`...) et `setP`/`ap` qui mélangent état local et envoi réseau → un store (ou reducer) unique et un « contexte de partie » ;
- les `setInterval` (16, 30, 40, 250, 2000, 3000 ms) → un seul pas de simulation à pas fixe ; la simulation et le dessin doivent être séparés (exigence de DOCUMENT_CODAGE : « les animations n'affectent pas la simulation ») ;
- `hud()` et `go()` qui manipulent le DOM à la main → composants React ;
- PeerJS : il faut décider (voir A6). La couche réseau est mêlée à la logique (`setP`, `bc`).
- dessin `draw`, `drawOb`, `bush`... : moteur Canvas à garder presque tel quel mais isolé (`renderScene(ctx, sceneState, t)`), en retirant les accès à `S()` et aux globales ;
- aléatoire : `Math.random()` partout, et `performance.now()` partout → injecter une graine et une horloge pour les tests.

**Découpage proposé** (dossier `src/minigames/capstick/`) :

| Module | Contenu | Test |
|---|---|---|
| `geometry.ts` | segments, aire, `inside`, cône, plus proche point | cas limites, cercles/cônes |
| `loop.ts` | `detectLoop(points, opts)`, `detectMultiLoop(traces, me)` | boucle simple, trop petite (< 3000), tangente, cible dehors |
| `hazards.ts` | `isHit(point, scene, now)`, `hazardOnTrace` | cible, obstacle, attaque à q = 0,5 |
| `attacks.ts` | création, `autoFire`, `randAtk`, zones résiduelles, `spawnObstacle` | graine fixe, 3 zones → 1 obstacle |
| `movement.ts` | un module par mode + `findPath` | pas de traversée d'obstacle, vitesses |
| `terrain.ts` | obstacles, zones glace/courant, `canPass(types, volant, fond)` | colonne K du Pokédex |
| `rules.ts` | énergie, victoire, fuite, boss enragé, mode test | 3 joueurs, somme des boucles |
| `outline.ts` | retrait de contour, masque | image de test |
| `render.ts` | fonds, obstacles, effets (Canvas) | capture d'image de référence (Playwright) |
| `net/` | interface `SessionTransport` (PeerJS ou Supabase Realtime) | double transport simulé |
| `CapstickGame.tsx` | composant : canvas, entrées, panneaux joueur et meneur | Playwright |

## A5. Écarts avec DOCUMENT_CODAGE.md

| Sujet | DOCUMENT_CODAGE.md | Prototype |
|---|---|---|
| Laser et lampe torche (S7, L. 1809) | « Oublie le laser et la lampe torche, prends ce qui est dans `capture-styler-autonome.html` » | Il n'y en a **aucun** dans le prototype : la reprise fidèle ne demande rien à retirer. La consigne est cohérente |
| Type du Pokémon (L. 327) | Vient du Pokédex | Lu dans le nom du fichier `(type1.type2)` |
| Chromatique (L. 327, 335) | Vient du Pokédex, indépendant du nom du fichier | Détecté par le mot `shiny` dans le nom du fichier ; effet : étincelles toutes les 2,5 à 7 s |
| Franchir les obstacles (L. 328, 334) | Colonne K du Pokédex (« Volant » ou « Vole difficilement ») | `PASSALL` = types dragon, vol, insecte, fée, spectre ; `FLY` = vol, insecte, dragon, fée. Un type Vol non marqué « Volant » passe dans le prototype, ce que le document interdit |
| Modes visible, hautes herbes, eau, jour et nuit (L. 311) | À ajouter | N'existent pas. Il y a 7 fonds (plaine, eau, grotte, ville, désert, neige, volcan) sans lien avec la zone ; l'invisibilité n'existe que via le mode « tunnel » ; pas de jour/nuit |
| Résolveur « obstacles, zones, mouvements et attaques » (L. 310) | À ajouter | Existe en grande partie dans `shp`, `canPass`, `zoneAt`, `moveStep`, `autoFire`, à extraire |
| Lancement (L. 329) | Depuis une section de combat, pour un dresseur qui a un Capstick | Page autonome avec écran d'accueil, lobbies, aucun lien avec un combat, une zone ou la capture |
| Lien avec la capture (L. 313, 329, 244-250) | Le résultat alimente la formule de capture (« +5 Capstick » puis +10/+15/+20) | Seul résultat : « Capturé » ou « Il s'enfuit ». Pas de bonus, pas de Pokémon, pas de niveau |
| Ranch « rameuter le troupeau » (L. 1269) | Nouveau mode (slice 13) | Absent |
| Lobbies et PeerJS (L. 314, 1894) | « Seulement si nécessaire » ; question 4 : « Choisis ce qui te semble le mieux » | Tout repose sur PeerJS et sur `styler-uneon-general`, un seul meneur dans le monde |
| Reconnexion (L. 319) | « Une reconnexion ne duplique pas les boucles » | Risque de doublon temporaire (ancien pair non fermé) ; les boucles sont stockées chez le client |
| Mode hors ligne (L. 323) | Le meneur teste seul | Le mode « test » existe mais exige tout de même que le meneur ouvre une session PeerJS (il n'y a pas de mode sans réseau) |
| Antitriche (L. 1833, suggestion « vérification côté serveur ») | Validation côté serveur | Rien : `loops` et `en` sont autoritatifs côté joueur |
| Capstick Pokémon K.O. (L. 558) | Non proposé | Aucune équipe n'est connue du prototype |
| Capstick Pokémon de soutien (L. 330) | Slice 13 | Absent |

## A6. Questions au propriétaire (avec réponse par défaut)

1. **Réseau du mini-jeu** : garder PeerJS (CDN, courtier public gratuit, sans TURN) ou passer par Supabase Realtime comme le reste du site ? *Défaut : Supabase Realtime pour les tables, avec une interface `SessionTransport` ; PeerJS en repli pour le mode « sans serveur » seulement si tu le souhaites.* (La réponse R à la question 4 est « Choisis », donc c'est ma proposition.)
2. **Le Pokémon à capturer** : doit-il venir de la rencontre en cours (espèce, niveau, types, chromatique, « Volant » du Pokédex) plutôt que d'une image que le meneur charge ? *Défaut : oui ; le meneur ne charge plus d'image, le site utilise l'illustration du Pokédex.* Reste à décider si l'image « attaquant » existe dans les illustrations.
3. **Chaque joueur de la table joue-t-il en même temps** (comme dans le prototype, boucles cumulées) ou à tour de rôle, le dresseur qui a lancé le Capstick étant seul ? *Défaut : tous ceux dont la table le permet, dans une table ; le résultat s'applique à la capture du dresseur qui a lancé.*
4. **Quel bonus** donne la réussite du mini-jeu ? Le document dit « Capstick : +5, +10, +15, +20 » mais ne dit pas ce que la partie rapporte. *Défaut : la réussite donne le bonus de Capstick de la formule (+5 au niveau 1), l'échec (« il s'enfuit ») ne donne rien et l'on retombe sur la Ball.* À confirmer, et à distinguer du « Capstick réussi » qui offre un lot de 5 cartes (L. 1661).
5. **Paramètres de difficulté** (boucles 5, énergie 10, taille 130, attaques auto, boss) : doivent-ils dépendre du Pokémon (niveau, type, légendaire) ? *Défaut : le meneur règle tout à la main ; des préréglages (facile, normal, difficile) viennent plus tard.*
6. **Les 7 fonds** : choix du meneur ou imposé par la zone (hautes herbes, eau, grotte...) ? *Défaut : imposé par la zone avec modification possible par le meneur.*
7. **Obstacles et fonds persistants** : sont-ils propres à la rencontre ou sauvegardés dans la zone ? *Défaut : propres à la rencontre.*
8. **Sauvegarde 12 h dans le navigateur du meneur** (`localStorage`) : remplacer par l'état stocké en base (reprise par n'importe quel meneur) ? *Défaut : oui, via la table de jeu.*
9. **Validation côté serveur** de `loops` et `en` : le jeu étant coopératif entre amis, faut-il l'imposer ? *Défaut : le meneur est l'autorité ; il recompte les boucles lui-même à partir des traits et de la liste des attaques.*
10. **Accessibilité tactile** : sur téléphone, le tracé au doigt couvre la cible. Garder tel quel ? *Défaut : oui, sans changement ; test Playwright en mode tactile.*

---

# PARTIE B. Mini-jeu de pêche (`public/peche-minijeu.html`)

Ce fichier est déjà intégré au site (thème clair/sombre partagé, journal `pokemon-uneon:logs`), mais reste une page HTML autonome servie par Vite.

## B1. Ce que voient et font les joueurs

### Choix du rôle (L. 124-129)

- Plein écran « Pêche » avec deux boutons : Meneur ou Joueur.
- Meneur : crée une salle PeerJS de code 4 caractères parmi `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (jusqu'à 5 essais si pris) et affiche « Salle : XXXX » avec un bouton de copie.
- Joueur : saisit ce code (6 car. max, bouton coller, 8 s pour réussir) et se connecte.
- Adresse `?solo` : test local, un seul écran fait meneur et joueur (`ROLE="solo"`).
- Sans salle (ROLE nul), le jeu tourne localement dans la page mais aucun bouton ne s'affiche tant que le rôle n'est pas choisi (l'écran de rôle recouvre la page).

### Rôle meneur (les éléments `.m`)

- Charge les illustrations : des images dont le **nom de fichier** décrit le Pokémon : `XXX.n-Nom (type1.type2).png` (`parse`, L. 221). Les images « shiny » ont ` - shiny` en fin de nom et ne sont **jamais tirées au hasard** : elles servent quand un Pokémon est tiré shiny (`shinyFn`, `shinyFor`).
- Réglages : **Déplacements** (tous, ligne droite, sinusoïde, zigzag, grand arc, pause-nage), **Apparition** (curseur 1-20 : tous les 15 s x valeur, soit de 15 s à 5 min, défaut 4 = 1 min), **Nb Poké simultanés** (1-6), **Difficulté** (1-10, défaut 5), bouton **Démarrer/Arrêter** (triangle/carré), bouton **Boss**, volume du son.
- Il **ne pilote pas** : toutes ses entrées (souris, clavier) sont ignorées (`ROLE==="meneur"`, L. 849-861). Il calcule toute la simulation et envoie l'écran aux joueurs.
- Bouton « Relancer la pêche » (`#again`) après une prise (le joueur ne le voit pas).

### Rôle joueur (les éléments `.j`)

1. Il choisit un **leurre** (liste des 18 types, ou aucun) ; le choix est envoyé au meneur. Un bouton **Pokédex** active un carré de 90 px autour du curseur qui, s'il recouvre au moins 80 % d'un Pokémon (ou l'inverse), affiche son image, son nom et ses types en haut à droite.
2. Il **déplace l'hameçon** : souris, flèches ou ZQSD/WASD (`KEYMAP`, `keyDir`, indépendant de la disposition du clavier). Souris : hameçon suivi à `16 x erreur`. Clavier : 280 px/s.
3. L'hameçon est au bout d'un fil de 44 segments simulés (Verlet, 26 itérations de contrainte). Le fil est blanc.
4. **Accroche automatique** : quand l'hameçon passe sur la « tête » d'un Pokémon (segment du centre à la bouche, rayon `mr` de 26 à 44 px), il mord : le fil se tend (« ferrage », `strike`), bulles, son.
5. **Remonter** : il faut tirer dans le sens **opposé** à celui où tire le Pokémon (flèche bleue près de l'hameçon, verte quand l'entrée est valide ; texte d'aide en bas). Souris : curseur dans un cône de +/- 60 degrés autour de l'opposé (cos > 0,5, distance > 30 px) ; clavier : flèche haut maintenue + flèche horizontale opposée. Chaque appui (Espace ou clic gauche/droit) remonte `GAIN` px de fil.
6. **Résultat** :
   - le Pokémon atteint la surface (`h.y <= SURF+10`) : il jaillit de l'eau, l'écran de fin affiche l'image, le nom et les types (« Pokémon remonté ! ») ;
   - le Pokémon est tiré trop bas (jusqu'aux algues, `ESC_Y`) : il **s'enfuit** (petit recul, puis accélération à 450 px/s) ;
   - un **objet** remonté : message « Objet remonté », la pêche continue.
7. Des objets (disques foncés) se posent au fond (4 emplacements) ; on les accroche comme un Pokémon, sans direction à respecter.

## B2. Règles et nombres exacts

### B2.1 Géométrie (L. 168-179)

- Canevas 900 x 900. `SURF` = 152 (surface), `GROUND` = 790, nage entre `YMIN` = 407 et `YMAX` = 720, algues à `ESC_Y` = 760. Échelle `SC = 638/448 = 1,424`. Départ de l'hameçon `TGY` = 495. Fil : 44 points (`N`), longueur max `LMAX` = 1000, min `LMIN` = 40 ; il se rallonge de 400 px/s hors combat.
- `GAIN` = `round(14 x SC)` = 20 px par appui, `SLACK0` = 100 px, `REEL_TAU` = 0,35 s.

### B2.2 Simulation et cadence

- Pas fixe de 1/60 s, accumulateur (L. 816), `dt` du rendu plafonné à 0,05 s. La physique est séparée du dessin dans `step` / `draw` (seulement partiellement : `step` ajoute des particules et des sons).
- Pas d'aléatoire injectable : `Math.random()` partout (apparition, esquives, shiny, objets).

### B2.3 Limite d'appuis (`press`, L. 447-457)

- `BTN_GAP` = 150 ms entre deux appuis du même bouton, `MIN_GAP` = 135 ms tous boutons confondus (environ 7,4 appuis/s au plus).
- Clic prioritaire : Espace ignoré s'il y a eu un clic il y a moins d'1 s.
- Alternance gauche/droite à moins de 400 ms : série `altStreak`, bonus `+1,5 %` par appui d'affilée, plafonné à **+6 %** (`ALT_STEP`, `ALT_MAX`).
- Chaque appui ajoute `GAIN / REEL_TAU x (1 + bonus)` à la vitesse de remontée (`reelV`) et à `reelP`.

### B2.4 Pokémon ordinaire accroché (`step`, L. 466-472, 505-514)

- Le Pokémon tire vers le bas : `vty = 92 x SC x pullK() x (1 - clamp((tf-18)/30, 0, 0,5)) x (leurre ? 0,55 : 1) x (à-coup ? 2,6 : 1)`. Donc sa poussée diminue au bout de 18 s (jusqu'à -50 % à 48 s). Latéralement : `sin(phase) x 110 x (leurre ? 0,6 : 1) x (à-coup ? 1,3 : 1)` (px/s).
- À-coups (« burst ») : durée 0,7 à 1,1 s, intervalle 1,6 à 3,4 s ; phases `w2` 1,8 à 3,2, redéfinies toutes les 2 à 4,5 s.
- `pullK()` selon la difficulté `d` : d <= 4 : `0,3135 x 0,78^(4-d)` ; 4 à 8 : interpolation géométrique entre 0,3135 et 0,575 ; d = 9 : 0,655 ; d = 10 : 0,68. D'où `vty` de ~13 px/s (d=1) à ~89 px/s (d=10) en base.
- Si le fil est tendu (`rd >= len - 3`), le Pokémon **allonge le fil** de `vty x 0,9 x dt` (0,75 pour un boss).
- **Aucune tension, aucune barre de vie, aucune casse du fil pour un Pokémon ordinaire** : on gagne seulement en remontant plus vite qu'il ne tire, avant d'atteindre les algues.
- Direction de traction à respecter : `dirOK` (L. 438-443).

### B2.5 Apparition et déplacement des Pokémon (`spawn`, `step`)

- Tirage pondéré parmi les images chargées : poids 1, ou **4 (`LURE_W`)** si l'un des types correspond au leurre ; si au moins un Pokémon correspond au leurre, l'intervalle d'apparition est multiplié par 0,7.
- Intervalle : `rate x 15 x (0,6 + 0,8 x random)` s. Si le nombre de Pokémon présents (hors boss) a atteint `maxf`, on réessaie 1,5 s plus tard.
- Taille : hauteur 56 à 100 px (largeur <= 170), entrée par le bord (gauche ou droite), vitesse **90 à 170 px/s**, hauteur `YMIN+10` à `YMAX-10`.
- Motifs : ligne (aucun mouvement vertical), sinusoïde (`cos(2,2 t) x 90`), zigzag (alternance +/- 70 toutes les 0,7-1,4 s), grand arc (`cos(1,1 t) x 110`), pause-nage (vitesse x `0,1 + 1,4 max(0, sin 1,7 t)`).
- Esquive : s'ils ne sont pas du type du leurre, un léger décalage vertical (`DODGE` = 16 px) quand l'hameçon est à moins de 110 px sans être près de la bouche ; **attiré** par le leurre : à moins de 280 px, il dérive vers l'hameçon (`k = (1 - d/280) x 110`).
- Fil : un Pokémon qui croise le fil passe devant ou derrière (changement de plan `lane`, +/- 20 % de taille) sauf près de l'hameçon, et le fait vaciller (`wf` 0,8).
- Accroche : segment de l'hameçon (3 points interpolés) à moins de `mr` du segment centre-bouche, plan `|dz| < 0,45`.
- Un Pokémon peut être **shiny** avec probabilité `SHINY_P` = **1/2000** (`?shiny` dans l'adresse = toujours, pour tester) : étoiles scintillantes ; l'image shiny est utilisée à la remontée.
- Objets : à chaque `reset`, 50 % (`OBJ_P`) d'ajouter 1 objet (un seul), sur un des 4 emplacements (`SLOTS`).

### B2.6 Boss (bouton « Boss », L. 275-425) : très au-delà de DOCUMENT_CODAGE

Un seul boss à la fois, ajouté à la partie en cours, choisi au hasard dans les images ; hauteur 125 px (largeur <= 220), shiny possible.

1. **Approche** (150 px/s) puis **mordillement** : l'hameçon doit rester dans une zone bleue (rayon `2 x mr`) pendant 1,4 s (l'anneau se remplit ; il se vide 0,9 s par seconde en dehors). Patience 45 s, sinon il part (`pat`).
2. **Combat** : fil coloré selon la tension (blanc, bleu, bleu foncé, corail, rouge). Endurance `end` de 100 (barre verte). On l'entame en tirant avec une tension modérée.
   - zone de tension : < 0,3 = 0,25 de dégâts ; 0,3 à 0,8 = 1 (optimal) ; > 0,8 = 0 ;
   - `end -= (reelP/RN) x 9 x z x dt / sqrt(bd())` ; il récupère `2 x bd^2,5` par seconde si `reelP/RN < 0,1` ;
   - le boss tire plus fort aux à-coups (x 2,6), pendant ses attaques (x 3, x 4 pour la charge) ;
   - **danger** : tension > `0,93 - 0,008 x difficulté` (rouge) : chaque appui à ce moment ajoute `RAGE_ADD` = 0,35 s de « rage » (max `RAGE_MAX` = 1,2 s) pendant laquelle sa traction est multipliée par `RAGE_PULL` = 2,5 (et plus à basse difficulté, `rageLow`) ; ce n'est donc pas un fil qui casse, mais une sanction de poussée.
3. **Attaques** à partir de 66 % d'endurance : une toutes les 5 à 7 s (3 à 5 s sous 33 %), annonce de 0,8 s (1 s pour la charge) puis effet. Selon le type du boss (`ATK`) : eau tourbillon 2 s, électrique décharge 1,1 s (appuis ignorés), glace gel 2,5 s (+0,2 de tension), spectre brume 3 s (boss moins visible), ténèbres obscurité 3 s, acier tranchant 1,6 s, fée charme 3,5 s (cœurs cachent la flèche), vol plongeon 1,3 s, poison nuage 3 s (tension oscille), sol éboulis 3,2 s (le fond remonte de 70 px), roche carapace 2,5 s (dégâts x 0,25), combat charge 0,6 s (puis 1,2 s d'étourdissement : dégâts x 2), psy confusion 2,5 s (la flèche tourne), plante pousse 4 s (le boss regagne 8 points/s dans les algues), feu éruption 3 s (trois jets poussent l'hameçon), insecte toile 4 s (efficacité des appuis /2 jusqu'à une seconde sans appuyer), dragon souffle 1,2 s (pousse l'hameçon à 400 px/s), normal rafale 2,4 s. Sans type reconnu : plongeon.
4. **Victoire** : endurance 0, ou remonté à la surface ; le boss est levé hors de l'eau (1,3 s) et l'écran de fin s'affiche. **Fuite** : tiré jusqu'aux algues, ou patience épuisée.
5. `bd()` = difficulté du boss : `1/1,1 x 1,05^(d-4)` (d >= 4), `x 0,82^(4-d)` en dessous, `x 0,94` à 9 et 10.

### B2.7 Leurre (`LURE_W`, `isM`)

- Le joueur choisit un type parmi 18. Effets : poids d'apparition 4 au lieu de 1 ; intervalle d'apparition x 0,7 si un Pokémon correspond ; Pokémon du bon type **attiré** par l'hameçon (portée 280 px) et sans esquive ; **poussée x 0,55** et **latérale x 0,6** une fois accroché ; dessin d'un petit poisson de la couleur du type au bout de l'hameçon. Le leurre ne se consomme pas.

### B2.8 Sons, effets

WebAudio sans fichier : cliquetis du moulinet (hauteur selon la vitesse), touche, à-coup, éclaboussure, souffle, tic. Volume réglable (défaut 60). Particules (écume, bulles, étoiles shiny, anneaux d'attaque), plafonnées à 300.

## B3. Réseau, stockage, dépendances

- **PeerJS 1.5.4** depuis `https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js` (autre CDN que Capture Styler : unpkg contre jsdelivr). Courtier public, pas de TURN.
- Salle : pair `peche-<CODE>` (4 car.). Le **meneur calcule tout** et envoie à environ **30 Hz** un instantané complet (`snapshot` : fil, Pokémon, objets, écume, ondulations, évènements sonores `ev`), jusqu'à saturer la mémoire tampon (`bufferedAmount < 2e5`).
- Le joueur n'envoie que : position du curseur `ptr` (33 ms), appuis `press`, touches `keys`, leurre `lure`. Il affiche l'instantané avec un lissage `1 - exp(-20 dt)`. **Aucune simulation côté joueur.**
- Images : le meneur envoie à chaque joueur des PNG allégés à 320 px max (`small`) en plus des noms de fichiers : tout le catalogue transite à la connexion.
- Joueur : `localStorage` thème (`pokemon-uneon:theme`) ; journal `pokemon-uneon:logs` (500 entrées max, clics et erreurs).
- Aucun stockage de partie : rien n'est mémorisé d'une partie à l'autre (leurre, réglages, catalogue).
- Une déconnexion du meneur affiche « Connexion avec le Meneur perdue » et arrête le jeu du joueur. Pas de reconnexion.
- Le meneur ne joue **pas** : il n'a ni souris, ni clavier ; le jeu a besoin d'au moins un joueur connecté pour avoir un pêcheur (ou `?solo`).

## B4. Réutilisable tel quel / à réécrire

**À garder presque tel quel (cœur du jeu, après extraction)** :

- fil : intégration de Verlet et contraintes (`step`, L. 477-501) ;
- règles de traction : `pullK`, `bd`, `dangerThr`, `dirOK`, `press` ;
- apparition : `spawn` (avec poids de leurre), motifs de nage, esquive, accroche ;
- boss complet : `bossForces`, `bossStep`, `ATK`, `ATK_TIME` ;
- rendu : `draw`, `drawFish`, `bossHud`, `hearts`, `darkOverlay`, `hint`, `pokedexOverlay` ;
- sons : `tone`, `noise`, `SFX`.

**À réécrire** :

- accès au DOM dans la simulation : `$("diff").value`, `$("maxf").value`, `$("rate").value`, `$("mv").value` lus dans `step`, `spawn`, `interval`, `pullK` → paramètres d'entrée ;
- 30 variables globales (`pts`, `fish`, `hs`, `hf`, `len`, `reelV`...) → un état typé (`FishingState`) ;
- catalogue : le jeu charge des images par nom de fichier → il doit lire les lignes « Dans l'eau » de la zone (Pokédex) ;
- réseau : l'architecture « le meneur calcule et diffuse l'écran » demande que le meneur garde un onglet ouvert ; à repenser (voir B6) ;
- `Math.random` et `performance.now` → injectés ;
- script de journal et de thème insérés en tête de page : déjà dans `src/logger.ts` et `src/theme.ts`, à ne pas dupliquer.

**Découpage proposé** (dossier `src/minigames/fishing/`) :

| Module | Contenu | Test |
|---|---|---|
| `constants.ts` | toutes les constantes B2.1 et B2.3 | — |
| `difficulty.ts` | `pullK`, `bossDifficulty`, `dangerThreshold`, `spawnInterval` | valeurs pour d = 1…10 |
| `rope.ts` | `stepRope(state, input, dt)` : Verlet, longueur, tension | fil immobile, remontée à vitesse nominale |
| `reel.ts` | `press`, plafonds de cadence, bonus d'alternance, `dirOK` | 10 appuis / s plafonnés à 7,4 |
| `fish.ts` | `spawnFish`, motifs, esquive, attraction du leurre, accroche | graine fixe : leurre Eau → plus de Pokémon Eau |
| `fight.ts` | traction du Pokémon, fuite, remontée, objets | atteint la surface, atteint les algues |
| `boss.ts` | machine d'états (approche, mordillement, combat, attaques) | endurance, durée de chaque attaque |
| `loot.ts` | choix du Pokémon, du chromatique, de l'objet | graine fixe |
| `render.ts` | tout le Canvas, y compris Pokédex et boss | image de référence |
| `audio.ts` | sons | muet sous Playwright |
| `net/` | `FishingTransport` | double transport simulé |
| `FishingGame.tsx` | composant : canvas, entrées, panneau | Playwright (clavier et souris) |

## B5. Écarts avec DOCUMENT_CODAGE.md

| Sujet | DOCUMENT_CODAGE.md | Prototype |
|---|---|---|
| Fil rouge et casse (S35, L. 1145) | « Rouge plus de 1,5 s : le fil casse et la prise est perdue » | **Pas de casse.** Pour un Pokémon ordinaire il n'y a ni tension, ni rouge. Le rouge n'existe que contre un boss, où il déclenche une pénalité de traction (rage), jusqu'à 1,2 s, sans casser le fil |
| Barre de vie du Pokémon (L. 1127) | « Un Pokémon ferré tire pour s'échapper (barre de vie) » | La barre d'endurance n'existe que pour le boss. Le Pokémon ordinaire n'a pas de barre ; on gagne en tirant avant les algues |
| Silhouette rouge (L. 1128) | « Sans aller trop vite : la silhouette devient rouge » | C'est le **fil** qui devient rouge (boss seulement), pas la silhouette ; ordinaire : aucune limite de vitesse sauf le plafond d'appuis |
| Poids du leurre (L. 1145) | « Poids doublé » | `LURE_W` = **4** (quadruple), plus un intervalle d'apparition x 0,7 si un Pokémon correspond |
| Effet du leurre (L. 1123, 1127) | Un peu attirés, un peu plus souvent ; résistance et fuite plus faibles | Attirance jusqu'à 280 px ; poussée x 0,55 et latérale x 0,6 ; pas d'effet sur la fuite |
| Source des Pokémon (L. 1126, 1145) | Lignes « Dans l'eau » de la zone | Images choisies par le meneur, tirage uniforme (poids 1) |
| Types (L. 327 par analogie) | Du Pokédex | Du nom du fichier `(type1.type2)` |
| Pokémon « fuit plus vite qu'il n'est arrivé » (L. 1127) | Oui | Oui : fuite à 450 px/s contre 90-170 px/s |
| Silhouettes bleu très foncé (L. 1125) | Objets : bleu très foncé ; Pokémon : bleu foncé | Une seule teinte `#06142b` pour les deux |
| Plusieurs types de déplacement (L. 1126) | Oui | 5 motifs, choisis par le meneur ou aléatoirement |
| Le jeu ne s'arrête qu'avec le bouton d'arrêt (L. 1131, 1140) | Après une prise, le mini-jeu continue | Après une prise, l'écran de fin s'affiche et il faut **« Relancer la pêche »** (bouton visible seulement du meneur) |
| Canne, leurre mémorisé sur la canne (L. 1123, 1137) | Choisi dans le sac, mémorisé | Choix libre dans la page, jamais mémorisé |
| Accès : « clique sur un point d'eau accessible », « Pêcheur attaque en premier » | Oui | Aucun lien avec le site : page autonome |
| Titre Pêcheur : plage bonus (L. 1131) | Oui | Absent |
| Pokémon assist (L. 1131, 1698) | Plus tard | Absent |
| Boss, difficulté 1-10, Pokédex-loupe, objets au fond, shiny 1/2000 | Absents du document | Présents dans le prototype ; à documenter ou à supprimer |
| Rôle du meneur | Non précisé | Le meneur **ne joue pas** et doit rester connecté pour calculer la partie. Incompatible avec « un joueur pêche seul à sa table » sans meneur |
| Reprise (L. 1137) | « Le leurre reste attaché » | Rien n'est conservé |

## B6. Questions au propriétaire (avec réponse par défaut)

1. **Casse du fil** : le document prévoit « rouge > 1,5 s : le fil casse ». Le prototype n'a ni tension ni casse pour les Pokémon ordinaires. Faut-il **ajouter** la tension, la couleur rouge et la casse à tous les Pokémon ? *Défaut : oui, pour tout Pokémon ordinaire, avec la tension du boss (couleur, zone de dégâts) et la casse à 1,5 s en rouge ; le boss garde son mécanisme de « rage » sans casse.* À régler par simulation (S35).
2. **Barre de vie** pour les Pokémon ordinaires ? *Défaut : oui, une barre d'endurance qui baisse quand la tension est dans la zone optimale, comme le boss, mais plus simple (pas d'attaques).*
3. **Le boss** (attaques par type, 18 attaques) : le garder tel quel dans le site ? Pour quels Pokémon (légendaires, boss d'arène, rencontre spéciale) ? *Défaut : oui, déclenché par le meneur (bouton Boss) comme dans le prototype, hors règles du jeu de table.*
4. **Poids du leurre** : 4 (prototype) ou 2 (document) ? *Défaut : 2, comme le document, avec l'attirance et la poussée réduite conservées ; l'intervalle d'apparition x 0,7 à valider.*
5. **Source des Pokémon** : lignes « Dans l'eau » de la zone, avec pondération ? *Défaut : pondération par la fréquence du Pokédex si elle existe, sinon uniforme ; type du leurre en plus.*
6. **Qui joue ?** Le meneur ne joue pas dans le prototype. Sur le site, le pêcheur est un joueur (ou le meneur) avec sa propre simulation locale. *Défaut : **le pêcheur calcule sa propre partie** dans son navigateur et n'envoie que le résultat (Pokémon remonté ou non, objet) au meneur ; pas de diffusion de l'écran à 30 Hz. Les autres joueurs peuvent regarder via un flux simplifié (position de l'hameçon, Pokémon accroché).*
7. **Résultat** : ce qu'on remonte (Pokémon : combat qui commence par l'action du pêcheur ; objet : inventaire) doit-il être **tiré côté serveur** avant la partie (graine fixe) pour éviter la triche ? *Défaut : oui, le serveur tire la liste des passages (Pokémon, chromatique, objet), le client ne fait que les jouer.*
8. **Chromatique** : 1/2000 dans le prototype ; le document ne donne pas de taux dans la pêche. *Défaut : la règle de chromatique du site (Pokédex) s'applique ; le prototype ne tire plus rien.*
9. **Fin de partie** : le document dit que le jeu continue tant qu'on n'appuie pas sur arrêt. Le prototype s'arrête à la prise. *Défaut : suivre le document : après la prise (et le combat éventuel), la pêche reprend automatiquement.*
10. **Difficulté** 1-10 : réglée par le meneur ? par le lieu ? par la canne ? *Défaut : meneur, valeur 5, avec un défaut par zone dans le Pokédex ; la canne n'a pas d'effet pour l'instant.*
11. **Nombre simultané** (1-6) et **fréquence d'apparition** (15 s à 5 min) : réglages du meneur, ou valeurs fixes ? *Défaut : meneur, comme le prototype ; défaut 1 Pokémon et 1 min.*
12. **Cadence maximale d'appuis** (7,4/s) : conserver ? Elle empêche les souris à clic rapide d'être avantagées. *Défaut : oui.*
13. **Pokédex-loupe** : le garder ? *Défaut : oui, mais n'affiche que les Pokémon déjà découverts par le groupe.*
14. **Mode multi-pêcheurs** : plusieurs joueurs pêchent-ils en même temps, chacun avec sa canne, ou un seul à la fois ? *Défaut : un seul à la fois par point d'eau (comme le document : « un point d'eau »), les autres regardent.*

---

# Points communs et synthèse

- Les deux prototypes utilisent PeerJS avec le courtier public, mais pas la même version de CDN (jsdelivr pour Capture Styler, unpkg pour la pêche) ; PeerJS n'est pas dans `package.json` du site à ce jour (non vérifié, hors périmètre de cette lecture).
- Ils partagent le principe « tout dans un fichier HTML avec variables globales » ; l'extraction se fait par module pur + composant React, avec horloge et aléatoire injectés.
- La plus grosse zone d'incertitude est la pêche : le document décrit un jeu de tension (fil rouge qui casse, barre de vie) qui n'existe, dans le prototype, que pour le boss.
