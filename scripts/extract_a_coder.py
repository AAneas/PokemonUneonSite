"""Extrait d'a_coder.pdf les listes de l'annexe G de DOCUMENT_CODAGE.md, une fois pour toutes.

Chaque liste devient un fichier de src/data, à relire une fois : il fait ensuite foi et le PDF n'est plus relu.

    starters.json      Pokémon de départ, avec leurs types de Uneon
    zones.json         zones et identifiants (V1 à V10, R1 à R9, D1 à D3, S, MD)
    ground-items.json  objets au sol qui sont des Pokémon
    recipes.json       recettes de l'atelier
    mining.json        raretés du minage
    tera-badges.json   badges et types de Téracristallisation
    team-loans.json    Pokémon empruntables par rang de la Team des Teams
    hameau-zones.json  zones thématiques du Hameau de lait
    ghost-ship.json    trésors du Bateau fantôme

Chaque Pokémon cité est relié à son identifiant du Pokédex (src/data/pokedex.json pour Uneon et Sinnoh,
src/data/officiels.json pour les jeux officiels) : d'abord par son numéro national et ses types, puis par son
nom. Ce qui n'a pas pu être relié, ou l'a été en corrigeant le texte, est écrit dans le rapport
(scripts/extract_a_coder.rapport.md) pour être corrigé à la main dans les fichiers JSON.

Le texte du PDF est lu avec pypdf (pip install pypdf), ou donné déjà extrait avec --text :

    python -I -X utf8 scripts/extract_a_coder.py --pdf a_coder.pdf
    python -I -X utf8 scripts/extract_a_coder.py --text a_coder.txt --output <dossier>
"""
import argparse
import difflib
import json
import re
import sys
import unicodedata
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DATA = PROJECT_ROOT / "src" / "data"

TYPE_NAMES = ["Normal", "Feu", "Eau", "Plante", "Électrique", "Glace", "Combat", "Poison", "Sol", "Vol", "Psy",
              "Insecte", "Roche", "Spectre", "Dragon", "Ténèbres", "Acier", "Fée"]

# Corrections validées le 25/12/2026 (DOCUMENT_CODAGE.md, S52), puis fautes de frappe sans ambiguïté.
CORRECTIONS = {
    "Rongoumard": "Rongourmand",
    "Parasecf": "Parasect",
    "Héricendre mâale": "Héricendre mâle",
    "Cabriolaine mâe": "Cabriolaine mâle",
    "Voltorb": "Voltorbe",
    "Caractroc": "Caratroc",
    "Bamdim": "Bamdaim",
    "Frisonnille": "Frissonille",
    "Marumarond": "Darumarond",
    "Zizagton": "Zigzaton",
    "Cryptero": "Cryptéro",
}

# Slips of the PDF that change how a list is cut, put right before it is read.
TEXT_FIXES = [
    ("Âmetrappeur Âmetrompeur", "Âmetrappeur, Âmetrompeur"),
    ("Noadkoko et Uneon et Napalmier", "Noadkoko de Uneon et Napalmier"),
    ("Sapereau de Uneon pour pas Prine ou Citrus", "Sapereau de Uneon {sauf Baie Prine et Baie Sitrus}"),
]

# Zone emojis as the site writes them: the PDF keeps some of them as unreadable characters.
ZONE_EMOJIS = {
    "Bourg Saint Fines-Herbes": "🌿", "Plaine Conscience": "⛺️", "Coin Plante-au-feu": "🏕️", "Forêt Alizé": "🌲",
    "Regroupement Chantier": "👷🏼‍♂️", "Mine de rien": "⛏️", "Métropole Igone": "🏙️", "Ligne Ifuge": "🚂",
    "Volcan Fer": "🌋", "Côte Eau": "🌊", "Canal Terre": "🌅", "Épave Enture": "🚢", "Val Sahérienne": "🐉",
    "Désert aux ions": "🏜️", "Bourgade Âge-Lointain": "🧚🏻‍♀️", "Marais Veur": "🌸", "Cité Les Viseurs": "🌃",
    "Pente Nue": "🏔️", "Commune Hiver": "☃️", "Mont Struosité": "🗻", "Cimetière Rance": "🪦",
    "Hameau Diable": "👺", "Sinnoh": "🔴", "Monde distorsion": "🌀",
}
ZONE_KINDS = {"V": "ville", "R": "route", "D": "détour", "S": "Sinnoh", "MD": "Monde distorsion"}


def fold(text):
    """Lower case, without accents nor doubled spaces: what two spellings of a name share."""
    text = unicodedata.normalize("NFD", text.replace("’", "'").replace("œ", "oe"))
    text = "".join(char for char in text if not unicodedata.combining(char))
    return re.sub(r"\s+", " ", text).strip().lower()


FOLDED_TYPES = {fold(name): name for name in TYPE_NAMES}


def type_of(word):
    """The type a word names, typing mistakes included ("ténèbes", "spectres"); None for another word."""
    key = fold(word)
    if key in FOLDED_TYPES:
        return FOLDED_TYPES[key]
    if key.endswith("s") and key[:-1] in FOLDED_TYPES:
        return FOLDED_TYPES[key[:-1]]
    close = difflib.get_close_matches(key, list(FOLDED_TYPES), 1, 0.84) if len(key) > 4 else []
    return FOLDED_TYPES[close[0]] if close else None


def parse_types(text):
    """["Eau", "Ténèbres"] for "eau/ténèbres"; None when the text is not a list of types."""
    words = [word.strip() for word in text.split("/")]
    types = [type_of(word) for word in words if word]
    return types if types and all(types) and len(types) == len(words) and len(types) <= 2 else None


def clean_text(raw):
    """The text of the PDF on one line: page marks, private-use characters and line breaks removed."""
    lines = [line for line in raw.splitlines() if not line.startswith("=== PAGE")]
    text = " ".join(lines).replace("’", "'").replace("“", '"').replace("”", '"')
    text = "".join(char for char in text if unicodedata.category(char) not in ("Co", "Cn"))
    text = re.sub(r"\s+", " ", text)
    for wrong, right in TEXT_FIXES:
        text = text.replace(wrong, right)
    return text


def between(text, start, end, after=0):
    """The text between two marks, from the first `start` found after position `after`."""
    begin = text.index(start, after) + len(start)
    return text[begin:text.index(end, begin)].strip()


# ---------------------------------------------------------------------------------------------------------
# The Pokédex, to link names with identifiers.

class Pokedex:
    def __init__(self):
        self.workbook = json.loads((DATA / "pokedex.json").read_text(encoding="utf-8"))
        self.officials = json.loads((DATA / "officiels.json").read_text(encoding="utf-8"))
        self.by_number = {}
        for entry in self.workbook:
            match = re.match(r"^[US](\d+)(.*)$", entry["id"])
            if match:
                entry["_national"], entry["_suffix"] = int(match.group(1)), match.group(2)
                self.by_number.setdefault(int(match.group(1)), []).append(entry)
        self.workbook_names = {}
        for entry in self.workbook:
            self.workbook_names.setdefault(fold(entry["nameFr"]), []).append(entry)
        self.official_names = {}
        for entry in self.officials:
            self.official_names.setdefault(fold(entry["nameFr"]), []).append(entry)

    @staticmethod
    def same_types(entry, types):
        return [fold(name) for name in entry["types"]] == [fold(name) for name in types]

    @staticmethod
    def same_type_set(entry, types):
        return sorted(fold(name) for name in entry["types"]) == sorted(fold(name) for name in types)

    def numbered(self, numbers, label, types, category):
        """Workbook entries that bear one of the numbers and the types, the closest name first."""
        found = []
        for number, modifier in numbers:
            for entry in self.by_number.get(number, []):
                if entry["category"] != category:
                    continue
                if modifier and not entry["_suffix"].startswith(modifier):
                    continue
                found.append(entry)
        return self.closest(found, label, types)

    def closest(self, entries, label, types):
        """Among entries, those with these types (in order, else in any order) whose name is nearest the label."""
        if types:
            exact = [entry for entry in entries if self.same_types(entry, types)]
            entries = exact or [entry for entry in entries if self.same_type_set(entry, types)]
        if len(entries) <= 1:
            return entries
        key = fold(label)

        def rank(entry):
            name = fold(entry["nameFr"])
            return name_score(key, name), round(difflib.SequenceMatcher(None, key, name).ratio(), 2)

        best = max(rank(entry) for entry in entries)
        return [entry for entry in entries if rank(entry) == best]

    def named(self, label, types, category):
        """Workbook entries of a category whose name is the label, or begins with it, with these types."""
        key = fold(label)
        pool = [entry for entry in self.workbook if entry["category"] == category]
        found = [entry for entry in pool if fold(entry["nameFr"]) == key]
        if not found:
            species = key.split(" ")[0]
            found = [entry for entry in pool if fold(entry["nameFr"]).split(" ")[0] == species]
        return self.closest(found, label, types)

    def official(self, label):
        return self.official_names.get(fold(label), [])


QUALIFIER_SYNONYMS = {"males": "male", "femelles": "femelle", "nuit": "de nuit", "jour": "de jour",
                      "ressuscite": "ressucite", "formes": "forme"}


def related(label, entry):
    """True when an entry of the Pokédex may bear this label: same species, typing mistakes aside."""
    species, name = fold(species_of(label)), fold(entry["nameFr"])
    if species in name:
        return True
    return difflib.SequenceMatcher(None, species, fold(species_of(entry["nameFr"]))).ratio() >= 0.75


def name_tokens(folded):
    words = [QUALIFIER_SYNONYMS.get(word, word) for word in re.split(r"[ ,()]+", folded) if word]
    return [part for word in words for part in word.split(" ")]


def name_score(label, name):
    """How much a name of the Pokédex looks like a label of the PDF: shared words, minus the words it adds."""
    if label == name:
        return 100
    wanted, given = name_tokens(label), name_tokens(name)
    shared = sum(1 for word in wanted if word in given)
    return shared * 3 - sum(1 for word in given if word not in wanted) - sum(1 for word in wanted if word not in given)


# ---------------------------------------------------------------------------------------------------------
# "052-Miaouss mâle (normal/combat) et femelle (psy/ténèbres), 054-Psykokwak (eau/normal)…"

MARK = re.compile(r"(?<![\w+\-])(\d{3,4}\*?(?:[-+]\d)?(?:,\s?\d{3,4}\*?(?:[-+]\d)?)*)-(?=[^\W\d])")
# Words that begin what distinguishes a form, after the name of its species.
QUALIFIER_STARTS = {"male", "males", "femelle", "femelles", "de", "forme", "formes", "yin", "yang", "braves",
                    "laches", "mal", "bien", "terrestre", "brise", "apres", "nuit", "jour", "cape", "heros",
                    "ninja", "robot", "fantome", "tentative", "cauchemard", "printemps/ete", "automne", "hiver",
                    "nord", "sud"}


def split_numbers(text):
    numbers = []
    for part in text.split(","):
        match = re.match(r"^(\d+)\*?([-+]\d)?$", part.strip())
        numbers.append((int(match.group(1)), match.group(2) or ""))
    return numbers


def species_of(label):
    """The name of the species in a label: its words before the first one that describes a form."""
    words = label.split(" ")
    for index, word in enumerate(words):
        if index and (fold(word) in QUALIFIER_STARTS or word[:1].islower() or word.startswith("(")):
            return " ".join(words[:index])
    return label


def is_qualifier(label):
    """True for what only tells a form apart ("femelle", "de nuit", "Yang"), not a new species."""
    first = label.split(" ")[0]
    return fold(first) in QUALIFIER_STARTS or first[:1].islower()


def parse_entry(numbers_text, body, default_uneon):
    """The forms of one numbered entry: [{label, types, uneon, note}], each with what the PDF wrote."""
    body = body.strip().rstrip(",").strip()
    # A closing parenthesis left by an enclosing one: "(132-Métamorph pas de Uneon (normal))".
    while body.count(")") > body.count("("):
        body = body[:body.rindex(")")] + body[body.rindex(")") + 1:]
    forms = []
    pending = []  # labels waiting for their types
    last_species = None
    last_group = []  # the species of the labels that last received their types
    optional = set()  # labels made for every species of a group: dropped when the Pokédex has no such form
    position = 0
    for match in re.finditer(r"\(([^()]*)\)", body):
        before, inside = body[position:match.start()], match.group(1).strip()
        position = match.end()
        for label in split_labels(before):
            if is_qualifier(label) and last_species:
                # "… formes Nord (eau/dragon) et Sud (eau/plante)": for every species of the group before.
                targets = last_group if last_group and not pending else [last_species]
                pending.extend(f"{species} {label}" for species in targets)
                optional.update(f"{species} {label}" for species in targets if species != last_species)
            else:
                last_species = species_of(strip_uneon(label)[0])
                pending.append(label)
        if pending:
            last_group = list(dict.fromkeys(species_of(strip_uneon(label)[0]) for label in pending))
        types = parse_types(inside)
        if types:
            for label in pending:
                forms.append(make_form(label, types, default_uneon))
            pending = []
            continue
        # "(mâle glace/combat, femelle glace/fée)", "(hiver/automne insecte/glace, printemps/été insecte/fée)".
        variants = []
        for part in inside.split(","):
            words = part.strip().split(" ")
            part_types = parse_types(words[-1]) if words else None
            if part_types and len(words) > 1:
                variants.append((" ".join(words[:-1]), part_types))
        if variants and len(variants) == len(inside.split(",")) and pending:
            for label in pending:
                for qualifier, part_types in variants:
                    forms.append(make_form(f"{label} {qualifier}", part_types, default_uneon))
            pending = []
        elif pending:
            # A remark about the form: "(bien ressuscité)".
            pending[-1] = f"{pending[-1]} ({inside})"
        elif forms:
            forms[-1]["note"] = inside
    rest = body[position:].strip(" ,")
    for label in split_labels(rest):
        if is_qualifier(label) and forms:
            forms[-1]["note"] = (forms[-1].get("note", "") + " " + label).strip()
        else:
            pending.append(label)
    for label in pending:
        forms.append(make_form(label, None, default_uneon))
    numbers = split_numbers(numbers_text)
    for form in forms:
        form["numbers"] = numbers
        form["optional"] = any(fold(form["label"]) == fold(strip_uneon(label)[0]) for label in optional)
    # The group says once that its Pokémon are of Uneon: "Chenipan et Chrysacier de Uneon".
    if any(form["uneon"] for form in forms) and not default_uneon:
        for form in forms:
            form["uneon"] = form["uneon"] or not form["foreign"]
    return forms


def split_labels(text):
    """"Chenipan et Chrysacier de Uneon" → the two names; connecting words and commas are dropped."""
    text = text.strip(" ,")
    if not text:
        return []
    parts = re.split(r"\s*,\s*|\s+et\s+|\s+ou\s+", text)
    labels = []
    for part in parts:
        part = re.sub(r"^(et|ou)\s+", "", part.strip())
        # "561-Cryplume, une pré-évolution de Cryptero": a remark, not a name.
        if part and fold(part) not in ("et", "ou") and not part.startswith("une "):
            labels.append(part)
    return labels


def strip_uneon(label):
    """("Tarsal Yin", True, False) for "Tarsal de Uneon Yin"; the last flag is for "pas de Uneon"."""
    if re.search(r"\bpas de Uneon\b", label):
        return re.sub(r"\s*\bpas de Uneon\b", "", label).strip(), False, True
    if re.search(r"\bde Uneon\b", label):
        return re.sub(r"\s*\bde Uneon\b", "", label).strip(), True, False
    return label, False, False


def make_form(label, types, default_uneon):
    name, uneon, foreign = strip_uneon(re.sub(r"\s+", " ", label).strip())
    form = {"label": name, "types": types, "uneon": (uneon or default_uneon) and not foreign, "foreign": foreign}
    # A remark kept with the form: "Ptéra (bien ressuscité)".
    remark = re.search(r"\s*\(([^()]*)\)", name)
    if remark:
        form["label"], form["note"] = name.replace(remark.group(0), "").strip(), remark.group(1)
    return form


def parse_numbered_list(text, default_uneon):
    """Every form of a list of numbered entries, in the order of the PDF."""
    marks = list(MARK.finditer(text))
    forms = []
    for index, mark in enumerate(marks):
        end = marks[index + 1].start() if index + 1 < len(marks) else len(text)
        body = text[mark.end():end]
        body = re.sub(r"[\s(]+$", "", body)  # the "(" that opens the next entry: "(132-Métamorph…"
        entry_forms = parse_entry(mark.group(1), body, default_uneon)
        source = (mark.group(0) + body).strip().rstrip(",").strip()
        for form in entry_forms:
            form["text"] = source
        forms.extend(entry_forms)
    return forms


def link_form(pokedex, form, report, where):
    """Adds to a form the identifier and the name of its Pokémon in the Pokédex, or says why not."""
    label = CORRECTIONS.get(form["label"], form["label"])
    for wrong, right in CORRECTIONS.items():
        label = re.sub(rf"\b{re.escape(wrong)}\b", right, label)
    if label != form["label"]:
        report.corrected.append(f"{where} : « {form['label']} » lu « {label} »")
    types = form["types"]
    category = "sinnoh" if re.search(r"\bde Sinnoh\b", label) else "uneon"
    name = re.sub(r"\s*\bde Sinnoh\b", "", label)

    def search(wanted_types):
        """By number and types first, then by name; never a Pokémon whose name is another one."""
        by_number = pokedex.numbered(form["numbers"], name, wanted_types, category) if form["numbers"] else []
        return [entry for entry in by_number if related(name, entry)] \
            or [entry for entry in pokedex.named(name, wanted_types, category) if related(name, entry)]

    def relaxed():
        """The same Pokémon with other types than the PDF gives: kept, and told."""
        entries = search(None)
        if len(entries) == 1 and types:
            report.types.append(f"{where} : {form['text']} → {entries[0]['id']} {entries[0]['nameFr']} "
                                f"a pour types {'/'.join(entries[0]['types'])} dans le Pokédex")
        return entries

    if form["optional"]:
        found = search(types)
        if not found:
            return None
    elif form["foreign"]:
        found = pokedex.official(label)
    elif form["uneon"]:
        found = search(types) or relaxed()
    else:
        # Without "de Uneon": a Pokémon of Uneon when its number and types say so ("Agrenon", "Hélionceau"),
        # otherwise the official one of that name.
        found = (search(types) if types else []) or pokedex.official(label) or relaxed()
    result = {"name": label, "types": types or [], "ids": [entry["id"] for entry in found]}
    if len(found) == 1:
        result["pokedexName"] = found[0]["nameFr"]
    if form.get("note"):
        result["note"] = form["note"]
    if not found:
        report.missing.append(f"{where} : « {label} »{' (' + '/'.join(types) + ')' if types else ''} — {form['text']}")
    elif len(found) > 1:
        names = ", ".join(f"{entry['id']} {entry['nameFr']}" for entry in found)
        report.ambiguous.append(f"{where} : « {label} » peut être {names}")
    return result


# ---------------------------------------------------------------------------------------------------------
# Names without number: "Limonde de Uneon", "Ossatueur d'Alola", "Tic de Uneon non chromatique".

CONDITIONS = [r"non chromatique", r"pas chromatique", r"chromatique", r"sous la grêle", r"gelé"]


def link_name(pokedex, text, report, where):
    """{name, ids, condition?} for a Pokémon named in a sentence, linked as link_form does."""
    label = re.sub(r"\s+", " ", text).strip()
    condition = None
    braces = re.search(r"\s*\{(.*?)\}", label)
    if braces:
        condition, label = braces.group(1), label.replace(braces.group(0), "")
    for pattern in CONDITIONS:
        match = re.search(rf"\s+{pattern}$", label)
        if match and not condition:
            condition, label = match.group(0).strip(), label[:match.start()]
            break
    corrected = label
    for wrong, right in CORRECTIONS.items():
        corrected = re.sub(rf"\b{re.escape(wrong)}\b", right, corrected)
    if corrected != label:
        report.corrected.append(f"{where} : « {label} » lu « {corrected} »")
    name, uneon, _ = strip_uneon(corrected)
    if uneon:
        found = pokedex.named(name, None, "uneon")
        key = fold(name)
        exact = [entry for entry in found if fold(entry["nameFr"]) == key]
        # "Barpaud de Uneon" stands for both its forms; "Medhyèna mâle de Uneon" for the one named.
        found = exact or [entry for entry in found if all(word in name_tokens(fold(entry["nameFr"])) for word in name_tokens(key))]
    elif re.search(r"\bde Sinnoh\b", name):
        found = pokedex.named(re.sub(r"\s*\bde Sinnoh\b", "", name), None, "sinnoh")
    else:
        found = pokedex.official(name)
        if not found:
            close = difflib.get_close_matches(fold(name), list(pokedex.official_names), 1, 0.88)
            if close:
                found = pokedex.official_names[close[0]]
                report.corrected.append(f"{where} : « {name} » lu « {found[0]['nameFr']} »")
        if not found:
            # A species that only Uneon has: "Comèterreur", "Rongourmand".
            found = [entry for entry in pokedex.named(name, None, "uneon") if fold(entry["nameFr"]).startswith(fold(name))]
    if not found and species_of(name) != name:
        # What follows the species tells which ones: "Medhyèna mâle", "Cheniti cape Plante".
        species = species_of(name)
        found = pokedex.named(species, None, "uneon") if uneon else pokedex.official(species)
        if uneon:
            found = [entry for entry in found if fold(entry["nameFr"]) == fold(species)]
        if found:
            rest = name[len(species):].strip()
            condition = f"{rest}, {condition}" if condition else rest
    result = {"name": corrected, "ids": [entry["id"] for entry in found]}
    if condition:
        result["condition"] = condition
    if not found:
        report.missing.append(f"{where} : « {corrected} »")
    return result


# ---------------------------------------------------------------------------------------------------------
# The lists.

def extract_zones(text):
    names = between(text, "- S : Zones parmi", "- T : ID associé parmi")
    ids = between(text, "- T : ID associé parmi", "(R signifie")
    zones = []
    names = [re.sub(r"^[^\wÉÂ]+", "", name).strip() for name in names.split(",")]
    for identifier, name in zip([part.strip() for part in ids.split(",")], names, strict=True):
        name = "Monde distorsion" if fold(name) == "monde distorsion" else name
        kind = ZONE_KINDS.get(identifier) or ZONE_KINDS[identifier[0]]
        zones.append({"id": identifier, "name": name, "emoji": ZONE_EMOJIS.get(name, ""), "kind": kind})
    return zones


def extract_starters(text, pokedex, report):
    section = between(text, "(via le Pokédex du smartphone parmi", ", un jet de dé unique")
    forms = parse_numbered_list(section, default_uneon=True)
    linked = [(link_form(pokedex, form, report, "Pokémon de départ"), form) for form in forms]
    return [result | {"text": form["text"]} for result, form in linked if result]


def extract_idea_starters(path, pokedex):
    """The same list as Pokemon_idees.txt writes it, under "Starters possibles :": compared with the one of the PDF."""
    lines = path.read_text(encoding="utf-8").splitlines()
    start = next((index for index, line in enumerate(lines) if line.strip().startswith("Starters possibles")), None)
    if start is None:
        return None
    section = next((line for line in lines[start + 1:start + 6] if MARK.search(line)), "")
    report = Report()
    forms = parse_numbered_list(clean_text(section), default_uneon=True)
    linked = [(link_form(pokedex, form, report, "Pokemon_idees.txt"), form) for form in forms]
    return [result | {"text": form["text"]} for result, form in linked if result], report


def compare_starters(pdf, ideas, ideas_report):
    """What differs between the two lists of starters, for the report: nothing is merged before it was read."""
    def key(entry):
        return tuple(entry["ids"]) or (fold(entry["name"]),)

    def shown(entry):
        ids = ", ".join(entry["ids"]) or "sans identifiant"
        return f"{entry['name']} ({'/'.join(entry['types']) or 'sans type'}) [{ids}]"

    from_pdf = {key(entry): entry for entry in pdf}
    from_ideas = {key(entry): entry for entry in ideas}
    only_pdf = [entry for where, entry in from_pdf.items() if where not in from_ideas]
    only_ideas = [entry for where, entry in from_ideas.items() if where not in from_pdf]
    other_types = [(from_pdf[where], from_ideas[where]) for where in from_pdf
                   if where in from_ideas and from_pdf[where]["types"] != from_ideas[where]["types"]]
    lines = ["", "## Pokémon de départ : différences avec Pokemon_idees.txt", "",
             "`starters.json` ne contient que la liste d'`a_coder.pdf` : rien n'est fusionné avant relecture.", "",
             f"- `a_coder.pdf` : {len(pdf)} formes ; `Pokemon_idees.txt` (« Starters possibles ») : {len(ideas)} formes ; "
             f"{len(from_pdf) - len(only_pdf)} formes communes.",
             "", f"### Dans a_coder.pdf seulement ({len(only_pdf)})", ""]
    lines += [f"- {shown(entry)}" for entry in only_pdf] or ["Aucune."]
    lines += ["", f"### Dans Pokemon_idees.txt seulement ({len(only_ideas)})", ""]
    lines += [f"- {shown(entry)}" for entry in only_ideas] or ["Aucune."]
    lines += ["", f"### Même Pokémon, types différents d'une liste à l'autre ({len(other_types)})", ""]
    lines += [f"- {shown(first)} dans a_coder.pdf ; {'/'.join(second['types']) or 'sans type'} dans Pokemon_idees.txt"
              for first, second in other_types] or ["Aucun."]
    for title, items in (("Noms de Pokemon_idees.txt introuvables dans le Pokédex", ideas_report.missing),
                         ("Noms de Pokemon_idees.txt qui désignent plusieurs Pokémon", ideas_report.ambiguous)):
        lines += ["", f"### {title} ({len(items)})", ""]
        lines += [f"- {item}" for item in items] or ["Aucun."]
    return lines


def extract_ground_items(text, pokedex, report):
    section = between(text, "potentiellement des Pokémon (", ") selon s'ils sont")
    items = []
    for part in re.split(r",\s*", section):
        match = re.match(r"^(.*?)\s+[=:]\s+(.*)$", part)
        if match:
            items.append({"item": match.group(1).strip(), "names": match.group(2)})
        elif items:
            # A comma where "ou" was meant: "Chétiflor ou Boustiflor, Marcacrin de Uneon ou…".
            items[-1]["names"] += " ou " + part
    result = []
    for item in items:
        pokemon = [link_name(pokedex, name, report, f"Objets au sol, {item['item']}")
                   for name in re.split(r"\s+ou\s+", item["names"]) if name.strip()]
        result.append({"item": item["item"], "pokemon": pokemon})
    return result


def extract_recipes(text):
    section = between(text, "(objets de soin, de capture, etc).", "- Minage")
    recipes = []
    for match in re.finditer(r"Pour (.+?) : (.+?)(?=\s*Pour [A-ZÉ]|$)", section):
        result, body = match.group(1).strip(), match.group(2).strip()
        notes = []
        for remark in list(re.finditer(r"\s*\((.*?)\)", result)) + list(re.finditer(r"\s*\((.*?)\)", body)):
            notes.append(remark.group(1).strip())
            body, result = body.replace(remark.group(0), "").strip(), result.replace(remark.group(0), "").strip()
        note = " ; ".join(notes) or None
        options = []
        for option in re.split(r",?\s+ou\s+", body.rstrip(". ")):
            ingredients = []
            for ingredient in option.split("+"):
                quantity = re.match(r"^\s*(\d+)\s+(.*)$", ingredient)
                ingredients.append({"item": (quantity.group(2) if quantity else ingredient).strip(),
                                    "quantity": int(quantity.group(1)) if quantity else 1})
            options.append(ingredients)
        recipe = {"result": result, "options": options}
        if note:
            recipe["note"] = note
        recipes.append(recipe)
    return recipes


def extract_mining(text):
    section = between(text, "ordre de rareté global :", "- Téracristallisation")

    def listed(start, end):
        return [name.strip() for name in re.split(r",\s*|\s+ou\s+", between(section, start, end)) if name.strip()]

    return {
        "roll": "d100",
        "tiers": [
            {"from": 1, "to": 1, "kind": "Pokémon", "items": ["Porygon", "Porygon2"], "note": "marqués * dans le PDF"},
            {"from": 9, "to": 10, "kind": "Objet pour faire évoluer Charbambin",
             "items": listed("Charbambin : ", " 11-20")},
            {"from": 11, "to": 20, "kind": "Fossile", "items": listed("Fossile (", ") que l'on"),
             "note": "Revitalisé au laboratoire du musée en une demi-journée : Pokémon de Uneon à la Mine de Rien, "
                     "officiel dans une mine de Sinnoh ; petite chance d'être mal ressuscité ; Tyranocif de Uneon "
                     "peut y être ressuscité."},
            {"from": 21, "to": 50, "kind": "Pierre évolutive", "items": listed("Pierre évolutive (", ") 91-100")},
            {"from": 51, "to": 60, "kind": "Trésor", "items": ["Morceau de Comète"]},
            {"from": 61, "to": 70, "kind": "Trésor", "items": ["Maxi Pépite"]},
            {"from": 71, "to": 80, "kind": "Trésor", "items": ["Pépite"]},
            {"from": 81, "to": 90, "kind": "Trésor", "items": ["Morceau d'Étoile"]},
            {"from": 91, "to": 100, "kind": "Trésor", "items": ["Os Rare"]},
        ],
        "lost": "Poussière d'Étoile",
    }


def extract_tera_badges(text):
    section = between(text, "Types selon le badge :", "- Braquage")
    badges = []
    for part in section.split(","):
        badge, types = part.split("=")
        badges.append({"badge": badge.strip(), "types": [type_of(name.strip()) for name in types.split(" ou ")]})
    # Le badge Draconique donne le type Dragon, comme son illustration (décision de l'utilisateur du 27/12/2026) ; le
    # document écrit Vol.
    for badge in badges:
        if badge["badge"] == "Draconique":
            badge["types"] = ["Dragon"]
    return badges


def extract_team_loans(text, pokedex, report):
    section = text[text.index("-Empruntable Nv 1 :"):text.index("- Pokéathlon :")]
    parts = re.split(r"-(Empruntable Nv (?:\d|Max)|Spécifique à un scénario) :", section)
    ranks = []
    for title, body in zip(parts[1::2], parts[2::2]):
        rank = title.replace("Empruntable Nv ", "") if title.startswith("Empruntable") else "scénario"
        forms = parse_numbered_list(body, default_uneon=False)
        ranks.append({"rank": rank, "pokemon": [result for form in forms if (result := link_form(pokedex, form, report, f"Emprunts, rang {rank}"))]})
    return ranks


def extract_hameau_zones(text, pokedex, report):
    section = text[text.index("-N'importe quelle zone :"):text.index("- Plongée pour trésors")]
    titles = r"N'importe quelle zone|De jour|De nuit|Si on a construit toutes les zones|Zone [^:]+?"
    parts = re.split(rf"(?:^|\s)-({titles}) :", section)
    zones = []
    for title, body in zip(parts[1::2], parts[2::2]):
        zone = {"zone": title.strip()}
        match = re.match(r"^Zone (\S+), (.+)$", title.strip())
        if match:
            zone.update({"type": type_of(match.group(1)), "place": match.group(2)})
        if body.strip().startswith("Dans l'eau :"):
            zone["method"] = "Dans l'eau"
            body = body.strip()[len("Dans l'eau :"):]
        forms = parse_numbered_list(body, default_uneon=False)
        zone["pokemon"] = [result for form in forms if (result := link_form(pokedex, form, report, f"Hameau de lait, {title.strip()}"))]
        zones.append(zone)
    return zones


def extract_ghost_ship(text):
    start = text.index("Bâteau fantôme : depuis")
    section = between(text, "générés aléatoirement parmi", " avec leur niveau de rareté", start)
    return {
        "treasures": [name.strip() for name in section.split(",")],
        "rarity": "Proportionnelle au prix, sauf les étoiles, comètes et leurres, plus rares que leur prix ne le dit.",
    }


# ---------------------------------------------------------------------------------------------------------

def dump(value, depth=0):
    """JSON with one line for each object that holds no other object: one Pokémon, one zone, one recipe step."""
    pad = " " * depth

    def nested(item):
        return isinstance(item, dict) or (isinstance(item, list) and any(isinstance(part, (dict, list)) for part in item))

    if isinstance(value, dict) and any(nested(item) for item in value.values()):
        lines = [f"{pad} {json.dumps(key, ensure_ascii=False)}: {dump(item, depth + 1)}" for key, item in value.items()]
        return "{\n" + ",\n".join(lines) + f"\n{pad}}}"
    if isinstance(value, list) and any(isinstance(item, (dict, list)) for item in value):
        return "[\n" + ",\n".join(f"{pad} {dump(item, depth + 1)}" for item in value) + f"\n{pad}]"
    return json.dumps(value, ensure_ascii=False)


class Report:
    def __init__(self):
        self.missing, self.ambiguous, self.corrected, self.types = [], [], [], []

    def text(self, counts, extra=()):
        lines = ["# Extraction des listes d'a_coder.pdf", "",
                 "Écrit par `scripts/extract_a_coder.py`. À relire une fois ; ensuite les fichiers JSON font foi.", "",
                 "## Ce qui a été extrait", ""]
        lines += [f"- `{name}` : {count}" for name, count in counts.items()]
        for title, items in (("Noms introuvables dans le Pokédex", self.missing),
                             ("Noms qui désignent plusieurs Pokémon", self.ambiguous),
                             ("Types différents de ceux du Pokédex", self.types),
                             ("Fautes de frappe corrigées", sorted(set(self.corrected)))):
            lines += ["", f"## {title} ({len(items)})", ""]
            lines += [f"- {item}" for item in items] or ["Aucun."]
        lines += list(extra)
        return "\n".join(lines) + "\n"


def read_pdf(path):
    try:
        from pypdf import PdfReader
    except ImportError:
        sys.exit("pypdf est absent : « pip install pypdf », ou donnez le texte déjà extrait avec --text.")
    return "\n".join(page.extract_text() or "" for page in PdfReader(path).pages)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--pdf", type=Path, default=PROJECT_ROOT / "a_coder.pdf")
    parser.add_argument("--text", type=Path, help="texte déjà extrait du PDF")
    parser.add_argument("--ideas", type=Path, default=PROJECT_ROOT / "Pokemon_idees.txt",
                        help="l'autre liste de Pokémon de départ, comparée à celle du PDF dans le rapport")
    parser.add_argument("--output", type=Path, default=DATA)
    parser.add_argument("--report", type=Path, default=Path(__file__).with_suffix(".rapport.md"))
    args = parser.parse_args()

    raw = args.text.read_text(encoding="utf-8") if args.text else read_pdf(args.pdf)
    text = clean_text(raw)
    pokedex, report = Pokedex(), Report()
    lists = {
        "zones.json": extract_zones(text),
        "starters.json": extract_starters(text, pokedex, report),
        "ground-items.json": extract_ground_items(text, pokedex, report),
        "recipes.json": extract_recipes(text),
        "mining.json": extract_mining(text),
        "tera-badges.json": extract_tera_badges(text),
        "team-loans.json": extract_team_loans(text, pokedex, report),
        "hameau-zones.json": extract_hameau_zones(text, pokedex, report),
        "ghost-ship.json": extract_ghost_ship(text),
    }
    counts = {
        "zones.json": f"{len(lists['zones.json'])} zones",
        "starters.json": f"{len(lists['starters.json'])} formes",
        "ground-items.json": f"{len(lists['ground-items.json'])} objets, "
                             f"{sum(len(item['pokemon']) for item in lists['ground-items.json'])} Pokémon",
        "recipes.json": f"{len(lists['recipes.json'])} recettes",
        "mining.json": f"{len(lists['mining.json']['tiers'])} paliers",
        "tera-badges.json": f"{len(lists['tera-badges.json'])} badges",
        "team-loans.json": ", ".join(f"rang {rank['rank']} : {len(rank['pokemon'])}" for rank in lists["team-loans.json"]),
        "hameau-zones.json": f"{len(lists['hameau-zones.json'])} zones, "
                             f"{sum(len(zone['pokemon']) for zone in lists['hameau-zones.json'])} Pokémon",
        "ghost-ship.json": f"{len(lists['ghost-ship.json']['treasures'])} trésors",
    }
    args.output.mkdir(parents=True, exist_ok=True)
    for name, content in lists.items():
        # starters.json is written by scripts/starters_regle.py, from the list that prevails; the one of the PDF is
        # only read here to be compared in the report.
        if name == "starters.json":
            continue
        (args.output / name).write_text(dump(content) + "\n", encoding="utf-8")
    comparison = []
    ideas = extract_idea_starters(args.ideas, pokedex) if args.ideas.exists() else None
    if ideas:
        comparison = compare_starters(lists["starters.json"], *ideas)
    args.report.write_text(report.text(counts, comparison), encoding="utf-8")
    for name, count in counts.items():
        print(f"{name:20} {count}")
    print(f"introuvables : {len(report.missing)} ; ambigus : {len(report.ambiguous)} ; "
          f"types différents : {len(report.types)} ; corrigés : {len(set(report.corrected))}")


if __name__ == "__main__":
    main()
