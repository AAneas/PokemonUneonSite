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
    "2": "🌱",       # Herbizarre : le bourgeon qu'il porte sur le dos
    "3": "🌺",       # Florizarre : la grande fleur épanouie
    "59": "🦁",      # Arcanin : chien-lion à crinière, inspiré des lions gardiens
    "125": "⚡",     # Élektek : l'éclair dessiné sur son torse
    "156": "🦡",     # Feurisson : mustélidé au corps allongé
    "157": "🌋",     # Typhlosion : le « Pokémon Volcan »
    "466": "🦍",     # Élekable : il tambourine sur sa poitrine
    "571": "🦊",     # Zoroark : renard polymorphe
    "723": "🪶",     # Efflèche : ses plumes tranchantes
    "724": "🏹",     # Archéduc : l'archer
    "726": "🐈‍⬛",    # Matoufeu : chat noir au grelot de feu
    "727": "🐯",     # Félinferno : tigre catcheur
    "815": "⚽",     # Pyrobut : le footballeur
    "U778+1": "🎭",  # Attaqui : évolution d'Uneon de Mimiqui, toujours sous un déguisement
}

# Where Protagonistes.xlsx and the Casino sheet give two emojis, the one the user chose (2026-12-25): for the
# Pokémon of Uneon by its identifier, for an official Pokémon by its own ("0058"), ready for the species not
# imported yet.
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
    imported_species = {entry["national"] for entry in pokemon}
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
        elif number in imported_species or entry["id"] in INTERPRETES:
            missing.append(f"{entry['id']} {entry['name']}")

    arguments.output.write_text(json.dumps(emojis, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{arguments.output} : {len(emojis)} Pokémon avec un emoji sur {len(pokemon)} "
          f"({', '.join(f'{count} par {origin}' for origin, count in origins.items())}).")
    for title, lines in (
        ("Emojis différents pour un même Pokémon", conflicts),
        ("Lignes dont le Pokémon n'a pas été reconnu", sorted(set(unresolved))),
        ("Pokémon des espèces officielles importées encore sans emoji (à ajouter à INTERPRETES)", missing),
    ):
        if lines:
            print(f"\n{title} :")
            for line in lines:
                print(f"  {line}")


if __name__ == "__main__":
    main()
