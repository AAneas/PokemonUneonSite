import argparse
import copy
import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

from openpyxl import load_workbook


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WORKBOOK = PROJECT_ROOT / "Unean_Pokemon.xlsx"
DEFAULT_ASSETS = PROJECT_ROOT.parent / "Pokémon Uneon" / "Pokémon"
DEFAULT_OUTPUT = PROJECT_ROOT / "src" / "data" / "pokedex.json"


def clean(value):
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def stringify_id(value):
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


@lru_cache(maxsize=20000)
def normalized(value):
    value = unicodedata.normalize("NFD", value)
    value = "".join(char for char in value if unicodedata.category(char) != "Mn")
    return re.sub(r"[^a-z0-9]", "", value.lower())


ENCOUNTER_METHODS = ("Hautes Herbes", "Visible", "De jour", "De nuit", "Dans l'eau")


def encounter_details(condition):
    value = normalized(condition or "")
    methods = []
    if "hautesherbes" in value:
        methods.append("Hautes Herbes")
    if "visible" in value:
        methods.append("Visible")
    if "jour" in value:
        methods.append("De jour")
    if "nuit" in value:
        methods.append("De nuit")
    if "dansleau" in value:
        methods.append("Dans l'eau")
    return {
        "methods": [method for method in ENCOUNTER_METHODS if method in methods],
        "postGame": "apresavoirfinilejeu" in value or "apreslafindujeu" in value,
    }


def raw_habitat_encounters(habitat, zones, aliases):
    if not habitat:
        return []

    occurrences = []
    current_methods = []
    current_post_game = False
    for part in str(habitat).split(","):
        part = part.strip()
        if not part:
            continue

        prefix = normalized(part.split(":", 1)[0])
        prefix_details = encounter_details(part.split(":", 1)[0])
        if prefix_details["methods"] or prefix_details["postGame"]:
            current_methods = prefix_details["methods"]
            current_post_game = prefix_details["postGame"]
        elif prefix.startswith(("echange", "empruntable", "repere", "villequeloncree")):
            current_methods = []
            current_post_game = False

        normalized_part = normalized(part)
        zone = next(
            (
                name
                for name in zones
                if normalized(name) in normalized_part
                or any(normalized(alias) in normalized_part for alias in aliases.get(name, ()))
            ),
            None,
        )
        if not zone:
            continue

        casino = "casino" in normalized_part
        occurrences.append({
            "zone": zone,
            "methods": [] if casino else current_methods,
            "postGame": False if casino else current_post_game,
            "casino": casino,
            "fallback": not casino and not current_methods and not current_post_game,
        })
    return occurrences


def source_habitat_encounters(workbook, area_rows):
    encounters = {}
    sheets_by_name = {normalized(sheet.title): sheet for sheet in workbook.worksheets}

    for zone, raw_area in area_rows:
        sheet = sheets_by_name.get(normalized(raw_area))
        if not sheet:
            continue

        stop_row = sheet.max_row + 1
        for row_number in range(3, sheet.max_row + 1):
            marker = clean(sheet.cell(row_number, 16).value)
            if marker and normalized(marker) == "dresseurs":
                stop_row = row_number
                break

        for row_number in range(3, stop_row):
            name = clean(sheet.cell(row_number, 7).value)
            if not name:
                continue
            details = encounter_details(clean(sheet.cell(row_number, 16).value))
            key = normalized(name)
            encounters.setdefault(key, {}).setdefault(zone, []).append({
                "methods": details["methods"],
                "postGame": details["postGame"],
                "casino": False,
            })
    return encounters


def add_habitat_encounters(records, workbook):
    reference = next(
        (sheet for sheet in workbook.worksheets if normalized(sheet.title) == "rencontres"),
        None,
    )
    if not reference:
        raise ValueError("Onglet ❗Rencontres introuvable dans le classeur source.")

    area_rows = []
    for row_number in range(2, 26):
        raw_area = clean(reference.cell(row_number, 19).value)
        if not raw_area:
            continue
        zone = re.sub(r"^[^\w]+", "", raw_area, flags=re.UNICODE).strip()
        if zone:
            area_rows.append((zone, raw_area))

    zones = [zone for zone, _ in area_rows]
    aliases = {"Mont Struosité": ("Mont Strueux",)}
    source_encounters = source_habitat_encounters(workbook, area_rows)
    for record in records:
        raw_occurrences = raw_habitat_encounters(record.get("habitat"), zones, aliases)
        known_zones = source_encounters.get(normalized(record["nameFr"]), {})
        grouped = {}

        for occurrence in raw_occurrences:
            zone = occurrence["zone"]
            if occurrence["fallback"] and zone in known_zones:
                continue
            grouped.setdefault(zone, []).append({
                key: occurrence[key]
                for key in ("methods", "postGame", "casino")
            })

        for zone, occurrences in known_zones.items():
            grouped.setdefault(zone, []).extend(occurrences)
        if record["category"] == "sinnoh":
            grouped.setdefault("Sinnoh", []).append({
                "methods": [],
                "postGame": False,
                "casino": False,
            })

        ordered_habitats = []
        for zone, _raw_area in area_rows:
            occurrences = grouped.get(zone, [])
            unique = {}
            for occurrence in occurrences:
                methods = [method for method in ENCOUNTER_METHODS if method in occurrence["methods"]]
                key = (tuple(methods), occurrence["postGame"], occurrence["casino"])
                unique[key] = {
                    "methods": methods,
                    "postGame": occurrence["postGame"],
                    "casino": occurrence["casino"],
                }
            if unique:
                ordered_habitats.append({
                    "zone": zone,
                    "encounters": list(unique.values()),
                })
        record["habitats"] = ordered_habitats


def drive_url(value):
    if not value:
        return None
    match = re.search(r"/d/([A-Za-z0-9_-]+)", value)
    if not match:
        match = re.search(r"[?&]id=([A-Za-z0-9_-]+)", value)
    if match and "drive.google.com" in value:
        return f"https://drive.google.com/uc?export=view&id={match.group(1)}"
    return value


def parse_stats(raw):
    if not raw:
        return [], None
    variants = []
    for group in str(raw).split("/"):
        values = [part.strip() for part in group.split(";")]
        if len(values) != 6:
            continue
        try:
            variants.append([int(float(value)) for value in values])
        except ValueError:
            continue
    return variants, str(raw).strip()


def split_abilities(raw):
    if not raw:
        return None, None
    match = re.search(r"(?i)(?:^|[.]\s*)Starter\s*:\s*(.+)$", raw)
    if not match:
        return raw.strip().rstrip("."), None
    ability = raw[:match.start()].strip().rstrip(".").strip() or None
    return ability, match.group(1).strip().rstrip(".").strip() or None


def image_candidates(asset_dir):
    if not asset_dir.is_dir():
        return []
    return [path.name for path in asset_dir.iterdir() if path.is_file()]


def local_image_name(source_number, name, files, variant="normal"):
    if not name:
        return None
    target = normalized(name)
    try:
        prefix = f"{int(float(source_number)):03d}."
    except (TypeError, ValueError):
        prefix = None

    matches = []
    for filename in files:
        candidate = normalized(filename)
        if target not in candidate:
            continue
        is_shiny = "shiny" in candidate
        is_attacking = "attaquant" in candidate
        if variant == "normal" and (is_shiny or is_attacking):
            continue
        if variant == "shiny" and (not is_shiny or is_attacking):
            continue
        if variant == "attacking" and (is_shiny or not is_attacking):
            continue
        if variant == "shiny_attacking" and (not is_shiny or not is_attacking):
            continue
        form_markers = ("mega", "gigamax", "gele", "brule", "electrifie", "enflamme", "metamorph")
        if any(marker in candidate and marker not in target for marker in form_markers):
            continue
        matches.append(filename)
    if not matches:
        return None
    return sorted(
        matches,
        key=lambda filename: (
            not (prefix and filename.startswith(prefix)),
            ".0-" not in filename,
            len(filename),
        ),
    )[0]


def create_form(source, name, types, suffix, category=None, local_alias=None, files=None, sheet=None):
    form = copy.deepcopy(source)
    form["id"] = f"{source['id']}-{normalized(suffix)}"
    form["nameFr"] = name
    form["nameEn"] = None
    form["types"] = types
    if category:
        form["category"] = category
    if local_alias and files is not None and sheet is not None:
        source_number = sheet.cell(source["sourceRow"], 2).value
        form["images"]["localFile"] = local_image_name(source_number, local_alias, files)
        form["images"]["shinyLocalFile"] = local_image_name(source_number, local_alias, files, "shiny")
        form["images"]["alternateLocalFile"] = local_image_name(source_number, local_alias, files, "attacking")
        form["images"]["shinyAlternateLocalFile"] = local_image_name(source_number, local_alias, files, "shiny_attacking")
    return form


def infer_form_english_names(records):
    english_by_french_name = {
        normalized(record["nameFr"]): record["nameEn"]
        for record in records
        if record["nameEn"]
    }

    for record in records:
        if record["nameEn"]:
            continue

        name = record["nameFr"]
        mega_match = re.match(r"(?i)^M[eé]ga[-\s]+(.+)$", name)
        if mega_match:
            base_name = mega_match.group(1).strip()
            base_english_name = english_by_french_name.get(normalized(base_name))
            if base_english_name:
                record["nameEn"] = f"Mega {base_english_name}"
                continue

        gigantamax_match = re.search(r"(?i)\s+Gigamax\b", name)
        if gigantamax_match:
            base_name = (
                name[:gigantamax_match.start()] + name[gigantamax_match.end():]
            ).strip()
            base_english_name = english_by_french_name.get(normalized(base_name))
            if base_english_name:
                record["nameEn"] = f"Gigantamax {base_english_name}"


def order_sinnoh_species_forms(records):
    species_order = ("Ragnardent", "Avalance", "Dragardien", "Voltecteur", "Valcryo")
    form_to_species = {}
    for species in species_order:
        form_to_species[normalized(species)] = species
        form_to_species[normalized(f"Méga-{species}")] = species
        form_to_species[normalized(f"{species} Gigamax")] = species

    grouped = {species: [] for species in species_order}
    remaining = []
    for record in records:
        species = form_to_species.get(normalized(record["nameFr"]))
        if not species:
            remaining.append(record)
            continue
        record["category"] = "sinnoh"
        grouped[species].append(record)

    ordered = []
    for species in species_order:
        priority = {
            normalized(species): 0,
            normalized(f"Méga-{species}"): 1,
            normalized(f"{species} Gigamax"): 2,
        }
        ordered.extend(sorted(grouped[species], key=lambda record: priority[normalized(record["nameFr"])]))
    return remaining + ordered


def expand_special_forms(records, files, sheet):
    expanded = []
    by_name = {normalized(record["nameFr"]): record for record in records}

    for record in records:
        english_name = normalized(record["nameEn"] or "")
        if english_name == "megaalloftheabove":
            groups = [
                (("Méga-Carmadura", "Méga-Malvalame"), ["Psy", "Spectre"], "custom", "Méga-Carmadura (feu.psy) et Méga-Malvalame (feu.spectre)"),
                (("Méga-Feuvalier", "Méga-Étinsecte"), ["Feu", "Insecte"], "uneon", None),
                (("Méga-Shinobscur", "Méga-Chevaliectre"), ["Ténèbres", "Électrique"], "uneon", None),
            ]
            for names, types, category, alias in groups:
                for name in names:
                    expanded.append(create_form(record, name, types, name, category, alias, files, sheet))
            continue

        if english_name == "alloftheabovegigantamax":
            groups = [
                (("Carmadura Gigamax", "Malvalame Gigamax"), ["Psy", "Spectre"], "Carmadura (feu.psy) et Malvalame (feu.spectre) Gigamax"),
                (("Feuvalier Gigamax", "Étinsecte Gigamax"), ["Feu", "Insecte"], None),
                (("Shinobscur Gigamax", "Chevaliectre Gigamax"), ["Ténèbres", "Électrique"], None),
            ]
            for names, types, alias in groups:
                for name in names:
                    expanded.append(create_form(record, name, types, name, local_alias=alias, files=files, sheet=sheet))
            continue

        if record["sourceId"] == "M94":
            record["nameFr"] = "Méga-Ectoplasma"
            record["types"] = ["Spectre", "Psy"]
            expanded.append(record)
            for name, types, alias in [
                ("Méga-Ectoplasma glacé", ["Spectre", "Glace"], "Méga-Ectoplasma gelé"),
                ("Méga-Ectoplasma enflamé", ["Spectre", "Feu"], None),
                ("Méga-Ectoplasma électrifié", ["Spectre", "Électrique"], None),
            ]:
                expanded.append(create_form(record, name, types, name, local_alias=alias, files=files, sheet=sheet))
            continue

        if record["sourceId"] == "G94":
            record["nameFr"] = "Ectoplasma Gigamax"
            record["types"] = ["Spectre", "Psy"]
            expanded.append(record)
            for name, types, alias in [
                ("Ectoplasma Gigamax glacé", ["Spectre", "Glace"], "Ectoplasma gelé Gigamax"),
                ("Ectoplasma Gigamax enflamé", ["Spectre", "Feu"], None),
                ("Ectoplasma Gigamax électrifié", ["Spectre", "Électrique"], "Ectoplasma Gigamax électrifié"),
            ]:
                expanded.append(create_form(record, name, types, name, local_alias=alias, files=files, sheet=sheet))
            continue

        expanded.append(record)

    additional_forms = [
        ("Fauchevalier", "Méga-Fauchevalier", ["Feu", "Spectre"]),
        ("Ragnardent", "Méga-Ragnardent", ["Combat", "Dragon"]),
        ("Dragardien", "Méga-Dragardien", ["Combat", "Dragon"]),
        ("Avalance", "Méga-Avalance", ["Ténèbres", "Électrique"]),
        ("Voltecteur", "Méga-Voltecteur", ["Ténèbres", "Électrique"]),
    ]
    for base_name, mega_name, types in additional_forms:
        source = by_name.get(normalized(base_name))
        if source:
            form = create_form(source, mega_name, types, mega_name)
            form["id"] = f"{source['id']}-{normalized(mega_name)}"
            form["baseStats"] = None
            form["alternateBaseStats"] = []
            form["baseStatsRaw"] = None
            form["images"] = {key: None for key in source["images"]}
            expanded.append(form)
            gigantamax = create_form(source, f"{base_name} Gigamax", types, f"{base_name} Gigamax")
            gigantamax["id"] = f"{source['id']}-{normalized(base_name)}gigamax"
            gigantamax["baseStats"] = None
            gigantamax["alternateBaseStats"] = []
            gigantamax["baseStatsRaw"] = None
            gigantamax["images"] = {key: None for key in source["images"]}
            expanded.append(gigantamax)
    expanded = order_sinnoh_species_forms(expanded)
    ids = [record["id"] for record in expanded]
    if len(set(ids)) != len(ids):
        raise ValueError("Des identifiants de Pokédex restent ambigus après l’ajout des formes.")
    return expanded


def main():
    parser = argparse.ArgumentParser(description="Importe le Pokédex du classeur Unean_Pokemon.xlsx.")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    parser.add_argument("--assets", type=Path, default=DEFAULT_ASSETS)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    if not args.workbook.is_file():
        raise FileNotFoundError(f"Classeur source introuvable : {args.workbook}")

    workbook = load_workbook(args.workbook, data_only=True, read_only=False)
    if "📕Pokédex" not in workbook.sheetnames:
        raise ValueError("Onglet 📕Pokédex introuvable dans le classeur source.")
    sheet = workbook["📕Pokédex"]
    files = image_candidates(args.assets)
    records = []
    missing_ids = []
    local_image_count = 0

    for row_number in range(22, sheet.max_row + 1):
        source_id = clean(sheet.cell(row_number, 1).value)
        name_fr = clean(sheet.cell(row_number, 5).value)
        if not source_id and not name_fr:
            continue
        if not source_id or not name_fr:
            missing_ids.append(row_number)
            continue

        name_en = clean(sheet.cell(row_number, 6).value)
        source_id = stringify_id(sheet.cell(row_number, 1).value)
        category = "sinnoh" if "sinnoh" in (name_fr + " " + (name_en or "")).lower() else "uneon"
        if category == "sinnoh":
            name_fr = re.sub(r"(?i)\s+de Sinnoh$", "", name_fr).strip()
            name_en = re.sub(r"(?i)\s+\(Sinnoh\)$", "", name_en or "").strip() or None
        types = [clean(sheet.cell(row_number, column).value) for column in (7, 8)]
        types = [value for value in types if value]
        ability, starter_ability = split_abilities(clean(sheet.cell(row_number, 9).value))
        stat_variants, stats_raw = parse_stats(sheet.cell(row_number, 14).value)
        source_number = sheet.cell(row_number, 2).value
        image_search_name = (
            "Giratina-Éthernatos forme originelle"
            if normalized(name_fr) == "giratinaethernatosoriginel"
            else name_fr
        )
        image_name = local_image_name(source_number, image_search_name, files)
        if image_name:
            local_image_count += 1

        record = {
            "id": ("S" if category == "sinnoh" else "U") + source_id,
            "sourceId": source_id,
            "category": category,
            "nameFr": name_fr,
            "nameEn": name_en,
            "types": types,
            "ability": ability,
            "starterAbility": starter_ability,
            "evolution": clean(sheet.cell(row_number, 10).value),
            "movement": clean(sheet.cell(row_number, 11).value),
            "description": clean(sheet.cell(row_number, 12).value),
            "habitat": clean(sheet.cell(row_number, 13).value),
            "baseStats": stat_variants[0] if stat_variants else None,
            "alternateBaseStats": stat_variants[1:] if len(stat_variants) > 1 else [],
            "baseStatsRaw": stats_raw if stats_raw and not stat_variants else None,
            "images": {
                "localFile": image_name,
                "shinyLocalFile": local_image_name(source_number, image_search_name, files, "shiny"),
                "alternateLocalFile": local_image_name(source_number, image_search_name, files, "attacking"),
                "shinyAlternateLocalFile": local_image_name(source_number, image_search_name, files, "shiny_attacking"),
                "drive": drive_url(sheet.cell(row_number, 5).hyperlink.target if sheet.cell(row_number, 5).hyperlink else None),
                "shinyDrive": drive_url(sheet.cell(row_number, 3).hyperlink.target if sheet.cell(row_number, 3).hyperlink else None),
                "alternateDrive": drive_url(sheet.cell(row_number, 4).hyperlink.target if sheet.cell(row_number, 4).hyperlink else None),
                "shinyAlternateDrive": None,
            },
            "sourceRow": row_number,
        }
        if source_id == "94G":
            record["images"].update({
                "shinyDrive": drive_url("https://drive.google.com/file/d/1VF5MRhlKdKXGRwUnhckcl5fag7rfL_Z9/view"),
                "alternateDrive": drive_url("https://drive.google.com/file/d/13JbAnx1E1jE7kFAujgMpfPb9roJrKJRo/view"),
                "shinyAlternateDrive": drive_url("https://drive.google.com/file/d/1VF5MRhlKdKXGRwUnhckcl5fag7rfL_Z9/view"),
            })
        records.append(record)

    counts = {}
    for record in records:
        counts[record["id"]] = counts.get(record["id"], 0) + 1
    for record in records:
        if counts[record["id"]] > 1:
            suffix_source = record["nameEn"] or record["nameFr"]
            suffix = re.sub(r"-+", "-", normalized(suffix_source)).strip("-")
            record["id"] = f"{record['id']}-{suffix or record['sourceRow']}"
    records = expand_special_forms(records, files, sheet)
    infer_form_english_names(records)
    add_habitat_encounters(records, workbook)

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(records, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    uneon_count = sum(record["category"] == "uneon" for record in records)
    sinnoh_count = sum(record["category"] == "sinnoh" for record in records)
    print(f"Import terminé : {len(records)} entrées ({uneon_count} Uneon, {sinnoh_count} Sinnoh).")
    print(f"Illustrations locales associées : {local_image_count}/{len(records)}.")
    print(f"Lignes incomplètes ignorées : {len(missing_ids)}.")
    print(f"Fichier généré : {args.output}")


if __name__ == "__main__":
    main()
