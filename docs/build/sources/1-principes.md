# Document de consignes — Complétion de « Capture Styler »

> **Statut : document à valider. Aucun code, aucune dépendance et aucune base de données ne sont modifiés par cette étape.**

## Décisions provisoires enregistrées

- Backend : choix laissé à l'implémenteur, en privilégiant la solution la plus adaptée.
- Smartphone : les joueurs pourront choisir entre les deux versions proposées.
- Capture Styler : choix de l'architecture PeerJS/backend laissé à l'implémenteur.
- Import initial : **Pokédex uniquement**.
- Première tranche verticale : **socle + authentification + groupes**.
<!--docx after="Première tranche verticale"-->
- Tables : un joueur peut faire partie de plusieurs tables en même temps.
- Synchronisation : le temps réel est prioritaire sur le fonctionnement hors ligne.
- Smartphone : les deux apparences (v1 et v2) sont codées, chaque utilisateur choisit la sienne.
- Noms-valises : générés selon la définition d'un mot-valise (« portmanteau » en anglais).
- Capture Styler : reprendre ce qui existe dans `capture-styler-autonome.html`, sans mode laser ni lampe torche (S7).
- Validées telles quelles : S3 (interface de traduction pour le meneur), S8 (rapport d'import), S9 (vérification côté serveur). S1, S2, S4, S5 et S6 sont laissées au choix de l'implémenteur.
<!--/docx-->

Ce document transforme les ressources fournies en plan d'implémentation progressif pour un site multijoueur inspiré des jeux Pokémon, utilisé pour une partie de jeu de rôle sur table. Il privilégie des modules indépendants afin qu'une modification ultérieure sur un mini-jeu, un écran ou une mécanique n'oblige pas à reprogrammer le reste.

<!--docx after="Ce document transforme"-->
**Mise à jour du 24/12/2026.** `a_coder.pdf` a été relu en entier : toutes ses exigences sont maintenant reprises dans ce document (sections 13 à 20, slices 13 à 38, annexes A.6, A.7, F et G). Les nouvelles suggestions (S10 à S52) sont placées dans leur contexte et résumées, avec un lien vers chacune, à la toute fin du document. Le socle (Vite + React + Supabase), l'import du Pokédex et ses tests existent déjà dans le dépôt ; ce qui est marqué « à valider » ne doit pas être codé avant ta validation.
<!--/docx-->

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
<!--docx after="Dossier Pokémon Uneon/"-->
- `public/peche-minijeu.html` : prototype existant du mini-jeu de pêche, à reprendre dans la slice 7 (S35).
- Références externes citées par `a_coder.pdf` : Bulbapedia, Poképédia et Serebii (noms étrangers, tailles, masses, familles d'évolution), Pokémon Showdown Damage Calculator et la page « Calcul des dégâts » de Poképédia (évolution future du calcul), The Spriters Resource — Pokémon Platine (sprites des cartes de zone).
- Dossiers Google Drive cités dans `a_coder.pdf` : images générales (source secondaire), personnages pouvant être pris par les protagonistes, Pokémon parasités par Métamorph de Uneon, Mechas, apparences du Smartphone et coordinateurs de concours.
<!--/docx-->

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
<!--docx after="Un déploiement compatible GitHub Pages."-->
- Un filtre de phobies par utilisateur (bestioles, clowns, faucheuse, squelettes, etc.) qui floute les illustrations des Pokémon concernés.
- Une section anonyme « Proposez des améliorations ».
- Une fiche de personnage complète (création guidée, équipe de 6, sac, badges, PtdR, CT) et un Smartphone individuel par personnage.
- Une carte de zone animée (sprites, météo, cycle jour/nuit, plus tard Pokémon suiveur) servant de terrain de jeu, la zone de combat dessous et le Smartphone à droite, dans un style qui mêle jeux vidéo Pokémon et site web.
- Les autres mini-jeux et contenus de campagne de `a_coder.pdf` (minage, Casino, Team des Teams, Hameau de lait, Tower Defense, enquête, etc.), une musique par zone et par gameplay via YouTube, et un emploi du temps des joueurs.
- Après la V1 : collection de cartes, mode Nuzlocke, Dynamax/Gigamax, Poké-tactiques, EV/IV et autres langues.

Les suggestions et leur état sont résumés en fin de document, chacune avec un lien vers son contexte : voir le [Résumé des suggestions et de leur état](#resume-suggestions).
<!--/docx-->
<!--docx delete="Résumé des suggestions à valider" to="S9. Interdire les secrets cote navigateur"-->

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
<!--docx after="layout/customization"-->
- `dice` : service de tirage unique (d20, d100, d1000, dé à N faces, plages de dé), à graine reproductible, journalisé ; les jets des règles restent cachés à tous, joueur comme meneur, seuls les boutons de dés de la fiche montrent leur résultat (décision du 25/12/2026).
- `game-clock` : heure du jeu, jour J+n depuis la première session, cycle jour/nuit, saisons, météo de zone (Zénith, Pluie, Grêle, Tempête de sable ou aucune).
- `i18n-names` : noms des Pokémon, capacités, talents et objets dans 12 langues (français, anglais, allemand, japonais en katakana et en rōmaji du nom déposé, coréen, italien, espagnol, portugais, chinois cantonais, chinois mandarin), avec repli sur le français.
- `visibility` : ce qu'un joueur a le droit de voir (PV exacts, statistiques, faiblesses, données adverses, mémo privé), selon son rôle et l'expertise de son dresseur.
- `audio` : sons d'interface (dont le son négatif des champs obligatoires) et lecteur de musique, avec un réglage de volume toujours accessible.
- `content-filter` : filtre de phobies appliqué par l'`image-resolver` et par toutes les listes.
<!--/docx-->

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
<!--docx after="pokedex (Pokédex)"-->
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
<!--/docx-->

Chaque module possède son dossier, ses composants, ses tests, ses types et sa traduction. L'écran ne doit pas connaître les détails internes d'un autre module.

<!--docx after="Chaque module possède son dossier"-->
Ce qui est commun aux mini-jeux n'est jamais recodé dans un mini-jeu : dégâts, capture, chromaticité, drops, temps de jeu et réputation passent par `domain/rules`, `dice`, `game-clock` et `reputation`. Chaque mini-jeu renvoie un résultat au même format (`MiniGameResult` : objets gagnés ou perdus, PtdR, Pokémon rencontrés ou capturés, niveaux, temps écoulé). Pour modifier un mini-jeu, il suffit donc d'ouvrir son dossier, son contrat et ses tests.
<!--/docx-->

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

<!--docx before="Slice verticale 2 — Combat minimal"-->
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
<!--/docx-->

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
<!--docx replace="Critique à 1/20."-->
- Critique : 20 sur un d20 séparé du jet de précision (décision du 25/12/2026).
<!--/docx-->
- STAB.
- Multiplicateurs de type 0, 1/2, 1, 2 ou combinés.
- Calcul à puissance zéro, physique/spéciale et plusieurs coups.
- La fuite ne modifie pas les PV.

<!--docx before="Slice verticale 3 — Zone, rencontre et Capstick"-->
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
<!--/docx-->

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

<!--docx before="Sections précises"-->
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
<!--/docx-->

---
