# Document de consignes — Complétion de « Capture Styler »

> **Statut : document à valider. Aucun code, aucune dépendance et aucune base de données ne sont modifiés par cette étape.**

## Décisions provisoires enregistrées

- Backend : choix laissé à l'implémenteur, en privilégiant la solution la plus adaptée.
- Smartphone : les joueurs pourront choisir entre les deux versions proposées.
- Capture Styler : choix de l'architecture PeerJS/backend laissé à l'implémenteur.
- Import initial : **Pokédex uniquement**.
- Première tranche verticale : **socle + authentification + groupes**.
- Tables : un joueur peut faire partie de plusieurs tables en même temps.
- Synchronisation : le temps réel est prioritaire sur le fonctionnement hors ligne.
- Smartphone : les deux apparences (v1 et v2) sont codées, chaque utilisateur choisit la sienne.
- Noms-valises : générés selon la définition d'un mot-valise (« portmanteau » en anglais).
- Capture Styler : reprendre ce qui existe dans `capture-styler-autonome.html`, sans mode laser ni lampe torche (S7).
- Validées telles quelles : S3 (interface de traduction pour le meneur), S8 (rapport d'import), S9 (vérification côté serveur). S1, S2, S4, S5 et S6 sont laissées au choix de l'implémenteur.

Ce document transforme les ressources fournies en plan d'implémentation progressif pour un site multijoueur inspiré des jeux Pokémon, utilisé pour une partie de jeu de rôle sur table. Il privilégie des modules indépendants afin qu'une modification ultérieure sur un mini-jeu, un écran ou une mécanique n'oblige pas à reprogrammer le reste.

**Mise à jour du 24/12/2026.** `a_coder.pdf` a été relu en entier : toutes ses exigences sont maintenant reprises dans ce document (sections 13 à 20, slices 13 à 38, annexes A.6, A.7, F et G). Les nouvelles suggestions (S10 à S52) sont placées dans leur contexte et résumées, avec un lien vers chacune, à la toute fin du document. Le socle (Vite + React + Supabase), l'import du Pokédex et ses tests existent déjà dans le dépôt ; ce qui est marqué « à valider » ne doit pas être codé avant ta validation.

## Images de référence

L'image centrale doit conserver un rendu de jeu vidéo Pokémon sur table, plutôt qu'une interface d'administration.

![Disposition générale de la table](<../Pokémon Uneon/Personnages/0.0-Partie 1 - Pokemon Uneon.png>)

![Référence du Smartphone v2](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v2.png>)

![Référence du Smartphone v1](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v1.png>)

![Référence de carte](<../Pokémon Uneon/Objets/0.0-Carte officielle.png>)

![Référence de la région](<../Pokémon Uneon/Dessins/1.Bourg, vu de la plaine.png>)

![Référence du Capstick](<../Pokémon Uneon/Objets/1.1-Capstick.png>)

Ces liens pointent vers le dossier `Pokémon Uneon/` voisin du dépôt. Les 22 images intégrées à `DOCUMENT_CODAGE.docx` sont copiées dans `docs/document-codage-images/` :

**Exemple de Pokémon**

![Exemple de Pokémon](docs/document-codage-images/image22.png)

**Exemples de Smartphone**

![Smartphone 1](docs/document-codage-images/image12.png) ![Smartphone 2](docs/document-codage-images/image7.png)

**Carte de la région**

![Carte de la région](docs/document-codage-images/image21.png)

**Exemple de dessin de Rose**

![Dessin de Rose](docs/document-codage-images/image16.png)

**Exemple d'illustration d'objet**

![Illustration d'objet](docs/document-codage-images/image20.png)

**Badges d'arène**

<img src="docs/document-codage-images/image14.png" width="60"> <img src="docs/document-codage-images/image19.png" width="60"> <img src="docs/document-codage-images/image17.png" width="60"> <img src="docs/document-codage-images/image3.png" width="60"> <img src="docs/document-codage-images/image1.png" width="60"> <img src="docs/document-codage-images/image4.png" width="60"> <img src="docs/document-codage-images/image15.png" width="60"> <img src="docs/document-codage-images/image2.png" width="60"> <img src="docs/document-codage-images/image9.png" width="60"> <img src="docs/document-codage-images/image8.png" width="60"> <img src="docs/document-codage-images/image10.png" width="60"> <img src="docs/document-codage-images/image18.png" width="60"> <img src="docs/document-codage-images/image6.png" width="60"> <img src="docs/document-codage-images/image13.png" width="60"> <img src="docs/document-codage-images/image5.png" width="60">

**Exemple de personnage**

![Exemple de personnage](docs/document-codage-images/image11.png)

## Sources à conserver

- `a_coder.pdf` : objectif général, contraintes produit, import des données, langues, accès aux images et personnalisation.
- `Tutoriel.pdf` : comportements attendus des fiches personnages, du Smartphone, du PC et des interactions meneur/joueurs.
- `Mecaniques.docx` : mécaniques détaillées du jeu : rencontres, combat, capture, réputation, exploration, centre, Rangers, concours, classes, Téra et Méga.
- `Scenario.docx` : progression narrative, protagonistes, rivaux, lieux, événements et intégration des mécaniques.
- `Unean_Pokemon.xlsx` (copie jointe reçue le 03/12/2026) : référentiel Pokémon, objets, capacités, statistiques, rencontres, zones, commerces, drops, plantation et tables de combat. Les onglets ont été examinés ; l'import initial reste limité au Pokédex comme décidé.
- `Protagonistes(1).xlsx` (copie jointe reçue le 03/12/2026) : fiches de personnages, équipes, PC, Smartphones, lieux et exemples de groupes. Le nom du fichier joint diffère légèrement de celui cité dans `a_coder.pdf`, mais il s'agit de la copie fournie pour ce projet.
- `public/capture-styler-autonome.html` : prototype fonctionnel existant du mini-jeu de capture/Capstick ; il fournit la base visuelle et les interactions à extraire.
- `Pokemon_idees.txt` : idées générales du fonctionnement complet du jeu, pas entièrement explicitées dans les autres documents.
- Dossier `Pokémon Uneon/` : environ 7 396 PNG/GIF servant aux Pokémon, personnages, cartes, badges et objets.
- `public/peche-minijeu.html` : prototype existant du mini-jeu de pêche, à reprendre dans la slice 7 (S35).
- Références externes citées par `a_coder.pdf` : Bulbapedia, Poképédia et Serebii (noms étrangers, tailles, masses, familles d'évolution), Pokémon Showdown Damage Calculator et la page « Calcul des dégâts » de Poképédia (évolution future du calcul), The Spriters Resource — Pokémon Platine (sprites des cartes de zone).
- Dossiers Google Drive cités dans `a_coder.pdf` : images générales (source secondaire), personnages pouvant être pris par les protagonistes, Pokémon parasités par Métamorph de Uneon, Mechas, apparences du Smartphone et coordinateurs de concours.

## Résultat visé

Le site final doit fournir :

- Une connexion utilisateur avec pseudonyme auto-complété depuis la base.
- Des groupes/tables partageant leurs personnages, leurs cartes, leur progression, leur PC, leurs combats et leurs sauvegardes.
- Une vue principale superposant zone explorée, plateau de combat et Smartphone.
- Un meneur pouvant préparer les zones, placer les éléments, déclencher des rencontres et modifier l'état de la partie.
- Des Pokédex filtrables : officiels, Uneon, Sinnoh, formes personnalisées dans des listes personnalisées.
- Des fiches Pokémon, personnages, objets, capacités, zones, magasins, drops et rencontres.
- Les mini-jeux de Capstick, capture, pêche, plantation, bricolage, camping, concours et Pokéathlon.
- Trois langues initiales : français de France, anglais et français québécois.
- Une personnalisation utilisateur réversible de toute la mise en page.
- Un déploiement compatible GitHub Pages.
- Un filtre de phobies par utilisateur (bestioles, clowns, faucheuse, squelettes, etc.) qui floute les illustrations des Pokémon concernés.
- Une section anonyme « Proposez des améliorations ».
- Une fiche de personnage complète (création guidée, équipe de 6, sac, badges, PtdR, CT) et un Smartphone individuel par personnage.
- Une carte de zone animée (sprites, météo, cycle jour/nuit, plus tard Pokémon suiveur) servant de terrain de jeu, la zone de combat dessous et le Smartphone à droite, dans un style qui mêle jeux vidéo Pokémon et site web.
- Les autres mini-jeux et contenus de campagne de `a_coder.pdf` (minage, Casino, Team des Teams, Hameau de lait, Tower Defense, enquête, etc.), une musique par zone et par gameplay via YouTube, et un emploi du temps des joueurs.
- Après la V1 : collection de cartes, mode Nuzlocke, Dynamax/Gigamax, Poké-tactiques, EV/IV et autres langues.

Les suggestions et leur état sont résumés en fin de document, chacune avec un lien vers son contexte : voir le [Résumé des suggestions et de leur état](#resume-suggestions).

---

# Principes d'architecture

## 1. Briques élémentaires

1. `app-shell` : navigation, chargement, notifications, langue, thème.
2. `auth` : connexion, pseudonyme, mot de passe, session.
3. `groups` : création, invitation, membres, propriétaire, meneur, participants.
4. `domain/types` : types TypeScript communs pour Pokémon, Personnage, Objet, Capacité, Zone, Rencontre, Combat.
5. `domain/rules` : dégâts, affinités de types, statistiques, capture, niveau, évolution.
6. `data/adapters` : Supabase/Firebase/localStorage via une interface commune.
7. `image-resolver` : source principale locale, source secondaire Drive, bascule de session sans refaire de requête inutile.
8. `ui/primitives` : boutons, fenêtres, smartphone, cartes, modales, toast, champs, tableaux.
9. `layout/customization` : fenêtres mobiles/déplaçables, taille de police, palettes et état initial.
- `dice` : service de tirage unique (d20, d100, d1000, dé à N faces, plages de dé), à graine reproductible, journalisé ; les jets des règles restent cachés à tous, joueur comme meneur, seuls les boutons de dés de la fiche montrent leur résultat (décision du 25/12/2026).
- `game-clock` : heure du jeu, jour J+n depuis la première session, cycle jour/nuit, saisons, météo de zone (Zénith, Pluie, Grêle, Tempête de sable ou aucune).
- `i18n-names` : noms des Pokémon, capacités, talents et objets dans 12 langues (français, anglais, allemand, japonais en katakana et en rōmaji du nom déposé, coréen, italien, espagnol, portugais, chinois cantonais, chinois mandarin), avec repli sur le français.
- `visibility` : ce qu'un joueur a le droit de voir (PV exacts, statistiques, faiblesses, données adverses, mémo privé), selon son rôle et l'expertise de son dresseur.
- `audio` : sons d'interface (dont le son négatif des champs obligatoires) et lecteur de musique, avec un réglage de volume toujours accessible.
- `content-filter` : filtre de phobies appliqué par l'`image-resolver` et par toutes les listes.

## 2. Frontières modulaires

Chaque mini-jeu doit être autonome et communiquer seulement via des événements :

```text
MiniJeu.start(context)
MiniJeu.pause()
MiniJeu.resume()
MiniJeu.getState()
MiniJeu.submitResult(result)
MiniJeu.dispose()
```

Modules prévus :

- `combat`
- `encounters` (rencontres)
- `capture`
- `fishing` (pêche)
- `berry-planting` (plantation)
- `camping`
- `crafting` (bricolage)
- `trading` (échanges)
- `capstick`
- `contest` (concours)
- `pokeathlon`
- `map` (carte dynamique)
- `shop` (magasins)
- `social`
- `pc` (PC puis Centre Ranger)
- `pokedex` (Pokédex)
- `character` (création et fiche de personnage)
- `team` (équipe active, soins, montée de niveau, évolution, capacités de terrain)
- `smartphone` (coque, apparences et applications)
- `reputation` (PtdR, journal et annulation d'achat)
- `ranger-center` (missions, œufs, éclosion)
- `mining` (minage et fossiles)
- `cooking` (cuisine, dans le module `camping`)
- `events` (apparitions massives, notifications quotidiennes)
- `tera-mega` (Téracristallisation, Méga-évolution)
- `feedback` (« Proposez des améliorations »)
- `schedule` (emploi du temps)
- `music` (playlists YouTube, volume)
- `minigames/*` : football, quiz, casino, tour de combat, train, désert, Team des Teams, Hameau de lait, plongée, vol, lanternes, donjon, enquête, tower defense, théâtre, monde distorsion, arène
- `cards` (collection de cartes, après la V1)

Chaque module possède son dossier, ses composants, ses tests, ses types et sa traduction. L'écran ne doit pas connaître les détails internes d'un autre module.

Ce qui est commun aux mini-jeux n'est jamais recodé dans un mini-jeu : dégâts, capture, chromaticité, drops, temps de jeu et réputation passent par `domain/rules`, `dice`, `game-clock` et `reputation`. Chaque mini-jeu renvoie un résultat au même format (`MiniGameResult` : objets gagnés ou perdus, PtdR, Pokémon rencontrés ou capturés, niveaux, temps écoulé). Pour modifier un mini-jeu, il suffit donc d'ouvrir son dossier, son contrat et ses tests.

## 3. Ordre d'implémentation recommandé

### Brique 0 — Socle technique

**Travail**

- Initialiser un site TypeScript moderne compatible GitHub Pages.
- Ajouter un routeur statique.
- Créer les layouts Desktop/Mobile.
- Ajouter les primitives UI, la traduction et les thèmes.
- Ajouter une couche de stockage indépendante de Supabase/Firebase/localStorage.
- Ajouter les scripts de vérification et les tests unitaires.

**Tests**

- Le build produit une page directement ouvrable sur GitHub Pages.
- Les routes directes ne renvoient pas une 404.
- Les erreurs de service sont affichées sans casser la session.
- Une touche Échap ferme les fenêtres modales.
- Les écrans s'utilisent au clavier et au lecteur d'écran.

### Brique 1 — Utilisateur, groupe et sauvegarde

**Travail**

- Inscription/connexion.
- Recherche de pseudonyme pendant la saisie.
- Création d'une table.
- Invitation d'un joueur.
- Attribution meneur/joueur.
- Sauvegarde du personnage courant et du contexte de table.
- Gestion de session active/reprise.

**Tests**

- Deux utilisateurs peuvent rejoindre la même table.
- Un joueur ne peut pas modifier les données meneur.
- Un meneur peut lire et modifier les données autorisées.
- Une connexion rétablie retrouve sa table active.
- Une modification concurrente affiche une résolution stable.

### Slice verticale 1 — Capture simple d'un Pokémon

**Objectif** : valider le chemin complet avant les autres modules.

**Travail**

- Afficher une rencontre.
- Afficher le Pokémon, ses PV et ses informations simples.
- Choisir une Ball.
- Jouer un jet déterministe.
- Afficher succès/échec.
- Ajouter le Pokémon au PC ou à l'équipe.
- Sauvegarder le résultat dans la table.

**Tests**

- Calcul à 0 %, 50 % et 100 % de PV.
- Statut, niveau, Ball, bonus et titre.
- Capture de légendaire/fabuleux bloquée tant que le Capstick n'est pas amélioré.
- Une capture échouée est traçable dans l'historique.
- Un Pokémon capturé ne peut pas être dupliqué.

**Règle de référence (onglet 💥Combats et `Mecaniques.docx`, détail en annexe A.6)**

Résultat = arrondi inférieur de [d100 + bonus de Ball + arrondi((PV max − PV) / 2,7) + bonus de statut + bonus Capstick + (100 − niveau) / 3], plus un bonus additif (titre, Baie Nanab +15…). La capture réussit à partir de 90.

- Balls : Super +10 ; Hyper +20 ; Master = capture garantie ; Rapide +25 avant toute attaque ; Filet +25 contre Insecte, Eau ou Fée ; Faiblo +10, +20 ou +30 si le niveau est ≤ 20, ≤ 10 ou ≤ 5 ; Chrono +5 par tour écoulé, plafonné à +30.
- Statuts : Endormi +15 ; Paralysé ou Gelé +10 ; Empoisonné, Brûlé, Confus ou Amoureux +5.
- Capstick : +5, puis +10, +15 et +20 selon ses améliorations.
- Un Pokémon K.O. ne peut pas être capturé ; un Pokémon qui veut rejoindre l'équipe est capturé automatiquement.
- Légendaires, Fabuleux, Paradoxes et Ultra-Chimères : impossibles à capturer avant l'amélioration finale du Capstick.
- Au-delà de 6 Pokémon, la Ball reste fermée tant qu'elle n'est pas numérisée vers le PC ou le Centre Ranger avec le Capstick.

**Tests supplémentaires**

- Les exemples de l'onglet 💥Combats (lignes 17 à 38) redonnent le même résultat avec le même jet.
- Rapide Ball sans bonus après une attaque ; Filet Ball sans bonus contre un type non couvert.
- Faiblo Ball : +30 au niveau 5, +20 au niveau 10, +10 au niveau 20, 0 au niveau 21.
- Capture refusée sur un Pokémon K.O.
- Sans Capstick, le 7e Pokémon capturé reste dans une Ball fermée ; avec le Capstick, il peut être numérisé vers le PC.

### Slice verticale 2 — Combat minimal

**Objectif** : valider les règles de combat communes avant les mini-jeux.

**Travail**

- Sélectionner attaque et cible.
- Appliquer PV, précision, critique, STAB, type, statut et bonus.
- Gérer quatre attaques maximum par Pokémon.
- Sauvegarder les tours.
- Finir sur victoire, défaite ou fuite.
- Relier victoire, drops, réputation et montée de niveau.

**Tests**

- Table d'interaction des types 19 × 19, doubles types inclus.
- Critique : 20 sur un d20 séparé du jet de précision (décision du 25/12/2026).
- STAB.
- Multiplicateurs de type 0, 1/2, 1, 2 ou combinés.
- Calcul à puissance zéro, physique/spéciale et plusieurs coups.
- La fuite ne modifie pas les PV.

**Règle de référence (onglet 💥Combats et `Mecaniques.docx`, détail en annexe A.6)**

- Précision (décision du 25/12/2026) : jet de d100 ; l'attaque touche si le résultat est inférieur ou égal à la précision de la capacité (× 1,1 avec une Loupe), sinon elle rate et fait 0. Une précision « - » touche toujours, même après une baisse de précision ou une hausse d'esquive.
- Coup critique : second jet, sur un d20 ; 20 = critique (19 ou 20 avec une Griffe Rasoir, réponse du 25/12/2026), dégâts × 1,5. Le jet d'effet secondaire est un troisième jet, à part.
- Dégâts = arrondi(1,29 × ⌊(⌊⌊(niveau × 0,4 + 2) × Attaque × Puissance / Défense⌋ / 50⌋ + 2) × Bonus × multiplicateur du type 1 × multiplicateur du type 2⌋ × Météo).
- STAB (décision du 25/12/2026, comme les fiches du classeur) : × 1,25 automatique pour chaque type commun entre la capacité et le lanceur ; il s'applique en plus du Bonus.
- Bonus : multiplicateur saisi qui remplace pour l'instant objets tenus, talents, Épice bonus et modifications de statistiques.
- Météo : × 1,5 pour Feu sous Zénith, Eau sous Pluie, Glace sous Grêle et Sol sous Tempête de sable ; × 0,5 pour Eau sous Zénith, Feu sous Pluie, Plante sous Grêle et Vol sous Tempête de sable.
- Dégâts de fin de tour (réponse du 24/12/2026) : sous la Grêle, 1/16 des PV max par tour aux Pokémon qui ne sont pas de type Glace ; sous la Tempête de sable, 1/16 aux Pokémon qui ne sont ni Roche, ni Sol, ni Acier.
- Capacités en plusieurs coups (« x » ou « + » dans la puissance) : précision, critique et effet tirés pour chaque coup.
- Capacités de statut : jet de précision puis effet, sans calcul de dégâts.
- Statuts (version « tableur » de `Mecaniques.docx`) : Brûlure 1/16 des PV max par tour et Attaque × 0,75 pour les capacités physiques et spéciales (comme les fiches du classeur, décision du 25/12/2026) ; Gel 20 % de dégel par tour, dégel forcé après 5 tours ou une attaque Feu ; Paralysie 25 % de ne pas agir et Vitesse divisée par 2 ; Poison 1/8 ; Poison grave 1/16 puis 1/8, 1/4 et 1/2 ; Sommeil d3 + 1 tours ; Confusion : pari pair/impair, 1/12 des PV max si raté, 5 tours maximum ; Amour : n'attaque pas sur un résultat pair ; Malédiction 1/4 des PV max par tour. Confusion, Amour et Malédiction disparaissent en fin de combat ou au changement de Pokémon. Les dégâts de statut sont arrondis à l'inférieur, avec un minimum de 1 PV.

**Tests supplémentaires**

- Les 8 exemples de l'onglet 💥Combats (lignes 2 à 9) redonnent 8, 12, 21, 12, 34, 10, 21 et 6 dégâts, et 12, 18, 32, 18, 51, 15, 32 et 9 en critique.
- Une précision « - » touche avec précision −6 et esquive +6.
- Une capacité de 2 à 5 coups tire son nombre de coups comme dans les jeux (35 %, 35 %, 15 %, 15 %, sur un d20 : 1-7 → 2, 8-14 → 3, 15-17 → 4, 18-20 → 5) et un critique par coup.
- Sur 1 000 tours simulés avec une graine fixe, chaque statut respecte ses probabilités à ± 2 %.

### Slice verticale 3 — Zone, rencontre et Capstick

**Objectif** : transformer la base actuelle en mini-jeu extrait et réutilisable.

**Travail**

- Extraire `capture-styler-autonome.html` en composants.
- Ajouter un moteur de rendu Canvas indépendant.
- Ajouter un résolveur d'obstacles, zones, mouvements et attaques.
- Ajouter les modes visible, hautes herbes, eau, jour et nuit.
- Relier les rencontres aux tables de zones.
- Relier le résultat au combat ou à la capture.
- Conserver les lobbies et la diffusion PeerJS seulement si nécessaire.

**Tests**

- Trois joueurs voient la même cible.
- Une reconnexion ne duplique pas les boucles.
- Les obstacles bloquent les tirs conformément aux règles.
- Un Pokémon aquatique ou volant reste à sa portée autorisée.
- Les animations n'affectent pas la simulation.
- Le mode hors ligne permet au meneur de tester seul.

**Précisions issues de `a_coder.pdf`**

- Le type du Pokémon dans le mini-jeu vient du Pokédex (et non plus du nom de son illustration), de même que sa chromaticité.
- Passer au-dessus des obstacles dépend de la colonne K du Pokédex (« Volant » ou « Vole difficilement »), et non plus des types Vol, Insecte, Fée et Dragon.
- Le mode « Capture Styler » se lance depuis une section de combat, pour un dresseur qui possède un Capstick. Un Pokémon capstické donne +5 à sa capture et peut agir hors combat (déplacer ou soulever des objets lourds, détruire un obstacle, transporter des personnages, nager).
- Vers la fin du projet : Pokémon de soutien selon l'équipe du joueur et ses capacités (slice 13).

**Tests supplémentaires**

- Un Pokémon « Vole difficilement » franchit les obstacles ; un Pokémon de type Vol qui n'est pas marqué « Volant » ne les franchit pas.
- Un Pokémon chromatique au Pokédex apparaît chromatique dans le mini-jeu, quel que soit le nom de son fichier image.

## 3 bis. Feuille de route complète, de la brique aux détails

Chaque étage s'appuie sur le précédent. Une slice n'est commencée que lorsque la précédente passe tous ses tests, sauf pour ce qui est commun à plusieurs mini-jeux (règles, dés, horloge, réputation), qui est développé une seule fois, au premier étage qui en a besoin.

| Étage | Contenu | Slices et sections |
|---|---|---|
| 0. Briques élémentaires | Socle, traduction, thèmes, disposition personnalisable, dés, horloge, résolveur d'images, filtre de phobies, audio | Brique 0, §1, §10, §13, §18, §19 |
| 1. Concepts généraux | Comptes, tables, rôles, sauvegarde ; référentiels (Pokédex, types, capacités, objets, zones) ; règles (statistiques, dégâts, capture, statuts, évolution) | Brique 1, §4, §5, §11, §12, §16 |
| 2. Concepts précis | Création et fiche de personnage, équipe, PC, sac, réputation ; combat à sections et ciblage ; rencontres ; carte de zone ; Smartphone ; emploi du temps | Slices 1 à 6, §6 à §9, §14, §15, §17, §20 |
| 3. Mini-jeux du quotidien | Pêche, plantation, camping et cuisine, atelier, troc de baies, minage, football, Capstick avancé | Slices 7, 8, 9, 13, 14, 15, 16 |
| 4. Contenus de campagne | Échanges, réseau social, concours, Pokéathlon, apparitions massives, Téra/Méga, Centre Ranger, Casino, Team des Teams, Hameau de lait, zones spéciales, combat final | Slices 10, 11, 17 à 35, puis 12 |
| 5. Après la V1 | Gestion d'arène, Nuzlocke, collection et jeu de cartes, Poké-tactiques, Dynamax/Gigamax, EV/IV, nouvelles langues, recoloration des chromatiques | Slices 36 à 38, S32 |

**Jalons de livraison de la V1** (demande de l'utilisateur, 29/12/2026). Les étages ci-dessus disent dans quel ordre construire ; les jalons disent ce qui doit être jouable à chaque livraison. Chaque jalon reprend tout le précédent.

| Jalon | Objectif | Contenu |
|---|---|---|
| V0 | Jouer une séance, du Bourg Saint Fines-Herbes à la Métropole Igone exclue | Comptes, tables, rôles, journal, notes de scène ; Pokédex et référentiels ; création et fiche de personnage, équipe, sac, PC (slice 4) ; boutique (slice 5) ; rencontres complètes (slice 6) et combat (sauvages, dresseurs, capture, fuite, statuts, objets, Capstick de base) ; Centre Pokémon ; niveaux et évolution ; PtdR et titres ; horloge, jour et nuit, saisons ; dés ; carte de zone et Smartphone minimal (Pokédex, scanner, carte) ; zones V1, R1, V2, R2, V3 et R3 avec leurs rencontres, drops et magasins ; arènes du Coin Plante-au-feu (rival possible) et du Regroupement Chantier, duels d'arène et badges. Les mini-jeux de ces zones (football, atelier, minage, mission Ranger avec Miel) sont joués à l'oral par le meneur. |
| V0.1 | Jouer toute la campagne, sans les mini-jeux | Toutes les zones, arènes et champions, Ligue (Conseil des 4 puis Maîtresse) ; rivaux et leurs voies ; échanges, quêtes et réseau social (slice 10) ; apparitions massives (17) ; Téra et Méga (18) ; Centre Ranger, œufs et éclosion (19) ; Team des Teams, emprunts et Métamorph (26) ; Hameau de lait : investissement et construction (27, sans les mini-jeux des zones) ; vol vers une zone visitée (29, sans combat aérien) ; Temple des Zarbi, Monde Distorsion et combat final (31) ; campagne complète et fin de partie (12), tournoi entre joueurs. Commencer par les échanges et le réseau social (31/12). Écran de gestion des rencontres par zone pour les zones sans onglet dans le tableur. Un mini-jeu manquant est remplacé par une décision du meneur. |
| V0.2 | Jouer toute la campagne | Dans l'ordre des zones de la campagne (31/12). Un bouton du meneur passe un mini-jeu en choisissant le résultat (réussi ou raté) et les récompenses. Tous les mini-jeux de la V1 : pêche (7), plantation (8), camping, cuisine et atelier (9), concours et Pokéathlon (11), Capstick avancé et Ranch (13), troc de baies (14), minage et fossiles (15), football (16), quiz (20), Casino (21), Tour de combat (22), braquage (23), train (24), désert (25), plongée et Bateau fantôme (28), combats aériens (29), lanternes (30), donjon (32), enquête et film (33), Tower Defense (34), théâtre (35) ; mini-jeux des zones du Hameau. |
| V0.5 | Un peu tout, sauf ce qui relève vraiment de la personnalisation | Smartphone complet (contacts, appareil photo et barème, internet, mémo, horloge, réseau social), emploi du temps, musique et sons, illustrations et chromatiques, phobies, accessibilité, langues prévues en V1, recherche tolérante, export et sauvegarde, boîte à propositions, aide par écran et visite guidée, calculateur de dégâts du meneur, prologues (Cité Les Viseurs ; Commune Hiver et Mont Struosité). |
| V1 | Tout ce qui est demandé pour la V1 | La personnalisation : fenêtres déplaçables et disposition, couleurs, taille de police, thème, apparences du Smartphone, modes d'affichage (emoji ou libellés), raccourcis personnalisables, costumes et accessoires des dresseurs et des Pokémon, préférences par compte ; et tout point V1 restant de ce document. |
| V1.1 | Améliorer l'interface | Interface, graphismes et ergonomie : finitions visuelles, animations, confort d'utilisation, retours des joueurs, adaptation à la tablette puis au téléphone. |

**À faire en V1.1** (demandes de l'utilisateur, 29/12/2026 ; ne pas coder avant la V1.1)

- **Sac** : quand un objet n'a qu'une action (« Utiliser » ou « Donner »), cliquer dessus ouvre directement cette action, sans étape de choix ; retirer les points de suspension des entrées de ce menu. « Utiliser » prend le même menu que « Donner », sans l'objet tenu, mais avec les PV (selon le niveau d'expertise) et le statut en petite icône ; dans les deux menus, l'emoji du Pokémon à gauche de son nom.
- **Rappel à faire à l'utilisateur en V1.1** : « Il me manque « Lance électrique » (lien mort) et « Masques » (absent du tableur) ».
- **Affichage des caractères** (demande du 31/12/2026) : vérifier que tout ce qui peut s'afficher dans le site s'affiche correctement (textes, drapeaux, emoji, symboles, dans chaque type de champ et depuis un fichier importé), puis voir s'il faut passer les autres correctifs notés après l'essai (le réglage de polices est en place depuis le 31/12) : règles en [P.1](#p1-regles), champs en [P.4](#p4-champs), longueurs en [P.5](#p5-longueurs), reprise dans le site en [P.10](#p10-reprise). Vérifier aussi ce que l'essai n'a pas couvert ([P.9](#p9-limites)) : Firefox, Safari, Mac, téléphones.
- **Cuisine** :
  - emojis de la soupe un peu plus petits, déplacés sans être inclinés quand la soupe tourne ;
  - emojis Feu et Flocon aux extrémités du thermomètre ;
  - barre de temps qui ne ressemble pas à un curseur de réglage, à commencer par ne pas afficher son repère tant que le mini-jeu n'est pas lancé ;
  - les Pokémon attaquent le feu sous la marmite, pas l'intérieur de la marmite ;
  - trouver comment indiquer dans la soupe qu'il faut tourner plus ou moins vite ;
  - puissance et fréquence des bourrasques et des flambées selon la zone où l'on cuisine (plus tard, peut-être selon le lieu dans la zone) ;
  - ne pas proposer de donner un objet unique que le personnage possède déjà (on le retire par la croix).
- **Combat** :
  - choix du champion en lignes de 8 colonnes ; si la fenêtre est trop étroite, nombre de colonnes réduit à un nombre pair, puis 1 en dessous de 2 ;
  - retirer la précision « à la place de Solal » ;
  - en combat officiel, ne pas montrer le Pokémon du dresseur avant que le challenger ait confirmé le sien.
- **Capacités** : rendre plus visible l'encadré doré d'une capacité STAB de type Électrique, que son fond soit en dégradé ou uni.
- **Fiches Pokémon** : niveau centré dans l'étoile ; types écrits l'un au-dessus de l'autre aussi rapprochés que dans la liste du Pokédex, et un peu rapprochés du nom anglais quand il est écrit juste au-dessus ; en vue « 2 Façon jeu », revoir la disposition pour gagner de la place en hauteur.
- **Pokédex** :
  - un nom écrit exactement (hors caractères spéciaux, sans faute) ne propose que les noms qui le contiennent : « Draco » donne Draco et Dracolosse, pas Drackhaus ;
  - l'utilisateur indiquera si chaque Pokémon regarde à gauche ou à droite.
- **Illustrations** : séparer les illustrations qui contiennent plusieurs éléments distincts (dresseurs en duo, Spinda, Macronium, etc.).
- **Scènes** : mode diaporama pour certaines scènes.
- **Porte-clé au curseur** : un emoji (éventuellement une illustration) suit le curseur de la souris ; choisi dans le menu d'apparence du site. À trancher : porte-clés débloqués au fil de l'aventure ou tous disponibles dès le début.
- **PC** (demande du 01/01/2027) : améliorer son ergonomie et son affichage.
- **Changement de forme jour et nuit** (demande du 01/01/2027) : voir s'il faut réduire ses notifications, et revoir la numérotation des Pokémon qui prennent le même nom (1 et 2, comportement actuel).
- **Terrain** (demandes du 01/01/2027) : déplacements en diagonale ; graphismes vivants (remous de l'eau, vent, lumière aux fenêtres la nuit…), de Platine ou autres ; zone de jeu hors de « Personnages de la table » ; scan en déplaçant le Smartphone.
- **Tableurs** (demande du 31/12/2026) : un bouton qui met à jour les tableurs à partir du site. À trancher à ce moment-là : quels tableurs et quelles données, qui a le bouton, et comment écrire dans Google Sheets (il faudra l'API Google, écartée jusqu'ici pour l'export `.xlsx`).
- **Outils** : se renseigner sur les serveurs MCP gratuits (dont Higgsfield ?) pour les graphismes.
- **Plus tard que la V1.1** : pourcentage et/ou barre de progression du Pokédex du personnage. Dans une version plus lointaine : remplacer le diaporama d'une scène par une cinématique YouTube.

---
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

## 7. Rencontre

- Deux Pokémon visibles par zone et par jour de jeu (01/01/2027), indépendamment du nombre de joueurs.
- Un Pokémon sauvage pour chaque joueur en hautes herbes.
- Jour/nuit et eau/herbe/visible.
- Chromatique sur 777, ou sur 1000 avec le Charme Chroma.
- Chromatique persistant après évolution.
- Apparitions massives via jours, zone, notification sociale.
- Apparitions massives « en horde » (« Hexades » était une coquille) : en entrant dans la zone, 4 Pokémon de l'espèce du jour et 1 Pokémon tiré au hasard attaquent ; une seconde vague a lieu si l'on fouille les hautes herbes ; ensuite la zone redevient normale (slice 17). Les apparitions spéciales dépendent des drapeaux du scénario (Hoopa déchaîné ou relibéré, lieux construits au Hameau de lait…).

**Tests**

- Un même tirage (même graine) redonne la même rencontre : un joueur ne peut pas relancer pour obtenir mieux.
- La même espèce rencontrée plusieurs fois est gérée sans erreur de doublon.
- Les modificateurs Capstick sont cumulatifs et lisibles.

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
- Sitrus et Prine prennent 1,5 fois plus de temps (orthographe « Sitrus » retenue le 25/12/2026).
- L'engrais accélère uniquement la première maturation.
- Dans une recette, `|` signifie OU et `+` signifie ET.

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

![Maquette D : affichage sur téléphone hors combat, en combat et Smartphone ouvert](docs/maquettes/telephone-maquette-D.png)

## 11. Base de données

Recommandation : une base PostgreSQL gérée, avec authentification et RLS.

La première version doit être hébergée sur :

- GitHub Pages pour le front statique ;
- PostgreSQL/Storage/Auth sur Supabase, ou Firebase si une implémentation plus rapide est préférée.

GitHub Pages ne peut pas stocker un mot de passe ni exécuter une base. Le mot de passe doit être géré par le fournisseur d'authentification, jamais stocké chiffré dans une table locale.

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

## 12. Multilingue

- FR-FR : langue principale.
- EN : anglais.
- FR-CA : français québécois, avec les noms des Pokémon et de certains personnages en anglais, là où ils sont définis.
- Les autres langues seront ajoutées sans modifier les clés.

Utiliser un `localeKey` technique, jamais du texte français comme clé.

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

---
# Slices verticales supplémentaires

## Slice 4 — PC

Finir équipe, surnoms, stockage, niveau, type, talents, objets et PC.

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

## Slice 5 — Boutique

Afficher magasins, prix PtdR, synthèse des recettes, achats et ventes.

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

## Slice 6 — Rencontre complète

Relier zone, condition, lancer, chromatique, hautes herbes et visible.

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

## Slice 7 — Pêche

Faire tenir les dominos, récupérer rapidement, puis ouvrir le combat.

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

## Slice 8 — Plantation

Partage en table, temps de jeu, engrais, récolte et effets.

**Compléments** (détail en §8 et S19)

- Correction : les arbres à baies ne sont pas partagés seulement par la table, mais par **tous les groupes**, qui évoluent dans le même univers.
- Le pot de fleurs, lui, est personnel.
- Le titre Jardinier fait pousser les baies plus vite ; le titre Cuisinier renforce leur effet.

**Tests supplémentaires**

- Une baie plantée par la table A est visible par la table B dans la même zone.
- Le pot de fleurs d'un joueur n'est visible que de lui.

## Slice 9 — Campement et bricolage

Recettes, repas, épice temporaire, passage jour/nuit et soins.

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

## Slice 10 — Échanges, quêtes et réseau social

Contacts, amitié, publications, revanches, quêtes et échanges.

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

## Slice 11 — Concours et Pokéathlon

Inscription, performance, juges, récompense, costume et accessoires.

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

## Slice 12 — Campagne complète

Scénario, rivalités, badges, ligue, provinces débloquées, sauvegarde finale.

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
**Explication (24/12/2026)** : une « sauvegarde concurrente » serait une deuxième version de la même partie qui avance en parallèle (par exemple, rejouer un combat d'une autre façon sans perdre la première). Ma proposition : **une seule sauvegarde vivante par table**, enregistrée en continu et synchronisée en temps réel ; le meneur peut créer des **points de restauration** (avant un combat de champion, en fin de séance) et revenir à l'un d'eux, ce qui remplace la sauvegarde vivante après confirmation. Un joueur qui veut une autre aventure rejoint ou crée une **autre table**, puisque plusieurs tables simultanées sont autorisées, chacune avec sa propre sauvegarde. Les éléments du monde partagé (arbres à baies, Centre Ranger) ne sont pas concernés par la restauration. **Choix retenu : Supabase (PostgreSQL), relationnel.**

**Mise à jour (questionnaire complet du 24/12/2026)** : un même personnage peut jouer à plusieurs tables, avec la même équipe, le même sac et les mêmes PtdR. La sauvegarde est donc séparée en deux : les données du **compte** (personnage, équipe, sac, PtdR) et celles de la **table** (position, heure, Hameau, apparitions massives, journal, points de restauration). Un retour à un point de restauration remet les données de la table et les personnages qui y jouaient (fiche, équipe, PC, PtdR ; un personnage supprimé revient si son joueur est encore membre de la table) : demande de l'utilisateur à « Code », 27/12/2026, qui remplace « ne touche que les données de la table ». Un meneur ne peut annuler ou modifier que les actions faites à sa propre table ; un retour fait exception, puisqu'il change aussi un personnage commun dans ses autres tables (conséquence rappelée à l'utilisateur, voir I.7). Voir les [décisions du questionnaire complet](#questionnaire-complet).

**Récupération au choix (01/01/2027)** : le fichier de sauvegarde se recharge sur la même table. Pour ce fichier comme pour un point de restauration, le meneur choisit quoi récupérer : un élément, une section, un personnage, ou tout. Si un Pokémon récupéré est passé depuis à un autre personnage, le site montre où il est et le meneur choisit : le reprendre ou le laisser ; jamais de copie.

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
- Ordre détaillé : la feuille de route du §3 bis (étages 0 à 5). Selon tes réponses, l'import initial se limite au Pokédex et la première tranche est « socle + authentification + groupes ».
- Les briques transverses (dés, horloge, visibilité, filtre de phobies, audio, journal des PtdR) sont codées au premier étage qui en a besoin, jamais dans un mini-jeu.
- Mini-jeux du quotidien (étage 3), puis contenus de campagne (étage 4), une slice à la fois ; l'étage 5 attend la fin de la V1.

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
- Simulations à graine fixe pour les réglages à équilibrer (baies, Centre Ranger, Crystal, Casino, cartes, prix des CT) : un script par réglage, résultat versionné.
- Tests de non-fuite : vérifier les réponses réseau, et pas seulement l'affichage, pour les données cachées (PV adverses, statistiques, mémos) et les illustrations nettes des Pokémon phobiques.
- Tests de chaque mini-jeu sans affichage, grâce à la simulation séparée du dessin (S44).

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
- Chaque mini-jeu des étages 3 et 4 passe ses tests et renvoie un `MiniGameResult`.
- Aucune donnée cachée et aucune illustration phobique nette (non défloutée) n'est envoyée au navigateur d'un joueur qui n'y a pas droit.
- Les listes de données de `a_coder.pdf` (annexe G) sont dans `src/data/` et ont été relues.
- Chaque suggestion S1 à S52 est validée, refusée ou modifiée, et ce document est à jour.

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

# Annexe A — Intégration des deux classeurs fournis

Version de travail du 3 décembre 2026. Cette annexe complète le cahier existant à partir des copies effectivement jointes : `Unean_Pokemon.xlsx` et `Protagonistes(1).xlsx`. Elle ne remplace pas les documents de règles, le tutoriel ou le scénario qui restent cités dans `a_coder.pdf`.

Contrôle des pièces : 31 onglets dans `Unean_Pokemon.xlsx` ; 40 onglets dans `Protagonistes(1).xlsx` ; 22 images déjà présentes dans le document Word initial, conservées dans cette version.

## A.1 Inventaire du classeur Unean_Pokemon.xlsx

| Onglet / groupe | Dimensions | Contenu constaté | Traitement recommandé |
|---|---|---|---|
| 📕Pokédex | 1781 × 15 | Référentiel des espèces/formes, types, talents, évolutions, milieux, habitats, BST et hyperliens d'illustration. | V1 : seul onglet à importer au départ. |
| 🎁Objets | 132 × 18 | Objets, prix, effets, lieux d'obtention et ingrédients. Le PDF limite les champs métier aux colonnes A à G. | Passage suivant ; parser les recettes. |
| 📊Stats | 7103 × 26 | Formule de statistiques par niveau et blocs de capacités apprenables/talents. | Après le Pokédex ; convertir en règles et learnsets. |
| ❗Rencontres | 25 × 21 | Correspondance zones, sections, conditions de rencontre, niveaux et drops. | Après zones et référentiel Pokémon. |
| 💥Combats | 157 × 16 | Calculs de dégâts/capture et matrice d'interaction des types. | Ne pas importer les formules brutes ; réimplémenter et tester (annexe A.6). |
| 🌱Plantation | 24 × 5 | Journal des plantations par zone, baie, engrais et jour de jeu. | Activité ultérieure ; état partagé entre les groupes. |
| 🎰Casino | 161 × 9 | Objets et Pokémon proposés au Casino, avec prix et effets. | Après validation de la monnaie du Casino (S42). |
| Répartition Pokémon | 597 × 15 | Répartition et tirages calculés à partir des tables de zones. | Feuille de calcul dérivée ; ne pas importer telle quelle. |
| Onglets de zones, Drops et Magasins | plusieurs onglets | Bourg Saint Fines-Herbes, Plaine Conscience, Coin Plante-au-feu, Forêt Alizé, Regroupement Chantier, Mine de rien, Métropole Igone, Cité Les Viseurs, Commune Hiver, ainsi que les onglets Drops/Magasin associés. | Importer plus tard comme données relationnelles par zone. |

## A.2 Mapping du Pokédex

La feuille 📕Pokédex contient 1754 lignes de données, des lignes 22 à 1781. Les 21 premières lignes sont des éléments indicatifs et statistiques, non des Pokémon à importer. Les colonnes B et O sont également indiquées comme non métier dans `a_coder.pdf`.

| Colonne | Donnée | Règle d'import |
|---|---|---|
| A | Vrai N° / ID | Conserver l'identifiant source ; produire un identifiant technique stable et unique après qualification de la région/forme (S10). |
| C | Illustration chromatique | Conserver l'hyperlien et le type de variante ; ne pas stocker le binaire dans PostgreSQL. |
| D | Illustrations supplémentaires | Variantes attaquant, mâle/femelle ou autres ; stocker comme variantes d'asset. |
| E–F | Nom français / anglais | Noms localisés ; les autres langues prévues sont à enrichir ultérieurement (S11). |
| G–H | Type 1 / Type 2 | Valeurs du projet faisant autorité ; types possibles listés dans `a_coder.pdf`, dont Divin. |
| I | Talent | Gérer le talent par défaut et le talent Starter lorsqu'il est mentionné. |
| J | Évolution | Séparer niveau et objet évolutif ; conserver les cas spéciaux à qualifier (question 5). |
| K | Milieu | Capacités de déplacement (nage, vol, vol difficile, etc.) en attributs explicites. |
| L | Info | Description de Pokédex. |
| M | Habitat | Indice d'habitat ; la relation détaillée de rencontre provient des onglets Rencontres/zones. |
| N | BST | Six valeurs dans l'ordre PV, Attaque, Défense, Attaque spéciale, Défense spéciale, Vitesse. |

Le modèle cible doit distinguer espèce, forme et individu possédé. Une forme de jour/nuit, saisonnière, régionale, Méga ou Gigamax ne doit pas être fusionnée dans l'espèce de base si elle possède un type, un BST, une illustration ou une évolution différente.

Le PDF demande d'ajouter les préfixes U pour les Pokémon d'Uneon et S pour ceux de Sinnoh. Cette règle doit être appliquée après classification de la ligne ; le champ A brut ne suffit pas toujours à distinguer les variantes. Garder `source_id` et `canonical_id` séparés.

## A.3 Types, statistiques et capacités

La liste projet mentionnée dans `a_coder.pdf` comprend Acier, Combat, Dragon, Eau, Électrique, Fée, Feu, Glace, Insecte, Normal, Plante, Poison, Psy, Roche, Sol, Spectre, Ténèbres, Vol et Divin. Employer « Électrique » dans le projet ; ne pas remplacer les types personnalisés par les types officiels.

Dans 📊Stats, les lignes 1 à 9 décrivent le calcul V1 des statistiques depuis les BST. La feuille illustre les formules suivantes (avec arrondi inférieur/FLOOR) :

```text
PV = floor((floor(2 × BST_PV × niveau / 100) + niveau + 10) × 1,23)
Autre statistique = floor((floor(2 × BST × niveau / 100) + 5) × 1,27)
```

Ces coefficients et cette formule sont ceux du classeur du projet, pas une formule Pokémon officielle. Le PDF demande de conserver ce calcul en V1 et de reporter EV/IV à plus tard. Exemple vérifié : Gourmelet, BST 50/50/45/30/40/39, niveau 5 → 24/12/11/10/11/10.

À partir de la ligne d'en-tête de 📊Stats, les données de capacités comprennent le Pokémon/talent auquel le bloc s'applique, le niveau d'apprentissage, le nom français, le type, la catégorie, la puissance, la précision et l'effet. Le PDF indique : si une capacité n'a pas de catégorie explicite, la traiter comme Statut ; si le type ou l'effet d'une capacité varie dans plusieurs lignes, retenir la dernière ligne pour cette capacité ; une capacité multi-coups doit gérer ses jets et effets coup par coup.

Les colonnes d'aide/calcul de la feuille ne doivent pas être importées comme données de référence (voir l'avis en A.7). Les capacités réapprenables hors combat et les CT doivent être représentées séparément des quatre emplacements de capacités actives d'un Pokémon.

## A.4 Objets, recettes, rencontres, drops et zones

- 🎁Objets : importer les colonnes A à G seulement. A = emoji/illustration, B = nom français, C = nom anglais, D = prix en PtdR, E = effet, F = lieu d'obtention, G = ingrédients. Dans les recettes, « | » signifie OU, « + » signifie ET ; les quantités indiquent le nombre d'exemplaires.
- Prix (tmp) : le PDF présente la formule indicative 400 + puissance × (puissance − 30), avec ajustement selon l'effet positif ou négatif. Ne pas figer ce calcul de prix sans validation (S28).
- 🌱Plantation : A = zone, B = baie (sans le préfixe « Baie »), C = engrais, D = jour de plantation (« J » + numéro de jour). Les plants sont partagés entre les groupes. Le PDF précise un maximum de trois baies par arbre, sauf Sitrus et Prine (deux), et demande de simuler les durées (S19).
- ❗Rencontres : normaliser les plages de dé, l'ID du Pokémon, le niveau, la zone, la section/milieu et les conditions (visible, hautes herbes, eau, jour/nuit/saison). Les lignes de combats de dresseurs doivent être distinguées des rencontres sauvages.
- Drops [IDZone] : convertir les plages de dé en tables de butin liées à une zone et à un événement de fin de combat. La ligne « CT (diverses) » n'est pas importée (31/12/2026) : ses faces quittent le dé et les plages suivantes se resserrent (dés de 309 faces en V1, 333 en V2, 113 en V3, 117 en V4).
- Magasins [IDZone] : distinguer les lieux interactifs des objets vendus. Le séparateur de bloc est le marqueur M blanc en colonne A ; ne pas créer une table de base de données pour chaque panneau ou lieu décoratif.
- 🎰Casino : les prix d'objets/Pokémon sont à simuler. Le document source laisse ouverte l'utilisation d'une monnaie séparée « jetons » ; aucune vente n'est prévue au Casino.
- 💥Combats : les données décrivent niveau, statistique d'attaque, puissance, type, nombre de coups, bonus, météo, défense, double type et critique. La capture dépend du jet, des PV restants, de la Ball, du Capstick, du statut, du niveau et d'un bonus éventuel. Les Pokémon Légendaires/Fabuleux ne sont pas capturables avant l'amélioration finale du Capstick.

## A.5 Contrôles de qualité détectés dans Unean_Pokemon.xlsx

| Contrôle | Résultat observé | Action avant import |
|---|---|---|
| Lignes Pokémon | 1754 fiches (noms FR et EN renseignés dans toutes les lignes analysées). | Préserver chaque ligne ; vérifier formes et identifiants. |
| Monotypes / multitypes | 317 lignes sans type secondaire et 1437 avec type secondaire ; le résumé de la feuille affiche 323 monotypes et 1 437 multitypes. | Écart de 6 entre le résumé et les lignes ; recalculer le compteur. |
| IDs dupliqués | 9 groupes : 66, 67, 68, 463, M359F, M359T, 405, 937S, 936F | Résoudre les collisions sans écraser les formes ; conserver l'ID source. |
| BST manquants | 16 lignes. | Compléter ou marquer explicitement comme non calculable. |
| BST atypiques | 2 valeurs non conformes à six nombres séparés par des points-virgules. | Cas identifiés : Motisma Glitch (texte descriptif) et Superdofin (deux séquences de BST séparées par « / »). |
| Valeurs de type hors liste | Psy/Glace/Feu/Électrique (2) ; (mêmes types mais avec les attaques et STAB de l'autre de la paire aussi) (2) ; Stellaire (3) | Stellaire : 20e type, tranché (annexe I.6). Les autres valeurs restent à qualifier. |
| Hyperliens d'illustration | 1 754 liens principaux en colonne E ; 1 752 en C ; 194 en D. | Tester les liens et conserver la variante/source ; prévoir un rapport de liens cassés. |
| Formules et erreurs exportées | 0 cellule-formule ; 1 763 #N/A et 3 #REF! dans les valeurs calculées du fichier exporté. | Ne pas importer les erreurs ni dépendre des formules Google Sheets ; réécrire les règles en code et tester. |

Les neuf groupes d'IDs dupliqués repérés sont 66, 67, 68, 463, M359F, M359T, 405, 937S et 936F. Plusieurs semblent correspondre à des variantes Sinnoh, Méga ou Gigamax, mais leur résolution doit suivre la règle d'identification du projet et non une déduction automatique.

Les valeurs hors liste et les BST atypiques sont des anomalies à examiner, pas des corrections à effectuer silencieusement. L'import doit produire un rapport ligne par ligne et permettre une validation humaine.

## A.6 Formules de l'onglet 💥Combats (relues le 24/12/2026)

**Dégâts** (cellule K2, recopiée sur les lignes 2 à 9) :

```text
Dégâts  = arrondi(1,29 × ⌊(⌊⌊(Nv × 0,4 + 2) × Atq × Puiss / Déf⌋ / 50⌋ + 2) × Bonus × mult1 × mult2⌋ × Météo)
Critique = arrondi(Dégâts × 1,5)
Météo   = 1,5 : Feu sous Zénith, Eau sous Pluie, Glace sous Grêle, Sol sous Tempête de sable
          0,5 : Eau sous Zénith, Feu sous Pluie, Plante sous Grêle, Vol sous Tempête de sable
          1   : sinon (Rien)
mult1, mult2 = multiplicateurs de la table des types (N1:P157) contre chaque type de la cible
```

Les 8 exemples du tableur, qui serviront de tests (une seule frappe par ligne) :

| Ligne | Nv | Atq | Puiss. | Type de la capacité | Bonus | Météo | Déf. | Types de la cible | Dégâts | Critique |
|---|---|---|---|---|---|---|---|---|---|---|
| 2 | 15 | 30 | 50 | Eau | 1 | Zénith | 24 | Plante / Feu | 8 | 12 |
| 3 | 18 | 30 | 50 | Vol | 1,1 | Rien | 35 | Glace | 12 | 18 |
| 4 | 24 | 27 | 60 | Ténèbres | 1,5 | Rien | 41 | Acier / Sol | 21 | 32 |
| 5 | 11 | 20 | 55 | Feu | 0,8 | Rien | 13 | Vol / Fée | 12 | 18 |
| 6 | 10 | 24 | 50 | Roche | 1,2 | Rien | 16 | Feu / Plante | 34 | 51 |
| 7 | 12 | 20 | 40 | Eau | 1 | Rien | 17 | Poison / Ténèbres | 10 | 15 |
| 8 | 11 | 20 | 40 | Eau | 1 | Rien | 17 | Feu / Fée | 21 | 32 |
| 9 | 10 | 17 | 40 | Normal | 1 | Rien | 21 | Ténèbres / Poison | 6 | 9 |

Vérification à la main de la ligne 2 : (15 × 0,4 + 2) × 30 × 50 / 24 = 500 ; 500 / 50 = 10 ; 10 + 2 = 12 ; × 0,5 (Eau contre Plante) × 2 (Eau contre Feu) = 12 ; × 0,5 (Eau sous Zénith) = 6 ; × 1,29 = 7,74, arrondi à 8 ; critique : 12.

**Capture** (cellule A17, lignes 17 à 38 ; le d100 est en C15) :

```text
Résultat = ⌊d100 + Ball + arrondi((PV max − PV) / 2,7) + Statut + Capstick + (100 − Nv) / 3⌋ + Bonus
Ball    : Super +10, Hyper +20, Master +100, Rapide +25, Filet +25, Chrono +30 (retenu : +5 par tour, plafonné à +30),
          Faiblo +10 si Nv ≤ 20, +10 de plus si Nv ≤ 10, +10 de plus si Nv ≤ 5
Statut  : Endormi +15 ; Paralysé, Gelé +10 ; Empoisonné, Brûlé, Confus, Amoureux +5
Capture réussie si Résultat ≥ 90 (Mecaniques.docx)
```

Exemples du tableur avec un d100 de 51 :

| Ligne | PV / PV max | Ball | Statut | Nv | Bonus | Résultat | Avec le seuil de 90 |
|---|---|---|---|---|---|---|---|
| 17 | 5 / 35 | Poké Ball | Rien | 10 | +10 (titre) | 102 | Capturé |
| 18 | 7 / 51 | Poké Ball | Rien | 18 | — | 94 | Capturé |
| 19 | 100 / 100 | Poké Ball | Rien | 15 | +18 (titre) | 97 | Capturé |
| 21 | 2 / 61 | Poké Ball | Rien | 15 | — | 101 | Capturé |
| 22 | 19 / 38 | Poké Ball | Paralysé | 8 | — | 98 | Capturé |
| 23 | 1 / 18 | Poké Ball | Rien | 3 | — | 89 | Échec |
| 24 | 8 / 44 | Poké Ball | Brûlé | 14 | +9 | 106 | Capturé |

## A.7 Colonnes « indicatives » de l'onglet 📊Stats : avis demandé par `a_coder.pdf`

`a_coder.pdf` demande de signaler les colonnes B, C et K et suivantes qui paraîtraient utiles. Avis après examen (en-tête en ligne 10) :

| Colonnes | Contenu observé | Avis |
|---|---|---|
| B | Notes ponctuelles : précisions de talent, « evonuit pyro ment noct », « Mothracite »… | Ne pas importer. Les notes utiles deviennent des remarques du rapport d'import. |
| C | Qualificatifs de forme : U (109), f (29), m (27), 1m (20), nuit (19), jour (14), ? (9), S (8), « <-- » (5), défaut (4) | **Pertinente pendant l'import** : elle indique à quelle forme (Uneon, femelle, mâle, nuit, jour, Sinnoh…) rattacher un bloc de capacités. Elle n'est pas stockée telle quelle ; les « ? » sont signalés. |
| K à M | En-têtes « Tous les talents » / « Toutes les attaques », conditions « si pas Tête de Roc » / « sauf avec Tête de Roc », listes de comparaison à partir de la ligne 3119 | **Pertinente** : les conditions liées à un talent deviennent un champ « condition » de la capacité ; les listes complètes servent de contrôle (aucune capacité ni aucun talent inconnu). |
| N, U à Z | Vides | Rien à faire. |
| O à T | Une seule ligne déplacée (ligne 2891, Étreinte) | À corriger dans le tableur, ou à rattacher au bon bloc pendant l'import. |

**Réponses (24/12/2026)** : colonnes B et K à M, tu seras interrogé case par case pendant l'import ; colonne C, utilisée à l'import ; colonnes O à T, la ligne « Étreinte » est ignorée.

# Annexe B — Intégration du classeur Protagonistes(1).xlsx

Le classeur comprend 40 onglets. Il regroupe des données de lieux, le PC commun, un modèle de fiche vierge, des exemples, des fiches de personnages et plusieurs variantes de Smartphone. Il s'agit d'un modèle de travail orienté tableur, pas d'un schéma relationnel directement réutilisable.

## B.1 Onglets et rôles observés

| Onglet | Dimensions | Rôle |
|---|---|---|
| 🏙️Ville | 719 × 7 | Liste de lieux, objets, magasins, interactions et données de ville. |
| 🪧Lieu | 63 × 26 | Vue de lieu/zone, lieux intéressants, cartes, rencontres et magasins. |
| 💻PC | 1994 × 37 | Registre consolidé des Pokémon de chaque dresseur, y compris les PNJ. |
| 📄Vide | 191 × 37 | Modèle de fiche de personnage à dupliquer. |
| 🧒 Exemple | 188 × 16 | Fiche d'exemple : personnage, inventaire, Pokémon, capacités et calculs. |
| Onglets Smartphone | 6 onglets | Contacts, Pokédex, habitat, PC/Centre Ranger, cartes et vues adaptées aux groupes. |
| Fiches individuelles | Onglets nommés par personnage | Données de personnage et blocs d'équipe ; les blocs observés se répètent par emplacement. |

## B.2 Données du PC et des Pokémon possédés

La feuille 💻PC présente les noms de dresseurs en ligne 1 (à partir de la colonne E) et organise les informations de Pokémon par blocs. Le PDF donne le mapping de référence suivant :

- A2 : numéro de ligne source du Pokémon dans le Pokédex ; A3 : emoji ; B3 : surnom ; C3 : espèce ; D3 : sexe ; E3 : dresseur propriétaire.
- C4 : niveau ; D4 : chromaticité ; B5/C5 : double type ; C6 : talent ; D6 : description du talent.
- C7:I11 : faiblesses, résistances et immunités calculées depuis les deux types. Deux faiblesses x2 donnent x4 ; deux résistances x0,5 donnent x0,25 ; faiblesse et résistance s'annulent ; l'immunité x0 prévaut.
- B12:B17 : statistiques au niveau courant dans l'ordre PV, Attaque, Défense, Attaque spéciale, Défense spéciale, Vitesse ; D12:D17 contient les BST de référence.
- F11/H11 : illustrations principales et secondaires ; les hyperliens sont référencés en E12/E13 selon la chromaticité.

Dans l'application, ces champs doivent devenir une instance `owned_pokemon` liée à un dresseur et à une campagne. Les types et caractéristiques doivent être stockés ou résolus à partir de la forme réellement possédée ; ne pas les recalculer depuis le nom officiel de l'espèce.

## B.3 Fiches de personnages et blocs d'équipe

Les fiches individuelles combinent identité du dresseur (âge, titre et effet, badges, PtdR, résumé), inventaire (Balls, soins, baies, trésors, leurres, canne à pêche, CT, objets tenus et pierres évolutives), Pokémon d'équipe et calculs de combat.

Sur les fiches 🔌Kylian, 🐇Purple et 🦖Yellow, les blocs Pokémon commencent aux lignes 11, 40, 69, 98, 127 et 156 : six emplacements de 29 lignes. Chaque bloc regroupe l'identité de l'individu, niveau, types, statut, talent, faiblesses/résistances, objet tenu, PV/statistiques, quatre capacités et des zones de calcul d'attaques faites/reçues.

Le modèle cible doit séparer les éléments actuellement juxtaposés dans la fiche : `character`, `campaign_membership`, `owned_pokemon`, `team_slots`, `inventory_items`, `held_items`, `move_slots`, `badges`, `reputation_ledger`, `status_conditions` et `combat_log`. Les calculs affichés dans les fiches ne doivent pas être stockés comme vérité métier.

## B.4 Fixtures de validation tirées des fiches

Les exemples suivants servent de tests de non-régression et illustrent les types personnalisés réellement écrits dans le classeur. Ils ne doivent pas être corrigés selon les types officiels des espèces.

| Fiche | Pokémon / niveau | Type(s) du classeur | Talent et capacités représentatives |
|---|---|---|---|
| Kylian | Prime — Élekid, niv. 21 | Électrique | Statik ; Poing Éclair, Cage Éclair, Bluff, Onde de Choc. |
| Kylian | Mustébouée ?, niv. 16 | Eau / Glace | Glissade ; Aqua-Jet, Éclats Glace. |
| Purple | CR7 — Lapyro, niv. 21 | Feu | Libéro ; Charge, Double Pied, Nitrocharge, Bluff. |
| Purple | Ptitard ?, niv. 8 | Eau / Vol | Cuvette ; Pistolet à O, Charge, Tornade, Siphon. |
| Purple | Dragon céleste — Magicarpe de rivière mâle, niv. 10 | Dragon / Eau | Agitation ; Trempette, Groz'Yeux, Grimace, Arrogance. |
| Yellow | Menos — Embrylex, niv. 21 | Spectre / Roche | Tête de roc ; Tranche-Nuit, Charge Os, Abattage, Griffe Ombre. |
| Yellow | Petit Boss — Mordudor, niv. 20 | Fée | Bons bonbons ; Halloween, Un bonbon ou un sort, Protection, Mur Lumière. |
| Yellow | Électrochaise — Élecsprint, niv. 26 | Feu / Spectre | Corps Ardent ; Calcination, Cortège Funèbre, Zénith, Onde Folie. |
| Yellow | Le GOAT — Magicarpe de mer, niv. 20 | Spectre / Eau | Phobique ; Danse Pluie, Arrogance, Entrave, Étonnement. |

## B.5 Smartphone, lieux et interaction

- Les onglets Smartphone montrent des contacts, les Pokémon déposés au Centre Ranger/PC, une fiche Pokédex (nom, illustration, types, talent, évolution, faiblesses/résistances, habitat) et une liste des Pokémon présents dans la zone.
- Le Smartphone doit être une interface de consultation de services métier, pas une copie de formules IMPORTRANGE. Les contacts, notes privées, carte, horloge, appareil photo, scanner et notifications doivent avoir des permissions et des données distinctes.
- 🏙️Ville et 🪧Lieu sont des sources de contenu pour les lieux, magasins, objets, panneaux, hautes herbes, points d'eau, jardins, écoles et interactions. Les zones de carte du site doivent être modélisées séparément des textes descriptifs de la feuille.

## B.6 Formules et qualité d'export du classeur Protagonistes

Dans la copie Excel reçue, 9847 cellules contiennent une formule. Les fiches s'appuient largement sur des fonctions Google Sheets et des IMPORTRANGE ; les fonctions exportées ne constituent pas une logique portable pour le site. Les valeurs en cache contiennent 277 erreurs : #N/A : 5, #DIV/0! : 135, #REF! : 127, #VALUE! : 10.

Conséquence : les classeurs servent de source fonctionnelle et de jeux d'essai, mais les formules doivent être traduites en fonctions métier testables. Ne jamais importer #REF!, #DIV/0!, #VALUE! ou #N/A comme des valeurs de jeu. Les résultats calculés dans l'application doivent être validés par comparaison avec des exemples manuels et les valeurs non erronées du classeur.

# Annexe C — Pipeline d'import et tests associés

- Conserver une copie source immuable des deux fichiers, avec date, nom exact, empreinte de fichier et numéro de lot d'import.
- Importer d'abord le Pokédex uniquement, conformément à la décision déjà enregistrée dans le document. Les autres feuilles restent des sources de spécification pour les slices ultérieures.
- Créer une zone de staging : parser les lignes, conserver les numéros de ligne source, signaler les erreurs et produire un rapport avant toute publication.
- Normaliser les identifiants sans perdre `source_id` ; résoudre les doublons, les formes Sinnoh/Méga/Gigamax et les préfixes U/S avant de rendre l'ID unique.
- Conserver les types projet tels quels ; toute valeur inconnue ou composée est mise en quarantaine pour validation, jamais remplacée par un type officiel.
- Valider les BST : exactement six valeurs numériques, sauf règle de forme documentée ; signaler les valeurs absentes et spéciales.
- Stocker les hyperliens d'images comme références d'assets et tester l'accessibilité ; les images ne sont pas intégrées dans PostgreSQL.
- Créer les tests de référence à partir des exemples de fiches : types, talent, niveau, PV, statistiques, quatre capacités, objet tenu, chromaticité et calculs de dégâts.
- Vérifier l'idempotence : importer deux fois le même lot ne doit ni dupliquer les Pokémon, ni ajouter deux fois des objets, ni modifier la progression d'une campagne.
- Publier uniquement après validation du rapport et comparaison des volumes.

## C.1 Tests concrets à ajouter

| Test | Résultat attendu |
|---|---|
| Pokédex : 1 754 lignes sources | Les 1 754 lignes sont conservées en staging ; aucun ID dupliqué n'est écrasé. |
| Types personnalisés | Les types Kylian/Purple/Yellow restent exactement ceux des fiches, même s'ils diffèrent des données officielles. |
| BST | Les six valeurs sont parsées dans le bon ordre ; les 16 absences et deux valeurs atypiques remontent dans le rapport. |
| Formes et identifiants | Les 9 groupes d'IDs dupliqués sont signalés et résolus explicitement avant contrainte d'unicité. |
| Capacités | Type, catégorie, puissance, précision, effet et méthode d'apprentissage sont conservés ; quatre emplacements actifs maximum par individu. |
| PC | Le propriétaire et le dresseur sont conservés lors d'un transfert équipe/PC ; aucune duplication d'instance. |
| Formules exportées | Aucune cellule d'erreur Excel n'est importée comme valeur métier. |
| Images | L'illustration principale et les variantes chromatiques/secondaires sont résolues par ID et variante, jamais par supposition sur le nom de fichier. |

# Annexe D — Documents cités dans a_coder.pdf mais non récupérés

Les liens ci-dessous sont bien inscrits dans `a_coder.pdf`. Leur ouverture a été tentée le 3 décembre, mais le contenu Google Docs/Drive n'a pas pu être lu par les outils disponibles. Cela ne permet pas de conclure que les fichiers sont privés. La mise à jour du 24/12/2026 (D.2) change cette situation.

| Ressource citée | URL indiquée dans a_coder.pdf | Statut au 3 décembre |
|---|---|---|
| Tutoriel.pdf | https://docs.google.com/document/d/1Tx4EjIKxfxnS2dPDTIKdX9cyHpmBGebr4CKAK0RU6CU/edit?tab=t.0#heading=h.4udc4lml184x | Lien repéré ; contenu non accessible. |
| Règles.docx / Mécaniques.docx | https://docs.google.com/document/d/1WNscGSZ0t6ZVjLVkY6P-ranL1FAoPzZlK4f_RbR-LyU/edit?tab=t.0 | Lien repéré ; contenu non accessible. Le PDF emploie les deux noms pour la même URL. |
| Scenario.docx | https://docs.google.com/document/d/1sG2yvAO5hxjzq71JKTn6kENDOKqWSx8ra-4nwjEi-UY/edit?tab=t.0 | Lien repéré ; contenu non accessible. |
| Pokemon_idees.txt | https://docs.google.com/document/d/1BhUxJS_-ZsHsgC0qdXo0S4athCuOyyjs1FNgXR_bRww/edit?tab=t.0 | Lien repéré ; contenu non accessible. |
| capture-styler-autonome.html | Aucune URL directe exploitable repérée dans le PDF. | Prototype local cité mais non joint. |

## D.1 Points restant à confirmer avant l'import définitif

- Identifiants dupliqués : corrigés dans le tableur ; le Pokédex réimporté (1 788 entrées) n'a plus aucun numéro en double (vérifié le 25/12/2026).
- Stellaire : tranché, c'est un vrai type, le 20e (annexe I.6, « Type Stellaire »). Plus aucune cellule de type contenant plusieurs types ou une note dans le Pokédex réimporté (vérifié le 25/12/2026).
- Compléter ou documenter les 16 BST absents et les deux BST atypiques (Motisma Glitch et Superdofin).
- Compteur de monotypes : écart ignoré, le compteur du résumé du tableur n'est pas fiable (décision de l'utilisateur, questionnaire 34).
- Évolutions conditionnelles et variations saisonnières/jour-nuit : tableau validé le 24/12/2026 (annexe H, réponse à la question 5).
- Fournir les documents Tutoriel, Mécaniques/Règles, Scenario, Pokemon_idees et le prototype HTML si leur contenu doit être intégré au cahier avant validation finale (fait : voir D.2).

## D.2 Mise à jour du 24/12/2026

Tous les documents cités sont maintenant dans le dépôt : `Tutoriel.pdf`, `Mecaniques.docx` (le même document que « Règles.docx »), `Scenario.docx`, `Pokemon_idees.txt`, `capture-styler-autonome.html`, `Protagonistes.xlsx` et `Unean_Pokemon.xlsx`.

- Utilisés dans cette mise à jour : `a_coder.pdf` en entier, les onglets 💥Combats et 📊Stats de `Unean_Pokemon.xlsx`, et les passages de `Mecaniques.docx` qui précisent ce que décrit `a_coder.pdf` : attaque, altérations d'état, capture, pêche, camping, échanges, concours, centres, arènes, Téracristallisation, Méga-évolution, apparitions massives et classes de dresseur.
- Pas encore intégrés : `Tutoriel.pdf`, `Scenario.docx` et `Pokemon_idees.txt`. Ils le seront dans les slices qui en dépendent (fiches, scénario, niveaux des zones), avec validation préalable (question 6).

# Annexe E — Sources et limites de cette mise à jour

Sources effectivement relues le 3 décembre : `a_coder.pdf` (notamment pages 2 à 7 pour le modèle du Pokédex, objets, statistiques, rencontres et combats ; pages 10 à 13 pour Protagonistes, PC, fiches et interactions), `Unean_Pokemon.xlsx` et `Protagonistes(1).xlsx`.

Cette mise à jour complète le document de consignes ; elle ne modifie aucun classeur source, ne lance aucun import en production et ne valide pas les règles qui nécessitent les documents distants manquants.

Les volumes, erreurs et anomalies chiffrés sont ceux observés dans les copies .xlsx jointes le 03/12/2026. Ils peuvent différer de l'état actuel des Google Sheets d'origine.

**Complément du 24/12/2026** : relecture complète de `a_coder.pdf` (texte extrait page par page), des onglets 💥Combats et 📊Stats et des passages de `Mecaniques.docx` cités en D.2. Les exemples de dégâts et de capture ont été recalculés à la main (annexe A.6). Les contradictions trouvées sont posées dans les [nouvelles questions de clarification](#nouvelles-questions). Aucun code, aucun classeur et aucune base de données n'a été modifié.

# Annexe F — Couverture de a_coder.pdf

Chaque passage de `a_coder.pdf` et l'endroit du document où il est traité.

| Passage de `a_coder.pdf` | Traité dans |
|---|---|
| Consignes de rédaction : ordre et tests, de la brique aux détails, slices verticales, modularité, suggestions à valider, résumé avec liens, images de référence, questions | §1 à §3 bis, suggestions dans leur contexte, [résumé](#resume-suggestions), images de référence, [nouvelles questions](#nouvelles-questions) |
| Connexion, pseudonyme auto-complété, mot de passe chiffré | Brique 1, §11, S22 |
| Groupes (« tables ») et données partagées | Brique 1, §11, S1 (explication des sauvegardes) |
| Phobies | §13, S23 |
| Langues FR-FR, EN et FR-CA | §12 |
| Affichage personnalisable et réinitialisation | §10 |
| Terrain « carte de la zone », zone de combat, Smartphone à droite | §8, §10, S18 |
| « Proposez des améliorations » anonyme | §13, S24 |
| Images : source principale, source secondaire, bascule par session | §18, S5, S31 |
| 📕Pokédex (colonnes A à N, données à compléter) | §4, §5, A.2, S10, S11 |
| 🎁Objets et Prix (tmp) | §17, S28 |
| 🌱Plantation | §8, slice 8, S19 |
| 📊Stats | §16, A.3, A.7, S27 |
| ❗Rencontres, onglets de zones, Drops, Magasins | §7, §17, slices 5 et 6, S17 |
| 💥Combats | Slices 1 et 2, A.6 |
| 🎰Casino | Slice 21, S42 |
| 🪧Lieu (carte, magasin, rencontres, baies, football, atelier, échanges) | §8, slices 5, 10 et 16 |
| 💻PC | §15, slice 4, B.2 |
| Fiches de personnages et écran de création | §14, S25 |
| Équipe active, objets tenus, statuts, K.O. | §6, §15 |
| Capacités apprenables et CT | §16, S27 |
| Smartphone (scanner, contacts, Pokédex, applications) | §5, §9, S20, S21 |
| Pokédex « à l'échelle » et scan de zone | §5, S13 |
| Emploi du temps | §20, S34 |
| Scénario (prologues, enfants et adultes) | Slice 12, question 6 |
| Cartes avec sprites, CS, surf, ellipse | §8, S15, S18 |
| Combats et combats multi | §6, S14, S15, S16 |
| Réputation et journal des achats | §17, S30 |
| Jardinage | §8, S19 |
| Pêche | Slice 7, S35 |
| Troc de baies | Slice 14 |
| Camping et cuisine | Slice 9, S36 |
| Capstick | Slices 3 et 13 |
| Centre Ranger, reproduction, éclosion | §15, slice 19, S26 |
| Bricolage | §17 |
| Minage et fossiles | Slice 15, S39 |
| Téracristallisation et Méga-évolution | §16, slice 18 |
| Braquage | Slice 23, S44 |
| Concours | Slice 11, S38 |
| Quiz | Slice 20, S41 |
| Casino et arcades | Slice 21, S42 |
| Tour de combat | Slice 22, S43 |
| Échanges | Slice 10, S37 |
| Apparitions massives | §7, slice 17 |
| Course-poursuite en train | Slice 24 |
| Chaleur du désert | Slice 25 |
| Team des Teams, emprunts, Métamorph de Uneon | Slice 26 |
| Pokéathlon | Slices 11 et 16, S40 |
| Poké-tactiques | Slice 38, S51 |
| Hameau de lait | Slice 27, S45 |
| Plongée et Bateau fantôme | Slice 28 |
| Vol retour et combats aériens | Slice 29 |
| Festival de lanternes | Slice 30, S46 |
| Ranch | Slice 13 |
| Temple des Zarbi, Monde Distorsion, combat final | Slice 31 |
| Dynamax/Gigamax | Slice 38 |
| Forêt Donjon Mystère | Slice 32, S47 |
| Enquête, film, Mechas | Slice 33, S48 |
| Tower Defense | Slice 34, S44 |
| Théâtre | Slice 35 |
| Gestion d'arène, Nuzlocke | Slice 36 |
| YouTube | §19, S33 |
| Collection et jeu de cartes | Slice 37, S49, S50 |

<a id="annexe-g"></a>
# Annexe G — Listes de données à extraire de a_coder.pdf

`a_coder.pdf` contient de longues listes qui deviendront des fichiers de données, relus une fois, puis seuls à faire foi.

| Liste | Fichier prévu | Utilisée par |
|---|---|---|
| Pokémon de départ (liste du document « Scénario » et règle : 933 entrées) | `src/data/starters.json` | §14 |
| Zones et identifiants (V1 à V10, R1 à R9, D1 à D3, S, MD) | `src/data/zones.json` | §7 |
| Objets au sol qui sont des Pokémon (les battre ou les capturer donne l'objet) | `src/data/ground-items.json` | §7 |
| Drops des onglets « Drops V/RX » du tableur (dé de la zone et plages par objet) | `src/data/drops.json` (`scripts/import_drops.py`) | Slice 2 |
| Recettes de l'atelier | `src/data/recipes.json` | §17 |
| Raretés du minage | `src/data/mining.json` | Slice 15 |
| Badges et types de Téracristallisation | `src/data/tera-badges.json` | Slice 18 |
| Pokémon empruntables par rang de la Team des Teams | `src/data/team-loans.json` | Slice 26 |
| Zones thématiques du Hameau de lait | `src/data/hameau-zones.json` | Slice 27 |
| Trésors du Bateau fantôme | `src/data/ghost-ship.json` | Slice 28 |
| Titres de dresseur (`Mecaniques.docx`) | `src/data/titles.json` | §14, slice 12 |
| Concurrents, juges et récompenses des concours | `src/data/contests.json` | Slice 11 |

<a id="s52-listes-donnees"></a>
#### S52 — Extraction des listes

**Suggestion** : extraire ces listes une fois par script depuis le texte du PDF et relier chaque nom à un identifiant du Pokédex. Les noms introuvables (par exemple « Rongoumard », « Parasecf », « Héricendre mâale ») sont listés pour que tu les corriges. Après ta relecture, les fichiers JSON font foi et le PDF n'est plus relu. **Réponse (25/12/2026) : Validée** avec tes corrections : « Rongourmand », « Parasect », « Héricendre mâle ».

<a id="annexe-h"></a>
# Annexe H — Évolutions particulières (colonne J du Pokédex)

Tableau validé le 24/12/2026 (réponse à la [question 5](#nouvelles-questions)). Le recomptage donne 45 lignes hors du format « NvX, objet » : 10 n'ont qu'une évolution possible, 21 ont plusieurs évolutions avec seulement un niveau et des objets, 14 ont une condition spéciale.

**Règles générales**

- L'évolution ne se fait jamais seule : quand une condition est remplie, le bouton « Faire évoluer » apparaît et c'est le joueur qui décide.
- Un objet mène à la forme qui porte son type : Pierre Feu → Feu, Pierre Eau → Eau, Pierre Plante → Plante, Pierre Foudre → Électrique, Pierre Glace → Glace, Joyau Psy → Psy, Joyau Insecte → Insecte, Sachet Senteur → Poison, Écaille Draco → Dragon, Pierre Lune → Ténèbres, Pierre Nuit → Spectre, Pierre Éclat → Fée, Pierre Aube → Vol, Pierre Ovale → Normal, Protecteur → Combat, Peau Métal → Acier, Roche Royale → Roche, Bloc de Tourbe → Sol.
- Quand les formes d'arrivée sont sexuées, un mâle n'évolue jamais en forme femelle ni une femelle en forme mâle, même avec le bon objet : l'objet ne fonctionne alors que sur le bon sexe.
- La colonne L du Pokédex précise parfois l'objet ou le sexe (Rafflésia, Joliflor, Vénévieux, Truffâme) : l'import la lit et la signale quand elle contredit cette annexe.
- Quand la règle dépend des capacités (Insécateur) : si le Pokémon connaît une capacité d'un seul des deux types, ce type décide ; sinon (aucune ou les deux), le tirage est aléatoire et fait par le serveur.
- Abo au Nv22 (questionnaire 134, 27/12, d'après `Pokemon_idees.txt`) : le type de la dernière attaque qu'il a utilisée dans le combat où il atteint le Nv22 décide : Glace ou Eau → Arbok noble, Poison ou Feu → Arbok aventurier. Autre type, ou aucune attaque dans ce combat : tirage aléatoire fait par le serveur. Les pierres restent possibles.
- Osselait au Cimetière Rance (questionnaire 134, 27/12) : quand il est mis K.O. dans le Cimetière Rance, le bouton « Faire évoluer » apparaît ; s'il évolue en Ossatué, l'évolution le relève du K.O. avec la moitié de ses PV max (seule exception à la règle des soins du K.O.).
- « Jour » et « nuit » suivent l'horloge de la table.

## H.1 — Une seule évolution possible

Le niveau ou n'importe lequel des objets suffit : Carabaffe → Tortank · Mélo → Mélofée · Mélofée → Mélodelfe · Mystherbe → Ortide · Miaouss mâle → Persian mâle · Miaouss femelle → Persian femelle · Pomdepik → Foretress · Kirlia Yin → Gardevoir Yin · Kirlia Yang → Gardevoir Yang · Colimucus de Sinnoh → Muplodocus de Sinnoh.

## H.2 — Plusieurs évolutions, niveau et objets

| Pokémon | Colonne J | Règle retenue |
|---|---|---|
| Roucool | Nv18, Aube, Foudre, Feu, Glace | Nv18 ou Pierre Aube → Roucoups ; Pierre Foudre → Rouclair ; Pierre Feu → Roucuisson ; Pierre Glace → Rouglacial. |
| Abo | Nv22, Pierre Eau ou Pierre Feu | Pierre Eau → Arbok noble ; Pierre Feu → Arbok aventurier. Au Nv22 : selon le type de la dernière attaque du combat (Glace ou Eau → noble, Poison ou Feu → aventurier), sinon aléatoire. |
| Ortide | Pierre Eau, Pierre Plante | Pierre Eau → Rafflésia ; Pierre Plante → Joliflor (colonne L). Ou Nv40 : mâle → Rafflésia, femelle → Joliflor. |
| Têtarte | Nv36, Pierre Eau, Pierre Éclat | Nv36 ou Pierre Eau → Tartard ; Pierre Éclat → Tarpaud. |
| Kidgourou | Nv14, Pierre Ovale, Pierre Nuit | Pierre Ovale → Kangourex mâle ; Pierre Nuit → Kangourex femelle ; au Nv14, selon le sexe. |
| Insécateur | Nv36, Écaille Draco, Roche Royale | Écaille Draco → Cizayox ; Roche Royale → Hachécateur. Au Nv36 : selon ses capacités Dragon ou Roche, sinon aléatoire. |
| Évoli de jour et de nuit | 8 objets | Eau → Aquali, Foudre → Voltali, Feu → Pyroli, Joyau Psy → Mentali, Sachet Senteur → Noctali, Plante → Phyllali, Glace → Givrali, Éclat → Nymphali. Le jour et la nuit ne changent rien. |
| Togepi | Nv22, Pierre Éclat, Écaille Draco | Femelle → Togetic femelle (Nv22 ou Pierre Éclat) ; mâle → Togetic mâle (Nv22 ou Écaille Draco). |
| Girafarig | Nv32, Pierre Éclat, Pierre Lune | Pierre Éclat → Nirikirin ; Pierre Lune → Kirinirik. Au Nv32 : de jour → Nirikirin, de nuit → Kirinirik. |
| Petiplant | Nv22, Pierre Eau ou Écaille Draco | Femelle → Tropius femelle (Nv22 ou Pierre Eau) ; mâle → Tropius mâle (Nv22 ou Écaille Draco). |
| Stalgamin | Nv40, Pierre Lune, Pierre Éclat | Mâle → Oniglali (Nv40 ou Pierre Lune) ; femelle → Momartik (Nv40 ou Pierre Éclat). |
| Coquiperle | Nv26, Roche Royale, Pierre Plante | Roche Royale → Serpang ; Pierre Plante → Rosabyss. Au Nv26 : mâle → Serpang, femelle → Rosabyss. |
| Cheniti | Nv20, Pierre Glace, Joyau Insecte | Femelle → Cheniselle (Nv20 ou Pierre Glace) ; mâle → Papilord (Nv20 ou Joyau Insecte). |
| Apitrini | Nv20, Joyau Insecte, Pierre Feu | Joyau Insecte → Apireine ; Pierre Feu → Apisoldat ; au Nv20, femelle → Apireine, mâle → Apisoldat. |
| Moufouette | Nv34, Sachet Senteur ou Protecteur | Femelle → Moufflair femelle (Nv34 ou Sachet Senteur) ; mâle → Moufflair mâle (Nv34 ou Protecteur). |
| Lampignon | Nv40, Pierre Plante, Sachet Senteur | Mâle → Vénévieux (Nv40 ou Pierre Plante) ; femelle → Truffâme (Nv40 ou Sachet Senteur) (colonne L). |
| Tritox | Nv33, Pierre Eau, Pierre Feu | Femelle → Malamandre femelle (Nv33 ou Pierre Eau) ; mâle → Malamandre mâle (Nv33 ou Pierre Feu). |
| Gourmelet | Nv20, Pierre Aube, Bloc de Tourbe | Femelle → Fragroin femelle (Nv20 ou Pierre Aube) ; mâle → Fragroin mâle (Nv20 ou Bloc de Tourbe). |
| Lilliterelle | Nv26, Protecteur, Pierre Lune | Protecteur → Gambex héros ; Pierre Lune → Gambex ninja. Au Nv26 : de jour → héros, de nuit → ninja. |
| Piétacé de mer | Nv32, Pierre Lune ou Pierre Feu | Mâle → Balbalèze de mer mâle (Nv32 ou Pierre Lune) ; femelle → Balbalèze de mer femelle (Nv32 ou Pierre Feu). |

## H.3 — Conditions spéciales

| Pokémon | Colonne J | Règle retenue |
|---|---|---|
| Pichu | Nv22 ou K.O. par attaque super efficace, Pierre Foudre ou Pierre Nuit | Nv22 ou Pierre Foudre → Pikachu ; K.O. par une attaque super efficace ou Pierre Nuit → Pikachu fantôme. |
| Pikachu fantôme | Robotisé, Peau Métal | Robotisation (événement déclenché par le meneur, lié aux Mechas, slice 33) ou Peau Métal → Raichu robot. |
| Ponyta | Nv28, Pierre Plante, K.O. par attaque Feu | Nv28 ou Pierre Plante → Galopa ; K.O. par une attaque Feu → Maudipa. |
| Ramoloss | Kokiyas de rivière ou de mer, à la queue ou à la tête, ou pierres | Rivière à la queue ou Pierre Eau → Flagadoss de rivière ; mer à la queue ou Pierre Nuit → Flagadoss de mer ; rivière à la tête ou Pierre Éclat → Roigada de rivière ; mer à la tête ou Pierre Lune → Roigada de mer. L'accroche du Kokiyas sera précisée avec les Pokémon assistants du mini-jeu de pêche ([S35](#s35-peche)). |
| Voltorbe femelle | Autodestruction Nv30, Pierre Nuit | Lancer Autodestruction au niveau 30 ou plus, ou Pierre Nuit → Électrode femelle. |
| Osselait | Nv28, Peau Métal, ou K.O. dans le Cimetière Rance, Pierre Nuit | Nv28 ou Peau Métal → Ossatueur ; mis K.O. au Cimetière Rance (relevé avec la moitié de ses PV max) ou Pierre Nuit → Ossatué. |
| Rhinocorne | Nv38, Roche Royale, Peau Métal, OHKO | Nv38 ou Roche Royale → Rhinoféros ; Peau Métal → Rhinoféros de métal ; K.O. en un seul coup → devient Rhinocorne brisé. |
| Type:0 | Colonnes Lances ou robotisation, Peau Métal | Être aux Colonnes Lances → Silvallié primordial ; robotisation ou Peau Métal → Silvallié robot. |
| Verpom | Pitrouille ou Écaille Draco ; Cacnea ou Pierre Nuit ; ou les deux | Pas de montée de niveau : avoir le Pokémon dans l'équipe suffit pour faire apparaître « Faire évoluer ». Pitrouille ou Écaille Draco → Pomdrapi ; Cacnea ou Pierre Nuit → Dratatin ; les deux → Pomdramour. |
| Wushours | Rouleau du Feu ou Rouleau du Dragon | Rouleau du Feu → Shifours style Griffe du Tigre ; Rouleau du Dragon → Shifours style Poing du Dragon. Les rouleaux sont des récompenses du Pokéathlon. |
| Charbambin | Nv50 au Cimetière Rance, 4 objets, ou fusion | Nv50 au Cimetière Rance → Fauchevalier ; Armure enflammée → Feuvalier ; Lance électrique → Chevaliectre ; Casque kabuto → Étinsecte ; Shuriken sombres → Shinobscur ; Nv50 en fusionnant avec Trépa → Cavalypse, avec Rexilius → Dominatyrex, avec Gardevoir → Volkyrie (à ajouter à la colonne J). |
| Charbambin de Sinnoh | 4 objets anciens, ou fusion avec Hexagel | Gants glacés anciens → Carmadura de Sinnoh ; Bottes glacées anciennes → Malvalame de Sinnoh ; Cape glacée ancienne → Avalance ; Bouclier brûlant ancien → Ragnardent ; Nv50 en fusionnant avec Hexagel → Valcryo. Heaume glacé ancien → Dragardien ; Aile glacée ancienne → Voltecteur (objets à ajouter au tableur). |
| Mordudor de jour | Nv80 ou 1 bonbon de chaque lieu | → Gromago. Un bonbon se gagne dans chaque zone visitée (liste des zones des onglets du classeur). |
| Mordudor de nuit | Nv80 ou 1 bonbon de chaque lieu | → Gromago, comme Mordudor de jour. |

**Données et tests**

- Ces règles vont dans `src/data/specialEvolutions.json` (une entrée par ligne : condition, objet, sexe, moment de la journée, capacité, lieu, forme d'arrivée), lu par le module d'évolution ; les lignes au format simple restent lues depuis la colonne J.
- Un Togepi mâle avec une Pierre Éclat ne voit pas « Faire évoluer ».
- Un Abo qui atteint le Nv22 dans un combat où sa dernière attaque était de type Glace peut devenir Arbok noble ; si c'était une attaque Normal, le résultat vient du tirage serveur.
- Un Osselait mis K.O. au Cimetière Rance qui évolue devient Ossatué avec la moitié de ses PV max ; mis K.O. ailleurs, il reste K.O. sans évoluer.
- Un Girafarig au Nv32 devient Nirikirin de jour et Kirinirik de nuit, selon l'horloge de la table.
- Un Verpom avec Pitrouille et Cacnea dans l'équipe peut devenir Pomdramour sans monter de niveau.
- Un Voltorbe femelle de niveau 45 qui lance Autodestruction peut évoluer.

<a id="annexe-i"></a>
# Annexe I — Documents du dépôt lus le 25/12/2026

Cinq sources du dépôt n'avaient pas encore été reprises en détail : `Scenario.docx`, `Pokemon_idees.txt`, `Tutoriel.pdf`, `Protagonistes.xlsx` et les deux prototypes `capture-styler-autonome.html` et `public/peche-minijeu.html`. Chacune a été lue en entier et comparée à ce document. Les rapports complets, avec citations et numéros de ligne, sont dans `docs/lectures/` ; cette annexe en garde les décisions, les ajouts au plan et les points encore ouverts.

**Décisions prises le 25/12/2026 à partir de ces lectures**

| Sujet | Décision |
|---|---|
| Slice 19 (rapport de « Code », 02/01/2027 ; codée et testée, pas commitée ; `0032_centre_ranger_et_oeufs.sql` écrite, pas collée : tout nouveau SQL y va) | Avec le Capstick, le PC devient le Centre Ranger sans rien déplacer ; missions du jour partagées par les Rangers de la table ; œufs, naissance au niveau 1 avec son d1000, 7e Pokémon dans sa Ball fermée ; Pokémon des autres tables vus de loin ; partage d'un œuf décidé à l'oral, sans vote dans le site. Corrigé : les Zygarde incomplets (5, 20, 70 et 90 %) comptent parmi les Légendaires. Réglages par simulation à graine fixe (`scripts/simulations/ranger.ts`). Hypothèses en O.1 (question 25). Slice suivante prévue : 26. |
| Migration 0031 et slice 19 (02/01/2027, rapporté par « Code ») | 0031 collée par l'utilisateur, figée ; prochain changement SQL = 0032. Titres et slices 10, 17, 18 pas encore commités. Slice 19 (Centre Ranger, œufs et éclosion) en cours, à la demande de l'utilisateur. |
| Titres et slices 10, 17 et 18, réponses de l'utilisateur (02/01/2027, rapportées par « Code » ; codées dans la 0031, pas encore commitées) | Champion d'arène du tableur sans fiche : pas de bonus de titre en V1, à simuler plus tard. Chanceux : 6 faces sur 1000 pour un chromatique. Pokéfan : lectures de « Code » validées (hautes herbes, quart calculé sur ce qui se rencontre à ce moment, sexe, heure et saison = un même Pokémon, Légendaire présent nulle part ailleurs = rare). Fichier des quêtes tirées du Scénario : pas actuellement. Amitié sur 100 : à partir de 50, le PNJ vient au combat final, et le meneur peut aussi choisir qui vient (écran avec les scores, slice 31). Crystal : rien avant 2 badges, puis niveau du Pokémon donné. Publications : au plus ×1,5 du gain de départ. Légendaires en apparition massive : seulement en cinquième Pokémon, Capstick au dernier niveau ; 1 252 espèces tirables. Badge prêté en leurre : reste utilisable en combat. Titres proposés après 10 fois (20 pour Combattant, Complice, Pokéfan, Partenaire). Quête : 300 PtdR + 100 par badge, moitié pour une secondaire. Niveau des vagues : zone, ou équipe moins 5. |
| Titres et slices 10, 17 et 18 (rapport de « Code », 02/01/2027 ; codés et testés, pas commités ; `0031_titres_echanges_et_reseau_social.sql` à coller ; hypothèses en O.1, questions 22 à 24) | Titres : tous les effets du 27/12 appliqués, sauf ceux qui attendent leur slice (Jardinier, Pêcheur, Mineur, Surfer, Dresseur Aérien, Athlète, Star, Artiste, Écolier, Stratège, Rocket) ; panneau « 🎖️ Titres mérités » pour le meneur. Smartphone : Contacts, Échanges, Réseau social, Quêtes ; rappels au meneur à l'arrivée dans une zone ; quêtes importables par fichier, gardé hors du dépôt. Apparitions massives : case « Hoopa est déchaîné », tirage par jour validé par le meneur, deux vagues. Bracelets proposés au Regroupement Chantier, puis à Val Sahérienne. Simulation des vagues, niveau à 5 sous l'équipe, sans objets ni Balls : un personnage seul gagne 45 % des vagues, deux 92 %, trois 99 % (`scripts/simulations/vagues.rapport.md`). Pas fait : podcast, appareil photo, emploi du temps, musique (V0.5). |
| Étape 8 validée, V0 finie (02/01/2027, rapporté par « Code ») | Étape 8 poussée (f09c29b) : toutes les étapes de la V0 sont faites ; suite : V0.1, échanges et réseau social d'abord, à sa demande. 0030 collée le 02/01/2027, figée ; prochain changement SQL = 0031. Demandé à « Code » : effets des titres, puis slices 10, 17 et 18. Validé : cochés d'office au lancement d'un combat : qui a rencontré le Pokémon, et qui est dans les mêmes herbes ou à deux pas ; le Pokémon fui garde ses PV, et « Terminer la rencontre » le laisse aussi sur la carte ; changer de zone termine les rencontres hors combat ; une rencontre en plein combat n'est ni remplacée ni relancée ; une Ball prête par personnage et par tour ; un objet par sauvage battu ou capturé, PtdR dès qu'un sauvage est battu, sauf en cas de défaite ; une seule Baie Nanab par Pokémon, avant le combat ; Capstick : le meneur dit le résultat en un clic, légendaires à partir du Centre Ranger R8 ; objet au sol tiré au ramassage, surprise aussi pour le meneur ; marcher sur un Pokémon ou sur l'objet au sol ouvre son menu. Remplacé par l'utilisateur, Pokéfan : « les « rares » sont le quart des Pokémon évolués les moins probables de la zone, et ceux qui ne se trouvent dans aucune autre zone ». « d'Iris » et « qu'Iris » partout ; « de Uneon » et « de Hisui » inchangés. Reste à faire : les effets chiffrés des titres (§14) ne sont pas appliqués, sauf Éleveur, Campeur, Cuisinier, Dénicheur et Pokéfan. |
| Suite de la V0.1 (slices 12, 19, 26, 27, 31), questionnaire (02/01/2027) | Mission du Centre Ranger : un Pokémon repris avant la fin perd la récompense. Team des Teams : appartenance visible des autres membres seulement (et du meneur). Pokémon vendu au Casino : rang des listes existantes, sinon seuils 360 / 490 / 545 du total des statistiques de base. Hameau : PtdR d'un lieu non tiré gardés pour le tirage suivant. Ligue : on reprend où l'on a perdu. Combat final : les alliés relèvent l'équipe une fois, puis on recommence. Tournoi : complété à 4 ou 8 par des PNJ validés par le meneur. Après les crédits : on continue sans limite. |
| Slices 10, 17 et 18, questionnaire (02/01/2027) | Échange avec un PNJ : mêmes règles de lieu qu'entre joueurs. Pokémon de départ : échangeable et donnable. Publication en V0.1 : texte et Pokémon vu ou possédé. Les PNJ en contact donnent des « J'aime » tout seuls. Apparition massive : Ball à tout moment, sur n'importe quel Pokémon de la vague ; niveau = le plus haut entre la zone et un peu en dessous de la moyenne de la table ; vague fuie ou perdue : elle attend jusqu'à la fin du jour de jeu. Bracelet Téra-Méga : à Val Sahérienne. |
| Étape 8 de la V0 : une rencontre par personnage (rapport de « Code », 01/01/2027 ; construite et testée, pas commitée ; 0029 collée, figée ; `0030_rencontres_par_personnage.sql` écrite, pas collée ; hypothèses validées, voir la ligne « Étape 8 validée ») | Dernière étape de la V0 ; suite : V0.1, échanges et réseau social d'abord. Plusieurs rencontres et plusieurs combats à la fois, un onglet chacun ; un personnage dans un seul combat. Un combat réunit les Pokémon visibles, ou ceux d'une même étendue de hautes herbes ; un Pokémon pêché est affronté seul. Un Pokémon fui reste sur la carte jusqu'à ce que la table quitte la zone. Menu d'un Pokémon visible : approcher, Baie Nanab (+15 à la capture), capsticker, scanner. Un objet au sol par zone et par jour, une fois sur dix un Pokémon qui lui ressemble. Miel et Doux Parfum (un Pokémon visible de plus), Repousse, titre Pokéfan (1/6 du dé, hautes herbes). Laissés : écran de saisie des rencontres (V0.1) ; mission Ranger au Miel de R2, à l'oral en V0. |
| Terrain et carte du Smartphone, suite (01/01/2027, rapportée par « Code » ; 0029 complétée, à coller) | Rencontre obligatoire : lancée dès que le personnage marche sur les hautes herbes, pas seulement s'il s'y arrête ; la fuite le ramène à la dernière case hors des herbes. Un personnage ne bouge plus tant que sa rencontre n'est pas finie. Double-clic (ou deux touches du doigt) sur la carte du Smartphone : carte entière. |
| Étape 7, validations et corrections (01/01/2027, rapportées par « Code » ; corrections codées, pas encore commitées ; 0029 pas collée) | Pokémon visibles : les deux mêmes toute la journée de jeu, même si la table part et revient, et parfois de la même espèce ; battu, capturé ou enfui, il ne revient que le lendemain, mais il reste si c'est le personnage qui fuit ; un légendaire de niveau 80 peut être visible, selon les chances du classeur. Un joueur lance la rencontre en approchant, seul le meneur lance le combat. Un PNJ ne déclenche jamais la rencontre obligatoire ; groupe entier posé dans les hautes herbes : seul le premier a sa rencontre, jusqu'à l'étape 8. Carte du Smartphone : zoom jusqu'à 6 fois ; cadre et nom d'une zone au survol ou si un personnage s'y trouve (remplace « le nom de toutes les zones reste affiché » du 31/12). Illustrations de Pokémon : proportions toujours gardées. Logo de connexion et icône d'onglet servis par le site, plus par Google Drive. |
| Terrain, décisions de l'utilisateur (01/01/2027 au soir, rapportées par « Code ») | Étape 7 poussée (d0384e7, c22663a) ; 0028 collée, figée ; 0029 (`0029_pokemon_visibles.sql`) à coller. Clic sur un lieu : le personnage y marche, puis le lieu s'ouvre. Rencontre obligatoire : sur les Routes seulement (R1 à R9), aux premières hautes herbes, qu'on ne peut pas contourner ; fuir ramène d'où l'on vient. Deux Pokémon visibles par zone et par jour de jeu, vus aussi par le scanner. Un joueur ne déplace que son personnage. Changement de zone : +1 h proposée au meneur. Tuiles Platine sur le Drive : pas encore. Étape 8 : une rencontre par personnage qui n'est pas déjà en combat, et non une seule par table. V0.2 : pêche lancée en cliquant un point d'eau avec une Canne à Pêche. V1.1 : liste « Terrain » du §3 bis. Ajout de « Code » : bouton « 🎭 Ajouter un PNJ » sur la page de la table. Manquent : rencontres de R4 à R9, donc ni rencontre obligatoire ni Pokémon visibles ; V9 n'a pas de Pokémon visibles. |
| Étape 7 de la V0 : carte de zone et Smartphone minimal (rapport de « Code », 01/01/2027 ; codée et testée, ni commitée ni poussée ; `0028_carte_de_zone.sql` remplace `0028_texte_de_scene_au_journal.sql` et la contient, pas collée ; hypothèses en O.1, question 21) | Terrain en haut de la page de la table : tuiles, lieux cliquables (boutique, Centre, atelier, sorties), personnages, PNJ, nuit, météo réglée par le meneur et reprise en combat. Le joueur déplace son personnage au clic ou aux flèches, le meneur place tout le monde ; le terrain se réduit en combat. Hautes herbes : premier pas = rencontre obligatoire, puis bouton « Fouiller les hautes herbes » ; fuir ramène d'où l'on venait et la rencontre attend encore (questionnaire 92). 24 cartes brouillons, éditeur ✏️ par table pour les meneurs, import et export au format Tiled (S18). Smartphone 📱 : Pokédex, Scanner (terrain et combat, force par rapport à l'équipe), Carte (zone et région) ; heure, jour et saison en haut. Laissé pour la V1 : fenêtre de scan transparente, apparences v1 et v2, téléphone déplaçable ; taille d'un individu dans le scanner pas encore retenue. |
| Étapes 5 et 6 de la V0 publiées, crans et Méga-évolution (01/01/2027, rapporté par « Code ») | Étapes 5 (horloge) et 6 (notes de scène) commitées et poussées (6081d5b) à la demande de l'utilisateur. Crans : ils retombent à 0 à la sortie du terrain, pour la V1. Méga-évolution : ses types remplacent les anciens, même changés par une capacité ; elle garde les améliorations de statistiques, crans compris. 0028 pas encore collée : « Code » y ajoute le SQL de l'étape 7 (carte de zone, Smartphone minimal), commencée ; le fichier sera renommé. |
| Notes de scène et combat, suite (rapport de « Code », 01/01/2027 ; codé, ni commité ni poussé) | 0027 collée par l'utilisateur, figée ; 0028 écrite (`0028_texte_de_scene_au_journal.sql`), pas collée. Bouton 📣 « Envoyer dans le journal », avec confirmation : seul le texte « à dire » part, ni le titre ni le texte du meneur ; filtre « 📜 Scènes » du journal ; annonce à l'écran des autres membres coupée à 240 caractères, texte entier dans le journal. Brouillon de note gardé dans le navigateur, par compte et par table. Types et statistiques changés par une capacité : gardés jusqu'à la fin du combat, en réserve et après K.O. + Rappel compris. |
| Combat et notes de scène, réponses de l'utilisateur (01/01/2027) | Méga-évolution (et Téracristallisation) : continue après un K.O. suivi d'un Rappel. Types ou statistiques modifiés par une capacité : jusqu'à la sortie du combat. Notes de scène, conseils validés : pas de notes communes à toutes les tables (import du fichier) ; un bouton envoie le texte « à dire » dans le journal de la table ; une note en cours d'écriture est gardée en brouillon dans le navigateur ; les notes restent hors des points de restauration. |
| Étape 6 de la V0 : notes de scène (rapport de « Code », 01/01/2027 ; codée et testée, ni commitée ni poussée, l'étape 5 non plus ; 0027 écrite, pas collée ; questions tranchées, voir la ligne au-dessus ; réglages de « Code » non contestés : limites 120 / 10 000 / 500, panneau fermé par défaut, import « ajouter » ou « remplacer les mêmes zones ») | Panneau « 📜 Notes de scène — pour les meneurs seulement » sur la page de la table, entre « Lieux » et le journal, absent chez les joueurs. Il suit la zone de la table ; le meneur peut regarder un autre scénario ou une autre zone. Une note : scénario, zone ou « 🗒️ Général », titre, « 🗣️ À dire aux joueurs », « 🤫 Pour le meneur seul », rang. Boutons Copier, Modifier, Monter, Descendre, Supprimer, Ajouter, Importer, Exporter. Deux meneurs sur la même note : le second est prévenu, voit la version de l'autre et ne perd rien de sa saisie. Import tout ou rien, avec aperçu ; le fichier des 54 notes s'importe tel quel et l'export le redonne à l'identique. Notes absentes du journal et des points de restauration. |
| Étape 6 de la V0 : notes de scène (01/01/2027, commencée par « Code ») | 0026 collée par l'utilisateur, figée ; prochain changement SQL = 0027. Prévu par « Code », à valider : notes propres à chaque table, lues et écrites par ses seuls meneurs (scénario, zone ou note générale, titre, texte « à dire aux joueurs », texte « pour le meneur seul »), avec import et export d'un fichier JSON ; pas de notes communes à toutes les tables. Claude a tiré du Scénario 54 notes de campagne (générales, V1, R1, V2, R2, V3, R3) dans un fichier gardé hors du dépôt, à relire par l'utilisateur. Numérotation des Pokémon de même nom après un changement de forme : à voir en V1.1. |
| Changement de forme jour et nuit, réponses de l'utilisateur (01/01/2027, rapportées par « Code ») | PV : adaptés au pourcentage, sans jamais passer à 0 si ce n'était pas déjà 0 (remplace « mêmes PV, plafonnés aux PV max »). Téracristallisation et Méga-évolution : restent jusqu'à ce que le personnage ne soit plus en combat. V1.1 : voir s'il faut réduire les notifications de changement de forme. Restent à valider : O.1, question 21. |
| Horloge en combat (rapport de « Code », 01/01/2027 ; codé dans la 0026, ni collée ni commitée) | Le meneur peut changer l'heure pendant un combat : les Pokémon de jour et de nuit changent alors de forme, des deux côtés, réserve comprise ; PV (règle remplacée par le pourcentage, voir plus haut), statut, objet, crans et capacités gardés. Le journal du combat dit « La nuit tombe. » ou « Le jour se lève. ». La base refuse un changement du jour de jeu autre que « Minuit » ou « Début de la journée (6h) ». Hypothèses à valider : O.1, question 21. |
| Horloge, fin des questions (01/01/2027) | Changement du jour de jeu : deux choix seulement pour le meneur, « Minuit » ou « Début de la journée (6h) » (et non une heure libre de 0 h à 6 h). Formes de jour et de nuit : aujourd'hui l'heure ne change pas pendant un combat ; si elle changeait, le Pokémon changerait de forme en combat. Muciole et Lumivole de Uneon n'évoluent que de jour : voulu, pas un oubli du tableur. |
| Horloge, réponses de l'utilisateur (01/01/2027, rapportées par « Code » ; codées dans la 0026, ni collée ni commitée) | Départ le jour 1 à 7 h, à 14 h pour le prologue 1. Le jour de jeu change à minuit par défaut, le meneur choisit l'heure ; jour de 6 h à 18 h. Opermine de nuit évolue en Golgopathe de nuit, comme celui de jour (Nv39, Roche Royale). Tout Pokémon « de jour » devient « de nuit » la nuit, et inversement : il garde PV (règle remplacée par le pourcentage, voir plus haut), objet, statut, niveau, sexe, surnom et améliorations. Un meneur peut vider une équipe, un joueur garde au moins un Pokémon. PC : la barre entre les deux fiches s'ouvre au milieu dès la première fois. Autres hypothèses validées : un deuxième repas le même jour ne rend aucun PV ; tout changement d'heure, ou « ✕ », met fin au camp ; un PNJ ne se repose pas ; un personnage présent à plusieurs tables suit l'heure changée en dernier ; plusieurs combats de suite ne proposent qu'une heure. Suite : voir la ligne au-dessus. |
| Étape 5 de la V0 : horloge, jour et nuit (rapport de « Code », 01/01/2027 ; codée et testée, ni commitée ni poussée ; 0026 écrite, pas collée ; hypothèses tranchées, voir la ligne au-dessus) | Barre de l'heure (24 points, emojis à 6 h, midi, 18 h et minuit) en haut de la table, de la préparation des combats et des combats : le meneur clique sur une heure, les joueurs la lisent. Après un combat « ⏩ +1 h », après un repos au camp « ⏩ +8 h », « ✕ » pour refuser ; filtre « 🕒 Heure » du journal. Plus de choix Jour / Nuit, sauf en « Combat libre » et dans le simulateur de zone. 29 Pokémon (30 paires, Feuforêve a deux formes de nuit) changent de forme, de types et de statistiques avec l'heure (capacités inchangées). Évolutions de jour ou de nuit (12 par niveau) : le joueur attend la bonne heure, pas le meneur. Camping : des PV une fois par jour de jeu. PC : plus de statut après 24 h de jeu. Les points de restauration gardent l'heure. |
| V0.5 et questions en suspens, questionnaire (01/01/2027) | Équipe : un joueur garde toujours au moins un Pokémon ; le meneur peut vider une équipe. Sans meneur connecté : évoluer, changer de forme ou de capacités, proposer un camp et troquer restent bloqués. Pokémon vendu au Casino : empruntable dans la même table, rang selon sa force. Météo : tirée chaque jour de jeu par zone, modifiable par le meneur. Photos : gain réduit si même espèce, même lieu, même jour. Date de partie : si un joueur n'est plus disponible, le meneur est prévenu et décide. Prologues : un, deux ou aucun ; mêmes personnages en campagne, tout gardé, équipe montée au niveau 5. Sauvegarde : fichier rechargeable sur la même table ; comme pour un point de restauration, choix de ce qu'on récupère (élément, section, personnage, tout) ; Pokémon échangé depuis : le meneur choisit. Musique : liste de base fournie par l'utilisateur. |
| PC, Centre et jeu sans meneur, suite (01/01/2027, rapportée par « Code », poussée en 4524507 ; 0025 collée, figée, prochain changement SQL = 0026) | « Oui pour tout » : le meneur a lui aussi besoin d'une zone à Centre, sauf Capstick du personnage ; un PNJ déplace ses Pokémon n'importe où ; sans meneur connecté, les gestes du joueur sur sa fiche s'arrêtent, sauf l'ordre de l'équipe et du PC. La 0025 bloque : tenir, utiliser ou donner un objet, atelier, relâcher, monter de niveau, évoluer, changer de forme ou de capacités, proposer un camp, troquer (les quatre derniers, interprétation de « Code », validée par l'utilisateur le 01/01/2027). Promenade : terrain plus grand avec le nombre de Pokémon (100 au plus). Barre à glisser entre les deux fiches du PC, double-clic pour la remettre au milieu, choix gardé dans le navigateur, absente sur téléphone. Section « PC » de la fiche toujours affichée, même vide. |
| PC et Centre Pokémon, décisions du 01/01/2027 (rapportées par « Code », codées dans l'étape 4, poussée en 5901f2f ; 0024 collée le 01/01/2027, figée) | 🏪 pour la boutique du Centre, 💖 pour le Centre. Un bouton passe de la liste à la promenade ; fond en grille virtuelle sans Capstick, plaine avec, défilement en tirant le fond. Glisser-déposer entre équipe et PC, ordre du PC gardé (« Mon ordre »). Apparence des fiches choisie à part dans le PC. « Intervertir » remplace « Échanger ». Au PC, une Ball n'est plus fermée. V1.1 : ergonomie et affichage du PC. Plus tard : conditions des échanges (O.1). |
| V0.2, mini-jeux et Métropole Igone, questionnaire (31/12) | Ordre : celui des zones. Difficulté : la même pour tous en V1, réglage par joueur plus tard. Le meneur peut passer un mini-jeu en choisissant le résultat. Tour de combat : seul ou à deux. Casino : roulette et dés, blackjack et course de Pokémon s'ajoutent aux trois jeux validés ; un joueur y vend ses Pokémon au quart du prix, ils deviennent empruntables au Repère φ2. Centre d'échange : pas en V1 ; plus tard, échanges entre toutes les tables façon GTS, ouverts à tous. Braquage : l'alerte lance une course-poursuite. Concours : sans limite, chaque récompense une seule fois. |
| Étape 4 de la V0 (rapport de « Code », 31/12 ; codée et testée, ni commitée ni poussée ; 0024 écrite, pas collée) | Panneau « 📍 Lieux » (ancien « 🏪 Magasins ») et bouton « 💖 Centre Pokémon » en V1, V3, V4 et V8 : soin gratuit, équipe et PC côte à côte, envoyer, échanger, prendre, Balls fermées envoyées au PC. Objet tenu : question avec « Toujours effectuer ce choix », annulé par « Demander à chaque fois ». PC sur la fiche : liste (recherche, types, six tris) ou promenade, fiche complète d'un clic ; échange avec le Capstick, retour vers l'équipe après le Centre Ranger 8. Journal : filtre « 💻 PC ». Hypothèses à valider en O.1. L'échange au Capstick exige un meneur connecté, comme au Centre (corrigé par « Code » le 31/12) : un meneur de la table, ou, depuis la fiche, de n'importe laquelle des tables du personnage. |
| Suite de la V0.1, questionnaire (31/12) | Sans meneur connecté : rien du tout en V1 ; plus tard, peut-être les zones déjà visitées, sans nouveau point de scénario. Anciennes publications : une part du gain de départ, influencée par les « J'aime ». Groupe : ensemble en V1, séparable plus tard si le meneur le permet. Quêtes : les joueurs voient celles qu'on leur a données. Parasitage : réussit dès qu'il touche ; relâché au choix du joueur ; sans limite tant que Métamorph est en forme de base. Centre Ranger : c'est le PC, amélioré quand le personnage reçoit le Capstick ; sans limite de places ni coût ; tous ses Pokémon gagnent des niveaux, plus vite en mission ; missions sur liste avec type recherché, qui rapportent des PtdR. Hameau : un chantier de plus tous les 3 travailleurs. Crystal : échanges sans limite. Remplace le coût par jour du Centre Ranger (S26). |
| Étape 8 de la V0 et début de la V0.1, questionnaire (31/12) | Objet au sol : un par zone et par jour de jeu, tiré dans les drops ; 1 chance sur 10 d'être un Pokémon de la zone (à simuler plus tard). Repousse : V1, pas de rencontre obligatoire dans les premières hautes herbes, pour son utilisateur seul ; plus tard, seuil de 10 niveaux sous la moyenne ou 7 sous le plus faible, et protection du groupe à simuler. Doux Parfum : sans limite. Zones sans onglet : écran de saisie des rencontres dans le site, puis Claude juge la répartition ; drops : onglets faits par l'utilisateur dans le tableur. V0.1 : commencer par les échanges et le réseau social. Publications : PtdR décidés par le meneur, et quelques PtdR avec le temps pour les anciennes ; visibilité au choix du joueur, par défaut les personnages qui l'ont en contact ; « J'aime » et commentaires. Pas de PtdR dans les échanges entre joueurs. |
| V1.1 : tableurs (demande du 31/12) | Un bouton qui met à jour les tableurs à partir du site. Ajouté à la liste V1.1 du §3 bis ; détails à trancher (O.1). Rien à coder avant. |
| Étapes 4 à 7 de la V0, questionnaire (31/12) | Centre Pokémon : le joueur seul, comme au magasin. Ball fermée : envoyée au PC depuis le PC du Centre, sans l'ouvrir. Objet tenu d'un Pokémon déposé : le site demande, avec une coche « Toujours effectuer ce choix ». Nuit à 18 h. Avance de l'heure : 1 h (combat, mini-jeu), 8 h (camp). Rencontres : heure de la table, modifiable par le meneur en cliquant sur l'horloge, sans choix au moment de la rencontre. Notes de scène de la V0 : tirées du Scénario par Claude, corrigées par l'utilisateur, modifiables par les meneurs, gardées dans la base. Carte du Smartphone : tout est visible avec les noms, « Pokémon de la zone » seulement pour une zone visitée. Lecture de Claude, à corriger au besoin : une Ball arrivée au PC s'échange ensuite avec l'équipe comme tout Pokémon du PC ; la coche se retire dans les réglages. |
| Correctifs d'affichage appliqués (demande du 31/12) | Réglage de polices de l'[annexe P](#annexe-p) repris à l'identique dans `src/styles.css`, avec les deux polices Noto et leur licence dans `src/assets/`, et leur crédit dans les mentions légales. Mesuré sur le site construit, dans Chrome et Edge : drapeaux, emoji récents et signes de texte bien dessinés, dans un paragraphe et dans un bloc `code` ; aucune police téléchargée à l'ouverture. Restent pour la V1.1 : vérifier tout le site, et les limites de longueur en points de code. |
| Magasin, suite : prix (31/12, rapporté par « Code », 0023) | 0022 collée ; 0023 poussée (5788653) et collée par l'utilisateur le 31/12, vérifiée dans la base : figée, prochain changement SQL = 0024. Motisma de Uneon : 10 000 PtdR, chromatique 5 fois plus cher (50 000), autant qu'on en veut par achat ; le meneur ne fixe plus de prix. Objets fabriqués : « le prix de l'objet ou la somme des objets utilisés pour la fabrication », codé comme la somme des objets réellement utilisés, plafonnée au prix de l'objet (plafond : lecture de « Code », à valider en O.1) ; chaque exemplaire garde sa valeur, une ligne par valeur dans le magasin. 🕹️ devant « Pokémon » au magasin de la Métropole Igone. Remplace, dans la ligne « Magasin » ci-dessous, le prix de Motisma et celui des objets fabriqués. |
| Page d'essai des caractères supprimée (demande du 31/12) | Page, copie du texte de référence et tests Playwright retirés du worktree. Correctifs (polices, styles) et outils de lecture et de mesure gardés dans le worktree, non commités, pour la V1.1 ([P.10](#p10-reprise)). |
| V1.1 : affichage des caractères (demande du 31/12) | En V1.1, vérifier que tout ce qui peut s'afficher s'affiche correctement, et voir s'il faut passer les correctifs notés après l'essai ([annexe P](#annexe-p)). Rien à coder avant ; ajouté à la liste V1.1 du §3 bis et aux rappels (O.2). |
| Magasin : décisions de l'utilisateur du 31/12 (rapportées par « Code », codées et poussées en 73e6e17) | 0021 collée par l'utilisateur le 31/12 ; 0022 (« magasin et objets fabriqués ») écrite et poussée, pas encore collée : tout changement SQL y va. Ordre du magasin : celui de la liste des objets à donner, puis les Leurres, puis les CT en dernier ; la poche « Trésors » s'y appelle « Exploration », dans le magasin seulement. Magasin ouvert : la page du dessous ne défile plus. Un achat est refusé s'il fait passer le solde sous −5 000 PtdR. On n'achète qu'en se rendant au magasin, donc hors combat pour le personnage ; une visite se termine en fermant la fenêtre du magasin (la limite d'une heure n'existe plus). Revente : CT à la moitié de leur prix d'achat ; objets fabriqués au prix de leurs ingrédients, sur une ligne à part juste sous l'objet au prix complet, et consommés en premier. Musée (×1,5) : Perle, Os Rare, Grande Perle, Morceau d'Étoile, Perle Triple et Morceau de Comète ajoutés aux fossiles, à la Pépite et à la Maxi Pépite. Motisma de Uneon (U479), niveau 25, en vente à la Métropole Igone ; prix à définir par l'utilisateur (en attendant, un meneur le tape dans le magasin, pour sa table). « CT (diverses) » ne servait qu'au tableur : aucune ligne nulle part, drops compris ; dés des drops : V1 309, V2 333, V3 113, V4 117 faces, les autres objets gardent leur nombre de faces. Atelier : un clic sur l'objet « Atelier Pokéball » du sac l'ouvre, sans menu « Utiliser… » ; recettes cachées aux joueurs dont le sac n'a pas cet objet (un meneur les voit toujours). Annexe O.1 : les deux questions de la slice 5 (CT revendue, objets fabriqués) sont tranchées et retirées, ainsi que quatre hypothèses (musée, Motisma en vente, « CT (diverses) », fin d'une visite) ; l'annulation d'un achat par le joueur tant qu'il est dans le magasin, puis par un meneur, était déjà décidée le 25/12 (ligne « Boutique : annulation par le joueur ») et en sort aussi ; restent cinq hypothèses de la slice 5 et celles du 31/12 (objets fabriqués, « en combat », achat de Motisma). Étape suivante de la V0, pas commencée : la 4 (échange PC ↔ équipe, Centre Pokémon). |
| Caractères, emoji et encodage (31/12, essai de Doc) | Page d'essai `?essai=caracteres` dans un dossier à part (worktree `PokemonUneonSite-essai-caracteres`, branche `essai-caracteres`, ni commité ni fusionné) : le texte de tous les caractères d'Unicode 18.0 derrière un bouton, puis un `.txt` et un `.docx` téléversés. Vérifié par mesure, sans image, dans Chrome 159, Edge 159 et le navigateur intégré de VS Code 1.151.1 : texte lu et écrit à l'identique, 3 963 emoji et 270 drapeaux en image avec le réglage de polices proposé (262 drapeaux en lettres et 19 emoji vides avec les polices actuelles) ; 33 673 caractères d'écritures rares restent sans police sous Windows. Règles par type de champ, polices, longueurs, base et fichiers en [annexe P](#annexe-p). Réglage de polices repris dans le site le jour même (ligne « Correctifs d'affichage appliqués ») ; questions en annexe O.1 (caractères, emoji, longueurs, écritures sans police). |
| Slice 5 codée par Code (30/12, testée, non commitée ; 0021 écrite, pas collée) | Panneau « 🏪 Magasins » sur la page de la table (en attendant le terrain) ; paniers d'achat et de vente, journal avec annulation, Oui/Non en quittant. Zone de la table (table.zone) choisie par le meneur, point de restauration à chaque changement. Journal des PtdR (🧾 près du solde), le meneur donne ou retire avec motif ; solde négatif possible. Drops tirés par la base et mis au sac à la fin du combat gagné ou de la capture ; K.O. hors combat : le meneur choisit le receveur. Atelier du Regroupement Chantier (V3), atelier portable seulement pour le Miel ; recettes consultables partout. Hypothèses et 2 questions : annexe O.1 (les 2 questions et une partie des hypothèses sont tranchées le 31/12, ligne « Magasin » ci-dessus, qui remplace aussi « recettes consultables partout »). Pour plus tard : leurre au badge, vol, objets au sol, magasins depuis le terrain. |
| Lot du 30/12 (soir), suite | 0020 collée, prochaine 0021 ; lot commité par Code. Le meneur lance le combat depuis l'écran de rencontre (« ⚔️ Lancer le combat », participants à cocher) ; pas de bouton « Affronter » côté joueur pour l'instant (décision de l'utilisateur, qui met en attente le menu d'un Pokémon visible du §10). Un meneur supprime un point de restauration après confirmation. |
| Lot du 30/12 (soir), Code, non commité | 0019 collée ; 0020 écrite, pas collée (start_chosen_encounter, met_by). Restauration : « Avant / après » en deux cadres, emoji de thème par changement, bouton ⇄. Rencontre choisie par le meneur (personnage + Pokémon, niveau, sexe, lieu, chromatique), objet laissé à ce personnage par défaut. « Combat de la table » relit la rencontre en continu. Ball : moitié haute à la couleur de l'objet. |
| Boutique et drops, questionnaire (30/12) | Ouverture par clic sur le magasin du terrain ; panier (quantités réglables ou saisies, validation globale, Oui/Non en quittant avec un panier non vide) ; revente de tout sauf objets uniques ; drop ajouté directement au sac, correction par le meneur sur la fiche. |
| Zone de jeu, questions (2) (30/12) | Sections des autres dans l'ordre d'entrée en combat, de même pour le meneur. Barre de l'heure : curseur de l'heure actuelle, début à 6 h en V1 ; début selon la saison plus tard, au choix du meneur avec horaires et effet sur les apparitions jour/nuit. Scan : tout Pokémon, terrain et zone de combat. Position du Smartphone, tiroir et partage retenus par utilisateur sur tous ses appareils, distincts entre téléphone et ordinateur/tablette. |
| Zone de jeu, questions (30/12) | Côtés « joueurs à gauche » valables dans la zone de combat ; sur le terrain, placement libre sauf rencontre en hautes herbes près du personnage. Pokémon pêché : V1 combat seul avec attaque préemptive du pêcheur ; V2 remonté puis traité comme visible, attaque préemptive pour ceux qui l'attaquent. Clic sur un Pokémon visible : menu Affronter / Baie Nanab / Capstick / (V2) Ball ; en cas d'échec, le meneur choisit attaque ou fuite sur proposition du site. Un joueur hors combat voit les sections des autres ; partage terrain/zone de combat réglable par utilisateur. |
| Zone de jeu sur ordinateur (4 croquis, 30/12) | Barre de l'heure en dégradé avec emojis ; terrain qui suit le personnage, défilable, bouton pour le suivre de nouveau ; tiroir gris repliable du Smartphone ; Smartphone déplaçable, aimanté au tiroir ; fenêtre de scan transparente (seuil 80 %) ; zone de combat noire qui monte et zoome le terrain, sections séparées par un trait orange, section du joueur en premier ; rejoindre la section d'un autre après son combat, l'objet du sauvage revenant à celui qui l'a rencontré. Détail au §10. |
| Lot du 30/12 (Code, ac50d66) | Points de restauration : bouton « Explorer » (table en onglets La table / Fiche, Équipe, PC, Sac, Pokédex ; changements depuis le point à droite, survol et clic ; lecture seule, meneurs). Phobies d'une table : liste alphabétique unique sans « Autre : », fermée par clic ailleurs ou Échap. Capture : petites étoiles, Ball grisée, surnom proposé = nom de l'espèce. Migration 0019 écrite, pas encore collée : la base n'envoie à un joueur que les PV du sauvage permis par son expertise. |
| Création de personnage : rejoindre par code | Étape 1 « Partie » : champ du code d'invitation, boutons « Coller et rejoindre » et « Rejoindre » ; la table rejointe est cochée aussitôt. Absent pour un PNJ. Aucun changement SQL. Codé par Code (30/12). |
| V1.1 : porte-clé au curseur, MCP gratuits | Emoji ou illustration qui suit le curseur, réglable dans l'apparence ; déblocage ou non à trancher. Se renseigner sur les MCP gratuits (Higgsfield ?). (30/12) |
| Migration 0018, étape 2 publiée, PV du bandeau de rencontre (29/12) | 0018 collée par l'utilisateur (figée, prochain changement SQL = 0019). Étape 2 commitée et poussée (fdd52c8). PV dans le bandeau de la rencontre : alignés sur le combat (réponse « oui ») : mots pour un Débutant, barre seule dès Confirmé, barre et % pour un Expert, % et nombres pour le meneur. Reste pour la 0019 : la base envoie encore le % à tous (seul l'affichage le cache), et un Expert n'a pas encore les PV en nombres dans ce bandeau. Les 7 hypothèses de l'étape 2 restent à valider (O.1, question 14). |
| Étape 2 de la V0 : combat sur chaque écran (rapport de « Code », 29/12 ; codé et testé, ni commité ni poussé ; hypothèses non validées) | Combat de la table et duels d'arène officiels joués dans le navigateur du meneur, enregistrés à chaque tour et montrés à chaque membre en haut de la page de la table. Le joueur envoie son Pokémon (n° 1 par défaut), change de Pokémon, choisit capacité et cible, objet, bracelet, prépare une Ball, demande à fuir ou à abandonner ; le meneur voit les choix, joue le tour, peut jouer à la place d'un joueur, accepte ou refuse la fuite. Reprise sur un autre appareil, point de restauration avant chaque combat, début et fin au journal. Migration 0018 (combats sur chaque écran) écrite, pas collée ; sans elle, le combat reste sur la page du meneur. 1 129 tests du site et 156 de la base passés. **Hypothèses à valider** : (1) dès Confirmé, une barre là où les nombres ne sont pas permis ; (2) types et efficacité d'un adversaire cachés tant que l'espèce n'est pas au Pokédex du personnage, type Divin inconnu pour les joueurs ; (3) une Ball prête tient lieu de tour et se lance avant « Jouer le tour », si elle échoue les autres jouent dans le même tour que le sauvage ; (4) une demande de fuite sans réponse bloque le tour, sauf « Jouer à sa place » ; acceptée, le personnage part avec le tour, tout de suite s'il ne reste personne ou face à un dresseur ; (5) lancer un combat arrête ceux que ces personnages menaient encore, la fin reste visible 5 minutes ; (6) si un Pokémon doit entrer en cours de préparation, tout le monde choisit à nouveau ; (7) le nombre de Pokémon encore cachés d'un dresseur n'est pas dit aux joueurs. Relecture de la base : 3 s en combat ou rencontre, 10 s sinon, rien quand l'onglet est caché ; journal à 4 s (la doc dit 10 s). |
| Migration 0017 et lot du 29/12 au soir (rapport de « Code ») | 0017 collée par l'utilisateur (figée, prochain changement SQL = 0018). Lot du 29/12 au soir commité et poussé à la demande de l'utilisateur. Nouveau : les filtres du Pokédex restent sur une ligne aussi longtemps que possible ; quand la fenêtre rétrécit, la recherche se réduit d'abord, puis la taille des vignettes. |
| Questions en suspens tranchées le 29/12 (rapportées par « Code ») | Validés : prix proposés pour les CT qui n'avaient pas de prix ; parts de la plage bonus du Capstick (5, 10, 15, 20, 25 % du dé selon les améliorations) ; conseil de montée de niveau progressif ; niveaux de campagne de la Cité Les Viseurs (54 à 68), sauf les légendaires, au niveau 80. Ligne 866 de la Cité Les Viseurs remplie dans le tableur : Bouffombre (mâle) et Misterrible (femelle), équiprobables. Prologue 1 : légendaires visibles, impossibles à capturer, niveau 80, la fuite n'est pas refusée. Retirés de l'annexe O ; ajout en O.1 du prix de Motisma (Métropole Igone). |
| Commune Hiver (V9), précision du 29/12 | La répartition actuelle des rencontres ne vaut que pour le prologue 2 ; une répartition pour le scénario (campagne) reste à faire. Noté en O.1, question 12. |
| Décisions du 29/12 au soir (rapportées par « Code ») | 0016 collée ; lot des 28 et 29/12 poussé (72b2af3) ; 0017 écrite, ni commitée ni collée. Petiaupe au Bourg : niveau 3. Le Motisma du Magasin V4 est le Pokémon U479, pas un objet. V8 : valeurs pour la campagne et le prologue 1 (niveau adapté, version non évoluée au prologue) ; V9 : valeurs du prologue 2. Plage bonus du Capstick selon le niveau du Capstick, pas la zone (proposition : 5, 10, 15, 20, 25 % du dé). Conseil de montée de niveau progressif : l'équipe a presque le niveau du prochain champion en l'affrontant. Fin de combat à plusieurs : mêmes PtdR pour chaque participant ; un objet par Pokémon sauvage vaincu, pour celui qui l'a rencontré, sinon (s'il n'est plus en combat) pour celui qui le met K.O. ou le capture. Dresseurs ordinaires : Téracristallisation et Méga-Évolution possibles. Capacités ajoutées d'après Poképédia : Sacrifice, Overdrive, Étrennes (double les PtdR), Mains Jointes (sans effet). Nouvelle annexe O : questions en suspens et rappels promis. |
| Décisions de l'utilisateur du 29/12 (rapportées par « Code ») | Migration 0015 passée. Ordre de travail de la V0 accepté (combat relié aux fiches, boutique et drops, PC et Centre Pokémon, horloge, notes de scène, carte et Smartphone minimal, compléments de la slice 6). Capstick : la plage bonus rend plus probable un Pokémon du type choisi selon le badge. Cuisine : sans épice, aucun effet (voulu) ; touches Q/D, E/D ou flèches au choix du joueur ; XP gardée (indication de montée de niveau plus fréquente) ; seuils gardés, simulation plus tard. Rose n'a pas Marcacrin. Les Pokémon des champions évoluent selon leur niveau. Calculateur de dégâts gardé : Pokémon du Pokédex, précision décochée par défaut, talents et objets tenus quand ils seront faits. À voir plus tard : Méga-Évolution réservée ou non aux Pokémon ayant fini d'évoluer. Autres points en suspens : gardés en suspens. |
| Travail de « Code » du 29/12 (non commité) | Import des onglets Rencontres, Drops et Magasin ; onglets Rencontres, Drops, Magasins et « Combat de la table » du simulateur ; dispositions de fiches et bandeaux dans deux sélecteurs ; sac et cuisine. Combat de la table : un Pokémon par personnage sur le terrain, contre la rencontre en cours ou un dresseur, PV et statuts reportés aussitôt sur les fiches, Balls préparées par les joueurs, objet laissé, PtdR et niveau proposés au meneur ; reste l'étape 2 (actions choisies par chaque joueur sur son écran). Migration 0016 (zones et Capstick) écrite, pas collée. Hypothèses à confirmer : plage bonus du Capstick = celle du classeur, sinon un quart du dé ; indication de niveau quand l'équipe a 8 niveaux de moins que la prochaine arène (moins avec l'épice XP et le titre Éleveur). Restes du tableur : capacités inconnues (Sacrifice, Overdrive, Étrennes, Mains Jointes), « Motisma » dans le Magasin V4, « Baie Citrus » dans Drops R2, Drops V4 et Magasin V4, V8 sans niveaux, V9 inachevée. |
| Liste V1.1 (demande du 29/12) | Sac, cuisine, combat, fiches Pokémon et Pokédex : améliorations notées au §3 bis, sous les jalons, à ne pas coder avant la V1.1. Pourcentage ou barre de progression du Pokédex : plus tard que la V1.1. |
| État du code par rapport au jalon V0 (relevé de « Code », 29/12, lecture du code sans essai complet ; une partie dépend du lot du 28/12 non commité et de la 0015 non collée) | **En place** : comptes, tables, rôles, export, restauration ; journal et dés ; Pokédex et référentiels, Pokédex par personnage, scanner en rencontre ; création et fiche, équipe, sac ; niveaux et évolution ; PtdR et titres ; soins ; rencontres simples (V1 et R1), capture, fuite, troc ; moteur de combat (écran du meneur) ; arènes V2 et V3 (équipes des champions à valider, questionnaire 112) ; Capstick de base ; saisons. **Partiel** : PC (pas d'échange avec l'équipe ni de fiche complète) ; Centre Pokémon (boutons, pas de lieu) ; combat relié aux fiches seulement en arène, pas de tours contre les sauvages, combat libre sans écriture sur les fiches, pas d'actions choisies par les joueurs ; slice 6 (une rencontre par table, ni objets au sol, Miel, Doux Parfum, Repousse ni Pokéfan) ; rencontres de V2, R2, V3 et R3 non importées (anomalies des onglets à trancher par l'utilisateur) ; drops en données sans tirage ; effets chiffrés des titres ; formes de jour et de nuit. **Absent** : boutique, drops après combat, horloge de jeu, notes de scène, carte de zone, Smartphone. **Ordre proposé par Code** (à valider) : rencontres V2 à R3, combat relié aux fiches et aux rencontres, boutique et drops, PC et Centre Pokémon, horloge, notes de scène, carte de zone et Smartphone minimal, compléments de la slice 6. |
| Jalons de livraison de la V1 (demande du 29/12) | V0 : une séance du Bourg Saint Fines-Herbes à la Métropole Igone exclue ; V0.1 : toute la campagne sans les mini-jeux ; V0.2 : toute la campagne ; V0.5 : un peu tout sauf la personnalisation ; V1 : tout ce qui est demandé pour la V1 ; V1.1 : interface, graphismes, ergonomie. Répartition détaillée au §3 bis. |
| Calculateur de dégâts et vérifications (rapport de « Code », 28/12 au soir) | Calculateur codé, ni commité ni publié : 3e onglet « 🧮 Calculateur de dégâts » de « ⚔️ Combat (essai) » (meneurs seuls). Attaquant et cible pris dans le Pokédex (niveau, PV restants, statut, crans), une capacité, « Bonus (×) » pour talent et objet, météo, jour/nuit, saison. Affiche la fourchette en PV et en %, le coup critique, le nombre de coups, l'efficacité, un verdict de K.O., la raison d'une absence de dégâts, les faces du dé propre à une capacité et l'effet à appliquer. Il rejoue « à blanc » le vrai tour du moteur de combat, donc mêmes formules. Limites : touche supposée, une utilisation, ni Téracristal ni écrans, pas de choix dans les fiches de personnages. 1 017 tests passés. Pokédex : progression déjà présente (« N Pokémon, dont X possédés et Y vus », filtre Possession, paliers de PtdR) ; pas de pourcentage ni de barre. Questionnaire 164 : rien dans le code ne le contredit. |
| Conseils d'autres jeux et sites, questionnaire 164 (28/12) | Indicateur de présence à la table : après la V1. Échanges de Pokémon entre tables différentes : non, les échanges restent internes à la table (vaut pour la V1 ; changé le 31/12 pour plus tard, voir plus haut). Recherche globale (type Ctrl+K) : non, chaque écran garde sa propre recherche. |
| Conseils d'autres jeux et sites, questionnaire 163 (28/12) | Progression du Pokédex du personnage : existe déjà dans le site. Équipes types enregistrées : non. Entraînement d'un joueur hors séance : après la V1, à une machine de simulation dans le jeu (Casino, Cité ou zone créée au Hameau de lait). |
| Conseils d'autres jeux et sites, questionnaire 162 (28/12) | Calculateur de dégâts : en V1, pour le meneur seul (outil de préparation, formules du site). Faiblesses et résistances de l'équipe par type : après la V1. Comparaison de deux Pokémon côte à côte : après la V1, pour le meneur. |
| Conseils d'autres jeux et sites, questionnaire 161 (28/12) | Galerie des moments forts : non, c'est aux joueurs de publier sur le réseau social du jeu. Réactions emoji en séance : non. Dés animés : après la V1. Mode sombre (vérifié par Code) : interrupteur « Thème sombre » depuis le 24/12, clair par défaut, sans suivre le réglage du système. |
| Conseils d'autres jeux et sites, questionnaire 160 (28/12) | Mode spectateur : après la V1. Résumé « Précédemment… » en début de séance : pas en V1. Sondage du meneur : non, les votes se font à l'oral. Mode sombre : existe déjà dans le site, rien à ajouter. |
| Tournoi de fin de jeu et Nuzlocke, questionnaire 159 (28/12) | Tournoi entre joueurs (V1) : équipes réelles, niveaux compris ; élimination simple ; nombre de Pokémon comme en arène (proposé par les joueurs, validé par le meneur). Nuzlocke (après la V1) : activable et désactivable à tout moment. |
| Team des Teams et Pokéathlon, questionnaire 158 (28/12) | Quitter la Team : possible quand le personnage veut (perte du rang, emprunts rendus). Police : jouée par le meneur seul en V1. Pokéathlon de la Côte Eau en V1 : 4 épreuves simples (moteur S44) et le football à 12. Commune Hiver en V1 : une épreuve d'hiver (par exemple la luge). |
| Recherche tolérante et lignes chinoises du Pokédex (28/12, codé par Code, non commité) | Recherche (`pokemonNames.ts`, Pokédex et choix du premier Pokémon) : signes, accents, majuscules ignorés, œ/æ/ß en deux lettres. Dès 4 lettres ou chiffres (jamais un nombre seul) : noms entendus pareil dans leur langue (français : c/ç/ss/s/z, k/c/ck/q/qu, ph/f, y/i, au/eau/o, ai/ei/è/ê, an/en/am/em, m devant b/p, gu/g, g doux/j, ch/sh/sch/tch, h muet, finales muettes s/x/t/d/e, doublées ; anglais ph/f, ck/k, ee/ea/i ; allemand ß/ss, ä/ae, ö/oe, ü/ue ; rōmaji ou/ō/o, tsu/tu, shi/si, chi/ti, fu/hu, ji/zi) ; une faute de frappe sur le nom entier (deux dès 7 lettres) ; début du nom entendu pareil (4 sons au moins) ; premiers mots d'au moins 5 lettres comparés comme un nom. « Drakos » trouve Draco, Drackhaus et Krakos. Tri : nom exact, début, contenu, puis approchants ; à égalité, français, anglais, autres langues. Un habitat reste listé tant qu'aucun Pokémon ne porte la recherche telle que tapée. **Hypothèses à confirmer** : début du nom à une faute seulement dès 6 lettres (deux dès 9), car « char » ramenait 112 noms sans rapport ; un nom anglais exact passe avant un nom français qui commence seulement par la recherche. Chinois : cantonais = mandarin (427) → ligne cantonaise masquée ; mandarin « A / B » avec A = cantonais (780) → mandarin n'affiche que B ; autres cas (Prinplouf, Étourvol, Cliticlic) inchangés. 998 tests passés. | Codé |
| Décisions du 28/12 au soir, transmises par Code (codées, non commitées ; 0015 non collée, tout changement SQL y va) | 0015 complétée : objets uniques, troc du marché, level_up_pokemon, règles K.O. et saison, apply_season, camping à plusieurs effets. Sac : Objets rares et Leurres uniques par personnage (croix de retrait pour le meneur) ; clic sur l'emoji = illustration, sur le nom = « Utiliser… » / « Donner à un Pokémon » ; « 🔁 Troc » pour le meneur ; 130 images d'objets sur 132. Cuisine : aliment choisi par boutons emoji, 6 cases d'épice (une Épice bonus par case), touches Z/↑ chauffer, S/↓ refroidir, Espace remuer, Pokémon chauffant (Feu, Vol, Électrique) et refroidissant (Eau, Glace), « Attiser » à l'éventail sans Pokémon chauffant (moitié moins fort), thermomètre, louche, chronomètre. Combat : la Méga-Évolution change les PV max (PV actuels en proportion) ; Rose affrontable à l'arène 1 (badge Piment) à la place de Solal, avec les Pokémon de Solal et les siens de type Eau, Plante ou Feu ; un champion battu donne PtdR et niveaux ; sélecteur de champion en cadres ; réserve adverse cachée en match officiel ; changement de Pokémon gratuit pendant la préparation du tour ; paire de champions esthétique (une équipe) ; V1 : vraie équipe pour les revanches ; objets dépensés en simulation non reportés ; capacités officielles prêtées aux champions pour l'instant ; « Partie terminée » proposée après Giratina-Éthernatos. Rencontres : Larveyette, Couverdure et Manternel toujours à la forme de la saison ; Marais Veur : attendre l'onglet ou un écran de gestion des rencontres par zone ; Sapereau et Excavarenne du marché sont des PNJ de dresseurs. Fiches : cadres élargissables, noms des statistiques selon la place, statuts impossibles selon le type non proposés, à 0 PV icône K.O. sans statut, modification sur place, faiblesses regroupées par multiplicateur, 🎀 « — », ⬆️ aussi pour le joueur quand la montée est permise, faiblesses dès « Avancé ». Plus de captures d'écran. À rappeler plus tard : sélecteur de dispositions, affichage du sac, « — » pour les puissances non numériques. En suspens chez Code : 17 questions sur les effets des capacités, import des onglets V2 à V4, plage bonus du Capstick. | Codé |
| Tower Defense (questionnaire 157, 28/12) | PV du groupe ; à 0, partie perdue en V1. Vagues : défaut par simulation, réglable par le meneur ; mode sans fin acheté dans le menu méta. Survie : un Pokémon contrôlable (le premier qui le pose), plus avec une amélioration du menu méta. | Validé |
| Enquête et film (questionnaire 156, 28/12) | En V1 tous les deux. Erreur : perte de PtdR et baisse d'une jauge de crédibilité (vide = enquête ratée). Événements du tournage : au hasard en V1, liste du scénario plus tard. | Validé |
| Donjon : Miel et Doux Parfum (28/12) | Au retour dans le Marais Veur après avoir gagné le mini-jeu, Miel ou Doux Parfum lance le donjon au lieu d'ajouter un Pokémon visible. | Validé |
| Donjon du Marais Veur (questionnaire 155, 28/12) | Pokémon K.O. sauvé par les autres joueurs ; défaite du groupe = sortie et perte de PtdR. Étages : défaut par simulation, réglable par le meneur, boss probable. V1 : tour de groupe ; plus tard peut-être sans tour par tour. Annexe N : mécanique en N.1, Marais Veur en N.2. | Validé |
| Combat final (questionnaire 154, 28/12) | Bonus des 18 types : à simuler. Monde Distorsion : V1 dans la zone de jeu d'exploration, mini-jeu plus tard peut-être. Xerneas ou Yveltal : chaque joueur choisit. Classement annexe N : N.2 (scénario de Uneon). | Validé |
| Éditeur de scénario : partage (28/12) | Un meneur partage son scénario en l'envoyant dans la boîte à propositions (annexe N.5, toutes les questions tranchées). | Validé (version ultérieure) |
| Éditeur de scénario : base (28/12) | Un meneur qui crée son scénario peut prendre un scénario existant comme base (annexe N). | Validé (version ultérieure) |
| Éditeur de scénario (questionnaire 153, 28/12) | Pokémon ajoutés par un meneur : « Pokémon personnalisés », visibles dans son scénario seulement ; tout ce qu'il crée peut être envoyé en boîte à propositions. Univers séparé par scénario. Titres et objets créables. Règles des champions réglables par scénario. Voir annexe N.5. | Validé (version ultérieure) |
| Scénario, prologues ou général (28/12) | À la demande de l'utilisateur, les décisions sont triées dans la nouvelle [annexe N](#annexe-n), pour un futur éditeur de scénario des meneurs ; questions en N.5, à poser au prochain questionnaire. | Noté |
| Compte rendu de Code (28/12, après-midi ; codé, non commité ; 0015 toujours non collée) | 🎀 « Faire tenir » : premier choix « Rien », bouton « Reprendre » supprimé. Ordre de l'équipe par glisser-déposer (poignée ⠿, appui long au doigt), joueur ou meneur de la table, fonction `reorder_team` (0015). ⬆️ d'un seul Pokémon réservé au meneur. Objet tenu en bas à droite de l'illustration (image de l'onglet 🎁Objets, 94 objets sur 132). Faiblesses, résistances et immunités : meneur, ou dès l'expertise « Avancé ». Statuts en images (Écarlate et Violet en grand, Légendes Arceus en petit ; emojis 🌱 😨 👻 💫 💕). Essai « Améliorée » appliqué à tous les essais : halo dégradé des types, capacités Physique/Spéciale/Statut en dégradés, contour doré si STAB (type Téra compris), PV en mots pour le débutant, poignée sur la barre de PV, statistiques en tableau, barres ou radar, 4 capacités jamais en 3 + 1. Essais « Bandeau » et « Boîte » fusionnés (une ligne, défilante, colonne, pastilles). Combat : nombre de Pokémon choisi parmi toute l'équipe ; simulation avec badges 0 à 8 et PV de départ au choix, bouton « Reporter sur la fiche » ; champions un par un, paires « Éole/Carolina » et « Drago/Roy » en duo, bouton « Vraie équipe » ; objet utilisé sans perdre le tour (un par tour) ; « Auto » au-dessus des capacités du champion ; Méga-évolution complète (X/Y/Z), Gigamax à défaut ; cristal Téra derrière l'illustration. **À valider** : en duel d'arène, un Pokémon de champion sans liste dans le tableur (126 sur 165) prend les capacités officielles de son numéro national ; faiblesses visibles dès « Avancé » ; ⬆️ individuel au meneur ; montant vide = 1 ; validation 700 ms après la saisie ; badge seulement en combat officiel ; une simulation ne consomme pas le vrai sac. Proposé par écrit seulement : autres présentations du niveau dans le bandeau. | En cours |
| Compte rendu de Code (28/12, nuit ; codé et testé, non commité ; 0015 écrite, non collée) | « Combat (essai) » devient « Combat libre » et « Duels d'arène » (questionnaires 144 à 146) : un duel par challenger contre sa copie du champion, niveaux 11/22/38/49/57/66/73/77 et 2/4/4/5/5/6/6/6 Pokémon selon ses badges (dernier +2 niveaux), un Pokémon à la fois, « Auto » pour le meneur, objets de combat du sac dépensés, « Abandonner » au lieu de fuir, PV et statuts enregistrés sur la fiche, badge au vainqueur, badge proposé après une défaite à la 1re arène ; champions importés de `Pokemon_idees.txt` (`src/data/champions.json`). Bracelet Téra / Téra-Méga : une transformation par combat ; drapeau « 🌀 Monde Distorsion atteint » → une de chaque sorte. Troc de Sapereau et d'Excavarenne dans la rencontre. Plaine Conscience (R1) importée, blocs avant/après la fin du jeu selon le drapeau « Partie terminée » (Ho-Oh niv. 80 après). Camping et cuisine : la Tente ouvre le mini-jeu (30 s, « Chauffer », « Refroidir », aide des autres joueurs) ; le meneur valide ; PV rendus = score/2 % des PV max (×1,5 Campeur), effet de la baie ×1,5 Cuisinier, épice jusqu'au prochain camping. Slice 2 commencée (fin de duel reliée, duels gardés dans le navigateur du meneur). Équipe : six affichages d'essai (🧪) soumis à l'utilisateur. **Hypothèses à valider** : Méga sans changement de PV max ; champion aux mêmes règles de bracelet ; objet = tour du dresseur ; Abandonner = pas de badge ; épice +10/+20/+30 % aux seuils 40 et 70 ; score moitié chaleur, moitié régularité ; PV rendus à chaque camping validé (pas d'horloge, passage jour/nuit non appliqué) ; « Baie Sitrus » = « Baie Citrus ». **Questions posées par Code** : seuils du camping ; équipes du rival à la 1re arène ; PtdR ou niveaux après un badge ; Manternel été/hiver inversés dans la Plaine Conscience (tableur) ; Celebi au Marais Veur sans onglet ; déclencheur du drapeau « Partie terminée ». | En cours |
| Ranch et Poké assist (questionnaire 152, 28/12) | Ranch : PtdR selon le temps ; mini-jeu de traite, Lait Meumeu selon le nombre d'Écrémeuh rameutés ; limite à décider quand il sera codé. Poké assist : pas en V1 ; un Pokémon de l'équipe aidera. | Validé |
| Théâtre (questionnaire 151, 28/12) | Duo contre Adèle et Arthéon : seul avec 2 Pokémon ou à deux joueurs, au choix (le challenger propose, le meneur valide). Concours = les scènes seulement ; une scène notée par le meneur donne un bonus de style au tour suivant et des points ; badge = victoire + score minimal (à simuler). | Validé |
| Course-poursuite en train (questionnaire 150, 28/12) | Tous ensemble dans la même scène ; le premier qui touche le sbire réussit pour tous ; combat de dresseur contre le sbire ensuite ; s'il n'est pas rattrapé, il s'échappe. | Validé |
| Désert, plongée, Bateau fantôme (questionnaire 149, 28/12) | Soif : une jauge par personnage. Plongée : V1 tirage par plongée, puis mini-jeu comme la pêche ; V2 mini-jeu d'exploration ; jauge d'air. Bateau fantôme : chance à chaque passage, ou décision du meneur ; forcément visible si une horde s'y trouve. Slice 26 corrigée : la proposition « Pokémon emprunté rendu à la fin de la mission » remplacée par la réponse déjà donnée (rendu quand le joueur le rend, emprunts à volonté, le meneur peut le réclamer). | Validé |
| Troc et vol (questionnaire 148, 28/12) | Troc : un échange par Baie Nanab, le joueur arrête ; le Pokémon reste tant qu'un joueur est dans la zone (troc relancé, combat, capture ou Capstick possibles). Vol : un « Volant » par personnage, sauf accord du meneur pour le groupe ; une partie du mini-jeu par joueur, les autres regardent (aide en V2 peut-être). | Validé |
| Décisions du 27/12 tard, transmises par Code (codées, non commitées) | 0014 collée par l'utilisateur. Pas de captures d'écran pour prouver le travail, seulement pour des propositions visuelles. Sac de la ligne du personnage : texte ↔ emojis instantané au redimensionnement. Modification des capacités : logo rond (Home) du type avant le nom, infobulle avec le reste. Compacte très étroite : sous l'illustration tout ce qui peut y aller ; plus de cases de capacité vides quand il en manque plus de deux. Badges de la fiche : un clic les montre en grand. Fenêtre des CT : hauteur réglable par son bord haut. 🌟 en modification : aperçu chromatique pour cet utilisateur seulement jusqu'à l'enregistrement. Filtres Puissance/Précision : tout tiret = capacités écrites « — ». « Faire tenir… » devient 🎀 en mode emoji. Clé USB confirmée : type principal de Silvallié robot, pas de transformation de Silvallié primordial. | Validé |
| Branches des rivaux, Évoli de Rose, œufs (questionnaire 147, 27/12) | Voie : un peu des trois (interactions, drapeaux, meneur), à affiner plus tard ; V1 simple, le meneur note la voie. Évoli de Rose et œufs : proposé par défaut au plus encourageant si codé, sinon à l'oral ; vote de l'équipe, le meneur tranche sans majorité. | Validé |
| Décisions du 27/12 au soir (3), codées par Code en 58e803a | Sac des personnages de la table : « 1 Hyper Ball », objets rares d'abord puis ordre d'ajout, sinon emojis (« 2🔴 ») puis points de suspension ; badges obtenus à gauche du Pokémon. Carte : Coin Plante-au-feu en dégradé vert → bleu → rouge, étiquette colorée mot par mot ; Pokémon presque aussi grands que le cadre. Fiche du personnage remontée sous les boutons. CT : tout filtre ou tri affiche la liste ; précision « toujours » → « — », toujours retenue par le filtre de précision. Cartes de Pokémon : « X/Y PV », « Statut : — » ou emoji + nom, raccourcis si la place manque ; boutons « = », « + », « - » ; « Atq. », « Déf. », « Vit. » ; catégories en icônes « Autocollant » de Pokémon Home ; en modification, bouton 🌟 au lieu de la case Chromatique ; Compacte à une colonne : illustration à gauche. **Clé USB sur Silvallié robot** (correction de la ligne du questionnaire 144, d'après l'utilisateur directement à Code) : change son type principal, 16 choix (sauf Acier, Divin, Téracristal et le type actuel), colonne main_type, migration 0014 (pas encore collée), noté au journal. Question posée par Code : Silvallié primordial → robot ? Retrait des fichiers générés : Code attend l'accord direct de l'utilisateur. | Validé |
| Rival à la 1re arène, Ligue, « Auto » (questionnaire 146, 27/12) | V1 : le rival (Rose ou Luther) qui propose le combat de la 1re arène remplace le champion ; plus tard peut-être un duo joueur + rival contre le champion à 2 Pokémon simultanés, à décider alors. Pas de « Auto » côté joueur en arène ni en Ligue. Ligue et soins entre ses combats : déjà répondu auparavant mais absent de la doc, noté maintenant (Conseil des 4 puis Maîtresse probablement, le meneur décide ; soins : le meneur décide, simulations à faire). | Validé |
| Combat de champion, suite (questionnaire 145, 27/12) | Copies du champion : le site propose, le meneur joue ; case « Auto » (le site joue), décochée = reprise de la main dès ce tour, comme dans tout combat hors JcJ. Retenter après une défaite : le meneur décide. 1re arène : après une défaite, le site propose le badge, le meneur valide ; ce combat peut être proposé par un rival (Rose ou Luther) et en JcJ. Objets du sac : permis comme ailleurs. | Validé |
| Combat de champion et Silvallié robot (questionnaire 144, 27/12) | À plusieurs : duels un par un, potentiellement simultanés, avec une copie du champion par challenger ; chaque copie prend l'équipe des badges de son challenger ; badge au seul vainqueur de son duel. Nombre de Pokémon : proposé par le challenger, modifié ou validé par le meneur. Silvallié robot existe dans le Pokédex (U773R, à côté de U773 primordial) : la Clé USB doit lui donner cette forme, contrairement à ce que disait la ligne précédente. | Validé |
| Décisions du 27/12 au soir (2), codées par Code en dcdd5f0 | Bracelet Téra : « Permet de téracristalliser une fois par combat, dans un type choisi parmi ceux des badges d'arène obtenus. Amélioré, il devient le Bracelet Téra-Méga. » Masques : « Permet de changer la forme d'Ogerpon ». Tente : hors combat, lance le mini-jeu camping et cuisine (pas encore codé, pas de bouton Utiliser). Atelier Pokéball : fabrication d'objets à partir de leurs ingrédients (craft_item, workshop_recipes, 0013) ; recettes du §17 sauf « Leurre d'un type » ; l'ingrédient « Leurre » prend le leurre le plus nombreux du sac ; option « Seulement ce que le sac permet ». Cartouches : forme de Motisma ; Clé USB : Genesect et Silvallié robot (seulement noté comme utilisé). Scalpion : brave ou lâche à une chance sur deux, tiré par la base à l'évolution par niveau (evolve_pokemon). Badge Draconique : Téra Dragon. Carte : fiche ouverte → illustration (sexe, forme) sur toutes ses zones, zone filtrée mise en avant ; survol d'une zone grise ne masque plus les autres. En-tête du Pokédex réduit par étapes (« N Pkmn, X possédés, Y vus » → « N Pkmn » → 🔢 → bouton retiré → compte retiré). Recherche de CT : 0 inclut les « — ». Objet à donner : taper « CT » ouvre le choix de CT. Infobulles à lister après la V1. 0013 pas encore collée. | Validé |
| Décisions du 27/12 au soir, transmises par Code (codées, non commitées) | Hypothèses de Code validées : vitamines +2 par prise, 10 au plus par statistique ; bonus du Capstick 0/5/10/10/15 ; scan sur 5 degrés ; badges tels que codés. Badges : gagnés automatiquement à la victoire contre le champion (pas encore branché, faute de combat de champion), ajoutés ou retirés par le meneur sur la fiche ; en mode « emoji », illustrations du dossier Drive des badges (sans les images « alter »), grisées quand non obtenus dans l'éditeur ; en mode « libellés », leur nom. **Écart à trancher** : le Drive nomme un badge « Draconique (Dragon) », les données des badges Téra donnent Vol. Filtre des CT : la puissance minimale ignore les capacités de statut. Emoji du Poison : ☠️. Pokédex : deux types empilés comme au choix du premier Pokémon ; le nom du lieu en tête de liste ouvre la carte. Carte avec une fiche ouverte : seules ses zones encadrées, les autres grisées sans cadre, nom au survol ; illustration réduite pour tenir dans le cadre ; Canal Terre en rectangle incliné à 44°, derrière les autres lieux. Équipe en vue « Liste » : logos de type ronds « HOME » devant les capacités ; 💖 sans texte (« Soigner l'équipe » en infobulle) ; ⬇️ entre ⬆️ et la case de montée permise ; infobulles « Compacte », « Carte », « Liste » ; grande illustration à gauche, plus petite en haut quand la place manque. En-tête de la fiche : imprimante et « Modifier la fiche » réalignés. Scalpion : deux formes déjà distinctes dans le Pokédex (brave U624B, lâche U624L) ; question posée par Code à l'utilisateur : tirer la forme à une chance sur deux à la rencontre. |
| Compte rendu de Code (8c7b8c4, 27/12) | Décisions de l'utilisateur codées : capture = 40 × PV perdus / max(PV max ; 1) ; fuite : un clic fait fuir le sauvage, un clic maintenu toute son équipe ; CT, leurres et objets rares restent dans le sac, Nectar infini ; Repousse et Miel sans choix de Pokémon ; un leurre utilisé lance le mini-jeu de pêche ; effets des pierres (évolution du Pokédex), des CT (choix du Pokémon, oubli au-delà de 4) et des vitamines ; badges sur la fiche (cases à cocher), type Téra choisi parmi ceux des badges ; liste du Pokédex : types empilés et plus petits, puis logos ronds de Poképédia ; carte ouverte par l'emoji d'habitat de la liste et par un bouton de la fiche. Questionnaire 138 codé : Capstick R2 à R8, drapeau « après-jeu », objet Masques, force au scan. Hypothèses de Code à valider : vitamines +2 par prise, 10 au plus ; bonus du Capstick 0/5/10/10/15 ; force au scan sur 5 degrés (somme des statistiques contre la moyenne de l'équipe) ; badges posés par le meneur seul. Pas codés : Ellipse, Balls d'emprunt, Scalpion, capture à plusieurs et retour du PC au R8, questionnaires 139 à 142. Migration 0013 enrichie, pas encore collée. |
| Conseils tirés d'autres jeux, questionnaire 143 (27/12) | Lecture à voix haute des textes (synthèse vocale du navigateur) : plus tard. Rattrapage (Multi Exp) : quand le niveau moyen d'une équipe est 5 niveaux ou plus sous celui de la table, le site propose plus souvent une montée de niveau pour elle, le meneur valide. Bouton « Pourquoi ? » après une attaque (détail du calcul : puissance, statistiques, type, STAB, critique, météo, titre) : meneur seul ; avec un bouton « Envoyer en boîte à propositions » qui commence la proposition par ce calcul, les dernières actions qui y ont mené (tirées du journal) et le bloc HTML du combat en pièce jointe. Échanges entre tables : pas en V1 ; ensuite, seulement pour un personnage qui possède Hoopa et le Vase Scellé. |
| Conseils tirés d'autres jeux, questionnaire 142 (27/12) | Ping sur la carte (Roll20, Foundry) : meneur seul ; cercle animé chez tous les membres de la table. Raccourcis clavier pour le meneur (rencontre, dés, tour suivant, annuler ; aide par « ? ») : personnalisables ; un raccourci sans touche est désactivé ; inactifs pendant la saisie de texte. Repères sur la carte de la région (à la place d'un objectif affiché) : chaque joueur pose ses icônes avec une infobulle, puis peut les proposer aux autres joueurs de la table, qui les acceptent ou non. Joueur absent à une séance : le meneur choisit pour son personnage entre suivre le groupe sans combattre (ses Pokémon ne gagnent pas de niveau), être joué par le meneur ou le mode Auto, ou rester où il était. |
| Conseils tirés d'autres jeux, questionnaire 141 (27/12) | Carte X (jeux de rôle sur table) : non. Combat réglé automatiquement contre un sauvage beaucoup plus faible (Écarlate et Violet, Légendes Arceus) : pas en V1 ; plus tard, seulement avec au moins 20 niveaux d'écart. Fourchette de dégâts estimés au choix d'une capacité (Pokémon Showdown) : pour le meneur seul ; les joueurs voient l'efficacité du type. Bonus de capture en approche discrète, de dos (Légendes Arceus) : pas en V1, à voir plus tard. |
| Talents : différences entre la feuille 💻PC et les jeux (questionnaire 140, 27/12) | Comparaison faite par Claude sur les talents de l'onglet 💻PC ; les autres concordent avec les jeux ou sont propres à Uneon (Rage, Composteur, Bons bonbons, Pop-corn, Esprit empoisonné, Opéra, Jeu vidéo, Supernageur, Manteau de fourrure). Statik et Corps Ardent : déclenchés par une capacité de contact, comme les jeux (Joli Sourire aussi). Chapardeur : version de la feuille (au début du combat, jet dans les Drops contre un sauvage, vol de l'objet tenu contre un dresseur). Ramassage : version de la feuille (en se promenant, contre des sauvages, ou quand un allié a utilisé un objet alors qu'il n'en tenait pas). Guérisseur : version des jeux (30 % de chances par tour de soigner le statut d'un allié) ; la version de la feuille devient un nouveau talent, Pharmacien (ses capacités Eau et Fée guérissent la cible), donné à Rémorai de Uneon. Fantômasque : aucun dégât la première fois (feuille). Regard Vif : effet des jeux (précision qui ne baisse pas, esquive adverse ignorée) plus précision ×1,1. Aéroporté : Attaque augmentée par le vent et immunité aux capacités de vent. Gluco-Voile : protège du sommeil le Pokémon et ses alliés. Aroma-Voile : liste des jeux plus Lien du Destin et Joli Sourire. Torche : le dégel par une attaque Feu reçue est une règle générale, pas un effet du talent. |
| Valeurs des titres (questionnaire 139, 27/12) | Détail au §14. Corrections de l'utilisateur : Topdresseur ×1,2, Champion d'arène ×1,25, Complice ×1,1, Policier ×1,5 ; Éleveur : montée de niveau proposée plus souvent ; Évolueur : niveau d'évolution ×0,9 ; Collectionneur : MIN(20 ; MAX(10 ; possédés / 2)) (plafond conseillé par Claude) ; Statik retiré (doublon d'Électricien) ; Kimono ×1,1 aussi pour Évoli ; Médium : type du premier Pokémon visible en cliquant sur le dresseur hors combat ; Partenaire et Artiste : propositions de Claude validées. Toutes les valeurs sont à vérifier par simulation. |
| Pokédex et carte : demandes d'interface (27/12, codées par Code, non commitées) | Pokédex : filtres sur une ligne (recherche de 200 à 340 px, Type, « Pokédex de », Possession, puis réglette des vignettes à droite, 120 px) ; empilés sur petit écran. Colonnes « Par habitat », liste et fiche réglables par deux lignes à glisser (aussi aux flèches du clavier ; double-clic = largeurs par défaut) ; minimums 150, 200 et 280 px (46 px habitats repliés) ; ratio gardé dans les réglages du compte (`pokedexColumns`), appliqué quand la fenêtre change de taille ; lignes masquées sur petit écran. Carte de la région : nom de chaque zone de la couleur de son carré sur fond noir, fond blanc si le contraste avec le noir est sous 4,5 ; zone arc-en-ciel : nom blanc souligné d'un trait arc-en-ciel. |
| Points restants du tour des sources (questionnaire 138, 27/12) | Capstick : améliorations par Centre Ranger (R2, R5, R6, R8) d'après `Pokemon_idees.txt`. Titres : règle commune, puis valeurs titre par titre (questionnaire dédié à venir). Légendaires des tables ordinaires : combat sans capture avant le Capstick final ; Latias et Latios jamais dans le Monde Distorsion. Dresseurs de route, mission Ranger avec Miel et saisons : importés. Talents : textes de 💻PC font foi ; chaque contradiction avec les jeux est soumise à l'utilisateur. Objets « En questionnement » : seul « Masques » (un objet pour changer la forme d'Ogerpon de Uneon ou officiel), après le Miroir Sacré ; les autres pas en V1. Ellipse : niveaux en V1, objets et dégâts plus tard. Retenu : Balls d'emprunt verrouillées si le joueur trahit la Team ; non retenus : Faux-Chage d'office, limite de 2 au Centre Ranger, bouton de changement de forme. Chromatique des Pokémon de PNJ nommés : tiré une fois, gardé. Après-jeu : drapeau « partie terminée » proposé par le site, posé ou retiré par le meneur. Scan : force par rapport à l'équipe en plusieurs degrés ; bouton « carte » sur la fiche (zones grisées ou colorées selon le mode spoiler). Scalpion : tirage à une chance sur deux tant qu'il n'y a pas de natures. |
| Tournoi, Tower Defense, théâtre, cartes (questionnaire 137, 27/12) | Tower Defense : le Pokémon de plus bas niveau de l'équipe se pose gratuitement (phrase d'`a_coder.pdf` relue) ; vagues tirées des Pokémon de la zone, Spectre et thème Halloween en priorité. Télésiège Commune Hiver – Hameau Diable : chute la première fois vers le Cimetière Rance (illusion révélée au Hameau Diable), raccourci ensuite. Le théâtre est l'arène du Hameau Diable (duo Adèle et Arthéon). Tournoi entre joueurs pour le titre de Maître de la Ligue, et pour le Champion du Hameau de lait : en V1. Cartes : champs notés seulement ; question à reposer après une première version des cartes. |
| Décisions du 27/12 transmises par Code (deuxième liste, codées et commitées en 09a3581) | Objets hors liste ajoutés par un meneur : rangés pour cette table seulement, dans une poche existante ou nouvelle (`table_custom_items`, migration 0012) ; bouton « Ranger et ajouter ». Listes flottantes : n'agrandissent jamais la page. Sac dans l'ordre de la liste des objets (Lait Meumeu entre Super Potion et Hyper Potion) ; emojis Soins 🥤 et Améliorations 💊 ; logos de ce que soignent les baies, type des pierres, Pokémon des fossiles ; triangles ▲▼ pour la quantité (0 retire l'objet). Choix d'une CT : « Toutes » puis A à Z, rien listé avant un choix, filtres (type, puissance, précision, effet) et tris. « Puissance doublée sous Pluie… » est l'effet de Ball'Météo, pas une capacité. Plusieurs Balls au même tour : voir la ligne « Deux Balls » (fonctions de la 0012). Types d'un sauvage : affichés si l'espèce a été scannée ou capturée, sinon logo « Inconnu » ; le scan ne vaut que pour celui qui scanne. Fiche : disposition des cartes de Pokémon B, C ou D choisie par utilisateur (🔳, 🎴, 📋), carte A retirée. Combat d'essai : « Tous en même temps » ou « L'un après l'autre » par équipe. Pokédex : « possédé précédemment » en rose, filtre « Possession » à choix multiples. Une connexion par onglet. 0011 et 0012 collées par l'utilisateur le 27/12. En attente : équilibre de la capture. |
| Décisions du 27/12 transmises par Code (première liste) | Poches du sac, dans l'ordre : Balls, Soins (baies après les soins ; chaque soin affiche ce qu'il rend), Objets tenus, Améliorations, Évolution, CT, Leurres, Trésors (Engrais, Repousse, Miel en tête), Fossiles, Objets rares, Divers ; un emoji par poche ; remplacent les catégories du questionnaire 106. Poche CT : une CT par capacité du jeu, pas d'objet « CT (diverses) ». Pas de Gemme Sésame : le Bracelet Téra s'améliore en Bracelet Téra-Méga, un par personnage. Types d'un sauvage : toujours visibles des meneurs. Compte supprimé : le journal garde le nom des personnages, seul l'auteur devient « Compte supprimé ». Combat d'essai : 1 à 6 Pokémon par équipe ; capacités comme sur la fiche (montée de niveau, CT, puis toutes) ; après une Ball ratée, le meneur dit si le Pokémon attaque ou fuit. Sélecteur « Taille fixe » à droite de la taille du Pokémon. Les autres hypothèses de Code sont validées. |
| Lanternes, combat final, Marais Veur, Mechas (questionnaire 136, 27/12) | Lanternes : toutes les phases (montée, lasso autour d'un objet mobile, cerf-volant offert contre des PtdR). Temple des Zarbi : Méga-Xatu de Uneon seul pour l'instant. Table « Monde Distorsion » propre. Combat final : toutes les étapes de `Pokemon_idees.txt` ; raid = perte fixe de PV max par allié et par tour, proposée par le site, validée par le meneur. Orbes Perlé, Adamant, Platiné et Plaque Légende en après-jeu. Combat des Légendes : scène regardée (mode Auto), Pokémon étranger Gigamaxé par Éthernatos ; vidéo YouTube plus tard. Bois Perdus : V2. Nectar Plumeline unique : échange Plumeline de Uneon contre la forme officielle choisie. Mechas : films et Team ennemie ; Légendaires robotisés moins forts que les vrais. |
| Hameau de lait, Épave, porteur (questionnaire 135, 27/12) | Hameau sur une terre nouvelle (la Côte Eau reste à part). Les 8 lieux comptent comme des zones (investis pareil, comptés pour Jirachi). Effets de toutes les zones sauf la Prison (note au meneur), avec les propositions validées et corrigées : Ferme = œuf d'un Pokémon sauvage accessible au Hameau ; Cabanes à oiseaux = parcours aérien ; École = leçons, quiz et attaques du titre Écolier ; Sources thermales = couveuse et bain revigorant ; Cimetière = vaut le Cimetière Rance pour les évolutions, variante Tower Defense à voir ; Temple = purification et bénédiction. CT du magasin selon les zones construites. Parc Safari : Safari Balls, appâts et autres objets à simuler, bonus du Capstick. Épave Enture : tout d'après la source (boss Mosamort, pépites ×1,5 au musée, passages selon la taille). Porteur : ×0,75, ×0,9 avec Surfer ou Dresseur Aérien, à simuler. Pas d'amitié des Pokémon en V1 dans tout le jeu (le meneur juge). |
| Contradictions des sources (questionnaire 134, 27/12) | Capacités en plusieurs coups : probabilités des jeux (2 coups 35 %, 3 coups 35 %, 4 coups 15 %, 5 coups 15 %). Méga-évolution : le Bracelet suffit. Lokhlass du désert : prêté à Val Sahérienne, rendu au Centre Ranger de la Route 6 ; au Volcan Fer, les joueurs le quittent, il continue sa route et on le retrouve dans la zone si l'on n'a pas trop tardé. Abo au Nv22 : type de la dernière attaque du combat (Glace ou Eau → noble, Poison ou Feu → aventurier), sinon tirage. Osselait : mis K.O. au Cimetière Rance, il peut évoluer en Ossatué, ce qui le relève avec la moitié de ses PV max. Miel ou Doux Parfum : questionnaire 53 gardé. Un seul « Combat des Légendes ». Tour de combat : récompense par étage et par série pour l'instant, simulations à faire. Pokémon suiveur : plus tard. |
| Braquage, désert, Team des Teams (questionnaire 133, 27/12) | Braquage : PtdR proposés par le site selon le résultat, validés par le meneur. Soif au désert : monte selon la distance parcourue dans la zone. Team des Teams : rangs gagnés par des missions précises du scénario. Train, précision de l'utilisateur : les joueurs poursuivent un sbire qui s'enfuit dans le train ; les Pokémon sauvages courent à côté, ils ne poursuivent personne. On chevauche ses Pokémon chevauchables (liste à établir, les volants qui portent sans difficulté y figurent d'office) ou un Pokémon sauvage capstické à côté du train. Le sbire chevauche aussi ses Pokémon et en envoie pour faire obstacle ; les joueurs brisent ou franchissent les obstacles avec leurs Pokémon ou des capstickés. |
| Œufs, quiz, Casino, Tour de combat (questionnaire 132, 27/12) | Éclosion : durée selon l'espèce, accélérée par certains talents d'un Pokémon de l'équipe comme dans les jeux ; l'œuf est dans le sac, pas dans l'équipe. Quiz : 5, 10 ou 20 PtdR par bonne réponse selon la difficulté. Casino : premiers jetons au guichet, à la première visite, nombre à simuler quand les jeux seront décidés. Tour de combat : série gagnée = PtdR croissants par série consécutive + objet rare validé par le meneur. |
| Apparitions massives, Méga et Téra (questionnaire 131, 27/12) | Vague : combat de horde (les 5 Pokémon en même temps contre l'équipe active). Vagues partagées par la table : le premier personnage entré dans la zone les déclenche, les présents combattent ensemble. Méga-évolution : Bracelet seul, sans Méga-Gemme ; tout Pokémon peut méga-évoluer, même sans ligne Méga (illustration gardée, BST + 100 au prorata des BST actuels) ; une illustration Méga ou Gigamax sert pour les deux si l'autre manque. Téracristallisation : STAB ×1,25 sur les capacités du type Téra, sans cumul si le type était déjà le sien. |
| Football : règle retenue (décision de l'utilisateur, 27/12) | L'utilisateur garde les deux propositions issues des simulations du 27/12 : le « dé de la valeur » (chaque camp lance un dé d'autant de faces que sa valeur, égalité au camp qui défend) et le jeu à trois lignes. 2 contre 2 : règle de `Scenario.docx` avec ce dé, sans passe, comme proposé. 6 contre 6 : trois lignes, dribble ou passe, 2 × 16 tours puis 5 tirs au but et mort subite (règles complètes : slice 16). Simulations (165 Pokémon de Uneon, formule des statistiques du site) : avec ce dé, le favori gagne environ 70 % des 2 contre 2 et 63 à 70 % des 6 contre 6, presque aucun match n'est joué d'avance, et un 2 contre 2 dure environ 15 jets ; avec les d20 et d50 du scénario, le favori gagnait 94 % des matchs dès le niveau 25, et dans 37 % des matchs un camp ne pouvait jamais marquer. Titre Athlète au football, décidé ensuite : ×1,2 pour le premier Pokémon aligné dans le match, ×1,1 pour les suivants (simulé contre une équipe au hasard : 61-65 % de victoires en 2 contre 2, 62-68 % en 6 contre 6 ; ×1,2 pour tous donnait 64-68 % et 69-77 %). Multiplicateur de type : ligne suivante. |
| Football : multiplicateur de type (demande de l'utilisateur et simulations, 27/12) | Demande : une capacité super efficace ou peu efficace au tir au but ou à la reprise du ballon donne un multiplicateur ; une immunité donne le même écart qu'une double faiblesse. Simulé : la valeur lancée (Puissance + statistique) est multipliée par k si la capacité est super efficace et par k² en double faiblesse ; elle est divisée par k si la capacité est peu efficace, et par k² en double résistance ou en cas d'immunité (quel que soit le second type) ; chacun choisit sa capacité parmi les 4 qu'il connaît ; le site réutilise sa table des types (type Divin compris). Contre un adversaire tiré au hasard, un Pokémon a une capacité super efficace dans 30 % des cas environ, et seulement des capacités peu efficaces dans 6 à 10 %. « Reprise du ballon » lue de deux façons : l'arrêt du gardien (qui lance déjà une capacité) ou le défenseur qui reprend le ballon pendant un dribble ou une passe. Tir + arrêt à ×1,5 : un tir super efficace vaut +10 % sur toutes les statistiques, une double faiblesse +16 % ; en 2 contre 2, le favori gagne 70 à 73 % des matchs au lieu de 69 à 72 % ; en 6 contre 6, 66 à 72 % au lieu de 63 à 70 % ; au plus 4 % de matchs joués d'avance ; le favori change dans 7 à 11 % des matchs ; les chances de marquer sur un tir ne changent presque pas. À ×2 : jusqu'à 9 % de matchs joués d'avance, et 9 à 12 % de chances seulement face à une double résistance ou une immunité. Avec la reprise par le défenseur en plus, à ×1,5 : 2,4 à 2,5 buts par 6 contre 6 au lieu de 2,5 à 2,8, et jusqu'à 8 % de matchs joués d'avance. Recommandation : tir + arrêt à ×1,5, rien sur les dribbles et les passes. Repère : Pokémon GO compte ×1,6 et ×0,625, et une immunité comme une double résistance. Décision de l'utilisateur (27/12) : ×1,5 sur le tir et l'arrêt du gardien. Choix au hasard des capacités (simulé à la demande de l'utilisateur, niveau 25) : le favori et les matchs joués d'avance ne bougent pas ; un tireur qui choisit au hasard marque 44 % de ses tirs au lieu de 52 %, et contre un gardien qui choisit au hasard 57 % ; bien choisir sa capacité compte donc. |
| Boîte à propositions : pièces jointes, inspection, brouillon (demande de l'utilisateur et questionnaire 130, 27/12) | Demande : joindre à une proposition des images (par lien ou fichier), chacune retirable par une petite croix ; un bouton ouvre un mode « inspection » : la boîte se cache, l'élément survolé est recouvert d'un cadre transparent qui l'éclaircit en thème foncé et l'assombrit en thème clair ; maintenir le clic revient à la proposition avec un bloc retirable qui contient le HTML de l'élément dans son état du moment, sans déclencher l'action habituelle du clic ; fermer la boîte ne perd pas la proposition commencée. Brouillon : réservé à l'utilisateur, effacé seulement quand le texte, les images et les blocs HTML sont tous vidés (ou à l'envoi) ; gardé dans ce navigateur, à part pour chaque compte, à jour en direct entre les onglets, rien en base (l'anonymat reste entier ; il ne suit pas sur un autre appareil). Images : 3 au plus, réduites à 1600 px (WebP, 300 Ko au plus) ; fichier, lien, collage (Ctrl+V) ou glisser-déposer ; les images envoyées sont stockées sans lien avec le compte et modérées comme les illustrations (visibles tout de suite, signalement par tout compte, masquage par un meneur). Inspection : appui long seul (0,5 s), sans flèches ni étiquette ; Échap annule ; au doigt, appui long ; l'état des champs (texte saisi, cases cochées, choix des listes) est écrit dans le HTML. Bloc HTML : visible des seuls meneurs ; il porte la page d'origine (avec l'adresse) et le contexte d'affichage (thème, couleur, taille de la fenêtre, langue, version du site) ; déplié, il montre le code brut et un aperçu dans un cadre isolé (aucun script, rien de chargé depuis l'extérieur). Anonymat : si un bloc contient le pseudonyme du compte ou le nom d'un de ses personnages, le site demande confirmation à l'utilisateur (à l'envoi, moment choisi par Claude). Autres idées retenues : « Mes propositions » (un jeton secret gardé par le navigateur, la base ne sait toujours pas qui a écrit : retrouver ses propositions, les modifier ou les retirer, pastille sur 📥 quand un meneur répond) ; catégorie facultative (Bug, Idée pour le site, Règle du jeu, Pokédex, Autre), recherche dans le texte, tri (récentes, plus de 👍) ; propositions proches montrées pendant la saisie, contre les doublons ; bouton « Copier pour Claude » des meneurs (la proposition, ses images et son HTML en Markdown). Idée ajoutée par l'utilisateur : envoyer une erreur du journal en proposition, avec les quelques entrées qui la précèdent pour le même compte (hypothèse de Claude, à confirmer : les 10 précédentes ; extrait visible des seuls meneurs, comme les blocs HTML). Rappel : le statut « Faite » (S24) et la catégorie (§13) étaient décidés mais pas encore codés ; ils viennent avec cette brique. Changements SQL dans la 0011, pas encore collée. |
| Compte rendu de Code du 27/12 et relecture de la 0011 (deuxième version) | Commité et poussé par Code (5d11d1f) : 1. export des tables dans « Mon compte » (cadre « Exporter mes données », tables cochées, bouton absent sans table menée), Konami code retiré ; 2. libellés « X de Uneon », « X de Sinnoh » ; 3. interrupteur « Taille fixe » (Dresseur·se / Pokémon) à droite de l’illustration, à la création (étape Apparence) et sur la fiche, le Pokémon gardant sa taille par défaut ; 4. choix du Pokémon de départ : formes de jour et de nuit dans une même case (deux illustrations, jour à gauche, nom sans « de jour / de nuit », types de la forme choisie, ceux de nuit au survol) ; 5. recherche par le nom d’une évolution : seulement les vraies pré-évolutions, au niveau de la forme (Berserkatt → Miaouss de Galar seul) ; 6. recherche dans toutes les langues (langue du site, puis anglais, puis les autres ; en japonais, nom déposé et romaji des katakana, `src/data/romaji.json`, 666 noms) ; 7. carte : survoler un cadre masque les autres cadres et leurs noms ; 8. Mordudor de Uneon (jour et nuit) ajouté au Mont Struosité (`src/data/habitatAdditions.json`) ; 9 à 11. Pokédex hors table : Poké Ball rouge ✓ « possédé » (un personnage du compte l’a, hors PNJ et brouillons ; pas cliquable), bleue ♥ « voulu » (un clic marque ou annule) ; filtre « Possession » (Tous, Possédés, Non possédés, Voulus) ; compteur « N Pokémon, dont X possédé(s) », « et Y vus » avec l’état vu ; « voulu » est un réglage du compte (« pokemonVoulus » dans l’export du compte), les anciennes marques « capturé » sont abandonnées ; 12 et 13. mode édition du Pokédex : un meneur modifie une espèce (types, talent, information, statistiques, évolutions) pour ses tables, avec effet immédiat, ou la propose pour tout le site ; bouton « Revenir à la version du site » ; la modification la plus récente d’un meneur de la table l’emporte sur celle du site ; 14. une modification appliquée peut être refusée ensuite : elle est alors retirée de l’espèce pour tout le site (remplace « plus refusable une fois appliquée ») ; 15. les modifications appliquées arrivent chez les joueurs connectés en 10 secondes environ ; 16. un retour à un point de restauration ramène aussi les fiches, les équipes, le PC, les PtdR et un personnage supprimé (si son joueur est encore membre de la table) ; annuler un retour ne supprime jamais un personnage ; un Pokémon échangé depuis reste à son nouveau propriétaire ; 17 et 18. questionnaire 111 fait : un clic sur l’illustration du dresseur ou d’un Pokémon l’affiche en grand (clic ou Échap pour fermer) ; le nom de l’espèce ouvre sa fiche du Pokédex, avec un bouton « Retour à la fiche » ; 19. un seul réglage de volume pour le site et les mini-jeux ; 20. l’évolution par niveau se lit au niveau de la forme ; 207 évolutions de formes ajoutées (0011). Le retrait du Konami code et le point 16 ont été demandés par l’utilisateur à Code (confirmé par Code le 27/12, avec les messages de l’utilisateur : « finalement, ne pas passer par un code Konami » ; « on doit pouvoir faire un retour sur les fiches, les équipes, et les PtdR » ; « un personnage supprimé doit pouvoir être restauré ») ; les décisions sont mises à jour (§ « Export vers le tableur » et son test, M.2, S1, « Fiche d’un personnage commun à plusieurs tables », modèle de données). Conséquence, hypothèse de Code rappelée à l’utilisateur : un retour change aussi le personnage dans ses autres tables. Relecture de la nouvelle 0011 par Doc : RLS activée et droits retirés sur `species_overrides`, `restore_points` et `master_species_overrides` ; fonctions en security definer avec search_path fixé (sauf `clean_species_changes`, fonction pure) ; 14 accordées au site, les internes non ; contrôle meneur sur l’édition, l’application, le refus et la restauration ; pas de faille. Points d’attention : droit à l’effacement corrigé par Code dans la 0011 (un déclencheur avant la suppression d’un compte retire ses personnages et le compte des copies des points de restauration ; relu par Doc, droits retirés au site) ; un personnage supprimé seul reste dans les copies, pour qu’un retour le ramène ; restent les noms des personnages d’un compte supprimé dans le journal des tables (0010) et dans le libellé des points, que Code propose à l’utilisateur ; ces copies grossiront avec le PC (noté pour la brique PC) ; la cible d’une évolution modifiée n’est vérifiée que dans sa forme d’écriture (gardé : la base n’a pas la liste complète des identifiants ; le formulaire n’envoie que des identifiants du Pokédex, et seul un meneur enregistre). Toujours à coller par l’utilisateur, après une sauvegarde. |
| Football (questionnaire 129, 27/12) | Pokémon de l’équipe de chaque joueur. Un tour se résout quand tous ont choisi ; le meneur peut choisir pour un joueur. Vainqueurs : PtdR. Règle de `Scenario.docx` (terrain du Bourg Saint Fines-Herbes, 2 contre 2) proposée à l’utilisateur : un gardien et un buteur/défenseur par camp ; le plus rapide des défenseurs devient buteur ; dribble = Vitesse + d20 contre Vitesse + d20 du défenseur (raté : le défenseur adverse devient buteur) ; tir = une capacité + Attaque (ou Attaque Spé selon la capacité) + d50 contre une capacité du gardien + Défense (ou Défense Spé) + d50 ; puis le ballon passe à l’autre camp ; 2 buts gagnent. Perdants : pas de perte de PtdR ; tous les Pokémon gagnent de l’expérience (au plus un niveau par jour) ; des PNJ peuvent prêter leurs Pokémon au match. Au-delà de 2 contre 2 : « gameplay à définir ». Mise à jour (27/12) : règle gardée avec le dé de la valeur à la place des d20 et d50, et jeu à trois lignes au-delà de 2 contre 2 (ligne « Football : règle retenue »). |
| Minage et fossiles (questionnaire 128, 27/12) | Limite : une partie par personnage et par jour de jeu. Fossile « mal ressuscité » : 10 %. Revitalisation : ne coûte que le fossile, qui est consommé (précision de l’utilisateur). Coups en V1 : proposition reprise de `Scenario.docx` (pioche d5, un 5 fait 10 ; marteau d10 + 15 ; état de la roche décrit en texte ; PV de départ du mur non précisés dans le scénario) : confirmée par l’utilisateur le 27/12, avec un mur de 100 PV. |
| Capstick avancé (questionnaire 127, 27/12) | Fin du contrôle d’un Pokémon capstické : la première de ces trois choses (sortie de la zone, une action faite, « Libérer » par le meneur). Actions hors combat : proposées d’après les capacités et les mentions « Nageur » et « Volant », le meneur coche ou décoche des actions possibles puis valide. Appel à l’aide : le meneur décide de la suite. Ranch : `Pokemon_idees.txt` (lignes 376 et 1259) le place à Val Sahérienne (ville de l’arène Vol/Dragon, niveau 49), pas au Centre Ranger (Désert aux ions, ligne 379) ; aucun autre détail (ni règle ni récompense) ; lieu confirmé par l’utilisateur le 27/12 : Val Sahérienne. |
| Après-jeu (précision de l’utilisateur, 27/12) | Un post-game est éventuellement à prévoir dans une version finale du site, avec les fusions de Necrozma et/ou de Zygarde à affronter. Hors V1. |
| Campagne complète (questionnaire 126, 27/12) | Drapeaux : posés d’office par les actions suivies, le meneur peut en poser ou en retirer. Titres : le site propose, le meneur attribue ; un seul titre, le nouveau remplace l’ancien et doit être plus mérité. Ligue : événement aux Colonnes Lance, puis Conseil 4 et Athéna ; membres non décidés (probablement Sherman ; Professeur Cerise ou Monsieur Framboisier au choix du dresseur ; Beladonis ou Cathy ; Rose ou Luther, autre option sans rival présent) ; « Conseil des 4 » du classeur Protagonistes n’est qu’un nom de table ; soins entre combats à décider par simulation. Sauvegarde finale : Panthéon (équipe et fiches gardées à la victoire, consultables). |
| Concours et Pokéathlon (questionnaire 125) | Costume : noté par le meneur seul, sans proposition du site. Performance : une attaque combinée, notée une fois. Titres Star et Athlète : ×1,2 pour commencer, puis simulations. Participation du dresseur : bonus de mise en scène donné par le meneur en V1 ; mini-jeu de rythme à voir ensuite. |
| Échanges et quêtes (questionnaire 124) | Titre Échangeur : tolérance ± 30 % au lieu de ± 15 % (Crystal et PNJ). Évolution par échange : les Pokémon officiels concernés (Kadabra, Machopeur, Gravalanch, Spectrum…) évoluent à l’échange, pas ceux de Uneon. Inventaire limité du PNJ qui rejoint l’équipe : conseil au meneur, rien à coder. Récompenses de quête : PtdR obligatoires (proposés par le site, ajustés et validés par le meneur), puis au choix du meneur objets, amitié PNJ, œuf de Pokémon. |
| Camping et cuisine (questionnaire 123) | PV rendus selon le score de cuisine (jusqu’à 50 % des PV max, une fois par jour de jeu). Titres Campeur (PV rendus) et Cuisinier (effet des baies) : ×1,5. Tente : partout, le meneur valide. Aide à la marmite : les Pokémon de l’équipe de chaque joueur qui aide (plusieurs joueurs sur le même mini-jeu) ; autant de boutons que d’effets, par exemple « Chauffer » (Feu, Électrique) et « Refroidir » (Vol, Eau, Glace), soit deux boutons. |
| Pêche et plantation (questionnaire 122) | Objets du fond : tirés dans les Drops de la zone. Titre Pêcheur : plage de tirage en plus, qui donne des Pokémon rares de l’eau. Un Pokémon remonté coupe le mini-jeu pour que le joueur choisisse de l’affronter (d’office si la case est cochée) ; la pêche se relance sans limite dès qu’on a la Canne ; sans Canne, cliquer sur l’eau lance le dialogue avec Sherman. Remplace « le mini-jeu ne s’arrête qu’avec le bouton d’arrêt » pour les Pokémon. Plantation : un emplacement de sol meuble par joueur de la table dans chaque zone. |
| Compte rendu de Code du 26/12 au soir et relecture de la 0011 | Codé (non commité) : export .xlsx d’une table pour ses meneurs (code Konami, bouton 📊 ; onglets 💻PC, un par personnage, Lisez-moi ; aucun pseudonyme) ; bouton « Appliquer » des propositions d’espèce (types, talent, description, statistiques ; détail lu des seuls meneurs ; plus refusable une fois appliquée ; vaut pour tout le site) ; points de restauration (50 par table, avant évolution, arrivée/départ/suppression de personnage et avant chaque retour ; bouton ⏪ meneur ; rend scénario, découvertes, personnages présents, personnage actif, montée de niveau, jamais fiches, équipes ni PtdR ; filtre « ⏪ Retours » du journal) ; message « Serveur en veille » ; taille du texte et volume dans 🎨 ; liste du 26/12 (spoiler Emoji, origine Tous entrelacée, recherche par chaîne d’évolution, plus d’asexué, dés, chromatique, carte des zones refaite). Reste à faire : Q111 (nom du Pokémon → fiche du Pokédex ; illustration en grand au clic), langue (§12) et disposition (§10). Relecture de la 0011 par Doc : RLS activée et droits retirés sur species_overrides et restore_points, 18 fonctions : 17 en security definer avec search_path fixé, plus clean_species_changes, fonction pure immutable sans security definer (comme les fonctions de nettoyage des migrations précédentes) ; les 18 révoquées, 12 accordées à anon et authenticated, les 6 internes non, contrôle meneur sur export, propositions, restauration ; pas de remarque bloquante. À coller par l’utilisateur après sauvegarde, avant publication. |
| Rencontres : niveau, déclenchement, disponibilité (questionnaire 121) | Niveau du sauvage : celui décrit dans l’onglet de la zone du tableur Uneon Pokemon, modifiable ensuite par le meneur. Hautes herbes : chaque joueur y entre quand il veut ; soit la rencontre est obligatoire et se déclenche, soit un bouton « Fouiller les hautes herbes » lui est montré, qui lance sa rencontre individuellement. Disponibilité : un Pokémon visible reste jusqu’à la sortie du groupe de la zone ; un Pokémon des hautes herbes lance un combat immédiat, mais si l’on fuit il reste sur le terrain, visible jusqu’à la sortie ; un Pokémon pêché est remonté à la surface (posé sur la rive, visible) et peut resauter dans l’eau au bout d’un moment (et disparaît aussi à la sortie). Une coche du jeu de pêche lance le combat directement après la remontée, sans le poser sur la rive. Dans tous ces cas, le joueur a l’initiative de l’attaque. |
| PC et atelier, questionnaire 120 (26/12) | PC d'un personnage : une liste unique (filtres et tri), avec un affichage « free roam » facultatif où les Pokémon se promènent (emoji ou images, selon le réglage coché). Atelier portable : donné par Crystal à la Métropole Igone (Scenario.docx). PC d'un PNJ : visible des meneurs seulement (remplace le test de la slice 4 qui l'affichait aux joueurs). |
| Smartphone, questionnaire 119 (26/12) | PC : l'échange entre l'équipe et le PC passe par la numérisation du Capstick, une fois le niveau correspondant obtenu (d'abord envoyer au PC, puis aussi recevoir) ; le Centre Ranger est une amélioration du PC, une fois obtenu. Carte : cliquer sur une zone ouvre un menu contextuel ; « Pokémon de la zone » mène à la section Pokédex du Smartphone avec seulement cette zone sélectionnée. Horloge : déjà décidé (§ 2-sections) : petite indication sous la barre de temps proposée par le site, le meneur choisit où cliquer (24 points pour les 24 heures). |
| Amitié avec les PNJ, questionnaire 118 (26/12) | Jauge tenue par le meneur (par personnage et par PNJ), avec une recommandation du site (d'après les échanges, combats et quêtes faits avec ce PNJ). Invisible des joueurs. Les rappels au meneur (numéro donné, appels, conseils, échanges, appel qui attire une horde) s'affichent en petite notification de quelques secondes, quand le groupe arrive au bon endroit. |
| Contacts : précision de l'utilisateur (26/12) | Selon leur amitié, les PNJ amis sont présents au combat final (mécanique). Le reste est un rappel non intrusif au meneur, pas une mécanique automatique : les PNJ devenus amis donnent leur numéro ; ils appellent au fil de l'aventure, donnent des conseils et proposent des échanges ; un appel reçu au moment où il fallait être discret attire une horde de Pokémon (par exemple au premier passage à la Mine de rien, pendant une mission Ranger). |
| Smartphone, questionnaire 117 (26/12) | Contacts : fiche du contact (nom, lieu, illustration, notes) et proposition de combat ou d'échange depuis le contact d'un joueur ; plus les idées déjà écrites dans `Pokemon_idees.txt` : les PNJ devenus amis donnent leur numéro, appellent au fil de l'aventure, donnent des conseils, proposent des échanges, et selon leur amitié sont présents au combat final (l. 832) ; un appel de contact au moment où il fallait être discret attire une horde de Pokémon (l. 311, 1 075). Scanner : ouvre la fiche Pokédex de l'espèce. Le Smartphone ne s'ouvre que par un bouton pendant une partie, et on ne joue une partie que si l'on a une table. |
| Questionnaires suivants : plan (26/12) | Au fil du code, si des questions arrivent ; puis le Smartphone ; puis les détails des slices ; puis des conseils en comparant avec d'autres jeux et sites. |
| Capstick (Capture Styler), questionnaire 116 (26/12) | Fond : imposé par la zone, modifiable par le meneur ; gardé par zone. Obstacles : générés au hasard à chaque rencontre. Sur téléphone, rien de changé (le doigt peut cacher la cible). Comptage des boucles fait par le navigateur du joueur, sans vérification par le serveur (jeu entre amis). |
| Classeur des protagonistes, questionnaire 115 (26/12) | Noms : Judith = Capucine, Manoris = Manora ; garder le nom de l'onglet (Capucine, Manora). Images d'objets venant de sites externes (colonne A de 🎁Objets) : liens gardés tels quels, emoji si le lien casse. Contacts de départ du Smartphone, en campagne seulement (pas en one-shot) : Professeur Cerise, Tomate Cerise, M. Framboisier et les autres joueurs de la table. Âge du dresseur : texte libre. |
| Scénario, questionnaire 114 (26/12) | Plaine Conscience : Nord = Coin Plante-au-feu, Est = Forêt Alizé (premier panneau). Formes spéciales du Scénario (Zigzaton femelle empoisonné, Gloupti glacé, Doudouvet, Cryptidaim, Panfaon, Shinobscur…) : déjà dans le Pokédex, rien à ajouter. |
| Scénario, questionnaire 113 (26/12) | Niveau 38 des Pokémon d'un champion contre un dresseur à 2 badges : voulu, pas une coquille. Leurres : les badges peuvent servir de leurre permanent (pas d'objet « leurre de Sherman » séparé). Capacités de terrain (quête du prologue 2) : en V1, le meneur juge, sauf Nageur et Volant déjà listés en colonne K de la feuille Pokédex du tableur https://docs.google.com/spreadsheets/d/1uqTzXTIWeFPLipXLtBAQGKkMZc3L_ZtcQV7634HwAp8 (gid 0) ; plus tard, étiquettes automatiques selon l'espèce. Équipe d'Athéna (validée) : celle de `Pokemon_idees.txt` : [Méga-]Gardevoir fusionné (ténèbres/psy, formes fée/vol et fée/ténèbres au choix pendant le combat), [Méga-]Feuvalier (feu ; feu/électrique ; Gigamax), [Méga-]Munja (insecte/roche ; roche/spectre), [Méga-]Exagide (acier/fée), [Méga-]Aphrodisc (fée/eau), Dogrino (normal) ; remplaçant possible : Arcanin femelle ou un autre gros quadrupède qu'elle peut chevaucher, pas forcément de type Eau. Elle combat à dos de Dogrino, Aphrodisc en arc, Exagide en épée et bouclier. |
| Arènes, Smartphone, aide, questionnaire 112 (26/12) | Les 6 arènes non décrites dans le Scénario ont des informations partielles dans `Pokemon_idees.txt` (villes, types, champions d'Uneon et invités, thèmes, plusieurs équipes : lignes 234-244, 287-432, 853 et suivantes) ; le fichier de données (champions, équipes, Téra) sera extrait avec les PNJ, après la V1 ; pour les équipes non écrites, Claude propose d'après le type et le niveau de la zone, l'utilisateur valide. Listes « Pokémon d'une zone » et « répartition par type » du Smartphone : comme déjà fait dans la page Pokédex, rien à changer. Aide des meneurs : visites guidées par écran et une page « Guide du meneur ». |
| Questions du tutoriel, questionnaire 111 (26/12) | Jets d'une attaque : jets séparés (touche, critique, effet), déjà décidé avant. Capacités « sur fond bleu » du tableur : propres au tableur, abandonnées ; le fonctionnement actuel (capacités pas encore apprenables non affichées) est le bon. Capacité adverse inconnue : le site propose une précision selon la puissance de la capacité (moins précise si elle est trop forte), au lieu de 90 fixe. Faiblesses et résistances : au Pokédex, avec un lien sur le nom du Pokémon de la fiche ; cliquer sur l'illustration d'un Pokémon de l'équipe l'affiche en grand, comme dans la fiche du Pokédex. |
| Objets, questionnaire 110 (26/12) | Pas de Ceinture Force dans ce jeu (vérifié par l'utilisateur). Les pierres d'évolution sont consommées à l'évolution. Une Repousse dure jusqu'à la sortie de la zone. |
| Objets tenus, questionnaire 109 (26/12) | Chiffres des effets : d'abord les tableurs https://docs.google.com/spreadsheets/d/1uqTzXTIWeFPLipXLtBAQGKkMZc3L_ZtcQV7634HwAp8 (onglet 🎁Objets, gid 1224338525) et https://docs.google.com/spreadsheets/d/1WL6CYZ-YaI2hnWD1RlunryJNahtgzs0Qiy3zv5S_UUY (gid 463693193, par exemple dans les calculs de dégâts) ; puis les jeux officiels si ce n'est pas assez précis. Baies tenues : le joueur décide quand son Pokémon la mange (sans coût de tour). Un objet tenu consommé en combat est perdu . (Correction du questionnaire 110 : il n'y a pas de Ceinture Force dans ce jeu.) |
| CT, questionnaire 108 (26/12) | Tant que la position par zone n'existe pas, « joueurs de la même zone » = joueurs de la même table. Hors table (personnage sans table ou vu depuis « Mes personnages ») : la réserve montre ses propres CT et celles de la dernière table jouée. Utiliser la CT d'un autre joueur est libre, sans son accord (noté au journal). |
| CT, questionnaire 107 (26/12) | Une CT est réutilisable. Elle peut être apprise par le joueur qui l'a, et par les joueurs qui sont dans la même zone que lui. Une capacité apprise par CT remplace une des 4 capacités. La réserve d'un Pokémon contient aussi toutes les capacités des CT qu'il peut apprendre parmi celles du joueur et des joueurs de sa zone (pas celles des PNJ). |
| Sac, questionnaire 106 (26/12) | (Catégories remplacées le 27/12 par les poches transmises par Code, voir plus haut.) Catégories du sac : d'après les cadres et couleurs de la feuille 🎁Objets, puis le jugement de Claude en s'inspirant des jeux. PtdR affichés uniquement sur la fiche et dans la section « réseaux sociaux » du Smartphone, pas dans le sac. Objets rares (Capstick, Bracelet Téra-Méga…) : peuvent être donnés, si le personnage qui reçoit ne l'a pas déjà. |
| Sac, questionnaire 105 (26/12) | Emoji de chaque objet : colonne A de la feuille « 🎁Objets » du tableur https://docs.google.com/spreadsheets/d/1uqTzXTIWeFPLipXLtBAQGKkMZc3L_ZtcQV7634HwAp8 (onglet gid 1224338525). Image au survol : l'hyperlien de cette même colonne A. Le sac d'un PNJ est visible de toute la table. |
| Sac, questionnaire 104 (26/12) | Liste des objets : onglet 🎁Objets du tableur (réimportable). Affichage d'un objet : emoji, puis quantité, puis nom ; image au survol ; effet au clic. Tri dans chaque catégorie au choix du joueur (bouton de tri : alphabétique, quantité, récent). |
| Sac, questionnaire 103 (26/12) | Hors combat, le joueur utilise librement un objet de soin de son sac sur ses Pokémon depuis la fiche (PV rendus selon l'objet, noté au journal). Le meneur peut retirer des objets du sac d'un joueur (noté au journal). Un objet donné à un autre joueur doit être accepté par le receveur, qui peut refuser. |
| Suite du travail, questionnaire 102 (26/12) | Prochaine brique après la fiche partie 2 : Pokédex par personnage et sac (questionnaires 70 à 79), puis la slice 1 (capture). Cadres des zones de la carte : l'utilisateur a envoyé à « Code » une image avec un code couleur ; les libellés restés sur l'image ne comptent pas. Publication de la fiche partie 2 : à la fin de la session « Code ». |
| Tower Defense, améliorations permanentes, questionnaire 101 (26/12, après la V1) | Retenues : réputation spectrale de départ (+25 par niveau) ; 2e pose gratuite ; coût de pose −5 % par niveau ; coût des améliorations −5 % par niveau ; +10 % de réputation par ennemi ; intérêts de 5 % en fin de vague ; remboursement 75 % ; dégâts, portée et vitesse d'attaque des tours +5 % par niveau ; critiques +2 % par niveau ; bonus de type +10 % ; bonus d'équipe +5 % par tour voisine du même type ; ralentissement Glace/Eau renforcé ; brûlure/poison plus longs ; paralysie plus fréquente ; tours Spectre qui traversent ; places supplémentaires (+1 par niveau) ; places surélevées (portée) et renforcées (dégâts) ; déplacer un Pokémon posé ; PV, vitesse et expérience spectrale du Pokémon contrôlable +10 % ; 4 choix d'amélioration au lieu de 3 ; une relance des choix ; vies de la base +1 par niveau ; bouclier contre la première fuite de chaque vague ; vague de répit après la vague 10 ; aperçu de la vague suivante ; ralentir le jeu (achetable) ; recommencer une vague ratée une fois par partie ; mode difficile ; vagues boss mieux payées ; coffre de fin de partie. Refusée : garder une amélioration d'une partie à l'autre. Accélérer le jeu (×2, ×3) est une fonction de base, pas une amélioration. |
| Migration 0010 | Collée par l'utilisateur le 26/12 ; vérifiée par Doc sur la vraie base (list_table_events, set_team_level_up, undo_level_up présentes ; list_tables, list_trainer_titles, list_illustrations toujours accessibles). Figée : la suite ira dans une 0011. |
| Carte de la région : image (« Code », 26/12) | `src/data/zoneMap.json` utilise l'image Drive 1afKTQC20cTNxjBIR4JKvK2s1PvQZLoNm (celle de DOCUMENT_CODAGE, image21.png). Cadres des zones supposés d'après le dessin, à valider par l'utilisateur (liste dans le récapitulatif de « Code »). Non commité. |
| Après la V1, questionnaire 100 (26/12) | Pokéathlon : plus de 4 épreuves ; les 4 premières gagnées donnent les Poké-tactiques, les autres d'autres récompenses. Pokémon assist pour la pêche : attire les Pokémon rares, et a des effets d'aide à la capture selon son type, dont la puissance dépend de son niveau. Tower Defense, améliorations permanentes : réputation de départ, tours plus fortes, plus de places, et d'autres choisies dans la liste proposée par Claude (voir ligne « Tower Defense, questionnaire 101 »). |
| Poké-tactiques et Dynamax, questionnaire 99 (26/12, après la V1) | Poké-tactiques : chacune se débloque en gagnant une épreuve du Pokéathlon de la Côte Eau (4 épreuves gagnées = les 4 Poké-tactiques). « Tu peux le faire ! » : hausse des statistiques réglée par simulation. Dynamax : par le Bracelet Téra-Méga, amélioré dans le scénario (Téracristallisation, puis Méga-évolution, puis Dynamax) ; une seule transformation par combat au choix ; une fois entré dans le Monde Distorsion, le bracelet permet une de chaque par combat. |
| Extensions après la V1, questionnaire 98 (26/12, slice 38) | Ordre : Poké-tactiques d'abord, puis Dynamax et Gigamax, EV et IV, langues, recoloration des chromatiques, Pokémon assist pour la pêche, améliorations du Tower Defense. EV et IV comme dans les jeux (IV de 0 à 31 tirés à la capture, EV gagnés en combat). Capacités Z : à décider après Dynamax. |
| Gestion d'arène, questionnaire 97 (26/12, slice 36) | Défi par un joueur d'une autre table : le Champion joue s'il est connecté ; sinon le meneur joue à sa place, avec un bouton « auto » qui laisse le site jouer. Le Champion gagne des PtdR quand il défend son arène (barème des combats, dresseur). Décoration de l'arène : choix libres (thème, couleurs, type), sans coût. |
| Nuzlocke, questionnaire 96 (26/12, slice 36) | Un Pokémon K.O. va au « cimetière », visible sur la fiche, grisé. Le meneur peut annuler un K.O. définitif (erreur, bug), noté au journal. Au début, le joueur choisit si les clauses « doublon » (rejouer la rencontre d'une espèce déjà possédée) et « chromatique » (un chromatique se capture toujours, hors limite) s'appliquent. Pas de surnom obligatoire. |
| Barème des PtdR après combat, questionnaire 95 (26/12) | Base selon l'adversaire : sauvage 20, dresseur 100, champion 500, boss ou Conseil 1 000. Écart de niveau : +5 % par niveau d'avance de l'adversaire, −5 % par niveau de retard (au moins 10 % de la base). Défaite : perte proposée = la moitié de ce qu'aurait rapporté la victoire. Le meneur confirme ou change. |
| Migration 0010 : prête (26/12) | Retouche du questionnaire 94 faite : Statik numeric_effect type_damage_multiplier « Électrique » (nom du type dans le site) × 1,2 ; effet de Fidèle reformulé. 60 titres identiques entre la 0010 et trainerTitleForms.json. test:db 66/66. Prête à coller par l'utilisateur. |
| Effets de titres, questionnaire 94 (26/12) | Fidèle : simple rappel au meneur (infobulle), pas d'effet automatique. Statik : dégâts des capacités Électrik × 1,2 (effet chiffré, appliqué par le combat). Fou : le meneur retire les PtdR à la main. |
| Migration 0010 : Richard et Maître Pokémon (« Code », 26/12) | Colonne `characters.title_bonuses` (titres dont le bonus a été reçu) ; Richard : +2 000 PtdR quand un meneur le donne, une seule fois par personnage (même retiré puis redonné) ; un personnage qui le portait avant la 0010 le reçoit si le meneur le lui retire puis le redonne. Maître Pokémon : actif, sans effet ; avertissement au meneur « ⚠️ Ce titre ne s'obtient qu'après avoir battu Athéna aux Colonnes Lance. », rien ne le vérifie encore. test:db 66/66, relu par Doc. |
| Combat complet, questionnaire 92 (26/12) | Barème proposé des PtdR après combat : selon l'écart de niveau et selon le type d'adversaire (sauvage, dresseur, champion…), chiffres à proposer par Claude. Ball sur le Pokémon d'un dresseur PNJ : impossible, l'action n'est même pas proposée. Fuite contre un sauvage : choix du meneur ; si c'est le premier combat obligatoire de la zone (hautes herbes), fuir empêche d'avancer dans la zone et ramène le personnage à l'endroit d'où il venait. |
| Titres ajoutés, questionnaire 93 (26/12) | Statik, Fou, Richard, Fidèle et Maître Pokémon ajoutés à la 0010 par « Code ». Formes validées : Statik et Fidèle invariables ; Fou : Folle, Fou·Folle ; Richard : Richarde, Richard·e ; Maître Pokémon : Maîtresse Pokémon, Maître·sse Pokémon. Effets (notes protagonistes.md, colonne D du classeur) : Statik bonus sur les attaques Électrique ; Fou perd en réputation quand il dit des dingueries ; Fidèle un seul Pokémon, qui progresse plus vite ; Richard : quand le meneur le donne, +2 000 PtdR une seule fois. Maître Pokémon : sans effet pour l'instant ; ne peut être obtenu que si le personnage a battu Athéna aux Colonnes Lance. |
| Combat complet, questionnaire 91 (26/12) | Drop en mêlée : à celui qui met K.O. (ou qui capture). Changer de Pokémon en plein combat (sans K.O.) : libre, sans coût de tour. PtdR gagnés en combat : le site propose un montant (barème à proposer par Claude), le meneur le change ou le confirme. |
| Migration 0010 : ajouts Q80-Q82 et questionnaire 90 (26/12) | Ajouts de « Code » (non commités, test:db 65/65) : taille du dresseur `heightCm` (50 à 250 cm, curseur et champ sous l'illustration ; les anciennes tailles en texte libre sont converties quand elles se lisent en cm ou en m) ; `table_memberships.team_level_up` et RPC set_team_level_up (meneur de la table) ; level_up_team refuse un joueur bloqué ; `trainer_titles` avec feminine, inclusive, effect, disabled, numeric_effect ; « ??? » désactivés (Partenaire, Artiste) : refusés à l'attribution, mais gardés par un personnage qui les porte déjà ; effets chiffrés stockés (Stratège, Prof, Mineur, Dénicheur, Maudit) ; formes invariables pour Surfer, Mineur, Marin, Scout, Savant Fou, Membre/Admin Rocket. Questionnaire 90 : la taille est gardée (remplace le retrait du questionnaire 78) ; le genre est le champ déjà présent sur la fiche (garçon → masculin, fille → féminin, indéterminé → neutre, indéterminé par défaut) ; ajouter les titres Statik, Fou, Richard, Fidèle et Maître Pokémon, avec formes et effets (Richard : PtdR de départ doublés). |
| Combat complet, questionnaire 89 (26/12) | Chaque tour est enregistré : si quelqu'un ferme la page ou se déconnecte, le combat reprend où il en était. Les joueurs de la table qui ne combattent pas le regardent en direct, sans agir. Utiliser un objet du sac en combat est libre : ça ne coûte pas le tour. |
| Combat complet, questionnaire 88 (26/12) | Niveaux : rien d'automatique après un combat ; le meneur (ou le joueur) monte les niveaux avec les boutons existants. Pas de limite de temps pour choisir une action ; le meneur peut jouer à la place d'un joueur. Tous les Pokémon d'un joueur K.O. : le meneur décide de la suite. |
| Données d'essai, questionnaire 87 (26/12) | Visibles des vrais utilisateurs comme des comptes normaux. Aucun mot de passe sur les comptes d'essai. Le compte de l'utilisateur est meneur de quelques tables d'essai. Risque signalé et accepté par l'utilisateur tant qu'il n'y a pas de vrais joueurs : tout visiteur peut se connecter à un compte d'essai, et un compte d'essai meneur a les droits d'admin de la V1 (masquer, renommer des comptes, « Appliquer », mots de passe temporaires). À revoir avant d'inviter de vrais joueurs. |
| Essais, questionnaire 86 (26/12) | Première partie d'essai : pas de vrais joueurs d'abord ; Claude crée beaucoup de données d'essai (comptes, tables, personnages), que l'utilisateur utilise pour tester et que Claude utilise pour ses propres essais. Elles vont sur la vraie base, marquées (comptes « essai_… »), effaçables d'un coup, et sont créées quand les combats seront codés. Fiches des joueurs existants du classeur : importées quand le site sera bien plus avancé. Retours pendant les essais : boîte à propositions (📥) et à l'oral. |
| PNJ fixes, questionnaire 85 (26/12) | Version de base : modifiée seulement par l'utilisateur (tableur ou Scénario, réimporté par Claude). Quand elle change, une table qui a sa propre version est prévenue par un récapitulatif des changements : le meneur reprend chaque changement en le cochant, ou écrase sa version par celle de base. Bouton « Revenir à la version de base », avec confirmation. |
| PNJ fixes, questionnaire 84 (26/12) | Extraction : une fois la V1 faite, avec les autres extractions (joueurs déjà existants, etc.). Plusieurs équipes selon le moment : le meneur sélectionne l'équipe et la modifie (confirmé). Version de base commune à toutes les tables ; une modification sur une table crée la version de cette table ; un meneur peut récupérer pour sa table la version d'une de ses autres tables. |
| PNJ fixes, questionnaire 83 (26/12) | Liste : extraite du Scénario par Claude (nom, lieu, rôle), corrigée par l'utilisateur, plus les PNJ créés par les meneurs. Fiches extraites avec leur équipe (champions et dresseurs, d'après le Scénario et l'onglet 💻PC du classeur). Un objet donné à un PNJ va dans le sac du PNJ, visible du meneur, qui peut s'en servir. |
| Genre du personnage, questionnaire 82 (26/12) | Choisi par le joueur à la création, modifiable ensuite par le joueur et le meneur ; neutre par défaut. Sert partout : titres et accords des textes du site (journal, annonces : « X est parti·e » en neutre). |
| Titres de dresseur, questionnaire 81 (26/12) | Forme du titre selon un champ « genre » de la fiche (masculin / féminin / neutre ; neutre affiche la forme inclusive, par exemple « Éleveur·se », confirmé par l'utilisateur). Effet du titre en infobulle du titre, sur la fiche. Changement par le meneur, à tout moment. |
| Questionnaire 80 (26/12) | Titres de dresseur : compléter maintenant selon l'ancienne décision (tous les titres du Scénario, de `Pokemon_idees.txt` et du classeur ; formes masculine et féminine ; « ??? » désactivés ; effets chiffrés appliqués par le code) ; la 0008 étant figée, l'ajout passe par la 0010 (pas encore collée). Désactivation par le meneur, joueur par joueur, de la montée de niveau de toute l'équipe : ajoutée à la 0010. Donner un objet à un PNJ : tout PNJ du Scénario (aussi les PNJ fixes : champions, marchands…). La 0010 ne doit donc pas être collée avant ces ajouts et une nouvelle relecture. |
| Sac du personnage, questionnaire 79 (26/12) | Visible de toute la table. Ajout par le meneur : recherche dans la liste des objets et onglets par catégorie, avec quantité. Le joueur peut donner un objet à un autre joueur, à un PNJ ou à un Pokémon (objet tenu) ; pas de bouton « jeter ». Pas de limite de place ni de quantité. |
| schema.sql généré (« Code », 26/12) | `npm run schema:sql` (scripts/build-schema.mjs) écrit supabase/schema.sql à partir des migrations 0001 à 0010 dans l'ordre (en-tête « ne pas modifier à la main », 290 Ko). Le test src/db/schema.db.test.ts (dans test:db, 62/62) vérifie qu'il est à jour et qu'installé sur une base vide il donne le même résultat que les migrations une par une (fonctions, colonnes, droits, RLS, politiques, index, lignes des tables de données). README des migrations mis à jour. Non commité : « Code » attend la demande de l'utilisateur. |
| Migration 0010 : correction du chromatique (26/12) | Faite par « Code », relue par Doc (test:db 60/60). Meneur de la table : case « Chromatique » de l'éditeur du Pokémon (update_pokemon, 0007). Meneur qui crée son propre personnage : 🌟 force le 777 au d1000 (infobulle « Chromatique : force le 777 au d1000 ») ; la fenêtre garder/refuser s'affiche toujours ; refuse_shiny reste possible. Prête à coller, puis rouverte au questionnaire 80 (ajouts ci-dessous). |
| Migration 0010, questionnaire 78 (26/12) | Retrait de la taille, de l'origine, de la région du premier Pokémon et fusion de la rencontre dans l'histoire : voulu (remplace « Création : région du Pokémon : notée sur la fiche »). Chromatique 🌟 du Pokémon de départ : un meneur de la table du personnage, depuis la fiche du personnage ; un meneur qui crée son propre personnage (pour tester) ne le rend pas chromatique directement : ça force la réussite du tirage chromatique, pour voir la fenêtre de garder/refuser à la confirmation. La 0010 sera collée après cette correction et une relecture rapide. |
| Migration 0010 : état (« Code », 26/12) | Prête pour relecture, non commitée (154 Ko ; 483 tests vitest, 60 test:db). Ajoute : type d'événement 'level' ; `tables.discoveries` (sinnoh, S704, U328K, cochées par un meneur) ; `characters.capstick` (le Capstick appartient au personnage, bouton 🌀 de la table retiré) ; `character_pokemon.form_moves` (Motisma de Uneon U479 : une liste de capacités par forme) ; `illustration_keywords` (mots-clés des meneurs, 20 au plus, 30 caractères) ; `pokemon_forms` (BST des PV) et `allowed_evolutions` (2968 Pokémon, 1078 évolutions, `npm run rules:sql`). Fiche : ne garde plus la taille, la rencontre, l'origine ni la région du premier Pokémon ; coque 'v1' par défaut ; histoire à 6000 caractères ; l'ancienne « rencontre » est fusionnée dans l'histoire. level_up_team par delta (+1 joueur ou meneur, -1 meneur), PV calculés par la base ; set_pokemon_level, undo_level_up, set_table_discovery, set_illustration_keywords, change_pokemon_form ; evolve_pokemon contrôlé (lignée et niveau pour le joueur) ; complete_character : un meneur peut rendre chromatique le Pokémon de départ (🌟), sinon tirage 777. Côté site (questionnaire 69) : « Annuler » au journal, filtres par type et personnage, bouton 🔧 / A, bouton spoiler 🐭 / 🐶 / 🐱, 🖼️, 👀. Questionnaires 70 à 76 : prochaine brique, nouvelle migration. |
| Migration 0010 : remarques de relecture de Doc (26/12) | Rien de bloquant côté sécurité (RLS et revoke sur les 4 nouvelles tables, security definer et search_path dans les 22 fonctions, test:db 60/60). À faire confirmer par l'utilisateur : (1) la fiche ne garde plus la taille ni la région du premier Pokémon, alors que la doc les notait (« Création : région du Pokémon : notée sur la fiche », âge/taille en texte libre) ; la mise à jour les efface des fiches existantes ; (2) le chromatique 🌟 du Pokémon de départ est permis à tout compte meneur d'au moins une table, y compris pour son propre personnage ; (3) l'évolution par objet du joueur (questionnaire 68) n'est pas encore possible : la base ne permet au joueur que les évolutions par niveau (le sac n'existe pas encore). |
| Team des Teams : Pokémon empruntés, questionnaire 77 (26/12) | Pendant l'emprunt, il peut monter de niveau et évoluer, et garde tout (niveau, évolution) quand il est rendu puis réemprunté. Niveau à l'emprunt : celui de l'équipe du personnage, confirmé ou modifié par le meneur. Il peut tenir un objet ; pas de surnom. |
| Pokédex du personnage, questionnaire 76 (26/12) | Nouvel état « emprunté » pour les Pokémon empruntés à la Team des Teams, symbole ⇄ : violet foncé « emprunté actuellement », violet clair avec ⇄ en pointillés « emprunté précédemment ». Le filtre « possédé » les inclut. Ordre d'importance de l'icône unique (remplace celui du questionnaire 74) : rien < vu < emprunté précédemment < possédé précédemment < voulu < emprunté actuellement < possédé actuellement. Compteur « dont X possédés » : X = possédés et empruntés actuellement. PtdR par palier : calculés sur ce même X actuel (un palier perdu puis regagné ne redonne rien). |
| Pokédex du personnage, questionnaire 75 (26/12) | Compteur existant au-dessus de la liste : « 1748 Pokémon » devient « 1748 Pokémon, dont X possédés et Y vus » (possédés = actuellement + précédemment, remplacé au questionnaire 76 : X = possédés et empruntés actuellement ; les voulus ne sont pas cités ; Y inclut les possédés, sauf si le filtre « possédé » est décoché). Récompenses automatiques de PtdR par palier de progression du Pokédex : 50 PtdR tous les 10 vus et 100 PtdR tous les 10 possédés (comptés comme X, voir questionnaire 76). Relâcher : l'objet tenu retourne au sac. |
| Pokédex du personnage, questionnaire 74 (26/12) | L'état « capturé » s'appelle désormais « possédé » ; un Pokémon reçu par échange, œuf ou don est aussi « possédé ». Un Pokémon possédé puis relâché, échangé, volé, ou qui a évolué (pour l'espèce d'avant) passe en rose, « possédé précédemment », symbole ✓ en pointillés ; le filtre « possédé » l'inclut, sans filtre propre. Relâcher : par le joueur, avec confirmation (noté au journal, point de restauration avant). Les « voulu » marqués sans personnage s'ajoutent à tous les personnages du compte. Une seule icône par ligne, dont la couleur et le symbole suivent l'état le plus important : rien < vu < possédé précédemment < voulu (cliqué) < possédé actuellement ; ce même ordre sert au cumul hors table (remplace l'ordre du questionnaire 73). |
| Pokédex du personnage, questionnaire 73 (26/12) | À une table : le Pokédex du personnage qui y joue. Hors table : cumul de tous les personnages du compte, en gardant l'état le plus élevé (rien < vu < voulu < capturé/possédé ; vu à une table et capturé à une autre = capturé). Sans personnage : le compte peut marquer « voulu », sans capture ni vu. Filtres : capturé / non, vu, voulu (pas de filtre chromatique). |
| Pokédex du personnage, questionnaire 72 (26/12) | Avant le Smartphone (scanner, appareil photo) : rien ne devient « vu » au palier Débutant, seulement « capturé ». Étoiles chromatiques : seulement si le personnage a capturé un individu chromatique de l'espèce. Le Pokédex d'un personnage n'est visible que de son propriétaire, pas même des meneurs. |
| Pokédex du personnage, questionnaire 71 (26/12) | Icône Poké Ball : en plus de la couleur, un petit symbole en bas à droite du logo (✓ capturé, 👁 vu, petit cœur pour voulu, pas d'étoile) ; des petites étoiles scintillent parfois sur l'icône si le personnage a obtenu la version chromatique. « Vu » : au début, seulement scanné ou photographié ; à partir du palier Confirmé, aussi visible sur la carte et affronté en combat. L'ancien Pokédex (coches du navigateur ou du compte) est abandonné : on repart de zéro. |
| Slice 1, questionnaire 70 (26/12) | Pokédex par personnage. Une capture réussie coche automatiquement « capturé ». L'icône ne peut plus enlever l'état « capturé » : cliquer dessus passe le Pokémon en bleu, état « voulu » (ajouté aux filtres), et cliquer sur « voulu » le regrise, comme le faisait avant l'état « capturé ». Un Pokémon rencontré sans capture est noté « vu », icône verte. Cycle confirmé : gris → bleu (voulu) → gris ; un Pokémon capturé reste capturé. Les couleurs s'appliquent à la partie rouge de l'icône Poké Ball (rouge = capturé, vert = vu, bleu = voulu, gris = rien). Sac : pas de kit de départ automatique ; le meneur ajoute à la main ce qu'il veut dans le sac des joueurs. |
| Fiche partie 2, questionnaire 69 (26/12) | Pas de bouton « Soin complet » pour un seul Pokémon (les PV précis suffisent). Bouton « Emoji / Libellé » : dans le menu « Couleurs et thèmes du site », sous le curseur lune (qui sera rétréci) ; il affiche 🔧 en mode Emoji et la lettre « A » (sans emoji) en mode Libellé. Correction d'un niveau par le meneur : champ niveau sur la fiche du Pokémon (noté au journal) et bouton « Annuler » sur la ligne de la montée dans le journal. Filtres multiples du journal de la table : codés avec la 0010. |
| Affichage des boutons (26/12) | Chaque joueur choisit, par un bouton, d'afficher les boutons en « Emoji » ou en « Libellé » (le texte de l'infobulle écrit sur le bouton). Réglage par compte. |
| Journal et fiche partie 2, questionnaire 68 (26/12) | Montée de niveau : le joueur et le meneur ont tous deux le droit (remplace « par le meneur » du questionnaire 63) ; chaque montée est notée au journal ; pas de confirmation, mais le meneur peut revenir en arrière ou choisir librement le niveau. PV à une montée faite par le joueur : calculés par la base, même proportion du nouveau maximum. Évolution par le joueur : seulement dans la lignée évolutive notée dans le Pokédex, contrôlée côté base (choix laissé à Claude : table des évolutions permises tirée du Pokédex) ; le meneur reste libre. Objets évolutifs : le joueur utilise l'objet depuis le sac ou le menu du Pokémon ; le bon objet sur le bon Pokémon provoque l'évolution. Avis « nouvelle capacité » : pour l'utilisateur qui joue le personnage propriétaire du Pokémon. Capstick : objet rare (unique par joueur, utilisation infinie) ; compte si le personnage possède l'objet (et non plus par table). |
| Journal des tables (fiche partie 2) : état (« Code », 26/12) | Migration 0010_journal_des_tables.sql écrite, non appliquée, non commitée (test:db 54/54, relue par Doc). Table `table_events` (types dice, level_up, evolution, heal, heal_table, hp ; secret ; payload). Fonctions roll_dice (tirage par la base, 2 à 100 000 faces, secret réservé aux meneurs, sans table non noté), list_table_events (100 derniers ; secrets aux meneurs seuls ; PV chiffrés retirés pour les joueurs), level_up_team, evolve_pokemon, heal_team, heal_table, set_pokemon_hp. Un événement est noté dans toutes les tables du personnage (« depuis « T » »). Journal relu toutes les 4 s (pas de temps réel sans Supabase Auth) ; annonce discrète de 8 s ; « Journal de la table » sur la page « Personnages de la table ». Hypothèses à valider : le joueur fait évoluer seulement au niveau atteint, le meneur à tout moment ; pas de bouton joueur pour les évolutions par objet seul ; avis « nouvelle capacité » pour celui qui a monté le niveau seulement ; le Capstick compte si une des tables du personnage l'a ; confirmation avant la montée de niveau ; pas encore de filtres. Remarques de Doc (tranchées au questionnaire 68) : le joueur peut monter lui-même son équipe de niveau sans limite (la décision disait « par le meneur ») ; à la montée, le site peut envoyer des PV jusqu'à 100 000 ; evolve_pokemon accepte n'importe quelle forme, sans vérifier côté base la chaîne d'évolution ni le niveau (contrôle seulement dans le navigateur). |
| Migration 0009 et publication des illustrations | Collée par l'utilisateur le 26/12 ; site publié avec les illustrations (commit 60c7342). Vérifié par Doc sur la vraie base : list_illustrations présente, anciennes fonctions toujours accessibles. Figée : la suite ira dans une 0010. schema.sql : refait le 26/12 (voir ligne « schema.sql généré »). |
| Fiche partie 2, questionnaire 67 (26/12) | Nouvelle capacité au niveau atteint : petite notification non intrusive de quelques secondes, avec un bouton vers les capacités à apprendre. Niveau d'évolution atteint : sans Capstick, rien n'est signalé, mais le joueur peut déclencher l'évolution depuis la fiche ; avec le Capstick, notification non intrusive et bouton d'évolution avec confirmation pour le joueur. Soin à la main par le meneur : toute l'équipe d'un personnage, toute la table, et PV précis (taper un nombre, ajouter ou retirer). Dés de la fiche : seul le meneur peut lancer en secret ; les joueurs lancent toujours devant la table. |
| Illustrations : état (« Code », 26/12) | Codées, non commitées ; migration 0009_illustrations.sql prête pour relecture. Références dans `sheet.illustration` : adresse https, `drive:<id>`, `fichier:<uuid>`. Tables `illustration_files` (bytea, 300 Ko max, WebP ou JPEG à défaut, 100 images par compte), `illustration_reports`, `hidden_illustrations`. Fonctions upload/load/list/share/report/hide_illustration. Visibilité : l'auteur, les membres des tables d'un personnage de l'auteur qui porte l'image, ou tout le monde une fois partagée (partage définitif pour l'auteur). Signalement par tout compte connecté ; masquage ou remise par un meneur d'au moins une table (remettre efface les signalements) ; une image masquée reste visible, marquée, pour son auteur et les meneurs. Liste Drive : 122 images (3 dossiers), identifiants seulement, dans `src/data/driveIllustrations.json` (`node scripts/import-drive-illustrations.mjs`). Tests : 458 site, 48 base. |
| Illustrations, questionnaire 66 et décision donnée à « Code » (26/12) | Ne sont pas stockées : les images du dossier Drive (affichées par leur adresse Drive ; dossier public, environ 100 PNG) et les images données par lien (seule l'adresse est gardée). Seules les images envoyées en fichier depuis l'appareil sont stockées, dans la base (WebP 512 px, environ 50 Ko), et lues par une fonction qui vérifie la connexion. Pas de Supabase Storage. |
| Migrations 0007 et 0008 | Collées par l'utilisateur le 26/12 ; vérifié sur la vraie base (fonctions nouvelles présentes, anciennes toujours accessibles). Figées : tout changement passe par une 0009. |
| Suite du travail (questionnaire 66) | Fiche, partie 2 : niveau et soin à la main par le meneur, dés partagés avec la table, images envoyées en fichier. Puis slice 1. |
| Liste des illustrations par défaut, questionnaire 65 (26/12) | Ajout par un joueur : avertissement « Êtes-vous sûr de vouloir rendre cette image visible par tous ? », puis ajout direct ; les meneurs peuvent supprimer une image de la liste, les joueurs la signaler. Le joueur ne peut pas retirer lui-même une image qu'il y a mise. Contenu de départ : les images du dossier Drive https://drive.google.com/drive/u/0/folders/182WVURw29FtjbdCTMUzfSf0gqcqENZ4H, sans afficher les noms des fichiers. |
| Titres et fiche non bloquante : état (« Code », 26/12) | Codés et testés (453 tests du site, 43 de la base), non commités. Une fiche commencée ne bloque plus rien ; « Mes tables » affiche « Votre personnage n'est pas terminé. » avec « Reprendre la création » ; un seul brouillon à la fois. Migration 0008_titres_de_dresseur.sql : table `trainer_titles` (55 classes de dresseurs du Google Doc des règles, dans l'ordre), `list_trainer_titles` (tout compte connecté), `add_trainer_title` (meneur d'au moins une table, sans doublon à la casse près) ; titres aussi dans `src/data/trainerTitles.json`. 0007 inchangée sauf l'en-tête ; à coller dans l'ordre 0007 puis 0008, après relecture. |
| Illustrations envoyées : stockage (tranché au questionnaire 66) | Le site n'utilise pas Supabase Auth (sessions maison, 0005) : les règles de Supabase Storage ne savent pas qui est connecté. Options : images en base (WebP 512 px) lues par une fonction qui vérifie le jeton, ou une fonction serveur. L'envoi de fichiers ira dans une migration à part, pas dans la 0007. |
| Illustration envoyée en fichier, questionnaire 64 (26/12) | Visible des membres des tables du personnage (propriétaire, meneurs, joueurs). Un bouton permet au joueur de l'ajouter à la liste des illustrations proposées par défaut à la création de personnage (elle devient alors visible de tous les utilisateurs). Modération par signalement : visible tout de suite, tout membre peut signaler, un meneur masque. Le site réduit l'image à 512 px et la convertit en WebP avant l'envoi. |
| Fiche de personnage, questionnaire 63 (26/12) | Illustration : lien web ou fichier envoyé (Supabase Storage), au choix ; les fichiers envoyés doivent pouvoir être modérés (photos d'enfants possibles). Dés lancés depuis la fiche : annoncés en direct à toute la table et notés au journal. Montée de niveau et soin à la main par le meneur : dans la fiche, partie 2. Migration 0007 : appliquée seulement quand la liste de titres et la fiche non bloquante seront finies (elle peut encore changer d'ici là). |
| Fiche de personnage, questionnaire 62 (26/12) | Expertise : Débutant, modifiable par le meneur. Validés : coque sans images pour l'instant ; sexe du premier Pokémon choisi par le joueur ; niveau 5 sans table ; personnage resté lié à une table quittée, mais invisible (il revient si le joueur rejoint à nouveau). Titre du dresseur : liste de titres proposée au meneur, avec une zone de recherche et un bouton « Ajouter » si le titre n'y est pas, comme pour les phobies mais en sélection unique et sans le mot « Autre ». Les trois hypothèses restantes sont tranchées au questionnaire 63. |
| Invitation « Votre premier personnage » (26/12) | Réponse au questionnaire 62 : rien n'est bloqué même si la fiche n'est pas terminée, mais un message non intrusif s'affiche. Demandé directement à « Code » le même jour : la phrase « Une fois commencée, la création doit être terminée… » et le bouton « Plus tard » sont retirés. (Le blocage par une création commencée était le comportement du code, pas une décision ; il est remplacé par le message non intrusif.) L'invitation ne s'affiche pas pour un utilisateur qui a des tables mais n'est joueur à aucune (meneur partout) ; elle reste affichée pour un utilisateur sans table. |
| Fiche de personnage, partie 1 : état (rapport de « Code », 26/12) | Écrite et vérifiée, ni commitée ni publiée. Migration 0007_personnages.sql (rejouable, pas encore collée) : `tables.scenario` (prologue2 / prologue1 / campagne, défaut campagne) ; tables `characters` (un brouillon par compte, fiche jsonb, PtdR 2000, expertise, Nuzlocke, titre), `character_pokemon` (forme, surnom, sexe, niveau 1-1000, PV null = max, statut, chromatique, 4 capacités, objet, place 1-6, premier Pokémon, région), `table_characters`, `table_memberships.active_character_id` ; 12 fonctions (set_table_scenario, list/create/save/complete/delete_character, refuse_shiny, set_character_table, set_active_character, list_table_characters, master_update_character, update_pokemon). Tirage d1000 côté serveur (777 = chromatique). `schema.sql` à refaire. Sans la 0007, le site marche et affiche aux meneurs « Mise à jour de la base à faire ». |
| Fiche de personnage, partie 1 : site | Invitation « Votre premier personnage » dans « Mes tables » (Créer / Plus tard). Une création commencée bloque le reste du site (déconnexion possible) ; brouillon enregistré au fil de la saisie. Étapes Partie / Premier Pokémon / Dresseur / Apparence / Récapitulatif ; nom et premier Pokémon obligatoires ; écran du chromatique (garder/refuser) ; fiche complète avec impression ; page « Mes personnages » (📇) ; choix du personnage en rejoignant une table ; 👥 « Personnages de la table » ; scénario choisi par le meneur ; PNJ par les meneurs. L'écran « Combat (essai) » garde pour l'instant son groupe « Sans niveau dans le classeur ». |
| Export : version 3 | Ajoute les personnages, leurs tables et leurs Pokémon ; le `.xlsx` a deux feuilles de plus : « Tables des personnages » et « Pokémon des personnages ». |
| Fiche de personnage : hypothèses de « Code » (26/12, réponses ligne « questionnaire 62 ») | Invitation non bloquante tant que rien n'est commencé ; illustration par adresse web seulement ; dés de la fiche tirés dans le navigateur, non enregistrés ; coque choisie sans images pour l'instant ; sexe du premier Pokémon choisi par le joueur ; niveau 5 sans table ; titre en texte libre écrit par le meneur ; expertise « Débutant » par défaut ; montée de niveau et soin repoussés ; un personnage reste lié à une table quittée par son joueur, mais n'y apparaît plus. |
| CT par Pokémon : source (questionnaire 61, 26/12) | Pour l'instant : le tableur https://docs.google.com/spreadsheets/d/1WL6CYZ-YaI2hnWD1RlunryJNahtgzs0Qiy3zv5S_UUY ; ensuite, un éditeur de moveset dans le site. |
| Cartes de zone : moment du brouillon (questionnaire 61) | Avec le slice 1, seulement la ou les zones du slice 1. |
| Essai de restauration : moment (questionnaire 61) | Après la mise en ligne de la fiche, avant d'inviter des joueurs. |
| Import des capacités, questionnaire 60 (26/12) | H1 validée (évolutions et formes en colonne A apprennent le bloc). H4 validée (Triplattaque niveau 61 pour le Motisma de base). H5 validée (lecture des marques). H6 modifiée : les capacités d'évolution s'affichent avec les autres ; les capacités CT ne s'affichent pas avec les capacités du Pokémon, elles servent seulement à savoir s'il peut l'apprendre. Règle par défaut : un Pokémon qui peut apprendre une capacité peut aussi l'apprendre par CT ; la liste des CT propre à chaque Pokémon viendra plus tard. |
| Précision | Jet de d100 : touche si le résultat est inférieur ou égal à la précision (× 1,1 avec une Loupe). |
| Critique | Second jet, sur un d20 : 20 = critique (19 ou 20 avec une Griffe Rasoir), dégâts × 1,5. Le jet d'effet est un troisième jet. |
| STAB | × 1,25 automatique par type commun entre la capacité et le lanceur, en plus du Bonus. |
| Brûlure | Attaque × 0,75 pour les capacités physiques et spéciales ; dégâts de statut arrondis à l'inférieur, minimum 1 PV. |
| Badges | Un badge par champion (deux champions par ville, jusqu'à 16 badges). La Ligue demande 8 badges. |
| Obéissance | Compte les arènes dont le dresseur a au moins un badge : sans badge, niveau 11 ; 1re arène, 22 ; 2e arène, 33 ; etc. ; les 8 arènes, obéissance totale. |
| Orthographe | « Mont Struosité » et « Baie Sitrus ». L'import remplace « Mont Strueux » et « Baie Citrus ». |
| Types et statistiques | Pour les Pokémon officiels, les statistiques de base officielles (Poképédia, Bulbapedia) font foi ; les Pokémon du PC prennent ces valeurs et le rapport d'import liste les écarts. Le Pikachu de Red n'est qu'un exemple visuel du tableur : il n'est pas importé. |
| Faiblesses et résistances | Affichées dans le Pokédex seulement, dans un premier temps. |
| Centre Ranger | Par table, avec 20 % de chances d'œuf par jour de jeu et par table ; en le visitant, les joueurs aperçoivent dans une autre zone, sans agir, les Pokémon des autres tables. |
| Pêche | Comme le prototype (S35) ; l'Épave Enture ne contient que des boss. |
| Minage | V1 comme le scénario (PV et dés), V2 en grille (S39). |
| Tour de combat | Règles spéciales de `Pokemon_idees.txt` en variantes ; niveaux non modifiés au début (S43). |

<a id="annexe-i1"></a>
## I.1 — Scenario.docx

**Contenu** : notes au meneur, deux prologues (Cité Les Viseurs, niveaux 2 à 5 ; Commune Hiver et Mont Struosité, niveau 1), puis la campagne de Bourg Saint Fines-Herbes à la Métropole Igone, environ 60 titres de dresseur et la fin de partie (Combat des Légendes, Hoopa, Groudon et Kyogre). Le document est inachevé (Cité Les Viseurs, équipe d'Athéna, quiz, Tour de combat, casino, football « à faire »).

**Ajouts proposés au plan**

- **Profil de scénario par table** (prologue 1, prologue 2, campagne) : niveau de départ, plafond de niveau facultatif (5 dans le prologue 1), niveau forcé des sauvages, « non évolués seulement », Poké Balls fournies, capture permise ou non, heure de départ. Le plafond « aucun » du 24/12/2026 reste la règle hors profil.
- **Ordre des zones et lieux** : `zones.json` reçoit `ordreScenario`, `prérequis` et `lieux[]` (centre, boutique, arène, mini-jeu, quête, hautes herbes, rivière, sol meuble, **terrier**, nouvel élément de zone : coquilles d'œuf et une Baie Nanab, une fois).
- **Pokémon visibles** : un peu plus forts que ceux des hautes herbes ; en ville, ils n'attaquent pas.
- **27 événements scriptés** (E1 à E27 du rapport) transformés en **drapeaux de table** et en **notes de scène** réservées au meneur (`texte à dire` / `texte secret`), par exemple : scène d'ouverture dont les adversaires dépendent du nombre de joueurs, objets de mission à remettre à un PNJ, Pokémon **prêtés** par un PNJ ou **déposés** chez lui, PNJ dont les Pokémon commencent avec des PV partiels, horde de 5 sauvages selon le jour ou la nuit, combat de raid, œuf unique par table.
- **Drapeaux** : `capstick_obtenu` (bloque évolution, appel à l'aide et capture des légendaires), `forêt_dégagée`, `bracelet_téracristal`, `loupblanc_vase_volé`, `hoopa_déchaîné`, `portails_hoopa`, `foulard_team_skull` (entrée de la section Rocket du casino), etc.
- **Champions** : deux champions au choix par arène ; Téracristallisation d'un Pokémon du champion ; dès la 2e arène, pas de badge en cas de défaite ; le meneur peut donner un badge hors arène ; équipe du champion selon le nombre de badges du challenger (à 2 badges, Dwayne passe au niveau 38, le niveau de la 3e arène).
- **Kit de départ ou de rattrapage** (objets + 500 PtdR) appliqué par le meneur à un personnage.
- **Récompenses uniques** par lieu, par joueur ou par table.
- **Météo de départ de combat** tirée selon une table de probabilités propre à la zone.
- **Branches de rivalité** (Luther : solitaire ou rédemption ; Rose : dresseuse ou artiste) suivies par table.
- **Évolutions à ajouter à l'annexe H** : Briochien par amitié (CT Retour), Terracool par Peau Métal, Tapatoès qui gagne un type au contact d'une pierre au lieu d'évoluer.
- **Résumé de séance à copier** (texte avec les emojis de badges), pour Discord.

**Écarts relevés** : les points cardinaux de la Plaine Conscience se contredisent d'un panneau à l'autre ; plusieurs noms de PNJ varient (Joëlle, Noëlle, Joëllie ; Robert, Roger ; Crys, Crystal) ; trois blocs de statistiques ne suivent pas la formule (Zigzaton « enfants », Sabelette, Blizzi) ; les statistiques du scénario sont dans l'ordre PV / Atq / Atq Spé / Déf / Déf Spé / Vit, différent de `pokedex.json`.

**Questions ouvertes** (toutes tranchées au 26/12/2026, questionnaires 112 à 114 et I.7) : 22 (rapport `docs/lectures/scenario.md`, partie 4), dont les textes de scène dans le site, les 6 arènes non décrites, la consigne secrète d'un meneur à un joueur, les noms par défaut modifiables (Professeur Cerise, M. Framboisier).

<a id="annexe-i2"></a>
## I.2 — Pokemon_idees.txt

**Contenu** : plan du jeu zone par zone, règles anciennes, scénario ville par ville avec les équipes des champions (« équipe » d'arène et « vraie équipe »), rivaux, Ligue, Mechas, Métamorph, idées de modes, tables de rencontre par zone et index « Pokémon → lieux ».

**Niveaux pour le niveau conseillé (S15)**

| Arène | Ville | Champions (Uneon ou visiteur) | Types | Niveau d'équipe |
|---|---|---|---|---|
| 1 | Coin Plante-au-feu (V2) | Solal (faux champion : la rivale) | Eau, Feu, Plante | ~11 |
| 2 | Regroupement Chantier (V3) | Dwayne ou Charles | Roche ; Acier | 22 |
| 3 | Côte Eau (V5) | Limus ou Bastien | Sol ; Combat | ~38 |
| 4 | Val Sahérienne (V6) | Roy/Drago ou Éole/Carolina | Dragon ; Vol | ~49 |
| 5 | Bourgade Âge-Lointain (V7) | Marie-Line ou Jeannine | Fée ; Poison | 57 |
| 6 | Cité Les Viseurs (V8) | Wayne ou Violette | Ténèbres ; Insecte | ~66 |
| 7 | Commune Hiver (V9) | Polaris ou Inezia | Glace ; Électrique | ~73 |
| 8 | Hameau Diable (V10) | Adèle + Arthéon, ou Lévy et Tatia (duo) | Spectre + Normal ; Psy | 77 |

Zones : V1 5, R1 8 puis 13, V2 10, R2 18, V3 22, R3 26, V4 30, R4 34, D1 45, V5 38, R5 45, D2 60, V6 49, R6 53, V7 57, R7 60, V8 64, R8 68, V9 71, D3 85, R9 74, V10 77, Colonnes Lances 80, Monde distorsion 90 (avec un point d'interrogation dans le fichier). Le fichier ne donne qu'un niveau par équipe, jamais par Pokémon.

**Ajouts proposés au plan** : `bosses.json` (champions, rivaux, Athéna, Loupblanc, Sherman, boss de zone), `zone-levels.json` (niveau et météo constante par zone : Zénith à la Ligne Ifuge, Pluie à la Côte Eau, Tempête de sable au Désert aux ions, Grêle au Mont Struosité), `capstick-upgrades.json` (améliorations du Capstick aux Centres Ranger R2, R5, R6 et R8), tables de rencontre **par saison** (printemps-été, automne-hiver), rencontres soumises à un drapeau (Mewtwo, Mew, Genesect, Type:0, Jirachi), Fondation Æther comme zone, mode **raid**, Pokémon **obscurs** (snatching, purification), titres de dresseur **par type dominant** (Exorciste, Karatéka, Marin, Scout…), récompenses de complétion du Pokédex, accès au repaire du casino par objet (fausse moustache, foulard Team Skull).

**Écarts relevés** : statuts et formule de capture dans une version plus ancienne que `Mecaniques.docx` (le document de codage garde la version tableur) ; capture automatique « si le Pokémon veut rejoindre l'équipe » ; relance de rencontre demandée par les joueurs, contraire à S17 ; hésitation entre Roy et Drago, Éole et Carolina.

**Questions ouvertes** : 16, toutes tranchées au 25/12/2026 (I.6 et I.7 ; Q3 par la règle « le champion adapte son équipe au nombre de badges du challenger »).

<a id="annexe-i3"></a>
## I.3 — Tutoriel.pdf

**Contenu** : mode d'emploi du tableur « Fiche de personnage » pour les joueurs (fiche, Smartphone, Ville, PC). La partie « meneurs » est vide. Aucune formule n'y figure.

**Ajouts proposés au plan** : dé à N faces avec **1000 par défaut** et les alias « s », « sh », « shiny », « * », « chroma », « ch », « chr », « chromatique » ; capacités **masquées** que le meneur dévoile (non envoyées au navigateur) ; précision par défaut de 90 pour une capacité adverse inconnue ; capacité à deux types (Flying Press) ; capacité du même type que le Pokémon surlignée ; invite d'apprentissage à la montée de niveau ; un Pokémon à 0 PV perd son statut ; deux vues du Pokédex (Pokémon d'une zone choisie par le meneur, répartition par type) ; champs calculés en lecture seule et grisés ; **tutoriel intégré** au site (visite guidée à la première connexion, aide par écran).

**Questions ouvertes** (toutes tranchées au 26/12/2026, questionnaires 111-112 et I.7) : 13 (rapport `docs/lectures/tutoriel.md`, partie 5), dont le mode de calcul manuel (le joueur saisit la défense de la cible), le choix du sexe par le joueur ou le meneur, le bouton « monter toute l'équipe » réservé au meneur.

<a id="annexe-i4"></a>
## I.4 — Protagonistes.xlsx

**Contenu** : 40 onglets, 5 tables (« On essaye », « Conseil des 4 », « one-shot », « Team Racket », « S.W.A.G. »), chacune avec son Smartphone collectif, 29 fiches de joueurs et de PNJ, 💻PC, 📄Vide, 🧒 Exemple, 🏙️Ville et 🪧Lieu.

**Corrections de l'annexe B**

- B.2 : le numéro de ligne du Pokédex en `A(r-1)` du PC est **périmé** (11 Pokémon sur 117 ont la valeur de repli 21, les autres sont décalés de 1 à 8 lignes). L'import retrouve la forme par le nom d'espèce, jamais par ce numéro.
- B.1 : 🏙️Ville n'affiche qu'une zone à la fois (seul le Regroupement Chantier est en cache) ; 🪧Lieu est une visionneuse à 6 modes (carte, magasin, rencontres, baies, football, atelier) sur 26 zones.
- B.3 : Dwayne a une disposition à part (blocs dès la ligne 2) ; l'inventaire contient aussi bonbons par zone, Pokémon battus, Repousse et Miel, Engrais, Épice bonus, Lait Meumeu, leurres par type, objets uniques.
- B.6 : le chiffre de 9 847 formules n'est pas reproductible (13 446 balises de formule comptées).

**Ajouts proposés au plan** : titres absents (Statik, Fou, Maudit, Touriste, Richard, Fidèle, Maître Pokémon) et titres au féminin ; effets de baies renforcés pour le titre Cuisinier ; **objets tenus** avec leurs effets (Restes 1/16 des PV max en fin de tour, Loupe précision × 1,1, Griffe Rasoir critique élargi, Grelot Coque 1/8 des dégâts infligés, minimum 1) ; répartition du nombre de coups des capacités multiples (d20 : 19-20 cinq coups, 17-18 quatre, 9-16 trois, 1-8 deux) ; types de précision (toujours, selon la météo, dégressive comme Abri) ; zones V11 (Hameau de lait), V12 (Repère φ2) et Casino ; PtdR de départ proposés à 2 000 (double pour le titre Richard) ; âge en texte libre.

**Questions ouvertes** (toutes tranchées au 26/12/2026, questionnaire 115 et I.7) : 16 (rapport `docs/lectures/protagonistes.md`, partie 5) ; les questions 3, 4, 5, 8, 10 et 11 sont tranchées ci-dessus.

<a id="annexe-i5"></a>
## I.5 — Prototypes Capture Styler et pêche

**Capture Styler** (`capture-styler-autonome.html`, identique à `Styler_index.html`) : le joueur trace un trait et le referme autour du Pokémon ; une boucle compte si son aire fait au moins 3 000 px² et contient la cible. Le trait est coupé s'il touche la cible, un obstacle ou une attaque (−1 énergie). Par défaut : 5 boucles cumulées, 10 d'énergie. Le meneur règle 9 modes de déplacement, 7 fonds, les attaques automatiques, un mode boss et un mode multijoueur (boucle commune). Réseau PeerJS, un seul meneur, aucune validation des boucles, reprise par `localStorage`. Il n'y a ni laser ni lampe torche : la décision de S7 est cohérente. **Écarts à reprendre** : types, chromatique et capacité à voler lus dans le nom du fichier image au lieu du Pokédex (colonne K) ; pas de lien avec la rencontre ni avec la formule de capture.

**Pêche** (`public/peche-minijeu.html`) : le meneur héberge et calcule la simulation (fil de 44 points, pas de 1/60 s) et diffuse l'écran à environ 30 Hz ; les joueurs tirent à l'opposé du Pokémon (7,4 appuis par seconde au plus, bonus d'alternance plafonné à +6 %) ; un Pokémon tiré jusqu'aux algues est perdu ; le leurre pèse 4, attire jusqu'à 280 px et réduit la poussée de 45 % ; un bouton Boss ajoute un combat avec 18 attaques selon le type. Le prototype s'arrête à chaque prise et ne garde rien d'une partie à l'autre.

**Questions ouvertes** (toutes tranchées au 26/12/2026, questionnaire 116 et I.7) : 10 pour le Capture Styler et 14 pour la pêche (rapport `docs/lectures/prototypes.md`, parties A6 et B6), dont PeerJS ou Supabase Realtime, le bonus de capture donné par le Capstick, qui calcule la pêche (le pêcheur ou le meneur), le poids du leurre (4 ou 2), la reprise automatique après une prise. Les questions B6.1 et B6.2 sont tranchées par la réponse à S35.

<a id="annexe-i6"></a>
## I.6 — Réponses aux questions ouvertes (25/12/2026)

Ces réponses priment sur les réponses par défaut des rapports de `docs/lectures/`.

| Sujet | Décision |
|---|---|
| Textes du scénario | Notes de scène par zone, visibles du seul meneur, avec une partie « à dire aux joueurs », sans logique automatique. Pour les zones de la V0, Claude les tire du Scénario et l'utilisateur les corrige ; les meneurs les modifient ou en ajoutent sur leur table ; gardées dans la base, pas dans le code du site (31/12). |
| Arènes 3 à 8 | Champions, types et équipes importés de `Pokemon_idees.txt` ; le meneur complète niveaux et récompenses. |
| Équipes des champions | Équipe d'arène pour le badge, tous ses Pokémon au niveau d'équipe ; « vraie équipe » pour les revanches et la fin, 5 niveaux au-dessus ; le meneur peut tout changer. |
| Niveaux des rivaux | Niveau du champion de la ville où a lieu le combat ; Athéna 90, Loupblanc 85 ; le meneur ajuste. |
| Consigne secrète | Pas de note privée du meneur vers un joueur : il passe par un autre moyen. |
| Plaine Conscience | Coin Plante-au-feu au nord, Forêt Alizé à l'est. |
| Pokémon prêtés et déposés | États « prêté par un PNJ » (rejoint l'équipe le temps d'un combat) et « déposé chez un PNJ » (sort de l'équipe, revient sur décision du meneur). |
| Amitié | Plus tard ; en attendant, Briochien évolue sur décision du meneur. Précision (questionnaire 135, 27/12) : pas d'amitié des Pokémon en V1, pour tout le jeu ; le meneur juge les évolutions par amitié (Briochien, Dogrino…). |
| Évolution avant le Capstick | Pas de blocage. |
| Noms de PNJ | Joëlle, Noëlle et Joëllie, comme Robert et Roger, sont des personnes différentes ; « Crys » est le diminutif de Crystal. |
| Noms par défaut | Fixes (Professeur Cerise, M. Framboisier…), sauf le héros, nommé par défaut avec le pseudonyme du joueur. |
| Profil de scénario | Oui, choisi par le meneur à la création de la table et modifiable (niveau de départ, plafond facultatif, sauvages à niveau fixe et non évolués, Poké Balls fournies, heure de départ). |
| Titres de dresseur | Tous les titres du scénario, de `Pokemon_idees.txt` et du classeur ; un seul à la fois ; formes masculine et féminine ; les titres « ??? » restent désactivés ; effets chiffrés appliqués par le code, les autres par le meneur. |
| Améliorations du Capstick | Le meneur les débloque ; le site rappelle l'ordre de `Pokemon_idees.txt` (R2, R5, R6, R8, puis +20). |
| Relance de rencontre | Le joueur peut demander une relance ; le meneur accepte ou refuse. |
| Capture volontaire | Le meneur peut cocher « veut rejoindre l'équipe » : la capture réussit d'office. |
| Pokémon obscurs, statistiques de dresseur | Pas en V1, notés pour plus tard. |
| Style Breath of the Wild | Projet éventuel futur. |
| Fondation Æther | Laissée de côté pour l'instant. |
| Saisons | Celles du monde réel en France (printemps-été, automne-hiver pour les rencontres) ; la forme de Larveyette et de ses évolutions en dépend. |
| Thèmes d'arène, monture de montagne | Rien à coder pour l'instant (indicatif). |
| Aide | Aide par écran : en tête, une visite guidée, puis les informations propres à chaque élément de l'écran. |
| Calcul manuel | Gardé en repli : le joueur saisit la défense et les types de la cible quand le meneur n'a pas saisi l'adversaire. |
| Sexe du Pokémon | Toujours tiré selon le ratio de l'espèce. |
| Capacités apprenables | Leur affichage est géré par le site (pas de dévoilement par le meneur). |
| Montée de toute l'équipe | Permise aux joueurs ; le meneur peut la désactiver par joueur. |
| Précision inconnue | Une capacité adverse dont la précision est inconnue est complétée par le meneur. |
| PtdR de départ | 2 000 par défaut, doublés avec le titre Richard, modifiables par le meneur ; solde illimité pour les PNJ. |
| Groupes d'œufs | Officiels pour les Pokémon officiels, groupes du classeur pour les formes de Uneon. |
| Fiches sans table | Armand, Dwayne, Cerise et Nour deviennent des PNJ du meneur ; Valentin, Bruno, Oscar et Maxime des brouillons ; Beni est ignoré. |
| Bandeau | Quand une attaque devrait mettre K.O. le porteur, un d10 = 10 le laisse à 1 PV ; sans effet contre les dégâts de statut ou de météo. |
| Pièce Rune | Tous les gains de PtdR du dresseur × 1,25 tant que le porteur est dans l'équipe. |
| Illustrations d'objets | Chargées à chaque fois depuis les sites externes du classeur. |
| Contacts des Smartphones | Importés tels quels pour les tables existantes du classeur. |
| Réseau des mini-jeux | Supabase Realtime, une salle par table, état sauvegardé en base (plus de PeerJS). |
| Capture Styler : Pokémon | Le meneur le choisit dans le Pokédex, la zone en cours étant sélectionnée par défaut. |
| Capture Styler : joueurs | Au début, seuls le lanceur et le meneur jouent, les autres regardent ; rejoindre la partie se débloque ensuite. |
| Pêche : calcul | Chaque pêcheur calcule sa partie ; le serveur tire à l'avance les Pokémon et objets qui passent. |
| Pêche : réglages | Leurre de poids 2 ; taux chromatique du site ; après la prise et le combat, retour à la zone de jeu ; pêcheurs illimités par point d'eau, chacun avec un hameçon de sa couleur (celle du site et du trait du Capstick) ; les lignes des autres pêcheurs sont transparentes, comme des fantômes, mais interagissent avec le reste. |
| Capture Styler : réussite | Contrôle temporaire du Pokémon ; si le joueur décide ensuite de l'affronter, il garde le bonus de capture du Capstick. |
| Capture Styler : difficulté | Proposée selon le Pokémon (niveau, rareté ; légendaire = boss), modifiable par le meneur avant de lancer. |
| Pêche : difficulté | Valeurs par défaut selon la zone (difficulté 5, 1 Pokémon, 1 min), modifiables par le meneur. |
| Pêche : éléments gardés | Boss (18 attaques selon le type, d'office à l'Épave Enture), objets au fond, limite de 7,4 appuis par seconde, et loupe-Pokédex qui affiche la fiche du Pokémon même s'il n'a jamais été rencontré. |

## I.7 — Réponses du 25/12/2026 (suite)

| Sujet | Décision |
|---|---|
| Griffe Rasoir | Critique sur 19 ou 20 au d20. |
| Sapereau, Excavarenne | Sans Baie Nanab ou en cas de refus, le Pokémon refuse et fuit ; un autre Sapereau ou Excavarenne a de nouveau tout son stock. |
| Œufs du Centre Ranger | Le meneur choisit l'espèce parmi tous les parents compatibles ; le groupe décide à quel joueur de la table l'œuf revient. |
| Soif au Désert aux ions | Le meneur décide de l'effet d'une jauge pleine. |
| Phobies | Illustration floutée, défloutable et refloutable au clic, choix gardé en mémoire. |
| Type Stellaire | 20e type (Terapagos et ses formes). Il reçoit ×1 de tout, sauf ×1,5 d'un Pokémon téracristallisé ; il inflige ×1 à tout, sauf ×2 aux Pokémon téracristallisés. Dans le filtre par type, il est rangé sous « Inconnu » ; dans la liste et la fiche, il s'affiche avec le logo Stellaire. |
| Motisma Glitch | BST minimum 50/50/88/95/77/80 (total 440) ; au début de chaque combat, 80 points de plus sont répartis au hasard, 120 au plus par statistique. |
| Superdofin | L'écart avec le jeu officiel (+5 Attaque, −5 Vitesse dans les deux formes) est voulu et gardé. |
| BST manquants | Propositions notées en [I.8](#i8-bst) ; tu mets à jour le tableur. |
| Accès au Capstick | Bouton « Capstick » dans le menu de « Mes tables », vers le mini-jeu `public/capture-styler-autonome.html`. Tout meneur le voit ; un joueur le voit s'il appartient à une table dont un meneur a activé « 🌀 » (infobulle « Capstick obtenu »). Seul le bouton est masqué : la page elle-même reste ouverte à qui connaît son adresse. |
| Bouton 🌀 | Bouton à deux états (gris tant qu'il n'est pas activé), réservé aux meneurs de la table ; les joueurs ne le voient pas. |
| Promotion en meneur | Un meneur clique sur un joueur de sa table pour le faire passer meneur ; il garde toutes les fonctionnalités de joueur. |
| Retour en joueur | Un meneur clique sur le pseudo d'un autre meneur de la table pour le faire repasser joueur ; jamais le créateur de la table. |
| Phobies de la table | Bouton dans la ligne de la table, visible des meneurs de la table seulement, et seulement si au moins un membre a coché une phobie. Il liste les catégories présentes, sans dire qui les a cochées. |
| Gestion des membres | Retirer un joueur (meneur de la table, jamais le créateur), quitter une table (le joueur, sauf le créateur), renommer (tout meneur), supprimer (créateur seulement), nouveau code d'invitation (meneur ; l'ancien ne marche plus). Retirer, quitter et supprimer demandent une confirmation. |
| Changements de la session « Code » (25/12/2026) | Mode spoiler à trois états (cachés, vignettes, affichés ; les deux premiers cachent aussi l'onglet Sinnoh) ; journal avec le pseudonyme de l'auteur de chaque action ; « Boîte à propositions » devenue une fenêtre (📥) avec filtres, commentaires anonymes, réactions 👍/👎 et suppression par un meneur d'une proposition refusée (migration 0003) ; boutons en emoji avec infobulle (📕 🎣 📥 🔐 ⏻ ↩️ 🫣) ; générations dans « Par habitat » des Pokémon officiels ; chaîne d'évolution cliquable (`src/data/evolutions.json`). |
| Tables : fait le 25/12/2026 | Dans la ligne de chaque table : 🫣 phobies de la table (meneurs, s'il y en a), 🌀, ✏️ renommer, 🔄 nouveau code, 🗑️ supprimer (créateur) ou 🚪 quitter ; clic sur un meneur pour le faire repasser joueur, sur un joueur pour le faire passer meneur, ✕ pour le retirer. Migration `0004_gestion_des_tables.sql`. |
| Étape suivante | Après les tables, le Pokédex, l'écran Capstick et le branchement de Supabase : la **fiche de personnage** (§14), avant la slice 1 (capture simple). |
| Personnages | Plusieurs par compte ; le joueur choisit lequel joue à chaque table. L'assistant de création s'ouvre en rejoignant une table (choisir un personnage existant ou en créer un), à la première connexion, et depuis une page « Mes personnages ». Pas de validation par le meneur. |
| Pokémon de départ | Liste réunie à partir de `a_coder.pdf`, de `Pokemon_idees.txt` (ligne 753) et du Google Docs « Scénario » cité par `a_coder.pdf` (liste la plus récente, avec les types Uneon). Règle du Scénario : tout Pokémon de Uneon ou non, non évolué, légendaire, fabuleux, paradoxe ou Ultra-Chimère, sauf Type:0 et le Métamorph de Uneon. Les différences sont montrées avant la fusion dans `src/data/starters.json`. |
| Objets de départ | Remplacé au questionnaire 70 : pas de mécanique ni de bouton « Kit de départ », le meneur ajoute à la main ce qu'il veut dans le sac des joueurs. Ancien texte : 2 Faiblo Ball, 2 Potion, 1 CT selon le Pokémon de départ, 1 Repousse ; Poké Balls données par le meneur, une Ball lancée est consommée. |
| Titre | Peut se choisir à la création, mais vient le plus souvent du style de jeu : le site propose des titres (exemple : majorité de Pokémon de type Fée dans l'équipe), le meneur décide. |
| Illustrations des personnages | Dossier Google Drive « pouvant être prises par les protagonistes » (`182WVURw29FtjbdCTMUzfSf0gqcqENZ4H`, public), en plus du lien, du copier-coller et du fichier local. |
| PNJ | Le meneur crée des fiches de PNJ avec le même assistant, dès la fiche de personnage. |
| Rencontres de la slice 1 | Tirage dans la zone, selon les habitats, l'heure et le lieu. Pour les tests, tant que la position des personnages n'existe pas : la première zone (Bourg Saint Fines-Herbes). |
| Capstick : Pokémon et réglages | Le meneur choisit le Pokémon dans le Pokédex (zone actuelle par défaut) ; tous les réglages du prototype sont repris (9 déplacements, 7 fonds, attaques, boss, boucles, énergie). |
| Passage à Supabase | Seul le contenu du Pokédex de chaque navigateur est proposé à l'import à la première connexion (Pokémon marqués capturés, illustrations retournées par un meneur) ; comptes, tables et autres réglages repartent de zéro. |
| Création : champs obligatoires | Nom du dresseur et Pokémon de départ ; les autres champs sont facultatifs. |
| Pokémon de départ : forme et chromatique | La forme Uneon et la forme officielle sont proposées, avec leurs illustrations. Le serveur lance le d1000 à la fin de la création (777 = chromatique) ; si le Pokémon est chromatique, le joueur peut refuser la chromaticité. |
| Niveau de départ | Donné par le profil de scénario de la table (1 en prologue 2, 2 en prologue 1, 5 en campagne). |
| Personnage à plusieurs tables | Oui : équipe, sac et PtdR communs ; position et heure propres à chaque table. |
| Ordre des travaux | Après la session « Code » : tables d'abord (retour en joueur, mention, phobies de la table, gestion des membres), puis l'écran Capstick, puis le Pokédex. |
| Doublon S936F | Dragardien devient S936D dans le tableur ; Ragnardent garde S936F. |
| Motisma Glitch | Le tableur reçoit 50;50;88;95;77;80 ; le site ajoute lui-même les 80 points aléatoires (120 au plus par statistique). |
| Pokémon sans BST | La fiche affiche « BST à compléter », sans statistiques ; le meneur voit la proposition de l'annexe I.8. |
| Tags de phobies | Un meneur ajoute ou retire un tag depuis la fiche d'un Pokémon ; l'ajout vaut pour tout le monde, comme le sens des illustrations. |
| Capstick : écran du site | Le prototype devient un écran du site, comme le Pokédex, à la place de la page autonome. Une partie par table : un joueur voit ses tables cochées 🌀, un meneur toutes ses tables ; avec une seule table, elle est choisie sans rien demander ; sans table, « Aucune table avec le Capstick » et un retour à « Mes tables ». Rôle donné par la table, sans choix. Nom = pseudonyme du compte ; couleur = couleur du site. En jeu, le joueur peut changer la couleur de son fil. Réseau : Supabase Realtime, une salle par table, à la place de PeerJS (en local : entre onglets du même navigateur). |
| Capture : lancer de la Ball (slice 1) | Le joueur choisit la Ball dans son sac et clique ; le serveur tire le d100 ; tout le monde voit le résultat. |
| Capture ratée | Le meneur décide si le Pokémon sauvage reste, attaque ou fuit. |
| PV du sauvage avant le combat | PV pleins au départ ; le meneur les ajuste à la main tant que le combat (slice 2) n'existe pas. |
| Combat : qui joue le sauvage (slice 2) | Le meneur, avec une proposition du site : le site propose une capacité, le meneur la valide ou la change. |
| Combat : ordre de jeu | Priorité, puis Vitesse ; égalité tirée au hasard par le serveur. |
| Combat : mêlée à sections | Chaque joueur envoie un Pokémon ; il peut y avoir plusieurs Pokémon sauvages. Les Pokémon des joueurs sont affichés en lignes à gauche ; les Pokémon sauvages qu'ils rencontrent sont sur leur ligne, dans la rangée de droite. Les lignes sont regroupées en sections quand les joueurs sont au même endroit précis (hautes herbes, point d'eau, Pokémon visible). Un Pokémon ne peut attaquer qu'un Pokémon de sa section ; s'il y a plusieurs cibles possibles, il faut choisir la cible (cf. a_coder.pdf). |
| Combat : PV adverses visibles | Au début de l'aventure, des indications textuelles ; puis, au fil de l'aventure, la barre ; puis le nombre de PV. |
| Combat : Pokémon du joueur K.O. | Le joueur choisit entre envoyer un autre Pokémon ou demander à fuir ; le meneur accepte ou refuse la fuite. En cas de fuite, le joueur revient en arrière dans la zone (vers là d'où il vient) et ne peut plus la traverser dans la direction où il allait. |
| Pokédex : ordre des formes | Une forme régionale est rangée juste avant l'espèce en laquelle elle évolue ; les formes de Zarbi sont nommées par leur seule lettre. |
| Fiche Pokémon : affichage | Illustration agrandie au clic (sauf pour un Pokémon phobique) ; figure plus grande ; miniatures des formes sous l'illustration quand il y a moins de 10 formes ; lignée en pastilles cliquables ; sexes en un seul bouton ♂️/♀️ ; statistiques en barres ou en radar (bouton 🕸️/📊, choix enregistré dans le réglage `statsView`). |
| En-tête du site | Bouton Capstick 🌀 avec infobulle ; Journal et Boîte placés avant 🔐 ; vue 🎲 Meneur / 🧑 Joueur. |
| Mes tables : actions | Les actions d'une table s'affichent sur deux lignes. |
| Phobie « Autre » | Saisir une phobie « Autre » crée la proposition « Créer la phobie « X » » dans « Proposez des améliorations ». |
| Journal | Boutons 📋 (copier), 💾 (enregistrer), 🗑️ (vider) et ↩️ (annuler). |
| Zarbi : chromatique de la forme F | La forme principale F prend son propre chromatique (`main_shiny` dans `scripts/import_officiels.py`). |
| Boîte à propositions : affichage | Liste compacte, statut en pastille colorée, fond assombri et flou, panneaux légèrement transparents. |
| Fiche Pokémon : formes | Moins de 10 formes : miniatures de toutes ; exactement 10 : les 9 non affichées en grille 3 × 3 ; plus de 10 : liste déroulante. |
| Liste du Pokédex : noms longs | Le nom passe à la ligne tant que la vignette lui laisse la hauteur (taille de vignette / 18 lignes ; une seule ligne sans vignette), puis « … ». |
| Listes d'a_coder.pdf | Extraites par `scripts/extract_a_coder.py` dans `src/data/` (zones, objets au sol, recettes, minage, badges Téra, prêts de la Team, Hameau de lait, Bateau fantôme) ; rapport `scripts/extract_a_coder.rapport.md` (23 écarts de types avec le Pokédex, 14 fautes corrigées). Le script n'écrit plus `starters.json` : il compare seulement sa liste à celle du document « Scénario ». `hameau-zones.json` et `team-loans.json` régénérés après la réimportation du tableur. Pas encore lues par le site. |
| Drops | Le mot « drops » désigne les onglets « Drops V/RX » du tableur (précision de l'utilisateur). `scripts/import_drops.py` les lit vers `src/data/drops.json` : 7 zones (V1, R1, V2, R2, V3, R3, V4), le dé de la zone (cellule D1) et la plage de chaque objet. `ground-items.json` reste tel quel : objets au sol qui sont en fait des Pokémon, dont la défaite ou la capture donne l'objet. Lecture de la session de code, à confirmer. |
| Tableur et « Scénario » réimportés (25/12/2026) | Poissonneuse devient U976+1 (évolution de Délestin) ; Ragnardent S936F et Dragardien S936D (avec leurs Méga et Gigamax) changent d'identifiant ; Krabby devient Roche, Kranidos Acier ; Poltchageist évolue (niveau 34, Pierre Plante) ; Larveyette, Couverdure et Manternel d'été ont leur illustration ; les 3 Kraknoix de Kalos rejoignent « Échanges Crystal » (1164). 7 clés d'emojis renommées (`scripts/import_emojis.py`). |
| Pokémon de départ : sources | La liste en tête du document « Scénario » fait foi pour Uneon ; elle est copiée dans `scripts/starters_liste.txt`. `a_coder.pdf` et `Pokemon_idees.txt` ne servent plus qu'à comparer. |
| Pokémon de départ : règle | N'importe quel Pokémon, de Uneon ou non, ni évolué, ni légendaire, ni fabuleux, ni paradoxe, ni Ultra-Chimère, ni Type:0, ni Métamorph de Uneon. `src/data/starters.json` : 933 entrées, soit 480 formes de la liste du « Scénario » (dont le Métamorph officiel), 8 de Sinnoh et 445 autres officiels (`scripts/starters_regle.py`). Écart restant entre liste et règle : aucune espèce, 22 autres formes non listées. |
| Pokémon de départ : décisions de l'utilisateur | Furaiglon U627, et non Gueriaigle ; Broussatif, Caloulou et Ogéko exclus tant que leur lignée de 3 n'est pas complète (officiels compris) ; Packdeux évolue en Combassecour, Mairecotte en Cocombattant ou Grêlotte ; formes d'état exclues (Motisma de jeu vidéo, Morphéo de météo, Tapatoès à pierre, formes brûlées, glacées, empoisonnées ou électrifiées) ; ajoutés : Miamiasme de mer, Délestin de mer, Magicarpe de rivière mâle, Natu femelle, Tournegrin femelle, Théffroi mâle. Formes de jour et de nuit : champ `dayNight` (21 formes) ; un bouton permet de consulter et d'intervertir les deux formes, avec la fiche de personnage. Les 22 autres formes retenues par la règle mais absentes de la liste (formes de combat comme Mamanbo banc, Froussardine banc, Météno noyau, Amagara dévoilé ; Psykokwak lunettes, Kraknoix de Kalos…) sont exclues, sauf les formes de jour ou de nuit, accessibles par ce bouton. |
| Capacités | `scripts/import_capacites.py` lit l'onglet 📊Stats vers `src/data/capacites.json` : 607 capacités, 164 blocs de capacités apprises (5 sans Pokémon reconnu), 1 ligne écartée. Les lignes 3119 à 3160, décalées, sont ignorées (décision de l'utilisateur). Le Pokédex est régénéré avec les noms de fichiers du Drive (champ `localFile`). |
| Moteur de règles (slices 1 et 2) | Dés à graine reproductible avec journal et dés imposés (`src/domain/dice.ts`) ; règles de statistiques, dégâts, précision, statuts, capture et ordre de jeu (`src/domain/rules/`), testées sur les exemples du classeur ; combat sérialisable avec fuite, capture et proposition de capacité pour le sauvage (`src/domain/combat/`). Type Divin : ×2 contre les 18 types, ×0,5 reçu d'eux. |
| Combat (essai) | Bouton ⚔️ dans « Mes tables », réservé aux meneurs : un Pokémon contre un sauvage, 4 capacités au plus, météo, fuite, lancer de Ball, réglages du meneur (PV, statut, bonus), journal des dés. Rien n'est enregistré. Restent : sauvegarde des tours, drops, réputation, montée de niveau, combat à plusieurs à l'écran. |
| Combat : règles validées par l'utilisateur | Paliers de statistiques et de précision des jeux officiels ; force 0 = aucun dégât ; pas de minimum de 1 dégât ; Attaque brûlée et dégâts de météo arrondis à l'inférieur ; Poison grave plafonné à 1/2 ; un seul statut principal, plus Confusion, Amour et Malédiction ; Confusion et Amour sur un d100 à part ; on agit au tour du dégel ou du réveil ; « Nx » = 2 à 5 coups tirés comme dans les jeux (2 coups : 35 %, 3 : 35 %, 4 : 15 %, 5 : 15 %, soit un d20 visible : 1-7, 8-14, 15-17, 18-20), chacun indépendant ; le talent Multi-Coups donne toujours 5 coups et l'objet Dé Pipé 4 ou 5, s'ils existent dans Uneon (correction du 27/12) ; seul le meilleur bonus de statut compte pour la capture ; légendaires impossibles même à la Master Ball avant le Capstick niveau 4 ; lancer de Ball hors tour ; fuite avant toute attaque ; « en priorité » = +1, « en dernier » = −1. |
| Types : source | En cas de désaccord entre `a_coder.pdf` et le Pokédex (23 cas), le Pokédex (tableur) fait foi. Krabby Roche qui évolue par Pierre Plante, et les lignes 1632-1633 du tableur : voulus. |
| Déploiement Supabase | `pages.yml` passe les secrets `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` au build. L'utilisateur crée lui-même le fichier `.env` local. |
| Ordre de la suite (questionnaires du 25/12/2026) | Supabase : relier le site, puis migrer (migrations déjà appliquées). Prochaine partie : slice 2, le combat ; puis la Brique 1 (tables). Le travail de Code (listes et slice 2) est relu par l'utilisateur, puis commité en local. Les modifications du Pokédex lui sont montrées d'abord. |
| Listes d'a_coder.pdf : périmètre | Toutes extraites maintenant, puis relues une fois par l'utilisateur. |
| Documentation | Tenue par une seule session Claude (DOCUMENT_CODAGE et docs/), qui fait aussi les questionnaires et les vérifications ; la session de code lui transmet ses changements. |
| Base Uneon : vérification (25/12/2026) | Migrations 0001 à 0004 appliquées sur le projet xybwqamewheuvcpedlmt ; `.env` local créé avec la clé publishable. Lues avec un compte connecté, profiles, user_settings, pokemon_artwork_directions, suggestions, suggestion_comments et suggestion_reactions renvoient « permission denied » (aucun `grant … to authenticated` dans les migrations, et le projet ne les donne pas tout seul) ; tables et table_memberships renvoient « infinite recursion » (la règle de lecture de table_memberships se relit elle-même). Correctifs prévus dans la migration 0005 : droits pour `authenticated` et fonctions `security definer` (`is_table_member`, `is_master`). |
| Migration 0005 | `supabase/migrations/0005_connexion_par_pseudonyme.sql`, écrite et non appliquée ; l'utilisateur la collera dans l'éditeur SQL de Supabase après une sauvegarde. Tables `account_secrets` (mot de passe bcrypt, `must_change_password`, `reset_requested_at`) et `sessions` (empreinte SHA-256 du jeton, valable 30 jours) ; `profiles` détaché de `auth.users`, pseudonyme unique sans tenir compte des majuscules ; toutes les règles RLS retirées et les droits sur les tables révoqués ; 30 fonctions `security definer`, appelées avec le jeton et accordées à `anon` (inscription, connexion, tables, réglages, propositions…). Revérifiée : tout le fichier en une transaction ; tant que le mot de passe temporaire n'est pas changé, toute fonction sauf `change_password` refuse (fonction interne `session_owner`) ; `pg_temp` en fin de `search_path` ; pseudonyme sans caractère invisible ; même durée de réponse pour un pseudonyme inconnu ou un mot de passe faux ; chaque nouvelle fonction finit par `revoke all … from public, anon, authenticated` (règle ajoutée au README des migrations). Testée sur PGlite avec les droits par défaut de Supabase imités : 81 contrôles sur 81 (90 après la règle d’expiration des demandes de mot de passe). Conséquences : plus de temps réel Supabase (le site relira périodiquement) ; les comptes Supabase Auth existants, dont le compte d'essai, ne servent plus ; l'adaptateur Supabase du site est à réécrire (Brique 1) ; `schema.sql` reste à régénérer. Elle corrige aussi les deux défauts relevés (droits manquants et récursion). |
| Connexion | Pseudonyme et mot de passe, entièrement en SQL (fonctions serveur), sans adresse e-mail ni adresse interne fabriquée ; le compte se retrouve depuis n'importe quel appareil. Aucun blocage après des échecs de mot de passe. |
| Mot de passe oublié | Le joueur clique sur « Mot de passe oublié » ; un meneur de sa table peut alors écrire un mot de passe temporaire pour ce joueur ou pour un autre meneur, et le lui transmettre hors du site. Le mot de passe temporaire doit être changé à la connexion suivante. |
| Compte d'essai | Un compte d'essai Claude sert aux tests de la Brique 1 ; son mot de passe est gardé hors du dépôt. En test, `vite.config.ts` vide `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, pour que les tests ne touchent pas la vraie base. |
| GitHub Pages | Secrets Supabase ajoutés le 26/12 (après la 0006) ; site en ligne relié à la base, vérifié. |
| Ordre de la suite (questionnaire 4) | Migration 0005, Brique 1, puis la fiche de personnage (§14, avec `starters.json`). Le commit local du travail de la session de code attend l'accord de l'utilisateur. |
| Drops : moment du jet | Un jet du dé de la zone à chaque victoire, que le Pokémon soit battu ou capturé. |
| Migration 0005 : moment | L'utilisateur la colle dès que l'adaptateur du site (Brique 1) est prêt, après une sauvegarde. |
| Relecture de la base (sans temps réel) | Toutes les 10 s quand l'onglet est visible ; toutes les 3 s pendant un combat ou un mini-jeu à plusieurs ; aucune quand l'onglet est caché ; relecture immédiate au retour sur l'onglet et après sa propre action. |
| « Mot de passe oublié » demandé pour un autre | Décision de l'utilisateur : une demande expire après une semaine, et le joueur est averti quand il utilise le site avec une session ouverte (pas de notification hors du site). Migration 0005 : fonction interne `reset_request_valid` (moins de 7 jours) ; `list_password_reset_requests` et `set_temporary_password` ignorent ou refusent une demande plus ancienne ; `current_account` renvoie `passwordResetRequestedAt` (date d'une demande encore valable, sinon `null`) ; `cancel_password_reset(p_token)` permet au joueur d'annuler une demande qu'il n'a pas faite. Testée sur PGlite : 90 contrôles sur 90. |
| Fiche de personnage : premier Pokémon | Le joueur le choisit seul dans la liste de départ ; le meneur voit le choix après coup. |
| Création : scénario et niveau de départ | Le meneur fixe le scénario de sa table (prologue 2 = niveau 1, prologue 1 = niveau 2, campagne = niveau 5) ; un personnage créé en la rejoignant prend le niveau correspondant (questionnaire 46). |
| Création : région du Pokémon | Simple origine, notée sur la fiche, sans effet sur la forme. |
| Création : âge et taille | Texte libre, sans contrôle (« environ 12 ans » accepté). |
| 7e Pokémon hors capture (échange, œuf, don) | Comme la capture : la Ball reste fermée jusqu'à sa numérisation vers le PC ou le Centre Ranger avec le Capstick. |
| Capacité apprise en montant de niveau | Ajoutée en réserve, parmi les capacités apprenables ; le joueur l'équipe plus tard, hors combat (questionnaire 47). |
| Changer une capacité hors combat | Le joueur seul, sans accord du meneur ; inscrit au journal. |
| Pokémon envoyé en début de combat | Pris par surprise : le n° 1 de l'équipe. Sinon le joueur choisit, avec le n° 1 sélectionné par défaut et une case « Ne plus demander » ; cette case se décoche dans la liste des Pokémon de l'équipe, où l'ordre se change aussi. |
| Objet tenu : d'un Pokémon à un autre | Directement, hors combat, sans repasser par le sac. |
| Import des capacités : état (25/12/2026) | Selon la session de code, non commité : `scripts/import_capacites.py` réécrit (règles dans son en-tête), `capacites.json` au format { moves, learnsets }, blocs { pokemon, ids, row, moves } ; 607 capacités, 164 blocs pour 251 Pokémon ; nouveau groupe « Sans niveau dans le classeur (CT, évolution…) » dans « Combat (essai) ». 416 tests réussis et 2 en attente, 25 tests de migrations, build et budget bons. Décisions appliquées : Saquedeneu et Bouldeneu de ville, Charbi et Wagomine (Mothracite absent du Pokédex), 9 formes de Motisma de Uneon, portion « Rien » écartée, bloc « evoli & evolitions ». |
| Import des capacités : hypothèses (validées le 26/12, voir ligne « questionnaire 60 ») | H1 : évolutions et formes citées en colonne A apprennent les capacités du bloc. H2 : un nom qui désigne plusieurs entrées ne vaut que pour celles dont le bloc écrit le talent (17 Pokémon perdent un bloc reçu à tort). H3 : le bloc au nom d'un Pokémon passe avant celui de sa famille (« evoli & evolitions » ne sert donc à personne). H4 : « Rien » en A4386 (Triplattaque, niveau 61) = Motisma de base. H5 : lecture des lignes « <-- », « jour »/« nuit » et colonne B ; Méga et Gigamax suivent leur Pokémon d'origine. H6 : capacités sans niveau en groupe à part. Question ouverte : les 26 Méga et Gigamax sans bloc suivent-elles leur Pokémon d'origine ? |
| Import des capacités : remarques sur le tableur | Écarts entre « evoli & evolitions » et les blocs propres (Aquali, Pyroli, Mentali, Évoli de jour et de nuit) ; restrictions avec « ? » (lignes 5273 et 5394) ; nom répété sans « <-- » (lignes 4188 et 4189) ; second bloc « Kidgourou » (ligne 5001) inutilisé. |
| Import des capacités : décisions de l'utilisateur (25/12/2026) | Évoli corrigé dans le tableur : le bloc « evoli & evolitions » et les blocs propres disent la même chose (H3 sans conséquence). H2 confirmée : les 17 formes sans bloc recevront plus tard leur liste dans le tableur. Méga et Gigamax : changements de forme en combat, sans liste propre ; en combat, elles prennent les capacités du Pokémon d'origine (table `battleForms` de `capacites.json` ; 321 sur 345 trouvés, les 24 autres listés dans le rapport). Kidgourou : blocs « m » (ligne 4973) et « f » (ligne 5001) pour un seul identifiant U115-1, champ `sex` sur le bloc, liste « Sexe » dans « Combat (essai) ». « tous sauf nuit » compris. Selon la session de code : 165 blocs pour 233 Pokémon, 418 tests réussis et 2 en attente, rien de commité. |
| Expertise du dresseur : départ | Palier Débutant à la création ; un meneur de la table le change quand il veut, sans étape de validation (décision du 26/12, remplace le questionnaire 48). |
| Expertise du dresseur : passage | Le site suggère au meneur de faire passer un palier, sans s'imposer ; le meneur décide. |
| Pokémon sans liste de capacités | En V1, comme les autres Pokémon sans bloc : aucune capacité proposée (message actuel). Une génération (S27) sera étudiée plus tard. |
| Méga et Gigamax sans Pokémon d'origine trouvé (24) : règle | Une Méga ou une Gigamax garde les capacités de l'individu qui se transforme, quelle que soit sa forme d'origine ; la correspondance ne sert qu'à l'affichage par défaut (décision de l'utilisateur, 25/12/2026). |
| Méga et Gigamax : correspondances validées | Méga-Gardevoir fusionnés de lumière et de ténèbres → Gardevoir fusionnés [UF282] ; Méga-Muciole → Muciole de jour et de nuit ; Méga-Lumivole → Lumivole de jour et de nuit ; Tomberro Gigamax → Tomberro de jour et de nuit ; Méga-Jirachi → Jirachi de rêve et cauchemardesque ; Méga-Xatu → Xatu mâle et femelle ; Méga-Mistigrix → Mistigrix [U678], forme femelle ou mâle selon le sexe du Pokémon ; Scalpereur Gigamax → les deux Scalpereur pour l'instant (illustration prévue pour le brave ; une autre pour le lâche sera peut-être à trouver) ; Dialga Gigamax → Dialga fatigué [U483] et Dialga officiel ; Palkia Gigamax → Palkia fatigué [U484] et Palkia officiel ; Méga-Giratina → Giratina entre-monde [U487] et Giratina officiel ; Méga-Zygarde → Zygarde 90% [U718-90] et Zygarde officiel ; Méga-Arceus et Arceus Gigamax → Arceus officiel [0493] ; Shifours Griffe du Tigre et Poing du Dragon Gigamax → leur style ; formes en paire → chacun des deux Pokémon (Latias et Latios, Apireine et Apisoldat, Météno et Comèterreur, Pomdrapi et Pomdramour, Zacian et Zamazenta, Sylveroy et Blizzespectre). |
| Arceus officiel : illustrations | Nouvelle illustration principale : https://drive.google.com/file/d/1M0uU0kwRI9E6Lmx156pZhEYjgUFGn8QV ; chromatique : https://drive.google.com/file/d/1OOUegKDj4gxCl0Eh69sKBZmMwr1vZQLk. Les précédentes deviennent une forme alternative nommée « Arceus Normal » (d'abord « officiel », renommée par la session de code) (normale et chromatique). Plus tard, avec l'outil de recoloration (S32) : proposer les formes de chaque type d'Arceus à partir de ces illustrations, la partie jaune changeant de couleur selon le type (et son équivalent sur la chromatique). |
| Bouton du journal | À droite du bouton de la boîte à propositions. |
| Brique 1 : publication | Commit 66cffc3 poussé par la session de code avec l'accord de l'utilisateur (25/12/2026) : Brique 1, import des capacités, Méga et Gigamax, Arceus, bouton du journal. Sans les secrets GitHub, le site publié reste en mode local (stockage du navigateur) ; après leur ajout, relancer la publication (Actions → « Publication GitHub Pages » → Run workflow). |
| Fuite face à un sauvage | Le meneur décide ; le site lui montre, sans s'imposer, le résultat de la formule des jeux officiels (Vitesse, nombre d'essais) (questionnaire 49). |
| Combat contre un dresseur PNJ : abandon | Possible si le meneur l'accepte ; il peut faire perdre des PtdR. |
| Duels entre personnages joueurs | Possibles, avec enjeu : PtdR gagnés et perdus comme un combat normal. |
| Carte de zone : déplacements | Chaque joueur déplace librement son personnage ; le meneur peut regrouper ou téléporter (questionnaire 50). |
| Pokémon suiveur | Choisi par le joueur, comme dans Pokémon Let's Go ; pas en V1, à voir plus tard. |
| Cartes de zone : premier dessin | Claude génère un brouillon de carte par zone à partir des lieux du Scénario ; l'utilisateur corrige avec l'éditeur (S18). |
| Cartes de zone : sprites | Principalement ceux de Platine, complétés par des sprites d'autres jeux et fan-games Pokémon pour la variété ; le site n'enregistre pas les images, seulement leur adresse (URL). |
| Musique : synchronisation | Le même morceau au même moment pour toute la table, sauf pour les joueurs qui ont coché « musique individuelle » (questionnaire 51). |
| Traduction anglaise (EN) | Écrite par Claude seul, sans relecture. |
| FR-CA : noms anglais | Les personnages des jeux officiels prennent leur nom anglais ; ceux de Uneon gardent le leur. |
| Effets sonores | Générés par le navigateur (Web Audio API), sans fichier, dans un style rétro qui ressemble plutôt aux sons des jeux Pokémon, sans en copier les enregistrements (décision de l'utilisateur, 25/12/2026). |
| Disposition personnalisée | Gardée par compte et par taille d'écran : une disposition pour ordinateur, une pour téléphone (questionnaire 52). |
| Animations et son : réglages | Curseurs pour l'intensité des animations (étoiles des chromatiques comprises) et pour le son ; le réglage « réduire les animations » de l'appareil est respecté d'office. |
| Affichage sur téléphone | Maquette D validée dans son idée générale (25/12/2026), décrite au §10 avec son image (`docs/maquettes/telephone-maquette-D.png`) : barre d'outils en haut, carte seule hors combat, carte réduite au personnage et zone de combat dessous en combat, bouton 📱 en bas à droite qui ouvre le Smartphone par-dessus avec une fenêtre transparente pour scanner. Les maquettes A, B et C sont écartées. |
| Un compte par onglet | Selon la session de code (codé, non commité) : chaque onglet garde le compte avec lequel il s'est connecté ; un onglet dupliqué garde celui de l'onglet d'origine (jeton dans `sessionStorage`) ; un nouvel onglet prend le compte de l'onglet utilisé en dernier (jeton partagé dans `localStorage`, réécrit au retour du focus) ; un onglet déconnecté le reste au rechargement ; une déconnexion n'efface le jeton partagé que s'il était celui de l'onglet. Une déconnexion ne ferme plus la session des autres onglets (demande de l'utilisateur) : l'onglet demande aux autres (BroadcastChannel « pokemon-uneon:sessions », 200 ms au plus) s'ils l'utilisent encore ; si oui, il oublie seulement son jeton, et le dernier onglet qui se déconnecte ferme la session dans la base. Un onglet fermé sans déconnexion laisse sa session ouverte (365 jours) ; sans BroadcastChannel, la première déconnexion ferme la session. Le mode local garde une session commune. |
| Pokémon visibles : renouvellement | Retirés à chaque jour de jeu ; Miel ou Doux Parfum hors combat en ajoute un (questionnaire 53). |
| Hautes herbes : déclenchement | Chaque zone a un passage obligé : hautes herbes ou Pokémon visible. La première entrée d'un joueur dans les hautes herbes d'une zone déclenche un combat (remis à zéro quand il sort de la zone puis revient) ; ensuite, il clique sur un bouton emoji « hautes herbes » pour chercher un Pokémon. |
| Pokémon visible : plusieurs joueurs | Tous les joueurs peuvent rejoindre le combat, dans la même section que ce Pokémon visible. |
| Pokémon sauvage après une fuite | Il reste visible, avec ses PV et sa chromaticité. |
| Création de Pokémon | Meneurs et joueurs peuvent créer un Pokémon ; un meneur l'ajoute ensuite au jeu de sa table (questionnaire 54). |
| Pokédex : mode édition | Une modification d'espèce vaut pour les tables du meneur qui la fait ; un bouton permet de la proposer dans la boîte à propositions, pour tout le site. |
| Pokédex du joueur : spoilers | Tout est visible, sauf les Pokémon du mode spoiler « cachés » : les Méga et Gigamax se découvrent quand le jeu permet de les obtenir, et d'autres Pokémon (Métamorph de Uneon…) quand on les rencontre. À faire dès maintenant : les joueurs n'ont accès qu'aux choix « cachés » et « silhouette » (vignettes) du mode spoiler, pas à « visibles » ; les meneurs gardent les trois choix, « visibles » compris (confirmé par l'utilisateur). |
| Bouton du mode spoiler | Remplacé le 26/12 : le mode « cachés » s'appelle désormais « Emoji ». Le bouton n'a plus d'état actif ou grisé : il montre l'emoji du mode courant, 🐭 pour « Emoji » ; si le joueur a la phobie des rongeurs : 🐶, sinon (phobie des chiens aussi) 🐱, sinon 🐦, et ainsi de suite (premier animal de la liste sans phobie cochée), 🖼️ pour « Vignettes », 👀 pour « Affichés » (ce dernier reste réservé aux meneurs). |
| Pokédex personnalisé | Il appartient à la table : le meneur choisit les espèces présentes dans le jeu de sa table. |
| Administrateur en V1 | Tout meneur (meneur d'au moins une table) a les droits d'administrateur ; pas de rôle à part ni d'écran d'attribution (questionnaire 55). |
| Signalements : actions | Masquer le contenu signalé, renommer le compte ; pas de suspension de compte en V1. |
| Proposition de modification d'espèce | Acceptée dans la boîte à propositions par un bouton « Appliquer », qui applique la modification à tout le site. |
| Ordre de la suite (questionnaire 56) | Fiche de personnage, slice 1 (capture), Smartphone, puis le combat complet (slice 2 : combat à plusieurs, sauvegarde des tours, drops, réputation, montée de niveau). |
| Secrets GitHub : ajoutés | L'utilisateur a ajouté les deux secrets et relancé la publication (26/12/2026) ; vérifié par la session Doc : le code publié contient l'adresse de la base Uneon. |
| Publication des petits changements | La session de code publie (commit et push) dès que ses contrôles passent, sans recette préalable de l'utilisateur (accord donné au questionnaire 56). |
| Coque du Smartphone | Choisie par personnage, à la création, et modifiable ensuite (questionnaire 57). |
| Fiches de PNJ | Fiche complète, comme un personnage de joueur. |
| Badges : remise | Automatique après une victoire d'arène ; le meneur peut aussi en donner ou en retirer. |
| Journal de partie : joueurs | Tout le journal de la table, sauf ce qui est réservé au meneur ; filtres à choix multiples par auteur (de qui afficher les informations) et par type d'information. |
| Notifications | Dans le site seulement : pastille sur le bouton 📱 et message dans le Smartphone ; pas de notification du navigateur hors du site (questionnaire 58). |
| Personnage d'un joueur absent | Le meneur choisit : il reste sur place, le meneur le joue (ou le passe en Auto), ou il suit le groupe sans combattre. |
| Site installable sur téléphone | Plus tard ; simple site web pour l'instant. |
| Sauvegarde hebdomadaire | Faite par l'utilisateur, avec un guide pas à pas (`pg_dump` et l'adresse de connexion du tableau de bord), fichier gardé hors du dépôt (questionnaire 59). |
| Mise en veille de Supabase | Acceptée : pas d'appel automatique pour garder la base éveillée ; réveil depuis le tableau de bord. |
| Essai de restauration | Bientôt, avant que de vrais joueurs utilisent le site, sur un second projet Supabase de test. |
| Méga, Gigamax et Arceus : état du code | Selon la session de code ; commité et poussé dans 66cffc3 : `battleForms` donne pour chaque Méga ou Gigamax une liste de Pokémon d'origine (le premier par défaut, identifiants officiels admis) ; les 24 correspondances validées sont dans `BATTLE_FORM_ORIGINS` (`scripts/import_capacites.py`), les autres trouvées par le nom : les 345 formes ont une origine. « Combat (essai) » propose une liste « Pokémon d'origine » quand il y en a plusieurs. Arceus officiel : illustrations du Drive dans `OWN_ARTWORKS` (`src/data/pokemonData.ts`), celles de Poképédia devenues la forme « Arceus Normal ». Bouton du journal à droite de la boîte à propositions sur toutes les pages (`SiteControls`). 421 tests réussis et 2 en attente. |
| Écrans de compte : changements de l'utilisateur (25/12/2026) | Écran de connexion : la phrase « Le mot de passe est facultatif… » est retirée ; le lien « Mot de passe oublié » n'apparaît que si le pseudonyme tapé existe. Un seul bouton 🪪 « Mon compte » (🔐 retiré) ouvre une fenêtre devant la page : modifier le mot de passe, modifier le pseudonyme, exporter, supprimer le compte ; fermée par un clic dehors, Échap ou ✕. Panneau « Mots de passe oubliés » en bas de « Mes tables ». En fenêtre étroite, une carte de table passe sur plusieurs lignes. Codé par la session de code, non commité. |
| Export : format version 2 | JSON et `.xlsx` contiennent les mêmes données ; ajouts : `compte.motDePasseTemporaire`, `compte.motDePasseOublieLe`, `tables[].capstickObtenu`, `reglages.nomCouleur` ; le `.xlsx` ajoute version, date ISO et un onglet « Personnages » vide. Validé le 26/12 : « tout » = tout ce qui concerne son compte, sans les autres membres des tables ni les codes d'invitation (décision antérieure gardée). |
| Comptes d'essai Supabase Auth | Gardés, bien qu'inutiles après la 0005. |
| Écran de connexion (Brique 1) | Celui qui existe déjà sur le site, avec en plus un texte cliquable « Mot de passe oublié ». |
| Durée de connexion | Toujours connecté sur un appareil, jusqu'à « Se déconnecter » : reconnexion automatique, probablement par un cookie ou un jeton gardé dans le navigateur. La migration 0005 prévoit des sessions de 30 jours : à prolonger à chaque visite, ou à rendre sans fin. |
| Changement de pseudonyme | Le joueur peut changer son pseudonyme s'il est libre ; l'ancien redevient disponible. L'historique (journal, propositions, commentaires) affiche partout le pseudonyme actuel. |
| Règles du pseudonyme | Libre (n'importe quel texte visible, sans caractère invisible, unique sans tenir compte des majuscules). Un meneur peut renommer un joueur de sa table dont le pseudonyme est inapproprié ; le joueur peut de toute façon se renommer à tout moment. |
| Règles du mot de passe | Aucune contrainte : un mot de passe vide est accepté (le pseudonyme suffit alors pour se connecter). |
| Réglages gardés dans le navigateur | À la première connexion avec le nouveau compte, ils sont copiés dans le compte s'il n'en a pas encore (couleur, thème, phobies, captures…). |
| Ordre de la suite (questionnaire 9) | Brique 1, fiche de personnage, puis la slice 1 (capture). |
| Fiche de personnage : modifications | Après la création, le joueur modifie son apparence et ses textes ; le meneur peut tout modifier, chiffres compris. |
| Nombre de personnages | Un joueur peut avoir plusieurs personnages, y compris dans une même table ; il choisit celui qui est actif à chaque partie. Chaque personnage peut être inscrit dans une ou plusieurs tables, avec ses propres équipe, sac et PtdR, communs à toutes ses tables (règle du 24/12/2026, confirmée). |
| Capture : lancer | C'est le joueur qui choisit la Ball et la lance ; le meneur voit le résultat. |
| Capture : équipe pleine | Règle du document : au-delà de 6 Pokémon, la Ball reste fermée tant qu'elle n'est pas numérisée vers le PC ou le Centre Ranger avec le Capstick. |
| Dés : affichage | Les jets faits par les règles (capture, précision, dégâts…) restent internes : personne ne les voit, ni joueur ni meneur ; on ne voit que leurs conséquences. Exception : les boutons de dés de la fiche de personnage (dé à N faces, d100, d1000) sont gardés et leurs résultats sont visibles ; une animation de lancer de dé viendra en V2. |
| Capture ratée | La Ball est perdue, sauf avec le talent « Ramasse Ball » ; ensuite le meneur décide si le sauvage fuit ou si le combat continue. (Réponse déjà donnée par l'utilisateur, absente jusqu'ici de ce document.) |
| Balls : inventaire | Les Balls sont décomptées de l'inventaire du personnage : impossible de lancer une Ball qu'on n'a pas, et elle est retirée au lancer. |
| Surnom | Proposé à la capture, prérempli avec le seul nom de l'espèce (sans précision comme « de mer » ou « de jour ») ; modifiable ensuite depuis la fiche du Pokémon. Un surnom resté égal au nom de l'espèce suit l'évolution. |
| Animation de capture | Comme dans les jeux : la Ball tombe et tremble de 1 à 3 fois selon la marge du jet, puis se ferme ou s'ouvre. |
| Création d'un personnage : blocage | Chaque nouveau personnage bloque l'accès au reste tant que sa fiche n'est pas complète, y compris quand le joueur en a déjà d'autres. |
| Jour de jeu | Le meneur l'avance ; le site le propose seulement, sans s'imposer (comme pour l'horloge, voir « Déroulement et horloge »). Centre Ranger, statuts, œufs et baies suivent ce jour. |
| Plusieurs personnages : partage | Rien n'est partagé entre les personnages d'un même joueur (PC, sac, PtdR) ; tout joueur peut échanger Pokémon et objets avec tout joueur de sa table. |
| Évolution : déclenchement | Le meneur la déclenche ; le site la suggère sans s'imposer (lumière du Capstick). |
| Montée de niveau (bouton) | Le joueur et le meneur y ont droit ; le journal garde la trace de chaque montée. |
| Talent d'un Pokémon sauvage | Fixé par le meneur ; à défaut, tiré au hasard (confirmé) parmi les talents de l'espèce. |
| Pokémon capturé : état | Il garde ses PV et son statut ; son objet tenu va dans le sac du dresseur. |
| Suppression d'un personnage | Le joueur choisit, après confirmation : retirer le personnage d'une seule table (il reste dans les autres), ou le supprimer partout. La suppression est définitive : ses Pokémon et objets disparaissent. |
| Personnage actif | Le joueur peut changer de personnage actif à tout moment, sauf pendant un combat ou un mini-jeu. |
| PtdR après un combat | Le site propose un montant de gain (victoire) ou de perte (défaite) ; le meneur le valide ou le modifie. |
| Équipe entièrement K.O. | Le site signale la défaite ; le meneur choisit la suite (sauvetage, retour au Centre, scène…). |
| Sac | Aucune limite de quantité. |
| Jouer sans meneur | Non en V1 : sans meneur connecté, pas de capture, de combat ni d'achat ; la fiche, le Pokédex et le Smartphone restent consultables. Un meneur compte comme connecté s'il a été actif sur le site depuis moins d'une heure, et dès sa connexion (01/01/2027). Le joueur garde l'ordre de l'équipe et du PC, les surnoms, les textes de la fiche et les dés ; un PNJ et un meneur ne sont pas concernés. Précision du 31/12 : rien d'autre non plus en V1, ni publication, ni commentaire, ni échange. Plus tard : voir si l'on permet d'agir dans les zones déjà visitées seulement, sans déclencher de nouveau point du scénario. |
| Fiche d'un personnage commun à plusieurs tables | Tout meneur de l'une de ses tables peut la modifier ; chaque modification est notée dans le journal avec sa table d'origine. Un retour à un point de restauration remet aussi la fiche, l'équipe, le PC et les PtdR des personnages de la table (27/12/2026), ce qui les change aussi dans leurs autres tables. |
| Points de restauration : création | Automatique, pour les actions importantes : avant chaque combat et après chaque capture (réussie ou ratée) ; avant chaque évolution ; achats, ventes, échanges entre joueurs et kit de départ ; création, retrait ou suppression d'un personnage, dépôt au PC ou au Centre Ranger, changement de zone. Pas pour l'avance du temps (jour ou heure). |
| Points de restauration : conservation et retour | Les 50 derniers par table ; les plus anciens sont effacés. Tout meneur de la table peut revenir à un point, après confirmation ; le retour est noté dans le journal. Pas de point créé à la main : seulement les points automatiques. |
| Illustration de personnage (fichier local) | Gardée dans la base (pas Supabase Storage, questionnaire 66), en WebP de 512 px ; exception à la règle « images sur Google Drive », limitée aux illustrations de personnage. |
| PNJ « Auto » en combat | Le site propose une capacité, et le meneur la valide d'un clic. |
| Modifications simultanées | En cas de conflit entre un meneur et un joueur sur la même donnée, la version du meneur est gardée ; l'autre personne voit la valeur retenue. Entre deux personnes de même rôle, la dernière modification est gardée. |
| Deux Balls sur le même sauvage au même tour | Le site signale le conflit au meneur, qui décide qui le capture. Remplacé le 27/12 (décisions transmises par Code) : chacun peut demander à lancer ; le meneur choisit l'ordre ; une Ball ne quitte le sac que si elle est lancée ; capture ratée, on continue dans l'ordre ; capture réussie, les autres gardent leur Ball et rejouent leur tour. |
| Supprimer mon compte | Dès la Brique 1, avec confirmation : supprime le compte, ses personnages et ses réglages. Ses messages (journal, propositions, commentaires) restent, signés « Compte supprimé ». |
| Comptes inactifs | Jamais supprimés automatiquement. |
| Export de ses données | En un clic, depuis ses réglages : personnages, Pokémon et réglages, en JSON ou en `.xlsx` au choix. L'export de table du meneur propose les mêmes deux formats. |
| Table dont le créateur supprime son compte | Elle passe d'office au plus ancien autre meneur de la table, qui en devient le créateur. S'il n'y en a aucun, elle rejoint la liste des « parties sans meneur », visible de tout meneur du site (meneur d'au moins une table), qui peut la reprendre et en devient le créateur ; en attendant, ses joueurs restent membres et la table est figée. |
| Champions : équipes | L'« équipe » d'arène sert au combat du badge ; la « vraie équipe » sert aux revanches et au combat final, avec Téracristallisation libre. |
| Boss : niveaux | Pokémon au niveau indiqué pour l'équipe, le dernier (« Ace ») à +2 ; la « vraie équipe » autour du niveau 90. Le meneur peut changer le niveau de chaque Pokémon quand il est envoyé. |
| Roy, Drago, Éole, Carolina | Selon la table, les champions sont Éole et Roy, ou Drago et Carolina : le meneur choisit au moment de les présenter aux joueurs. |
| Rivaux : niveaux | Niveau du champion de la ville où a lieu le combat (V2 : 11, V3 : 22…) ; Athéna au niveau 90, Loupblanc au niveau 85. |
| Tables de rencontre de `Pokemon_idees.txt` | Contrôle seulement : le tableur reste la source. Comparaison du 25/12/2026 (Bourg Saint Fines-Herbes, seule zone avec des plages dans le fichier) : le tableur ne contredit rien, il ajoute. Dés plus grands (hautes herbes d150 → d185 de jour et d170 de nuit ; visibles d125 → d151 ; eau d10 → d12) ; Pokémon en plus : Packdeux, Mairecotte, Combassecour (hautes herbes), Petiaupe (hautes herbes de jour), Pikachu, Cocombattant, Combassecour (visibles de jour), Mairecotte, Grêlotte (visibles de nuit), Ponyta de rivière et Magicarpe de rivière mâle et femelle (eau). |
| Listes « Empruntable » | `Pokemon_idees.txt` (lignes 3 099 à 3 102) et `team-loans.json` (`a_coder.pdf`) comparées le 25/12/2026 : mêmes Pokémon à chaque rang (183, 190, 166 et 30) ; seuls les numéros diffèrent (Trépa 077+1 au lieu de 078, Altaria 333 au lieu de 334, Reptincel 006 au lieu de 005…). Rien à trancher ; un écart futur serait soumis à l'utilisateur. |
| Capacités à force variable | Formules officielles des jeux pour les capacités dont le tableur écrit « dépend », « selon masse », « OHKO »…, sauf quand le tableur donne sa propre formule, qui gagne (par exemple « 150×(PV actuels / PV max) »). |
| Capacités OHKO (Abîme, Guillotine, Glaciation) | Comme dans les jeux : précision 30 + (niveau du lanceur − niveau de la cible) ; échec si la cible a un niveau plus élevé ; K.O. si elle touche. |
| Blocs de capacités sans Pokémon | Rattachés : « Saqueneu de ville » à Saquedeneu de ville ; « evoli & evolitions » à Évoli et à toutes ses évolutions ; le bloc sans nom de la ligne 3 231 à Charbi, Wagomine et Mothracite (ses lignes de tête). Section « Motisma » (ligne 4 322 ; l’import lisait à tort « Jeu vidéo » comme nom du bloc) : capacités de toutes les formes de Motisma de Uneon ; la colonne A dit pour quelle forme vaut chaque ligne (vide = toutes ; un type = cette forme ; « Normal, Feu » = ces deux ; « Tous sauf Spectre » = toutes sauf celle-là). « Jeu vidéo », en A4323, nomme seulement le talent de Motisma de Uneon : la ligne de Frotte-Frimousse vaut pour toutes les formes. La portion « Rien » (ligne 4 422) servait seulement à coller les niveaux d'apprentissage dans « Protagonistes » : ignorée. |
| Fantominus, Spectrum, Ectoplasma : formes | Automatique : quand il reçoit une attaque Feu, Glace ou Électrique, il prend la forme enflammée, glacée ou électrifiée (types et statistiques de cette forme), Méga et Gigamax compris. Il change de nouveau s'il reçoit une attaque d'un autre de ces types, et redevient normal (Spectre/Psy) à la fin du combat, et a fortiori au soin (lecture de la réponse « les trois propositions »). |
| Brique 1 : recette | Claude teste d'abord (tests automatiques et essai dans un navigateur automatisé avec les comptes d'essai), puis l'utilisateur teste en local avec la vraie base ; le push n'a lieu qu'après son accord. |
| Brique 1 : comptes d'essai | Deux nouveaux comptes avec la connexion par pseudonyme, « Claude meneur » et « Claude joueur » ; leurs mots de passe sont gardés hors du dépôt. |
| Méga-évolution et Téracristallisation : durée | Jusqu'à ce que le personnage ne soit plus en combat, même si l'heure change (01/01/2027). Elles continuent aussi après un K.O. suivi d'un Rappel (remplace l'arrêt au K.O.). |
| Types ou statistiques modifiés par une capacité : durée | Jusqu'à la sortie du combat, et non du terrain (01/01/2027). Les crans (Danse Lames, Rugissement…) retombent à 0 à la sortie du terrain, pour la V1. Une Méga-évolution remplace les types, même changés par une capacité, mais garde les améliorations de statistiques (un cran +1 en Attaque reste +1). |
| Méga-évolution : condition | Le Bracelet Téra-Méga suffit : tout Pokémon qui a une Méga dans le Pokédex peut Méga-évoluer, sans Méga-Gemme. |
| Méga en paire (Méga-Carmadura et Méga-Malvalame) | Chaque Méga de la paire peut utiliser les capacités de l'autre, et a le STAB sur les types de l'autre. |
| Tapatoès et Pygargne : type de pierre | Le type gagné (Plante, Feu ou Eau) dure tant que le Pokémon tient la pierre comme objet. |
| Fusions de Charbambin | Le partenaire disparaît : les deux deviennent un seul Pokémon. Seul le meneur peut défaire une fusion ; le site garde donc en réserve, sans l'afficher, les données du partenaire pour le rendre tel qu'il était. Les deux Pokémon peuvent appartenir à deux joueurs : ils doivent s'accorder sur celui qui hérite du Pokémon fusionné. |
| Objets d'évolution | Consommés quand le Pokémon évolue : retirés du sac ou de l'objet tenu (pierres, Armure enflammée, Gants glacés anciens…). |
| Effets des capacités | Fonctions générales codées avec des paramètres (par exemple une fonction « chance de brûlure » appelée avec 10 % ou 20 %) ; chaque capacité, par son nom, renvoie à la fonction ou à l'enchaînement de fonctions qui lui correspond. |
| Talents | Tous codés, un par un. Spécification : les textes de l'onglet 💻PC de `Protagonistes.xlsx`, sauf les différences avec les jeux tranchées au questionnaire 140 (27/12, ligne de l'annexe I.7). |
| Objets tenus | Pour commencer, seuls les objets des colonnes A à I de l'onglet 🎁Objets du tableur sont codés. |
| Multiplicateur « Bonus » | Gardé pour le meneur comme correction manuelle, en plus des effets automatiques. |
| Ordre de la suite (questionnaire 28) | Après la slice 1 (capture) : le Smartphone. |
| Smartphone : ordre des applications | Pokédex, mémo, dés, contacts, horloge, emploi du temps, scanner, carte, réseaux sociaux et appareil photo, puis PC et Centre Ranger (avec l'application Contact Centre Ranger). Pas d'applications Lumière ni Générateur de nombre de 1 à N (questionnaire 33). |
| Smartphone : mémo | Strictement privé : ni les autres joueurs ni le meneur ne le lisent. |
| Smartphone : nouveaux contacts | Le meneur peut donner le contact d'un PNJ, et le joueur peut le demander (le meneur accepte ou refuse). |
| Smartphone : horloge | Heure et jour du jeu de la table, avec la saison. |
| Smartphone : Internet | Seulement des tutoriels générés par le site ; les informations de ville et d'actualité sont données par le meneur à l'oral, sans fonctionnalité dédiée. |
| Smartphone : affichage | Fenêtre à droite par défaut ; un bouton la change en fenêtre flottante déplaçable. |
| Smartphone : réseaux sociaux | Les publications des PNJ (podcast, camarades, propositions de combat ou d'échange) sont écrites par le meneur ; le site lui en propose des générées, qu'il publie, modifie ou écarte. |
| Smartphone : apparitions massives | Chaque jour de jeu, le site tire au sort une espèce et une zone ; le meneur valide ou change avant la notification. |
| Emploi du temps : prochaine partie | Le meneur choisit un créneau commun : la date est annoncée à la table et ajoutée à l'export `.ics`. |
| Carte de la région : positions | Toute la table voit les logos de ses personnages ; les PNJ ne s'affichent que si l'on coche une case. |
| Appareil photo : V1 | Une fiche de photo seulement (lieu, Pokémon cadrés, critères du barème), sans image ; une image du terrain sera étudiée plus tard. |
| Boutique : achats et ventes | Le joueur achète et vend seul, sans accord du meneur (un meneur doit seulement être connecté) ; le meneur peut revenir en arrière. |
| Boutique : annulation par le joueur | Possible tant qu'il est dans le magasin ; ensuite, seul le meneur peut annuler. |
| Boutique : stock | Illimité. |
| Atelier : fabrication | Immédiate, par le joueur, s'il choisit de fabriquer (ingrédients dans le sac, au bon endroit) ; inscrite au journal. |
| Plantation : récolte | N'importe quel personnage, de n'importe quel groupe. |
| Plantation : pousse | Chaque table voit l'avancement d'un arbre selon son propre jour de jeu. |
| Camping : décision | Un joueur avec une Tente propose, le meneur valide. Le joueur ne joue plus (sauf le mini-jeu de cuisine) jusqu'à ce que le meneur avance l'horloge à la fin du camping ; les autres joueurs continuent d'agir. |
| Échanges entre joueurs : lieu | Même zone pour un Pokémon de l'équipe et pour un objet ; n'importe où pour un Pokémon du PC ou du Centre Ranger. |
| Vol entre joueurs | Le voleur choisit l'objet, le meneur valide ; la victime est avertie. |
| Quêtes secondaires | Celles du Scénario sont préremplies ; le meneur peut en créer d'autres. Le site suit leur état et leur récompense. |
| PNJ qui rejoint l'équipe | Par défaut, joué par un joueur sans fiche de personnage ; un meneur peut le prendre et le passer en PNJ Auto. |
| Minage : fréquence | Une fois par jour de jeu et par personnage. |
| Fossile : « mal ressuscité » | Tirage caché au retrait du Pokémon, pas au dépôt. |
| Concours : note des juges | Performance calculée par le site, costume noté par le meneur seul (questionnaire 125) ; le meneur peut la changer avant de valider. |
| Concours : costume en V1 | Accessoires de la base posés en calques sur l'illustration ; dessin libre et import d'image plus tard. |
| Quiz : plafond | 10 questions rémunérées par jour de jeu pour toute la table. |
| Quiz : lieu | Dans un lieu précis du jeu, défini par le Scénario. |
| Centre Ranger : missions | En plus de la montée de niveau, elles rapportent des PtdR et parfois un objet, à récupérer depuis le PC ou avec le Capstick (au bon niveau d'amélioration). |
| Football : camps | Les joueurs choisissent leur camp ; un camp sans joueur est confié d'office au meneur, qui peut appuyer sur un bouton « Auto ». |
| Team des Teams : emprunts | Le Pokémon emprunté au Repère φ2 est rendu quand le joueur le décide ; emprunts simultanés sans limite ; le meneur peut demander de rendre chaque Pokémon. |
| Team des Teams : adhésion | Par personnage : dans une même table, certains peuvent en être et d'autres non. |
| Métamorph de Uneon : Pokémon d'un dresseur parasité | Volé jusqu'à ce que le Métamorph soit K.O. ou que son dresseur demande de relâcher le Pokémon ; le Pokémon libéré se propose alors à son dresseur d'origine s'ils sont dans la même zone. |
| Braquage du musée : camps | Chaque personnage choisit son camp (braquer ou protéger) ; les deux camps jouent la même scène l'un contre l'autre. |
| Vol vers une zone visitée : qui voyage | Ceux qui le veulent et qui ont un Pokémon Volant ; le meneur peut aussi accepter ceux qui n'en ont pas. En V1, toute la table voyage ensemble (31/12) ; se séparer viendra plus tard, avec l'accord du meneur. |
| Plongée : trésors | Une série de trésors par jour de jeu et par joueur. |
| Forêt Donjon Mystère : à plusieurs | Toute la table joue ensemble dans le même donjon, chaque joueur avec son Pokémon de plus haut niveau. |
| Combat final : protagoniste | La table choisit le personnage qui mène Arceus ; les autres prêtent leurs Pokémon. |
| Enquête : écriture | L'enquête du Scénario est préremplie ; le meneur peut la modifier ou en créer d'autres avec un éditeur. |
| Film : après la projection | Gardé, revisionnable par la table et publiable sur le réseau social du jeu (PtdR). |
| Tower Defense : à plusieurs | Coopératif : même carte et mêmes vagues ; chacun pose ses Pokémon et a sa propre réputation spectrale. |
| Théâtre : scènes | Le site propose des scènes, avec une entrée libre au-dessus pour écrire la sienne. |
| Gestion d'arène : Champions | Un seul Champion par arène (Bourgade Âge-Lointain, Hameau de lait), choisi par la table (après la V1). |
| Gestion d'arène : défis | Des dresseurs PNJ et des joueurs d'autres tables peuvent venir défier le Champion. |
| Mode Nuzlocke : activation | Par personnage. |
| Cartes : ventes entre joueurs | En PtdR ou en jetons du Casino, au choix, par proposition et contre-proposition ; validées par les deux joueurs. |
| Migration 0006 : application | Collée par l'utilisateur dans l'éditeur SQL de Supabase le 25/12/2026 (« Success. No rows returned ») ; vérifiée par la session Doc : `list_masterless_tables`, `delete_account(p_token)` et `find_pseudonymes(p_query)` répondent, l'ancienne `find_pseudonymes(p_token, p_query)` n'existe plus. Désormais figée : tout changement de base passe par une 0007. |
| Brique 1 : publication | Commit et push du code juste après la recette locale de l'utilisateur. |
| Secrets GitHub | L'utilisateur les ajoute lui-même (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`), avec un guide pas à pas, juste avant le push de la Brique 1 et pas avant : chaque push sur master republie le site, et le code publié avant la Brique 1 appelle encore l'API d'avant la 0005. |
| Première partie d'essai avec des joueurs | Dès que la fiche, la capture et le combat sont faits ; le reste se joue à l'oral. |
| Base Uneon : état (25/12/2026, soir) | Migration 0005 collée par l'utilisateur, sans sauvegarde préalable (base presque vide). Migration 0006 vérifiée par Claude : pas encore appliquée (`current_account` répond, `list_masterless_tables` est introuvable). Une sauvegarde sera faite avant de la coller. |
| Brique 1 : état (25/12/2026) | Codée par la session de code, non commitée : migration `0006_pseudonymes_mots_de_passe_et_sessions.sql` (non appliquée), adaptateur par fonctions (`src/data/rpc.ts`, `SupabaseAdapter` et `LocalAdapter` aux mêmes méthodes), écrans de compte (`src/AccountScreens.tsx`), export JSON et `.xlsx` sans bibliothèque (`src/exportData.ts`, `src/xlsx.ts`). Contrôles annoncés : 407 tests et 2 en attente (Stellaire), 24 tests des migrations sur PGlite, build et budgets bons (89,7 Ko à l'entrée). Essai de bout en bout avec trois comptes dans un navigateur automatisé, contre une base en mémoire, jamais la vraie. Commit et push attendent l'accord de l'utilisateur. |
| Brique 1 : écrans | Connexion en un seul formulaire (« Se connecter » si le pseudonyme existe, « Créer un compte » sinon, pseudonymes proposés pendant la frappe, « Mot de passe oublié ») ; écran « Nouveau mot de passe » seul après un mot de passe temporaire ; dans « Mes tables » : 🪪 « Mon compte » (modifier le pseudonyme, exporter, supprimer le compte), 🔐 mot de passe, panneau « Mots de passe oubliés » du meneur, avertissement et annulation d'une demande, carte figée des parties sans meneur et panneau « Parties sans meneur » avec « Reprendre ». |
| Brique 1 : hypothèses de la session de code | Confirmées par l'utilisateur (questionnaire 29) : pseudonyme de 2 à 30 caractères, unique sans tenir compte des majuscules, accents, espaces multiples ni liants d'emoji ; session d'un an prolongée à chaque visite, jeton dans le localStorage ; table d'un créateur qui supprime son compte transmise d'office au plus ancien autre meneur, et mise dans la liste des parties sans meneur seulement s'il n'y en a aucun. Modifiée : suppression du compte par simple confirmation, sans redemander le mot de passe (refusée tant qu'un mot de passe temporaire n'est pas changé). Confirmées aussi (questionnaire 30) : la liste des parties sans meneur montre le nom de la table et les pseudonymes des joueurs ; l'export sort sans personnages pour l'instant et sera complété avec la fiche de personnage ; `@supabase/supabase-js` est gardé pour Supabase Storage. |
| Mot de passe oublié sans meneur dans ses tables | Quand le compte n'a aucun meneur dans ses tables (il en est le seul meneur, ou il n'a pas de table), n'importe quel meneur du site (meneur d'au moins une table) peut lui écrire un mot de passe temporaire, après « Mot de passe oublié ». |
| Dépannage des comptes sans meneur : sécurité | Risque signalé par la session de code : tout compte devient meneur en créant une table, donc n'importe qui peut demander « Mot de passe oublié » pour un compte sans meneur puis lui écrire un mot de passe temporaire. Décision de l'utilisateur (questionnaire 36) : laisser ainsi, sans comptes désignés ni délai. Un appareil resté connecté suffit aussi à supprimer le compte. |
| Brique 1 : état après les corrections | Selon la session de code : repreneur avec les mêmes droits que tout meneur (`taken_over_at` gardée à titre d'information) ; `delete_account(p_token)` avec simple confirmation, refusée tant qu'un mot de passe temporaire n'est pas changé ; fonction `has_master` et indication « sans meneur » dans « Mots de passe oubliés ». tsc sans erreur, 25 tests de migrations, 410 tests réussis et 2 en attente (Stellaire), build et budget bons. 0006 toujours non appliquée ; rien de commité. |
| Repreneur d'une partie sans meneur | Décision de l'utilisateur : il a les mêmes droits que tout meneur de la table, y compris envers les joueurs arrivés avant la reprise (renommer, écrire un mot de passe temporaire après « Mot de passe oublié »). Le garde-fou proposé par la session de code est abandonné. |
| Documentation | Commitée et poussée après chaque questionnaire, sans redemander. |
| Dépôt et publication | Aucun dépôt distant enregistré, volontairement : on pousse par l'adresse directe `https://github.com/AAneas/PokemonUneonSite`, après avoir vérifié l'avance rapide. Un push sur `master` publie le site (5a7c5f0 poussé le 25/12/2026). |
| Pokédex : illustrations | Réimporté : illustrations de l'Arcanin mâle Gigamax retrouvées, Compagnol de nuit chromatique et Méga-Créhelf chromatique corrigés ; 4 fichiers d'Ursaking de jour et de Méga-Ursaking de jour sans « .png » sur le Drive, à renommer. |
| Pokédex : largeur des colonnes | Habitats, liste et fiche en 2 : 5 : 3 ; liste et fiche en 4 : 3 quand les habitats sont repliés. Ratios vérifiés sur 108 combinaisons (vue, mode spoiler, taille de vignette, largeur d'écran). |
| Phobies dans le Pokédex | Appliquées dès maintenant : bouton 🫣 à côté de 🎨 avec les cases des 21 phobies et une recherche ; « Ajouter » crée une phobie « Autre : … » propre au joueur (`customPhobias`), qui ne floute rien, illustrations floutées partout où le site les montre, défloutables et refloutables au clic ou au clavier. Les cases cochées et les illustrations défloutées sont gardées dans les réglages du compte (`user_settings.data`, champs `phobias` et `revealed`) en attendant la table `user_phobias`. Les Pokémon officiels prennent les phobies de leur espèce (`species` dans `src/data/phobias.json`). |
| Mécaniques « plus tard » | Amitié, Pokémon obscurs, statistiques de dresseur, natures/EV/IV, jeu de cartes, pot de fleurs, consommation du tour par un objet : restent pour plus tard. |
| Compteur de monotypes | Écart 317/323 ignoré. |
| Durées des baies | Valeurs actuelles gardées (doublées par S19). |
| Mentions en bas de page | Droits d'auteur et données personnelles (RGPD) en petit en bas de la page de connexion et de « Mes tables » ([M.1](#m1-mentions)). |
| Droits par rôle | Tableau réservé au développement, pas affiché aux utilisateurs ([M.2](#m2-droits)). |
| Base, accessibilité, performances | Migrations, sauvegardes et limites de Supabase ([M.3](#m3-base)), accessibilité ([M.4](#m4-accessibilite)), budgets de performances ([M.5](#m5-performances)). |

<a id="i8-bst"></a>
## I.8 — Propositions de BST manquants (en attente du tableur)

Propositions du 25/12/2026, à reprendre dans le tableur (onglet 📕Pokédex). Ordre : PV/Attaque/Défense/Attaque Spéciale/Défense Spéciale/Vitesse.

| Pokémon | Proposition |
|---|---|
| Oizarbi (U201+1) | Zarbi + 134 : 68/102/68/102/68/62 (total 470). |
| Fusions : Groudon-, Rayquaza-, Giratina- (deux formes), Arceus-Éthernatos ; Arceus- et Méga-Arceus-Necrozma ; Zygarde avec Dracaufeu, Xerneas, Yveltal, Xerneas + Yveltal, Mewtwo | Pour chaque statistique, la plus haute des composantes. Exemple : Groudon-Éthernatos 140/150/140/145/95/130. |
| Broussatif (U1026), Caloulou (U1029), Ogéko (U1032) | Profil de starter de premier stade, total ≈ 310 (par exemple 45/49/49/65/65/45), à varier selon leur rôle. |
| Méga-Fauchevalier, Méga-Ragnardent, Méga-Avalance, Méga-Dragardien, Méga-Voltecteur | BST de la forme de base + 100, surtout en Attaque ou Attaque Spéciale et en Vitesse. |
| Fauchevalier, Ragnardent, Avalance, Dragardien, Voltecteur Gigamax | Mêmes BST que la forme de base. |

Les autres questions des rapports de `docs/lectures/` sont secondaires ; leur réponse par défaut s'applique tant que tu ne la changes pas.

<a id="annexe-j"></a>
# Annexe J — Schéma des données

Tables PostgreSQL (Supabase) déduites des décisions des 24 et 25/12/2026. Les tables `profiles`, `tables`, `table_memberships`, `user_settings` et `pokemon_artwork_directions` existent déjà dans `supabase/schema.sql`. La sécurité par ligne (RLS) est active partout : un joueur ne lit que ses données et celles de ses tables, le serveur n'envoie jamais un champ caché (S9, S14).

## I.9 — Tour complet des sources (27/12/2026)

À la demande de l'utilisateur, toutes les sources du dépôt ont été relues le 27/12 et comparées à ce document : `Scenario.docx`, `Pokemon_idees.txt` (en entier), `Mecaniques.docx` (relu en détail pour la première fois), `Tutoriel.pdf`, `illustrations_speciales.txt`, `a_coder.pdf`, `Unean_Pokemon.xlsx` et `Protagonistes.xlsx`. Les rapports complets, avec citations et numéros de ligne, sont dans `docs/lectures/tour-complet-2026-12-27/`. Constat général : le document avait déjà repris presque tout. Ce qui reste est noté ci-dessous. **Rien de cette annexe n'est décidé** : ce sont des appuis et des questions pour les prochains questionnaires, avec la réponse par défaut tirée des sources. Deux trouvailles des rapports ont été écartées après vérification, car déjà dans ce document : l'équipe d'Athéna et les membres pressentis du Conseil des 4.

**Appuis pour des points encore ouverts**

| Point ouvert | Ce que disent les sources | Défaut proposé |
|---|---|---|
| Pokémon chevauchables (slice 24, liste à établir) | `a_coder.pdf` et `Mecaniques.docx` : « Volant », sauf « Vole difficilement » ; ce texte est dans le champ `description` du Pokédex (26 à 29 formes), pas dans `movement`. Montures nommées : Lokhlass mâle (désert), Tropius femelle (mer), Mammochon de la rivale, Dogrino d'Athéna ; montagne : Rhinos, Galegon, Torterra, Luxray, Frison, Chevroum ; 37 volants prêtables (`Pokemon_idees.txt` l. 1305-1306) ; critère de taille (l. 1658). | Volants sans « Vole difficilement » (environ 529 espèces) d'office ; Nageurs pour la mer ; liste terrestre écrite à la main à partir de ces noms ; le meneur peut ajouter ou retirer. |
| Capstick : ordre des améliorations (slice 13) | `Pokemon_idees.txt` l. 904-905 : R2 +5, contrôle temporaire, détection d'évolution, envoi au PC ; R5 +10, eau, doubles types ; R6 laser pour les volants, analyse du taux de capture ; R8 +15, capture à plusieurs (obligatoire pour les Légendaires), PC vers le terrain ; plage bonus d150 au lieu de d120. | **Tranché (27/12)** : cet ordre, une amélioration par Centre Ranger (questionnaire 138). |
| Casino : jeux et prix (slice 21) | `Scenario.docx` : Blackjack, Poker, roulette, loterie, bingo, dés, pari de course de Poké (Vitesse + Attaque ou Attaque Spé + dé), jeu vidéo Hexadron et mecha, croupière Zino. Classeur : Motisma 10 000 PtdR (édition orange 20 000), cartouche 5 000 ; 139 Pokémon « Revoir tous les prix » ; 18 Pokémon communs « Casino de Métropole Igone ». | Liste de jeux de départ ; prix des Pokémon par simulation (déjà décidé). |
| Titres de dresseur sans valeur (§14) | `Mecaniques.docx` donne l'effet et le critère (« souvent », « beaucoup ») mais aucun chiffre pour 53 titres sur 60 ; Téracristalliseur recopie la condition de l'Héritier de la Méga-Évolution (coquille) ; « Kimono (bonus évolitions) » vise les évolutions d'Évoli ; Médium, Kimono, Partenaire, Artiste sans condition (« ??? »). | **Tranché (27/12)** : règle commune (titres de type ×1,2, proposition à 10 occurrences, 20 pour les combats), puis valeurs proposées titre par titre dans un questionnaire dédié. |
| Monde Distorsion (slice 31) | `Pokemon_idees.txt` : 37 Pokémon « distordus » (Créhelf, Créfollet, Créfadet, Giratina affaibli, Cresselia, Ultra-Chimères, Paradoxes), table de rencontres propre (l. 3069-3070) ; Colonnes Lances en formes de Sinnoh. | Une table de rencontres « Monde Distorsion ». |
| Combat final (slice 31) | `Pokemon_idees.txt` l. 1585-1617 : montée des Colonnes Lances avec combats d'alliés, joueurs séparés dans le Monde distorsion, six combats de Légendaires, choix Xerneas ou Yveltal, crédits ; mode « raid » : le boss perd des PV à chaque tour grâce aux alliés, seul si les rivaux sont fâchés. `Scenario.docx` et `Mecaniques.docx` : scène d'ouverture (Thierry, Séko, télévision, Cynthia contre Athéna, Plateau Mnipotence), équipe de Cynthia (Spiritomb, Méga-Lucario, Roserade, Milobellus, Givrali, Méga-Carchacrok). | Notes de scène et drapeaux, comme les autres textes du scénario ; « raid » = perte de PV fixe par tour et par allié présent. |
| Après-jeu | Classeur : tables « Visibles de jour après avoir fini le jeu » (Ho-Oh, Shaymin… niveau 80) ; Celebi seulement après la fin du jeu au Marais Veur. | **Tranché (27/12)** : drapeau « partie terminée » proposé par le site selon le scénario, que le meneur pose ou retire. |
| Titres et natures | `Mecaniques.docx` : natures sur un d20 (+1 statistique, −1 autre, ±10 % à la capture) ; Scalpion, Scalproie et Scalpereur évoluent selon la nature (12 « braves », 13 « lâches », `Pokemon_idees.txt` l. 3931-3932). | **Tranché (27/12)** : natures plus tard ; d'ici là, évolution des Scalpion par tirage à une chance sur deux. |

**Éléments absents du document**

| Thème | Élément et source | Défaut proposé |
|---|---|---|
| Rencontres | Dresseurs de route avec leur propre table de dé (Sunnie, Owen, Florence, Philippe, Mina, Pedro, Armin, Petra, Sissy, Clint) ; table « Mission Ranger avec Miel » (Forêt Alizé, niveaux 14 à 20) ; saisons seulement pour V1, R1, V2 et R2 (classeurs). | **Tranché (27/12)** : tout importer. |
| Légendaires sur la carte | Latias et Latios (niveau 80, « Partout sauf Repère des Teams et Fondation Æther, unique ») et d'autres Légendaires dans des tables ordinaires (classeurs). | **Tranché (27/12)** : combat possible, capture refusée avant le Capstick final ; Latias et Latios jamais dans le Monde Distorsion non plus. |
| Talents | Environ 60 descriptions dans l'onglet 💻PC de `Protagonistes.xlsx`, dont des règles de Uneon (Puanteur : moitié moins de rencontres hors combat). | **Tranché (27/12)** : ces textes font foi, sauf contradiction avec les jeux : chaque différence est soumise à l'utilisateur, qui tranche. |
| Objets « En questionnement » | Poképoupée, Croc Rasoir, Évoluroc, Grosseracine, Casque Brut, Grelot Zen, Beast Ball, Masques d'Ogerpon, Pointeau ADN, Pomme magique (classeur 🎁Objets). | **Tranché (27/12)** : seulement l'objet « Masques » (un seul objet, pas un par masque) pour changer la forme d'Ogerpon de Uneon ou officiel, placé après le Miroir Sacré ; les autres pas en V1. |
| Pokédex du Smartphone | Jugement « plutôt faible ou fort » d'un sauvage par rapport à la zone ; le mot « Habitat » ouvre la carte de la région (`Mecaniques.docx`). | **Tranché (27/12)** : le scan indique si le Pokémon est plutôt fort ou faible par rapport à l'équipe (plusieurs degrés) ; bouton « carte » sur la fiche du Pokémon (voir §9). |
| Ellipse | Elle peut aussi donner des objets et des dégâts, pas seulement des niveaux (`Mecaniques.docx`). | **Tranché (27/12)** : V1 : niveaux seulement ; objets et dégâts plus tard. |
| Illustrations | Règles confirmées le 24/12 dans `illustrations_speciales.txt` : codes de lettres, boutons « A » (attaquant) et « Autre », 90 apparences de Métamorph, cas Packdeux, Méga-Salarsen, percé/brisé. | À reporter au §18. |
| Prologues | Prologue 1 : Pokémon alliés ou boss sans statistiques, dégâts fixes saisis par le meneur, un combat par joueur. Prologue 2 : alliés selon les conditions (Charlotte, Cerise, infirmière), tous au niveau 2 si tous les Pokémon sont battus (`Scenario.docx`). | Notes de scène pour le meneur. |
| PNJ | Environ 80 PNJ nommés par zone dans `Scenario.docx`, présents selon l'heure ; nécessaires pour « donner un objet à tout PNJ » (questionnaire 80). Tirage chromatique des Pokémon de PNJ fait une seule fois et gardé entre scénarios enfants et adultes. | **Tranché (27/12)** : chromatique d'un Pokémon de PNJ nommé tiré une fois et gardé (ou fixé par le meneur) ; fichier de PNJ par zone. |
| Lieux et scènes | Épave Enture : pirates fantômes, boss Mosamort, pépites vendues plus cher au musée ; arène aérienne de Val Sahérienne ; lanterne attrapée au lasso ; Nectar Plumeline et « Bois Perdus » au Marais Veur ; Cimetière Rance en illusion (test mental) ; Hameau Diable : Arthéon soigne, Adèle attaque, badge en combat duo ; train qui déraille ; Luther vole de l'essence d'Éthernatos au casino (`Pokemon_idees.txt`, partie 1). | Notes de scène des slices 24 et 28 à 35. |
| Changements de forme | Tritonde, Pitrouille, Sucroquin, Amagara, Limagma, Zorua, Morpeko après minuit, Morphéo selon la météo (`Pokemon_idees.txt`). | **Tranché (27/12)** : non retenu pour l'instant (questionnaire 138) ; le Temple du Hameau change les formes. |
| Divers | Faux-Chage donné d'office au starter ; Centre Ranger limité à 2 Pokémon déposés ; Poké Balls d'emprunt verrouillées si le joueur trahit la Team ; état « volé » pour un Pokémon pris par un Métamorph ; CT du magasin du Hameau selon les zones construites ; lien entre « lieux » et « zones » du Hameau ; tournoi de Maître de la Ligue entre joueurs (`Pokemon_idees.txt`, `a_coder.pdf`). | **Tranché (27/12)** : retenu : Balls d'emprunt verrouillées si le joueur trahit la Team des Teams. Non retenus : Faux-Chage d'office, limite de 2 au Centre Ranger. Tournoi : voir slice 36. |

**Contradictions avec une décision notée**

| Décision | Ce que disent les sources | Défaut proposé |
|---|---|---|
| Capacités en plusieurs coups : 2 à 5 coups équiprobables | Fiche d'Abby (`Protagonistes.xlsx`, P23) : d20, 1-8 → 2 coups, 9-16 → 3, 17-18 → 4, 19-20 → 5. | **Tranché (27/12)** : probabilités des jeux (35 %, 35 %, 15 %, 15 %). |
| Méga-évolution avec le Bracelet seul (questionnaire 131) | Classeur 🎁Objets : « méga-évoluer grâce à la Gemme Sésame ». | **Tranché (27/12)** : le Bracelet suffit ; le texte de l'objet est à corriger à l'import. |
| Miel ou Doux Parfum : un Pokémon visible apparaît (questionnaire 53) | `Pokemon_idees.txt` l. 488 et 727, fiche d'Abby : zone bonus ajoutée au dé des hautes herbes, qui mène au dé des visibles. | **Tranché (27/12)** : questionnaire 53 gardé. |
| Lokhlass entre la Métropole Igone et la Côte Eau (slice 25) | `Pokemon_idees.txt` : prêté pour le désert, de Val Sahérienne vers R6, à rendre au Centre Ranger R6. | **Tranché (27/12)** : version de `Pokemon_idees.txt` ; au Volcan Fer, il continue sa route (slice 25). |
| Évolution d'Abo selon ses capacités Eau ou Feu | `Pokemon_idees.txt` : selon le type de la dernière attaque du combat au niveau 22. | **Tranché (27/12)** : dernière attaque du combat (annexe H). |
| Osselait : K.O. au Cimetière Rance | `Pokemon_idees.txt` : « s'il combat dans le Cimetière Rance ». | **Tranché (27/12)** : mis K.O. au Cimetière Rance, relevé avec la moitié de ses PV max s'il évolue (annexe H). |
| Combat des Légendes (Dynamax) | Prologue 2 de `Scenario.docx` : « Duel des Légendes » Gigamax. | **Tranché (27/12)** : un seul combat, nommé « Combat des Légendes ». |
| Tour de combat : récompense par série (questionnaire 132) | `Pokemon_idees.txt` : récompense par étage. | **Tranché (27/12)** : les deux pour l'instant, simulations à faire (slice 22). |
| Pokémon suiveur « pas en V1 » | Deux passages du document le décrivent déjà. | **Tranché (27/12)** : plus tard ; passages marqués « plus tard ». |

## J.1 — Cinq niveaux de données

| Niveau | Rattaché à | Contenu |
|---|---|---|
| Référence | Personne (import) | Pokédex, capacités, objets, zones, rencontres, évolutions (annexe H), titres, boss. Fichiers de `src/data/` et tables en lecture seule. |
| Compte | Un joueur | Profil, préférences, phobies, personnages avec leur équipe, leur sac, leurs PtdR et leurs Pokémon. |
| Table | Une table | Membres, position et heure de chaque personnage, Hameau, apparitions massives, Centre Ranger, drapeaux, journal, points de restauration. |
| Meneur | Un meneur | Contenu créé (cartes, rencontres, PNJ), partagé par défaut entre ses tables avec une case par table. |
| Monde | Toutes les tables | Arbres à baies, signalements, suggestions d'amélioration. |

## J.2 — Tables

| Table | Clé et liens | Champs principaux | Remarques |
|---|---|---|---|
| `profiles` | `id` = utilisateur Supabase | `pseudonyme` unique, `display_name`, `role` (joueur, administrateur) | Connexion sans e-mail : Supabase Auth reçoit une adresse technique dérivée du pseudo, jamais montrée. |
| `user_settings` | `user_id` | `data` (langue, coque du Smartphone, couleurs, police, volume) | Existe. |
| `user_phobias` | `user_id`, `phobia_id` (clé de l'[annexe L](#annexe-l)) | `revealed_forms[]` (formes défloutées au clic) | Visibles du joueur et, en récapitulatif, des meneurs de ses tables. |
| `password_resets` | `id`, `user_id`, `created_by` (meneur) | `code_hash`, `expires_at`, `used_at` | Créé par une fonction serveur, seulement pour un joueur d'une table du meneur. |
| `tables` | `id`, `owner_id` | `name`, `invite_code`, `scenario_profile`, `clock` (jour et heure de jeu), `settings` | Existe ; ajouter profil, horloge et réglages. |
| `table_memberships` | `table_id`, `user_id` | `role` (mj, joueur) | Existe. |
| `characters` | `id`, `user_id` | `name`, `age_text`, `gender`, `title_id`, `ptdr_start`, `draft` (brouillon S25), `story` | Un joueur peut en avoir plusieurs. |
| `table_characters` | `table_id`, `character_id` | `zone_id`, `place_id`, `joined_at` | Position par table ; l'heure est celle de la table. |
| `pokemon` | `id`, `character_id` | `form_id` (colonne A), `nickname`, `gender`, `level`, `hp`, `status`, `held_item_id`, `shiny`, `moves[4]`, `hidden_moves[]`, `box` (équipe, PC, Centre Ranger, prêté, déposé), `friendship` | Équipe de 6 au plus. BST officiels pour les Pokémon officiels. |
| `inventory_items` | `character_id`, `item_id` | `quantity` | Catégories de l'inventaire du classeur. |
| `ptdr_ledger` | `id`, `character_id`, `table_id` | `amount`, `reason`, `author_id`, `created_at` | Registre en ajout seulement (S30) ; solde = somme. |
| `badges` | `character_id`, `champion_id` | `table_id`, `obtained_at`, `given_by_mj` | Un badge par champion ; l'obéissance compte les arènes. |
| `table_flags` | `table_id`, `flag_id` | `value`, `set_at` | Drapeaux de scénario (annexe I.1). |
| `table_events` | `id`, `table_id`, `seq` | `type`, `payload`, `author_id`, `undone_by` | Journal d'événements (S16) : annulation pas à pas, journal de partie, films. |
| `restore_points` | `id`, `table_id` | `label`, `seq`, `created_by` | Revient à un `seq` du journal ; remet les données de la table et les personnages qui y jouaient (27/12/2026). |
| `encounters` | `id`, `table_id` | `zone_id`, `pokemon` (forme, niveau, PV, auto), `state` | Tirage serveur (S17) ; case « Auto » par Pokémon non possédé. |
| `mass_outbreaks` | `table_id`, `day` | `zone_id`, `form_id` | Par table. |
| `hamlet` | `table_id` | `buildings`, `investments` | Hameau de lait par table (S45). |
| `ranger_center` | `table_id`, `pokemon_id` | `since_day`, `daily_cost` | Par table ; vue en lecture des autres tables. |
| `berry_plots` | `id` | `zone_id`, `berry`, `fertilizer`, `planted_day`, `state` | Commun à toutes les tables. |
| `mj_content` | `id`, `owner_id` | `kind` (carte, rencontre, PNJ), `data`, `shared_with_all` | Contenu du meneur. |
| `mj_content_tables` | `content_id`, `table_id` | `enabled` | Case par table. |
| `reports` | `id`, `author_id` | `target`, `reason`, `status` | Traités par un administrateur. |
| `improvement_ideas` | `id` (sans auteur) | `text`, `category`, `status`, `public_answer` | Anonymes (S24). |

## J.3 — Règles transverses

- Une modification passe par le journal `table_events` quand elle a lieu pendant une partie ; les écritures directes du meneur y sont aussi enregistrées (`type = edit`), ce qui rend l'annulation possible.
- Un meneur n'agit que sur les événements de ses tables, même pour un personnage commun à plusieurs tables.
- Les tirages (rencontre, chromatique, précision, critique, effet, drop) sont faits par une fonction serveur ; seuls les résultats sont stockés et envoyés.
- L'export `.xlsx` et la sauvegarde de table lisent ces tables ; l'export vérifie le rôle de meneur côté serveur.

<a id="annexe-k"></a>
# Annexe K — Glossaire

| Terme | Définition |
|---|---|
| Meneur (MJ) | Personne qui arbitre une table : horloge, rencontres, PNJ, corrections. |
| Table | Groupe de joueurs avec un meneur, sa carte, son horloge et son journal. Un joueur peut être à plusieurs tables. |
| Personnage | Dresseur d'un joueur. Il appartient au compte et peut jouer à plusieurs tables (équipe, sac et PtdR communs ; position et heure par table). |
| PNJ | Personnage non joueur, joué par le meneur ou automatiquement (« Auto »). |
| PtdR | Points de réputation : seule monnaie du jeu ; peut devenir négative. |
| Slice (tranche verticale) | Fonctionnalité codée de bout en bout (données, logique, écran, tests) avant de passer à la suivante. |
| Étage | Groupe de slices de la feuille de route (§3 bis), de 0 (socle) à 5. |
| Forme | Ligne du Pokédex : espèce, variante régionale, Méga, Gigamax, sexe, jour ou nuit… Identifiée par la colonne A. |
| Uneon | Région du jeu ; « de Uneon » désigne une forme propre à la région, avec ses propres types. |
| BST | Somme des statistiques de base d'un Pokémon. |
| STAB | Bonus de même type : × 1,25 par type commun entre la capacité et le lanceur. |
| Bonus | Multiplicateur saisi dans la formule de dégâts (talents, objets, Épice bonus…). |
| Chromatique (shiny) | Variante de couleur rare : 777 au d1000 (1000 aussi avec le Charme Chroma). |
| Capstick (Capture Styler) | Outil de Ranger : mini-jeu de boucles autour d'un Pokémon, qui aide à la capture et à d'autres actions. |
| Centre Ranger | Le PC amélioré, dès que le personnage a le Capstick : missions qui rapportent des PtdR, montée de niveau, œufs. |
| Apparition massive | Pokémon qui apparaît en grand nombre dans une zone pendant un jour de jeu, par table. |
| Hameau de lait | Ville construite par les joueurs d'une table avec leurs PtdR. |
| Ellipse | Passage de temps entre deux lieux pendant lequel les Pokémon montent de niveau. |
| Niveau conseillé | Niveau proposé par le site, calé sur le prochain boss (S15). |
| Visible | Pokémon sauvage visible sur la carte, un peu plus fort que ceux des hautes herbes. |
| Drop | Objet laissé par un Pokémon battu ou capturé. |
| Téracristallisation | Changement de type d'un Pokémon en combat, donné par les badges. |
| Badge | Récompense d'un champion d'arène ; deux champions par ville. |
| Titre (classe de dresseur) | Spécialisation du personnage, avec un bonus ; un seul à la fois. |
| Drapeau | Fait de scénario enregistré par table (exemple : `capstick_obtenu`). |
| Note de scène | Texte du scénario réservé au meneur, avec une partie à dire aux joueurs. |
| Journal de partie | Liste des résultats visibles par la table ; il ne montre jamais les valeurs des dés. |
| Point de restauration | Repère du journal auquel le meneur peut revenir. |
| Profil de scénario | Réglages d'une table pour un prologue ou la campagne (niveau de départ, plafond, Poké Balls fournies…). |
| Phobie | Catégorie de design qu'un joueur ne veut pas voir ; les illustrations des Pokémon concernés sont floutées, et le joueur peut les déflouter ou les reflouter au clic (choix gardé). |
| Suggestion (S1 à S52) | Proposition de ce document, avec son état dans le [résumé](#resume-suggestions). |

<a id="annexe-l"></a>
# Annexe L — Phobies par Pokémon

Liste validée le 25/12/2026 (réponse à [S23](#s23-phobies)). 802 entrées du Pokédex sur 1788 ont au moins une phobie. La liste complète, par entrée, est dans `src/data/phobias.json` ; l'import du Pokédex la recopie dans le champ `phobias` de chaque fiche.

| Clé | Catégorie | Règle | Entrées |
|---|---|---|---|
| `araignees` | Araignées et scorpions | Mimigal, Migalos, Mygavolt, Araqua, Tissenboule, Scorplane, Rapion et leurs formes | 15 |
| `insectes` | Insectes et bestioles | type Insecte officiel ou type Insecte de la forme Uneon | 150 |
| `vers` | Vers, larves, chenilles, mille-pattes | chenilles, cocons, larves, mille-pattes (Chenipan, Larveyette, Venipatte, Ferdeter…) | 37 |
| `serpents` | Serpents et anguilles | Abo, Onix, Séviper, Vipélierre, Dunaconda, Ohmassacre, Léviator… | 39 |
| `clowns` | Clowns et mimes | M. Mime, Mime Jr, M. Glaquette et leurs variantes | 6 |
| `faucheuse` | Faucheuse, mort, tombes, âmes | Skelénox, Noctunoir, Spiritomb, Tutafeh, Funécire, Brocélôme, Tomberro, Yveltal… et Fauchevalier | 36 |
| `squelettes` | Squelettes, os, crânes | Osselait, Ossatueur, Malosse, Démolosse, Skelénox, Flâmigator… | 12 |
| `poupees` | Poupées, marionnettes, masques | Polichombr, Branette, Mimiqui, Balbuto, Magearna, Ogerpon, Ténéfix… | 25 |
| `fantomes` | Fantômes | type Spectre officiel ou type Spectre de la forme Uneon, plus Chevaliectre et Malvalame | 332 |
| `yeux` | Yeux isolés ou multiples | Zarbi, Téraclope, Lewsor, Cryptéro, Zéroïd, Yanma… | 18 |
| `trypophobie` | Trous et alvéoles groupés | Caratroc, Apireine, Corayon, Prédastérie, Wattapik | 9 |
| `visqueux` | Visqueux, gluants, informes | Tadmorv, Gloupti, Mucuscule, Nucléos, Métamorph, Miamiasme, Limagma… | 41 |
| `tentacules` | Tentacules, poulpes, méduses | Tentacool, Octillery, Sepiatroce, Krakos, Zéroïd, Saquedeneu… | 27 |
| `requins` | Requins et poissons à crocs | Carvanha, Sharpedo, Carchacrok, Hastacuda, Bargantua, Paragruel… | 25 |
| `rongeurs` | Rongeurs | tous les rongeurs, souris mignonnes comprises (Rattata, Pikachu, Marill, Pachirisu…) | 43 |
| `chauvessouris` | Chauves-souris | Nosferapti, Nostenfer, Chovsourir, Bruyverne, Scorvol… | 12 |
| `renards` | Renards | Goupix, Zorua, Feunnec, Goupilou et leurs évolutions | 18 |
| `sang` | Sang, vampires | liste stricte : vampires (Nosferapti, Nosferalto, Nostenfer) | 3 |
| `aiguilles` | Aiguilles, dards, piquants | liste stricte : Dardargnan, Qwilfish, Sharqwill, Grindur, Noacier, Wattapik | 7 |
| `oiseaux` | Oiseaux | groupe d'œufs Vol officiel, sans les chauves-souris | 110 |
| `chiens` | Chiens et loups | Caninos, Malosse, Ponchien, Lucario, Lougaroc, Grondogue, Tomberro… | 51 |

Règles :
- Une forme Uneon, Méga, Gigamax, régionale ou sexuée, une nouvelle évolution ou une fusion hérite des phobies de son espèce de base.
- Les formes de Charbambin de Sinnoh sont classées selon leur nom : Fauchevalier → faucheuse, Étinsecte → insectes, Chevaliectre et Malvalame → fantômes ; les autres (Ragnardent, Feuvalier, Carmadura, Shinobscur, Avalance, Dragardien, Voltecteur) n'en ont aucune.
- Si une illustration Uneon ajoute un élément phobique (crâne, œil…), le tag s'ajoute à la main dans `src/data/phobias.json`.

<a id="annexe-m"></a>
# Annexe M — Mentions, droits, base de données, accessibilité et performances

Ajoutée le 25/12/2026. Elle couvre des sujets qui n'étaient traités nulle part ailleurs : les mentions affichées aux utilisateurs (M.1), un tableau des droits réservé au développement (M.2), l'évolution et la sauvegarde de la base (M.3), l'accessibilité (M.4) et les performances (M.5).

<a id="m1-mentions"></a>
## M.1 — Mentions en bas de page

Un texte court, en petits caractères, est affiché en bas de la page de connexion et de la page « Mes tables ». Il tient en deux paragraphes et renvoie au besoin vers un texte plus long, dans une fenêtre qui s'ouvre au clic.

**Droits d'auteur et mentions légales**

- Pokémon Uneon est un site de fans, gratuit et non commercial. Il n'est ni affilié à Nintendo, Creatures Inc., GAME FREAK ni The Pokémon Company, ni approuvé par eux.
- Pokémon et les noms des personnages sont des marques de leurs propriétaires respectifs © Nintendo, Creatures Inc., GAME FREAK, The Pokémon Company.
- Illustrations : lien d'origine des illustrations des Pokémon d'Uneon accessible depuis leur fiche ; illustrations officielles affichées depuis Poképédia (lien vers la page de chaque Pokémon).
- Emojis des drapeaux : police Twemoji Country Flags (licence MIT pour le code, CC-BY 4.0 pour les graphismes de Twemoji). La licence est dans `src/assets/TwemojiCountryFlags.LICENSE.md`.

**Données personnelles (RGPD)**

- Données gardées : pseudonyme, mot de passe (chiffré par Supabase, jamais lisible), réglages du site, phobies cochées, personnages, Pokémon et parties. Aucune adresse e-mail.
- Les phobies ne sont visibles que du joueur et, en récapitulatif, des meneurs de ses tables.
- Les données sont hébergées par Supabase et ne sont ni vendues ni partagées.
- Un joueur de moins de 15 ans doit avoir l'accord d'un parent pour créer un compte (règle française).
- Chacun peut demander la consultation, la correction ou la suppression de ses données, par la « Boîte à propositions » ou auprès d'un meneur, qui transmet à l'administrateur.

**Décidé le 25/12/2026 (questionnaire 19)** : bouton « Supprimer mon compte », avec confirmation, dès la Brique 1 ; export de ses données en un clic, en JSON ou en `.xlsx` au choix, comme l'export de table du meneur ; aucune suppression automatique des comptes inactifs.

<a id="m2-droits"></a>
## M.2 — Droits par rôle (pour le développement)

Ce tableau sert à écrire les règles d'accès de la base et leurs tests ; il n'est pas affiché aux utilisateurs. « Base » indique ce que Supabase vérifie lui-même (règles d'accès, appelées RLS, ou fonction serveur) ; une action seulement masquée dans l'interface n'est pas protégée.

| Action | Invité | Joueur | Meneur de la table | Administrateur | Vérifié par la base |
|---|---|---|---|---|---|
| Créer un compte, se connecter | Oui | — | — | — | Supabase Auth |
| Créer une table | — | Oui (il en devient meneur) | Oui | Oui | RLS : `owner_id` = soi |
| Rejoindre une table par son code | — | Oui, comme joueur | — | — | **À corriger**, voir plus bas |
| Voir une table et ses membres | — | Ses tables | Ses tables | Toutes | RLS |
| Renommer une table, activer « 🌀 Capstick obtenu » | — | Non | Oui | Oui | RLS : rôle `mj` dans la table |
| Faire passer un joueur meneur | — | Non | Oui (le joueur garde ses fonctionnalités de joueur) | Oui | Fonction serveur |
| Faire repasser un meneur joueur | — | Non | Oui, sauf le créateur de la table | Oui | Fonction serveur (0004) |
| Retirer un membre | — | Non | Oui, sauf le créateur, après confirmation | Oui | Fonction serveur (0004) |
| Quitter une table | — | Oui, après confirmation | Oui, sauf le créateur | — | Fonction serveur (0004) |
| Supprimer une table | — | Non | Le créateur seulement, après confirmation | Oui | RLS (0004) |
| Nouveau code d'invitation | — | Non | Oui (l'ancien ne marche plus) | Oui | Fonction serveur (0004) |
| Voir les phobies de la table | — | Non | Oui, sans savoir qui les a cochées | — | Fonction serveur (0004) |
| Voir le bouton Capstick | — | Si une de ses tables a 🌀 | Oui | Oui | Interface seulement (choix du 25/12/2026) |
| Voir « Exporter mes tables » dans « Mon compte » | — | Non | Oui (pour ses tables) | Oui | Interface ; la base vérifie le rôle à l'export |
| Réglages, phobies, captures | — | Les siens | Les siens ; récapitulatif des phobies de sa table | Les siens | RLS : `user_id` = soi |
| Retourner une illustration du Pokédex | — | Non | Oui | Oui | RLS : `mj` dans au moins une table |
| Écrire une proposition | — | Oui | Oui | Oui | RLS |
| Valider ou refuser une proposition | — | Non | Oui | Oui | RLS |
| Mot de passe temporaire (transmis hors du site, après « Mot de passe oublié ») | — | Non | Pour les joueurs et meneurs de ses tables | Oui | Fonction serveur (0005) |
| Voir les PV, statistiques et mémos cachés | — | Non | Oui | — | Fonction serveur ou RLS par colonne |
| Lancer les dés | — | Par la fonction serveur | Par la fonction serveur | — | Fonction serveur |
| Exporter une table en `.xlsx` | — | Non | Oui | Oui | Fonction serveur |
| Traiter un signalement | — | Non | Non | Oui | RLS : rôle `administrateur` |

**Faille relevée dans `supabase/schema.sql`** : la règle « Users can create their own membership » vérifiait seulement que l'utilisateur s'inscrivait lui-même, pas son rôle. Un utilisateur qui connaissait l'identifiant d'une table pouvait donc s'y inscrire directement comme meneur, sans le code d'invitation. **Corrigée par la migration `0002_capstick_et_meneurs.sql`** (25/12/2026) : rejoindre une table passe par la fonction serveur `join_table`, qui vérifie le code et impose le rôle `joueur` ; l'insertion directe n'est permise qu'au créateur de la table, comme meneur ; la promotion en meneur passe par la fonction serveur `promote_to_master`. Tant que la migration n'est pas appliquée, le site rejoint une table comme avant, et le bouton 🌀 et la promotion affichent « La base doit d'abord être mise à jour ».

<a id="m3-base"></a>
## M.3 — Évolution, sauvegarde et limites de la base

**Migrations** (en place depuis le 25/12/2026 : `supabase/migrations/`, avec un `README.md`)

- Chaque changement de la base est un fichier numéroté dans `supabase/migrations/` (exemple : `0007_capstick_obtenu.sql`), jamais modifié une fois appliqué.
- Chaque fichier peut être rejoué sans erreur (`if not exists`, `create or replace`, suppression d'une règle avant de la recréer).
- `supabase/schema.sql` reste, régénéré à partir des migrations, pour installer une base neuve en une fois.
- Les migrations sont appliquées dans l'ordre, par l'éditeur SQL de Supabase ou par la commande `supabase db push` ; la table `supabase_migrations.schema_migrations` garde celles déjà appliquées.
- Le site vérifie au démarrage qu'une colonne ou une table attendue existe ; si elle manque, il affiche « Mise à jour de la base à faire » au meneur au lieu de planter, comme il garde déjà les réglages dans le navigateur quand leur table manque.

**Sauvegardes**

- L'offre gratuite de Supabase ne fournit pas de sauvegarde téléchargeable : une sauvegarde est faite à la main chaque semaine de jeu, et avant chaque migration, avec `supabase db dump`.
- La sauvegarde contient des données personnelles, dont celles de mineurs : elle n'est jamais mise dans le dépôt, qui est public, ni dans un partage ouvert.
- Restauration : base neuve, `schema.sql`, puis les données de la sauvegarde. Elle est essayée une fois sur un projet de test pour vérifier que la procédure marche.

**Limites de l'offre gratuite** (relevées le 25/12/2026)

| Limite | Valeur | Conséquence pour le site |
|---|---|---|
| Taille de la base | 500 Mo par projet | Le Pokédex reste dans le site, pas dans la base ; les illustrations restent sur Google Drive et Poképédia. |
| Connexions temps réel simultanées | 200 | Un onglet ouvert = une connexion ; une seule connexion par onglet, partagée par tous les écrans. |
| Messages temps réel | 100 par seconde | Les mini-jeux envoient au plus 10 mises à jour par seconde et par joueur. |
| Mise en veille | Après une semaine sans activité de la base | Le site affiche « Serveur en veille, réessayez dans une minute » ; le réveil se fait depuis le tableau de bord Supabase. |
| Projets actifs | 2 | Un projet pour le site ; le second peut servir aux essais de restauration. |

<a id="m4-accessibilite"></a>
## M.4 — Accessibilité

Objectif : niveau AA des règles WCAG 2.2 pour les écrans du site ; les mini-jeux font au mieux, avec les adaptations ci-dessous.

- **Couleurs** : la palette tirée de la couleur choisie garde un contraste d'au moins 4,5:1 pour le texte et 3:1 pour les bordures et icônes utiles ; sinon elle s'éclaircit ou s'assombrit automatiquement.
- **Types et états** : jamais indiqués par la couleur seule ; le nom du type, l'icône ou un symbole accompagnent toujours la couleur (utile aux daltoniens).
- **Clavier** : toute action se fait au clavier, avec un contour de focus visible ; Échap ferme les menus et fenêtres ; l'ordre de tabulation suit l'ordre de lecture.
- **Lecteurs d'écran** : boutons-icônes avec un nom (`aria-label`) ; résultats de dés, dégâts et messages du journal annoncés par une zone `aria-live` ; une illustration floutée pour phobie garde le nom du Pokémon comme texte alternatif.
- **Mouvement** : avec le réglage « animations réduites » du système, les transitions sont coupées et les mini-jeux ralentissent leurs déplacements.
- **Mini-jeux** : Pêche jouable au clavier (déjà le cas) ; Capstick, qui demande de tracer à la souris ou au doigt, reçoit une aide réglable par le meneur (tolérance de boucle plus grande, cible plus lente).
- **Affichage** : utilisable de 320 px de large à un grand écran et avec un zoom de 200 % ; taille de police réglable (déjà prévue dans les préférences).
- **Tests** : vérification automatique avec axe-core dans les tests des écrans, et une vérification manuelle au clavier et avec un lecteur d'écran (NVDA) avant chaque étage de slice.

<a id="m5-performances"></a>
## M.5 — Performances

Référence : un téléphone milieu de gamme en 4G.

| Mesure | Budget |
|---|---|
| JavaScript de la page de connexion (compressé) | 200 Ko au plus |
| Affichage du contenu principal (LCP) | 2,5 s au plus |
| Réponse à un clic (INP) | 200 ms au plus |
| Pokédex Uneon (code et données, compressés) | Chargé seulement à l'ouverture du Pokédex ; 1 Mo au plus |
| Données des Pokémon officiels | Chargées à la demande, jamais au premier affichage |
| Illustrations d'une liste | Taille réduite adaptée à l'affichage, chargées à l'approche de l'écran (déjà le cas) |

- Les gros fichiers de données (`pokedex.json`, `officiels.json`, `emojis.json`) ne sont jamais importés par l'écran de connexion ni par « Mes tables ».
- `npm run budget` (`scripts/check-budget.mjs`) vérifie la taille compressée des fichiers produits par `vite build`, et que ni le Pokédex ni les Pokémon officiels ne sont chargés par la première page ; la publication GitHub Pages s'arrête si un budget est dépassé. Mesure du 25/12/2026 : 82 Ko pour la première page, 354 Ko pour le Pokédex, 252 Ko pour les Pokémon officiels (chargés à la demande).
- Une mesure Lighthouse (mode mobile) est faite à chaque étage de slice et notée dans le journal des versions.

<a id="resume-suggestions"></a>
# Résumé des suggestions et de leur état

Toutes les suggestions ont reçu une réponse (S1 à S9 et S15, S17, S23, S31, S40 le 24/12/2026 ; les autres le 25/12/2026). Chaque lien mène à la suggestion détaillée dans son contexte.

| N° | Suggestion | Contexte | État |
|---|---|---|---|
| [S1](#s1-architecture) | Architecture statique + services gérés | Suggestions détaillées | Au choix : Supabase (PostgreSQL) retenu ; sauvegarde séparée compte / table |
| [S2](#s2-donnees) | Modèle de données par table | Suggestions détaillées | Au choix |
| [S3](#s3-langues) | Clés de traduction | Suggestions détaillées | Validée |
| [S4](#s4-modules) | Modules isolés | Suggestions détaillées | Au choix |
| [S5](#s5-images) | Images locales et Drive | Suggestions détaillées | Remplacée : Drive seulement |
| [S6](#s6-table) | Slice « table » en premier | Suggestions détaillées | Au choix |
| [S7](#s7-capstick) | Réutiliser Capture Styler | Suggestions détaillées | Modifiée : sans laser ni lampe torche |
| [S8](#s8-import) | Import en deux passes | Suggestions détaillées | Validée |
| [S9](#s9-securite) | Sécurité par défaut | Suggestions détaillées | Validée |
| [S10](#s10-identifiants) | Identifiant canonique des formes | §4 | Modifiée : colonne A |
| [S11](#s11-pokeapi) | Données officielles depuis PokéAPI | §4 | Validée |
| [S12](#s12-noms-valises) | Générateur de noms-valises | §5 | Validée |
| [S13](#s13-reperes-taille) | Repères de taille | §5 | Validée |
| [S14](#s14-visibilite) | Visibilité progressive des informations | §6 | Validée |
| [S15](#s15-niveau-conseille) | Niveau conseillé après une victoire ou une ellipse | §6 | Complétée par tes réponses |
| [S16](#s16-moteur-combat) | Moteur de combat à événements | §6 | Validée |
| [S17](#s17-tirages) | Tirages centralisés | §7 | Modifiée : dés cachés à tous |
| [S18](#s18-cartes-zone) | Cartes de zone dessinées en tuiles | §8 | Validée |
| [S19](#s19-baies) | Durées de pousse des baies | §8 | Modifiée : durées doublées |
| [S20](#s20-apps-smartphone) | Applications du Smartphone en modules | §9 | Validée |
| [S21](#s21-photos) | Barème des photos | §9 | Modifiée : barème modifiable |
| [S22](#s22-autocompletion) | Auto-complétion sans fuite | §11 | Validée |
| [S23](#s23-phobies) | Remplacement des Pokémon phobiques | §13, annexe L | Modifiée par ta réponse ; liste validée le 25/12/2026 |
| [S24](#s24-moderation) | Suivi des suggestions d'amélioration | §13 | Validée |
| [S25](#s25-creation-personnage) | Création en brouillon et liste de départ en données | §14 | Validée |
| [S26](#s26-centre-ranger) | Progression au Centre Ranger | §15 | Modifiée |
| [S27](#s27-movepool) | Génération du movepool d'un Pokémon créé | §16 | Validée |
| [S28](#s28-prix-ct) | Prix des CT | §17 | Modifiée : prix du tableur d'abord |
| [S29](#s29-revente) | Revente des trésors | §17 | Modifiée : prix du tableur d'abord |
| [S30](#s30-journal-ptdr) | Journal des PtdR | §17 | Validée |
| [S31](#s31-source-images) | Source principale accessible depuis le site | §18 | Remplacée : Drive seulement |
| [S32](#s32-recoloration) | Recoloration des chromatiques (après la V1) | §18 | Modifiée : palette ou image Drive |
| [S33](#s33-youtube) | Lecteur YouTube | §19 | Validée |
| [S34](#s34-emploi-du-temps) | Créneaux communs | §20 | Validée |
| [S35](#s35-peche) | Moteur de pêche | Slice 7 | Modifiée : comme le prototype |
| [S36](#s36-cuisine) | Mini-jeu de cuisine | Slice 9 | Validée |
| [S37](#s37-echanges) | Équivalences des échanges avec Crystal | Slice 10 | Modifiée : paliers 2/4/6/8 |
| [S38](#s38-concours) | Notation des concours | Slice 11 | Modifiée : juges seulement |
| [S39](#s39-minage) | Mécanique du minage | Slice 15 | Modifiée : V1 scénario, V2 grille |
| [S40](#s40-football) | Football au tour par tour simultané | Slice 16 | Validée : tour par tour ; jeu à trois lignes (27/12) |
| [S41](#s41-quiz) | Questions de quiz générées depuis les données | Slice 20 | Validée |
| [S42](#s42-casino) | Jetons et jeux du Casino | Slice 21 | Modifiée : sans conversion en V1 |
| [S43](#s43-tour-combat) | Format de la Tour de combat | Slice 22 | Modifiée : règles du fichier, niveaux inchangés |
| [S44](#s44-moteur-action) | Moteur commun des mini-jeux d'action | Slice 23 | Validée |
| [S45](#s45-hameau) | Règles d'investissement du Hameau de lait | Slice 27 | Validée |
| [S46](#s46-lanternes) | Idées pour enrichir les lanternes | Slice 30 | Validée, plus courants d'air |
| [S47](#s47-donjon) | Donjon au tour par tour | Slice 32 | Validée |
| [S48](#s48-enquete) | Enquête et film | Slice 33 | Validée |
| [S49](#s49-cartes-donnees) | Données des cartes dès la V1 | Slice 37 | Validée |
| [S50](#s50-jeu-cartes) | Proposition de jeu de cartes | Slice 37 | Validée (après la V1) |
| [S51](#s51-poke-tactiques) | Poké-tactiques | Slice 38 | Validée, après la V1 |
| [S52](#s52-listes-donnees) | Extraction des listes de données | Annexe G | Validée |

Le tableau des évolutions particulières est en [annexe H](#annexe-h) ; les documents lus le 25/12/2026 en [annexe I](#annexe-i), le schéma des données en [annexe J](#annexe-j) et le glossaire en [annexe K](#annexe-k). Les 15 [nouvelles questions de clarification](#nouvelles-questions) ont reçu tes réponses le 24/12/2026, tout comme le [questionnaire complet](#questionnaire-complet).
<a id="annexe-n"></a>
# Annexe N — Ce qui relève du scénario de Uneon, des prologues ou du site en général

Ajoutée le 28/12/2026 à la demande de l'utilisateur : dans une version ultérieure, les meneurs pourront créer leur propre scénario. Cette annexe trie les décisions déjà prises en trois familles, pour savoir ce qu'il faudra rendre réglable (données d'un scénario) et ce qui reste commun à tous (moteur du site). Classement fait par Claude, à relire ; les questions qu'il soulève sont en N.5.

<a id="n1-general"></a>
## N.1 — Conception générale du site (commune à tout scénario)

- Comptes par pseudonyme, tables, rôles de meneur et de joueur (un meneur peut en nommer un autre), journal, boîte à propositions, mentions, accessibilité, phobies, modes d'affichage (emoji ou libellés, expertise Débutant à Avancé), couleurs du site.
- Fiche de personnage, équipe, sac, PC, Pokédex du personnage (vu, possédé, possédé précédemment), Smartphone et réseau social.
- Combat : formules, d20 des coups multiples et des critiques, statuts, météo, objets en combat (un par tour, sans perdre le tour), case « Auto » réservée au meneur (jamais côté joueur en arène ni en Ligue), simulation et combat officiel, Méga-évolution, Gigamax, Téracristallisation (mécanique).
- Capture (formule 40 × PV perdus / PV max), fuite, scan, Capstick et ses améliorations (mécanique), Pokémon capstické.
- Règles des duels de champion : un duel par challenger contre sa copie du champion, équipe selon les badges du challenger, nombre de Pokémon proposé par le challenger et validé par le meneur, nouvel essai décidé par le meneur, badge au seul vainqueur. Obéissance selon les badges.
- PtdR et leur barème, titres de dresseur (mécanique : le site propose, le meneur attribue), drapeaux de table, notes de scène (`texte à dire` / `texte secret`), profil de scénario par table.
- Mini-jeux en tant que mécaniques : pêche, plantation, camping et cuisine, Atelier, minage, troc, vol, plongée, course-poursuite, lanternes, Ranch, scènes de théâtre, football, Tower Defense, Capture Styler. Leur lieu et leurs données relèvent du scénario (N.2).
- Tournoi entre joueurs (élimination simple, équipes réelles, nombre de Pokémon comme en arène) et mode Nuzlocke par personnage, activable à tout moment.
- Calculateur de dégâts du meneur (V1).
- Après la V1 : mode spectateur, résumé de la séance précédente, dés animés, couverture des types de l'équipe, comparaison de deux Pokémon (meneur), machine de simulation pour s'entraîner hors séance (lieu fourni par le scénario). Échanges entre tables façon GTS après la V1 (31/12) ; pas de recherche globale ; indicateur de présence après la V1. Pas de sondage, de réactions emoji ni de galerie intégrés (votes à l'oral, moments forts publiés par les joueurs sur le réseau social).
- Team des Teams en tant que mécanique : rangs, emprunts, départ possible à tout moment (perte du rang, emprunts rendus) ; police jouée par le meneur.
- Centre Ranger, œufs et éclosion ; partage des dons (Évoli, œufs) : proposé au plus méritant, vote de l'équipe, le meneur tranche.
- Réseau social du jeu (31/12) : PtdR d'une publication décidés par le meneur, visible par défaut des personnages qui ont l'auteur en contact, « J'aime » et commentaires ; pas de PtdR dans les échanges. Repousse, Doux Parfum et objet au sol du jour. Écran de saisie des rencontres par zone. En V1.1, bouton de mise à jour des tableurs.
- Réponses du 31/12 (suite) : PC changé en Centre Ranger avec l'objet Capstick, missions sur liste ; quêtes données visibles dans le Smartphone ; table ensemble dans une seule zone en V1 ; rien sans meneur connecté en V1. Mini-jeux : bouton du meneur pour les passer, même difficulté pour tous en V1.
- Magasin et atelier en tant que mécaniques (31/12) : on n'achète et ne vend qu'en se rendant au magasin, hors combat ; une visite dure tant que sa fenêtre est ouverte ; un achat est refusé sous un plancher de solde ; objets dans l'ordre de la liste des objets à donner, Leurres puis CT en dernier, poche « Trésors » appelée « Exploration » au magasin ; CT revendues à la moitié de leur prix, objets fabriqués revendus à la valeur des objets réellement utilisés, plafonnée au prix de l'objet, et consommés en premier ; un marchand peut payer plus cher certains objets ; l'atelier portable s'ouvre d'un clic sur son objet et ses recettes ne se lisent qu'avec lui (un meneur les lit toujours). Les valeurs relèvent du scénario (N.2).
- Affichage de tout caractère : UTF-8 partout, polices des drapeaux et des emoji, longueurs comptées en points de code, lecture des fichiers par leurs octets ([annexe P](#annexe-p)).
- Centre Pokémon et horloge en tant que mécaniques (31/12) : visite du Centre par le joueur seul, envoi d'une Ball fermée au PC depuis le Centre, objet tenu gardé ou rendu au choix, jour de 6 h à 18 h, avance de l'heure proposée au meneur, rencontres selon l'heure de la table. Les zones qui ont un Centre et les notes de scène relèvent du scénario.
- Le meneur décide toujours en dernier : le site propose, le meneur valide ou modifie.

<a id="n2-uneon"></a>
## N.2 — Propre au scénario de Uneon (données d'une campagne)

- **Région** : zones, lieux, ordre du scénario et prérequis, carte (Canal Terre incliné, Coin Plante-au-feu…), météo constante de certaines zones, rencontres par zone (onglets du tableur, Plaine Conscience avant et après la fin du jeu), drops.
- **Pokédex de Uneon** : Pokémon et formes de Uneon, illustrations, évolutions particulières (annexe H), Métamorph de Uneon et ses hybrides, Silvallié robot, Scalpion brave ou lâche, Tyranocif ressuscité.
- **Arènes** : deux champions par ville (16 badges, Ligue à 8), équipes et niveaux par nombre de badges (11/22/38/49/57/66/73/77), « vraie équipe », paires en duo (Éole/Carolina, Drago/Roy), théâtre du Hameau Diable comme arène (Adèle et Arthéon, scènes et score minimal), Bracelet Téra lié aux types des badges, Leurres d'un type faits d'un badge, badge Draconique en Dragon.
- **Personnages** : rivaux Rose et Luther et leurs voies (dresseuse/artiste, solitaire/rédemption), Évoli de Rose, Athéna (Maîtresse de la Ligue), Conseil des 4, Loupblanc, Sherman, Team des Teams (rangs, Repère φ2, listes « Empruntable », Casino), sbire du train, Charlotte, Cerise, Crystal.
- **Lieux et scènes** : Désert aux ions et Lokhlass prêté de Val Sahérienne à la Route 6 (Volcan Fer), Canal Terre et Tropius prêté, Bateau fantôme, Épave Enture (Mosamort), Mine de rien (et fossiles de Sinnoh), Hameau de lait et ses 8 lieux, Jirachi aux 25 zones, Ranch de Val Sahérienne (Écrémeuh), troc de Sapereau et d'Excavarenne, télésiège Commune Hiver – Hameau Diable, Festival de lanternes, Temple des Zarbi et Monde Distorsion, Celebi au Marais Veur. Hameau : un chantier de plus tous les 3 travailleurs (31/12). Échanges avec Crystal sans limite de nombre. Casino de la Métropole Igone : six jeux, rachat des Pokémon au quart du prix, Pokémon vendus empruntables au Repère φ2.
- **Objets propres** : masques d'Ogerpon, Cartouches de Motisma, Clé USB (Genesect, type de Silvallié robot), Lait Meumeu du Ranch, pépites de l'Épave, recettes de l'Atelier.
- **Fin de partie** : Combat des Légendes, Hoopa, Groudon et Kyogre, drapeau « Partie terminée », tournoi entre joueurs, arène de la Bourgade Âge-Lointain ou du Hameau de lait.
- **Valeurs** fixées pour Uneon sur une mécanique générale : niveaux des champions, effets des zones du Hameau, valeurs des titres, prix et récompenses ; au magasin (31/12) : plancher d'achat à −5 000 PtdR, objets payés 1,5 fois leur prix par le Musée, Motisma de Uneon niveau 25 en vente à la Métropole Igone (10 000 PtdR, chromatique 50 000), dés des drops de chaque zone.

<a id="n3-prologues"></a>
## N.3 — Propre à chaque prologue

- **Prologue 1** (Cité Les Viseurs) : niveau de départ 2, plafond 5 ; Pokémon alliés ou boss sans statistiques, dégâts fixes saisis par le meneur, un combat par joueur.
- **Prologue 2** (Commune Hiver et Mont Struosité) : niveau de départ 1 ; alliés selon les conditions (Charlotte, Cerise, infirmière), tous au niveau 2 si tous les Pokémon sont battus ; Pokémon et personnages récupérés pour former l'équipe ; Combat des Légendes en Gigamax.
- **Campagne** : niveau de départ 5. Heure de départ : 7 h, comme le prologue 2 ; 14 h pour le prologue 1 (01/01/2027).
- **Passage à la campagne (01/01/2027)** : les mêmes personnages continuent, avec leur équipe, leur sac et leurs PtdR ; les Pokémon de l'équipe sous le niveau 5 passent au niveau 5, les autres ne changent pas. Une table joue un prologue, les deux ou aucun : le meneur change le scénario de la table quand il veut, dans l'ordre qu'il veut.
- Réglages déjà prévus par le profil de scénario : niveau de départ, plafond, niveau forcé des sauvages, « non évolués seulement », Poké Balls fournies, capture permise, heure de départ.

<a id="n4-editeur"></a>
## N.4 — Ce qu'un éditeur de scénario devrait permettre (version ultérieure)

- Créer un scénario vide ou à partir d'un scénario existant pris comme base, avec ses profils (prologues, campagne) et leurs réglages.
- Décrire ses zones, lieux, ordre et prérequis, sa carte et ses rencontres.
- Créer ses champions, équipes par nombre de badges, paires, rivaux et PNJ.
- Placer les mini-jeux dans ses lieux, avec leurs données (trésors, recettes, récompenses).
- Définir ses drapeaux, ses notes de scène et sa fin de partie.
- Garder le moteur (N.1) commun et non modifiable.

<a id="n5-questions"></a>
## N.5 — Questions à poser à l'utilisateur au prochain questionnaire

Réponses (questionnaire 153, 28/12) :

- **Pokédex** : un meneur peut ajouter ses Pokémon, classés dans « Pokémon personnalisés » et visibles seulement dans son scénario. De manière générale, il pourra envoyer tout ce qu'il crée pour son scénario dans la boîte à propositions.
- **Univers** : chaque scénario de meneur a son univers, séparé de celui de Uneon.
- **Titres de dresseur et objets** : le meneur peut créer les deux pour son scénario.
- **Règles des champions** (champions par ville, nombre de badges, badges exigés pour la Ligue) : réglables par scénario.
- **Base** (précision du 28/12) : un meneur qui crée son scénario peut partir d'un scénario existant comme base.

- **Partage** (28/12) : un meneur partage son scénario en l'envoyant dans la boîte à propositions.

<a id="annexe-o"></a>
# Annexe O — Questions en suspens et rappels promis

À reposer à l'utilisateur seulement quand il demande de les lister. Quand une question est tranchée, la retirer d'ici et noter la réponse à sa place dans le document (et en I.7).

<a id="o1-questions"></a>
## O.1 — Questions en suspens

1. Les 17 questions sur les effets des capacités (critique, immunités, météo…) : ne pas toucher à ces effets d'ici là.
2. Rival à la première arène.
3. Niveaux gagnés par victoire d'arène.
4. Niveaux comparés pour les PtdR.
5. Illustration de Lévy et Tatia.
6. Limite des changements gratuits de Pokémon en combat.
7. Lieu du combat final.
8. Troc ouvert au joueur, ou au meneur seul.
9. Recherche tolérante du Pokédex et lignes chinoises : réglages à confirmer (ordre des résultats, 6 lettres pour une faute en début de nom).
10. Commune Hiver (V9) en campagne : la répartition actuelle des rencontres ne vaut que pour le prologue 2 ; celle du scénario (rencontres et niveaux) sera saisie dans l'écran de gestion des rencontres par zone (31/12), puis jugée par Claude. D'ici là, le site ne propose la Commune Hiver qu'au prologue 2.
11. Méga-Évolution réservée ou non aux Pokémon ayant fini d'évoluer.
12. Équipes des champions proposées (questionnaire 112) : à valider.
13. Combat sur chaque écran (étape 2 de la V0, 29/12) : 7 hypothèses de « Code » à valider (voir I.7) ; et relecture du journal de la table toutes les 4 s dans le code, contre 10 s écrites dans la doc : laquelle garder ?
14. Magasin et drops (slice 5, 30/12) : hypothèses de « Code » restées sans réponse (voir I.7) : zones de départ V1 / V8 / V9 ; Arlequin sans effet sur les ventes ; objet sans prix invendable ; objet unique déjà possédé jamais tiré.
15. Magasin (31/12) : hypothèses de « Code » à valider : la valeur d'un objet fabriqué est plafonnée au prix de l'objet ; les objets déjà dans les sacs comptent comme non fabriqués ; un objet fabriqué donné à un autre personnage reste fabriqué ; « en combat » = un combat de la table commencé et pas terminé ; Motisma acheté : sexe au hasard, mis dans l'équipe s'il y a une place, sinon au PC avec le Capstick, sinon gardé dans sa Ball fermée.
16. Emoji (31/12) : garder les emoji de l'appareil, la police du site ne servant que pour ceux qu'il ne connaît pas (réglage en place dans le site depuis le 31/12), ou les mêmes emoji pour tous (2 Mo téléchargés dès le premier emoji, 185 signes de texte colorés) ?
17. Longueurs (31/12) : compter les limites en points de code comme la base et refuser un texte trop long (proposé), ou garder `maxLength` tel quel (il compte un emoji pour deux et peut couper un drapeau) ?
18. Écritures sans police sous Windows (31/12) : 33 673 caractères restent des carrés vides (écriture sigillaire, tangoute, hiéroglyphes étendus…) ; les laisser ainsi (proposé), ou télécharger une police par écriture à la demande ?
19. Bouton de la V1.1 qui met à jour les tableurs à partir du site (31/12) : quels tableurs et quelles données, et qui a le bouton ?
20. Méga-évolution, lecture de « Code » à valider (01/01/2027) : ce que Partage Force, Partage Garde, Astuce Force ou Permuvitesse ont fait gagner ou perdre à une statistique s'ajoute à celle de la Méga ; sans forme Méga dans le Pokédex, le Pokémon retrouve ses propres types ; Téracristallisé puis méga-évolué, il garde le type du badge, et son STAB vient des types de la Méga et du badge.
21. Carte de zone et Smartphone (étape 7 de la V0, 01/01/2027) : hypothèses de « Code » à valider : cartes dessinées par le code, soignées seulement pour V1, R1, V2, R2, V3 et R3 ; seule une fuite ramène en arrière (ni une défaite, ni « Terminer la rencontre »), et les autres participants ne reculent pas ; la météo reste d'une zone à l'autre jusqu'à ce que le meneur la change (tirage par jour et par zone : V0.5) ; un joueur ne voit les PNJ que dans les zones visitées ; Épave Enture, Sinnoh et Monde distorsion ne sont nommés aux joueurs qu'après leur visite ; la base ne vérifie pas les obstacles ; les zones visitées ne reviennent pas en arrière avec un point de restauration. Les +1 h et +8 h proposées ne s'additionnent pas. Un meneur ne peut pas non plus déplacer un personnage dont la rencontre n'est pas finie (refus du site ; la base ne le refuse qu'au joueur).
22. Titres (02/01/2027), hypothèses de « Code » à valider : Complice = un autre Pokémon de son camp sur le terrain ; Policier = case « membre d'une Team » à la préparation ; Chanceux = une face du d20, ±5 sur les effets, paralysie 20 %, dégel 25 % ; Prof = Sommeil un tour de plus, Gel et Confusion un de plus au maximum ; Infirmier = objets et baies, Rappel à 3/4, ni capacités ni camping ; Collectionneur compte équipe, PC et Balls fermées ; Évolueur vaut aussi avec une pierre ; Pillard et Ranger = plage bonus d'un sixième du dé, Pillard vise le quart des objets les plus rares ; Arlequin = gains proposés par le site seulement ; Partenaire = premier de l'équipe quand le titre est donné, toutes les statistiques, PV compris ; Maudit = plage bonus de (niveau de Menos) centièmes du dé, capture ±(5 + niveau/5) ; Touriste = Pokémon officiels ; aucune proposition pour un PNJ.
23. Slice 10 (02/01/2027), hypothèses de « Code » à valider : un PNJ avec une fiche est au répertoire d'office, sans lieu il compte comme présent ; amitié : 10 pour le numéro, +5 par combat, +10 par échange, +15 par quête ; un appel de PNJ sonne sans texte ; échange : 6 Pokémon et 20 objets au plus par côté, l'objet tenu part avec le Pokémon ; Crystal : hors de la Métropole Igone, seulement avec un Pokémon du PC ; quêtes : œuf éclos quand le meneur le dit jusqu'à la slice 19 ; publications : 30 PtdR proposés, +20 avec un Pokémon, +100 légendaire, ×2 chromatique, +10 par « J'aime », puis 5 % par jour pendant 7 jours de jeu, un dixième de plus par « J'aime ».
24. Slices 17 et 18 (02/01/2027), hypothèses de « Code » à valider : espèces du Pokédex de Uneon et de Sinnoh hors formes spéciales ; zones visitées plus la suivante, jamais une zone sans hautes herbes ; « Leurre d'un type » : un badge prêté à la fois, rendu à la fin du combat suivant ; type Stellaire pour Terapagos seulement ; une Méga ou une Gigamax vue en combat entre au Pokédex comme « vue ».
25. Slice 19 (02/01/2027), hypothèses de « Code » à valider : niveaux : +1 par jour de jeu au Centre, +2 en mission, jamais au-dessus de la moyenne de l'équipe ni du niveau conseillé, 30 jours au plus pour une horloge avancée d'un coup, notés au journal sans annonce ; missions : 3 à 6 par jour (une par Ranger dans ces bornes), de types différents, 2 à 5 places, 1 à 3 jours, rejointes seulement le jour où elles sont proposées, envoi de partout avec le Capstick, personnages des joueurs seulement ; récompense : 20 PtdR + 5 par badge, par Pokémon et par jour, ×1,5 pour le type recherché, 10 % par jour d'un objet de la zone, à récupérer dans un Centre Pokémon ou avec le Capstick amélioré au Centre Ranger 8 ; 36 petites missions inventées par « Code », à relire ; œufs : sexes opposés, ou Métamorph avec n'importe qui, aucun Pokémon en mission, premier stade de la famille ; éclosion : 5 cycles officiels = 1 jour de jeu (4 jours d'habitude, 1 pour Magicarpe, 8 pour les Draco), deux fois plus vite avec Corps Ardent, Armumagma ou Turbine, le joueur lit une phrase sans le nombre de jours, le meneur peut le changer ; autres tables : 12 Pokémon au plus, sans nom, dresseur ni table. Question : la réponse du 25/12/2026 donnait aux formes de Uneon les groupes d'œufs du classeur ; d'après « Code », le classeur n'en contient pas, et il prend ceux de l'espèce officielle du même numéro : est-ce bon ?

<a id="o2-rappels"></a>
## O.2 — Rappels promis

- Étiquettes d'illustrations ; propositions de mots-clés du filtre de phobies ; tour des fiches du Pokédex ; propositions d'affichage du sac ; sélecteur de dispositions.
- « — » pour les puissances non numériques, une fois chaque capacité validée.
- Seuils d'épice 40/70 de la cuisine, à simuler.
- V0.5 : demander à l'utilisateur sa liste de musiques de base (adresses YouTube par zone et par situation).
- Talents et objets tenus dans le calculateur de dégâts, quand ils seront faits.
- Après la V1 : liste des textes d'infobulles à résumer.
- En V1.1 : « Il me manque « Lance électrique » (lien mort) et « Masques » (absent du tableur) ».
- En V1.1 : vérifier l'affichage de tous les caractères dans le site et décider des correctifs de l'[annexe P](#annexe-p) (liste V1.1 du §3 bis) ; le réglage de polices est déjà en place depuis le 31/12 ; reposer alors les trois questions d'O.1 sur les emoji, les longueurs et les écritures sans police.

<a id="annexe-p"></a>
# Annexe P — Caractères, emoji et encodage : ce qu'il faut faire pour que tout s'affiche

Ajoutée le 31/12/2026 à la demande de l'utilisateur, après un essai. **La page d'essai a été supprimée le jour même, à sa demande** ; cette annexe en garde la description, la méthode et les résultats. Une page temporaire (adresse du site suivie de `?essai=caracteres`) écrit le fichier `caracteres-unicode-18.0-complet.txt` (tous les caractères d'Unicode 18.0 : 172 806 caractères et 3 963 emoji, dont 270 drapeaux ; 7,4 Mo, 178 892 lignes), puis le contenu d'un fichier `.txt` et d'un document `.docx` téléversés, chacun affiché par son propre bouton. Le texte de référence est caché derrière un bouton : rien n'en est téléchargé avant l'appui, qui le télécharge et l'écrit dans la page. Un bouton « Vérifier l'affichage » mesure, dans le navigateur qui affiche la page, ce qui est réellement dessiné.

L'essai est dans un dossier à part (worktree `PokemonUneonSite-essai-caracteres`, branche `essai-caracteres`), ni commité ni fusionné ; seul le réglage de polices a été repris dans le site ([P.10](#p10-reprise)). Vérifié le 31/12/2026 sous Windows 11 dans Chrome 159, Edge 159 et le navigateur intégré de VS Code 1.151.1 (Chrome 150) ; pas dans Firefox ni Safari, ni sur Mac ou téléphone ([P.9](#p9-limites)). Ce qu'il reste à décider est en [O.1](#o1-questions).

<a id="p1-regles"></a>
## P.1 — Les règles, en bref

1. **Encodage** : tout est en UTF-8. Un texte qui vient d'ailleurs (fichier téléversé, réponse d'un serveur) est lu par ses octets (`arrayBuffer`) et décodé par le site (`TextDecoder`) : le navigateur ne devine jamais l'encodage.
2. **Polices** : toute liste de polices commence par `var(--font-flags)` et finit par `var(--font-emoji)`, juste avant la famille générique. Sans la première, un drapeau s'écrit en lettres sous Windows ; sans la seconde, un emoji plus récent que le système est un carré vide.
3. **Champs** : un champ d'une ligne supprime les sauts de ligne, un champ de plusieurs lignes les ramène à LF, les autres éléments rendent le texte tel quel. Un dessin (`canvas`) attend les polices avant d'écrire.
4. **Ce que le système dessine lui-même** (infobulle `title`, `alert`, titre de l'onglet, liste ouverte d'un `select`) ignore les polices du site : ne pas compter sur un drapeau à ces endroits.
5. **Longueurs** : `maxLength` compte des unités UTF-16, la base des points de code, le lecteur des caractères entiers. Une limite se vérifie en points de code, comme la base, et un texte ne se coupe jamais au milieu d'un emoji.
6. **Base** : écarter U+0000 et les moitiés de paire isolées avant l'envoi ; comparer deux textes après `normalize("NFC")`.
7. **Gros textes** : les écrire par tranches (`content-visibility: auto`) et ne pas garder des milliers de morceaux d'une grande chaîne.
8. **Vérifier par la mesure**, sans capture d'écran ([P.8](#p8-mesure)).

<a id="p2-encodage"></a>
## P.2 — Encodage : lire un texte sans le changer

- **La page** : `<meta charset="UTF-8">` en tête de `index.html`. La page d'essai affiche l'encodage que le navigateur a retenu (`document.characterSet`) : UTF-8 dans les trois navigateurs.
- **Un texte chargé par le site** : `fetch`, puis `response.arrayBuffer()`, puis `new TextDecoder("utf-8")`. Le texte n'arrive à la page que sous forme de chaîne JavaScript ; jamais par un `Blob` affiché dans un cadre, jamais avec un encodage déduit d'un en-tête.
- **Pourquoi** (constat transmis par l'utilisateur le 31/12, fait sur un autre projet) : dans le navigateur intégré de VS Code 1.151 (Electron 43, Chrome 150), `Response.blob()` donne au contenu le type `text/plain` sans le `charset=utf-8` de l'en-tête ; un cadre qui affiche ce contenu le lit alors en Windows-1252 (« Ã© » à la place de « é »). Chrome et Edge gardent le charset. S'il faut vraiment afficher une réponse dans un cadre, lui redonner le type exact de l'en-tête.
- **Un fichier texte téléversé** (`texte.ts` de l'essai) : lire `file.arrayBuffer()`, puis reconnaître l'encodage dans cet ordre : la marque d'ordre des octets (UTF-8, UTF-16, UTF-32), qui dit l'encodage et n'est pas gardée dans le texte ; sinon UTF-8 si tous les octets y sont valides (décodage strict, `fatal: true`) ; sinon UTF-16 sans marque (un octet sur deux vaut zéro) ; sinon Windows-1252, l'encodage des anciens fichiers de Windows. Les octets illisibles deviennent « � » (U+FFFD) et sont comptés, pour le dire à l'utilisateur.
- **Fins de ligne** : CR LF (Windows) et CR seul (ancien Mac) sont ramenés à LF à la lecture ; un navigateur ne va pas à la ligne sur un CR seul.
- **Preuve sans image** : l'empreinte SHA-256 du texte lu, réécrit en UTF-8, est celle du fichier, et le texte relu dans la page (`textContent`) a la même. Mesuré pour le texte de référence : identique, octet pour octet.
- **Dans le code** : un caractère rare dont dépend un test s'écrit par son code (`"\u{1F1EB}\u{1F1F7}"` pour le drapeau de la France), pour ne dépendre ni de l'encodage du fichier source ni de l'éditeur.

<a id="p3-polices"></a>
## P.3 — Polices : drapeaux, emoji et signes de texte

**Avec les polices actuelles du site** (`Aptos, "Segoe UI", sans-serif`), sous Windows 11 : sur les 3 963 emoji, 3 682 sont dessinés en image ; les 262 drapeaux de pays et de régions s'écrivent en lettres (« FR »), car Windows n'en a aucun ; 19 sont des carrés vides (les 9 emoji d'Emoji 18.0 et leurs variantes de couleur de peau, plus récents que le système). La police de drapeaux du site (`Twemoji Country Flags`) ne servait qu'aux éléments de classe `.flag`.

**Réglage vérifié dans l'essai** (`src/styles.css`, à la racine) :

```
--font-flags: "Uneon Missing Flags", "Twemoji Country Flags";
--font-emoji: "Uneon Windows Symbols", "Uneon Windows Emoji", "Uneon Emoji";
font-family: var(--font-flags), Aptos, "Segoe UI", var(--font-emoji), sans-serif;
```

| Police déclarée (`@font-face`) | Source | Caractères couverts (`unicode-range`) | Rôle |
|---|---|---|---|
| `Twemoji Country Flags` | Fichier du site, 78 Ko (déjà présent) | Lettres de pays, drapeau noir et ses étiquettes | Dessine les drapeaux, que Windows n'a pas. |
| `Uneon Missing Flags` | Extrait de Noto Color Emoji, 10 Ko | Lettres de pays C et Q | Le drapeau de Sercq (CQ, Emoji 16.0) manque à la police précédente, qui l'écrit en lettres. Placée avant elle ; dessine aussi les îles Cocos (CC). |
| `Uneon Windows Symbols` | `local("Segoe UI Symbol")` | 17 signes de texte : ↔ ↕ ☠ ♀ ♂ ⚕ ⚖ ⚧ ⛓ ✈ ❄ ❤ ➡ et quatre autres | Garde ces signes, écrits seuls, en texte comme aujourd'hui. |
| `Uneon Windows Emoji` | `local("Segoe UI Emoji")` | Emoji par défaut, les 26 signes qui entrent dans des suites, couleurs de peau, U+200D, U+FE0F | Toute suite que Windows connaît s'arrête ici : rien n'est téléchargé pour elle. |
| `Uneon Emoji` | `local("Apple Color Emoji")`, `local("Noto Color Emoji")`, sinon fichier du site (Noto Color Emoji, 2 Mo, licence OFL 1.1) | Emoji par défaut, couleurs de peau, U+200D ; sans U+FE0F | Dessine les emoji que l'appareil ne connaît pas. |

Résultat mesuré : 3 963 emoji sur 3 963 dessinés en image, 270 drapeaux sur 270, aucun des 207 signes de texte ne change d'aspect, et les 2 Mo ne sont téléchargés que si la page contient un emoji que l'appareil n'a pas.

| Ce que la page contient | Polices téléchargées |
|---|---|
| Du texte, des signes de texte, des emoji connus de l'appareil | Aucune |
| Un drapeau, ou le drapeau noir (base des drapeaux d'Angleterre, d'Écosse et du pays de Galles) | `TwemojiCountryFlags.woff2` (78 Ko) |
| Un drapeau dont le code contient C ou Q (Canada, Chine, Qatar…) | Plus `NotoColorEmojiFlagsCQ.woff2` (10 Ko) |
| Un emoji d'Emoji 18.0 | Plus `NotoColorEmoji.woff2` (2 Mo) |

**Ce que la mesure a appris du navigateur** (Chrome et Edge 159, navigateur de VS Code) :

- Une police est choisie pour un caractère entier, tel que le lecteur le voit (un drapeau, une famille, une lettre et ses accents) : elle ne le dessine que si tous ses codes sont dans la plage qu'elle déclare.
- **Une police du site est téléchargée dès qu'un seul code d'un caractère est dans sa plage**, même si elle ne le dessinera pas. Avec U+FE0F ou les signes ♀ ♂ ❤ dans la plage de la police de 2 Mo, un cœur rouge, une touche « 1 » ou une coureuse la faisaient télécharger pour rien. D'où U+FE0F hors de sa plage, et la police d'emoji de Windows nommée avant elle.
- Pour un signe demandé en emoji (suivi de U+FE0F), le navigateur saute les polices de texte de la liste : « © » suivi de U+FE0F sort en image, même si Aptos a le signe.
- Nommer une police d'emoji pour des signes de texte les colore : 185 signes sur 207 changeraient d'aspect, dont ♀ et ♂, utiles au site. La plage d'une police d'emoji ne contient donc que les caractères qui sont des emoji par défaut (propriété `Emoji_Presentation` d'Unicode), et les 17 signes des suites passent d'abord par la police de symboles.
- Extraire une partie d'une police peut lui faire perdre ses couleurs : `subset-font` a donné des glyphes vides (tables de couleur perdues). L'extrait de 10 Ko est fait avec fontTools (`pyftsubset --unicodes=U+1F1E8,U+1F1F6`), qui les garde.

**Polices écrites à la main** : `pre`, `code`, `kbd` et `samp` reçoivent du navigateur sa police « monospace », qui ne connaît ni les drapeaux ni les emoji récents (mesuré : drapeaux en lettres, emoji d'Emoji 18.0 absent). Règle ajoutée dans l'essai : `pre, code, kbd, samp { font-family: var(--font-flags), ui-monospace, Consolas, "Courier New", var(--font-emoji), monospace; }` ; même correction pour `.flag` et `input.color-code`. Aucune taille du site ne change (mesuré : ces blocs ont déjà une taille écrite) ; seul un bloc sans aucune taille passerait de 13 px à 16 px, le navigateur ne réduisant que « monospace » seul.

**Autre réglage essayé, non retenu par défaut** : « mêmes emoji pour tous » (toute la plage de Noto Color Emoji). Même dessin sur tous les appareils, mais 2 Mo téléchargés dès le premier emoji et 185 signes de texte colorés. La page d'essai permet de comparer les trois réglages (boutons « Polices »).

<a id="p4-champs"></a>
## P.4 — Types de champs : ce que chacun fait du texte

Le même échantillon a été placé dans chaque type de champ : lettres accentuées (dont un accent écrit à part), drapeau de pays, drapeau de région, famille, couleur de peau, touche, emoji d'Emoji 18.0, cœur, signes ☺ ✔, deux caractères hors du plan de base, hébreu et arabe ; trois lignes finies par CR LF, par CR seul et par rien. Avec le réglage de P.3, dans les douze champs mesurés : drapeaux et emoji en image, signes restés du texte, aucune lettre sans police.

| Champ | Texte rendu par le champ | À savoir |
|---|---|---|
| Paragraphe, cellule de tableau, bouton | Inchangé | React écrit le texte tel quel : « & », « < » et « > » ne demandent rien. |
| `pre`, `code` | Inchangé | Police à reprendre (P.3). |
| `input` d'une ligne | Sauts de ligne supprimés | La tabulation est gardée. |
| Texte d'attente (`placeholder`) | Inchangé | Sa police est celle du champ. |
| `textarea` | CR LF et CR seul ramenés à LF | Un texte enregistré avec CR LF ne sera pas égal à ce que rend le champ : comparer après la même conversion. |
| `select` | Inchangé | La liste ouverte est dessinée par le navigateur : à regarder. |
| Zone modifiable (`contenteditable`) | Inchangé à l'affichage | La saisie n'a pas été essayée. |
| Dessin (`canvas`) | Sans objet | N'attend pas les polices et n'hérite pas de la liste : lui donner la liste complète (`getComputedStyle(…).fontFamily`) et dessiner après `document.fonts.load(police, texte)`. |
| Texte d'un SVG | Inchangé | Hérite des polices de la page. |
| Texte long écrit tel quel | Inchangé | `white-space: pre-wrap` garde lignes, tabulations et espaces ; `overflow-wrap: anywhere` empêche un mot sans espace de déborder ; `unicode-bidi: plaintext` donne à chaque ligne son sens (hébreu, arabe). |
| Champ libre avec `dir="auto"` | Sans objet | Le sens d'écriture suit le premier caractère saisi. À regarder. |
| Infobulle `title`, `alert`, titre de l'onglet | Sans objet | Dessinés par le système : les polices du site n'y ont aucun effet. À regarder ; sous Windows, un drapeau devrait y rester en lettres. |

<a id="p5-longueurs"></a>
## P.5 — Longueurs et limites

| Texte | Unités UTF-16 (`length`, `maxLength`) | Points de code (`char_length` de la base) | Caractères pour un lecteur |
|---|---|---|---|
| « é » en un code (U+00E9) | 1 | 1 | 1 |
| « é » en deux codes (e, puis U+0301) | 2 | 2 | 1 |
| Drapeau de la France | 4 | 2 | 1 |
| Famille de quatre personnes | 11 | 7 | 1 |
| Drapeau de l'Écosse | 14 | 7 | 1 |

- `maxLength={10}` avec trois drapeaux saisis garde deux drapeaux et une lettre de pays seule (mesuré) : le navigateur ne coupe pas une paire d'unités, mais coupe un drapeau en deux.
- `varchar(5)` et `left()` de la base coupent par points de code : même défaut.
- Règle proposée : compter en points de code côté site (`Array.from(texte).length`) pour annoncer la même limite que la base ; refuser un texte trop long plutôt que le couper ; et s'il faut couper (aperçu, titre), couper entre deux caractères entiers avec `Intl.Segmenter` (`granularity: "grapheme"`).

<a id="p6-base"></a>
## P.6 — Base de données

Mesuré sur une base locale (PGlite : PostgreSQL, encodage UTF8) ; la base hébergée n'a pas été interrogée.

- Le texte de référence entier fait l'aller-retour à l'identique dans une colonne `text` et dans un `jsonb` (6 619 307 caractères, 7 409 054 octets).
- **U+0000** est refusé, dans une colonne `text` (« invalid byte sequence for encoding "UTF8": 0x00 ») comme dans un `jsonb` (« unsupported Unicode escape sequence ») : à retirer ou refuser avant l'envoi.
- **Une moitié de paire isolée** (U+D800 à U+DFFF, fruit d'une coupe au milieu d'un emoji) devient « � » sans erreur dans un paramètre de texte, et fait refuser un `jsonb`. `texte.isWellFormed()` la détecte, `toWellFormed()` la remplace.
- `char_length` compte des points de code (drapeau : 2 ; famille : 7).
- « é » en un code et « é » en deux codes sont deux textes différents pour la base : comparer et chercher après `normalize(…, NFC)` côté base, `texte.normalize("NFC")` côté site (pseudonymes, noms, recherche).
- Le tri par défaut de la base locale suit les octets (« Zoé, abc, eau, oeuf, zèbre, Étoile, éclair, Œuf ») : quand un ordre est montré, trier côté site avec `Intl.Collator("fr")`. `ilike 'é%'` trouve bien « Étoile » et « éclair ».

<a id="p7-fichiers"></a>
## P.7 — Fichiers téléversés et gros textes

- Le type d'un fichier se reconnaît à ses premiers octets (« PK », 3, 4 : une archive ZIP, donc un `.docx`), pas à son extension ni au type annoncé.
- Rien d'un fichier n'est écrit dans la page avant l'appui sur son bouton « Afficher le contenu » ; un autre fichier mis à sa place repart masqué.
- **`.docx`** (`docx.ts` de l'essai, sans bibliothèque) : une archive ZIP dont le texte est dans `word/document.xml` (nommé par `_rels/.rels`), décompressé par le navigateur (`DecompressionStream("deflate-raw")`) et lu au fil de l'eau. Un paragraphe est une ligne ; la tabulation (`w:tab`), le saut de ligne (`w:br`), le trait d'union insécable et le trait d'union conditionnel sont des éléments, remis en caractères ; les cellules d'un tableau sont séparées par des tabulations ; le texte supprimé en suivi des modifications et les codes de champ sont ignorés.
- **Ce que Word change** (`caractères.docx` de l'utilisateur, fait depuis le texte de référence : 3,5 Mo, 65 Mo de XML, 178 892 paragraphes) : 7 lignes sur 178 892 diffèrent. Word a remplacé par une espace « � » (U+FFFD, trois fois) et U+FFF9 à U+FFFC ; il a transformé quatre caractères de sens d'écriture (U+202A, U+202B, U+202D, U+202E) en éléments, que la lecture remet en caractères. Tout le reste est identique, emoji et drapeaux compris. Le fichier `.txt` téléversé est identique au texte de référence. Lecture : moins d'une seconde pour le `.txt`, moins de trois pour le `.docx`.
- **Écrire 7 Mo dans la page** : 448 tranches de 400 lignes, chacune avec `content-visibility: auto` : le navigateur ne met en page que les tranches proches de l'écran. Un caractère sans police lui coûte quelques millisecondes (il cherche une police de secours), et le texte en a des dizaines de milliers.
- **Mémoire** : un morceau découpé d'une grande chaîne (`slice`) garde la chaîne entière en mémoire ; 200 000 morceaux gardés ont dépassé 4 Go. Le texte lu est copié dans un tampon (`Uint16Array`).
- **Vitesse** : ajouter des chaînes bout à bout à chaque morceau lu (`reste + morceau`) rendait la lecture dix fois plus lente (20 s au lieu de 2) ; `[reste, morceau].join("")` l'évite.

<a id="p8-mesure"></a>
## P.8 — Vérification : la méthode et ses résultats

**Méthode, sans image** (`mesures.ts` de l'essai) :

- Chaque caractère est dessiné seul sur un dessin caché (`canvas`), avec les polices de la page, et ses pixels sont comparés à ceux du « carré vide » que le navigateur dessine pour un caractère sans police (obtenu avec trois codes qu'Unicode n'a pas attribués).
- Un emoji est dessiné en rouge pur : une image garde ses couleurs, un signe de texte prend le rouge. Celui qui semble le prendre est redessiné en bleu : identique, c'est un emoji rouge par nature (un cœur, des lèvres).
- Une suite que la police ne connaît pas (drapeau, famille, couleur de peau) est aussi large que ses morceaux mis côte à côte.
- Recoupement avec ce que déclare le navigateur (protocole de débogage, `CSS.getPlatformFontsForNode`) : 1 641 caractères pris aux limites entre « dessiné » et « sans police », aucun désaccord ; les 3 963 emoji de la planche sont chacun dessinés par une seule police, une police d'emoji.

**Pièges rencontrés** :

- Une empreinte trop faible des pixels (8 bits utiles pour un texte noir) prenait un caractère dessiné sur 256 pour un carré vide : l'empreinte mélange désormais tous les bits de chaque pixel.
- Un emoji peut être fait de deux glyphes d'une même police (poignée de main à deux couleurs de peau) : le bon critère est « une seule police », pas « un seul glyphe ».
- Un diacritique écrit seul se colle au caractère qui le précède : chaque sonde est isolée.
- Modifier un fichier source pendant une mesure recharge la page (serveur de développement) et efface ce qui était mesuré.

**Résultats du 31/12/2026** (Windows 11, réglage de P.3) :

| Mesure | Chrome 159 | Edge 159 | Navigateur intégré de VS Code 1.151.1 (Chrome 150) |
|---|---|---|---|
| Tests de la page réussis | 10 sur 10 | 10 sur 10 | 10 sur 10 |
| Encodage de la page | UTF-8 | UTF-8 | UTF-8 |
| Texte de référence relu dans la page | Identique au fichier | Identique au fichier | Identique au fichier |
| Emoji dessinés en image | 3 963 sur 3 963 | 3 963 sur 3 963 | 3 963 sur 3 963 |
| Drapeaux dessinés en image | 270 sur 270 | 270 sur 270 | 270 sur 270 |
| Caractères dessinés | 138 711 sur 172 806 | 138 711 sur 172 806 | 138 712 sur 172 806 |
| Caractères qui ne dessinent rien, comme prévu (espaces, mise en forme) | 421 | 421 | 420 |
| Caractères sans police sur cet appareil | 33 673, dans 93 blocs | 33 673, dans 93 blocs | 33 673, dans 93 blocs |
| Fichiers `.txt` et `.docx` de l'utilisateur | Affichés, emoji en image | Affichés, emoji en image | Affichés, emoji en image |
| Erreurs dans la console | Aucune | Aucune | Aucune |

Les mêmes dix tests passent aussi dans Chrome sur le site construit (`npm run build`, puis `vite preview`) : la compression des feuilles de style garde les règles de polices.

Pour relancer, dans le dossier de l'essai :

Commandes de l'essai, pour mémoire (la page et ses tests Playwright sont supprimés, elles ne marchent plus telles quelles) :

- `npx playwright test -c playwright.essai.config.ts` : Chrome puis Edge, quatre minutes environ chacun. `ESSAI_TXT` et `ESSAI_DOCX` nomment deux fichiers à téléverser ; `ESSAI_URL` nomme un site déjà servi (le site construit).
- `node tests-essai/vscode.mjs` : les mêmes tests dans le navigateur intégré de VS Code. Le script ouvre un second VS Code, avec un profil à lui (rien de celui de l'utilisateur n'est lu ni écrit) et un port de débogage, y ouvre la page par la commande `workbench.action.browser.open`, lance les tests sur cette page puis referme ce VS Code. À la main, il suffit d'ouvrir la page dans le navigateur de VS Code et d'appuyer sur « Vérifier l'affichage ».
- `npx vitest run src/essai` : 28 tests unitaires (lecture d'un texte, d'un `.docx`, comparaison).

<a id="p9-limites"></a>
## P.9 — Limites, et ce qui n'est pas vérifié

- **33 673 caractères n'ont aucune police sous Windows 11** et restent des carrés vides, dans 93 blocs sur 358. Ce sont surtout des écritures anciennes, ou entrées depuis peu dans Unicode : écriture sigillaire chinoise (Seal, 11 328), tangoute (7 060 avec ses composants), idéogrammes de l'extension J (4 298), hiéroglyphes égyptiens étendus (3 995), jurchen (965), SignWriting (672), khitan (476) ; et quelques caractères ajoutés récemment à des écritures vivantes (tibétain 4, hébreu 2, arménien 1, un signe de monnaie). Le texte lui-même est intact (il se copie et s'enregistre) ; seul le dessin manque. Les afficher demanderait une police par écriture, téléchargée à la demande comme celle des emoji.
- Un seul caractère visible ne dessine rien : U+FFFC, qui tient la place d'un objet inséré.
- **Non vérifié** : Firefox, Safari, macOS, iPhone, Android. Les deux polices de Windows (`local(…)`) n'y existent pas et sont ignorées ; `Uneon Emoji` y devient la police d'emoji du système. Le dessin des drapeaux par la police Twemoji y est attendu, pas mesuré.
- **À regarder, non mesurable** : l'infobulle `title`, la fenêtre `alert`, le titre de l'onglet et la liste ouverte d'un `select`, que le système dessine.
- La base hébergée (Supabase) n'a pas été interrogée : les mesures de P.6 viennent d'une base locale.
- Le drapeau de Sercq vient d'un extrait de Noto : son dessin diffère un peu de celui des autres drapeaux (Twemoji).

<a id="p10-reprise"></a>
## P.10 — Reprise dans le site (faite le 31/12/2026)

- **Repris dans le site le 31/12/2026**, à la demande de l'utilisateur : dans `src/styles.css`, les deux variables, les cinq `@font-face`, la règle `pre, code, kbd, samp`, `.flag` et `input.color-code` ; dans `src/assets/`, `NotoColorEmoji.woff2`, `NotoColorEmojiFlagsCQ.woff2` et `NotoColorEmoji.LICENSE.md`. Le contrôle de poids (`npm run budget`) passe sur l'essai construit, et les polices ne sont téléchargées qu'au besoin.
- **Supprimé le 31/12/2026** : la page d'essai, sa copie du texte de référence et ses tests Playwright. Restent dans le worktree, non commités, les outils ci-dessous, pour la V1.1.
- **Réutilisable** : `texte.ts` (lecture d'un fichier texte), `docx.ts` (texte d'un `.docx`), `mesures.ts` (mesure de l'affichage).
