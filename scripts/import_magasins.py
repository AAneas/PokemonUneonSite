"""Lit les onglets « Magasin V1 », « Magasin V2 »… du classeur : les lieux de chaque ville et ce qui s'y vend, avec les
prix. Écrit src/data/shops.json.

    python -I -X utf8 scripts/import_magasins.py --workbook <export.xlsx>

Le classeur n'est jamais modifié. Dans chaque onglet, à partir de la ligne 4 : les lieux de la ville (A l'emoji, B le nom,
E une note), puis une ligne « M » (le premier marchand), puis ce qu'il vend (A l'emoji, B le nom, D le prix en PtdR). Une
ligne « Au Musée : » commence un autre marchand. Une CT est écrite par le nom de sa capacité, après la ligne « CT
(diverses) » : elle devient « CT <capacité> », comme dans le sac. Le reste rappelle l'onglet 🎁Objets.

Une CT sans prix dans le classeur prend celui qu'une autre ville lui donne ; sinon celui de PRICES, validé par
l'utilisateur le 29/12/2026 : la règle S28 (400 + P × (P − 30), P étant la puissance), relevée ou baissée selon l'effet de la capacité,
d'après les prix que le classeur donne aux capacités semblables ; sinon la règle S28 telle quelle, et elle est alors
marquée « estimated », et le classeur l'emporte dès qu'il donne un prix.

« Motisma » (Magasin V4) est le Pokémon Motisma de Uneon, niveau 25, sous sa forme de base, pas un objet : POKEMON.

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


# Les Pokémon vendus par un magasin (réponse du 29/12/2026) : leur nom dans l'onglet, leur identifiant du Pokédex, leur niveau
# et leur prix, que le classeur ne donne pas (décisions du 31/12/2026).
POKEMON = {"Motisma": {"price": 10000, "pokemonId": "U479", "level": 25}}
# Leur version chromatique, cinq fois plus chère, à la fin du même magasin (décision du 31/12/2026).
SHINY_FACTOR = 5
# Le prix des CT que le classeur laisse sans prix, validé par l'utilisateur (29/12/2026).
PRICES = {
    # Statut : une statistique.
    "Groz'Yeux": 400, "Jet de sable": 600, "Regard Touchant": 800, "Brume Capiteuse": 1000, "Grondement": 1000,
    "Croco Larme": 1200, "Grincement": 1200, "Ondes Étranges": 1200, "Spore Coton": 1200, "Strido-Son": 1200, "Reflet": 1600,
    "Acidarmure": 4500, "Lumi-Queue": 4500, "Cotogarde": 6000,
    # Statut : plusieurs statistiques.
    "Boost": 1600, "Habanerage": 1400, "Goudronnage": 1400, "Buée Noire": 1400, "Brume": 1000, "Magné-Contrôle": 1600,
    "Appel Défense": 2400, "Larme à l'Œil": 2400, "Stockage": 2400, "Garde-à-Joues": 2800,
    "Grand Nettoyage": 4000, "Change-Vitesse": 5000, "Papillodanse": 6000,
    # Statut : altérations.
    "Ultrason": 900, "Feu Follet": 1000, "Gaz Toxik": 1000, "Poudre Toxik": 1000, "Onde Folie": 1400, "Fil Toxique": 1600,
    "Toxik": 1600, "Spore": 1800,
    # Statut : soins et protections.
    "Anneau Hydro": 1200, "Ténacité": 1800, "Avale": 2400, "Vole-Force": 3000, "Aurore": 3600, "Soin": 3600, "Synthèse": 3600,
    "Piège de Fil": 3600, "Rempart Brûlant": 3600,
    # Statut : types, talents, météo et le reste.
    "Mains Jointes": 400, "Conversion": 800, "Blabla Dodo": 800, "Barrage": 1000, "Conversion 2": 1000, "Étrennes": 1000,
    "Rayon Simple": 1000, "Soucigraine": 1000, "Suc Digestif": 1000, "Verrouillage": 1000, "Copie-Type": 1200, "Détrempage": 1200,
    "Doux Parfum": 1200, "Entrave": 1200, "Hurlement": 1200, "Imitation": 1200, "Maléfice Sylvain": 1200, "Poudre Magique": 1200,
    "Vol Magnétik": 1200, "Grêle": 2000, "Tempête de Sable": 2000,
    # Puissance qui varie.
    "Gigotage": 3500, "Croc Fatal": 4000, "Gyroballe": 5000, "Pression Extrême": 5000, "Tacle Lourd": 5500, "Presse": 6000,
    "Relâche": 6000, "Empal'Korne": 9000, "Guillotine": 9000,
    # Plusieurs coups.
    "Coup Double": 2800, "Plumo-Queue": 3700, "Prolifération": 4500,
    # Puissance fixe : la règle, plus ou moins l'effet.
    "Ruse": 500, "Écras'Face": 800, "Faux-Chage": 900, "Retenue": 900, "Jackpot": 1000,
    "Larcin": 2500, "Koud'Korne": 2700, "Assurance": 2800, "Ailes d'Acier": 3200, "Monte-Tension": 3200, "Vif Éclair": 3300,
    "Estocorne": 3400, "Coup d'Boule": 3800, "Parabocharge": 3800, "Façade": 4000, "Éclate Griffe": 4400, "Overdrive": 4500,
    "Croque Fort": 4800, "Mâchouille": 4800, "Éclair Fou": 4800, "Coup d'Jus": 5000, "Électrikipik": 5000, "Vitesse Extrême": 5000,
    "Brouhaha": 5400, "Poing Météore": 6000, "Tonnerre": 6000, "Queue de Fer": 6500, "Volt Assaut": 6500, "Dérapage": 6800,
    "Éclair Croix": 7400, "Jugement": 7400, "Turbo Volt": 7400, "Hyperceuse": 7600, "Typhon Fulgurant": 7600,
    "Fatal-Foudre": 8800, "Élecanon": 9500, "Électacle": 9500, "Roue Libre": 9600, "Double Décharge": 11200, "Mania": 11200,
    "Fulgurayon": 12500, "Dernier Recours": 13000, "Métalaser": 13000, "Métalliroue": 13400, "Charge Foudre": 14400,
    "Giga Impact": 17000, "Ultralaser": 17000,
}


def text(value):
    return value.strip() if isinstance(value, str) else ""


def price_of(value):
    return int(value) if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0 else None


def rule_price(move):
    """Le prix validé d'une CT que le classeur laisse sans prix ; à défaut, la règle S28 (None sans puissance fixe)."""
    proposed = PRICES.get(move["name"].replace("’", "'"))
    if proposed is not None:
        return proposed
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
                estimated = price is not None and move["name"].replace("’", "'") not in PRICES
            item = f"CT {move['name'] if move else name}"
        else:
            in_ct = False
            if name in RENAMED:
                print(f"  (ligne {number} : « {name} » lu « {RENAMED[name]} »)")
                name = RENAMED[name]
            if name in POKEMON:
                shops[-1]["entries"].append({"emoji": emoji, "item": name, **POKEMON[name], **({"price": price} if price else {})})
                continue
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
    for shop in shops:
        shop["entries"] += [{**one, "item": f"{one['item']} chromatique", "price": one["price"] * SHINY_FACTOR, "shiny": True}
                            for one in shop["entries"] if "pokemonId" in one]
    return {"places": places, "shops": shops}, problems


def share_prices(towns):
    """Une CT sans prix dans une ville prend celui que le classeur lui donne dans une autre."""
    entries = [entry for town in towns.values() for shop in town["shops"] for entry in shop["entries"]]
    given = {entry["item"]: entry["price"] for entry in entries if entry["price"] is not None and not entry.get("estimated")}
    for entry in entries:
        if entry["item"] in given and (entry["price"] is None or entry.get("estimated")):
            entry["price"] = given[entry["item"]]
            entry.pop("estimated", None)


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
    share_prices(towns)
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
