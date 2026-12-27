"""Lit l'onglet « 🎁Objets » du classeur (colonnes A à G) : la liste des objets que le meneur met dans le sac des joueurs.
Écrit src/data/items.json.

    python -I -X utf8 scripts/import_objets.py --workbook <export.xlsx>

Le classeur n'est jamais modifié. Colonnes : A l'emoji, B le nom français, C le nom anglais, D le prix en PtdR, E l'effet,
F le lieu d'obtention, G les ingrédients de l'atelier (« | » : ou, « + » : et). Pour la case B4, seul « Bracelet
Téra-Méga » est gardé (DOCUMENT_CODAGE.md, §17). Chaque objet reçoit une catégorie, pour les onglets du sac : le
tableur n'en a pas, elles sont proposées ici (règles ci-dessous) ; un objet qui n'entre dans aucune va dans « Divers ».
"""

import argparse
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SHEET = "🎁Objets"

# L'ordre des poches du sac. Demandes de l'utilisateur du 27/12/2026 : les baies avec les soins (après eux), les objets
# de forme à la fin des objets rares, Engrais, Repousse et Miel au début des trésors, « Exploration » devenue
# « Leurres ». « CT (diverses) » n'est pas un objet : la poche des CT propose les capacités du jeu (« CT Lance-Flammes »),
# avec l'emoji et l'effet de cette ligne du classeur (clé « ct » du fichier).
CATEGORIES = ["Balls", "Soins", "Objets tenus", "Améliorations", "Évolution", "CT", "Leurres", "Trésors", "Fossiles",
              "Objets rares", "Divers"]
RARE = {"Smartphone", "Capstick", "Bracelet Téra", "Bracelet Téra-Méga", "Tente", "Atelier Pokéball", "Canne à Pêche"}
CARE = {"Lait Meumeu", "Potion", "Super Potion", "Hyper Potion", "Guérison", "Rappel", "Rappel Max", "Cendres Sacrées"}
HELD = {"Restes", "Griffe Rasoir", "Bandeau", "Grelot Coque", "Loupe", "Pièce Rune"}
BOOSTS = {"Protéine", "Fer", "Calcium", "Zinc", "Carbone", "PV Plus", "Double Extra", "Esquive Extra", "Épice bonus",
          "Super Bonbon", "Pilule Talent"}
EXPLORATION = {"Repousse", "Miel", "Engrais"}
# Les objets rangés juste après un autre de leur poche, hors de l'ordre du classeur (demande du 27/12/2026 : le Lait
# Meumeu entre la Super Potion et l'Hyper Potion).
AFTER = {"Lait Meumeu": "Super Potion"}

# Les effets corrigés à l'import, le classeur restant tel quel. Bracelet : pas de Gemme Sésame, l'amélioration du
# bracelet suffit (questionnaires 131 et 134, puis demande de l'utilisateur du 27/12/2026) ; chaque personnage a d'abord
# le « Bracelet Téra », amélioré ensuite en « Bracelet Téra-Méga ». Une seule transformation par combat (slice 18). Le
# Monde Distorsion, qui en permet une de chaque, n'est pas nommé : le sac ne dévoile rien.
EFFECT_FIXES = {
    "Bracelet Téra-Méga": "Permet de téracristalliser grâce aux badges d'arène ou de méga-évoluer : une seule "
                          "transformation par combat.",
    # Sans effet dans le classeur : l'atelier portable de DOCUMENT_CODAGE §17 (demande du 27/12/2026).
    "Atelier Pokéball": "Permet de fabriquer des objets à partir de leurs ingrédients.",
}
# Le bracelet avant son amélioration : absent du classeur, ajouté avant le Bracelet Téra-Méga.
TERA_BRACELET = {"name": "Bracelet Téra", "nameEn": "Tera Bracelet",
                 "effect": "Permet de téracristalliser une fois par combat, dans un type choisi parmi ceux des badges "
                           "d'arène obtenus. "
                           "Amélioré, il devient le Bracelet Téra-Méga."}
# Les objets absents du classeur, ajoutés après un autre de leur poche. Masques : seul objet « En questionnement » retenu
# pour la V1, un objet pour changer la forme d'Ogerpon de Uneon ou officiel, après le Miroir Sacré (questionnaire 138,
# 27/12/2026).
ADDED = [
    ("Miroir Sacré", {"name": "Masques", "nameEn": "Masks", "emoji": "👹", "price": None, "category": "Objets rares",
                      "effect": "Permet de changer la forme d'Ogerpon", "where": "", "recipe": ""}),
]


def clean(value):
    return re.sub(r"\s+", " ", str(value)).strip() if value is not None else ""


def heals_of(effect):
    """Ce qu'un soin ou une baie rend, pour la liste des objets : « 20 PV », « 10 PV + 1d5 », « Tous les PV »."""
    found = re.search(r"\b(?:Rend|Restaure) (\d+) PV(?: \+ 1D(\d+))?", effect, re.IGNORECASE)
    if found:
        return f"{found.group(1)} PV" + (f" + 1d{found.group(2)}" if found.group(2) else "")
    if re.search(r"moitié de ses PV", effect):
        return "½ des PV max"
    if re.search(r"tous les PV|totalité de ses PV|tous leurs PV", effect):
        return "Tous les PV"
    return ""


def place_in_category(name, group):
    """Le rang d'un objet dans sa poche, avant l'ordre du classeur : les baies après les soins, Engrais, Repousse et Miel
    en tête des trésors, les objets de forme à la fin des objets rares."""
    if name.startswith("Baie ") or group == "Formes":
        return 1
    if name in EXPLORATION:
        return -1
    return 0


def category_of(name, effect, price):
    if name in RARE:
        return "Objets rares"
    if name.endswith("Ball"):
        return "Balls"
    if name.startswith("Baie ") or name in CARE:
        return "Soins"
    if name in HELD:
        return "Objets tenus"
    if name in BOOSTS:
        return "Améliorations"
    if name.startswith("CT"):
        return "CT"
    if name in EXPLORATION:
        return "Trésors"
    if name.startswith("Leurre"):
        return "Leurres"
    if effect.startswith("Fait évoluer"):
        return "Évolution"
    if "ressuscité" in effect:
        return "Fossiles"
    if re.search(r"changer (de forme|le type|les)|Transforme", effect):
        return "Formes"
    if not effect and price is not None:
        return "Trésors"
    return "Divers"


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--workbook", type=Path, default=PROJECT_ROOT / "Unean_Pokemon.xlsx")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "src" / "data" / "items.json")
    args = parser.parse_args()

    book = load_workbook(args.workbook, read_only=True, data_only=True)
    sheet = next((item for item in book.worksheets if item.title.strip() == SHEET), None)
    if sheet is None:
        sys.exit(f"Onglet « {SHEET} » introuvable.")
    items, seen, problems, ct = [], set(), [], None
    for number, row in enumerate(sheet.iter_rows(min_row=2, max_col=7, values_only=True), 2):
        emoji, name, name_en, price, effect, where, recipe = (list(row) + [None] * 7)[:7]
        name = clean(name)
        if not name:
            continue
        if number == 4 or name.startswith("Bracelet Téra-Méga"):
            name = "Bracelet Téra-Méga"
        if name in seen:
            problems.append(f"ligne {number} : « {name} » en double")
            continue
        seen.add(name)
        price_value = int(price) if isinstance(price, (int, float)) and float(price).is_integer() else None
        effect = EFFECT_FIXES.get(name, clean(effect))
        item = {
            "name": name,
            "nameEn": clean(name_en),
            "emoji": clean(emoji),
            "price": price_value,
            "category": category_of(name, effect, price_value),
            "effect": effect,
            "where": clean(where),
            "recipe": clean(recipe),
        }
        if price_value is None and clean(price):
            item["priceNote"] = clean(price)
        if item["category"] == "Divers":
            problems.append(f"ligne {number} : « {name} » sans catégorie (Divers)")
        heals = heals_of(effect)
        if heals:
            item["heals"] = heals
        if name == "Bracelet Téra-Méga" and TERA_BRACELET["name"] not in seen:
            seen.add(TERA_BRACELET["name"])
            before = {**item, **TERA_BRACELET}
            items.append((CATEGORIES.index("Objets rares"), 0, len(items), before))
        group = item["category"]
        if group == "Formes":
            item["category"] = "Objets rares"
        if group == "CT":
            ct = {"emoji": item["emoji"], "effect": effect}
            continue
        items.append((CATEGORIES.index(item["category"]), place_in_category(name, group), len(items), item))
    items = [entry[-1] for entry in sorted(items, key=lambda entry: entry[:3])]
    for name, before in AFTER.items():
        moved = next((item for item in items if item["name"] == name), None)
        anchor = next((item for item in items if item["name"] == before), None)
        if moved and anchor and moved["category"] == anchor["category"]:
            items.remove(moved)
            items.insert(items.index(anchor) + 1, moved)
    for before, added in ADDED:
        anchor = next((item for item in items if item["name"] == before), None)
        if added["name"] in seen:
            continue
        if anchor is None:
            problems.append(f"« {added['name']} » : « {before} » introuvable, ajouté à la fin")
            items.append(added)
        else:
            items.insert(items.index(anchor) + 1, added)
    for problem in problems:
        print(problem, file=sys.stderr)
    counts = {category: sum(1 for item in items if item["category"] == category) for category in CATEGORIES}
    print(f"{len(items)} objets :", ", ".join(f"{category} {count}" for category, count in counts.items() if count))
    output = {"categories": CATEGORIES, "items": items}
    if ct:
        output["ct"] = ct
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
