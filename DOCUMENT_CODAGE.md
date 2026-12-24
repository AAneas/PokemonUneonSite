# Document de consignes — Completion de “Capture Styler”

> **Statut : document a valider. Aucun code, aucune dependance et aucune base de donnees ne sont modifies par cette etape.**

## Décisions provisoires enregistrées

- Backend : choix laissé à l'implémenteur, en privilégiant la solution la plus adaptée.
- Smartphone : les joueurs pourront choisir entre les deux versions proposées.
- Capture Styler : choix de l'architecture PeerJS/backend laissé à l'implémenteur.
- Import initial : **Pokédex uniquement**.
- Première tranche verticale : **socle + authentification + groupes**.

Ce document transforme les ressources fournies en plan d'implementation progressif pour un site multijoueur inspirant les jeux Pokemon, utilise pour une partie de jeu de role sur table. Il privilegie des modules independants afin qu'une modification ulterieure sur un mini-jeu, une ecran ou une mecanique n'oblige pas a reprogrammer le reste.

## Images de reference

L'image centrale doit conserver un rendu Pokemon sur table, plutot qu'une interface d'administration.

![Disposition generale de la table](<../Pokémon Uneon/Personnages/0.0-Partie 1 - Pokemon Uneon.png>)

![Reference du smartphone](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v2.png>)

![Reference de carte](<../Pokémon Uneon/Objets/0.0-Carte officielle.png>)

![Reference de la region](<../Pokémon Uneon/Dessins/1.Bourg, vu de la plaine.png>)

![Reference du Capstick](<../Pokémon Uneon/Objets/1.1-Capstick.png>)

## Sources a conserver

- `a_coder.pdf` : objectif general, contraintes produit, import des donnees, langues, acces aux images et personnalisation.
- `Tutoriel.pdf` : comportements attendus des fiches personnages, du Smartphone, du PC et des interactions meneur/joueurs.
- `Mecaniques.docx` : mecanique detaillee du jeu : rencontres, combat, capture, reputation, exploration, centre, rangers, concours, classes, Tera et Mega.
- `Scenario.docx` : progression narrative, protagonistes, rivaux, lieux, evenements et integration des mecaniques.
- `Unean_Pokemon.xlsx` : listes de Pokemon, objets, rencontres, zones, commerces, statistiques, capacites, rencontres, plantations et tables de combat.
- `Protagonistes.xlsx` : fiches personnages, equipe, PC, Smartphone, ville et exemples d'utilisation.
- `capture-styler-autonome.html` : prototype fonctionnel existant du mini-jeu de capture/Capstick; il fournit la base visuelle et les interactions a extraire.
- `Pokemon_idees.txt` : sauvegarde des idees longues et variantes mecaniques.
- Dossier `Pokémon Uneon/` : environ 7396 PNG/GIF servant aux Pokemon, personnages, cartes, badges et objets.

## Resultat vise

Le site final doit fournir:

1. Une connexion utilisateur avec pseudonyme auto-complete depuis la base.
2. Des groupes/tables partageant leurs personnages, leurs cartes, leur progression, leur PC, leurs combats et leurs sauvegardes.
3. Une vue principale superposant zone explorée, plateau de combat et Smartphone.
4. Un meneur pouvant preparer les zones, placer les elements, declencher rencontres et modifier l'etat de la partie.
5. Des Pokedex filtrables : officiels, Uneon, Sinnoh, formes personnalisees et listes personnalisees.
6. Des fiches Pokemon, personnages, objets, capacites, zones, magasins, drops et rencontres.
7. Les mini-jeux de Capstick, capture, peche, plantation, bricolage, camping, concours et Pokathlon.
8. Trois langues initiales : francais de France, anglais et francais quebecois.
9. Une personnalisation utilisateur reversible de toute la mise en page.
10. Un deploiement compatible GitHub Pages.

---

# Resume des suggestions a valider

- [S1. Architecture statique + services geres](#s1-architecture)
- [S2. Modele de donnees par table, utilisateur et copie de campagne](#s2-donnees)
- [S3. Couche multilingue a cle de traduction](#s3-langues)
- [S4. Cerveau de jeu separe des ecrans](#s4-modules)
- [S5. Images resolues depuis une source locale principale](#s5-images)
- [S6. Les tables sont la premiere tranche verticale](#s6-table)
- [S7. Reutiliser le mini-jeu actuel comme module de Capstick](#s7-capstick)
- [S8. Importer une partie des tableurs avant de creer le CRUD](#s8-import)
- [S9. Interdire les secrets cote navigateur](#s9-securite)

---

# Principes d'architecture

## 1. Briques elementaires

1. `app-shell` : navigation, chargement, notifications, langue, theme.
2. `auth` : connexion, pseudonyme, mot de passe, session.
3. `groups` : creation, invitation, membres, proprietaire, meneur, participants.
4. `domain/types` : types TypeScript communs pour Pokemon, Personnage, Objet, Capacité, Zone, Rencontre, Combat.
5. `domain/rules` : degats, affinités de types, statistiques, capture, niveau, evolution.
6. `data/adapters` : Supabase/Firebase/localStorage via une interface commune.
7. `image-resolver` : source principale locale, source secondaire Drive, bascule session sans refaire de requete inutile.
8. `ui/primitives` : boutons, fenetres, smartphone, cartes, modales, toast, champs, tableaux.
9. `layout/customization` : fenetres mobiles/deplacables, taille de police, palettes et etat initial.

## 2. Frontieres modulaires

Chaque mini-jeu doit etre autonome et communiquer seulement via des evenements:

```text
MiniJeu.start(context)
MiniJeu.pause()
MiniJeu.resume()
MiniJeu.getState()
MiniJeu.submitResult(result)
MiniJeu.dispose()
```

Modules prevus :

- `combat`
- `encounters`
- `capture`
- `fishing`
- `berry-planting`
- `camping`
- `crafting`
- `trading`
- `capstick`
- `contest`
- `pokemon-athlon`
- `map`
- `shop`
- `social`
- `pc`
- `pokedex`

Chaque module possede son dossier, ses composants, ses tests, ses types et sa traduction. L'ecran ne doit pas connaitre les details internes d'un autre module.

## 3. Ordre d'implementation recommande

### Brique 0 — Socle technique

**Travail**

- Initialiser un site TypeScript moderne compatible GitHub Pages.
- Ajouter un routeur statique.
- Creer les layouts Desktop/Mobile.
- Ajouter les primitives UI, la traduction et les themes.
- Ajouter une couche de stockage indépendante de Supabase/Firebase/localStorage.
- Ajouter les scripts de verification et les tests unitaires.

**Tests**

- Le build produit une page directement ouvrable sur GitHub Pages.
- Les routes directes ne renvoient pas une 404.
- Les erreurs de service sont affichees sans casser la session.
- Une touche Escape ferme les fenetres modales.
- Les ecrans passent au clavier et au lecteur d'ecran.

### Brique 1 — Utilisateur, groupe et sauvegarde

**Travail**

- Inscription/connexion.
- Recherche de pseudonyme pendant la saisie.
- Creation d'une table.
- Invitation d'un joueur.
- Attribution meneur/joueur.
- Sauvegarde du personnage courant et du contexte de table.
- Gestion de session active/reprise.

**Tests**

- Deux utilisateurs peuvent rejoindre la meme table.
- Un joueur ne peut pas modifier les donnees meneur.
- Un meneur peut lire et modifier les donnees autorisees.
- Une connexion repairee retrouve sa table active.
- Une modification concurrente affiche une resolution stable.

### Slice verticale 1 — Capture simple d'un Pokemon

**Objectif** : valider le chemin complet avant les autres modules.

**Travail**

- Afficher une rencontre.
- Afficher le Pokemon, ses PV et ses informations simples.
- Choisir une Ball.
- Jouer un jet deterministe.
- Afficher succes/echec.
- Ajouter le Pokemon au PC ou a l'equipe.
- Sauvegarder le resultat dans la table.

**Tests**

- Calcul a 0%, 50% et 100% de PV.
- Statut malade, niveau, Ball, bonus et titre.
- Legionnaire legendaire/fabuleux bloque tant que le Capstick n'est pas amelioré.
- Une capture echoue est auditable dans l'historique.
- Un Pokemon capture ne peut etre duplique.

### Slice verticale 2 — Combat minimal

**Objectif** : valider les regles de combat communes avant les mini-jeux.

**Travail**

- Selectionner attaque et cible.
- Appliquer PV, precision, critique, STAB, type, statut et bonus.
- Gerer quatre attaques maximum.
- Sauvegarder les tours.
- Finir sur victoire, defaite ou fuite.
- Relier victoire, drops, reputation et montée de niveau.

**Tests**

- Table d'interaction des types 19 fois 19, doubles types inclus.
- Critique a 1/16.
- STAB.
- Attaque de type egal 0, 1/2, 1, 2 ou multiplicateur multiple.
- Calcul a puissance zero, physique/speciale et plusieurs coups.
- Fuite ne modifie pas les PV.

### Slice verticale 3 — Zone, rencontre et Capstick

**Objectif** : transformer la base actuelle en mini-jeu extrait et reutilisable.

**Travail**

- Extraire `capture-styler-autonome.html` en composants.
- Ajouter un Canvas renderer indépendant.
- Ajouter un resolver d'obstacles, zones, mouvements et attaques.
- Ajouter les modes visible, hautes herbes, eau, jour et nuit.
- Relier les rencontres aux tables de zones.
- Relier le resultat au combat ou a la capture.
- Conserver les lobbies et la diffusion PeerJS seulement si necessaire.

**Tests**

- Trois joueurs voient la meme cible.
- Une reconnexion ne duplique pas les boucles.
- Les obstacles bloquent les tirs conformement aux regles.
- Un Pokemon aquatique ou volant reste a sa portee autorisee.
- Les animations n'affectent pas la simulation.
- Le mode hors ligne permet au meneur de tester seul.

---

# Sections precises

## 4. Modele de donnees

Tables minimales recommandées:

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

Chaque progression utilise des identifiants techniques stables; les noms francais/anglais sont des traductions, pas des clés.

Les lignes issues de la colonne A du Pokedex doivent conserver un identifiant comme `3`, `M6`, `G6`, `U...` ou `S...`. La separation des données conseillee:

- forme officielle/Uneon/Sinnoh
- types
- talent normal et talent Starter
- niveaux d'evolution
- pierres evolutives
- nage/vol
- BST
- taille en centimetres
- masse en grammes
- groupes d'oeufs
- ratio sexuel
- taux de capture
- legendaire/fabuleux
- direction de l'illustration
- emoji
- liens d'images

## 5. Pokedex

**V1**

- Trois listes fixes: Pokémon officiels, Uneon, Sinnoh.
- Recherche française/anglaise.
- Formes, chromatiques et illustrations alternatives.
- Types, talent, evolution, lieux, BST, taille, masse, groupes d'oeufs et sexes.
- Pokédex personalise avec inclusion/exclusion.

**Création d'un Pokemon**

- Toutes les proprietes essentielles.
- Zone de rencontre, conditions, niveau.
- Capacites apprenables automatiques ou modifiables.
- Generateur de noms-valises selon les champs lexicaux et les langues cochées.
- Choix du Pokédex ou d'un Pokédex personnel.

**Tests**

- Une espece peut avoir plusieurs formes sans modifier son identifiant technique.
- Un nom absent en anglais n'efface pas le nom francais.
- Un filtre Sinnoh ne change pas les formes officielles choisies.
- Les illustrations phobiques ne sont pas envoyées selon les preferences utilisateur.

## 6. Combat

**V1**

- Types Divin + 18 types projetés.
- PV, attaques, defauts, resistances, degats, critique, STAB, météo et statuts.
- Plusieurs Pokemons par camp pour combats sauvages.
- Acceleration des tours simultanés.
- Combat officiel avec format 1v1 ou equipes definies.

**V2**

- Mega-evolution.
- Teracristallisation.
- Conditions météorologiques multi-tours.
- Objets tenus.
- Effets avec pourcentage, nombre de coups, altérations multiples.

**Tests**

- Reproductibilité avec graine aleatoire.
- Meme calcul pour attaque directe et attaque reçue.
- Historique complet d'un tour.
- Une attaque sans cible ne consomme pas de tour.

## 7. Rencontre

- Deux Pokemon visibles par zone independamment du nombre de joueurs.
- Un Pokemon sauvage pour chaque joueur en hautes herbes.
- Jour/nuit et eau/herbe/visible.
- Shiny 777 ou 1 avec Charme Chroma.
- Shiny persistant apres evolution.
- Apparitions massives via jours, zone, notification sociale.
- Hexades ou autres apparitions speciales selon les flags.

**Tests**

- Meme tirage ne redresse pas le joueur.
- Meme espece plusieurs fois déclenche une gestion des doublons sans erreur.
- Les rencontres legerendaires ne sont pas proposees avant debloquage.
- Les modificateurs Capstick sont cumulatifs et lisibles.

## 8. Exploration

Modules independants:

- carte de zone;
- plantation de baies;
- peche;
- camping;
- bricolage;
- Pokemon suiveur;
- ellipse;
- quêtes;
- échanges;
- magasins;
- drops;
- centre Pokemon;
- centre Rangers.

Chaque mecanique utilise une horloge in-game et des donnees partagees par table.

**Tests**

- Une baie recoltee laisse son plant actif.
- Citrus et Prine prennent 1.5 fois plus de temps.
- Engrais accélere uniquement la première maturation definie.
- Une recette avec `|` signifie OU, `+` signifie ET.
- Une usine a chaleur/temps peut etre simulee hors combat.

## 9. Smartphone

Apps minimales:

- Pokédex
- reseaux sociaux
- appareil photo
- internet
- mémo
- lampe
- carte
- horloge
- generateur aleatoire

Les app peuvent etre implementees comme composants independants dans une fenetre telephone.

**Tests**

- Le Smartphone affiche les personnages autorisés.
- Un joueur ne peut pas lire le mémo prive d'un autre joueur.
- Le meme numéro aleatoire peut etre partagé avec l'historique meneur.
- La carte utilise les zones actuellement visitees.

## 10. Affichage global

Layout cible:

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

Les elements peuvent etre redeplaces et redimensiones par l'utilisateur. Le bouton Reset doit restaurer les valeurs initiales sans supprimer les donnees.

**Tests**

- Un reset ne supprime pas le contenu.
- Les fenetres restent visibles a toutes les tailles.
- Les positions sont sauvegardees par utilisateur.
- Mode contraste élevé et taille de police persistants.

## 11. Base de donnees

Recommandation: une base PostgreSQL managée avec authentification et RLS.

La premiere version doit etre hebergee sur:

- GitHub Pages pour le front statique;
- PostgreSQL/Storage/Auth sur Supabase, ou Firebase si une implementation plus rapide est preferee.

GitHub Pages ne peut pas stocker un mot de passe ni executer une base. Le mot de passe doit etre gere par le provider d'authentification, jamais stocké chiffé dans une table locale.

## 12. Multilingue

- FR-FR : langue principale.
- EN : anglais.
- FR-CA : français quebecois avec noms Pokemon anglais et personnages anglais seulement là ou ils sont defines.
- Les autres langues seront ajoutees sans modifier les clés.

Utiliser un `localeKey` technique, jamais du texte français comme clé.

---

# Slices verticales supplementaires

## Slice 4 — PC

Finir equipe, surnoms, stockage, niveau, type, talents, objets et PC.

## Slice 5 — Boutique

Afficher magasins, prix PtdR, synthese des recettes, achats et ventes.

## Slice 6 — Rencontre complete

Relier zone, condition, lancer, shiny, hautes herbes et visible.

## Slice 7 — Pêche

Faire tenir les dominos, recuperer rapidement, puis ouvrir le combat.

## Slice 8 — Plantation

Partage en table, temps in-game, engrais, recolte et effets.

## Slice 9 — Campement et bricolage

Recettes, repas, epice temporaire, passage jour/nuit et soins.

## Slice 10 — Echanger/quetes/reseau social

Contacts, amitié, posts, rematches, quetes et échanges.

## Slice 11 — Concours et Pokéathlon

Inscription, performance, juges, recompense, costume et accessoires.

## Slice 12 — Campagne complete

Scenario, rivalites, badges, ligue, provinces débloquées, sauvegarde finale.

---

# Suggestions detaillees a valider

<a id="s1-architecture"></a>
## S1 — Architecture statique + services geres

**Suggestion**

Construire une SPA TypeScript/Vite statique, deployée sur GitHub Pages, avec Supabase pour Auth/PostgreSQL/Storage. Le stockage des images reste sur le dossier local et/ou Google Drive, pas dans PostgreSQL.

**Alternative**

Firebase avec Auth/Firestore/Storage offre une integration simple mais masque moins bien les relations complexes des tableurs.

**Questions de validation**

- Preferez-vous un backend relationnel ou une base NoSQL?
- Voulez-vous autoriser plusieurs sauvegardes concurrentes pour une meme table?

<a id="s2-donnees"></a>
## S2 — Modele de donnees par table

**Suggestion**

Créer des snapshots importes depuis les tableurs puis des donnees relationnelles normalisees. Chaque groupe possede une copie de progression, pas une copie brute du classeur.

**Amélioration possible**

Conserver une source `originSheet`, `originRow` et `originColumn` pour faciliter les mises à jour depuis les futurs tableurs.

<a id="s3-langues"></a>
## S3 — Cles de traduction

**Suggestion**

Données techniques sans texte humain. Chaque libelle utilise `translationKey`, `fr-FR`, `fr-CA`, `en`.

**Amélioration possible**

Ajouter une interface de traduction meneur pour les données personnalisées.

<a id="s4-modules"></a>
## S4 — Modules isolés

**Suggestion**

Chaque mecanique garde son propre domaine, ses composants, ses tests et son contrat d'entreé/sortie. Aucun module ne lit directement `localStorage` d'un autre module.

**Amélioration possible**

Ajouter une interface `GameEventBus` pour logs, achievements, réputation, quêtes et notifications.

<a id="s5-images"></a>
## S5 — Images locales et Drive

**Suggestion**

Le resolver essaie d'abord la source principale locale/montée, puis la source Drive pour une session complete dès la première image indisponible. Il n'ecrit pas ces fichiers dans la base.

**Amélioration possible**

Ajouter une miniature/cache locale, sans convertir les originaux en copie base de données.

<a id="s6-table"></a>
## S6 — Slice “table” en premier

**Suggestion**

Commencer par Auth, groupe, personnage, Pokédex léger et combat minimal. Ceci valide le multijoueur et les relations les plus importantes avant les mini-jeux secondaires.

**Amélioration possible**

Un mode local sans base peut tester l'interface avant d'activer Auth.

<a id="s7-capstick"></a>
## S7 — Reutiliser Capture Styler

**Suggestion**

Extraire les valeurs, fonctions Canvas, PeerJS et ecrans du prototype HTML dans des modules TypeScript. Conserver le moteur visuel, puis remplacer les variables globales par des objets de contexte.

**Amélioration possible**

Ajouter un mode laser souris/tactile pour remplacer temporairement la lampe torche.

<a id="s8-import"></a>
## S8 — Import en deux passes

**Suggestion**

Passer 1: importer Pokedex, objets, zones, rencontres, magasins et capacités. Passer 2: importer personnages, fiches, cartes et configurations scénaristiques.

**Amélioration possible**

Ajouter un rapport d'import listant lignes ignorees, liens invalides et doubles identifiants.

<a id="s9-securite"></a>
## S9 — Securité par défaut

**Suggestion**

Activer RLS/permissions sur toutes les tables. Les joueurs ne peuvent modifier que leurs personnages et les données autorisées.

**Amélioration possible**

Ajouter une verification serveur de l'état meneur, des achats et des récompenses pour éviter les modifications client.

---

# Priorites recommandees

1. Socle TypeScript, deploiement, themes et navigation.
2. Authentification, groupes et rôles.
3. Import Pokedex/objets/types/capacités.
4. Fiche personnage et equipe.
5. Slice capture simple.
6. Slice combat minimal.
7. Carte, zones et rencontres.
8. Extraction du Capstick actuel.
9. PC, Smartphone, boutiques et Centre.
10. Exploration secondaire.
11. Quetes, social, concours et campagne.

---

# Strategie de tests globale

- Tests unitaires pour les règles deterministes.
- Tests de composants pour les écrans.
- Tests d'accessibilité.
- Tests de base avec politiques RLS.
- Tests multijoueur avec deux joueurs et un meneur.
- Tests de reprise apres interruption réseau.
- Tests d'import tableur sur fichiers reels.
- Tests visuels Desktop et Mobile.
- Tests des routes GitHub Pages.
- Tests de changement de langue et restauration layout.

Chaque vertical slice doit passer son lot de tests avant le suivant. Un bug commun au combat doit etre resolu dans le module commun, pas dupliqué dans les mini-jeux.

# Critères de fin

- Une partie complete peut creer une table, inviter des joueurs et reprendre sa sauvegarde.
- Le meneur peut preparer une zone et declencher une rencontre.
- Un Pokemon peut etre rencontre, affronte, capture et ajoute au PC/equipe.
- Les degats, types, statuts, niveaux, XP, objets, reputation et drops sont coherents.
- Les images locales/Drive sont resolues.
- Toutes les données partagees sont disponibles hors reconnexion.
- Les textes FR-FR, FR-CA et EN utilisent les clés prévues.
- Les fonctionnalités restent decomposables par dossier/module.

# Questions de clarification

Avant toute implementation, je dois valider:

1. Quel provider backend préférez-vous: Supabase, Firebase, ou un autre?
2. Voulez-vous conserver l'authentification avec mot de passe stocké exclusivement par le provider, sans mot de passe personnalisé dans la base?
3. Quelle version du design est prioritaire: [v1 Smartphone](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v1.png>) ou [v2 Smartphone](<../Pokémon Uneon/Objets/0.0-Smartphone (Pokédex) v2.png>)?
4. Le Capture Styler actuel doit-il etre conserve en PeerJS P2P, migré vers le backend ou supporter les deux?
5. Jusqu'où importer immédiatement: Pokedex seul, Pokedex + objets, ou toutes les zones et tableurs dès la version initiale?
6. Les joueurs peuvent-ils avoir plusieurs tables simultanees ou une seule session active?
7. Quelle priorité entre synchronisation temps réel et fonctionnement hors ligne?
8. Quelle est la première fonction à coder après validation du document?
9. Les règles des noms-valises et de génération automatiques sont-elles suffisamment définies pour une version initiale ou faut-il les concevoir après les Pokédex?




// ne pas prendre en compte la suite :
ajouter un bouton "📋" entre la saisie du code de la salle et le bouton rejoindre pour que le joueur puisse coller le code
Pour le joueur, la touche W doit faire la même chose que Z et la flèche du haut, et A la même que Q et la flèche de gauche (sans que ce soit indiqué)
remplacer "Démarrer la pêche" et "Arrêter la pêche" par des bouton play et stop en forme de triangle et carré
enlever "un Pokémon" de "un Pokémon toutes les 15 s" pour avoir "toutes les 15 s" (pour toutes les durées)
pour le meneur, avoir tous les boutons et sliders sur deux lignes, pas trois
augmenter la taille en hauteur de la zone de jeu (section eau)









la recherche de Pokémon (via "Rechercher un Pokémon ou un habitat") doit tout de même être parmi les Pokémon de l'habitat sélectionné
fais en sorte que, quel que soit l'onglet, les listes aient la taille maximum entre la taille de la fiche Pokémon et la taille de la fenêtre (en hauteur) avec un scroll jusqu'au bout (pas par page comme jusqu'à présent) pour les listes avec un chargement d'image qui se fait lorsque l'image est visible ou non loin de la zone visible

Pkmn -> Pk -> P -> sans nom -> sans précision

enlever "Pokémon Uneon" de tout en haut

Vue joueur : enlever "Grande ville :" avant "Métropole Igone"

mettre un slider pour choisir la taille des vignette d'illustrations de Pokémon dans les listes

mette séparateur " · " entre nom FR, nom ENG et identifiant, mais utiliser séparateur ", " entre conditions de l'habitat (jour, nuit, eau)

Rendre visible les habitats "Colonnes Lance", "Échanges Crystal", "Repère φ2", "Casino" et "Hameau de Lait" aux meneurs (uniquement) dans la table de gauche de l'onglet "Par habitat", selon les données de l'onglet 📕Pokédex de Unean_Pokemon.xlsx

Mettre lillustration à droite des premières informations de la fiche du Pokémon, et les boutons (chromatique et attaquant) sous l'illustration 

lors des sélections de types pour filtre, on peut en sélectionner plusieurs, il faut cliquer dessus pour les sélectionner et désélectionner, "Tous les types" devient "Tous" lorsqu'ils ne sont pas tous sélectionnés, et "Aucun" lorsqu'ils le sont

pour les cadres de fiche et ligne de Pokémon, lui donner la couleur du type selon la couleur du fond de l'image correspondant au type, bicolore si double-type : coin haut gauche pour le premier type, dégradé jusqu'au coin bas droite pour le deuxième type

ajouter un bouton "mode spoiler : [cachés]/[affichés]" : si "cachés", ne pas voir les images dans la ligne (mais les garder affichés ans la fiche), ne pas afficher les Méga- et Gigamax

mettre un logo https://drive.google.com/file/d/1F5_yMjzVd9wQc7L0bdTqoHwOYXL_E57X à gauche du nom français du Pokémon qui sera grisé par défaut, mais une fois cliqué par l'utilisateur, sera de la bonne couleur, puis sera sauvegardé comme tel, cela comptera comme "Pokémon capturé" et il pourra filtrer la liste des Pokémon par Pokémon capturé

mettre un bouton permettant de choisir la couleur du site parmi cette palette : rouge pâle (défaut), rouge vif, rouge bordeaux, rose bonbon, rose fuchsia vif, violet, mauve, bleu foncé, cyan, vert, jaune, orange, marron, blanc, noir, gris, arc-en-ciel, et un bouton de personnalisation qui ouvre un sélecteur de teinte RVB complet
une fois choisi la couleur et le thème sombre/clair sont sauvegardés pour cet utilisateur

ajouter un écran de logs listant toute action et message d'erreur pour savoir ce qui crash et mène à un bug

si l'utilisateur n'a aucune table où il est meneur, le mettre en vue Joueur dans le Pokédex et lui cacher le bouton "Vue Meneur/Joueur"

ajouter bouton ♂️/♀️ pour les Pokémon ayant une illustration mâle/femelle (souvent noté m et f dans l'onglet 📕Pokédex de Unean_Pokemon.xlsx, colonne D pour la couleur classique et colonne C pour la couleur chromatique, donc la colonne E contient le sexe inverse à m mâle ou f femelle s'il est présent ; c'est aussi noté dans le nom du fichier d'illustration google drive) permettant de passer d'une illustration à l'autre (même règle de chromatique que pour l'illustration "attaquant") comme par exemple pour U1 Bulbizarre

dans la fiche du Pokémon, cliquer sur le nom du Pokémon mène dans un nouvel onglet à son illustration d'origine, qui est stockée dans la colonne O de l'onglet 📕Pokédex de Unean_Pokemon.xlsx, selon celle affichée (n = normal ; * = chromatique ; m = mâle ; f = femelle ; a = attaquant)

dans la recherche de Pokémon, lorsqu'on écrit un 0 au début d'un code, par exemple 011, ça affiche aussi les codes qui commencent par ce qui suit le 0, afin d'afficher 11 et 111 mais pas 211, U311, etc

si tu as un doute sur quoi que ce soit, demande-moi sous forme de formulaire

(talents Malosse)
enlever " ?" des URL de talents
(pokémon attaquants chromatiques)
mieux interprêter les "De jour/nuit/ Dans l'eau :" car reste de la liste et à mettre après le nom du lieu (de jour/nuit)

Fusionner onglets "Par habitat" en ajoutant "Uneon" en zone qui englobe la région, idem Sinnoh, officiels, personnalisés

(parfois "Par habitat" ne fonctionne pas bien quand on revient sur l'onglet)

pour les habitats de Latios et Latias, remplacer "Partout sauf Repère des Teams et Fondation Æther (unique)" par "Parcourt Uneon"








ensuite :
Récupérer les informations des Pokémon officiels https://www.pokepedia.fr/Liste_des_Pok%C3%A9mon_dans_l%27ordre_du_Pok%C3%A9dex_National en commençant par Élekid, Lapyro, Caninos, Zorua, Flamiaou, Brindibou, Mimiqui, Bulbizarre, Héricendre, Chartor et leur lignées évolutives (uniquement celles demandées dans le document a_coder.pdf : de "ID (Vrai N°), identifiant du Pokémon" sans ajouter U devant l'identifiant" à "Les autres données à importer des Pokémon en s’inspirant des officiels via internet sont Taille (à convertir en centimètres), Masse (nommée Poids sur certains sites, mais utiliser le mot “Masse” dans le projet, à convertir en grammes) (ne pas stocker les variations de Taille et Masse), Groupes d'Œuf, Ratio Sexe, Taux de capture, un booléen “Légendaire” qui est vrai si le Pokémon est Légendaire ou Fabuleux ou Ultra-chimère ; puis ajouter une donnée “Direction” booléenne indiquant si l’illustration est tournée vers la droite qu'un meneur pourra cliquer pour inverser le sens ce qui le sauvegardera immédiatement en base de données, et ajouter une donnée Emoji à récupérer dans Protagonistes.xlsx et l’onglet 🎰Casino de Unean_Pokemon.xlsx puis compléter en interprétant par ce qu’est censé représenter le Pokémon pour compléter ceux qui n’ont pas déjà d’emoji associé") ; cliquer sur leur nom dans leur fiche mène à leur page Poképedia, par exemple pour Flamiaou officiel 0725 : https://www.pokepedia.fr/Flamiaou
Utiliser ces informations pour compléter les informations des Pokémon autres que "officiels" : Ajouter au MJ les informations groupe d'oeuf, légendaire, etc

mettre (capturés, battus, vus,) possédés, etc