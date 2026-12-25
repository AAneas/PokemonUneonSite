# Lecture de Tutoriel.pdf (196 lignes de texte, lu en entier)

Références : DOCUMENT_CODAGE.md = DC. Les cellules (A1, C22, H36…) sont celles du tableur « Protagonistes ».

## 1. Résumé du document

- Ce n'est pas un livre de règles : c'est un mode d'emploi du tableur Google Sheets « Fiche de personnage », côté joueurs. La partie « meneurs » est vide (seuls les titres « cas d'utilisation pour les meneurs » et « Tutoriel tableur MJ » figurent en fin de document).
- Début : les joueurs doivent autoriser les scripts (boutons Scripts > Authorize Scripts) pour que les boutons écrivent dans les cases (dés, montée de niveau, soin).
- Convention : ce qui est en gris est calculé et ne se modifie pas à la main.
- Onglet « personnage » (un par joueur) : dé à N faces (A1/B1/C1, défaut 1000, alias de chromatique), montée de niveau d'équipe (D1, pour ellipse), soin d'équipe (F1, centre Pokémon), identité, spécialisation (bonus selon le style de jeu), badges, argent-réputation, objets uniques, sac par catégories, histoire.
- Bloc Pokémon (6 par fiche) : surnom/espèce/sexe, niveau, types, statut, talent, faiblesses/résistances, objet tenu, PV, 6 statistiques, 4 capacités (fond jaune = même type que le Pokémon).
- Deux calculateurs d'attaque : attaque faite (B36 à J36) et attaque reçue (B38 à J38), avec un seul dé en H qui décide touche et critique.
- Liste des capacités apprenables en bas de la fiche ; certaines sont sur fond bleu et doivent être dévoilées par le MJ.
- Onglet « Smartphone » (commun à la table) : dé, carte de Uneon, contacts, Pokémon capturés hors équipe, Pokédex avec recherche bilingue, Pokémon d'une zone, répartition par type.
- Onglets « Ville » (commun à toutes les tables, achats, changé par le MJ, pas dans le prologue) et « PC » (commun à toutes les tables, surnom et sexe, rempli surtout par le MJ).

## 2. Exigences non couvertes par DC

| # | Citation courte | Section de DC concernée | À ajouter |
|---|---|---|---|
| 2.1 | « Clic sur A1 : affiche en B1 un nombre aléatoire entre 1 et C1 (si on laisse la case vide ou y écrit "s", "sh", "shiny", "*", "chroma", "ch", "chr", "chromatique", ça lance un compte comme 1000) » | §14 Boutons de la fiche, §9 Dés, S17 | Dé à N faces : champ N, **valeur par défaut 1000** si vide, et alias textuels (s, sh, shiny, *, chroma, ch, chr, chromatique) qui valent 1000. DC a seulement « dé à N faces ; d100 ; d1000 ». Prévoir aussi la règle « le N est enregistré à la sortie du champ ». |
| 2.2 | « C4 : Spécialisation du gameplay, vous gagnez un bonus selon comment vous jouez » | §14 Fiche (Titre), annexe A.6 (Bonus +10/+18 « titre ») | DC appelle cela « Titre (classe de dresseur) ». Préciser que le titre est choisi/attribué selon le style de jeu et vérifier que le terme du site est cohérent (« Spécialisation » dans le tableur). |
| 2.3 | « C5 : Badges gagnés contre les champions d'arène » | §14 Badges (8 max) | Rien de manquant, mais lier badges, recommandation d'obéissance (X x 11) et niveau conseillé. |
| 2.4 | « D6 : Équivalent de l'argent, augmente lors des victoires et descend lors des achats » | §17, S30 (journal des PtdR) | Confirmer que les PtdR sont la seule monnaie (achats ET réputation) et que chaque victoire crédite des PtdR (règle de gain par victoire non précisée dans DC pour les combats de dresseur). |
| 2.5 | « C7 : Objets uniques. Cliquer sur "smartphone" permet d'aller à l'onglet Smartphone » | §14 Sac, §9 | Le Smartphone est un objet unique du sac et le raccourci d'ouverture se fait depuis la fiche (DC dit « utilisable à tout moment » mais pas ce lien). Un onglet unique par table dans le tableur, un par personnage dans le site (déjà acté dans DC §9). |
| 2.6 | Catégories d'objets : Balls, potions, baies, trésors (offerts pour gagner de la réputation), objets de pêche, repousse, miel, CT, objets tenus, pierres évolutives | §17 | Vérifier que le sac du site affiche ces catégories dans cet ordre et que les « miel » (« attirer des Pokémon hors des hautes herbes ») sont bien des objets d'exploration (DC §8 cite le miel mais pas cet effet). Un repousse « permet de ne pas affronter de Pokémon lors d'un voyage sur une route » : règle d'effet à coder dans l'exploration. |
| 2.7 | « C11 : Surnom ... Pour donner un surnom, soit le dire au MJ soit l'écrire dans l'onglet PC » ; « E11 : Sexe ... (si le MJ accepte que les joueurs choisissent le sexe) » | §14 création, §15 PC | DC fait choisir sexe et surnom à la création. Le tutoriel dit que le sexe peut être choisi par le joueur **seulement si le meneur l'accepte**. Ajouter un réglage de table « sexe choisi par le joueur ou par le meneur ». Ajouter aussi la modification du surnom depuis le PC (pas seulement à la création). |
| 2.8 | « Le notion "de Uneon" n'est pas précisée » (espèce) | §4, §14 (région du Pokémon) | Affichage de l'espèce sans mention de région dans l'équipe quand c'est une forme de Uneon (le sélecteur de région de DC reste pour la création). Règle d'affichage à écrire. |
| 2.9 | Bouton A12 : monter le Pokémon d'un niveau ; « Le niveau détermine les statistiques et débloque l'apprentissage de nouvelles capacités » | §15, §16 | DC a le bouton. Ajouter l'**invite d'apprentissage** : à la montée, proposer les capacités débloquées et le remplacement (4 max). À préciser (le tutoriel n'en parle que par la liste copiée-collée). |
| 2.10 | « Statut du Pokémon (détermine son malus temporaire) » ; « si PV = 0, ... les potions et baies n'ont plus d'effet mais il perd son statut » | §15, S16 | Règle : un Pokémon à 0 PV perd son statut. Vérifier qu'elle est testée (DC annexe parle de « Soigner l'équipe retire les statuts », pas du statut perdu au K.O.). |
| 2.11 | « B15 à E20 : Faiblesses et résistances (cliquer sur B15 mène à un site) » | §15 (« calculées mais pas affichées sur le bloc ; passer par le Pokédex ») | Contradiction légère (voir 3.4) : le tableur affiche le tableau des faiblesses/résistances sur la fiche. |
| 2.12 | « Contiennent nom (si fond jaune alors capacité du même type que le Pokémon), type, catégorie, puissance, précision (si "-" touche toujours) et effet » | §14 Fiche, §15 | Surligner en jaune une capacité du même type que le Pokémon (STAB visible). DC cite STAB mais ne prévoit pas cet affichage. |
| 2.13 | « Pour changer les capacités ... copiez la ligne ... ou demandez au MJ » | §15 Capacités | DC : remplacement hors combat par une capacité apprenable ou CT. Ajouter la possibilité pour le **meneur** de remplacer/imposer une capacité sur un Pokémon de joueur (panneau meneur). |
| 2.14 | Calculateur d'attaque faite : « B36 capacité, C36 bonus (sinon 1), D36 météo (sinon Rien), E36 défense/défense spéciale de la cible (à demander au MJ), F36/G36 type(s) de la cible, H36 dé (touche si inférieur à la précision, critique si inférieur à 6) → dégâts en I36 à communiquer au MJ, effets secondaires en J36 » | §6 (Règle de référence), S14, S17 | DC calcule côté serveur sans que le joueur saisisse la défense de la cible. Le tutoriel est le mode « sans moteur » : le joueur saisit Déf/Déf Sp et types de la cible. Si l'on garde le **mode manuel** (cible gérée par le meneur, PNJ non auto), il faut un écran de saisie et un sélecteur de météo « Rien » par défaut et de bonus « 1 » par défaut. Les effets secondaires nécessitant un **second jet** (« lancer le dé à nouveau ... pour ne pas écraser le résultat en H36 ») : prévoir un jet d'effet séparé, historisé. |
| 2.15 | « Lorsque le Pokémon reçoit une attaque : B38 puissance, C38 bonus facultatif, D38 catégorie, F38 niveau adverse, G38 type (seul Flying Press possède deux types), J38 précision (début de partie : 90 par défaut) ; dégâts à soustraire de C22 » | §6 « Attaque reçue » | Ajouter : précision par défaut **90** pour la capacité adverse tant qu'elle n'est pas connue ; capacité à **deux types** (Flying Press) dans le sélecteur de type d'attaque ; application automatique des dégâts aux PV actuels (le tableur demande de soustraire à la main). |
| 2.16 | « A187 : Capacités apprenables ... si elles sont sur fond bleu, il faut demander au MJ de les dévoiler » | §14 Fiche (capacités apprenables), §6 S14 | Ajouter un état « capacité masquée » par Pokémon/capacité, que le meneur dévoile ; côté serveur, ne pas envoyer la capacité masquée (principe de non-fuite DC §Tests globaux). Absent de DC. |
| 2.17 | « A40 à J183 : Les 5 autres Pokémon » ; « Illustration(s) du Pokémon et du dresseur » | §15 | Aucune exigence nouvelle (6 Pokémon). |
| 2.18 | Smartphone : « G1 : Illustration de la région de Uneon », « I1 : Mène à l'onglet de la ville » | §9 Carte | Lien depuis la carte de région vers l'écran Ville. À ajouter dans la carte de région. |
| 2.19 | Contacts : « Cliquer sur l'icône tête permet de revenir à la fiche du personnage. Cliquer sur le nom permet d'afficher une illustration. (Le logo Pokéball dans le prologue one-shot permet de rappeler quel personnage possède des Pokéball) » | §9 Contacts | Ajouter : clic sur le contact = illustration ; icône de retour à la fiche du personnage ; **indicateur « possède des Poké Balls »** dans le prologue (spécifique à ce scénario). |
| 2.20 | « D3 à JX-1 : Liste les Pokémon capturés par les joueurs mais n'étant pas dans leur équipe (stockés dans le PC) » | §9 Centre Ranger/PC, §15 | DC les liste par personnage. Ici la liste est commune à la **table** (tous joueurs). Décider de la visibilité (voir question 5.5). |
| 2.21 | Pokédex : « BX auto-complétions (français et anglais) ; recherche par nom ; chromatique ; illustration alternative ; noms complets FR et EN ; description ; types ; talent ; méthode d'évolution ; faiblesses/résistances ; lieux ; illustrations (classique, shiny, alternative, dimorphisme sexuel, apparence lors de l'attaque) » | §5 | Couvert pour l'essentiel. Précision manquante : afficher l'illustration **chromatique** et le dimorphisme sexuel comme variantes distinctes (DC §5 les prévoit via « illustrations » mais pas la liste explicite du tutoriel). |
| 2.22 | « En bas à gauche, liste des Pokémon peuplant une zone (demander au MJ de changer la zone) ; en bas à droite répartition des Pokémon par type élémentaire » | §5, §9 | Ajouter deux vues du Pokédex : (a) Pokémon d'une zone, la zone étant **choisie par le meneur** (pas par le joueur) ; (b) répartition des espèces par type (graphique). Non présentes dans DC. |
| 2.23 | Onglet Ville : « E1 : Demandez au MJ pour changer la ville », colonnes lieu/objet, prix, description ; « le panneau sert uniquement à indiquer les routes avoisinantes » ; « pas d'achat dans le prologue » | Slice 5 Boutique, §17, B.5 | Ajouter : la ville affichée est définie par le meneur (pas par la position du joueur), la boutique est **désactivable par scénario** (prologue). « Commun à toutes les tables » : à interpréter (voir 3.5). |
| 2.24 | Onglet PC : « commun à toutes les tables de joueurs » ; le MJ peut renseigner surnom, sexe et les autres informations à la place des joueurs | §15, Décisions 24/12 | Édition du PC par le meneur pour les Pokémon de ses joueurs. |
| 2.25 | Autorisation des scripts (premier écran du document) | tutoriel intégré (aucun dans DC) | Pas d'équivalent dans le site (plus de scripts Google). Ne pas reprendre. Mais il suggère un **tutoriel de première connexion**. |
| 2.26 | Tutoriel intégré (ensemble du document) | §9 Internet (« tutoriels sur les mécaniques »), annexe D | Aucun écran de tutoriel pour le premier jeu. Proposition : (a) visite guidée de la fiche, (b) page « Aide » par écran, (c) mode « bac à sable » de la fiche vide. Les textes du tutoriel (convention « gris = calculé ») deviennent : champs calculés en lecture seule, style distinct. |
| 2.27 | « Ce qui est écrit en gris est calculé, et ne doit pas être modifié manuellement » | §14 Fiche, §10 | Règle de présentation : tout champ calculé est en lecture seule visuellement distinct (gris) ; seuls les champs saisis sont éditables. |

## 3. Contradictions ou écarts avec DC

1. **Dé de précision/critique** : tutoriel : « H36 cliquez sur le dé pour déterminer si l'attaque touche sa cible (doit être inférieure à la précision de la capacité) et si elle fait un coup critique (inférieure à 6) » : un **seul dé en pourcentage** (précision en %, critique si résultat < 6, soit 5 %). DC §6 : « Précision : jet de d20 (ou pourcentage) » et « Coup critique : 20 sur le d20, dégâts × 1,5 » ; DC §6 Bouton de jets : « autant de jets de précision, puis de critique, puis d'effet que de coups ». Écart : un seul jet partagé (tutoriel) contre jets séparés (DC) ; critique « résultat < 6 » (5 %) contre « 20 sur d20 » (5 %). Même probabilité, mais la comparaison est stricte (`<`) dans le tutoriel, alors que DC dit « sous la précision » (cohérent). À trancher : un jet ou deux jets, d20 ou d100.
2. **Précision : « inférieure » ou « inférieure ou égale »** : tutoriel : « doit être inférieure à la précision ». DC : « sous la précision de la capacité, l'attaque rate et fait 0 » (sens inverse : « sous » = rate). À vérifier : dans le tutoriel, un résultat **inférieur** à la précision touche ; dans DC, « sous la précision » est formulé comme échec. Le test DC (§6) doit être réécrit.
3. **Limite haute de défense** : le tutoriel demande au joueur de saisir **la défense (ou défense spéciale) de la cible**, DC calcule avec les statistiques cachées du Pokémon adverse (S14, statistiques cachées au joueur tant que non expert). Écart de confidentialité : le tutoriel révèle la défense adverse au joueur, le meneur la communique.
4. **Faiblesses/résistances sur la fiche** : tutoriel B15 à E20 : tableau affiché sur la fiche de chaque Pokémon. DC §15 : « calculées mais pas affichées sur le bloc ; le joueur passe par le Pokédex du Smartphone ». Écart.
5. **Ville commune à toutes les tables** : tutoriel : « (commun à toutes les tables de joueurs) » ; DC (24/12) : position et heure propres à chaque table, boutique à stock illimité. Probable simple fait de l'ancien tableur (un onglet partagé), mais le site doit permettre une ville **par table**.
6. **Argent vs réputation** : tutoriel « D6 : Équivalent de l'argent, augmente lors des victoires » et « trésors offerts pour gagner des points de réputation ». DC : PtdR = Points de Réputation (monnaie unique), gagnés par photos, réseaux sociaux, trésors, etc. (S21, S29, S30). Cohérent si PtdR = argent, mais le tutoriel traite « argent » et « réputation » comme deux notions.
7. **Sexe utile « uniquement pour l'attraction »** (E11) : DC §15 dit « Attraction et reproduction (hors légendaires) » et §15 Centre Ranger : œufs. Le tutoriel est plus restrictif (ne mentionne pas la reproduction).
8. **Montée de niveau d'équipe (D1)** : tutoriel : « fait monter d'un niveau tous les Pokémon de l'équipe (pour ellipse) ». DC : même bouton, mais S15 fait proposer un niveau au meneur après victoire ou ellipse, et un Pokémon au-dessus du niveau conseillé d'une autre table ne monte plus. Écart : le bouton du tutoriel monte toujours de 1 sans condition.
9. **Soin d'équipe (F1)** : tutoriel : sert au centre Pokémon. DC S15 : « Soigner l'équipe retire les statuts, PV au maximum », et « Centre Pokémon soigne tout, K.O. compris ». Cohérent. À noter que, dans le tutoriel, un Pokémon à 0 PV n'est pas relevé par potions/baies (cohérent avec DC K.O.).
10. **Statuts, météo, formules de dégâts et de capture, PtdR de victoire** : le tutoriel ne donne **aucune formule** (il renvoie aux cases I36/I38 sans les détailler) : pas de contradiction possible avec DC §6/A.6.

## 4. Vocabulaire pour le glossaire

- **MJ / meneur** : joueur qui arbitre, change zone et ville, dévoile les capacités masquées et remplit le PC.
- **Fiche de personnage** : onglet d'un joueur (dresseur et ses 6 Pokémon).
- **Spécialisation (titre)** : bonus de gameplay gagné selon la façon de jouer.
- **Badge** : récompense gagnée contre un champion d'arène.
- **Argent / points de réputation (PtdR)** : monnaie du jeu ; augmente avec les victoires, baisse avec les achats ; les trésors offerts font gagner de la réputation.
- **Objet unique** : objet rare du sac (ex. Smartphone).
- **Smartphone** : outil commun à la table dans le tableur, avec contacts, Pokédex, carte, dés.
- **Balls** : objets qui capturent des Pokémon sauvages.
- **Potions et baies** : soignent les Pokémon alliés ; sans effet sur un Pokémon à 0 PV.
- **Trésors** : objets offerts pour gagner des points de réputation.
- **Objets de pêche** : permettent d'affronter des Pokémon sous l'eau.
- **Repousse** : évite les rencontres de Pokémon pendant un trajet sur une route.
- **Miel** : attire des Pokémon hors des hautes herbes.
- **CT** : objets qui font apprendre une capacité selon l'espèce.
- **Objet tenu** : objet porté par le Pokémon, actif en combat (usage unique ou non).
- **Pierre évolutive** : objet qui fait évoluer certaines espèces.
- **Surnom** : nom donné au Pokémon ; si vide, nom d'espèce.
- **Talent (capacité spéciale)** : bonus constant du Pokémon.
- **Statut** : malus temporaire du Pokémon ; disparaît quand il tombe à 0 PV.
- **Type / double type** : détermine faiblesses et résistances.
- **Faiblesses et résistances** : multiplient les dégâts reçus selon le type.
- **Capacité (attaque)** : action de combat avec nom, type, catégorie (physique, spéciale, statut), puissance, précision (« - » : touche toujours) et effet ; fond jaune si de même type que le Pokémon.
- **Précision** : pourcentage ; avec « - » la capacité touche même avec réduction de précision.
- **Coup critique** : coup renforcé ; dans le tableur, dé inférieur à 6.
- **Chromatique (shiny)** : forme alternative rare ; tirage sur un dé de 1000.
- **Ellipse** : passage d'une route à la ville suivante où les Pokémon montent de niveau.
- **Centre Pokémon** : soigne toute l'équipe.
- **PC** : stockage des Pokémon hors équipe ; commun à toutes les tables.
- **Capacités sur fond bleu** : capacités apprenables que le meneur doit dévoiler.
- **Pokédex** : recherche d'une espèce (nom français ou anglais) avec fiche complète.
- **Contacts** : personnages dont le protagoniste a le contact (réseau social).
- **Ville / lieu** : onglet des lieux et objets à acheter ; changé par le MJ.
- **Prologue / one-shot** : scénario d'introduction où il n'y a pas d'achat.
- **Flying Press** : seule capacité à deux types (Combat et Vol).
- **Attraction** : mécanique liée au sexe du Pokémon.

## 5. Questions pour le propriétaire (réponse proposée par défaut)

1. Le tutoriel (tableur) sera-t-il remplacé par un **tutoriel intégré au site** (visite guidée de la fiche et du Smartphone) ? Défaut : oui, une visite guidée de 6 à 8 étapes à la première connexion, relançable depuis Internet (Smartphone), texte repris de ce tutoriel.
2. Garde-t-on le **mode manuel** de calcul des dégâts du tutoriel (le joueur saisit défense et types de la cible, B36 à J36) à côté du moteur automatique ? Défaut : oui, comme mode de repli quand l'adversaire n'est pas géré par le site.
3. Un **seul jet** (comme en H36) ou jets séparés pour touche, critique, effet ? Défaut : un seul d100 par coup pour touche et critique (touche si < précision, critique si < 6), jet d'effet à part.
4. Le critique est « < 6 sur d100 » (tutoriel) ou « 20 sur d20 » (DC) ? Défaut : 5 % dans les deux cas, mais coder le d100 pour un jet unique et ajuster DC.
5. La liste des **Pokémon hors équipe** est-elle commune à la table (tutoriel : Smartphone D3 à JX-1) ou par personnage (DC) ? Défaut : par personnage, avec une vue de table pour le meneur seulement.
6. Le **sexe du Pokémon** est-il choisi par le joueur ou par le meneur ? Défaut : choisi par le joueur à la création si le réglage de table « le joueur choisit le sexe » est activé (case du meneur), sinon tiré au sort / décidé par le meneur.
7. Les **faiblesses/résistances** s'affichent-elles sur la fiche ou seulement au Pokédex ? Défaut : au Pokédex (DC), avec un lien depuis le bloc Pokémon.
8. **Capacités masquées sur fond bleu** : le site doit-il les cacher et laisser le meneur les dévoiler ? Défaut : oui, masquées côté serveur par défaut pour les capacités marquées « rares », dévoilées par le meneur individuellement.
9. Le bouton « monter d'un niveau toute l'équipe » (D1, pour ellipse) doit-il rester disponible aux **joueurs** ou être réservé au meneur ? Défaut : réservé au meneur, selon le niveau proposé (S15).
10. La **précision par défaut de 90** pour une capacité adverse inconnue est-elle à conserver ? Défaut : oui, pour le début de partie, supprimée quand le movepool adverse est connu.
11. Le **logo Poké Ball** dans les contacts du prologue : à reprendre ? Défaut : oui, comme indicateur facultatif propre au prologue.
12. Les listes « Pokémon d'une zone » et « répartition par type » du Smartphone : quelle zone ? Défaut : zone choisie par le meneur pour la table (comme dans le tableur), avec par défaut la zone actuelle de la table.
13. Le tutoriel côté **meneur** est vide : y a-t-il une version à intégrer ? Défaut : le panneau du meneur reprend les fonctions de DC ; rédiger l'aide du meneur plus tard.
