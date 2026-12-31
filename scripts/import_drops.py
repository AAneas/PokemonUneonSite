"""Lit les onglets « Drops V1 », « Drops R1 »… du classeur : l'objet qu'un Pokémon sauvage lâche quand il est battu
ou capturé, tiré au dé parmi la liste de sa zone. Écrit src/data/drops.json.

    python -I -X utf8 scripts/import_drops.py --workbook <export.xlsx>

Le classeur n'est jamais modifié. Pour chaque zone : la taille du dé (cellule D1), puis une ligne par objet avec la
plage du dé (colonnes A et B), l'emoji (C) et le nom français (D). Le reste rappelle l'onglet 🎁Objets. La ligne « CT (diverses) »
rappelle seulement que la zone vend des CT (31/12/2026) : ses faces quittent le dé, les plages d'après se resserrent.
"""

import argparse
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FIRST_ROW = 5
# Noms d'avant, encore écrits dans des onglets « Drops » alors que l'onglet 🎁Objets a changé (29/12/2026).
RENAMED = {"Baie Citrus": ("Baie Sitrus", "🍐")}
# Lignes du classeur qui ne sont pas des objets.
LEFT_OUT = {"CT (diverses)"}


def whole(value):
    return int(value) if isinstance(value, (int, float)) and float(value).is_integer() else None


def read_zone(sheet):
    rows = list(sheet.iter_rows(values_only=True))
    die = whole((list(rows[0]) + [None] * 4)[3])
    entries, problems, expected, removed = [], [], 1, 0
    for number, row in enumerate(rows[FIRST_ROW - 1:], FIRST_ROW):
        cells = (list(row) + [None] * 4)[:4]
        if not cells[3]:
            continue
        low, high = whole(cells[0]), whole(cells[1])
        if low is None or high is None or high < low:
            problems.append(f"ligne {number} : plage illisible pour « {cells[3]} »")
            continue
        if low != expected:
            problems.append(f"ligne {number} : la plage commence à {low}, {expected} attendu")
        expected = high + 1
        item, emoji = str(cells[3]).strip(), cells[2] if isinstance(cells[2], str) else ""
        if item in LEFT_OUT:
            removed += high - low + 1
            continue
        if item in RENAMED:
            print(f"  (ligne {number} : « {item} » lu « {RENAMED[item][0]} »)")
            item, emoji = RENAMED[item]
        entries.append({"min": low - removed, "max": high - removed, "emoji": emoji.strip(), "item": item})
    if die is None:
        problems.append("taille du dé absente (cellule D1)")
        return {"die": die, "entries": entries}, problems
    if expected != die + 1:
        problems.append(f"le dé va jusqu'à {die}, la dernière plage s'arrête à {expected - 1}")
    return {"die": die - removed, "entries": entries}, problems


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--workbook", type=Path, default=PROJECT_ROOT / "Unean_Pokemon.xlsx")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "src" / "data" / "drops.json")
    args = parser.parse_args()

    book = load_workbook(args.workbook, read_only=True, data_only=True)
    zones, failed = {}, False
    for sheet in book.worksheets:
        match = re.fullmatch(r"Drops ([A-Z]+\d*)", sheet.title.strip())
        if not match:
            continue
        zone, problems = read_zone(sheet)
        zones[match[1]] = zone
        print(f"{match[1]:4} dé de {zone['die']}, {len(zone['entries'])} objets")
        for problem in problems:
            failed = True
            print(f"  ! {problem}")
    lines = ["{"]
    for index, (identifier, zone) in enumerate(zones.items()):
        lines.append(f' {json.dumps(identifier)}: {{"die": {json.dumps(zone["die"])}, "entries": [')
        lines += [f"  {json.dumps(entry, ensure_ascii=False)}{',' if position < len(zone['entries']) - 1 else ''}"
                  for position, entry in enumerate(zone["entries"])]
        lines.append(f" ]}}{',' if index < len(zones) - 1 else ''}")
    lines.append("}")
    args.output.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{args.output} : {len(zones)} zones.")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
