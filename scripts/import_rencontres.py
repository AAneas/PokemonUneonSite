"""Lit les onglets de zone du classeur (« 🌿Bourg Saint Fines-Herbes »…) : les Pokémon sauvages de chaque zone, tirés
au dé selon le lieu (hautes herbes, Pokémon visibles, dans l'eau), le moment (jour, nuit), la saison et, quand le bloc
en dépend, la phase de la partie (avant ou après la fin du jeu : drapeau « Partie terminée » de la table). Écrit
src/data/encounters.json, que lisent le site (mode local) et la base (npm run rules:sql).

    python -I -X utf8 scripts/import_rencontres.py --workbook <export.xlsx> [--zones V1,R1,V2]

Le classeur n'est jamais modifié. Dans chaque onglet, à partir de la ligne 5, une ligne par
Pokémon : la plage du dé (colonnes A et B), son numéro sans le « U » (C), son nom (G), son niveau (K, « Nv7 ») et le
bloc où il se rencontre (P, « Hautes herbes de jour en printemps ou été », « Visibles de jour après avoir fini le jeu
en hiver ou automne »). La ligne 3 est le résultat du tirage du tableur : elle est ignorée, comme les lignes des
dresseurs de la zone (colonne P : leur nom) et des scènes du scénario.

La cellule J1 (« zone bonus du Capstick ») n'est plus lue : la plage bonus dépend du niveau du Capstick, pas de la zone
(demande du 29/12/2026, src/data/encounterRules.ts).

Un bloc peut ne valoir que pour un scénario de la table (demandes du 29/12/2026) :
  - la Commune Hiver (V9) est celle du prologue 2 ;
  - la Cité Les Viseurs (V8) sert à la campagne et au prologue 1, sans niveau dans le classeur. En campagne, il est
    proposé d'après l'arène de la ville (niveau 66, `campaign_level`). Au prologue 1, chaque Pokémon est au niveau 3 (80 pour un légendaire) et
    sous sa forme non évoluée (`base_form`), avec la même part du dé.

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


# Le scénario des zones qui n'en servent qu'un, et le niveau des Pokémon du prologue 1.
ZONE_SCENARIO = {"V9": "prologue2"}
TWO_SCENARIOS = {"V8"}
PROLOGUE_LEVEL = 3
# Les légendaires de ces zones, quel que soit le scénario (réponse du 29/12/2026).
LEGENDARY_LEVEL = 80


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


def campaign_level(place, evolves, restricted, share):
    """Le niveau proposé d'un Pokémon de la Cité Les Viseurs en campagne : l'équipe arrive vers le niveau 57 et l'arène est
    au niveau 66. `share` : sa place dans le dé du bloc, de 0 (le plus courant) à 1 (le plus rare)."""
    if restricted:
        return LEGENDARY_LEVEL
    low, high = (54, 58) if evolves else (58, 64)
    return round(low + (high - low) * share) + (4 if place == "visible" else 0)


def previous_forms():
    """Les numéros nationaux des espèces qui évoluent en chaque espèce."""
    before = {}
    for source, targets in json.loads((PROJECT_ROOT / "src" / "data" / "evolutions.json").read_text(encoding="utf-8")).items():
        for target in targets:
            before[target] = int(source)
    return before


def base_form(pokemon_id, pokedex, before, period=None):
    """La forme non évoluée d'un Pokémon : celle qui a les mêmes lettres (« U727 » → « U725 », « U365m » → « U363m »),
    sinon l'espèce elle-même, sinon sa forme du
    moment (« Évoli de nuit »), sinon la première. Une évolution ajoutée par Uneon (« U441+1 ») part de l'espèce."""
    match = re.fullmatch(r"U(\d+)([A-Za-z]*)(?:\+\d([A-Za-z]*))?", pokemon_id)
    if not match:
        return pokemon_id
    national, letters = int(match[1]), match[2] + (match[3] or "")
    added = "+" in pokemon_id
    while added or national in before:
        national = national if added else before[national]
        added = False
        forms = [key for key in pokedex if re.fullmatch(rf"U{national}[A-Za-z]*", key)]
        forms.sort(key=lambda key: not key.endswith("N" if period == "nuit" else "J"))
        found = next((key for key in (f"U{national}{letters}", f"U{national}{letters.lower()}", f"U{national}") if key in pokedex), forms[0] if forms else None)
        if found is None:
            break
        pokemon_id = found
    # Une pré-évolution ajoutée par Uneon (« U37-1 », Pixune avant Goupix).
    return next((key for key in (f"U{national}-1{letters}", f"U{national}-1") if key in pokedex), pokemon_id)


def slot_facts(pokemon_id, pokedex, officials):
    """Ce qu'une rencontre note d'un Pokémon, en plus de sa plage et de son niveau."""
    national = national_of(pokemon_id)
    official = officials.get(national)
    sex = fixed_sex(pokemon_id)
    return {
        "types": pokedex[pokemon_id].get("types") or [],
        "restricted": bool(official and (official.get("legendary") or national in PARADOXES)),
        # La part de femelles de l'espèce officielle (null : asexuée) ; 0,5 pour une espèce propre à Uneon.
        "femaleRatio": (1.0 if sex == "f" else 0.0) if sex else (official.get("femaleRatio") if official else 0.5),
    }


def for_scenarios(blocks, pokedex, officials):
    """Les blocs d'une zone sans niveau, en campagne puis au prologue 1."""
    before = previous_forms()
    campaign, prologue = [], []
    for block in blocks:
        last = max(1, block["sides"] - 1)
        slots = [{**{key: value for key, value in slot.items() if key != "evolves"},
                  "level": campaign_level(block["place"], slot["evolves"], slot["restricted"], (slot["min"] - 1) / last)} for slot in block["slots"]]
        campaign.append({**block, "scenario": "campagne", "slots": slots})
        slots = []
        for slot in block["slots"]:
            base = base_form(slot["pokemonId"], pokedex, before, block["period"])
            facts = slot_facts(base, pokedex, officials)
            slots.append({"min": slot["min"], "max": slot["max"], "pokemonId": base,
                          "level": LEGENDARY_LEVEL if facts["restricted"] else PROLOGUE_LEVEL, **facts})
        prologue.append({**block, "scenario": "prologue1", "slots": slots})
    return campaign + prologue


def read_zone(sheet, pokedex, officials, zone_id=""):
    rows = list(sheet.iter_rows(values_only=True))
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
            # « 877j » pour « 877J », « 999n » pour l'espèce, qui n'a qu'une forme.
            bare = re.sub(r"[jn]$", "", pokemon_id or "")
            pokemon_id = next((key for key in ((pokemon_id or "").upper(), bare) if key in pokedex), pokemon_id)
        if pokemon_id not in pokedex:
            problems.append(f"ligne {number} : {pokemon_id} (« {cells[6]} ») absent du Pokédex")
            continue
        if not level_match and zone_id not in TWO_SCENARIOS:
            problems.append(f"ligne {number} : niveau illisible « {cells[10]} » pour « {cells[6]} »")
            continue
        if label not in blocks:
            blocks[label] = {**where, "scenario": ZONE_SCENARIO.get(zone_id), "label": label, "slots": []}
            order.append(label)
        blocks[label]["slots"].append({
            "min": low,
            "max": high,
            "pokemonId": pokemon_id,
            "level": int(level_match.group(1)) if level_match else None,
            **slot_facts(pokemon_id, pokedex, officials),
            # Ce Pokémon évolue encore, d'après la colonne L : pour les niveaux proposés seulement.
            **({"evolves": bool(str(cells[11] or "").strip())} if zone_id in TWO_SCENARIOS else {}),
        })
    result = []
    for label in order:
        block = blocks[label]
        expected = 1
        for slot in block["slots"]:
            if slot["min"] != expected and zone_id in TWO_SCENARIOS:
                # Une ligne laissée de côté : les suivantes prennent sa place dans le dé, qui reste sans trou.
                slot["min"], slot["max"] = expected, expected + slot["max"] - slot["min"]
            if slot["min"] != expected:
                problems.append(f"« {label} » : la plage de {slot['pokemonId']} commence à {slot['min']}, {expected} attendu")
            expected = slot["max"] + 1
        block["sides"] = block["slots"][-1]["max"]
        result.append(block)
    return {"blocks": for_scenarios(result, pokedex, officials) if zone_id in TWO_SCENARIOS else result}, problems, skipped


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--workbook", type=Path, default=PROJECT_ROOT / "Unean_Pokemon.xlsx")
    parser.add_argument("--zones", default="V1,R1,V2,R2,V3,R3,V4,V8,V9", help="identifiants des zones à lire, séparés par des virgules (V1 à V4, R1 à R3, V8 et V9 par défaut)")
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
        data, problems, skipped = read_zone(sheet, pokedex, officials, zone_id)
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
