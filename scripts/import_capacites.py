"""Importe les capacités de l'onglet 📊Stats de Unean_Pokemon.xlsx (lu seulement, jamais modifié).

Sorties :
  src/data/capacites.json            les capacités (une par nom) et les capacités apprises par bloc de Pokémon
  scripts/import_capacites.rapport.md ce qui est à relire : valeurs non comprises, capacités qui varient d'une ligne à l'autre

Règles (DOCUMENT_CODAGE.md, annexe A.3, d'après a_coder.pdf) :
  - une capacité sans catégorie est une capacité de statut ;
  - si une capacité varie d'une ligne à l'autre, la dernière ligne fait foi.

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


def text(value):
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return re.sub(r"\s+", " ", str(value).replace("’", "'")).strip()


def fold(value):
    value = unicodedata.normalize("NFD", value.lower())
    return re.sub(r"[^a-z0-9]", "", "".join(char for char in value if unicodedata.category(char) != "Mn"))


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


IGNORED_ROWS = (3119, 3160)


def read_rows(workbook):
    book = load_workbook(workbook, read_only=True, data_only=True)
    sheet = next(sheet for sheet in book.worksheets if "Stats" in sheet.title)
    for number, row in enumerate(sheet.iter_rows(min_row=HEADER_ROW + 1, values_only=True), HEADER_ROW + 1):
        # Lines the author asked to leave out (25/12/2026): a scratch area where names sit in the type column.
        if IGNORED_ROWS[0] <= number <= IGNORED_ROWS[1]:
            continue
        cells = [text(value) for value in (list(row) + [None] * 10)[:10]]
        yield number, cells


class Pokedex:
    def __init__(self, path):
        entries = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        self.by_name = defaultdict(list)
        for entry in entries:
            self.by_name[fold(entry["nameFr"])].append(entry["id"])
        self.entries = entries

    def ids(self, name):
        """The entries a block of moves is about: the Pokémon of that name, or its male and female forms."""
        name = re.sub(r"\s+F$", " femelle", re.sub(r"\s+M$", " mâle", name))
        exact = self.by_name.get(fold(name))
        if exact:
            return exact
        prefix = fold(name)
        forms = [entry["id"] for entry in self.entries
                 if fold(entry["nameFr"]) in (prefix + "male", prefix + "femelle")]
        if forms or not prefix:
            return forms
        # "Loupio": every form of that name ("Loupio de rivière", "Loupio de mer").
        return [entry["id"] for entry in self.entries if entry["nameFr"].lower().startswith(name.lower() + " ")]


def import_moves(rows, pokedex):
    variants = defaultdict(lambda: defaultdict(Counter))
    last = {}
    lines = Counter()
    unknown = []
    learnsets = []
    block = None
    for number, cells in rows:
        pokemon, only, _mark, level, name, raw_type, raw_category, raw_power, raw_accuracy, effect = cells
        if not any(cells):
            block = None
            continue
        if block is None:
            block = {"pokemon": pokemon, "row": number, "moves": []}
            learnsets.append(block)
        elif not block["pokemon"] and pokemon and not block["moves"]:
            block["pokemon"] = pokemon
        if not name:
            # A title above a family ("Phoenix") or a line of an ability: the Pokémon is on the next line.
            if not block["moves"] and pokemon:
                block.setdefault("title", block["pokemon"])
                block["pokemon"] = ""
            continue
        if not block["pokemon"] and pokemon:
            block["pokemon"] = pokemon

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

        learned = {"move": name}
        if level.isdigit():
            learned["level"] = int(level)
        elif level:
            learned["when"] = level
        if only:
            learned["only"] = only
        block["moves"].append(learned)

    moves = sorted(last.values(), key=lambda move: fold(move["name"]))
    kept = []
    for block in learnsets:
        if not block["moves"]:
            continue
        # One spelling for each move: the one of its last line ("Feu Ensorcelé", "Feu ensorcelé").
        for learned in block["moves"]:
            learned["move"] = last[fold(learned["move"])]["name"]
        ids = pokedex.ids(block["pokemon"]) if block["pokemon"] else []
        kept.append({"pokemon": block["pokemon"], **({"title": block["title"]} if "title" in block else {}), "ids": ids, "row": block["row"], "moves": block["moves"]})
    return moves, kept, variants, lines, unknown


def dump(value, depth=0):
    """JSON with one line for each move, and one for each learnt move."""
    pad = " " * depth
    if isinstance(value, dict) and any(isinstance(item, list) and item and isinstance(item[0], dict) for item in value.values()):
        lines = [f"{pad} {json.dumps(key, ensure_ascii=False)}: {dump(item, depth + 1)}" for key, item in value.items()]
        return "{\n" + ",\n".join(lines) + f"\n{pad}}}"
    if isinstance(value, list) and value and isinstance(value[0], dict):
        return "[\n" + ",\n".join(f"{pad} {dump(item, depth + 1)}" for item in value) + f"\n{pad}]"
    return json.dumps(value, ensure_ascii=False)


def write_report(path, moves, learnsets, variants, lines, unknown):
    out = ["# Import des capacités — à relire", ""]
    out.append(f"- {len(moves)} capacités distinctes, lues sur {sum(lines.values())} lignes de l'onglet 📊Stats.")
    out.append(f"- {len(learnsets)} blocs de capacités apprises ; {sum(1 for block in learnsets if not block['ids'])} sans Pokémon reconnu dans le Pokédex.")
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

    out.append("## Blocs sans Pokémon reconnu")
    out.append("")
    out.extend([f"- ligne {block['row']} : « {block['pokemon']} » ({len(block['moves'])} capacités)" for block in learnsets if not block["ids"]] or ["Aucun."])
    out.append("")
    path.write_text("\n".join(out), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Importe les capacités de l'onglet 📊Stats de Unean_Pokemon.xlsx.")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    parser.add_argument("--pokedex", type=Path, default=DEFAULT_POKEDEX)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    args = parser.parse_args()

    moves, learnsets, variants, lines, unknown = import_moves(read_rows(args.workbook), Pokedex(args.pokedex))
    args.output.write_text(dump({"moves": moves, "learnsets": learnsets}) + "\n", encoding="utf-8")
    write_report(args.report, moves, learnsets, variants, lines, unknown)
    print(f"{len(moves)} capacités, {len(learnsets)} blocs ({sum(1 for block in learnsets if not block['ids'])} sans Pokémon reconnu), {len(unknown)} lignes écartées")


if __name__ == "__main__":
    main()
