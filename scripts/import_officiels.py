"""Importe des Pokémon officiels dans src/data/officiels.json, depuis Poképédia.

Les noms donnés sont des points de départ : le script suit leur lignée évolutive et leurs formes
(régionales, Méga-Évolutions, Gigamax). Les noms coréens, chinois, italiens, espagnols et portugais, que
Poképédia ne donne pas toujours, viennent de Bulbapedia.

Exemple :
    python -I -X utf8 scripts/import_officiels.py Élekid Lapyro Caninos

Les Pokémon déjà présents dans le fichier de sortie sont conservés, sauf avec --replace.

Après un import, deux données restent à compléter pour les nouveaux Pokémon, officiels et d'Uneon :
  - leur emoji : relancer scripts/import_emojis.py, qui liste ceux qui n'en ont pas, à ajouter à sa table ;
  - le sens de leur illustration, relevé à l'œil dans src/data/directions.json (vrai si elle regarde à droite).
"""
import argparse
import json
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT = PROJECT_ROOT / "src" / "data" / "officiels.json"
# Downloaded pages are kept out of the project: they are only read again, never run.
DEFAULT_CACHE = Path(tempfile.gettempdir()) / "pokemon-uneon-officiels"
# No contact details: nothing about the user or the project leaves this machine.
USER_AGENT = "pokedex-import/1.0 (script personnel, lecture ponctuelle)"
POKEPEDIA = "https://www.pokepedia.fr"
POKEPEDIA_API = f"{POKEPEDIA}/api.php"
BULBAPEDIA_API = "https://bulbapedia.bulbagarden.net/w/api.php"

# The types of the project: the official "Électrik" is its "Électrique".
TYPE_NAMES = {"Électrik": "Électrique"}
KNOWN_TYPES = {
    "Acier", "Combat", "Dragon", "Eau", "Électrique", "Fée", "Feu", "Glace", "Insecte", "Normal", "Plante",
    "Poison", "Psy", "Roche", "Sol", "Spectre", "Ténèbres", "Vol",
}
# The Pokédex description kept for a Pokémon: the one of the most recent main game that has one.
DESCRIPTION_GAMES = ("Ec", "Vi", "EV", "LPZA", "Ep", "Ép", "Bo", "EB", "LPA", "DEPS", "DE", "PS", "LGPE", "LGP", "LGE")
# How the forms of a species are named on Poképédia, and what they add to its identifier.
FORM_PATTERNS = (
    # (page title, prefix of the identifier, suffix, name of the form in the file names, order in the list)
    ("{name} d'Alola", "", "A", "Alola", 1),
    ("{name} de Galar", "", "Ga", "Galar", 1),
    ("{name} de Hisui", "", "H", "Hisui", 1),
    ("{name} de Paldea", "", "P", "Paldea", 1),
    ("Méga-{name}", "M", "", "Méga", 2),
    ("Méga-{name} X", "M", "X", "Méga X", 2),
    ("Méga-{name} Y", "M", "Y", "Méga Y", 2),
    ("Méga-{name} Z", "M", "Z", "Méga Z", 2),
    ("Primo-{name}", "P", "", "Primo", 2),
    ("{name} Gigamax", "G", "", "Gigamax", 3),
)
# Forms that only last a fight: they breed, hatch and are caught as their species.
TEMPORARY_FORMS = {"Méga", "Méga X", "Méga Y", "Méga Z", "Primo", "Gigamax"}


class PageError(Exception):
    """Something on a page is not written the way this script reads it."""


def safe_name(title):
    return "".join(character if character.isalnum() or character in " -_'()" else "_" for character in title)


class Wiki:
    """Reads a MediaWiki site through its API, a few requests at a time, and keeps what it reads."""

    def __init__(self, api, cache, pause=1.0):
        self.api = api
        self.cache = cache
        self.pause = pause
        self.requests = 0
        cache.mkdir(parents=True, exist_ok=True)

    def get(self, parameters):
        if self.requests:
            time.sleep(self.pause)
        self.requests += 1
        query = urllib.parse.urlencode({"format": "json", "formatversion": "2", **parameters})
        request = urllib.request.Request(f"{self.api}?{query}", headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(request, timeout=60) as response:
            return json.load(response)

    def _missing(self):
        path = self.cache / "absentes.json"
        return set(json.loads(path.read_text(encoding="utf-8"))) if path.exists() else set()

    def texts(self, titles):
        """The wikitext of each page, None for a page that does not exist."""
        missing = self._missing()
        found = {}
        wanted = []
        for title in dict.fromkeys(titles):
            path = self.cache / f"{safe_name(title)}.wiki"
            if path.exists():
                found[title] = path.read_text(encoding="utf-8")
            elif title in missing:
                found[title] = None
            else:
                wanted.append(title)
        for start in range(0, len(wanted), 40):
            batch = wanted[start:start + 40]
            data = self.get({
                "action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main",
                "redirects": "1", "titles": "|".join(batch),
            })["query"]
            renamed = {item["from"]: item["to"] for item in data.get("normalized", [])}
            redirected = {item["from"]: item["to"] for item in data.get("redirects", [])}
            pages = {page["title"]: page for page in data.get("pages", [])}
            for title in batch:
                target = renamed.get(title, title)
                target = redirected.get(target, target)
                page = pages.get(target)
                if page is None or page.get("missing") or page.get("invalid"):
                    found[title] = None
                    missing.add(title)
                    continue
                text = page["revisions"][0]["slots"]["main"]["content"]
                (self.cache / f"{safe_name(title)}.wiki").write_text(text, encoding="utf-8")
                found[title] = text
        (self.cache / "absentes.json").write_text(json.dumps(sorted(missing), ensure_ascii=False), encoding="utf-8")
        return found

    def _cached_query(self, name, titles, parameters, read):
        """Asks about `titles`, 40 at a time, and remembers the answer of each."""
        path = self.cache / f"{name}.json"
        known = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        wanted = [title for title in dict.fromkeys(titles) if title not in known]
        for start in range(0, len(wanted), 40):
            batch = wanted[start:start + 40]
            data = self.get({"action": "query", **parameters, "titles": "|".join(batch)})["query"]
            renamed = {item["from"]: item["to"] for item in data.get("normalized", [])}
            redirected = {item["from"]: item["to"] for item in data.get("redirects", [])}
            pages = {page["title"]: page for page in data.get("pages", [])}
            for title in batch:
                target = renamed.get(title, title)
                target = redirected.get(target, target)
                page = pages.get(target)
                known[title] = read(page) if page is not None and not page.get("missing") else None
        path.write_text(json.dumps(known, ensure_ascii=False, indent=1), encoding="utf-8")
        return {title: known[title] for title in titles}

    def page_images(self, titles):
        """The main picture of each page: its address and its width."""
        def read(page):
            original = page.get("original")
            return {"url": original["source"], "width": original["width"]} if original else None
        return self._cached_query("images-des-pages", titles, {"prop": "pageimages", "piprop": "original", "redirects": "1"}, read)

    def files(self, names):
        """The address and width of each file, None for a file that does not exist."""
        def read(page):
            info = (page.get("imageinfo") or [None])[0]
            return {"url": info["url"], "width": info["width"]} if info else None
        titles = [f"Fichier:{name}" for name in names]
        answers = self._cached_query("fichiers", titles, {"prop": "imageinfo", "iiprop": "url|size"}, read)
        return {name: answers[f"Fichier:{name}"] for name in names}


# --- Wikitext -------------------------------------------------------------------------------------------------

def template_at(text, start):
    """The template that opens at `start`, with the templates it holds."""
    depth = 0
    index = start
    while index < len(text):
        if text.startswith("{{", index):
            depth += 1
            index += 2
        elif text.startswith("}}", index):
            depth -= 1
            index += 2
            if depth == 0:
                return text[start:index]
        else:
            index += 1
    raise PageError(f"modèle non refermé : {text[start:start + 60]!r}")


def find_templates(text, name):
    """Every template whose name starts with `name`, in the order of the page."""
    return [template_at(text, match.start()) for match in re.finditer(r"\{\{\s*" + re.escape(name), text)]


def split_parameters(template):
    """The name of a template, its unnamed parameters and its named ones. Nested templates and links stay whole."""
    body = template[2:-2]
    parts = []
    depth = 0
    current = []
    index = 0
    while index < len(body):
        pair = body[index:index + 2]
        if pair in ("{{", "[["):
            depth += 1
            current.append(pair)
            index += 2
        elif pair in ("}}", "]]"):
            depth -= 1
            current.append(pair)
            index += 2
        elif body[index] == "|" and depth == 0:
            parts.append("".join(current))
            current = []
            index += 1
        else:
            current.append(body[index])
            index += 1
    parts.append("".join(current))
    positional = []
    named = {}
    for part in parts[1:]:
        key, equals, value = part.partition("=")
        if equals and re.fullmatch(r"[\w\- ]+", key.strip()):
            named[key.strip()] = value.strip()
        else:
            positional.append(part.strip())
    return parts[0].strip(), positional, named


def strip_templates(text):
    """Replaces the templates of a line by what they show: the name of a game, nothing for a note."""
    while True:
        start = text.find("{{")
        if start == -1:
            return text
        template = template_at(text, start)
        name, positional, _ = split_parameters(template)
        lowered = name.lower()
        if lowered == "!":
            shown = "|"
        elif lowered in ("jeu", "abréviation", "infobulle") and positional:
            shown = positional[0]
        else:
            # {{Sup|…}} and the like: which game a remark is about.
            shown = ""
        text = text[:start] + shown + text[start + len(template):]


def plain(text):
    """Wikitext as plain words: no link, no picture, no note, no bold."""
    text = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", text, flags=re.S)
    text = re.sub(r"\[\[Fichier:[^\]]*\]\]", "", text)
    text = strip_templates(text)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("'''", "").replace("''", "")
    return re.sub(r"\s+", " ", text).strip()


def infobox(text):
    templates = find_templates(text, "#invoke:Infobox Pokémon")
    if not templates:
        return None
    return split_parameters(templates[0])[2]


def number(value, title, field):
    try:
        return float(value.replace(",", ".").replace(" ", ""))
    except (AttributeError, ValueError):
        raise PageError(f"{title} : « {field} » illisible ({value!r})") from None


def abilities(value):
    """The usual talents and the hidden one; each as the title of its page and the name shown."""
    usual = []
    hidden = None
    for part in value.split("//"):
        name, _, note = strip_templates(part.replace("{{!}}", "|")).partition("/")
        shown = name.split("|")[-1].strip()
        if not shown:
            continue
        if "caché" in note.lower():
            hidden = shown
        else:
            usual.append(shown)
    return usual, hidden


def evolution_edges(text):
    """The evolutions drawn in the table of a page: (from, to, condition, lasts only a fight)."""
    section = re.search(r'<section begin="Tableau d\'évolution"\s*/>(.*?)<section end="Tableau d\'évolution"\s*/>', text, re.S)
    if not section:
        return []
    edges = []
    trunk = None
    conditions = []
    branches = []

    def close_branches():
        nonlocal conditions, branches
        if len(conditions) != len(branches):
            raise PageError(f"tableau d'évolution : {len(conditions)} conditions pour {len(branches)} branches")
        for (condition, temporary), name in zip(conditions, branches):
            edges.append((trunk, name, condition, temporary))
        conditions, branches = [], []

    for match in re.finditer(r"\{\{TableauEvolution", section.group(1)):
        name, positional, named = split_parameters(template_at(section.group(1), match.start()))
        kind = name.removeprefix("TableauEvolution").split("/")[0]
        if kind == "Haut":
            trunk = positional[1]
        elif kind == "Simple":
            close_branches()
            # The condition, then the Pokémon; a last number only sets the width of the table.
            names = [value for value in positional[1:] if not value.isdigit()]
            edges.append((trunk, names[0], positional[0], named.get("temporaire") == "oui"))
            trunk = names[0]
        elif kind == "ConditionBranche":
            conditions.append((positional[0], named.get("temporaire") == "oui"))
        elif kind == "Branche":
            branches.append(positional[0])
        elif kind == "Bas":
            close_branches()
        else:
            raise PageError(f"tableau d'évolution : modèle « {name} » inconnu de ce script")
    return edges


def short_condition(condition):
    """As the project writes evolutions: "Niveau 14 (sauf LPA) ▼ Niveau 17 (LPA)" → "Nv14"; "Avec une Pierre Feu" → "Pierre Feu"."""
    first = re.split(r"▼|<br\s*/?>", condition)[0]
    text = plain(first)
    text = re.sub(r"^Avec (?:une?|la|le|l['’])\s*", "", text)
    text = re.sub(r"^(?:À partir du |Au )?[Nn]iveau (\d+)", r"Nv\1", text)
    return text[:1].upper() + text[1:]


def base_stats(text):
    templates = find_templates(text, "Statistiques")
    if not templates:
        return None
    named = split_parameters(templates[0])[2]
    try:
        return [int(named[key]) for key in ("PV", "attaque", "defense", "atq-spc", "def-spc", "vitesse")]
    except (KeyError, ValueError):
        return None


def description(text):
    # Up to the next section; the titles of the forms of the Pokémon, one level down, are part of this one.
    section = re.search(r"=== *Descriptions du \[\[Pokédex\]\] *===\n(.*?)(?=\n={2,3}[^=]|\Z)", text, re.S)
    if not section:
        return None
    entries = [
        (game.strip(), plain(words))
        for game, words in re.findall(r"^;\s*\{\{[Jj]eu\|([^}|]+)[^}]*\}\}[^\n]*\n:([^\n]+)", section.group(1), re.M)
        # "En l'absence de Pokédex national, ce Pokémon n'a pas de description dans ces jeux."
        if not re.search(r"n'a pas de description", words)
    ]
    for game in DESCRIPTION_GAMES:
        for found, words in entries:
            if found == game:
                return words
    return entries[0][1] if entries else None


def is_legendary(text):
    """True for a Legendary or Mythical Pokémon, or an Ultra Beast."""
    introduction = next((line for line in text.split("\n") if line.startswith("'''")), "")
    return bool(
        # The lists that close the page of such a Pokémon: {{légendaire|gén=1}}, {{Fabuleux|gén=1}}, {{Ultra-Chimère}}.
        re.search(r"^\{\{\s*(?:légendaire|fabuleux|ultra-chimère)\s*[|}]", text, re.I | re.M)
        # "est un Pokémon légendaire de type…"; not "il est parfois à tort considéré comme légendaire" (Arcanin).
        or re.search(r"\[\[Pokémon \(créature\)\|Pokémon\]\]\s+\[\[(?:Pokémon )?(?:légendaire|fabuleux)[^\]]*\]\]", introduction, re.I)
        or re.search(r"\[\[Catégorie:(?:Ultra-Chimère|Pokémon légendaire|Pokémon fabuleux)\]\]", text, re.I)
    )


def interwiki(text, language):
    match = re.search(r"^\[\[" + language + r":([^\]]+)\]\]", text, re.M)
    return match.group(1).strip() if match else None


def other_languages(text):
    """The names given by the "In other languages" table of a Bulbapedia page."""
    templates = find_templates(text, "Other languages")
    if not templates:
        return {}
    named = split_parameters(templates[0])[2]

    def name(key):
        value = named.get(key)
        if not value:
            return None
        first, *others = re.split(r"<br\s*/?>", value)
        # The other lines are the names of the animated series or older names; a name in use today is kept:
        # "谜拟丘 {{tt|*|Simplified Chinese (March 23, 2020 - present)}}".
        lines = [first] + [line for line in others if re.search(r"-\s*present\b", line)]
        names = []
        for line in lines:
            # What follows in italics is how the name is read, not the name.
            line = re.sub(r"''.*?''", "", strip_templates(line))
            for part in line.split("/"):
                part = re.sub(r"\s+", " ", part).strip()
                if part and part not in names:
                    names.append(part)
        return " / ".join(names) or None

    return {
        "de": name("de"), "ko": name("ko"), "it": name("it"), "es": name("es"),
        "pt": name("pt_br") or name("pt") or name("pt_eu"),
        "zhYue": name("zh_yue"), "zhCmn": name("zh_cmn"),
    }


# --- Import ---------------------------------------------------------------------------------------------------

def form_of(title, species_names):
    """For the page of a form: its species and how the form is noted; None for the page of a species."""
    for pattern, prefix, suffix, label, order in FORM_PATTERNS:
        for name in species_names:
            if pattern.format(name=name) == title:
                return {"species": name, "prefix": prefix, "suffix": suffix, "label": label, "order": order}
    return None


def collect_pages(wiki, starts):
    """The pages of the Pokémon asked for, of their evolution family and of their forms."""
    pages = {}
    queue = list(starts)
    while queue:
        batch, queue = queue, []
        for title, text in wiki.texts(batch).items():
            if title in pages:
                continue
            if text is None:
                if title in starts:
                    raise PageError(f"« {title} » : aucune page de ce nom sur Poképédia")
                continue
            if infobox(text) is None:
                continue
            pages[title] = text
            wanted = set()
            # The table of the family is written on the page of its first Pokémon.
            shared = re.search(r"\{\{#lst:([^|}]+)\|Tableau d'évolution\}\}", text)
            if shared:
                wanted.add(shared.group(1).strip())
            for source, target, _, _ in evolution_edges(text):
                wanted.update((source, target))
            for pattern, *_ in FORM_PATTERNS:
                form = pattern.format(name=title)
                if f"[[{form}" in text or "[[" + pattern.format(name="{{PAGENAME}}") in text:
                    wanted.add(form)
            queue.extend(sorted(wanted - pages.keys()))
    return pages


def build_entry(title, text, form, species):
    """The Pokémon of a page; `species` is the entry of its species, for the page of a form."""
    box = infobox(text)
    national = int(box["ndex"])
    label = form["label"] if form else None
    types = [TYPE_NAMES.get(box[key], box[key]) for key in ("type1", "type2") if box.get(key)]
    unknown = [name for name in types if name not in KNOWN_TYPES]
    if unknown:
        raise PageError(f"{title} : type inconnu du projet ({', '.join(unknown)})")
    usual, hidden = abilities(box.get("talents", ""))
    height = box.get("taille", "")
    mass = box.get("poids", "")
    ratio = number(box["fmratio"], title, "fmratio") if box.get("fmratio") else None
    stats = base_stats(text) or (species["baseStats"] if species else None)
    identifier = f"{form['prefix'] if form else ''}{national:04d}{form['suffix'] if form else ''}"
    entry = {
        "id": identifier,
        "national": national,
        # None for the species itself; "Hisui", "Méga", "Gigamax"… for one of its forms.
        "form": label,
        "nameFr": box["nom"],
        "nameEn": box.get("nom-anglais") or None,
        "names": {
            "ja": box.get("nom-japonais") or None,
            # The name registered in Latin letters, not a transcription of the katakana.
            "jaRomaji": plain(box.get("nom-déposé", "")) or None,
        },
        "types": types,
        "abilities": usual,
        "hiddenAbility": hidden,
        "evolution": None,
        "description": description(text),
        "baseStats": stats,
        # Centimetres and grams; the height of a Gigantamax form is a minimum, and it has no mass.
        "heightCm": round(number(height.rstrip("+"), title, "taille") * 100) if height not in ("", "-") else None,
        "massG": round(number(mass, title, "poids") * 1000) if mass not in ("", "-") else None,
        # A species is born, hatches and is caught the same way in all its forms.
        "eggGroups": [box[key] for key in ("groupeoeuf1", "groupeoeuf2") if box.get(key)] or (species["eggGroups"] if species else []),
        # The share of females, from 0 to 1; None for a Pokémon without sex. Left out when the page does not say.
        "femaleRatio": (None if ratio < 0 else ratio) if ratio is not None else (species.get("femaleRatio") if species else None),
        "captureRate": int(number(box["captureval"], title, "captureval")) if box.get("captureval") else (species["captureRate"] if species else None),
        "legendary": is_legendary(text) or bool(species and species["legendary"]),
        "page": f"{POKEPEDIA}/{urllib.parse.quote(title.replace(' ', '_'), safe='()_-')}",
        "artwork": None,
        "shinyArtwork": None,
    }
    if height.endswith("+"):
        entry["heightIsMinimum"] = True
    entry["_ratio"] = ratio is not None or bool(species and species["_ratio"])
    if not entry["_ratio"]:
        del entry["femaleRatio"]
    entry["_title"] = title
    entry["_form"] = label
    entry["_order"] = (national, form["order"] if form else 0, identifier)
    return entry


def add_evolutions(entries, pages):
    by_title = {entry["_title"]: entry for entry in entries}
    seen = set()
    for text in pages.values():
        for source, target, condition, temporary in evolution_edges(text):
            if temporary or (source, target) in seen or source not in by_title:
                continue
            seen.add((source, target))
            step = f"{short_condition(condition)} → {target}"
            entry = by_title[source]
            entry["evolution"] = f"{entry['evolution']} ; {step}" if entry["evolution"] else step


def add_names(entries, pages, bulbapedia):
    """The names in the other languages: Poképédia first, Bulbapedia for what it does not give."""
    species = [entry for entry in entries if entry["_form"] is None]
    english_titles = {entry["_title"]: interwiki(pages[entry["_title"]], "en") for entry in species}
    english_pages = bulbapedia.texts([title for title in english_titles.values() if title]) if bulbapedia else {}
    names_of = {}
    for entry in species:
        text = pages[entry["_title"]]
        other = other_languages(english_pages.get(english_titles[entry["_title"]]) or "")
        names_of[entry["_title"]] = {
            "de": interwiki(text, "de") or other.get("de"),
            "ko": other.get("ko"),
            "it": interwiki(text, "it") or other.get("it"),
            "es": interwiki(text, "es") or other.get("es"),
            "pt": other.get("pt"),
            "zhYue": other.get("zhYue"),
            "zhCmn": other.get("zhCmn") or interwiki(text, "zh"),
        }
    for entry in entries:
        # A form is named after its species in the languages that have no page for it.
        owner = entry["_title"] if entry["_form"] is None else entry["_species"]
        entry["names"].update(names_of.get(owner, {}))


def add_images(entries, wiki):
    artworks = wiki.page_images([entry["_title"] for entry in entries])
    candidates = {}
    for entry in entries:
        national = entry["_order"][0]
        form = f" {entry['_form']}" if entry["_form"] else ""
        # A species whose sexes differ has a picture for each: the male stands for the species.
        candidates[entry["_title"]] = [
            f"Sprite {national:04d}{form} chromatique HOME.png",
            f"Sprite {national:04d}{form} ♂ chromatique HOME.png",
        ]
    files = wiki.files([name for names in candidates.values() for name in names])
    for entry in entries:
        entry["artwork"] = artworks.get(entry["_title"])
        entry["shinyArtwork"] = next((files[name] for name in candidates[entry["_title"]] if files.get(name)), None)


def report(entries):
    """What is missing, for the person who runs the import."""
    for entry in entries:
        missing = [
            label for label, value in (
                ("nom anglais", entry["nameEn"]), ("description", entry["description"]), ("statistiques", entry["baseStats"]),
                ("talent", entry["abilities"]), ("illustration", entry["artwork"]), ("illustration chromatique", entry["shinyArtwork"]),
                ("taille", entry["heightCm"]), ("masse", entry["massG"]), ("groupes d'œuf", entry["eggGroups"]),
                ("taux de capture", entry["captureRate"]), ("ratio sexe", entry["_ratio"]),
                *((f"nom {language}", name) for language, name in entry["names"].items()),
            ) if not value
        ]
        print(f"  {entry['id']:<7} {entry['nameFr']:<24}" + (f" manque : {', '.join(missing)}" if missing else ""))


def list_order(entry):
    """National number, then the species, its regional forms, its Mega Evolutions and its Gigantamax form."""
    prefix, digits, suffix = re.fullmatch(r"([A-Z]*)(\d+)(.*)", entry["id"]).groups()
    return int(digits), {"": 1 if suffix else 0, "G": 3}.get(prefix, 2), entry["id"]


def main():
    parser = argparse.ArgumentParser(description="Importe des Pokémon officiels depuis Poképédia, avec leur lignée et leurs formes.")
    parser.add_argument("names", nargs="+", help="Noms français des Pokémon de départ, comme sur Poképédia.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--cache", type=Path, default=DEFAULT_CACHE, help="Dossier où garder les pages téléchargées.")
    parser.add_argument("--replace", action="store_true", help="Ne garde pas les Pokémon déjà présents dans le fichier de sortie.")
    parser.add_argument("--no-bulbapedia", action="store_true", help="Ne complète pas les noms étrangers avec Bulbapedia.")
    arguments = parser.parse_args()

    wiki = Wiki(POKEPEDIA_API, arguments.cache / "pokepedia")
    bulbapedia = None if arguments.no_bulbapedia else Wiki(BULBAPEDIA_API, arguments.cache / "bulbapedia")
    try:
        pages = collect_pages(wiki, arguments.names)
        forms = {title: form_of(title, pages.keys()) for title in pages}
        entries = []
        by_title = {}
        # Species first: their forms take from them what their own page does not say.
        for title in sorted(pages, key=lambda title: forms[title] is not None):
            form = forms[title]
            entry = build_entry(title, pages[title], form, by_title.get(form["species"]) if form else None)
            entry["_species"] = form["species"] if form else None
            by_title[title] = entry
            entries.append(entry)
        add_evolutions(entries, pages)
        add_names(entries, pages, bulbapedia)
        add_images(entries, wiki)
    except PageError as error:
        sys.exit(f"Import interrompu — {error}")

    entries.sort(key=lambda entry: entry["_order"])
    print(f"{len(entries)} Pokémon officiels lus ({wiki.requests} requêtes à Poképédia"
          + (f", {bulbapedia.requests} à Bulbapedia" if bulbapedia else "") + ") :")
    report(entries)
    for entry in entries:
        for key in [key for key in entry if key.startswith("_")]:
            del entry[key]

    kept = []
    if arguments.output.exists() and not arguments.replace:
        imported = {entry["id"] for entry in entries}
        kept = [entry for entry in json.loads(arguments.output.read_text(encoding="utf-8")) if entry["id"] not in imported]
    merged = sorted(kept + entries, key=list_order)
    arguments.output.write_text(json.dumps(merged, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{arguments.output} : {len(merged)} Pokémon officiels ({len(kept)} conservés).")


if __name__ == "__main__":
    main()
