"""Lit les onglets « Magasin V1 », « Magasin V2 »… du classeur : les lieux de chaque ville et ce qui s'y vend, avec les
prix. Écrit src/data/shops.json.

    python -I -X utf8 scripts/import_magasins.py --workbook <export.xlsx>

Le classeur n'est jamais modifié. Dans chaque onglet, à partir de la ligne 4 : les lieux de la ville (A l'emoji, B le nom,
E une note), puis une ligne « M » (le premier marchand), puis ce qu'il vend (A l'emoji, B le nom, D le prix en PtdR). Une
ligne « Au Musée : » commence un autre marchand. Une CT est écrite par le nom de sa capacité, après la ligne « CT
(diverses) » : elle devient « CT <capacité> », comme dans le sac. Le reste rappelle l'onglet 🎁Objets.

Une CT sans prix dans le classeur prend celui de la règle S28 (DOCUMENT_CODAGE.md, réponse du 25/12/2026) : 400 + P × (P −
30), arrondi à la cinquantaine, P étant la puissance ; 1 000 PtdR pour une capacité de statut. Elle est alors marquée
« estimated ». Sans puissance fixe, le prix reste vide : le meneur le fixe.

Vérifie que chaque objet est dans src/data/items.json et chaque CT dans les capacités du site.
"""

import argparse
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA = PROJECT_ROOT / "src" / "data"
FIRST_ROW = 4
# Noms d'avant, encore écrits dans des onglets « Magasin » alors que l'onglet 🎁Objets a changé (29/12/2026) : leur
# prix et leur emoji y sont alors vides, et viennent de src/data/items.json.
RENAMED = {"Baie Citrus": "Baie Sitrus"}


def text(value):
    return value.strip() if isinstance(value, str) else ""


def price_of(value):
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0 else None


def rule_price(move):
    """Le prix de la règle S28 ; None quand la puissance n'est pas fixe."""
    if move.get("category") == "Statut":
        return 1000
    power = move.get("power")
    return int((400 + power * (power - 30)) / 50 + 0.5) * 50 if isinstance(power, (int, float)) and power > 0 else None


def read_town(sheet, items, moves):
    places, shops, problems, in_shop, in_ct = [], [], [], False, False
    market = "Boutique"
    for number, row in enumerate(sheet.iter_rows(min_row=FIRST_ROW, max_col=5, values_only=True), FIRST_ROW):
        cells = (list(row) + [None] * 5)[:5]
        emoji, name, note = text(cells[0]), text(cells[1]), text(cells[4])
        if emoji == "M" and not name:
            in_shop = True
            shops.append({"name": market, "entries": []})
            continue
        heading = re.fullmatch(r"(?:Au|À la|À l'|Aux) (.+?)\s*:", emoji)
        if heading and not name:
            in_ct = False
            shops.append({"name": heading[1], "entries": []})
            continue
        if not name:
            continue
        if not in_shop:
            # « Marché : » : le nom du marchand de la ligne « M ».
            label = name.rstrip(" :")
            if name.endswith(":"):
                market = label
            places.append({"emoji": emoji, "name": label, "note": note})
            continue
        if name.startswith("CT (diverses)"):
            in_ct = True
            continue
        price, estimated = price_of(cells[3]), False
        if in_ct and emoji == "📀":
            name = name.rstrip(" ?").replace("’", "'")
            move = moves.get(name.lower())
            if move is None:
                problems.append(f"ligne {number} : capacité « {name} » inconnue du site")
            elif price is None:
                price = rule_price(move)
                estimated = price is not None
            item = f"CT {move['name'] if move else name}"
        else:
            in_ct = False
            if name in RENAMED:
                print(f"  (ligne {number} : « {name} » lu « {RENAMED[name]} »)")
                name = RENAMED[name]
            item = name
            known = items.get(name.lower())
            if known is None:
                problems.append(f"ligne {number} : « {name} » n'est pas dans la liste des objets, ligne laissée de côté")
                continue
            emoji = known["emoji"]
            if price is None:
                price = price_of(known.get("price"))
        if price is None:
            problems.append(f"ligne {number} : pas de prix pour « {name} »")
        shops[-1]["entries"].append({"emoji": emoji, "item": item, "price": price, **({"estimated": True} if estimated else {})})
    return {"places": places, "shops": shops}, problems


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--workbook", type=Path, default=PROJECT_ROOT / "Unean_Pokemon.xlsx")
    parser.add_argument("--output", type=Path, default=DATA / "shops.json")
    args = parser.parse_args()

    items = {item["name"].lower(): item for item in json.loads((DATA / "items.json").read_text(encoding="utf-8"))["items"]}
    moves = {}
    for source in ("capacitesOfficiels.json", "capacites.json"):
        content = json.loads((DATA / source).read_text(encoding="utf-8"))
        for move in content if isinstance(content, list) else content.get("moves", content.values()):
            name = move.get("name") or move.get("nameFr") if isinstance(move, dict) else None
            if name:
                moves[name.replace("’", "'").lower()] = {**move, "name": name}
    book = load_workbook(args.workbook, read_only=True, data_only=True)
    towns = {}
    for sheet in book.worksheets:
        match = re.fullmatch(r"Magasin ([A-Z]+\d*)", sheet.title.strip())
        if not match:
            continue
        town, problems = read_town(sheet, items, moves)
        towns[match[1]] = town
        print(f"{match[1]:4} {len(town['places'])} lieux ; "
              + (" ; ".join(f"{shop['name']} : {len(shop['entries'])}" for shop in town["shops"]) or "aucun marchand"))
        for problem in problems:
            print(f"  ! {problem}")
    lines = ["{"]
    for index, (identifier, town) in enumerate(towns.items()):
        lines.append(f' {json.dumps(identifier)}: {{"places": [')
        lines += [f"  {json.dumps(place, ensure_ascii=False)}{',' if at < len(town['places']) - 1 else ''}" for at, place in enumerate(town["places"])]
        lines.append(' ], "shops": [')
        for at, shop in enumerate(town["shops"]):
            lines.append(f'  {{"name": {json.dumps(shop["name"], ensure_ascii=False)}, "entries": [')
            lines += [f"   {json.dumps(entry, ensure_ascii=False)}{',' if place < len(shop['entries']) - 1 else ''}"
                      for place, entry in enumerate(shop["entries"])]
            lines.append(f"  ]}}{',' if at < len(town['shops']) - 1 else ''}")
        lines.append(f" ]}}{',' if index < len(towns) - 1 else ''}")
    lines.append("}")
    args.output.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{args.output} : {len(towns)} villes.")


if __name__ == "__main__":
    sys.exit(main())
