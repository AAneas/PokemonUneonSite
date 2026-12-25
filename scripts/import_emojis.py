"""Génère src/data/emojis.json : l'emoji de chaque Pokémon du site.

Un emoji vient, dans cet ordre :
  0. de la table CHOISIS ci-dessous : l'emoji retenu par l'utilisateur quand les deux classeurs diffèrent ;
  1. de Protagonistes.xlsx : celui écrit devant un Pokémon dans la fiche d'un protagoniste ;
  2. de l'onglet 🎰Casino du classeur du Pokédex ;
  3. de la table INTERPRETES ci-dessous : choisi d'après ce que représente le Pokémon.

Un emoji donné à une forme précise (« Caninos mâle ») ne vaut que pour elle. Donné à une espèce sans
précision de forme (« Zorua »), il vaut aussi pour ses formes qui n'ont pas le leur. Les classeurs ne sont
que lus, et rien d'autre n'en est recopié que des paires emoji/Pokémon : ni surnom, ni nom de protagoniste.

Exemple, avec l'export à jour du tableur Google Sheets (son onglet Casino) :
    python -I -X utf8 scripts/import_emojis.py --workbook <export.xlsx>
"""
import argparse
import json
import re
import sys
import unicodedata
from pathlib import Path

from openpyxl import load_workbook


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA = PROJECT_ROOT / "src" / "data"

# Emojis chosen from what the Pokémon is meant to be, for those that the workbooks give none.
# A national number stands for every form of the species; an identifier ("U778+1") for that Pokémon only.
INTERPRETES = {
    "2": "🌱",  # Herbizarre : le bourgeon qu'il porte sur le dos
    "3": "🌺",  # Florizarre : la grande fleur épanouie
    "5": "🦎",  # Reptincel : salamandre à la queue enflammée
    "6": "🐉",  # Dracaufeu : dragon cracheur de feu
    "8": "🐢",  # Carabaffe : tortue à la queue en panache
    "9": "🔫",  # Tortank : les canons à eau de sa carapace
    "11": "🫛",  # Chrysacier : cocon vert en forme de cosse
    "12": "🦋",  # Papilusion : papillon
    "14": "🛡️",  # Coconfort : cocon dur qui se protège
    "15": "🐝",  # Dardargnan : guêpe aux dards
    "17": "🐦",  # Roucoups : oiseau
    "18": "🦅",  # Roucarnage : grand rapace
    "21": "🐦",  # Piafabec : moineau
    "22": "🦅",  # Rapasdepic : rapace au long bec
    "24": "🐍",  # Arbok : cobra
    "26": "🐭",  # Raichu : souris électrique
    "27": "🏜️",  # Sabelette : il vit dans le désert
    "28": "🦔",  # Sablaireau : dos couvert de piquants
    "29": "🐰",  # Nidoran♀ : petit lapin aux piquants empoisonnés
    "30": "💙",  # Nidorina : la lignée bleue des femelles
    "31": "👸",  # Nidoqueen : la reine
    "32": "🐇",  # Nidoran♂ : petit lapin à la corne empoisonnée
    "33": "💜",  # Nidorino : la lignée violette des mâles
    "34": "🤴",  # Nidoking : le roi
    "35": "🧚",  # Mélofée : fée
    "36": "🌕",  # Mélodelfe : fée venue de la lune
    "37": "🦊",  # Goupix : renard
    "38": "🦊",  # Feunard : renard aux neuf queues
    "40": "🎀",  # Grodoudou : ballon rose tout doux
    "42": "👄",  # Nosferalto : sa bouche immense
    "43": "🌱",  # Mystherbe : mauvaise herbe qui marche
    "44": "🤢",  # Ortide : son nectar puant
    "45": "🌺",  # Rafflesia : fleur géante
    "46": "🍄",  # Paras : insecte portant des champignons
    "47": "🧟",  # Parasect : insecte mené par son champignon
    "48": "🦟",  # Mimitoss : moucheron
    "49": "🦋",  # Aéromite : papillon de nuit
    "50": "🕳️",  # Taupiqueur : taupe qui sort de son trou
    "51": "⛏️",  # Triopikeur : il creuse sans cesse
    "52": "🪙",  # Miaouss : la pièce sur son front
    "53": "🐈",  # Persian : chat élégant
    "54": "🦆",  # Psykokwak : canard migraineux
    "55": "🏊",  # Akwakwak : nageur hors pair
    "56": "💢",  # Férosinge : toujours en colère
    "57": "😡",  # Colossinge : rage
    "59": "🦁",  # Arcanin : chien-lion à crinière, inspiré des lions gardiens
    "61": "🌀",  # Têtarte : la spirale de son ventre
    "62": "🥋",  # Tartard : nageur et combattant
    "63": "💤",  # Abra : il dort la plupart du temps
    "64": "🥄",  # Kadabra : sa cuillère
    "65": "🔮",  # Alakazam : pouvoirs psychiques
    "66": "💪",  # Machoc : tout en muscles
    "67": "🏋️",  # Machopeur : sa ceinture d'haltérophile
    "68": "👊",  # Mackogneur : ses quatre poings
    "70": "🔔",  # Boustiflor : plante en cloche
    "71": "🪤",  # Empiflor : plante carnivore qui piège ses proies
    "73": "🪼",  # Tentacruel : méduse
    "75": "⛰️",  # Gravalanch : rocher qui dévale les montagnes
    "76": "💣",  # Grolem : il explose
    "77": "🐴",  # Ponyta : poney de feu
    "78": "🦄",  # Galopa : licorne à la crinière de feu
    "79": "🦥",  # Ramoloss : d'une lenteur légendaire
    "80": "🐚",  # Flagadoss : le Kokiyas accroché à sa queue
    "82": "🧲",  # Magnéton : trois aimants
    "83": "🥬",  # Canarticho : son poireau
    "84": "🐓",  # Doduo : oiseau coureur à deux têtes
    "85": "🦃",  # Dodrio : oiseau coureur à trois têtes
    "86": "🦭",  # Otaria : otarie
    "87": "🦭",  # Lamantine : otarie des mers glacées
    "88": "🦠",  # Tadmorv : boue toxique
    "89": "☣️",  # Grotadmorv : boue la plus toxique
    "90": "🦪",  # Kokiyas : coquillage bivalve
    "91": "🛡️",  # Crustabri : coquille plus dure que le diamant
    "93": "👻",  # Spectrum : fantôme
    "94": "😈",  # Ectoplasma : sourire malicieux
    "95": "🪨",  # Onix : serpent de rochers
    "96": "💭",  # Soporifik : il mange les rêves
    "97": "🪀",  # Hypnomade : son pendule
    "99": "🦀",  # Krabboss : crabe à la pince géante
    "100": "🧨",  # Voltorbe : il explose au moindre choc
    "101": "💥",  # Électrode : explosion
    "103": "🌴",  # Noadkoko : palmier
    "105": "🦴",  # Ossatueur : sa massue en os
    "106": "🦵",  # Kicklee : ses coups de pied
    "107": "🥊",  # Tygnon : ses coups de poing
    "108": "👅",  # Excelangue : langue immense
    "110": "🌫️",  # Smogogo : nuage de gaz toxique
    "111": "🦏",  # Rhinocorne : rhinocéros
    "112": "🦖",  # Rhinoféros : rhinocéros dressé sur ses pattes arrière
    "114": "🧶",  # Saquedeneu : boule de lianes emmêlées
    "115": "🦘",  # Kangourex : kangourou
    "116": "🖋️",  # Hypotrempe : il crache de l'encre
    "119": "🐠",  # Poissoroy : poisson rouge
    "120": "⭐",  # Stari : étoile de mer
    "121": "🌟",  # Staross : étoile de mer brillante
    "122": "🤡",  # M. Mime : mime
    "123": "🦗",  # Insécateur : mante religieuse
    "124": "💋",  # Lippoutou : ses lèvres
    "125": "⚡",  # Élektek : l'éclair dessiné sur son torse
    "126": "🔥",  # Magmar : il crache du feu
    "127": "🪲",  # Scarabrute : scarabée à pinces
    "128": "🐂",  # Tauros : taureau
    "130": "🐉",  # Léviator : serpent de mer
    "131": "⛴️",  # Lokhlass : il fait traverser la mer
    "132": "🫠",  # Métamorph : masse qui change de forme
    "134": "💧",  # Aquali : eau
    "135": "⚡",  # Voltali : électricité
    "136": "🔥",  # Pyroli : feu
    "137": "💾",  # Porygon : Pokémon virtuel
    "138": "🐚",  # Amonita : ammonite fossile
    "139": "🐙",  # Amonistar : ses tentacules
    "140": "🪖",  # Kabuto : son nom veut dire « casque »
    "141": "⚔️",  # Kabutops : bras en forme de faux
    "142": "🦇",  # Ptéra : reptile volant fossile
    "143": "😴",  # Ronflex : il dort sans cesse
    "144": "❄️",  # Artikodin : oiseau légendaire de glace
    "145": "🌩️",  # Électhor : oiseau légendaire de foudre
    "146": "🔥",  # Sulfura : oiseau légendaire de feu
    "147": "🐍",  # Minidraco : petit serpent dragon
    "148": "🔮",  # Draco : les orbes de son cou
    "149": "🐲",  # Dracolosse : dragon bienveillant
    "150": "🧪",  # Mewtwo : créé en laboratoire
    "151": "🧬",  # Mew : il porte le code génétique de tous les Pokémon
    "154": "🌸",  # Méganium : la fleur autour de son cou
    "156": "🦡",  # Feurisson : mustélidé au corps allongé
    "157": "🌋",  # Typhlosion : le « Pokémon Volcan »
    "159": "🐊",  # Crocrodil : crocodile
    "160": "🐊",  # Aligatueur : crocodile aux puissantes mâchoires
    "162": "🦦",  # Fouinar : furet au long corps
    "165": "🐞",  # Coxy : coccinelle
    "166": "🥊",  # Coxyclaque : coccinelle boxeuse
    "168": "🕸️",  # Migalos : araignée et sa toile
    "169": "🦇",  # Nostenfer : chauve-souris à quatre ailes
    "170": "🏮",  # Loupio : ses antennes lumineuses
    "171": "💡",  # Lanturn : lumière des profondeurs
    "173": "⭐",  # Mélo : bébé étoile
    "174": "🎈",  # Toudoudou : petit ballon
    "175": "🥚",  # Togepi : bébé dans sa coquille
    "176": "😇",  # Togetic : il apporte le bonheur
    "177": "🐥",  # Natu : petit oiseau
    "178": "🗿",  # Xatu : oiseau totem
    "179": "🐑",  # Wattouat : mouton électrique
    "180": "🐏",  # Lainergie : mouton qui perd sa laine
    "181": "🔦",  # Pharamp : la lumière de sa queue guide les bateaux
    "182": "🌼",  # Joliflor : fleurs dansantes
    "183": "🐭",  # Marill : souris aquatique
    "184": "🐰",  # Azumarill : lapin aquatique
    "185": "🌳",  # Simularbre : il imite un arbre
    "186": "🐸",  # Tarpaud : grenouille
    "187": "🍃",  # Granivol : emporté par le vent
    "189": "☁️",  # Cotovol : boules de coton
    "191": "🌰",  # Tournegrin : graine
    "192": "🌻",  # Héliatronc : tournesol
    "193": "🪰",  # Yanma : libellule
    "194": "🦎",  # Axoloto : axolotl
    "195": "🐸",  # Maraiste : amphibien placide
    "196": "🌞",  # Mentali : le jour
    "197": "🌚",  # Noctali : la nuit
    "199": "👑",  # Roigada : la couronne de Kokiyas
    "200": "👻",  # Feuforêve : fantôme farceur
    "201": "🔤",  # Zarbi : lettres
    "202": "🥊",  # Qulbutoké : il encaisse et renvoie les coups
    "204": "🌲",  # Pomdepik : pomme de pin
    "205": "🏰",  # Foretress : forteresse
    "206": "🐍",  # Insolourdo : serpent à petites ailes
    "208": "⛓️",  # Steelix : serpent d'acier
    "210": "🐕",  # Granbull : bouledogue
    "212": "✂️",  # Cizayox : pinces tranchantes
    "214": "🪲",  # Scarhino : scarabée-rhinocéros
    "216": "🧸",  # Teddiursa : ourson
    "217": "🐻",  # Ursaring : ours
    "218": "🐌",  # Limagma : limace de lave
    "219": "🌋",  # Volcaropod : escargot volcan
    "220": "🐗",  # Marcacrin : marcassin
    "221": "🐗",  # Cochignon : sanglier laineux
    "222": "🪸",  # Corayon : corail
    "224": "🐙",  # Octillery : pieuvre
    "225": "🎁",  # Cadoizo : il apporte des cadeaux
    "226": "🪁",  # Démanta : raie manta
    "227": "🗡️",  # Airmure : oiseau d'acier aux ailes tranchantes
    "229": "😈",  # Démolosse : chien de l'enfer
    "230": "🐉",  # Hyporoi : dragon des mers
    "231": "🐘",  # Phanpy : petit éléphant
    "232": "🛞",  # Donphan : il roule comme une roue
    "233": "💿",  # Porygon2 : version améliorée de Porygon
    "234": "🦌",  # Cerfrousse : cerf
    "235": "🎨",  # Queulorior : il peint avec sa queue
    "236": "🥋",  # Debugant : apprenti combattant
    "237": "🤸",  # Kapoera : il tourne sur la tête
    "241": "🐄",  # Écrémeuh : vache laitière
    "242": "🥚",  # Leuphorie : l'œuf qu'elle porte
    "243": "⚡",  # Raikou : bête légendaire de la foudre
    "244": "🌋",  # Entei : bête légendaire née d'un volcan
    "245": "🌬️",  # Suicune : incarnation du vent du nord
    "247": "🚀",  # Ymphect : il fuse comme une fusée
    "248": "🦖",  # Tyranocif : dinosaure tyran
    "249": "🌀",  # Lugia : gardien des mers et des tempêtes
    "250": "🌈",  # Ho-Oh : arc-en-ciel
    "251": "⏱️",  # Celebi : il voyage dans le temps
    "253": "🌿",  # Massko : feuilles tranchantes sur les bras
    "254": "🌳",  # Jungko : seigneur de la jungle
    "255": "🐤",  # Poussifeu : poussin de feu
    "256": "🐓",  # Galifeu : coq combattant
    "257": "🐔",  # Braségali : coq de feu
    "259": "🐸",  # Flobio : amphibien des marais
    "260": "💪",  # Laggron : force colossale
    "262": "🐺",  # Grahyèna : hyène
    "264": "🦝",  # Linéon : raton laveur qui file droit
    "265": "🐛",  # Chenipotte : chenille
    "266": "🫛",  # Armulys : cocon
    "267": "🦋",  # Charmillon : papillon
    "268": "🥚",  # Blindalys : cocon de soie
    "269": "🦋",  # Papinox : papillon de nuit
    "271": "🪷",  # Lombre : la feuille de nénuphar sur sa tête
    "272": "💃",  # Ludicolo : il danse au son de la musique
    "273": "🌰",  # Grainipiot : gland
    "274": "🍂",  # Pifeuil : la feuille sur sa tête
    "275": "👺",  # Tengalice : tengu
    "277": "🐦",  # Hélédelle : hirondelle
    "279": "🦆",  # Bekipan : oiseau de mer au grand bec
    "280": "🫣",  # Tarsal : timide, caché sous sa frange
    "281": "🩰",  # Kirlia : elle danse
    "282": "👗",  # Gardevoir : sa robe
    "283": "🛼",  # Arakdo : il patine sur l'eau
    "284": "🦋",  # Maskadra : ailes aux yeux menaçants
    "286": "🍄",  # Chapignon : champignon boxeur
    "288": "🦍",  # Vigoroth : singe hyperactif
    "289": "🦥",  # Monaflèmit : paresseux
    "290": "🦗",  # Ningale : larve de cigale
    "291": "🥷",  # Ninjask : insecte ninja
    "292": "👻",  # Munja : carapace vide hantée
    "293": "🔈",  # Chuchmur : petite voix
    "294": "🔉",  # Ramboum : voix forte
    "295": "🔊",  # Brouhabam : voix assourdissante
    "296": "🤼",  # Makuhita : lutteur de sumo
    "297": "🖐️",  # Hariyama : ses gifles géantes
    "298": "🫧",  # Azurill : boule qui rebondit
    "301": "🐈",  # Delcatty : chatte élégante
    "302": "💎",  # Ténéfix : yeux de pierres précieuses
    "303": "🦷",  # Mysdibule : mâchoire trompeuse
    "305": "🛡️",  # Galegon : armure d'acier
    "306": "🏔️",  # Galeking : il règne sur une montagne
    "307": "🧘",  # Méditikka : méditation
    "308": "🧘‍♀️",  # Charmina : yoga
    "311": "➕",  # Posipi : le signe plus
    "312": "➖",  # Négapi : le signe moins
    "313": "✨",  # Muciole : luciole
    "314": "💫",  # Lumivole : elle guide les lucioles
    "315": "🌹",  # Rosélia : roses
    "316": "😋",  # Gloupti : estomac qui avale tout
    "317": "🍽️",  # Avaltout : il avale tout
    "319": "🦈",  # Sharpedo : requin
    "321": "🐳",  # Wailord : baleine géante
    "322": "🐪",  # Chamallot : chameau
    "323": "🌋",  # Camérupt : volcans sur le dos
    "325": "🐷",  # Spoink : cochon sauteur
    "326": "🐽",  # Groret : groin
    "327": "😵‍💫",  # Spinda : démarche titubante
    "328": "🐜",  # Kraknoix : fourmilion
    "329": "🪰",  # Vibraninf : ailes qui vibrent
    "330": "🏜️",  # Libégon : esprit du désert
    "332": "🌵",  # Cacturne : cactus épouvantail
    "334": "🎶",  # Altaria : il chante d'une belle voix
    "335": "🦡",  # Mangriff : mangouste
    "336": "🐍",  # Séviper : serpent
    "337": "🌙",  # Séléroc : rocher en croissant de lune
    "338": "☀️",  # Solaroc : rocher solaire
    "340": "🐟",  # Barbicha : poisson-chat
    "342": "🦞",  # Colhomard : homard
    "343": "🪆",  # Balbuto : poupée d'argile
    "344": "🏺",  # Kaorine : poterie ancienne
    "345": "🌷",  # Lilia : lys de mer fossile
    "346": "🪸",  # Vacilys : lys de mer fossile
    "347": "🦐",  # Anorith : crustacé fossile
    "348": "🛡️",  # Armaldo : armure
    "349": "🐟",  # Barpau : poisson terne
    "350": "💖",  # Milobellus : le plus beau des Pokémon
    "351": "🌦️",  # Morphéo : il change avec la météo
    "352": "🫥",  # Kecleon : il se rend invisible
    "354": "🧸",  # Branette : peluche abandonnée
    "355": "💀",  # Skelénox : crâne
    "356": "👁️",  # Téraclope : un œil unique
    "357": "🍌",  # Tropius : bananes au cou
    "358": "🎐",  # Éoko : carillon à vent
    "359": "⚠️",  # Absol : il annonce les catastrophes
    "361": "⛄",  # Stalgamin : enfant de neige
    "362": "👹",  # Oniglali : démon de glace
    "364": "🦭",  # Phogleur : phoque qui roule
    "365": "🦭",  # Kaimorse : morse
    "366": "🦪",  # Coquiperl : coquillage à perle
    "367": "🐍",  # Serpang : anguille des profondeurs
    "368": "🌸",  # Rosabyss : poisson rose élégant
    "369": "🐟",  # Relicanth : poisson fossile vivant
    "370": "💕",  # Lovdisc : en forme de cœur
    "371": "🐲",  # Draby : il rêve de voler
    "372": "🥚",  # Drackhaus : coquille protectrice
    "373": "🐉",  # Drattak : dragon
    "374": "🔩",  # Terhal : métal et aimant
    "375": "🦾",  # Métang : bras d'acier
    "376": "🤖",  # Métalosse : super-ordinateur d'acier
    "377": "🪨",  # Regirock : golem de roche
    "378": "🧊",  # Regice : golem de glace
    "379": "⚙️",  # Registeel : golem d'acier
    "380": "✈️",  # Latias : elle vole comme un avion
    "381": "🛩️",  # Latios : il vole comme un avion de chasse
    "382": "🌊",  # Kyogre : maître des océans
    "383": "🌍",  # Groudon : créateur des continents
    "384": "🌌",  # Rayquaza : maître du ciel
    "385": "🌠",  # Jirachi : il exauce les vœux
    "386": "🦠",  # Deoxys : virus venu de l'espace
    "387": "🌱",  # Tortipouss : pousse sur la tête
    "388": "🌳",  # Boskara : buissons sur la carapace
    "389": "🏝️",  # Torterra : un arbre sur son dos
    "391": "🐒",  # Chimpenfeu : singe de feu
    "392": "🔥",  # Simiabraz : couronne de flammes
    "393": "🐧",  # Tiplouf : manchot
    "394": "🐧",  # Prinplouf : manchot
    "395": "🔱",  # Pingoléon : son trident
    "397": "🐦",  # Étourvol : étourneau
    "398": "🦅",  # Étouraptor : rapace
    "399": "🦫",  # Keunotor : castor
    "403": "🐱",  # Lixy : lionceau électrique
    "404": "⚡",  # Luxio : félin électrique
    "405": "🦁",  # Luxray : lion électrique
    "406": "🌷",  # Rozbouton : bourgeon
    "407": "💐",  # Roserade : bouquets de roses
    "408": "🦖",  # Kranidos : dinosaure au crâne dur
    "409": "💥",  # Charkos : coups de tête dévastateurs
    "410": "🛡️",  # Dinoclier : visage en bouclier
    "411": "🧱",  # Bastiodon : mur infranchissable
    "412": "🧥",  # Cheniti : sa cape
    "413": "🧣",  # Cheniselle : sa cape devenue son corps
    "414": "🦋",  # Papilord : papillon de nuit
    "415": "🍯",  # Apitrini : rayons de miel
    "416": "🐝",  # Apireine : reine des abeilles
    "422": "🐌",  # Sancoki : limace de mer
    "423": "🐌",  # Tritosor : limace de mer
    "424": "🙌",  # Capidextre : mains au bout de ses queues
    "425": "🎈",  # Baudrive : ballon qui emporte les âmes
    "426": "🪂",  # Grodrive : il flotte dans le ciel
    "428": "🐰",  # Lockpin : lapin élégant
    "429": "🧙‍♀️",  # Magirêve : sorcière
    "430": "🎩",  # Corboss : chapeau de parrain
    "431": "🐈",  # Chaglam : chat
    "432": "😾",  # Chaffreux : chat bougon
    "435": "🦨",  # Moufflair : mouffette
    "436": "🪞",  # Archéomire : miroir de bronze
    "437": "🔔",  # Archéodong : cloche de bronze
    "438": "🪴",  # Manzaï : bonsaï
    "439": "🤡",  # Mime Jr. : petit mime
    "440": "🥚",  # Ptiravi : il porte un caillou rond comme un œuf
    "441": "🦜",  # Pijako : perroquet qui parle
    "442": "🪦",  # Spiritomb : esprits liés à une pierre
    "443": "🦈",  # Griknot : requin terrestre
    "444": "🦈",  # Carmache : requin terrestre
    "445": "🦈",  # Carchacrok : requin volant
    "446": "🍙",  # Goinfrex : glouton
    "447": "🐾",  # Riolu : il perçoit l'aura
    "448": "🐺",  # Lucario : maître de l'aura
    "450": "🦛",  # Hippodocus : hippopotame
    "452": "🦂",  # Drascore : scorpion
    "454": "☠️",  # Coatox : poison
    "455": "🪤",  # Vortente : plante carnivore
    "457": "🐟",  # Luminéon : poisson lumineux
    "458": "🪁",  # Babimanta : petite raie manta
    "460": "🎄",  # Blizzaroi : arbre enneigé
    "461": "🔪",  # Dimoret : griffes acérées
    "462": "🛸",  # Magnézone : soucoupe magnétique
    "463": "👅",  # Coudlangue : langue immense
    "464": "🔩",  # Rhinastoc : corne en forme de foreuse
    "465": "🧶",  # Bouldeneu : lianes
    "466": "🦍",  # Élekable : il tambourine sur sa poitrine
    "467": "🔥",  # Maganon : canons à feu
    "468": "🕊️",  # Togekiss : messager de la paix
    "469": "🚁",  # Yanmega : vol stationnaire
    "470": "🍃",  # Phyllali : feuilles
    "471": "❄️",  # Givrali : glace
    "472": "🦇",  # Scorvol : scorpion volant
    "473": "🦣",  # Mammochon : mammouth
    "474": "👾",  # Porygon-Z : programme déréglé
    "475": "⚔️",  # Gallame : lames aux coudes
    "476": "🧲",  # Tarinorme : moustache aimantée
    "477": "👻",  # Noctunoir : il guide les âmes
    "478": "👘",  # Momartik : femme des neiges en kimono
    "480": "🧠",  # Créhelf : le savoir
    "481": "❤️",  # Créfollet : les émotions
    "482": "💪",  # Créfadet : la volonté
    "483": "⏳",  # Dialga : maître du temps
    "484": "🌐",  # Palkia : maître de l'espace
    "485": "🌋",  # Heatran : il vit dans les volcans
    "486": "🗿",  # Regigigas : colosse qui a déplacé les continents
    "487": "🌀",  # Giratina : maître du Monde distorsion
    "488": "🌜",  # Cresselia : croissant de lune, beaux rêves
    "489": "💧",  # Phione : petit Pokémon des mers
    "490": "🌊",  # Manaphy : prince des mers
    "491": "🌑",  # Darkrai : cauchemars
    "492": "🌸",  # Shaymin : fleurs Gracidées
    "493": "🌌",  # Arceus : créateur de l'univers
    "494": "✌️",  # Victini : la victoire
    "495": "🐍",  # Vipélierre : serpent plante
    "496": "🌿",  # Lianaja : lianes
    "497": "👑",  # Majaspic : serpent royal
    "499": "🐷",  # Grotichon : cochon de feu
    "500": "🔥",  # Roitiflam : barbe de flammes
    "502": "🦦",  # Mateloutre : loutre
    "503": "⚔️",  # Clamiral : samouraï des mers
    "507": "🐕",  # Ponchien : chien
    "508": "🐕‍🦺",  # Mastouffe : chien de sauvetage
    "510": "🐆",  # Léopardus : léopard
    "511": "🥦",  # Feuillajou : sa touffe en brocoli
    "512": "🌿",  # Feuiloutan : singe plante
    "513": "🐵",  # Flamajou : singe de feu
    "514": "🔥",  # Flamoutan : singe de feu
    "515": "💦",  # Flotajou : singe d'eau
    "516": "🌊",  # Flotoutan : singe d'eau
    "517": "🌸",  # Munna : motifs de fleurs, mange les rêves
    "518": "😪",  # Mushana : fumée de rêve
    "519": "🐦",  # Poichigeon : pigeon
    "520": "🐦",  # Colombeau : pigeon
    "521": "🦚",  # Déflaisan : faisan
    "525": "🪨",  # Géolithe : roche
    "526": "💎",  # Gigalithe : cristaux
    "528": "💓",  # Rhinolove : nez en cœur
    "530": "⛏️",  # Minotaupe : taupe foreuse
    "531": "👂",  # Nanméouïe : il écoute les battements de cœur
    "533": "🏗️",  # Ouvrifier : sa poutre d'acier
    "534": "🧱",  # Bétochef : piliers de béton
    "535": "🎵",  # Tritonde : ondes sonores
    "536": "🎶",  # Batracné : il chante
    "537": "🐸",  # Crapustule : crapaud
    "538": "🥋",  # Judokrak : judoka
    "539": "🥋",  # Karaclée : karatéka
    "541": "🍃",  # Couverdure : enveloppé de feuilles
    "542": "🧵",  # Manternel : il coud des vêtements
    "544": "🛞",  # Scobolide : il roule
    "545": "🐛",  # Brutapode : mille-pattes géant
    "546": "☁️",  # Doudouvet : boule de coton
    "547": "🌬️",  # Farfaduvet : farceur porté par le vent
    "548": "🧅",  # Chlorobule : bulbe
    "549": "💃",  # Fragilady : danseuse fleurie
    "550": "🐟",  # Bargantua : poisson agressif
    "552": "🐊",  # Escroco : crocodile du désert
    "553": "🕶️",  # Crocorible : ses lunettes de soleil
    "554": "🎎",  # Darumarond : poupée daruma
    "555": "🔥",  # Darumacho : daruma de feu
    "556": "🌵",  # Maracachi : cactus danseur
    "557": "🦀",  # Crabicoque : bernard-l'ermite
    "558": "🦀",  # Crabaraque : bernard-l'ermite à la roche
    "559": "🦎",  # Baggiguane : lézard voyou
    "560": "🦎",  # Baggaïd : chef de bande
    "561": "🗿",  # Cryptéro : oiseau totem
    "563": "⚰️",  # Tutankafer : sarcophage
    "564": "🐢",  # Carapagos : tortue fossile
    "565": "🐢",  # Mégapagos : tortue fossile
    "566": "🦤",  # Arkéapti : oiseau préhistorique
    "567": "🦤",  # Aéroptéryx : oiseau préhistorique
    "569": "🗑️",  # Miasmax : tas d'ordures
    "571": "🦊",  # Zoroark : renard polymorphe
    "573": "🧹",  # Pashmilla : il aime la propreté
    "574": "🎀",  # Scrutella : poupée gothique
    "575": "🖤",  # Mesmérella : gothique
    "576": "✨",  # Sidérella : elle lit les étoiles
    "577": "🧫",  # Nucléos : cellule
    "578": "🦠",  # Méios : cellule qui se divise
    "579": "🧬",  # Symbios : cellules réunies
    "581": "🦢",  # Lakmécygne : cygne
    "582": "🍦",  # Sorbébé : cornet de glace
    "583": "🍨",  # Sorboul : coupe de glace
    "584": "🍧",  # Sorbouboul : deux boules de glace
    "585": "🍂",  # Vivaldaim : il change avec les saisons
    "586": "🦌",  # Haydaim : cerf des saisons
    "589": "🤺",  # Lançargot : chevalier à la lance
    "590": "🍄",  # Trompignon : champignon qui imite une Poké Ball
    "591": "🍄",  # Gaulet : champignon
    "592": "🪼",  # Viskuse : méduse fantôme
    "593": "🪼",  # Moyade : méduse fantôme
    "594": "💗",  # Mamanbo : il soigne les blessés
    "596": "🕸️",  # Mygavolt : toile électrique
    "598": "🌰",  # Noacier : graine d'acier hérissée
    "599": "⚙️",  # Tic : engrenages
    "600": "⚙️",  # Clic : engrenages
    "601": "⚙️",  # Cliticlic : engrenages
    "603": "⚡",  # Lampéroie : anguille électrique
    "604": "🐍",  # Ohmassacre : murène électrique
    "605": "👽",  # Lewsor : extraterrestre
    "606": "🛸",  # Neitram : extraterrestre
    "607": "🕯️",  # Funécire : bougie
    "608": "🪔",  # Mélancolux : lampe à huile
    "609": "👻",  # Lugulabre : lustre hanté
    "611": "🪓",  # Incisache : défenses en hache
    "612": "🐲",  # Tranchodon : dragon aux défenses tranchantes
    "613": "🤧",  # Polarhume : sa goutte au nez
    "614": "🐻‍❄️",  # Polagriffe : ours polaire
    "615": "❄️",  # Hexagel : flocon de neige
    "616": "🐌",  # Escargaume : escargot
    "617": "🥷",  # Limaspeed : ninja rapide
    "618": "🐟",  # Limonde : poisson plat
    "619": "🥋",  # Kungfouine : kung-fu
    "620": "🥋",  # Shaofouine : maître de kung-fu
    "621": "🐉",  # Drakkarmin : dragon
    "622": "🗿",  # Gringolem : golem d'argile
    "623": "🤖",  # Golemastoc : golem d'argile géant
    "624": "♟️",  # Scalpion : pion
    "625": "🔪",  # Scalproie : lames
    "626": "🦬",  # Frison : bison
    "628": "🦅",  # Gueriaigle : aigle
    "630": "🦴",  # Vaututrice : vautour aux os
    "631": "🔥",  # Aflamanoir : fourmilier de feu
    "632": "🐜",  # Fermite : fourmi d'acier
    "633": "🙈",  # Solochi : il ne voit rien
    "634": "🐲",  # Diamat : dragon à deux têtes
    "635": "🐉",  # Trioxhydre : dragon à trois têtes
    "636": "🐛",  # Pyronille : larve de feu
    "637": "🦋",  # Pyrax : papillon solaire
    "638": "🛡️",  # Cobaltium : épée de la justice, acier
    "639": "🪨",  # Terrakium : épée de la justice, roche
    "640": "🍃",  # Viridium : épée de la justice, plante
    "641": "🌪️",  # Boréas : tornade
    "642": "⛈️",  # Fulguris : orage
    "643": "🤍",  # Reshiram : dragon blanc de la vérité
    "644": "🖤",  # Zekrom : dragon noir des idéaux
    "645": "🌾",  # Démétéros : terres fertiles
    "646": "🧊",  # Kyurem : dragon de glace
    "647": "🦄",  # Keldeo : poulain à la corne
    "648": "🎼",  # Meloetta : chant et danse
    "649": "🔫",  # Genesect : canon sur le dos
    "650": "🌰",  # Marisson : coque de châtaigne
    "651": "🦔",  # Boguérisse : piquants
    "652": "🛡️",  # Blindépique : bouclier
    "653": "🦊",  # Feunnec : fennec
    "654": "🪄",  # Roussil : sa baguette
    "655": "🧙",  # Goupelin : magicien
    "657": "🐸",  # Croâporal : grenouille
    "658": "🥷",  # Amphinobi : grenouille ninja
    "659": "🐰",  # Sapereau : lapin creuseur
    "662": "🐦",  # Braisillon : passereau de feu
    "663": "🦅",  # Flambusard : rapace de feu
    "664": "🐛",  # Lépidonille : chenille
    "665": "🫛",  # Pérégrain : cocon
    "666": "🦋",  # Prismillon : papillon aux motifs variés
    "668": "🦁",  # Némélios : lion
    "669": "🌼",  # Flabébé : fée sur sa fleur
    "670": "🌸",  # Floette : fleur
    "671": "💐",  # Florges : jardin de fleurs
    "672": "🐐",  # Cabriolaine : chèvre
    "673": "🐐",  # Chevroum : chèvre de montagne
    "675": "🐼",  # Pandarbare : panda
    "676": "🐩",  # Couafarel : caniche
    "677": "🐱",  # Psystigri : chaton psychique
    "678": "😼",  # Mistigrix : chat aux pouvoirs psychiques
    "679": "🗡️",  # Monorpale : épée hantée
    "680": "⚔️",  # Dimoclès : deux épées
    "681": "🛡️",  # Exagide : épée et bouclier
    "682": "🧴",  # Fluvetin : parfum
    "683": "🌸",  # Cocotine : parfum
    "684": "🍭",  # Sucroquin : sucre
    "685": "🧁",  # Cupcanaille : pâtisserie
    "686": "🦑",  # Sepiatop : calmar
    "687": "🙃",  # Sepiatroce : il retourne tout
    "688": "🪨",  # Opermine : bernacles
    "689": "🖐️",  # Golgopathe : mains de bernacles
    "690": "🌿",  # Venalgue : algue
    "691": "🐉",  # Kravarech : dragon des algues
    "693": "🔫",  # Gamblast : pince-canon
    "694": "🦎",  # Galvaran : lézard solaire
    "695": "🦎",  # Iguolta : lézard solaire
    "697": "🦖",  # Rexillius : tyrannosaure
    "698": "🦕",  # Amagara : dinosaure
    "699": "🦕",  # Dragmara : dinosaure aux aurores
    "700": "🎀",  # Nymphali : ses rubans
    "701": "🤼",  # Brutalibré : catcheur
    "703": "💎",  # Strassie : joyau
    "704": "🐌",  # Mucuscule : visqueux
    "705": "🐌",  # Colimucus : visqueux
    "706": "🐉",  # Muplodocus : dragon visqueux
    "707": "🔑",  # Trousselin : il collectionne les clés
    "709": "🌳",  # Desséliande : arbre hanté
    "710": "🎃",  # Pitrouille : citrouille
    "711": "🎃",  # Banshitrouye : citrouille hantée
    "712": "🧊",  # Grelaçon : glaçon
    "713": "🧊",  # Séracrawl : iceberg
    "714": "🦇",  # Sonistrelle : chauve-souris
    "715": "🔊",  # Bruyverne : ondes sonores
    "716": "🦌",  # Xerneas : cerf de la vie
    "717": "🦅",  # Yveltal : oiseau de la destruction
    "718": "🐍",  # Zygarde : gardien de l'ordre
    "719": "💎",  # Diancie : joyau rose
    "720": "💍",  # Hoopa : ses anneaux
    "721": "♨️",  # Volcanion : vapeur
    "723": "🪶",  # Efflèche : ses plumes tranchantes
    "724": "🏹",  # Archéduc : l'archer
    "726": "🐈‍⬛",  # Matoufeu : chat noir au grelot de feu
    "727": "🐯",  # Félinferno : tigre catcheur
    "729": "🦭",  # Otarlette : otarie
    "730": "🧜‍♀️",  # Oratoria : sirène
    "733": "🦜",  # Bazoucan : toucan
    "735": "🕵️",  # Argouste : détective
    "736": "🐛",  # Larvibule : larve
    "737": "🔋",  # Chrysapile : pile
    "738": "🪲",  # Lucanon : lucane électrique
    "739": "🦀",  # Crabagarre : crabe boxeur
    "740": "🥶",  # Crabominable : crabe des neiges
    "741": "💃",  # Plumeline : danseuse
    "742": "🐝",  # Bombydou : petite abeille
    "743": "🎀",  # Rubombelle : abeille élégante
    "745": "🐺",  # Lougaroc : loup
    "746": "🐟",  # Froussardine : banc de poissons
    "748": "🪸",  # Prédastérie : étoile de mer venimeuse
    "749": "🐴",  # Tiboudet : âne
    "750": "🐎",  # Bourrinos : cheval de trait
    "751": "🫧",  # Araqua : bulle d'eau
    "752": "🕷️",  # Tarenbulle : araignée
    "753": "🦗",  # Mimantis : mante
    "754": "🌸",  # Floramantis : mante fleur
    "756": "🍄",  # Lampignon : champignon lumineux
    "758": "🦎",  # Malamandre : salamandre
    "760": "🫂",  # Chelours : câlin
    "761": "🍓",  # Croquine : fruit
    "762": "🍑",  # Candine : fruit
    "763": "👠",  # Sucreine : coups de pied
    "764": "💐",  # Guérilande : couronne de fleurs
    "765": "🦧",  # Gouroutan : orang-outan
    "766": "🏉",  # Quartermac : il lance des baies
    "768": "🤺",  # Sarmuraï : samouraï
    "769": "🏖️",  # Bacabouh : château de sable
    "770": "🏰",  # Trépassable : château de sable
    "771": "🥒",  # Concombaffe : concombre de mer
    "772": "🪖",  # Type:0 : masque
    "773": "💾",  # Silvallié : disquettes de types
    "774": "☄️",  # Météno : météore
    "775": "🪵",  # Dodoala : bûche
    "776": "💣",  # Boumata : carapace explosive
    "777": "🦔",  # Togedemaru : hérisson
    "779": "🦷",  # Denticrisse : dents
    "780": "👴",  # Draïeul : vieux dragon
    "781": "⚓",  # Sinistrail : ancre
    "782": "🐲",  # Bébécaille : bébé dragon
    "783": "🐲",  # Écaïd : dragon
    "784": "🐉",  # Ékaïser : dragon
    "785": "🐓",  # Tokorico : coq
    "786": "🦋",  # Tokopiyon : papillon
    "787": "🐂",  # Tokotoro : taureau
    "788": "🐟",  # Tokopisco : poisson
    "789": "🌌",  # Cosmog : nébuleuse
    "790": "💫",  # Cosmovum : protoétoile
    "791": "☀️",  # Solgaleo : soleil
    "792": "🌙",  # Lunala : lune
    "793": "🪼",  # Zéroïd : méduse
    "794": "💪",  # Mouscoto : muscles
    "795": "💅",  # Cancrelove : beauté
    "796": "🔌",  # Câblifère : câbles
    "797": "🚀",  # Bamboiselle : fusée
    "798": "📄",  # Katagami : papier
    "799": "🍽️",  # Engloutyran : il dévore tout
    "800": "💠",  # Necrozma : prisme
    "801": "🤖",  # Magearna : Pokémon artificiel
    "802": "👤",  # Marshadow : ombre
    "803": "☠️",  # Vémini : poison
    "804": "🐉",  # Mandrillon : dragon
    "805": "🧱",  # Ama-Ama : mur
    "806": "🤡",  # Pierroteknik : clown
    "807": "⚡",  # Zeraora : foudre
    "808": "🔩",  # Meltan : écrou
    "809": "🦾",  # Melmetal : métal
    "811": "🥢",  # Badabouin : baguettes de batterie
    "812": "🥁",  # Gorythmic : batterie
    "815": "⚽",  # Pyrobut : le footballeur
    "817": "🦎",  # Arrozard : lézard
    "818": "🕵️",  # Lézargus : espion
    "820": "🐿️",  # Rongrigou : écureuil
    "821": "🐦",  # Minisange : oiseau
    "822": "🐦‍⬛",  # Bleuseille : corbeau
    "823": "🚕",  # Corvaillus : taxi
    "824": "🐛",  # Larvadar : larve
    "825": "🪲",  # Coléodôme : scarabée
    "826": "🛰️",  # Astronelle : radar
    "828": "🦊",  # Roublenard : renard voleur
    "830": "☁️",  # Blancoton : coton
    "832": "🐏",  # Moumouflon : mouflon
    "833": "🐢",  # Khélocrok : tortue
    "834": "🐊",  # Torgamord : tortue alligator
    "835": "🐕",  # Voltoutou : chiot électrique
    "836": "⚡",  # Fulgudog : chien électrique
    "838": "🛒",  # Wagomine : wagonnet
    "839": "🚂",  # Monthracite : locomotive à charbon
    "840": "🍎",  # Verpom : pomme
    "841": "🍏",  # Pomdrapi : pomme
    "842": "🥧",  # Dratatin : tarte
    "844": "🐍",  # Dunaconda : serpent
    "845": "🐦",  # Nigosier : cormoran
    "846": "🐟",  # Embrochet : brochet
    "847": "🐟",  # Hastacuda : barracuda
    "848": "⚡",  # Toxizap : bébé électrique
    "849": "🎸",  # Salarsen : punk
    "851": "🐛",  # Scolocendre : scolopendre
    "852": "🐙",  # Poulpaf : pieuvre
    "853": "🤼",  # Krakos : lutteur
    "854": "🫖",  # Théffroi : théière hantée
    "855": "🫖",  # Polthégeist : théière hantée
    "856": "👒",  # Bibichut : chapeau
    "857": "🧹",  # Chapotus : balai
    "858": "🧙‍♀️",  # Sorcilence : sorcière
    "859": "😈",  # Grimalin : farceur
    "860": "👺",  # Fourbelin : farceur
    "861": "👹",  # Angoliath : ogre
    "862": "❌",  # Ixon : bras croisés
    "863": "🪖",  # Berserkatt : casque de viking
    "864": "🪸",  # Corayôme : corail
    "865": "🤺",  # Palarticho : chevalier au poireau
    "866": "⛸️",  # M. Glaquette : claquettes sur la glace
    "867": "🪦",  # Tutétékri : pierre
    "869": "🎂",  # Charmilly : gâteau
    "870": "🪖",  # Hexadron : escouade
    "872": "🐛",  # Frissonille : larve de glace
    "873": "🦋",  # Beldeneige : papillon des neiges
    "874": "🗿",  # Dolman : mégalithe
    "875": "🐧",  # Bekaglaçon : pingouin
    "876": "🤵",  # Wimessir : majordome
    "877": "🐹",  # Morpeko : hamster
    "878": "🐘",  # Charibari : éléphant
    "879": "🐘",  # Pachyradjah : éléphant
    "881": "🦕",  # Galvagla : fossile
    "882": "🐟",  # Hydragon : fossile
    "883": "🧊",  # Hydragla : fossile
    "884": "🏢",  # Duralugon : gratte-ciel
    "885": "👻",  # Fantyrm : fantôme
    "886": "🐉",  # Dispareptil : dragon
    "887": "🚀",  # Lanssorien : il lance des Fantyrm
    "888": "🗡️",  # Zacian : épée
    "889": "🛡️",  # Zamazenta : bouclier
    "890": "☄️",  # Éthernatos : météorite
    "891": "🐻",  # Wushours : ourson
    "892": "🥋",  # Shifours : maître
    "893": "🐒",  # Zarude : singe
    "894": "⚡",  # Regieleki : golem électrique
    "895": "🐉",  # Regidrago : golem dragon
    "896": "🐎",  # Blizzeval : cheval de glace
    "897": "🐴",  # Spectreval : cheval spectral
    "898": "👑",  # Sylveroy : roi
    "899": "🦌",  # Cerbyllin : cerf
    "900": "🪓",  # Hachécateur : haches
    "901": "🐻",  # Ursaking : ours
    "902": "🐟",  # Paragruel : poisson
    "903": "🔪",  # Farfurex : griffes
    "904": "🐡",  # Qwilpik : poisson-globe
    "905": "💘",  # Amovénus : amour
    "906": "🐱",  # Poussacha : chaton
    "907": "🐈",  # Matourgeon : chat
    "908": "🃏",  # Miascarade : magicien
    "910": "🐊",  # Crocogril : crocodile
    "911": "🎤",  # Flâmigator : il chante
    "913": "🦆",  # Canarbello : caneton
    "914": "💃",  # Palmaval : danseur
    "916": "🐷",  # Fragroin : cochon
    "918": "🕷️",  # Filentrappe : araignée
    "919": "🕸️",  # Lilliterelle : araignée
    "920": "🦗",  # Gambex : criquet
    "923": "🐹",  # Pohmarmotte : marmotte
    "924": "🐭",  # Compagnol : souris
    "925": "👪",  # Famignol : famille
    "929": "🫒",  # Olivado : olive
    "930": "🌳",  # Arboliva : olivier
    "931": "🦜",  # Tapatoès : perruche
    "932": "🧂",  # Selutin : sel
    "933": "🪨",  # Amassel : sel
    "934": "🧂",  # Gigansel : sel
    "936": "🛡️",  # Carmadura : armure
    "937": "⚔️",  # Malvalame : épées
    "939": "🐸",  # Ampibidou : grenouille
    "940": "🐦",  # Zapétrel : oiseau
    "941": "🦅",  # Fulgulairo : oiseau
    "942": "🐶",  # Grondogue : chiot
    "943": "🐕",  # Dogrino : chien
    "944": "🐁",  # Gribouraigne : souris
    "945": "🎨",  # Tag-Tag : graffiti
    "946": "🌾",  # Virovent : virevoltant
    "947": "🌾",  # Virevorreur : virevoltant
    "948": "🍄",  # Terracool : champignon
    "949": "🍄",  # Terracruel : champignon
    "950": "🦀",  # Craparoi : crabe
    "951": "🌶️",  # Pimito : piment
    "952": "🌶️",  # Scovilain : piment
    "954": "🪲",  # Bérasca : scarabée
    "956": "👁️",  # Cléopsytra : yeux psychiques
    "957": "🔨",  # Forgerette : marteau
    "958": "🔨",  # Forgella : marteau
    "959": "🔨",  # Forgelina : marteau
    "960": "🪱",  # Taupikeau : anguille
    "961": "🪱",  # Triopikeau : anguilles
    "962": "🦅",  # Lestombaile : oiseau
    "964": "🦸",  # Superdofin : héros
    "966": "🏎️",  # Vrombotor : moteur
    "967": "🦎",  # Motorizard : lézard
    "968": "🪱",  # Ferdeter : ver
    "969": "💎",  # Germéclat : cristal
    "970": "💎",  # Floréclat : cristal
    "971": "👻",  # Toutombe : chien fantôme
    "972": "🕯️",  # Tomberro : chien fantôme
    "973": "🦩",  # Flamenroule : flamant rose
    "974": "🐋",  # Piétacé : baleine
    "975": "🐳",  # Balbalèze : baleine
    "976": "🐟",  # Délestin : poisson
    "977": "🐋",  # Oyacata : poisson-chat géant
    "978": "🍣",  # Nigirigon : sushi
    "979": "😤",  # Courrousinge : rage d'outre-tombe
    "980": "🐸",  # Terraiste : poisson-amphibien
    "981": "🦒",  # Farigiraf : girafe
    "982": "🐍",  # Deusolourdo : serpent
    "983": "👑",  # Scalpereur : roi
    "984": "🦣",  # Fort-Ivoire : mammouth
    "985": "🎤",  # Hurle-Queue : cri
    "986": "🍄",  # Fongus-Furie : champignon
    "987": "👻",  # Flotte-Mèche : fantôme
    "988": "🦋",  # Rampe-Ailes : papillon
    "989": "⚡",  # Pelage-Sablé : électrique
    "990": "🛞",  # Roue-de-Fer : roue
    "991": "🎁",  # Hotte-de-Fer : hotte
    "992": "🤖",  # Paume-de-Fer : robot
    "993": "🤖",  # Têtes-de-Fer : robot
    "994": "🤖",  # Mite-de-Fer : robot
    "995": "🤖",  # Épine-de-Fer : robot
    "996": "🧊",  # Frigodo : glace
    "997": "🧊",  # Cryodo : glace
    "998": "🐉",  # Glaivodo : dragon de glace
    "1000": "🪙",  # Gromago : pièces d'or
    "1001": "📜",  # Chongjian : tablettes
    "1002": "🗡️",  # Baojian : épées
    "1003": "🏺",  # Dinglu : vase rituel
    "1004": "🔥",  # Yuyu : poisson de feu
    "1005": "🌙",  # Rugit-Lune : lune
    "1006": "⚔️",  # Garde-de-Fer : chevalier
    "1007": "🏍️",  # Koraidon : moto
    "1008": "🏍️",  # Miraidon : moto
    "1009": "🦕",  # Serpente-Eau : dinosaure
    "1010": "🗡️",  # Vert-de-Fer : lames de feuilles
    "1011": "🍎",  # Pomdramour : pomme
    "1012": "🍵",  # Poltchageist : matcha
    "1013": "🍵",  # Théffroyable : matcha
    "1014": "🐕",  # Félicanis : chien
    "1015": "🐒",  # Fortusimia : singe
    "1016": "🐦",  # Favianos : oiseau
    "1017": "🎭",  # Ogerpon : masques
    "1018": "🏢",  # Pondralugon : gratte-ciel
    "1019": "🍎",  # Pomdorochi : pomme
    "1020": "🔥",  # Feu-Perçant : feu
    "1021": "⚡",  # Ire-Foudre : foudre
    "1022": "🪨",  # Roc-de-Fer : roche
    "1023": "👑",  # Chef-de-Fer : couronne
    "1024": "🐢",  # Terapagos : tortue
    "1025": "🍡",  # Pêchaminus : mochi
    "1026": "🌱",  # Broussatif : pousse de la brousse
    "1029": "🐶",  # Caloulou : loulou de Poméranie
    "1032": "🦎",  # Ogéko : gecko
    "S935+1&615": "❄️",  # Valcryo : glace
    "S936F-dragardian": "🐲",  # Dragardien : dragon gardien
    "S936F-dragardian-dragardiengigamax": "🐲",  # Dragardien Gigamax : comme Dragardien
    "S936F-dragardian-megadragardien": "🐲",  # Méga-Dragardien : comme Dragardien
    "S936F-ragnardent": "🌋",  # Ragnardent : bouclier brûlant
    "S936F-ragnardent-megaragnardent": "🌋",  # Méga-Ragnardent : comme Ragnardent
    "S936F-ragnardent-ragnardentgigamax": "🌋",  # Ragnardent Gigamax : comme Ragnardent
    "S937E": "⚡",  # Voltecteur : casque électrique
    "S937E-megavoltecteur": "⚡",  # Méga-Voltecteur : comme Voltecteur
    "S937E-voltecteurgigamax": "⚡",  # Voltecteur Gigamax : comme Voltecteur
    "S937G": "🏔️",  # Avalance : avalanche
    "S937G-avalancegigamax": "🏔️",  # Avalance Gigamax : comme Avalance
    "S937G-megaavalance": "🏔️",  # Méga-Avalance : comme Avalance
    "U1017+1025": "🎭",  # Ogerpon+Pêchaminus : comme Ogerpon
    "U1026 ?": "🌱",  # Broussatif : pousse de la brousse
    "U1029 ?": "🐶",  # Caloulou : loulou de Poméranie
    "U103+1": "💥",  # Napalmier : palmier explosif
    "U1032 ?": "🦎",  # Ogéko : gecko
    "U104+1": "🦴",  # Ossatué : os, comme Ossatueur
    "U110+1": "🏭",  # Smogogros : fumées d'usine
    "U111+1": "🦏",  # Rhinos : rhinocéros
    "U122f": "👒",  # Mlle Mime : mademoiselle au chapeau
    "U124+1": "🎤",  # Sorcionna : diva
    "U128+1": "🐃",  # Minotauros : minotaure
    "U129Rf": "🐟",  # Magicarpe de rivière femelle : comme le mâle
    "U139+1": "🐙",  # Omonster : céphalopode fossile
    "U16+1E": "🌩️",  # Rouclair : Roucool de l'orage naissant
    "U16+1F": "🔥",  # Roucuisson : Roucool de feu
    "U16+1G": "🧊",  # Rouglacial : Roucool de glace
    "U16+2E": "⛈️",  # Roucorage : Roucool de la tempête
    "U16+2F": "🐦‍🔥",  # Roucalcine : oiseau de feu
    "U16+2G": "❄️",  # Roucouleur : Roucool du grand froid
    "U164+1": "🦉",  # Noarfright : hibou de la terreur nocturne
    "U166+1": "🐞",  # Magicoxy : coccinelle
    "U192+1f": "🌺",  # Fleureine : reine des fleurs
    "U192+1m": "🌰",  # Pestiseed : graine
    "U195": "🦎",  # Axolimbo : axolotl
    "U201+1": "🔣",  # Oizarbi : oiseau fait de symboles
    "U208+1": "🧊",  # Glacix : serpent de glace
    "U213+1": "⚰️",  # Cadavroc : cadavre
    "U227+1": "🌟",  # Éclairmure : oiseau étoilé
    "U234-1": "🦌",  # Bamdaim : faon
    "U262+1": "🪓",  # Barbaryèna : hyène barbare
    "U272f": "🥒",  # Kapparition : kappa, friand de concombre
    "U275m": "🥷",  # Ninjarmure : ninja en armure
    "U277+1": "🦅",  # Jupitaigle : aigle de Jupiter
    "U279+1": "🏴‍☠️",  # Piratross : albatros pirate
    "U29": "🐰",  # Nidoran femelle : comme Nidoran♀
    "U303+1": "🦷",  # Mandibroie : mâchoire
    "U313+1": "🥊",  # Lucarnage : luciole bagarreuse
    "U314+1": "🔆",  # Lumireine : reine lumineuse
    "U32": "🐇",  # Nidoran mâle : comme Nidoran♂
    "U321+1": "🦕",  # Wailoch : monstre du loch
    "U332+1": "🌵",  # Malfractus : cactus
    "U340+1": "🏮",  # Silueur : silure à la lueur de lanterne
    "U342+1": "🦞",  # Costhomard : homard
    "U349R": "🐟",  # Barpaud de rivière : poisson de rivière
    "U353+1": "🪆",  # Marionnetriste : poupée
    "U357-1": "🍌",  # Petiplant : petit fruit, avant Tropius
    "U358+1": "🎶",  # Glacéole : symphonie
    "U366": "🦪",  # Coquiperle : comme Coquiperl
    "U37-1": "🦊",  # Pixune : renardeau, avant Goupix
    "U370+1": "💘",  # Aphrodisc : cœur d'Aphrodite
    "U383+890": "🌍",  # Groudon-Éthernatos : comme Groudon
    "U384+890": "🌌",  # Rayquaza-Éthernatos : comme Rayquaza
    "U402+1": "🎼",  # Reqriquet : requiem
    "U415+1": "🐝",  # Apisoldat : abeille soldat
    "U424+1": "🐒",  # Guenombre : guenon de l'ombre
    "U429J": "🧙",  # Waranirique : sorcier
    "U432": "😻",  # Chadorable : chat adorable
    "U439": "🤡",  # Mime Jr : comme Mime Jr.
    "U484+483": "🌐",  # Paladia : comme Palkia
    "U487+890": "🌀",  # Giratina-Éthernatos : comme Giratina
    "U487O+890": "🌀",  # Giratina-Éthernatos Originel : comme Giratina
    "U49+1": "🦋",  # Millusion : papillon de nuit, après Aéromite
    "U493+800": "🌌",  # Arceus-Necrozma : comme Arceus
    "U493+890": "🌌",  # Arceus-Éthernatos : comme Arceus
    "U508": "🐺",  # Chaperonlouge : le loup du Petit Chaperon rouge
    "U51+1": "🌵",  # Cactuor : trio de cactus
    "U510+1": "🐈‍⬛",  # Nébulynx : lynx des ténèbres
    "U528+1": "🧛",  # Dragula : vampire
    "U529-1": "🦔",  # Petiaupe : petite taupe
    "U556+1": "🪇",  # Maracabre : maracas macabres
    "U561-1": "🪶",  # Cryplume : oiseau-plume, avant Cryptéro
    "U57f": "🦧",  # Agrenon : grand singe
    "U57m": "🐗",  # Férosanglier : singe-sanglier
    "U581+1": "☣️",  # Toxygne : cygne toxique
    "U586m": "🦌",  # Cryptidaim : cerf cryptide
    "U587-1": "🐿️",  # Emiga : petit écureuil, avant Emolga
    "U587+1": "🦇",  # Dramolga : écureuil volant des ténèbres
    "U609": "👠",  # Chanderillon : la pantoufle de Cendrillon
    "U621-1R": "🗿",  # Dragamin de nuit : comme Dragamin de jour
    "U621+1": "🗿",  # Gargon : gargouille
    "U64": "🪄",  # Avada : le sort lancé à la baguette
    "U65": "💀",  # Kedavra : la fin du sort mortel
    "U683J": "✨",  # Plumagie : plume magique
    "U683N": "🖋️",  # Stylence : plume d'écriture
    "U702+1": "❄️",  # Glaçondinde : glaçon
    "U707+1": "🗝️",  # Frousselien : clé de cauchemar
    "U718-20": "🐍",  # Zygarde 20% : comme Zygarde
    "U718-5": "🐍",  # Zygarde 5% : comme Zygarde
    "U718-70": "🐍",  # Zygarde 70% : comme Zygarde
    "U718-90": "🐍",  # Zygarde 90% : comme Zygarde
    "U718+006": "🐍",  # Zygarde+Dracaufeu : comme Zygarde
    "U718+150": "🐍",  # Zygarde+Mewtwo : comme Zygarde
    "U718+716": "🐍",  # Zygarde+Xerneas : comme Zygarde
    "U718+716+717": "🐍",  # Zygarde+Xerneas+Yveltal : comme Zygarde
    "U718+717": "🐍",  # Zygarde+Yveltal : comme Zygarde
    "U735+1": "🧥",  # Colomboss : l'imperméable de l'inspecteur Columbo
    "U738": "🚌",  # Scarabus : scarabée-bus
    "U756+1f": "🍄",  # Truffâme : champignon
    "U756+1m": "🍄",  # Vénévieux : vieux champignon vénéneux
    "U774+1": "🌠",  # Comèterreur : comète
    "U778+1": "🎭",  # Attaqui : évolution d'Uneon de Mimiqui, toujours sous un déguisement
    "U78+1": "🍃",  # Décolla : s'envole au vent
    "U781+1": "🚢",  # Épavantée : épave hantée
    "U781+2": "🐊",  # Mosamort : mosasaure
    "U78S": "🐎",  # Trépa : cheval revenu du trépas
    "U791+792": "☀️",  # Solgaleo-Lunala : comme Solgaleo
    "U83+1": "🤠",  # Cowboyticho : canard cowboy
    "U830+1": "💐",  # Ducoton : bouquet de fleurs
    "U832+1": "🐏",  # Bouquetagne : bouquetin
    "U855f": "🍵",  # Thétière : thé
    "U862": "🐯",  # Tigrêlon : tigre des neiges
    "U866f": "🎭",  # Misterrible : mime spectral
    "U866m": "🃏",  # Bouffombre : bouffon de l'ombre
    "U869+1": "🍦",  # Crèmadame : glace à la crème
    "U877+1J": "🐹",  # Mogpeko de jour : petit rongeur sage le jour
    "U877+1N": "😈",  # Mogpeko de nuit : diablotin la nuit
    "U87f+1": "🐳",  # Narvoile : narval voilé
    "U87m+1": "🐋",  # Narmure : narval en armure
    "U884-1": "🦕",  # Dinolugon : dinosaure
    "U896+897": "🐎",  # Blizzespectre : comme Blizzeval
    "U899": "🐐",  # Panfaon : faune, comme le dieu Pan
    "U904": "🦈",  # Sharqwill : requin
    "U91+1": "🪤",  # Crustattaque : coquille-piège à pinces
    "U91R": "🐚",  # Crustatrice : coquillage élégant
    "U925J": "🎩",  # Conjurat : rat prestidigitateur
    "U925N": "🐀",  # Compignoble : rat ignoble
    "U927+1": "🌭",  # Panteckel : teckel-pain
    "U931+1": "🦜",  # Pygargne : perroquet
    "U931+1E": "🦜",  # Pygargne Pierre Eau : comme Pygargne
    "U931+1F": "🦜",  # Pygargne Pierre Feu : comme Pygargne
    "U931+1P": "🦜",  # Pygargne Pierre Plante : comme Pygargne
    "U935+1&078": "🏇",  # Cavalypse : cavalier de l'apocalypse
    "U935+1&282": "🪽",  # Volkyrie : valkyrie ailée
    "U935+1&697": "🦖",  # Dominatyrex : tyrannosaure
    "U936": "🛡️",  # Feuvalier : armure enflammée, comme Carmadura
    "U936E": "🤺",  # Chevaliectre : chevalier à la lance
    "U937": "🕷️",  # Étinsecte : arachnide au casque kabuto
    "U937S": "☠️",  # Fauchevalier : chevalier faucheur
    "U937S-fauchevaliergigamax": "☠️",  # Fauchevalier Gigamax : comme Fauchevalier
    "U937S-megafauchevalier": "☠️",  # Méga-Fauchevalier : comme Fauchevalier
    "U937T": "🌑",  # Shinobscur : shinobi de l'obscurité
    "U945+1": "🦍",  # Gorifitti : gorille graffeur
    "U946-1": "🍼",  # Biberovent : bébé, avant Virovent
    "U950-1": "👷",  # Cravailleur : crabe travailleur
    "U962-1": "🐣",  # Estamplume : oisillon
    "U966+1": "🏎️",  # Vrombirage : bolide
    "U967+1": "🏍️",  # Accélézard : lézard-moto
    "U97+1": "💭",  # Âmetrompeur : baku, mangeur de rêves
    "U973+1": "🦩",  # Flamenrouge : flamant rose
    "U976-1": "🪚",  # Poissonneuse : poisson-tronçonneuse
    "U97N": "🕸️",  # Âmetrappeur : attrape-rêves
    "U981F": "🦄",  # Nirikirin : qilin, licorne d'Asie
    "U981T": "🦒",  # Kirinirik : girafe (kirin)
    "U982+1": "🐲",  # Dragolourdo : dragon
    "U982f": "💫",  # Wyrmagic : dragon magicien
    "U982m": "🐍",  # Insoatl : serpent à plumes
    "U983f": "👸",  # Scalpératrice : reine
    "U99+1": "🦀",  # Krabbosquet : crabe portant un bosquet
    "U9997": "🐤",  # Packdeux : poussin
    "U9998f": "🐔",  # Mairecotte : cocotte
    "U9998m": "🐥",  # Combassecour : poussin de basse-cour
    "U9999f": "🌨️",  # Grêlotte : poulette de la grêle
    "U9999m": "🐓",  # Cocombattant : coq de combat
    "UG332+1": "🌵",  # Malfractus Gigamax : comme Malfractus
    "UG484+483": "🌐",  # Paladia Gigamax : comme Paladia
    "UG774+1": "🌠",  # Comèterreur Gigamax : comme Comèterreur
    "UG78S": "🐎",  # Trépa Gigamax : comme Trépa
    "UG841/842": "🍏",  # Pomdrapi/Pomdramour Gigamax : comme Pomdrapi
    "UG888/889": "🗡️",  # Zacian/Zamazenta Gigamax : comme Zacian
    "UG898+": "👑",  # Sylveroy & Blizzespectre Gigamax : comme Sylveroy
    "UG936/938-carmaduragigamax": "🛡️",  # Carmadura Gigamax : comme Carmadura
    "UG936/938-chevaliectregigamax": "🤺",  # Chevaliectre Gigamax : comme Chevaliectre
    "UG936/938-etinsectegigamax": "🕷️",  # Étinsecte Gigamax : comme Étinsecte
    "UG936/938-feuvaliergigamax": "🛡️",  # Feuvalier Gigamax : comme Feuvalier
    "UG936/938-malvalamegigamax": "⚔️",  # Malvalame Gigamax : comme Malvalame
    "UG936/938-shinobscurgigamax": "🌑",  # Shinobscur Gigamax : comme Shinobscur
    "UG967+1": "🏍️",  # Accélézard Gigamax : comme Accélézard
    "UM104+1": "🦴",  # Méga-Ossatué : comme Ossatué
    "UM110+1": "🏭",  # Méga-Smogogros : comme Smogogros
    "UM124+1": "🎤",  # Méga-Sorcionna : comme Sorcionna
    "UM195": "🦎",  # Méga-Axolimbo : comme Axolimbo
    "UM227+1": "🌟",  # Méga-Éclairmure : comme Éclairmure
    "UM321+1": "🦕",  # Méga-Wailoch : comme Wailoch
    "UM332+1": "🌵",  # Méga-Malfractus : comme Malfractus
    "UM353+1": "🪆",  # Méga-Marionnetriste : comme Marionnetriste
    "UM370+1": "💘",  # Méga-Aphrodisc : comme Aphrodisc
    "UM380&381": "✈️",  # Méga-Latias & Méga-Latios : comme Latias
    "UM441+1": "🪉",  # Méga-Harpaon : comme Harpaon
    "UM493+800": "🌌",  # Méga-Arceus-Necrozma : comme Arceus
    "UM57m": "🐗",  # Méga-Férosanglier : comme Férosanglier
    "UM586m": "🦌",  # Méga-Cryptidaim : comme Cryptidaim
    "UM756+1f": "🍄",  # Méga-Truffâme : comme Truffâme
    "UM756+1m": "🍄",  # Méga-Vénévieux : comme Vénévieux
    "UM774+1": "🌠",  # Méga-Météno & Méga-Comèterreur : comme Comèterreur
    "UM78S": "🐎",  # Méga-Trépa : comme Trépa
    "UM830+1": "💐",  # Méga-Ducoton : comme Ducoton
    "UM866": "🃏",  # Méga-Bouffombre : comme Bouffombre
    "UM87f+1": "🐳",  # Méga-Narvoile : comme Narvoile
    "UM925J": "🎩",  # Méga-Conjurat : comme Conjurat
    "UM927+1": "🌭",  # Méga-Panteckel : comme Panteckel
    "UM936/937-megacarmadura": "🛡️",  # Méga-Carmadura : comme Carmadura
    "UM936/937-megachevaliectre": "🤺",  # Méga-Chevaliectre : comme Chevaliectre
    "UM936/937-megaetinsecte": "🕷️",  # Méga-Étinsecte : comme Étinsecte
    "UM936/937-megafeuvalier": "🛡️",  # Méga-Feuvalier : comme Feuvalier
    "UM936/937-megamalvalame": "⚔️",  # Méga-Malvalame : comme Malvalame
    "UM936/937-megashinobscur": "🌑",  # Méga-Shinobscur : comme Shinobscur
    "UM966+1": "🏎️",  # Méga-Vrombirage : comme Vrombirage
    "UM967+1": "🏍️",  # Méga-Accélézard : comme Accélézard
    "UM981F": "🦄",  # Méga-Nirikirin : comme Nirikirin
    "UM981T": "🦒",  # Méga-Kirinirik : comme Kirinirik
}

# Where Protagonistes.xlsx and the Casino sheet give two emojis, the one the user chose (2026-12-25): for the
# Pokémon of Uneon by its identifier, for an official Pokémon by its own ("0058").
CHOISIS = {
    "U58m": "🐶", "U129M": "𓆝", "U228": "🐕", "U276": "🪶", "U434": "🦨", "U725": "🐈", "U915": "🐗",
    "0058": "🐅", "0129": "🐟", "0228": "🐶", "0276": "🐦‍⬛", "0434": "🦨", "0725": "🐅", "0915": "🐖",
}

SEX_CELL = re.compile(r"[♂♀\ufe0f?\s]+")
SEX_WORDS = {"m": "mâle", "f": "femelle"}


def fold(text):
    """Without accents nor capitals: how names are compared."""
    text = unicodedata.normalize("NFD", text)
    return re.sub(r"\s+", " ", "".join(c for c in text if unicodedata.category(c) != "Mn").lower()).strip()


def is_symbol(text):
    """A short cell that is a picture, not a word: an emoji, or a sign such as "𓆝"."""
    return bool(text) and len(text) <= 12 and not any(c.isascii() and c.isalnum() for c in text) and text not in ("*", "-", "?")


def national_number(source_id):
    """The national number in an identifier of the workbook ("58m", "M3", "936F"); None for "778+1" and the like."""
    match = re.fullmatch(r"[A-Z]*(\d+)[A-Za-z]*", source_id.replace("?", "").strip())
    return int(match.group(1)) if match else None


def cited_name(cell):
    """ "(Malosse de Uneon)" and "Flambino ?" name Malosse and Flambino. """
    name = cell.strip().strip("()").strip()
    name = re.sub(r"\s+de Uneon$", "", name, flags=re.I)
    return re.sub(r"\s*\?$", "", name).strip()


def protagonist_citations(path, known):
    """(emoji, name, sex) for each Pokémon written in the sheets of the protagonists; `known` tells a name."""
    citations = []
    for sheet in load_workbook(path, read_only=True, data_only=True).worksheets:
        for row in sheet.iter_rows(values_only=True, max_col=7):
            cells = ["" if value is None else str(value).strip() for value in row]
            if not cells or not is_symbol(cells[0]):
                continue
            # The emoji, then a rank or a nickname, the species, and the sign of its sex.
            for position in range(1, len(cells) - 1):
                name = cited_name(cells[position])
                if name and SEX_CELL.fullmatch(cells[position + 1]) and known(name):
                    signs = cells[position + 1]
                    sex = "m" if "♂" in signs and "♀" not in signs else "f" if "♀" in signs and "♂" not in signs else None
                    citations.append((cells[0], name, sex))
                    break
    return citations


def casino_citations(path):
    """(emoji, identifier, name) for each Pokémon of the 🎰Casino sheet."""
    for sheet in load_workbook(path, read_only=True, data_only=True).worksheets:
        if "Casino" in sheet.title:
            rows = [["" if value is None else str(value).strip() for value in row] for row in sheet.iter_rows(values_only=True, max_col=3)]
            return [(row[0], row[1], row[2]) for row in rows if len(row) == 3 and is_symbol(row[0]) and row[1] and row[2]]
    raise SystemExit(f"{path} : aucun onglet « Casino »")


def main():
    parser = argparse.ArgumentParser(description="Associe un emoji à chaque Pokémon du site.")
    parser.add_argument("--protagonistes", type=Path, default=PROJECT_ROOT / "Protagonistes.xlsx")
    parser.add_argument("--workbook", type=Path, default=PROJECT_ROOT / "Unean_Pokemon.xlsx", help="Classeur du Pokédex, pour son onglet 🎰Casino.")
    parser.add_argument("--pokedex", type=Path, default=DATA / "pokedex.json")
    parser.add_argument("--officiels", type=Path, default=DATA / "officiels.json")
    parser.add_argument("--output", type=Path, default=DATA / "emojis.json")
    arguments = parser.parse_args()

    # Every Pokémon of the site: its identifier, name, national number, and identifier in the workbook.
    pokemon = [
        {"id": entry["id"], "name": entry["nameFr"], "national": entry["national"], "source": None, "plain": entry["form"] is None}
        for entry in json.loads(arguments.officiels.read_text(encoding="utf-8"))
    ]
    for entry in json.loads(arguments.pokedex.read_text(encoding="utf-8")):
        pokemon.append({
            "id": entry["id"], "name": entry["nameFr"], "national": national_number(entry["sourceId"]), "source": entry["sourceId"],
            # "725" is the species as a whole; "58m", "M3" or "570F" one of its forms.
            "plain": entry["sourceId"].isdigit(),
        })
    by_name = {}
    for entry in pokemon:
        by_name.setdefault(fold(entry["name"]), []).append(entry)

    def species_of(name):
        """The national number of a species named without its form: "Évoli" for "Évoli de jour" and "Évoli de nuit"."""
        numbers = {
            entry["national"] for entry in pokemon
            if entry["national"] is not None and (fold(entry["name"]) == fold(name) or fold(entry["name"]).startswith(fold(name) + " "))
        }
        return numbers.pop() if len(numbers) == 1 else None

    exact = {}     # identifier of a Pokémon → (emoji, where it comes from)
    species = {}   # national number → (emoji, where it comes from, name of the species as written there)
    conflicts = []
    unresolved = []

    def chosen(key):
        """True when the user already chose between the emojis of that Pokémon, or of that species (a number)."""
        return key in CHOISIS or (isinstance(key, int) and f"{key:04d}" in CHOISIS)

    def give(target, key, emoji, origin, label):
        if key not in target:
            target[key] = (emoji, origin, label)
        elif target[key][0] != emoji and target[key][1] != origin and not chosen(key):
            conflict = f"{label} : {target[key][0]} ({target[key][1]}) gardé, {emoji} ({origin}) écarté"
            if conflict not in conflicts:
                conflicts.append(conflict)

    if arguments.protagonistes.exists():
        for emoji, name, sex in protagonist_citations(arguments.protagonistes, lambda name: fold(name) in by_name or species_of(name) is not None):
            named = by_name.get(fold(name), [])
            if sex:
                named = named + by_name.get(fold(f"{name} {SEX_WORDS[sex]}"), [])
            for entry in named:
                give(exact, entry["id"], emoji, "Protagonistes", entry["name"])
            # Named without its form: the emoji is the one of the species.
            if not named or any(entry["plain"] for entry in named):
                number = species_of(name)
                if number is None:
                    unresolved.append(f"Protagonistes : {emoji} {name}")
                else:
                    give(species, number, emoji, "Protagonistes", name)
    else:
        print(f"{arguments.protagonistes} est absent : emojis des protagonistes ignorés.", file=sys.stderr)

    by_source = {entry["source"]: entry for entry in pokemon if entry["source"]}
    for emoji, identifier, name in casino_citations(arguments.workbook):
        entry = by_source.get(identifier)
        if entry is None or fold(entry["name"]) != fold(name):
            candidates = [candidate for candidate in by_name.get(fold(name), []) if candidate["source"]]
            entry = candidates[0] if len(candidates) == 1 else None
        if entry is None:
            unresolved.append(f"Casino : {emoji} {identifier} {name}")
            continue
        give(exact, entry["id"], emoji, "Casino", entry["name"])
        if entry["plain"]:
            # The official Pokémon of that very name, and the forms of the species that have no emoji of their own.
            for other in by_name.get(fold(name), []):
                give(exact, other["id"], emoji, "Casino", other["name"])
            give(species, entry["national"], emoji, "Casino", name)

    official_names = {entry["national"]: entry["name"] for entry in pokemon if entry["source"] is None and entry["plain"]}

    def of_species(entry, name):
        """True when the Pokémon bears the name of the species: "Méga-Évoli" for Évoli, not a Pokémon whose number is a slip."""
        return name is not None and re.search(rf"(?<!\w){re.escape(fold(name))}(?!\w)", fold(entry["name"])) is not None

    emojis = {}
    origins = {}
    missing = []
    for entry in pokemon:
        number = entry["national"]
        inherited = species.get(number)
        found = (
            ((CHOISIS[entry["id"]], "choix") if entry["id"] in CHOISIS else None)
            or exact.get(entry["id"])
            or ((INTERPRETES[entry["id"]], "interprétation") if entry["id"] in INTERPRETES else None)
            or (inherited if inherited and of_species(entry, inherited[2]) else None)
            or ((INTERPRETES[str(number)], "interprétation") if str(number) in INTERPRETES and of_species(entry, official_names.get(number)) else None)
        )
        if found:
            emojis[entry["id"]] = found[0]
            origins[found[1]] = origins.get(found[1], 0) + 1
        else:
            missing.append(f"{entry['id']} {entry['name']}")

    arguments.output.write_text(json.dumps(emojis, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{arguments.output} : {len(emojis)} Pokémon avec un emoji sur {len(pokemon)} "
          f"({', '.join(f'{count} par {origin}' for origin, count in origins.items())}).")
    for title, lines in (
        ("Emojis différents pour un même Pokémon", conflicts),
        ("Lignes dont le Pokémon n'a pas été reconnu", sorted(set(unresolved))),
        ("Pokémon encore sans emoji (à ajouter à INTERPRETES)", missing),
    ):
        if lines:
            print(f"\n{title} :")
            for line in lines:
                print(f"  {line}")


if __name__ == "__main__":
    main()
