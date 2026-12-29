"""Lit les onglets de zone du classeur (« 🌿Bourg Saint Fines-Herbes »…) : les Pokémon sauvages de chaque zone, tirés
au dé selon le lieu (hautes herbes, Pokémon visibles, dans l'eau), le moment (jour, nuit), la saison et, quand le bloc
en dépend, la phase de la partie (avant ou après la fin du jeu : drapeau « Partie terminée » de la table). Écrit
src/data/encounters.json, que lisent le site (mode local) et la base (npm run rules:sql).

    python -I -X utf8 scripts/import_rencontres.py --workbook <export.xlsx> [--zones V1,R1,V2]

Le classeur n'est jamais modifié. Dans chaque onglet : la cellule J1 donne la « zone bonus du Capstick » (le dé va
jusqu'à la dernière plage du bloc, plus ce bonus : au-delà, pas de Pokémon) ; à partir de la ligne 5, une ligne par
Pokémon : la plage du dé (colonnes A et B), son numéro sans le « U » (C), son nom (G), son niveau (K, « Nv7 ») et le
bloc où il se rencontre (P, « Hautes herbes de jour en printemps ou été », « Visibles de jour après avoir fini le jeu
en hiver ou automne »). La ligne 3 est le résultat du tirage du tableur : elle est ignorée, comme les lignes des
dresseurs de la zone (colonne P : leur nom) et des scènes du scénario.

Pour chaque Pokémon sont aussi notés, d'après src/data/pokedex.json et src/data/officiels.json : ses types, s'il est
légendaire, fabuleux, paradoxe ou Ultra-Chimère (capture impossible avant l'amélioration finale du Capstick), la part
de femelles de son espèce (null : asexué) et son sexe quand sa forme l'impose (identifiant fini par « m » ou « f »).
"""

import argparse
import json
import re
import sys
from pathlib import Path

from openpyxl import load_workbook

PROJECT_ROOT = Path(__file__).resolve().parents[1]
FIRST_ROW = 5
SEASONS = {"printemps ou été": "printemps-ete", "été ou printemps": "printemps-ete",
           "hiver ou automne": "automne-hiver", "automne ou hiver": "automne-hiver"}
# Les paradoxes, que l'import des Pokémon officiels ne marque pas comme légendaires (numéros nationaux).
PARADOXES = set(range(984, 996)) | {1005, 1006, 1009, 1010, 1020, 1021, 1022, 1023}


def whole(value):
    if isinstance(value, (int, float)) and float(value).is_integer():
        return int(value)
    if isinstance(value, str) and re.fullmatch(r"\d+(\.0)?", value.strip()):
        return int(float(value))
    return None


def number_text(value):
    """« 263f », « 9997.0 » → « 263f », « 9997 »."""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    text = str(value).strip()
    return text[:-2] if re.fullmatch(r"\d+\.0", text) else text


PLACES = {"Hautes herbes": "herbes", "Visibles": "visible", "Dans l'eau": "eau"}
PHASES = {"avant": "avant", "après": "apres"}


def block_of(label):
    """Le lieu, le moment, la phase de la partie et la saison d'un bloc, d'après son libellé ; None quand ce n'est pas un
    bloc de rencontre (dresseur, scène) ou qu'il ne se lit pas."""
    text = re.sub(r"\s+", " ", str(label or "")).strip().replace("’", "'")
    match = re.fullmatch(r"(Hautes herbes|Visibles|Dans l'eau)(?: de (jour|nuit))?(?: (avant|après) avoir fini le jeu)?(?: en (.+))?", text)
    if not match:
        return None
    season = match.group(4)
    if season is not None and season not in SEASONS:
        return None
    return {"place": PLACES[match.group(1)], "period": match.group(2),
            "phase": PHASES[match.group(3)] if match.group(3) else None,
            "season": SEASONS.get(season) if season else None}


def is_block_label(label):
    """Un libellé qui commence comme un bloc de rencontre : s'il ne se lit pas, c'est une erreur à signaler."""
    return re.match(r"(Hautes herbes|Visibles|Dans l['’]eau)\b", str(label or "").strip()) is not None


def fixed_sex(pokemon_id):
    """Le sexe qu'impose la forme : « U263f » (femelle), « U129Rm » (mâle)."""
    match = re.search(r"[0-9A-Z]([mf])$", pokemon_id)
    return match.group(1) if match else None


def national_of(pokemon_id):
    match = re.match(r"U(\d+)", pokemon_id)
    return int(match.group(1)) if match else None


def read_zone(sheet, pokedex, officials):
    rows = list(sheet.iter_rows(values_only=True))
    first = (list(rows[0]) + [None] * 10)[:10]
    bonus = whole(first[9]) or 0
    blocks, order, problems, skipped = {}, [], [], {}
    for number, row in enumerate(rows[FIRST_ROW - 1:], FIRST_ROW):
        cells = (list(row) + [None] * 16)[:16]
        if cells[0] is None and cells[2] is None:
            continue
        label = re.sub(r"\s+", " ", str(cells[15] or "")).strip()
        where = block_of(label)
        if where is None:
            if is_block_label(label):
                problems.append(f"ligne {number} : bloc illisible « {label} »")
            else:
                # Les Pokémon des dresseurs de la zone, des missions et des scènes : pas des rencontres sauvages.
                skipped[label] = skipped.get(label, 0) + 1
            continue
        low, high = whole(cells[0]), whole(cells[1])
        pokemon_id = "U" + number_text(cells[2]) if cells[2] is not None else None
        level_match = re.fullmatch(r"Nv\s*(\d+)", str(cells[10] or "").strip())
        if low is None or high is None or high < low:
            problems.append(f"ligne {number} : plage illisible pour « {cells[6]} »")
            continue
        if pokemon_id not in pokedex:
            problems.append(f"ligne {number} : {pokemon_id} (« {cells[6]} ») absent du Pokédex")
            continue
        if not level_match:
            problems.append(f"ligne {number} : niveau illisible « {cells[10]} » pour « {cells[6]} »")
            continue
        entry = pokedex[pokemon_id]
        national = national_of(pokemon_id)
        official = officials.get(national)
        sex = fixed_sex(pokemon_id)
        if label not in blocks:
            blocks[label] = {**where, "label": label, "slots": []}
            order.append(label)
        blocks[label]["slots"].append({
            "min": low,
            "max": high,
            "pokemonId": pokemon_id,
            "level": int(level_match.group(1)),
            "types": entry.get("types") or [],
            "restricted": bool(official and (official.get("legendary") or national in PARADOXES)),
            # La part de femelles de l'espèce officielle (null : asexuée) ; 0,5 pour une espèce propre à Uneon.
            "femaleRatio": (1.0 if sex == "f" else 0.0) if sex else (official.get("femaleRatio") if official else 0.5),
        })
    result = []
    for label in order:
        block = blocks[label]
        expected = 1
        for slot in block["slots"]:
            if slot["min"] != expected:
                problems.append(f"« {label} » : la plage de {slot['pokemonId']} commence à {slot['min']}, {expected} attendu")
            expected = slot["max"] + 1
        block["sides"] = block["slots"][-1]["max"] + bonus
        result.append(block)
    return {"capstickBonus": bonus, "blocks": result}, problems, skipped


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--workbook", type=Path, default=PROJECT_ROOT / "Unean_Pokemon.xlsx")
    parser.add_argument("--zones", default="V1,R1,V2,R2,V3,R3,V4", help="identifiants des zones à lire, séparés par des virgules (V1 à V4 et R1 à R3 par défaut)")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "src" / "data" / "encounters.json")
    args = parser.parse_args()

    zones = json.loads((PROJECT_ROOT / "src" / "data" / "zones.json").read_text(encoding="utf-8"))
    pokedex = {entry["id"]: entry for entry in json.loads((PROJECT_ROOT / "src" / "data" / "pokedex.json").read_text(encoding="utf-8"))}
    officials = {entry["national"]: entry for entry in json.loads((PROJECT_ROOT / "src" / "data" / "officiels.json").read_text(encoding="utf-8"))
                 if entry.get("form") is None}
    wanted = [zone.strip() for zone in args.zones.split(",") if zone.strip()]
    book = load_workbook(args.workbook, read_only=True, data_only=True)
    titles = {sheet.title.strip(): sheet for sheet in book.worksheets}
    output, failed = {}, False
    for zone_id in wanted:
        zone = next((item for item in zones if item["id"] == zone_id), None)
        sheet = next((sheet for title, sheet in titles.items() if zone and title.endswith(zone["name"])), None)
        if sheet is None:
            print(f"{zone_id} : onglet introuvable", file=sys.stderr)
            failed = True
            continue
        data, problems, skipped = read_zone(sheet, pokedex, officials)
        output[zone_id] = {"name": zone["name"], **data}
        for problem in problems:
            print(f"{zone_id} : {problem}", file=sys.stderr)
        count = sum(len(block["slots"]) for block in data["blocks"])
        ignored = ", ".join(f"{label} ({lines})" for label, lines in skipped.items())
        print(f"{zone_id} ({zone['name']}) : {len(data['blocks'])} blocs, {count} lignes" + (f" ; ignorées : {ignored}" if ignored else ""))
    if failed:
        sys.exit(1)
    args.output.write_text(json.dumps(output, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
