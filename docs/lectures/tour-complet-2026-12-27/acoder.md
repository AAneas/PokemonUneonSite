# Relecture de a_coder.pdf pour DOCUMENT_CODAGE

Méthode : `pdftotext a_coder.pdf` en entier (319 lignes ; les numéros « l. N » ci-dessous sont ceux de cette sortie). Chaque point a été recherché dans tout DOCUMENT_CODAGE.md avant d'être déclaré absent. Les listes déjà extraites en données (zones, Pokémon de départ, objets au sol, recettes, minage, badges Téra, prêts de Team, zones du Hameau, trésors du Bateau fantôme) ne sont pas recopiées.

**Constat général** : la doc couvre déjà presque tout le PDF, y compris les slices 27 à 38 : chaque mini-jeu, chiffre, PNJ de concours, plage de minage, étape du Tower Defense et règle des cartes du PDF y figure et concorde. Les éléments utiles sont peu nombreux ; les voici.

---

## A. Réponses ou appuis pour des points ouverts

**A1. Slice 24 (train) : « une liste à établir » des Pokémon chevauchables (DOCUMENT_CODAGE l. 1496).**
Le PDF ne donne pas de liste, mais fournit des éléments pour la construire :

- Colonne K du Pokédex (« nager et/ou voler, aisément ou difficilement », PDF l. 19, repris en doc l. 418 et l. 329).
- Le PDF dit que franchir les obstacles dépend de « Volant » ou « Vole difficilement » dans le Pokédex (l. 211-214).
- Montures nommées dans le PDF :
  - « emprunter un Lokhlass mâle de Uneon pour se déplacer » (désert, l. 230) ;
  - « en descendant du Tropius femelle de Uneon prodigué » (Canal Terre, l. 288) ;
  - « surfer sur les plans d'eau s'ils ont un Pokémon eau … si c'est celui servant à traverser alors il a un malus » (l. 188) ;
  - « voler sur un Pokémon "volant" jusqu'à une zone déjà visitée » (l. 294).
- Capstick : « transporter des personnages, nager » (l. 209).

Données (`src/data/pokedex.json`, 1 788 formes) :

- `movement` = `Volant` : 470 ; `Volant, Nageur` : 85 ; `Mâle volant` : 1 ; `Nageur` : 196.
- **Piège de codage** : « Vole difficilement » n'est pas dans `movement`. C'est le texte du champ `description` de 29 formes (27 `Volant`, 2 `Volant, Nageur`).
- La liste « Volants aisés » d'office vaut donc 526 formes : `movement` contient `Volant` et `description` ne contient pas « difficilement ».
- Les deux montures nommées ne sont pas toutes volantes : U131m Lokhlass mâle a `movement` vide (Sol/Roche), U357f Tropius femelle est `Nageur`. La liste doit donc avoir des ajouts nominatifs en plus de la règle « Volant aisé ».
- Réponse par défaut tirée de la source : règle « Volant aisé » + exceptions nommées (Lokhlass mâle de Uneon, Tropius femelle de Uneon) + éditable par le meneur. Les Nageurs sont porteurs sur l'eau (surf), pas sur le train.

**A2. Slice 34 : ambiguïté de « plus bas niveau ».**
La doc (l. 1667, 1675) dit « le Pokémon de plus bas niveau se pose gratuitement ». Le PDF (l. 305) dit : « Ils pourront poser sans coût leur Pokémon au plus faible niveau puis devront gagner de la réputation spectrale pour pouvoir poser d'autres tours ». Deux lectures sont possibles :

- (a) le Pokémon de plus faible niveau de l'équipe ;
- (b) une première pose gratuite au niveau d'amélioration le plus faible de la tour.

Le questionnaire 101 (doc l. 2558) retient « 2e pose gratuite », ce qui penche vers (b), ou vers (a) + une deuxième pose gratuite. Question possible : « La pose gratuite est-elle celle du Pokémon de plus bas niveau, ou la première pose quel que soit le Pokémon ? » Défaut : garder (a), le test l. 1675 reste valable.

**A3. Slice 38 : « Pokémon assist pour la pêche ».**
Le PDF l. 206 dit : « Une fois le site terminé, on pourra songer à ajouter des Pokémon assist ». Cela appuie le report après la V1. La doc le dit déjà ; rien à changer.

---

## B. Éléments absents ou non tranchés dans la doc

**Slice 27 (Hameau de lait)**

- B1. CT du magasin du Centre Pokémon construit.
  - Source (l. 268-269) : « Centre Pokémon (+Magasin, dont les CT sont selon les zones construites ?) ». La doc (l. 1542) a repris « Centre Pokémon (et magasin) » sans cette phrase, et aucune décision ne la tranche (recherches « CT », « zones construites »).
  - Question : « Les CT vendues au magasin du Centre Pokémon du Hameau dépendent-elles des zones construites ? »
  - Défaut tiré de la source : oui, chaque zone thématique construite (Feu/Désert, Eau/Rivière…) ajoute à la boutique les CT de son type.

- B2. « Lieux » ou « zones » : deux listes distinctes, jamais reliées.
  - Source : une liste de lieux (Musée, Arène, Centre Pokémon, Dôme de Concours, Zone de Combat, Centre Ranger, Parc Safari, bâtiment d'épuration) et une liste de 17 zones thématiques, puis « Les lieux créés ajouteront des bâtiments … et des zones où les Pokémon pourront apparaître … (dépend des zones créées) » et « Si on a construit toutes les zones : Jirachi » (l. 270-281). Le PDF emploie « lieux » et « zones » sans dire comment l'un débloque l'autre.
  - La doc (l. 1543, 1550) teste « Jirachi quand les 17 zones sont construites » mais ne dit pas comment on construit une zone.
  - Question : « Les 17 zones thématiques sont-elles elles-mêmes des lieux que les investisseurs proposent (à côté des 8 lieux utilitaires), ou chaque lieu utilitaire en débloque une ? » Défaut : les deux listes se proposent à l'investissement (le PDF écrit « proposer des lieux et y investir »).

- B3. Règle de capture au Parc Safari.
  - Source (l. 272-275) : « on n'a pas le droit de les attaquer avec nos Pokémon et ils peuvent s'enfuir ».
  - La doc reprend cette phrase mais ne dit pas comment on capture. La source est muette.
  - Question : « Au Parc Safari, capture par Poké Ball, par Capstick, ou les deux ? » Pas de défaut tiré de la source.

**Slice 37 (cartes)**

- B4. « Autre ? » dans la liste des champs d'une carte (PDF l. 312 : « - Autre ? »). La doc (l. 1709) n'a gardé que logo, nom, types, illustration, talent, description, faiblesses. Aucun ajout n'est décidé, alors que S49-S50 utilisent déjà BST, niveau, capacités.
  - Question : « Quels champs en plus sur la carte (numéro de Pokédex, rareté, stade évolutif, BST, capacités) ? »
  - Défaut : stade évolutif (déjà nécessaire pour la rareté) et numéro de Pokédex.

**Slices 28, 29 et 24 (porteur)**

- B5. Valeur du malus du Pokémon qui porte le dresseur.
  - Source : « il a un malus » (surf, l. 188) ; « ce Pokémon aura un malus » (vol, l. 294).
  - La doc (l. 652, 1561, 1576) écrit « malus » sans valeur (recherche « malus » : 4 occurrences, aucune valeur). Le même malus servirait pour la chevauchée de la slice 24. Le PDF ne donne aucun chiffre.
  - Question : « Quel malus pour le Pokémon porteur en combat (par exemple −25 % à ses statistiques), et le même pour surf, vol et chevauchée ? » Valeur à proposer par simulation ; défaut : un seul malus commun.

**Liste de mini-jeux (PDF l. 179-183)**

- B6. « escalade » apparaît deux fois : dans « CS (… escalade) ? » (l. 180) et seule, entre « forêt donjon mystère » et « Pokéathlon d'hiver » (l. 182). La doc ne traite l'escalade que comme CS (l. 653). Question : « Y a-t-il un mini-jeu d'escalade à part, ou seulement la CS ? » Défaut : seulement la CS, la seconde mention étant la même.

**Données**

- B7. Les 23 écarts de types entre les listes du PDF et le Pokédex (`scripts/extract_a_coder.rapport.md`) ne sont pas tranchés dans la doc : l. 2831 les compte (« 23 écarts de types avec le Pokédex ») sans dire quelle source fait foi. Exemples : 173-Mélo (normal) contre U173 Psy ; 974-Piétacé de mer (Eau/Ténèbres) contre U974M Eau ; plusieurs lignes Feu contre Feu/Roche (Noeunoeuf, Noadkoko, Napalmier).
  - Question : « Quand une liste du PDF et le Pokédex donnent des types différents, lequel gagne ? » Défaut : le Pokédex (importé du tableur à jour), les types du PDF étant des notes plus anciennes.

- B8. Identifiants Drive non extraits. Le PDF contient des liens que `pdftotext` coupe à la fin de ligne (identifiant avec espace ou tiret final) :
  - 3 apparences du Smartphone (l. 158) ;
  - 13 images de coordinateurs de concours (l. 223-227) ;
  - dossiers Mechas (l. 302) et Pokémon parasités (l. 230-235).
  
  Aucun de ces identifiants n'est dans le dépôt (seul le dossier « personnage » l. 117-118 l'est). La doc ne cite que les dossiers (l. 82). Ils sont à relire dans les annotations de lien du PDF, pas dans le texte.

---

## C. Contradictions avec une décision notée

Aucune contradiction non tranchée. Écarts entre le PDF et la doc, tous déjà décidés (à ne pas reposer) :

- Slice 24 : le PDF (l. 226-227) dit « Pokémon sauvages courant pour le rattraper » ; la doc suit la précision de l'utilisateur du 27/12 (les joueurs poursuivent le sbire).
- Badge Draconique : le PDF (l. 220) écrit « Draconique = Vol » ; décidé Dragon (doc l. 1962, question 7).
- Baie Citrus et Nabab : le PDF écrit « Citrus » et « Nabab » ; doc : Sitrus (l. 2629) et Nanab (l. 1306).
- Minage : le PDF (l. 219) donne 9-10 pour l'objet de Charbambin ; doc : 2 à 10, rareté selon les PV restants du mur (l. 1321, 1963).
- Pêche : le PDF (l. 206) dit que le mini-jeu ne s'arrête qu'au bouton d'arrêt ; doc (l. 1148) : un Pokémon remonté le coupe, selon le questionnaire 122.
- Mechas : le PDF (l. 302) dit « le type acier en plus » ; S48 (l. 1659, validée) : Acier remplace le second type des Mechas déjà à deux types.
- Slice 34 : voir A2 (ambiguïté de lecture, pas contradiction).
