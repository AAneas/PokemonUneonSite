"""Importe les capacités de l'onglet 📊Stats de Unean_Pokemon.xlsx (lu seulement, jamais modifié).

Sorties :
  src/data/capacites.json             les capacités (une par nom) et les capacités apprises par bloc de Pokémon
  scripts/import_capacites.rapport.md ce qui est à relire : valeurs non comprises, capacités qui varient d'une ligne
                                      à l'autre, blocs et lignes dont le rattachement est à vérifier

Règles (DOCUMENT_CODAGE.md, annexe A.3, d'après a_coder.pdf) :
  - une capacité sans catégorie est une capacité de statut ;
  - si une capacité varie d'une ligne à l'autre, la dernière ligne fait foi.

Un bloc va d'une ligne vide à la suivante ; un titre seul dans la colonne A, sous des capacités, ouvre aussi un bloc.

À qui un bloc s'adresse :
  - sa colonne A est la fiche de la famille : le nom du Pokémon, ses précisions (« de rivière », « mâle »), ses
    talents, et les noms des évolutions et des formes qui apprennent les mêmes capacités ;
  - quand un nom désigne plusieurs entrées du Pokédex (mâle et femelle, formes, Uneon et Sinnoh), le bloc est celui
    des entrées dont il écrit le talent ; s'il n'en écrit aucun, il vaut pour toutes ;
  - un Pokémon nommé par plusieurs blocs prend celui qui le nomme le plus précisément : le bloc à son nom, puis un
    bloc qui le cite, puis un bloc de son espèce, puis le bloc de sa famille ; à égalité, le premier.

À qui une ligne s'adresse, quand ce n'est pas à tout le bloc :
  - colonne B (colonne A vide) : des Pokémon du bloc, en entier ou en abrégé (« mentali », « phyll nymph »,
    « evojour »), ou « tous sauf rugissement » (tous, sauf ceux de la ligne de cette capacité) ;
  - colonne C « <-- » : le Pokémon nommé en colonne A ; « jour », « nuit » : la forme de jour, la forme de nuit ;
  - colonne A d'un bloc de formes (Motisma) : le type de la forme, « Normal, Feu », « Tous sauf Spectre », « Rien »
    (la forme qui n'a pas de type à elle) ;
  - une Méga-évolution et une forme Gigamax suivent le Pokémon dont elles viennent.

Décisions de l'auteur (25/12/2026) : les lignes 3119 à 3160 et le bloc « Rien » ne sont pas repris ; « evoli &
evolitions » est le bloc d'Évoli et de toutes ses évolutions ; les Méga-évolutions et les formes Gigamax sont des
changements de forme en combat qui ne changent pas les capacités apprises : elles n'ont pas de bloc, et battleForms
donne le Pokémon dont elles viennent ; un bloc marqué « m » ou « f » à côté du nom est celui d'un sexe, quand le
Pokédex n'a qu'une entrée pour les deux (Kidgourou).

Usage : python -I scripts/import_capacites.py [--workbook …] [--output …] [--report …]
"""
import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

from openpyxl import load_workbook

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORKBOOK = PROJECT_ROOT / "Unean_Pokemon.xlsx"
DEFAULT_POKEDEX = PROJECT_ROOT / "src" / "data" / "pokedex.json"
DEFAULT_OUTPUT = PROJECT_ROOT / "src" / "data" / "capacites.json"
DEFAULT_REPORT = PROJECT_ROOT / "scripts" / "import_capacites.rapport.md"

HEADER_ROW = 10
TYPES = [
    "Normal", "Feu", "Eau", "Électrique", "Plante", "Glace", "Combat", "Poison", "Sol", "Vol", "Psy", "Insecte",
    "Roche", "Spectre", "Dragon", "Ténèbres", "Acier", "Fée", "Divin",
]
TYPE_FIXES = {"normale": "Normal"}
CATEGORIES = {"physique": "Physique", "spéciale": "Spéciale", "spécial": "Spéciale", "statut": "Statut", "status": "Statut"}
ALWAYS = {"-", "forcément", "toujours", "touche forcément"}

# Decisions of the author (25/12/2026).
# A scratch area where names sit in the type column.
IGNORED_ROWS = (3119, 3160)
# The moves of Motisma without a game, laid out to be pasted into « Protagonistes ».
IGNORED_BLOCKS = {"rien"}
# The lines whose column of the moves holds an effect instead of a name (demand of the user, 27/12/2026): the move
# whose effect it is.
NAME_FIXES = {
    "Puissance doublée sous Pluie, et change de type : Zénith (feu), Grêle (Glace), Pluie (Eau), Tempête de sable (Roche)": "Ball'Météo",
}
# The blocks that name a family instead of a Pokémon: its species first, then its evolutions.
FAMILIES = {
    "evoli & evolitions": ("Évoli", "Aquali", "Voltali", "Pyroli", "Mentali", "Noctali", "Phyllali", "Givrali", "Nymphali"),
}

# How precisely a block names a Pokémon, the most precise first.
OWN, CITED, SPECIES, SPECIES_CITED, FAMILY = range(5)
RANKS = ["bloc à son nom", "bloc qui le cite", "bloc de son espèce", "bloc qui cite son espèce", "bloc de sa famille"]

QUALIFIER = re.compile(r"(?:de |d')\S|(?:mâle|femelle)$", re.IGNORECASE)
EXCEPT = re.compile(r"(?:tous sauf|pas) (.+)")
EVOLUTIONS = {"evolition", "evolitions", "evolution", "evolutions"}
BATTLE_FORM = re.compile(r"^mega-| gigamax$")
SEXES = {"m": " (mâle)", "f": " (femelle)"}
# The Pokémon a Méga-evolution or a Gigamax form comes from, where its name does not say it (decision of the author,
# 25/12/2026). A Méga or a Gigamax keeps the moves of the very Pokémon that changes form: these are only the ones shown
# first, and a form may come from several Pokémon. "0483": the official one.
BATTLE_FORM_ORIGINS = {
    "UMFL282": ["UF282"], "UMFT282": ["UF282"],
    "UM313": ["U313F", "U313A"], "UM314": ["U314I", "U314T"], "UG972": ["U972J", "U972N"],
    "UM385": ["U385R", "U385C"], "UM178": ["U178m", "U178f"],
    "UM678f": ["U678"], "UM678m": ["U678"],
    "UG983?": ["U983B", "U983L"],
    "UG483": ["U483", "0483"], "UG484": ["U484", "0484"], "UM487": ["U487", "0487"], "UM718": ["U718-90", "0718"],
    "UM493": ["0493"], "UG493": ["0493"],
    "UG892F": ["U892F"], "UG892D": ["U892D"],
    "UM380&381": ["U380", "U381"], "UM416": ["U416", "U415+1"], "UM774+1": ["U774", "U774+1"],
    "UG841/842": ["U841", "U1011"], "UG888/889": ["U888", "U889"], "UG898+": ["U898", "U896+897"],
}


def text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return re.sub(r"\s+", " ", str(value).replace("’", "'")).strip()


def fold(value):
    value = unicodedata.normalize("NFD", value.lower())
    return re.sub(r"[^a-z0-9]", "", "".join(char for char in value if unicodedata.category(char) != "Mn"))


def plain(value):
    """Lower case without accents: what two spellings of a name share ("Tyranocif gigamax", "Tyranocif Gigamax")."""
    value = unicodedata.normalize("NFD", value.lower())
    return re.sub(r"\s+", " ", "".join(char for char in value if unicodedata.category(char) != "Mn")).strip()


def talent_words(*cells):
    """The talents some cells write: "Intimidation ; Talent caché : Colérique", "Force Sable ?", "M : Rivalité ; F : Cran"."""
    words = set()
    for cell in cells:
        words.update(fold(part) for part in re.split(r"[;:.,/()]| ou ", cell or ""))
    return {word for word in words if len(word) > 2}


def parse_type(raw):
    """The type of a move, or None when it changes ("dépend", "Fée ou Spectre"); `known` False for anything else."""
    if not raw:
        return None, True
    fixed = TYPE_FIXES.get(raw.lower(), raw)
    for name in TYPES:
        if fold(name) == fold(fixed):
            return name, True
    variable = fold(raw) in ("depend", "varie") or " ou " in raw
    return None, variable


def parse_category(raw):
    """A move without a category is a status move; None when it changes ("dépend", "Phy/Spé")."""
    if raw in ("", "~"):
        return "Statut", True
    if raw.lower() in CATEGORIES:
        return CATEGORIES[raw.lower()], True
    return None, fold(raw) in ("depend", "physpe")


def parse_power(raw):
    """What the "Force" column says: the power of a hit, how many hits, and what could not be turned into numbers."""
    if raw in ("", "-", "~"):
        return {"power": 0}
    if raw.isdigit():
        return {"power": int(raw)}
    match = re.fullmatch(r"(\d+)\s*[x*×]\s*(\d+)", raw)
    if match:
        return {"power": int(match[1]), "hits": int(match[2])}
    match = re.fullmatch(r"(\d+)x", raw)
    if match:
        # « 25x » : several hits, or a power multiplied by something; the number is typed in, or drawn from 2 to 5.
        return {"power": int(match[1]), "hits": "variable"}
    if re.fullmatch(r"\d+(\+\d+)+", raw):
        powers = [int(part) for part in raw.split("+")]
        return {"power": powers[0], "powers": powers}
    match = re.fullmatch(r"(\d+)\s*(\(.+\)|en deux tours|\. .+)", raw)
    if match:
        return {"power": int(match[1]), "powerNote": raw}
    return {"power": None, "powerNote": raw}


def parse_accuracy(raw):
    """What the "Précision" column says: a number, or None with `alwaysHits` for a move that cannot miss."""
    if raw.isdigit():
        return {"accuracy": int(raw), "alwaysHits": False}
    if raw.lower() in ALWAYS or raw == "":
        return {"accuracy": None, "alwaysHits": True}
    if raw.lower().startswith("forcément"):
        return {"accuracy": None, "alwaysHits": True, "accuracyNote": raw}
    match = re.fullmatch(r"(\d+)\s*\(.+\)", raw)
    if match:
        return {"accuracy": int(match[1]), "alwaysHits": False, "accuracyNote": raw}
    return {"accuracy": None, "alwaysHits": False, "accuracyNote": raw}


def read_rows(workbook):
    book = load_workbook(workbook, read_only=True, data_only=True)
    sheet = next(sheet for sheet in book.worksheets if "Stats" in sheet.title)
    for number, row in enumerate(sheet.iter_rows(min_row=HEADER_ROW + 1, values_only=True), HEADER_ROW + 1):
        if IGNORED_ROWS[0] <= number <= IGNORED_ROWS[1]:
            continue
        cells = [text(value) for value in (list(row) + [None] * 10)[:10]]
        cells[4] = NAME_FIXES.get(cells[4], cells[4])
        yield number, cells


def read_blocks(rows):
    """The blocks of the sheet: the rows between two empty ones. A title alone in the column A, under moves, opens one too."""
    block = []
    for number, cells in rows:
        if not any(cells):
            if block:
                yield block
            block = []
            continue
        if cells[0] and not any(cells[3:]) and any(row[4] for _number, row in block):
            yield block
            block = []
        block.append((number, cells))
    if block:
        yield block


class Pokedex:
    def __init__(self, path):
        self.entries = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        self.by_id = {entry["id"]: entry for entry in self.entries}
        self.by_name = defaultdict(list)
        for entry in self.entries:
            self.by_name[fold(entry["nameFr"])].append(entry["id"])

    @staticmethod
    def spelled(name):
        return re.sub(r"\s+F$", " femelle", re.sub(r"\s+M$", " mâle", name))

    def named(self, name):
        """The entries of exactly that name ("Zigzaton F": the female; "Tyranocif": the one of Uneon and the one of Sinnoh)."""
        return list(self.by_name.get(fold(self.spelled(name)), []))

    def forms(self, name):
        """The forms of that name: its male and its female, else the entries whose name goes on after it ("Loupio de mer")."""
        name = self.spelled(name)
        if not fold(name):
            return []
        sexes = [entry["id"] for entry in self.entries if fold(entry["nameFr"]) in (fold(name) + "male", fold(name) + "femelle")]
        return sexes or [entry["id"] for entry in self.entries if plain(entry["nameFr"]).startswith(plain(name) + " ")]

    def ids(self, name):
        """The entries a name is about: those of that name, else its forms."""
        return self.named(name) or self.forms(name)

    def name(self, identifier):
        return self.by_id[identifier]["nameFr"]

    def types(self, identifier):
        return self.by_id[identifier].get("types") or []

    def talents(self, identifier):
        entry = self.by_id[identifier]
        return talent_words(entry.get("ability"), entry.get("starterAbility"))

    def battle_form(self, identifier):
        """Whether an entry is a Méga-evolution or a Gigamax form: a change of form in a fight, which learns nothing of its own."""
        return bool(BATTLE_FORM.search(plain(self.name(identifier))))

    def sexed(self, identifier):
        """Whether the Pokédex has an entry for each sex of this Pokémon ("Kangourex mâle"), unlike Kidgourou."""
        return bool(re.search(r" (?:male|femelle)$", plain(self.name(identifier))))

    def origin(self, identifier):
        """The Pokémon a Méga-evolution or a Gigamax form comes from, of its region, with its types when several fit."""
        entry = self.by_id[identifier]
        base = re.sub(r"^mega-| [xy]$| gigamax$", "", plain(entry["nameFr"]))
        found = [other for other in self.entries
                 if plain(other["nameFr"]) == base and not self.battle_form(other["id"]) and other["id"] != identifier]
        # No entry of that very name ("Méga-Évoli"): its forms ("Évoli de jour"), the one with its types.
        found = found or [other for other in self.entries if plain(other["nameFr"]).startswith(base + " ")
                          and not self.battle_form(other["id"]) and other.get("types") == entry.get("types")]
        found = [other for other in found if other.get("category") == entry.get("category")] or found
        found = [other for other in found if other.get("types") == entry.get("types")] or found
        return found[0]["id"] if found else None


def read_block(rows, pokedex):
    """What a block says: the Pokémon its column A names, the talents it writes, and its rows of moves."""
    label = next((cells[0] for _number, cells in rows if cells[0]), "")
    block = {"row": rows[0][0], "label": label, "names": [], "side": [], "rows": [], "repeated": [], "unknown": [], "family": FAMILIES.get(plain(label))}
    # « m » or « f » next to the name: the block of the male or of the female (Kidgourou, one entry of the Pokédex for both).
    block["sex"] = next((fold(cells[2]) for _number, cells in rows if cells[0] == label), "")
    block["sex"] = block["sex"] if block["sex"] in ("m", "f") else ""
    moves_seen = False
    for number, cells in rows:
        side, only, mark, _level, name = cells[:5]
        if not name:
            # Above the moves: a name (it is one of the Pokédex, or it bears the mark of a Pokémon), a title, a talent.
            if side and not moves_seen and (pokedex.ids(side) or mark in ("U", "S")):
                block["names"].append(side)
            elif side:
                block["side"].append(side)
            continue
        row = {"number": number, "cells": cells, "target": None, "typed": "", "only": "", "time": fold(mark) if fold(mark) in ("jour", "nuit") else ""}
        if side and not moves_seen and not block["names"]:
            block["names"].append(side)
        elif side and mark == "<--":
            row["target"] = side
        elif side and block["names"] and QUALIFIER.match(side) and pokedex.ids(f"{block['names'][0]} {side}"):
            block["names"][0] = f"{block['names'][0]} {side}"
        elif side and pokedex.named(side):
            if fold(side) in [fold(known) for known in block["names"]]:
                block["repeated"].append((number, side))
            else:
                block["names"].append(side)
        elif side:
            block["side"].append(side)
            row["typed"] = side
        # The column B is about the move when the column A leaves the row free; next to a talent, it tells about it.
        if only and side:
            block["unknown"].append((number, f"colonne B à côté de « {side} », prise pour une remarque : « {only} »"))
        elif only:
            row["only"] = only
        moves_seen = True
        block["rows"].append(row)
    return block


def claim(block, pokedex):
    """The entries of the Pokédex a block is about, each with how precisely the block names it."""
    talents = talent_words(*block["side"])
    block["claims"], block["by_name"], block["dropped"], block["added"] = {}, {}, [], []

    def add(name, exact, broad):
        named, forms = pokedex.named(name), pokedex.forms(name)
        proven = [identifier for identifier in named or forms if pokedex.talents(identifier) & talents]
        kept = [(identifier, exact if named else broad) for identifier in (proven or named or forms)]
        if named:
            # The forms of a Pokémon the block names are its own too when it writes their talent (Motisma: every game).
            more = [identifier for identifier in forms if identifier not in named and pokedex.talents(identifier) & talents]
            kept += [(identifier, broad) for identifier in more]
            block["added"] += more
        elif not forms:
            block["unknown"].append((block["row"], f"« {name} » n'est pas dans le Pokédex"))
        block["dropped"] += [(name, identifier) for identifier in named or forms if proven and identifier not in proven]
        block["by_name"][name] = [identifier for identifier, _rank in kept]
        for identifier, rank in kept:
            # As precise as another name: the longer one says more ("Tyranocif ressuscité" for its Gigamax form).
            precision = (rank, -len(fold(name)))
            block["claims"][identifier] = min(precision, block["claims"].get(identifier, precision))

    if block["family"]:
        for name in block["family"]:
            add(name, FAMILY, FAMILY)
            if pokedex.named(f"Méga-{name}"):
                add(f"Méga-{name}", FAMILY, FAMILY)
        base = block["family"][0]
        block["base"] = set(block["by_name"][base] + block["by_name"].get(f"Méga-{base}", []))
    else:
        for index, name in enumerate(block["names"]):
            add(name, CITED if index else OWN, SPECIES_CITED if index else SPECIES)
        block["base"] = set(block["by_name"][block["names"][0]]) if block["names"] else set()


def abbreviates(token, name):
    """Whether « ment », « mentali » or « evojour » stands for a name ("Mentali", "Méga-Mentali", "Évoli de jour")."""
    words = [word for word in re.split(r"[^a-z0-9]+", plain(name)) if word and word not in ("de", "mega")]
    if not words or len(token) < 3:
        return False
    if words[0].startswith(token):
        return True
    head = token[: len(token) - len(words[-1])]
    return len(words) > 1 and token.endswith(words[-1]) and len(head) >= 3 and words[0].startswith(head)


def designated(block, pokedex, expression):
    """The Pokémon of a block a list of names is about (« phyll nymph », « evojour et nymph »); None when a word is not one."""
    found, understood = set(), False
    for token in re.split(r"[\s,/]+", plain(expression.replace("?", " "))):
        if not token or token in ("et", "ou"):
            continue
        token = fold(token)
        if token in EVOLUTIONS:
            found |= set(block["claims"]) - block["base"]
        elif token in ("jour", "nuit"):
            # « tous sauf nuit »: the forms of the night.
            forms = {identifier for identifier in block["claims"] if plain(pokedex.name(identifier)).endswith(f" de {token}")}
            if not forms:
                return None
            found |= forms
        else:
            entries = {identifier for identifier in block["claims"] if abbreviates(token, pokedex.name(identifier))}
            names = [name for name in block["by_name"] if abbreviates(token, name)]
            if not entries and not names:
                return None
            found |= entries.union(*(block["by_name"][name] for name in names))
        understood = True
    return found if understood else None


def everyone_but(block, pokedex, expression):
    """« tous sauf mentali »: everyone but it; « tous sauf rugissement », « pas tranchenuit ou griffe ombre »: everyone
    but the Pokémon of the rows of those moves. None when the text says something else."""
    match = EXCEPT.fullmatch(plain(expression.replace("?", " ")))
    if not match:
        return None
    named = designated(block, pokedex, match[1])
    if named is not None:
        return set(block["claims"]) - named
    others = set()
    for part in re.split(r" (?:ou|et) |, ?", match[1]):
        rows = [row["for"] for row in block["rows"] if fold(row["cells"][4]).startswith(fold(part)) and row["for"] is not None]
        if not fold(part) or not rows:
            return None
        others = others.union(*rows)
    return set(block["claims"]) - others


def typed(block, pokedex, expression):
    """The forms of a block a type stands for (« Feu », « Normal, Feu », « Tous sauf Spectre »); None for anything else."""
    match = re.fullmatch(r"tous sauf (.+)", plain(expression))
    types = [parse_type(name)[0] for name in re.split(r", ?|/| et | ou ", match[1] if match else plain(expression))]
    found = {identifier for identifier in block["claims"] if set(types) & set(pokedex.types(identifier))}
    if not all(types) or not found or len(block["claims"]) < 2:
        return None
    return set(block["claims"]) - found if match else found


def origin(block, pokedex, identifier):
    """The Pokémon of the block a Méga-evolution or a Gigamax form comes from: the one with its types when several fit."""
    special = re.compile(r"^mega-| gigamax$")
    name = plain(pokedex.name(identifier))
    plain_name = special.sub("", name)
    if plain_name == name:
        return []
    found = [other for other in block["claims"]
             if not special.search(plain(pokedex.name(other))) and (plain(pokedex.name(other)) + " ").startswith(plain_name + " ")]
    return [other for other in found if pokedex.types(other) == pokedex.types(identifier)] or found


def timed(block, pokedex, word):
    """The forms « jour » or « nuit » stands for, with the Pokémon of the block that are neither of day nor of night."""
    forms = {time: {identifier for identifier in block["claims"] if plain(pokedex.name(identifier)).endswith(f" de {time}")} for time in ("jour", "nuit")}
    if not forms["jour"] or not forms["nuit"]:
        return None
    return forms[word] | {identifier for identifier in set(block["claims"]) - forms["jour"] - forms["nuit"] if not origin(block, pokedex, identifier)}


def restrict(block, pokedex):
    """Which Pokémon of the block each row is about: `for` (None: all of them), or `not_understood`."""
    origins = {identifier: origin(block, pokedex, identifier) for identifier in block["claims"]}
    # A Méga-evolution and a Gigamax form learn what the Pokémon they come from learns.
    followers = lambda found: found | {identifier for identifier, found_origin in origins.items() if set(found_origin) & found}
    later = []
    for row in block["rows"]:
        row["for"], row["not_understood"] = None, ""
        parts = []
        if row["target"]:
            name = next((name for name in block["by_name"] if fold(name) == fold(row["target"])), None)
            if name is None:
                row["not_understood"] = f"« <-- » à côté de « {row['target']} », qui n'est pas un Pokémon du bloc"
            else:
                parts.append(set(block["by_name"][name]))
        if row["time"]:
            parts.append(timed(block, pokedex, row["time"]))
        if row["typed"] and plain(row["typed"]) != "rien":
            parts.append(typed(block, pokedex, row["typed"]))
        if row["only"]:
            found = designated(block, pokedex, row["only"])
            if found is None:
                later.append(row)
            parts.append(found)
        parts = [part for part in parts if part is not None]
        if parts:
            row["for"] = followers(set.intersection(*parts))
    # « Rien », among rows kept for a type: the forms that have no type of their own.
    if any(row["typed"] and row["for"] is not None for row in block["rows"]):
        shared = set.intersection(*(set(pokedex.types(identifier)) for identifier in block["claims"]))
        for row in block["rows"]:
            if plain(row["typed"]) == "rien":
                row["for"] = followers({identifier for identifier in block["claims"] if set(pokedex.types(identifier)) <= shared})
    for row in later:
        found = everyone_but(block, pokedex, row["only"])
        if found is None:
            row["not_understood"] = row["only"]
        else:
            row["for"] = followers(found if row["for"] is None else row["for"] & found)


def attribute(blocks, pokedex):
    """Gives each Pokémon to the block that names it the most precisely; the first one when several do it as well.

    A Méga-evolution and a Gigamax form get no block: in a fight, they keep the moves of the Pokémon they come from. A
    block marked « m » or « f » is about one sex of the Pokémon the Pokédex does not split (Kidgourou): each sex gets its own.
    """
    claims = defaultdict(list)
    for order, block in enumerate(blocks):
        block["ids"] = []
        for identifier, precision in block["claims"].items():
            if pokedex.battle_form(identifier):
                continue
            sex = "" if pokedex.sexed(identifier) else block["sex"]
            claims[identifier, sex].append((precision, order))
    for (identifier, _sex), found in claims.items():
        blocks[min(found)[1]]["ids"].append(identifier)
    for block in blocks:
        block["ids"].sort(key=list(block["claims"]).index)
    return {key: sorted(found) for key, found in claims.items() if len(found) > 1}


def import_moves(rows, pokedex):
    variants = defaultdict(lambda: defaultdict(Counter))
    last = {}
    lines = Counter()
    unknown = []
    blocks = []
    ignored = []
    for block_rows in read_blocks(rows):
        block = read_block(block_rows, pokedex)
        if fold(block["label"]) in IGNORED_BLOCKS:
            ignored.append(block)
            continue
        blocks.append(block)
        block["moves"] = []
        for row in block["rows"]:
            number = row["number"]
            _side, _only, _mark, level, name, raw_type, raw_category, raw_power, raw_accuracy, effect = row["cells"]
            if not (level or raw_type or raw_category or raw_power or raw_accuracy):
                # A remark written in the column of the moves ("Peut utiliser ses capacités de type Plante en type Feu").
                unknown.append((number, name, "ni niveau, ni type, ni force : une remarque, pas une capacité"))
                continue
            move_type, type_known = parse_type(raw_type)
            category, category_known = parse_category(raw_category)
            if not type_known or not category_known:
                unknown.append((number, name, f"type « {raw_type} », catégorie « {raw_category} »"))
                continue
            move = {"name": name, "type": move_type, "category": category, **parse_power(raw_power), **parse_accuracy(raw_accuracy)}
            if raw_type and move_type is None:
                move["typeNote"] = raw_type
            if raw_category and category is None:
                move["categoryNote"] = raw_category
            if effect:
                move["effect"] = effect
            key = fold(name)
            lines[key] += 1
            for field, raw in (("type", raw_type), ("catégorie", raw_category), ("force", raw_power), ("précision", raw_accuracy), ("effet", effect)):
                variants[key][field][raw] += 1
            # The last line is the one to follow; an effect left empty on it does not erase the one written above.
            if key in last and "effect" in last[key] and "effect" not in move:
                move["effect"] = last[key]["effect"]
            last[key] = move
            block["moves"].append(row)

    blocks = [block for block in blocks if block["moves"]]
    for block in blocks:
        claim(block, pokedex)
        restrict(block, pokedex)
    shared = attribute(blocks, pokedex)

    learnsets = []
    for block in blocks:
        if not block["ids"]:
            continue
        learned_moves = []
        for row in block["moves"]:
            level = row["cells"][3]
            # One spelling for each move: the one of its last line ("Feu Ensorcelé", "Feu ensorcelé").
            learned = {"move": last[fold(row["cells"][4])]["name"]}
            if level.isdigit():
                learned["level"] = int(level)
            elif level:
                learned["when"] = level
            if row["not_understood"]:
                learned["only"] = row["only"] or row["target"]
            elif row["for"] is not None and not set(block["ids"]) <= row["for"]:
                learned["ids"] = [identifier for identifier in block["ids"] if identifier in row["for"]]
                if not learned["ids"]:
                    # Kept for a Pokémon this block does not serve (Mothracite, a Méga-evolution): nobody learns it here.
                    continue
            learned_moves.append(learned)
        name = block["label"] if block["family"] or not block["names"] else block["names"][0]
        learnset = {"pokemon": name, "ids": block["ids"], "row": block["row"]}
        if block["sex"] and not all(pokedex.sexed(identifier) for identifier in block["ids"]):
            learnset["sex"] = block["sex"]
        learnsets.append({**learnset, "moves": learned_moves})

    moves = sorted(last.values(), key=lambda move: fold(move["name"]))
    # In a fight, a Méga-evolution or a Gigamax form keeps the moves of the Pokémon it comes from.
    battle_forms = {entry["id"]: BATTLE_FORM_ORIGINS.get(entry["id"]) or [pokedex.origin(entry["id"])]
                    for entry in pokedex.entries if pokedex.battle_form(entry["id"])}
    battle_forms = {identifier: origins for identifier, origins in battle_forms.items() if all(origins)}
    return moves, learnsets, variants, lines, unknown, {"blocks": blocks, "ignored": ignored, "shared": shared, "battleForms": battle_forms}


def dump(value, depth=0):
    """JSON with one line for each move, and one for each learnt move."""
    pad = " " * depth
    if isinstance(value, dict) and any(isinstance(item, list) and item and isinstance(item[0], dict) for item in value.values()):
        lines = [f"{pad} {json.dumps(key, ensure_ascii=False)}: {dump(item, depth + 1)}" for key, item in value.items()]
        return "{\n" + ",\n".join(lines) + f"\n{pad}}}"
    if isinstance(value, list) and value and isinstance(value[0], dict):
        return "[\n" + ",\n".join(f"{pad} {dump(item, depth + 1)}" for item in value) + f"\n{pad}]"
    return json.dumps(value, ensure_ascii=False)


def learnt(block, identifier):
    """What a Pokémon learns by a level in a block: (level, move), for the rows that are about it."""
    return {(int(row["cells"][3]), fold(row["cells"][4])): row["cells"][4] for row in block["moves"]
            if row["cells"][3].isdigit() and not row["not_understood"] and (row["for"] is None or identifier in row["for"])}


def write_attribution(out, pokedex, details):
    """How the blocks were given to the Pokémon, and the rows kept for some of them: what is worth a look."""
    blocks = details["blocks"]
    title = lambda block: f"ligne {block['row']} « {block['label'] if block['family'] or not block['names'] else block['names'][0]} »"
    entry = lambda identifier: f"{pokedex.name(identifier)} [{identifier}]"

    out.append("## Blocs sans Pokémon reconnu")
    out.append("")
    out.extend([f"- {title(block)} ({len(block['moves'])} capacités)" for block in blocks if not block["claims"]] or ["Aucun."])
    out.append("")

    out.append("## Blocs non repris")
    out.append("")
    lines = [f"- ligne {block['row']} « {block['label']} » : écarté à la demande de l'auteur" for block in details["ignored"]]
    for block in blocks:
        if block["claims"] and not block["ids"]:
            # Each of its Pokémon went to another block: one that names it more precisely, or as precisely higher in the sheet.
            ties = [details["shared"][identifier, "" if pokedex.sexed(identifier) else block["sex"]][0][0] == precision
                    for identifier, precision in block["claims"].items() if not pokedex.battle_form(identifier)]
            why = ("il ne nomme que des Méga-évolutions ou des formes Gigamax" if not ties
                   else "un bloc écrit plus haut nomme chacun de ses Pokémon aussi précisément" if all(ties)
                   else "chacun de ses Pokémon a un bloc qui le nomme plus précisément" if not any(ties)
                   else "chacun de ses Pokémon a un bloc qui le nomme plus précisément, ou aussi précisément plus haut")
            lines.append(f"- {title(block)} ({len(block['moves'])} capacités) : {why}")
    out.extend(lines or ["Aucun."])
    out.append("")

    out.append("## Pokémon nommés par plusieurs blocs (le premier cité est retenu)")
    out.append("")
    lines = []
    for (identifier, sex), found in details["shared"].items():
        places = [f"{title(blocks[order])} ({RANKS[rank]})" for (rank, _length), order in found]
        lines.append(f"- {entry(identifier)}{SEXES.get(sex, '')} : " + " ; ".join(places))
    out.extend(lines or ["Aucun."])
    out.append("")

    out.append("## Blocs d'un seul sexe, pour un Pokémon que le Pokédex ne sépare pas")
    out.append("")
    lines = [f"- {title(block)}{SEXES[block['sex']]} : " + ", ".join(entry(identifier) for identifier in block["ids"] if not pokedex.sexed(identifier))
             for block in blocks if block["sex"] and any(not pokedex.sexed(identifier) for identifier in block["ids"])]
    out.extend(lines or ["Aucun."])
    out.append("")

    out.append("## Méga-évolutions et formes Gigamax")
    out.append("")
    battle_forms = [entry_["id"] for entry_ in pokedex.entries if pokedex.battle_form(entry_["id"])]
    served = {identifier for block in blocks for identifier in block["ids"]}
    following = [identifier for identifier in battle_forms if set(details["battleForms"].get(identifier, [])) & served]
    out.append(f"Elles n'ont pas de bloc : en combat, elles gardent les capacités du Pokémon qui se transforme ; battleForms donne le ou les Pokémon dont elles peuvent venir, le premier proposé par défaut. "
               f"{len(battle_forms)} dans le Pokédex, dont {len(following)} dont un de ces Pokémon a un bloc.")
    orphans = [identifier for identifier in battle_forms if identifier not in details["battleForms"]]
    if orphans:
        out.append("")
        out.append("Pokémon d'origine introuvable : " + ", ".join(entry(identifier) for identifier in orphans))
    out.append("")

    out.append("## Formes écartées d'un bloc : il écrit le talent d'une autre forme")
    out.append("")
    lines = [f"- {title(block)} : pas pour {entry(identifier)}" for block in blocks for _name, identifier in block["dropped"]]
    out.extend(lines or ["Aucune."])
    out.append("")

    out.append("## Formes ajoutées à un bloc : il écrit leur talent")
    out.append("")
    lines = [f"- {title(block)} : aussi pour " + ", ".join(entry(identifier) for identifier in block["added"] if identifier in block["ids"])
             for block in blocks if set(block["added"]) & set(block["ids"])]
    out.extend(lines or ["Aucune."])
    out.append("")

    out.append("## Lignes réservées à certains Pokémon d'un bloc")
    out.append("")
    lines = []
    for block in blocks:
        kept = [row for row in block["moves"] if row["for"] is not None and not row["not_understood"]]
        if kept and block["ids"]:
            nobody = sum(1 for row in kept if not row["for"] & set(block["ids"]))
            lines.append(f"- {title(block)} : {len(kept)} lignes sur {len(block['moves'])}" + (f", dont {nobody} pour un Pokémon que ce bloc ne sert pas" if nobody else ""))
    out.extend(lines or ["Aucune."])
    out.append("")

    out.append("## Lignes à relire")
    out.append("")
    lines = []
    for block in blocks:
        for row in block["moves"]:
            where = f"- ligne {row['number']} ({row['cells'][4]}, {title(block)})"
            if row["not_understood"]:
                lines.append(f"{where} : réservée à « {row['not_understood']} », non compris : la capacité n'est proposée à personne")
            elif "?" in row["only"]:
                lines.append(f"{where} : « {row['only']} », avec un point d'interrogation")
        lines += [f"- ligne {number} ({title(block)}) : {what}" for number, what in block["unknown"]]
        lines += [f"- ligne {number} ({title(block)}) : « {name} » est répété sans « <-- » : la ligne vaut pour tout le bloc" for number, name in block["repeated"]]
    out.extend(lines or ["Aucune."])
    out.append("")

    out.append("## Blocs de famille comparés aux blocs propres")
    out.append("")
    lines = []
    for block in blocks:
        for identifier in block["claims"] if block["family"] else []:
            other = next((candidate for candidate in blocks if identifier in candidate["ids"]), block)
            # A Méga-evolution and a Gigamax form follow their Pokémon: what differs for them is said once, for it.
            if other is block or origin(block, pokedex, identifier):
                continue
            family, own = learnt(block, identifier), learnt(other, identifier)
            more = [f"{name} ({level})" for (level, key), name in sorted(family.items()) if (level, key) not in own]
            less = [f"{name} ({level})" for (level, key), name in sorted(own.items()) if (level, key) not in family]
            if not more and not less:
                lines.append(f"- {entry(identifier)} : le bloc de la ligne {other['row']} dit la même chose que {title(block)}")
                continue
            lines.append(f"- {entry(identifier)}, bloc de la ligne {other['row']} retenu ; {title(block)} diffère :")
            lines += [f"  - seulement dans le bloc de famille : {', '.join(more)}"] if more else []
            lines += [f"  - seulement dans le bloc de la ligne {other['row']} : {', '.join(less)}"] if less else []
    out.extend(lines or ["Aucun."])
    out.append("")


def write_report(path, pokedex, moves, learnsets, variants, lines, unknown, details):
    out = ["# Import des capacités — à relire", ""]
    out.append(f"- {len(moves)} capacités distinctes, lues sur {sum(lines.values())} lignes de l'onglet 📊Stats.")
    out.append(f"- {len(learnsets)} blocs de capacités apprises, pour {sum(len(block['ids']) for block in learnsets)} Pokémon du Pokédex ; "
               f"{sum(1 for block in details['blocks'] if not block['ids'])} blocs lus ne servent à aucun Pokémon.")
    out.append("")

    out.append("## Lignes écartées (type ou catégorie non compris)")
    out.append("")
    out.extend([f"- ligne {number} : {name} — {why}" for number, name, why in unknown] or ["Aucune."])
    out.append("")

    out.append("## Capacités dont la force est à saisir à la main")
    out.append("")
    todo = [move for move in moves if move["power"] is None]
    out.extend([f"- {move['name']} : « {move['powerNote']} »" for move in todo] or ["Aucune."])
    out.append("")

    out.append("## Capacités à plusieurs coups ou à force conditionnelle")
    out.append("")
    for move in moves:
        if "hits" in move or "powers" in move or ("powerNote" in move and move["power"] is not None):
            detail = move.get("powerNote") or ("+".join(map(str, move["powers"])) if "powers" in move else f"{move['power']} × {move['hits']}")
            out.append(f"- {move['name']} : {detail}")
    out.append("")

    out.append("## Capacités dont la précision n'est pas un simple nombre")
    out.append("")
    out.extend([f"- {move['name']} : « {move['accuracyNote']} »" for move in moves if "accuracyNote" in move] or ["Aucune."])
    out.append("")

    out.append("## Capacités sans type fixe ou sans catégorie fixe")
    out.append("")
    out.extend([f"- {move['name']} : {move.get('typeNote', move['type'])} ; {move.get('categoryNote', move['category'])}"
                for move in moves if move["type"] is None or move["category"] is None] or ["Aucune."])
    out.append("")

    out.append("## Capacités qui varient d'une ligne à l'autre (la dernière ligne a été retenue)")
    out.append("")
    by_key = {fold(move["name"]): move for move in moves}
    for key, fields in sorted(variants.items()):
        differing = []
        for field, counts in fields.items():
            values = {value: count for value, count in counts.items() if value or field in ("type", "catégorie")}
            if field == "effet":
                continue
            if len(values) > 1:
                differing.append(f"{field} : " + ", ".join(f"« {value} » ({count})" for value, count in values.items()))
        if differing:
            out.append(f"- {by_key[key]['name']} — " + " ; ".join(differing))
    out.append("")

    write_attribution(out, pokedex, details)
    path.write_text("\n".join(out), encoding="utf-8")


# Capacités absentes de l'onglet 📊Stats, données par l'utilisateur le 29/12/2026 (pages de Poképédia) : gardées à chaque
# import, tant que le classeur ne les écrit pas lui-même.
COMPLEMENT = [
    {"name": "Étrennes", "type": "Normal", "category": "Statut", "power": 0, "accuracy": None, "alwaysHits": True,
     "effect": "double l'argent gagné à la fin du combat"},
    {"name": "Mains Jointes", "type": "Normal", "category": "Statut", "power": 0, "accuracy": None, "alwaysHits": True,
     "effect": "vise un allié, sans autre effet"},
    {"name": "Overdrive", "type": "Électrique", "category": "Spéciale", "power": 80, "accuracy": 100, "alwaysHits": False,
     "effect": "attaque sonore, touche tous les adversaires"},
    {"name": "Sacrifice", "type": "Combat", "category": "Physique", "power": 80, "accuracy": 80, "alwaysHits": False,
     "effect": "reçoit 1/4 des dégâts infligés"},
]


def with_complement(moves):
    """Les capacités du classeur, et celles du complément qu'il n'a pas, dans l'ordre alphabétique du site."""
    known = {move["name"] for move in moves}
    return sorted([*moves, *(move for move in COMPLEMENT if move["name"] not in known)], key=lambda move: fold(move["name"]))


def main():
    parser = argparse.ArgumentParser(description="Importe les capacités de l'onglet 📊Stats de Unean_Pokemon.xlsx.")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    parser.add_argument("--pokedex", type=Path, default=DEFAULT_POKEDEX)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()

    pokedex = Pokedex(args.pokedex)
    moves, learnsets, variants, lines, unknown, details = import_moves(read_rows(args.workbook), pokedex)
    moves = with_complement(moves)
    args.output.write_text(dump({"moves": moves, "learnsets": learnsets, "battleForms": details["battleForms"]}) + "\n", encoding="utf-8")
    write_report(args.report, pokedex, moves, learnsets, variants, lines, unknown, details)
    print(f"{len(moves)} capacités, {len(learnsets)} blocs pour {sum(len(block['ids']) for block in learnsets)} Pokémon, {len(unknown)} lignes écartées")


if __name__ == "__main__":
    main()
