import argparse
import copy
import json
import re
import sys
import unicodedata
import zipfile
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlparse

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


# Les fautes de frappe corrigées à l'import, le classeur restant tel quel : la zone s'écrit « Cimetière Rance »
# (src/data/zones.json, DOCUMENT_CODAGE.md), et le classeur écrit « Cimetierre Rance » chez Osselait et Ossatué.
TEXT_FIXES = {"Cimetierre Rance": "Cimetière Rance"}
# Les évolutions que le classeur n'écrit pas : Opermine de nuit évolue comme celui de jour (décision du 01/01/2027).
MISSING_EVOLUTIONS = {"688N": "Nv39, Roche Royale"}


def fixed_text(value):
    text = clean(value)
    if text:
        for wrong, right in TEXT_FIXES.items():
            text = text.replace(wrong, right)
    return text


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
        "postGame": "apresavoirfinilejeu" in value or "apreslafindujeu" in value or "postgame" in value,
        # "Spécifique à un scénario": the game master decides when; players are not told.
        "scenario": "scenario" in value,
    }


def raw_habitat_encounters(habitat, zones, aliases):
    if not habitat:
        return []

    occurrences = []
    # What is written before a place ("De nuit : ") also applies to the places that follow it in the list.
    current_methods = []
    current_post_game = False
    current_scenario = False
    for part in str(habitat).split(","):
        part = part.strip()
        if not part:
            continue

        prefix = normalized(part.split(":", 1)[0])
        prefix_details = encounter_details(part.split(":", 1)[0])
        if prefix_details["methods"] or prefix_details["postGame"] or prefix_details["scenario"]:
            current_methods = prefix_details["methods"]
            current_post_game = prefix_details["postGame"]
            current_scenario = prefix_details["scenario"]
        elif prefix.startswith(("echange", "empruntable", "repere", "villequeloncree")):
            current_methods = []
            current_post_game = False
            current_scenario = False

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
            "scenario": False if casino else current_scenario,
            "casino": casino,
            "fallback": not casino and not current_methods and not current_post_game and not current_scenario,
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
                "scenario": details["scenario"],
                "casino": False,
            })
    return encounters


def condition_kind(method):
    return {"De jour": "day", "De nuit": "night", "Dans l'eau": "water"}.get(method)


def sheet_agrees(methods, encounters, kinds):
    """Whether the conditions written in the Habitat column ("De nuit") match the rows of the zone sheet."""
    known = [encounter for encounter in encounters if encounter["methods"]]
    if not known:
        return True
    has = lambda method: any(method in encounter["methods"] for encounter in known)  # noqa: E731
    if "day" in kinds and "De nuit" in methods and (not has("De nuit") or has("De jour")):
        return False
    if "day" in kinds and "De jour" in methods and (not has("De jour") or has("De nuit")):
        return False
    return not ("water" in kinds and "Dans l'eau" in methods and not has("Dans l'eau"))


def sheet_conditions(encounters):
    """The conditions written after a place, read from the rows of its zone sheet: ["dans l'eau", "de nuit"]."""
    known = [encounter["methods"] for encounter in encounters if encounter["methods"]]
    timed = lambda methods: "De jour" in methods or "De nuit" in methods  # noqa: E731
    day = any("De jour" in methods or not timed(methods) for methods in known)
    night = any("De nuit" in methods or not timed(methods) for methods in known)
    conditions = ["dans l'eau"] if known and all("Dans l'eau" in methods for methods in known) else []
    if day != night:
        conditions.append("de jour" if day else "de nuit")
    return conditions


def add_site_habitats(records, path):
    """The places added on the site at the request of the user, which the workbook does not have (it is not changed):
    src/data/habitatAdditions.json. Each goes after the zone named « after », in the list and in the column."""
    if not path.exists():
        return
    additions = json.loads(path.read_text(encoding="utf-8"))["additions"]
    by_id = {record["id"]: record for record in records}
    for addition in additions:
        record = by_id.get(addition["id"])
        if not record:
            print(f"Attention : habitat ajouté pour {addition['id']}, absent du Pokédex.")
            continue
        habitats = record.setdefault("habitats", [])
        if not any(habitat["zone"] == addition["zone"] for habitat in habitats):
            entry = {"zone": addition["zone"], "encounters": [{"methods": addition["methods"], "postGame": False, "casino": False}]}
            after = next((index for index, habitat in enumerate(habitats) if habitat["zone"] == addition["after"]), len(habitats) - 1)
            habitats.insert(after + 1, entry)
        raw = record.get("habitat") or ""
        if addition["zone"].lower() not in raw.lower():
            parts = [part for part in raw.split(",")]
            index = next((i for i, part in enumerate(parts) if addition["after"].lower() in part.lower()), len(parts) - 1)
            parts.insert(index + 1, f" {addition['rawText']}")
            record["habitat"] = ",".join(parts).lstrip(", ")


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
    # The kinds of condition that each zone sheet writes: "Dans l'eau" rows, day and night rows.
    sheet_kinds = {zone: set() for zone in zones}
    for by_zone in source_encounters.values():
        for zone, encounters in by_zone.items():
            for encounter in encounters:
                sheet_kinds[zone].update(condition_kind(method) for method in encounter["methods"])
    for kinds in sheet_kinds.values():
        # Day and night are only told apart by a sheet that has both.
        if not {"day", "night"} <= kinds:
            kinds.difference_update({"day", "night"})
    for record in records:
        raw_occurrences = raw_habitat_encounters(record.get("habitat"), zones, aliases)
        # The zone sheets are those of Uneon: a Pokémon of Sinnoh bearing the name of one of Uneon is not met there.
        known_zones = {} if record["category"] == "sinnoh" else source_encounters.get(normalized(record["nameFr"]), {})
        grouped = {}

        contradicted = set()
        for occurrence in raw_occurrences:
            zone = occurrence["zone"]
            kept = {key: occurrence[key] for key in ("methods", "postGame", "scenario", "casino")}
            if zone in known_zones and not occurrence["casino"]:
                # The zone sheet tells how the Pokémon is met there: when the column disagrees, the sheet is right.
                # The column only adds what the sheet does not say: a condition that the sheet never writes (an
                # unfinished sheet), after the end of the game, in a scenario.
                if not sheet_agrees(occurrence["methods"], known_zones[zone], sheet_kinds[zone]):
                    contradicted.add(zone)
                kept["methods"] = [
                    method for method in occurrence["methods"] if condition_kind(method) not in sheet_kinds[zone]
                ]
                if not kept["methods"] and not occurrence["postGame"] and not occurrence["scenario"]:
                    continue
            grouped.setdefault(zone, []).append(kept)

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
                scenario = occurrence.get("scenario", False)
                key = (tuple(methods), occurrence["postGame"], occurrence["casino"], scenario)
                unique[key] = {
                    "methods": methods,
                    "postGame": occurrence["postGame"],
                    "casino": occurrence["casino"],
                    # Rare: only written when true.
                    **({"scenario": True} if scenario else {}),
                }
            if unique:
                ordered_habitats.append({
                    "zone": zone,
                    "encounters": list(unique.values()),
                    # What the site writes after the place instead of what the column says.
                    **({"conditions": sheet_conditions(known_zones[zone])} if zone in contradicted else {}),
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


def linked_url(href):
    """The address a link of the HTML export leads to: Google wraps each one in a redirection."""
    if not href:
        return None
    parsed = urlparse(href)
    if parsed.netloc.endswith("google.com") and parsed.path == "/url":
        target = parse_qs(parsed.query).get("q")
        if target:
            href = target[0]
    return href if href.startswith(("http://", "https://")) else None


class SheetLinksParser(HTMLParser):
    """
    Reads one sheet of the HTML export: for each numbered row, its cells as lists of [text, link] pieces.
    The xlsx export keeps a single link per cell, and several cells of the Pokédex hold one link per letter.
    """

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = {}
        self.row = None
        self.row_number = None
        self.cell = None
        self.skipped_cell = False
        self.span = 1
        self.href = None
        self.header = None

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "tr":
            self.row, self.row_number = [], None
        elif tag == "th":
            self.header = ""
        elif tag == "td" and self.row is not None:
            # The bar that separates the frozen columns is exported as a cell of its own.
            self.skipped_cell = "freezebar" in (attributes.get("class") or "")
            self.cell = []
            self.span = int(attributes.get("colspan") or 1)
        elif tag == "a" and self.cell is not None:
            self.href = linked_url(attributes.get("href"))

    def handle_endtag(self, tag):
        if tag == "tr" and self.row is not None:
            if self.row_number is not None:
                self.rows[self.row_number] = self.row
            self.row = None
        elif tag == "th" and self.header is not None:
            if self.header.strip().isdigit():
                self.row_number = int(self.header.strip())
            self.header = None
        elif tag == "td" and self.cell is not None and self.row is not None:
            if not self.skipped_cell:
                self.row.append(self.cell)
                self.row.extend([] for _ in range(self.span - 1))
            self.cell = None
        elif tag == "a":
            self.href = None

    def handle_data(self, data):
        if self.header is not None:
            self.header += data
        elif self.cell is not None:
            self.cell.append([data, self.href])


def read_sheet_links(path):
    """The cells of the Pokédex sheet, from the HTML export of the workbook (the zip file, or the page of the sheet)."""
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            names = [name for name in archive.namelist() if name.endswith("Pokédex.html")]
            if not names:
                raise ValueError(f"Page de l'onglet 📕Pokédex introuvable dans {path}")
            content = archive.read(names[0]).decode("utf-8")
    else:
        content = Path(path).read_text(encoding="utf-8")
    parser = SheetLinksParser()
    parser.feed(content)
    return parser.rows


def cell_text(cell):
    return "".join(text for text, _link in cell).strip()


def first_link(cell):
    return next((link for _text, link in cell if link), None)


def artwork_links(normal_cell, shiny_cell):
    """
    The artwork of columns D (usual colours) and C (shiny colours): one link per letter, such as "fa" for the
    female and the attacking artwork. A piece of several letters gives its link to each of them.
    Returns ({letter: link}, {letter: link}) for the usual and the shiny colours.
    """
    normal, shiny = {}, {}
    for text, link in shiny_cell:
        if link:
            for letter in "".join(text.split()):
                shiny.setdefault(letter, drive_url(link))
    for text, link in normal_cell:
        letters = "".join(text.split())
        # A star in column D marks a shiny artwork kept there (Packdeux).
        target = shiny if "*" in letters else normal
        if link:
            for letter in letters:
                target.setdefault(letter, drive_url(link))
    return normal, shiny


# What the letters of columns C and D stand for, besides "*" (shiny), "a" (attacking), "m" and "f" (sex).
SPECIAL_ARTWORKS = {
    "b": "brillant", "u": "sans masque", "e": "électrifié", "r": "se reposant", "1": "apparence 1", "2": "apparence 2",
    "c": "chargé", "v": "volant", "s": "scanner", "n": "nageant", "t": "totem", "d": "défense", "j": "jaune",
    "p": "pêche", "F": "entièrement chromatique", "C": "Charbambin chromatique", "R": "Rexilius chromatique",
    "T": "Trépa chromatique", "G": "Gardevoir chromatique", "H": "Hexagel chromatique",
    "E": "Zacian chromatique", "B": "Zamazenta chromatique",
}
# The same letter means something else on these rows: (code of the row, letter). None: the letter is not an artwork.
SPECIAL_ARTWORK_ROWS = {
    ("550", "b"): "bleu", ("M875", "b"): "brisé", ("773", "r"): "info", ("783", "r"): "fiche",
    ("1017", "v"): "sans masque", ("964", "v"): "attaquant", ("920H", "d"): "déguisé", ("875", "p"): "percé",
    ("132", "t"): "transformé", ("832+1", "e"): None,
}
# Shown by the button of the attacking artwork, as "a" is.
ATTACK_ARTWORKS = {"attaquant", "chargé", "volant", "scanner", "nageant", "totem", "défense", "pêche"}
# The Pokémon after it was hit by an attack.
HURT_ARTWORKS = {"percé", "brisé"}
METAMORPH_ROW = "132"
# "132+047.2-Métamorph-Parasect…": Métamorph looking like another Pokémon.
METAMORPH_APPEARANCE = re.compile(r"^132\+\d")
ATTACKING_SUFFIX = " attaquant"
# Drive files of special artworks drawn facing the other way from the usual artwork of the Pokémon: the site
# shows them flipped. Métamorph looking like Mega Rayquaza, attacking, and its shiny version.
MIRRORED_ARTWORKS = {"1ghlxT96mPubNz1-9rPpVyMx0ONMVsoAW", "1ZDkdcAH5Er2ejkbaeBfZnnqGztP6zs41"}


def mark_mirrored_artworks(records):
    for record in records:
        for variant in record["images"].get("variants", []):
            files = {drive_url(variant.get("drive")), drive_url(variant.get("shinyDrive"))}
            if any(url and url.endswith(f"id={file_id}") for url in files for file_id in MIRRORED_ARTWORKS):
                variant["mirrored"] = True


def artwork_variants(normal, shiny, source_id):
    """
    Every artwork but the main and the attacking ones: other sex ("m", "f") and special poses, in sheet order.
    A special pose comes with its `label` and, for some, its `kind`: "attack" or "hurt".
    """
    variants = []
    for key in dict.fromkeys(key for key in [*normal, *shiny] if key not in ("*", "a")):
        variant = {"key": key, "drive": normal.get(key), "shinyDrive": shiny.get(key)}
        if key not in ("m", "f"):
            label = SPECIAL_ARTWORK_ROWS.get((source_id, key), SPECIAL_ARTWORKS.get(key))
            if (source_id, key) in SPECIAL_ARTWORK_ROWS and label is None:
                continue
            if label:
                variant["label"] = label
                if label in ATTACK_ARTWORKS:
                    variant["kind"] = "attack"
                elif label in HURT_ARTWORKS:
                    variant["kind"] = "hurt"
        variants.append(variant)
    return variants


def share_mega_gigantamax_artwork(records):
    """A Mega form without artwork of its own uses the one of the Gigantamax form of the same Pokémon, and conversely."""
    by_name = {record["nameFr"]: record for record in records}
    for record in records:
        name = record["nameFr"]
        if name.startswith("Méga-"):
            twin = by_name.get(f"{name[len('Méga-'):]} Gigamax")
        elif name.endswith(" Gigamax"):
            twin = by_name.get(f"Méga-{name[:-len(' Gigamax')]}")
        else:
            continue
        if twin and not record["images"].get("drive") and twin["images"].get("drive"):
            record["images"] = copy.deepcopy(twin["images"])
            if "sources" in twin:
                record["sources"] = copy.deepcopy(twin["sources"])


def read_drive_listing(path):
    """Lines "file id <TAB> file name" of the Drive folder of the artwork, one file per line."""
    files = []
    for line in path.read_text(encoding="utf-8").splitlines():
        file_id, _, name = line.partition("\t")
        if file_id and name:
            files.append((file_id.strip(), name.strip()))
    return files


def metamorph_transformations(listing):
    """
    The artworks of Métamorph looking like another Pokémon: the files "132+<number>-Métamorph-<name> (types).png"
    of the Drive folder, each with its " - shiny" twin. Copies ("… (1).png") are left out.
    "<name> attaquant" is the attacking artwork of the appearance "<name>": it comes right after it, with the key
    of that appearance in `of`, so that the sheet only offers it while that appearance is shown.
    """
    pattern = re.compile(r"^132\+(\d+)\.(\d+)-(?:Métamorph-)?(.+?) \((.*?)\)( - shiny)?\.png$")
    found = {}
    for file_id, name in listing:
        match = pattern.match(name)
        if not match:
            continue
        number, _index, label, _types, is_shiny = match.groups()
        attacking = label.endswith(ATTACKING_SUFFIX)
        if attacking:
            label = label[:-len(ATTACKING_SUFFIX)]
        found.setdefault((number, label), {})[(attacking, bool(is_shiny))] = drive_url(
            f"https://drive.google.com/file/d/{file_id}/view"
        )
    variants = []
    appearances = {}
    for (number, label), files in sorted(found.items(), key=lambda item: (int(item[0][0]), item[0][1])):
        appearances[number] = appearances.get(number, 0) + 1
        key = f"t{number}" + (f"-{appearances[number]}" if appearances[number] > 1 else "")
        usual = {
            "key": key, "drive": files.get((False, False)), "shinyDrive": files.get((False, True)),
            "label": label, "kind": "transformation",
        }
        attack = {
            "key": f"{key}a", "drive": files.get((True, False)), "shinyDrive": files.get((True, True)),
            "label": label + ATTACKING_SUFFIX, "kind": "attack", "of": key,
        }
        has_attack = bool(attack["drive"] or attack["shinyDrive"])
        if usual["drive"] or usual["shinyDrive"]:
            variants.append(usual)
            if has_attack:
                variants.append(attack)
        elif has_attack:
            # No usual artwork of that appearance: the attacking one stands for it in the list.
            variants.append({**usual, "drive": attack["drive"], "shinyDrive": attack["shinyDrive"], "label": attack["label"]})
    return variants


def source_links(cell):
    """
    Where each artwork comes from (column O), as [letter, address] pairs: "n" usual, "*" shiny, "m" male,
    "f" female, "a" attacking… The letter is empty when the cell only holds addresses.
    """
    sources = []
    for text, link in cell:
        label = text.strip()
        if not label:
            continue
        if re.fullmatch(r"https?://\S+", label):
            # A cell edited by hand may keep the link of its former text: the address written is the right one.
            sources.append(["", label])
        elif link and len(label) <= 2:
            sources.append([label, link])
        elif link:
            sources.append(["", link])
        else:
            sources.extend(["", address.rstrip(";,")] for address in re.findall(r"https?://\S+", label))
    unique = []
    for source in sources:
        if source not in unique:
            unique.append(source)
    return unique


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
        # Métamorph looking like another Pokémon is never the artwork of Métamorph itself.
        if METAMORPH_APPEARANCE.match(filename):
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
            form["images"] = {key: None for key in source["images"] if key != "variants"}
            form.pop("sources", None)
            expanded.append(form)
            gigantamax = create_form(source, f"{base_name} Gigamax", types, f"{base_name} Gigamax")
            gigantamax["id"] = f"{source['id']}-{normalized(base_name)}gigamax"
            gigantamax["baseStats"] = None
            gigantamax["alternateBaseStats"] = []
            gigantamax["baseStatsRaw"] = None
            gigantamax["images"] = {key: None for key in source["images"] if key != "variants"}
            gigantamax.pop("sources", None)
            expanded.append(gigantamax)
    expanded = order_sinnoh_species_forms(expanded)
    ids = [record["id"] for record in expanded]
    if len(set(ids)) != len(ids):
        raise ValueError("Des identifiants de Pokédex restent ambigus après l’ajout des formes.")
    return expanded


def main():
    parser = argparse.ArgumentParser(description="Importe le Pokédex du classeur Unean_Pokemon.xlsx.")
    parser.add_argument("--workbook", type=Path, default=DEFAULT_WORKBOOK)
    parser.add_argument(
        "--links", type=Path, required=True,
        help="Export HTML du même classeur (fichier zip, ou page de l'onglet 📕Pokédex) : il garde tous les liens d'une cellule.",
    )
    parser.add_argument(
        "--drive-listing", type=Path,
        help="Liste « identifiant <tab> nom » des fichiers du dossier Drive des illustrations : "
             "sert aux apparences de Métamorph transformé (fichiers 132+…).",
    )
    parser.add_argument("--assets", type=Path, default=DEFAULT_ASSETS)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    if not args.workbook.is_file():
        raise FileNotFoundError(f"Classeur source introuvable : {args.workbook}")

    workbook = load_workbook(args.workbook, data_only=True, read_only=False)
    if "📕Pokédex" not in workbook.sheetnames:
        raise ValueError("Onglet 📕Pokédex introuvable dans le classeur source.")
    sheet = workbook["📕Pokédex"]
    if not args.links.is_file():
        raise FileNotFoundError(f"Export HTML introuvable : {args.links}")
    linked_rows = read_sheet_links(args.links)
    transformations = metamorph_transformations(read_drive_listing(args.drive_listing)) if args.drive_listing else []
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

        if " : " in name_fr or len(name_fr) > 60:
            print(f"Attention, ligne {row_number} : le nom « {name_fr[:60]}… » ressemble à une liste d'habitats "
                  "(texte de la colonne M collé dans la colonne E ?).", file=sys.stderr)
        name_en = clean(sheet.cell(row_number, 6).value)
        source_id = stringify_id(sheet.cell(row_number, 1).value)
        # "S66": the workbook writes the Pokémon of Sinnoh with an S, which the identifier keeps once.
        sinnoh_id = re.match(r"S(?=[\dMG])", source_id or "") is not None
        category = "sinnoh" if sinnoh_id or "sinnoh" in (name_fr + " " + (name_en or "")).lower() else "uneon"
        if category == "sinnoh":
            name_fr = re.sub(r"(?i)\s+de Sinnoh$", "", name_fr).strip()
            name_en = re.sub(r"(?i)\s+\(Sinnoh\)$", "", name_en or "").strip() or None
        types = [clean(sheet.cell(row_number, column).value) for column in (7, 8)]
        types = [value for value in types if value]
        ability, starter_ability = split_abilities(clean(sheet.cell(row_number, 9).value))
        stat_variants, stats_raw = parse_stats(sheet.cell(row_number, 14).value)
        source_number = sheet.cell(row_number, 2).value
        # Columns C, D, E and O of the HTML export (the bar of the frozen columns is skipped).
        linked_cells = linked_rows.get(row_number, [])
        linked_cells = linked_cells + [[] for _ in range(15 - len(linked_cells))]
        if cell_text(linked_cells[4]) != clean(sheet.cell(row_number, 5).value):
            raise ValueError(
                f"Ligne {row_number} : les deux exports ne correspondent pas "
                f"({cell_text(linked_cells[4])!r} et {sheet.cell(row_number, 5).value!r}). Les télécharger en même temps."
            )
        normal_links, shiny_links = artwork_links(linked_cells[3], linked_cells[2])
        variants = artwork_variants(normal_links, shiny_links, source_id)
        if source_id == METAMORPH_ROW and transformations:
            variants = [variant for variant in variants if variant["key"] != "t"] + transformations
        sources = source_links(linked_cells[14])
        image_search_name = (
            "Giratina-Éthernatos forme originelle"
            if normalized(name_fr) == "giratinaethernatosoriginel"
            else name_fr
        )
        image_name = local_image_name(source_number, image_search_name, files)
        if image_name:
            local_image_count += 1

        record = {
            "id": source_id if sinnoh_id else ("S" if category == "sinnoh" else "U") + source_id,
            "sourceId": source_id,
            "category": category,
            "nameFr": name_fr,
            "nameEn": name_en,
            "types": types,
            "ability": ability,
            "starterAbility": starter_ability,
            "evolution": fixed_text(sheet.cell(row_number, 10).value) or MISSING_EVOLUTIONS.get(source_id),
            "movement": fixed_text(sheet.cell(row_number, 11).value),
            "description": fixed_text(sheet.cell(row_number, 12).value),
            "habitat": clean(sheet.cell(row_number, 13).value),
            "baseStats": stat_variants[0] if stat_variants else None,
            "alternateBaseStats": stat_variants[1:] if len(stat_variants) > 1 else [],
            "baseStatsRaw": stats_raw if stats_raw and not stat_variants else None,
            "images": {
                "localFile": image_name,
                "shinyLocalFile": local_image_name(source_number, image_search_name, files, "shiny"),
                "alternateLocalFile": local_image_name(source_number, image_search_name, files, "attacking"),
                "shinyAlternateLocalFile": local_image_name(source_number, image_search_name, files, "shiny_attacking"),
                "drive": drive_url(first_link(linked_cells[4])),
                "shinyDrive": shiny_links.get("*"),
                "alternateDrive": normal_links.get("a"),
                "shinyAlternateDrive": shiny_links.get("a"),
            },
            "sourceRow": row_number,
        }
        if variants:
            record["images"]["variants"] = variants
        if sources:
            record["sources"] = sources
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
    share_mega_gigantamax_artwork(records)
    mark_mirrored_artworks(records)
    infer_form_english_names(records)
    add_habitat_encounters(records, workbook)
    add_site_habitats(records, Path(__file__).resolve().parent.parent / "src" / "data" / "habitatAdditions.json")
    phobias_path = Path(__file__).resolve().parent.parent / "src" / "data" / "phobias.json"
    phobias = json.loads(phobias_path.read_text(encoding="utf-8"))["pokemon"] if phobias_path.exists() else {}
    for record in records:
        record["phobias"] = phobias.get(record["id"], [])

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
