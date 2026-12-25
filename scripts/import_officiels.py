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
import hashlib
import http.client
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
# The form a page describes first, for the few that do not write it in the "conditions" of their infobox: it
# names their shiny picture ("Sprite 0647 Normal chromatique HOME.png").
FIRST_FORMS = {647: "Forme Normale", 716: "Mode Paisible", 931: "Plumage Vert"}


class PageError(Exception):
    """Something on a page is not written the way this script reads it."""


def safe_name(title):
    """A file name for a page. A title with characters a file name may not hold ends with a code of its own:
    "Nidoran♀" and "Nidoran♂" would otherwise share one file."""
    safe = "".join(character if character.isalnum() or character in " -_'()" else "_" for character in title)
    return safe if safe == title else f"{safe}~{hashlib.sha1(title.encode('utf-8')).hexdigest()[:8]}"


class Wiki:
    """Reads a MediaWiki site through its API, a few requests at a time, and keeps what it reads."""

    def __init__(self, api, cache, pause=1.0, pages_per_request=40):
        self.api = api
        self.cache = cache
        self.pause = pause
        # The texts of so many pages make one answer; a site whose pages are long gets fewer at a time.
        self.pages_per_request = pages_per_request
        self.requests = 0
        cache.mkdir(parents=True, exist_ok=True)

    def get(self, parameters):
        query = urllib.parse.urlencode({"format": "json", "formatversion": "2", **parameters})
        request = urllib.request.Request(f"{self.api}?{query}", headers={"User-Agent": USER_AGENT})
        # An answer cut short, or a site busy for a moment: asked again twice, after a longer pause each time.
        for attempt in range(3):
            if self.requests:
                time.sleep(self.pause * (1 + 4 * attempt))
            self.requests += 1
            try:
                with urllib.request.urlopen(request, timeout=60) as response:
                    return json.load(response)
            except (OSError, ValueError, http.client.HTTPException) as error:
                failure = error
                print(f"{self.api} : réponse illisible ({type(error).__name__}), nouvel essai…", file=sys.stderr)
        raise PageError(f"{self.api} ne répond pas correctement ({failure})")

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
        asked_again = set()
        while wanted:
            batch, wanted = wanted[:self.pages_per_request], wanted[self.pages_per_request:]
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
                if not page.get("revisions"):
                    # An answer holds only so many pages: those left out are asked again, once.
                    if title in asked_again:
                        raise PageError(f"« {title} » : le site n'a pas envoyé le texte de la page")
                    asked_again.add(title)
                    wanted.append(title)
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

    def image_names(self, prefix):
        """The names of the files whose name starts with `prefix`, 500 at a time. Each list is kept in a file of
        its own: a species has up to a thousand sprites, one for each game and form."""
        path = self.cache / "noms-de-fichiers" / f"{safe_name(prefix)}.json"
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
        names = []
        parameters = {"action": "query", "list": "allimages", "aiprefix": prefix, "ailimit": "500"}
        while True:
            data = self.get(parameters)
            names += [image["name"].replace("_", " ") for image in data["query"]["allimages"]]
            if "continue" not in data:
                break
            parameters = {**parameters, **data["continue"]}
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps(names, ensure_ascii=False, indent=1), encoding="utf-8")
        return names

    def wikibase_items(self, titles):
        """The Wikibase item that holds the data of each page, None for a page without one."""
        def read(page):
            return (page.get("pageprops") or {}).get("wikibase_item")
        return self._cached_query("elements-wikibase", titles, {"prop": "pageprops", "ppprop": "wikibase_item", "redirects": "1"}, read)

    def entities(self, identifiers):
        """The names (French, English, Japanese) and the statements of Wikibase items, 40 at a time."""
        path = self.cache / "entites.json"
        known = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        wanted = [identifier for identifier in dict.fromkeys(identifiers) if identifier not in known]
        for start in range(0, len(wanted), 40):
            batch = wanted[start:start + 40]
            data = self.get({"action": "wbgetentities", "ids": "|".join(batch), "props": "labels|claims", "languages": "fr|en|ja"})
            for identifier in batch:
                known[identifier] = data.get("entities", {}).get(identifier)
        path.write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")
        return {identifier: known[identifier] for identifier in identifiers}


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
    """Replaces the templates of a line by what they show: the name of a game, of an item or of a type, nothing
    for a note."""
    while True:
        start = text.find("{{")
        if start == -1:
            return text
        template = template_at(text, start)
        name, positional, named = split_parameters(template)
        lowered = name.lower()
        if lowered == "!":
            shown = "|"
        elif lowered in ("jeu", "abréviation", "infobulle") and positional:
            shown = positional[0]
        elif lowered == "objet" and positional and named.get("nom") != "non":
            # {{Objet|Pierre Eau}} shows the item and its name; with nom=non, only its picture.
            shown = positional[0]
        elif lowered == "type" and positional:
            shown = positional[0][:1].upper() + positional[0][1:]
        else:
            # {{Sup|…}} and the like: which game a remark is about.
            shown = ""
        text = text[:start] + shown + text[start + len(template):]


def plain(text):
    """Wikitext as plain words: no link, no picture, no note, no bold."""
    text = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", text, flags=re.S)
    # "<sup>Depuis {{Abréviation|EV}}</sup>": which games a remark is about, as {{Sup|…}} says it.
    text = re.sub(r"<sup>(?:(?!</sup>).)*?\{\{.*?</sup>", "", text, flags=re.S)
    text = re.sub(r"\[\[Fichier:[^\]]*\]\]", "", text)
    text = strip_templates(text)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = text.replace("'''", "").replace("''", "")
    return re.sub(r"\s+", " ", text).strip()


def infobox(text):
    """The parameters written in the infobox of a page; for an infobox that reads a Wikibase item
    ({{#invoke:Infobox Pokémon/wb}}), only those the page adds to the item: see wikibase_box."""
    templates = find_templates(text, "#invoke:Infobox Pokémon")
    if not templates:
        return None
    return split_parameters(templates[0])[2]


def reads_wikibase(text):
    return re.search(r"\{\{\s*#invoke:Infobox Pokémon/wb\s*\|", text) is not None


def first_form(value):
    """The value of the Pokémon itself in a parameter written for each of its forms: "Psy/Psy" → "Psy",
    "0.3/0.6" → "0.3". "-", or nothing, for a form without this value (no second type)."""
    return (value or "").split("/")[0].strip()


# The properties of the Wikibase items of Poképédia that hold the parameters of a classic infobox.
WIKIBASE_PROPERTIES = {
    "ndex": "P69", "type1": "P1", "type2": "P2", "taille": "P105", "poids": "P75", "fmratio": "P134",
    "captureval": "P106", "nom-déposé": "P130",
}
WIKIBASE_ABILITY = "P132"
WIKIBASE_ABILITY_KIND = "P133"
WIKIBASE_EGG_GROUP = "P124"
# A statement that holds for some forms only names them with this qualifier.
WIKIBASE_FORM = "P129"


def qualifier_items(statement, property_id):
    return [snak["datavalue"]["value"]["id"] for snak in statement.get("qualifiers", {}).get(property_id, []) if snak.get("datavalue")]


def wikibase_statements(entity):
    """The statements of each property that hold for the Pokémon itself: those that name no form, and those of
    its first form named, the one Poképédia describes first (Hoopa Enchaîné, Lougaroc Forme Diurne)."""
    claims = entity.get("claims", {})
    named = [form for statements in claims.values() for statement in statements for form in qualifier_items(statement, WIKIBASE_FORM)]
    own_form = named[0] if named else None
    kept = {}
    for property_id, statements in claims.items():
        usable = [statement for statement in statements if statement.get("rank") != "deprecated"]
        usable = [statement for statement in usable if statement.get("rank") == "preferred"] or usable
        kept[property_id] = [
            statement for statement in usable
            if not qualifier_items(statement, WIKIBASE_FORM) or own_form in qualifier_items(statement, WIKIBASE_FORM)
        ]
    return kept


def wikibase_value(statement):
    """What a statement says: a text, an amount ("+2.1" → "2.1") or an item; None when it says there is none."""
    snak = statement.get("mainsnak", {})
    if snak.get("snaktype") != "value":
        return None
    value = snak["datavalue"]["value"]
    if isinstance(value, dict):
        return value["amount"].lstrip("+") if "amount" in value else value.get("id")
    return value


def wikibase_box(entity, written, labels):
    """The parameters of a classic infobox, for a page whose infobox reads a Wikibase item. As on the page
    shown, a value written on the page with "/", one for each form, comes first; then the item; then what
    else the page writes. `labels` names the items the statements refer to: the egg groups."""
    statements = wikibase_statements(entity)
    box = {}
    for key, property_id in WIKIBASE_PROPERTIES.items():
        found = statements.get(property_id) or []
        if not found:
            continue
        value = wikibase_value(found[0])
        if value is not None:
            box[key] = value
        elif key == "fmratio" and found[0].get("mainsnak", {}).get("snaktype") == "novalue":
            # No share of females: a Pokémon without sex, as a classic infobox writes it.
            box[key] = "-1"
    for key, language in (("nom", "fr"), ("nom-anglais", "en"), ("nom-japonais", "ja")):
        name = entity.get("labels", {}).get(language, {}).get("value")
        if name:
            box[key] = name
    talents = []
    for statement in statements.get(WIKIBASE_ABILITY) or []:
        name = wikibase_value(statement)
        if name:
            kind = " ".join(snak["datavalue"]["value"] for snak in statement.get("qualifiers", {}).get(WIKIBASE_ABILITY_KIND, []) if snak.get("datavalue"))
            talents.append(f"{name}/caché" if "caché" in kind else name)
    if talents:
        box["talents"] = " // ".join(talents)
    groups = [labels.get(wikibase_value(statement)) for statement in statements.get(WIKIBASE_EGG_GROUP) or []]
    for key, group in zip(("groupeoeuf1", "groupeoeuf2"), [group for group in groups if group]):
        box[key] = group
    for key, value in written.items():
        if "/" in value or not box.get(key):
            box[key] = value
    return box


def read_boxes(wiki, pages):
    """The infobox parameters of each page, those of a Wikibase item for a page whose infobox reads one."""
    boxes = {title: infobox(text) for title, text in pages.items()}
    on_wikibase = [title for title, text in pages.items() if reads_wikibase(text)]
    if not on_wikibase:
        return boxes
    items = wiki.wikibase_items(on_wikibase)
    without = [title for title in on_wikibase if not items.get(title)]
    if without:
        raise PageError(f"{', '.join(without)} : l'infobox lit un élément Wikibase que la page n'a pas")
    entities = wiki.entities([items[title] for title in on_wikibase])
    groups = sorted({
        wikibase_value(statement)
        for entity in entities.values() if entity
        for statement in entity.get("claims", {}).get(WIKIBASE_EGG_GROUP, []) if wikibase_value(statement)
    })
    labels = {identifier: (entity or {}).get("labels", {}).get("fr", {}).get("value") for identifier, entity in wiki.entities(groups).items()}
    for title in on_wikibase:
        if not entities.get(items[title]):
            raise PageError(f"{title} : élément Wikibase {items[title]} introuvable")
        boxes[title] = wikibase_box(entities[items[title]], boxes[title], labels)
    return boxes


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
    # Branches come in rows: each one evolves from the branch above it, those of the first row from the trunk.
    above = None
    conditions = []
    branches = []

    def no_evolution(value):
        return value in ("", "—", "-")

    def close_row():
        nonlocal above, conditions, branches
        # A condition "—", or an empty one, stands for a branch above that does not evolve: the row has an
        # empty branch below it, or none, the next branch then going under the next condition.
        evolving = [column for column, (condition, _) in enumerate(conditions) if not no_evolution(condition)]
        if len(branches) == len(conditions):
            columns = range(len(conditions))
        elif len(branches) == len(evolving):
            columns = evolving
        elif len(branches) < len(conditions):
            # The last conditions have no branch below: "Si Mâle (♂)" for a species whose males do not evolve.
            columns = range(len(branches))
        else:
            raise PageError(f"tableau d'évolution : {len(conditions)} conditions pour {len(branches)} branches")
        row = [None] * len(conditions)
        for column, name in zip(columns, branches):
            if no_evolution(name):
                continue
            # A branch reached by no evolution (a form: Floette Éternelle) may still lead to one below it.
            row[column] = name
            condition, temporary = conditions[column]
            if no_evolution(condition):
                continue
            if above is not None and (column >= len(above) or above[column] is None):
                raise PageError(f"tableau d'évolution : « {name} » n'a pas de branche au-dessus")
            edges.append((trunk if above is None else above[column], name, condition, temporary))
        if branches:
            above = row
        conditions, branches = [], []

    for match in re.finditer(r"\{\{TableauEvolution", section.group(1)):
        name, positional, named = split_parameters(template_at(section.group(1), match.start()))
        kind = name.removeprefix("TableauEvolution").split("/")[0]
        if kind == "Haut":
            trunk = positional[1]
        elif kind == "Simple":
            close_row()
            # The condition, then the Pokémon; a last number only sets the width of the table.
            names = [value for value in positional[1:] if not value.isdigit()]
            edges.append((trunk, names[0], positional[0], named.get("temporaire") == "oui"))
            trunk = names[0]
            above = None
        elif kind == "ConditionBranche":
            if branches:
                close_row()
            conditions.append((positional[0] if positional else "", named.get("temporaire") == "oui"))
        elif kind == "Branche":
            branches.append(positional[0] if positional else "")
        elif kind == "Bas":
            close_row()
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
    # Up to the next section; the titles of the forms of the Pokémon, one level down, are part of this one. The
    # title links to the Pokédex or not; a later section of that title quotes the animated series, not a game.
    for section in re.finditer(r"=== *Descriptions du (?:\[\[Pokédex\]\]|Pokédex) *===\n(.*?)(?=\n={2,3}[^=]|\Z)", text, re.S):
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
        if entries:
            return entries[0][1]
    return None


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
        # The notes that say where a name is used: "鳳王 ''Fuhngwòhng''<ref group=n>Games</ref>".
        value = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>", "", value, flags=re.S)
        first, *others = re.split(r"<br\s*/?>", value)
        # The other lines are the names of the animated series or older names; a name in use today is kept:
        # "谜拟丘 {{tt|*|Simplified Chinese (March 23, 2020 - present)}}".
        lines = [first] + [line for line in others if re.search(r"-\s*present\b", line)]
        names = []
        for line in lines:
            # What follows in italics is how the name is read, not the name; a bracket left there is a slip of
            # the page ("帝王拿波 >''Daiwòhngnàhbō''").
            line = re.sub(r"''.*?''", "", strip_templates(line)).replace("<", " ").replace(">", " ")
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


USUAL_TABLE_PARTS = ("Haut", "Simple", "ConditionBranche", "Branche", "Bas")


def family_table(name, table):
    """The usual templates for the table of a family too large for them, written as a plain wiki table in a
    template of its own ({{TableauEvolutionEvoli}}): one condition cell ("… ►") for each Pokémon after the first."""
    pokemon = re.findall(r"\[\[Fichier:[^\]]*\]\]\s*<br\s*/?>\s*\[\[([^\]|]+)\]\]", table)
    conditions = []
    for line in table.split("\n"):
        if "►" not in line:
            continue
        # "Avant EB : … <br> Depuis EB : … ►": the condition of today is the line of the arrow.
        current = next(part for part in re.split(r"<br\s*/?>", line) if "►" in part)
        current = re.sub(r"^\s*\|?\s*(?:Depuis [^:]*:\s*)?", "", current.replace("►", "")).strip()
        conditions.append(current[:1].upper() + current[1:])
    if len(pokemon) != len(conditions) + 1:
        raise PageError(f"tableau d'évolution « {name} » : {len(conditions)} conditions pour {len(pokemon)} Pokémon")
    return "".join([
        f"{{{{TableauEvolutionHaut|-|{pokemon[0]}|{len(conditions)}}}}}",
        *(f"{{{{TableauEvolutionConditionBranche|{condition}}}}}" for condition in conditions),
        *(f"{{{{TableauEvolutionBranche|{branch}}}}}" for branch in pokemon[1:]),
        "{{TableauEvolutionBas}}",
    ])


def expand_family_tables(wiki, text):
    """The page with the table of its family in the usual templates, when a template of its own draws it."""
    for name in sorted(set(re.findall(r"\{\{\s*(TableauEvolution[^|}/]*?)\s*\}\}", text))):
        if name.removeprefix("TableauEvolution") in USUAL_TABLE_PARTS:
            continue
        table = wiki.texts([f"Modèle:{name}"])[f"Modèle:{name}"]
        if table is None:
            raise PageError(f"tableau d'évolution : modèle « {name} » introuvable")
        text = re.sub(r"\{\{\s*" + re.escape(name) + r"\s*\}\}", lambda _: family_table(name, table), text)
    return text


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
            try:
                text = expand_family_tables(wiki, text)
                edges = evolution_edges(text)
            except PageError as error:
                raise PageError(f"{title} : {error}") from None
            pages[title] = text
            wanted = set()
            # The table of the family is written on the page of its first Pokémon.
            shared = re.search(r"\{\{#lst:([^|}]+)\|Tableau d'évolution\}\}", text)
            if shared:
                wanted.add(shared.group(1).strip())
            for source, target, _, _ in edges:
                wanted.update((source, target))
            for pattern, *_ in FORM_PATTERNS:
                form = pattern.format(name=title)
                if f"[[{form}" in text or "[[" + pattern.format(name="{{PAGENAME}}") in text:
                    wanted.add(form)
                # A form reached through the table of a family ("Miaouss de Galar", from that of Berserkatt) is
                # told from a species by the page of its own species, wanted too.
                species = re.fullmatch(re.escape(pattern).replace(re.escape("{name}"), "(.+)"), title)
                if species:
                    wanted.add(species.group(1))
            queue.extend(sorted(wanted - pages.keys()))
    return pages


# The numbers chosen by the user for Pokémon revealed before Poképédia gives them one (25/12/2026).
CHOSEN_NUMBERS = {"Broussatif": 1026, "Caloulou": 1029, "Ogéko": 1032}


def national_number(box):
    """The national number of the Pokémon of an infobox; None for a Pokémon that does not have one yet, except
    those the user numbered."""
    value = first_form(box.get("ndex"))
    return int(value) if value.isdigit() else CHOSEN_NUMBERS.get(box.get("nom"))


def build_entry(title, text, form, species, box):
    """The Pokémon of a page, from its text and its infobox parameters; `species` is the entry of its species,
    for the page of a form. A parameter written for each form of the Pokémon gives the value of the first."""
    national = national_number(box)
    label = form["label"] if form else None
    types = [TYPE_NAMES.get(value, value) for value in (first_form(box.get(key)) for key in ("type1", "type2")) if value not in ("", "-")]
    unknown = [name for name in types if name not in KNOWN_TYPES]
    if unknown:
        raise PageError(f"{title} : type inconnu du projet ({', '.join(unknown)})")
    usual, hidden = abilities(box.get("talents", ""))
    height = first_form(box.get("taille"))
    mass = first_form(box.get("poids"))
    ratio = number(first_form(box["fmratio"]), title, "fmratio") if first_form(box.get("fmratio")) else None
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
        "eggGroups": [group for group in (first_form(box.get(key)) for key in ("groupeoeuf1", "groupeoeuf2")) if group not in ("", "-")]
        or (species["eggGroups"] if species else []),
        # The share of females, from 0 to 1; None for a Pokémon without sex. Left out when the page does not say.
        "femaleRatio": (None if ratio < 0 else ratio) if ratio is not None else (species.get("femaleRatio") if species else None),
        "captureRate": int(number(first_form(box["captureval"]), title, "captureval")) if first_form(box.get("captureval"))
        else (species["captureRate"] if species else None),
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
    # The forms the page describes, the first one first: "Cape Plante/Cape Sable/Cape Déchet".
    written = [part.strip() for part in plain(box.get("conditions", "")).split("/") if part.strip()]
    entry["_conditions"] = written or (species["_conditions"] if species else [FIRST_FORMS[national]] if national in FIRST_FORMS else [])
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
    # A species whose forms each have a picture ("Sprite 0412 Plante chromatique HOME.png"): that of the form
    # its page describes first.
    lacking = [entry for entry in entries if entry["shinyArtwork"] is None and entry["_conditions"]]
    chosen = {}
    for entry in lacking:
        name = shiny_of_first_form(entry, wiki.image_names(f"Sprite {entry['national']:04d}"))
        if name:
            chosen[entry["_title"]] = name
    files = wiki.files(list(chosen.values()))
    for entry in lacking:
        if entry["_title"] in chosen:
            entry["shinyArtwork"] = files.get(chosen[entry["_title"]])


# The first word of the forms that have their own picture apart from the form names of a species.
FORM_MARKS = {label.split()[0] for _, _, _, label, _ in FORM_PATTERNS}
FORM_LABELS = {label for _, _, _, label, _ in FORM_PATTERNS}


def shiny_of_first_form(entry, names):
    """The shiny picture of the first of the forms of a Pokémon ("Cape Plante/Cape Sable/Cape Déchet") that has
    one; a file names a form by some of its words ("Plante"), or their beginnings ("Normal" for "Forme Normale")."""
    mark = entry["_form"]
    parts = {}
    for name in names:
        match = re.fullmatch(rf"Sprite {entry['national']:04d} (.+) chromatique HOME\.png", name)
        if not match:
            continue
        part = match.group(1)
        if mark:
            # "Sprite 0128 Paldea Combative…" for Tauros de Paldea, "Sprite 0892 Gigamax Poing Final…".
            if not part.startswith(mark + " "):
                continue
            part = part[len(mark) + 1:]
        elif part.split()[0] in FORM_MARKS:
            continue
        parts[part] = name
    for condition in entry["_conditions"]:
        words = condition.casefold().split()
        for part, name in parts.items():
            if all(any(word.startswith(piece) for word in words) for piece in part.casefold().split()):
                return name
    return None


# --- Other forms ----------------------------------------------------------------------------------------------
# "Sprite 0479 Chaleur HOME.png": the sprites of Pokémon HOME name every form of a species, cosmetic ones too.
HOME_SPRITE = re.compile(r"Sprite (\d{4})(?: (.+?))? HOME\.png")
# "Prismillon (Motif Archipel)-XY.png": the artwork of a form, drawn for a main game.
FORM_ARTWORK = re.compile(r"(.+?) \(([^()]+)\)-([^.\-()]+)\.png")
# Pictures for other games than the main ones: cards, cafés, and the like.
OTHER_GAMES = {"CM", "CA", "TCG", "CS"}
SEXES = {"♂": "Mâle", "♀": "Femelle"}


def words(text):
    return re.sub(r"[()%]", " ", text).casefold().split()


def label_matches(part, label):
    """How well a short name of a form ("Chaleur", "Normal") fits a longer one ("Motisma Chaleur", "Forme
    Normale"): each of its words starts a word of the label. 0 when it does not; more for a closer label."""
    pieces = words(part)
    targets = words(label)
    if not pieces:
        return 0
    if not all(any(word == piece or (len(piece) > 1 and word.startswith(piece)) for word in targets) for piece in pieces):
        return 0
    return 10 * sum(piece in targets for piece in pieces) + 5 - len(targets)


def best_label(part, labels):
    scored = [(label_matches(part, label), index) for index, label in enumerate(labels)]
    scored = [item for item in scored if item[0] > 0]
    return max(scored)[1] if scored else None


def split_forms(value, count, separator="/"):
    """A parameter of the infobox written for each form, or None when it is not written so."""
    parts = (value or "").split(separator)
    return [part.strip() for part in parts] if count > 1 and len(parts) == count else None


def stats_templates(text):
    """The base statistics of a page, each with what they are of: the "nom" of the template, or the title above it."""
    found = []
    for match in re.finditer(r"\{\{\s*Statistiques\b", text):
        named = split_parameters(template_at(text, match.start()))[2]
        try:
            stats = [int(named[key]) for key in ("PV", "attaque", "defense", "atq-spc", "def-spc", "vitesse")]
        except (KeyError, ValueError):
            continue
        titles = re.findall(r"^=+\s*(.+?)\s*=+\s*$", text[:match.start()], re.M)
        found.append((plain(named.get("nom") or (titles[-1] if titles else "")), stats))
    return found


def form_stats(templates, name, index, count, species_name):
    """The statistics of the form `name`, the `index`-th of `count` that the infobox describes."""
    if len(templates) < 2:
        return None
    labels = [label.replace(species_name, "").strip() or label for label, _ in templates]
    chosen = best_label(name.replace(species_name, "").strip() or name, labels)
    if chosen is None:
        # "Autres formes": what the forms other than the first one share.
        others = [position for position, label in enumerate(labels) if re.search(r"autres?\s+formes?", label, re.I)]
        chosen = others[0] if others and index > 0 else index if len(templates) == count and index is not None else None
    return templates[chosen][1] if chosen is not None else None


def home_parts(entry, names):
    """The forms of `entry` that Pokémon HOME has a sprite of: their short name → (usual sprite, shiny sprite).
    The key None stands for a sprite without a form name."""
    national = f"{entry['national']:04d}"
    mark = entry["_form"]
    parts = {}
    for name in names:
        match = HOME_SPRITE.fullmatch(name)
        # The shiny sprites, and those seen from behind ("♀ dos").
        if not match or match.group(1) != national or {"chromatique", "dos"} & set((match.group(2) or "").split()):
            continue
        part = match.group(2)
        if mark:
            # "Sprite 0128 Paldea Combative HOME.png" for Tauros de Paldea, "Sprite 0892 Gigamax Poing Final…";
            # not "Méga Z" for Méga-Absol, an official Pokémon of its own.
            if part in FORM_LABELS or (part != mark and not (part or "").startswith(mark + " ")):
                continue
            part = part[len(mark) + 1:] or None
        elif part and part.split()[0] in FORM_MARKS:
            continue
        shiny = f"Sprite {national}{' ' + match.group(2) if match.group(2) else ''} chromatique HOME.png"
        # "Partenaire ♂" and "Partenaire ♀": one form, the male standing for it as for a species.
        sex = part.split()[-1] if part and part.split()[-1] in SEXES else None
        key = part[:-len(sex)].strip() or SEXES[sex] if sex else part
        if key in parts and sex == "♀":
            continue
        parts[key] = (name, shiny if shiny in names else None)
    return parts


def add_forms(entries, wiki, boxes, pages):
    """The other forms of each official Pokémon, chosen in its sheet: what the infobox says of each (types,
    talents, size), the statistics written for it, and its pictures. A form that only looks different (Motif
    Archipel) keeps the data of the main one."""
    planned = []
    for entry in entries:
        names = wiki.image_names(f"Sprite {entry['national']:04d}")
        parts = home_parts(entry, names)
        conditions = entry["_conditions"]
        # A difference between the sexes is a form only when the infobox describes the female apart (Mistigrix).
        if "Femelle" not in conditions:
            for key in [key for key in parts if key and key.split()[-1] in ("Mâle", "Femelle")]:
                value = parts.pop(key)
                # "Partenaire Mâle" stands for "Partenaire", and "Mâle" for the species.
                plain = key.rsplit(" ", 1)[0] if " " in key else None
                if key.endswith("Mâle") and plain not in parts:
                    parts[plain] = value
        if len(parts) < 2 and not (len(parts) == 1 and None not in parts and len(conditions) > 1):
            continue
        species_name = entry["nameFr"]
        artwork_label = None
        if entry["artwork"]:
            stem = urllib.parse.unquote(entry["artwork"]["url"].rsplit("/", 1)[-1]).replace("_", " ")
            match = FORM_ARTWORK.fullmatch(stem)
            # "Zarbi F-RFVF.png": the form is written after the name, without brackets.
            bare = re.fullmatch(re.escape(species_name) + r" (.+)-[^.\-]+\.png", stem)
            artwork_label = match.group(2) if match else bare.group(1) if bare else None
        main_name = conditions[0] if conditions else artwork_label
        # The main form: the sprite without a form name, otherwise the one named as the form described first.
        if None in parts:
            main_key = None
        else:
            scored = sorted(((label_matches(part, main_name or ""), part) for part in parts), reverse=True)
            if not scored or scored[0][0] <= 0:
                continue
            main_key = scored[0][1]
        planned.append((entry, parts, main_key, main_name))

    # The artworks named after the forms, for the Pokémon that have some.
    artworks = {}
    for entry, *_ in planned:
        for name in wiki.image_names(f"{entry['nameFr']} ("):
            match = FORM_ARTWORK.fullmatch(name)
            if match and match.group(1) == entry["nameFr"] and match.group(3) not in OTHER_GAMES:
                artworks.setdefault(entry["_title"], []).append((match.group(2), match.group(3), name))

    chosen_files = []
    built = []
    for entry, parts, main_key, main_name in planned:
        box = boxes[entry["_title"]]
        conditions = entry["_conditions"]
        count = len(conditions)
        species_name = entry["nameFr"]
        types1 = split_forms(box.get("type1"), count)
        types2 = split_forms(box.get("type2"), count)
        heights = split_forms(box.get("taille"), count)
        masses = split_forms(box.get("poids"), count)
        talents = split_forms(box.get("talents"), count, "///")
        templates = stats_templates(pages[entry["_title"]])
        own_artworks = artworks.get(entry["_title"], [])
        main_game = entry["artwork"]["url"].rsplit("-", 1)[-1].removesuffix(".png") if entry["artwork"] else None
        forms = []
        for key, (sprite, shiny) in parts.items():
            if key == main_key:
                continue
            index = best_label(key, conditions) if key else None
            labels = [label for label, _, _ in own_artworks]
            art_index = best_label(key, labels) if key else None
            # A label that several forms fit ("Formes Gobe-Tout et Gobe-Chu") names none of them.
            def shared(label):
                return sum(1 for other in parts if other and label_matches(other, label) > 0) > 1
            if art_index is not None and shared(labels[art_index]):
                art_index = None
            if index is not None and shared(conditions[index]):
                index = None
            if index is not None:
                name = conditions[index]
            elif art_index is not None:
                name = own_artworks[art_index][0]
            elif len(key) == 1:
                # Zarbi: the letter alone, as its main form "F".
                name = key
            else:
                # Arceus Feu, Kyurem Noir, Pikachu Casquette Originale.
                name = f"{species_name} {key}"
            form = {"name": name}
            if index is not None and types1:
                types = [TYPE_NAMES.get(value, value) for value in (types1[index], types2[index] if types2 else "") if value not in ("", "-")]
                if types and types != entry["types"] and all(value in KNOWN_TYPES for value in types):
                    form["types"] = types
            elif key in KNOWN_TYPES and not conditions:
                # The plates of Arceus and the memories of Silvallié: the form is named after its type.
                form["types"] = [key]
            if index is not None and talents:
                usual, hidden = abilities(talents[index])
                if usual and usual != entry["abilities"]:
                    form["abilities"] = usual
                if usual and hidden != entry["hiddenAbility"]:
                    form["hiddenAbility"] = hidden
            if index is not None and heights and heights[index] not in ("", "-"):
                height = round(number(heights[index].rstrip("+"), entry["_title"], "taille") * 100)
                if height != entry["heightCm"]:
                    form["heightCm"] = height
            if index is not None and masses and masses[index] not in ("", "-"):
                mass = round(number(masses[index], entry["_title"], "poids") * 1000)
                if mass != entry["massG"]:
                    form["massG"] = mass
            stats = form_stats(templates, name, index, count, species_name)
            if stats and stats != entry["baseStats"]:
                form["baseStats"] = stats
            # The artwork of a main game, the one of the main form first; otherwise the sprite of Pokémon HOME.
            candidates = [item for item in own_artworks if item[0] == own_artworks[art_index][0]] if art_index is not None else []
            candidates.sort(key=lambda item: (item[1] != main_game, item[1]))
            artwork = candidates[0][2] if candidates else sprite
            form["_files"] = (artwork, shiny)
            chosen_files += [file for file in (artwork, shiny) if file]
            forms.append(form)
        # The main form too is drawn under its own name when the page shows another form first: "Lougaroc (Forme
        # Diurne)-SL.png" rather than the Forme Crépusculaire.
        main_artwork = None
        if main_name and entry["artwork"]:
            stem = urllib.parse.unquote(entry["artwork"]["url"].rsplit("/", 1)[-1]).replace("_", " ")
            shown = FORM_ARTWORK.fullmatch(stem)
            own = sorted((item for item in own_artworks if item[0] == main_name), key=lambda item: (item[1] != main_game, item[1]))
            if shown and shown.group(2) != main_name and own:
                main_artwork = own[0][2]
                chosen_files.append(main_artwork)
        # Its shiny picture too: "Sprite 0201 F chromatique HOME.png" for Zarbi, whose page shows the A.
        main_shiny = f"Sprite {entry['national']:04d} {main_name} chromatique HOME.png" if main_name else None
        if main_shiny:
            chosen_files.append(main_shiny)
        built.append((entry, forms, main_name, main_artwork, main_shiny))

    files = wiki.files(chosen_files)
    for entry, forms, main_name, main_artwork, main_shiny in built:
        if main_artwork and files.get(main_artwork):
            entry["artwork"] = files[main_artwork]
        if main_shiny and files.get(main_shiny):
            entry["shinyArtwork"] = files[main_shiny]
        for form in forms:
            artwork, shiny = form.pop("_files")
            form["artwork"] = files.get(artwork)
            form["shinyArtwork"] = files.get(shiny) if shiny else None
        # Names that the main form already has, or twice the same: once is enough.
        seen = {main_name}
        kept = []
        for form in forms:
            if form["name"] not in seen and form["artwork"]:
                seen.add(form["name"])
                kept.append(form)
        if kept:
            if main_name:
                entry["formName"] = main_name
            entry["forms"] = kept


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


REGIONAL_FORMS = ("Alola", "Galar", "Hisui", "Paldea")


def regional_anchors(entries):
    """A regional form that evolves into a species of its own comes just before it: Axoloto de Paldea before
    Terraiste, Zigzaton de Galar then Linéon de Galar before Ixon. Gives their place in the list, by identifier."""
    by_name = {entry["nameFr"]: entry for entry in entries}

    def anchor(entry, depth, seen):
        for part in re.split(r"\s*;\s*", entry.get("evolution") or ""):
            if "→" not in part:
                continue
            target = by_name.get(part.rsplit("→", 1)[1].strip())
            if not target or target["id"] in seen:
                continue
            if target["form"] is None and target["national"] != entry["national"]:
                return target["national"], depth
            if target["form"] == entry["form"]:
                found = anchor(target, depth + 1, seen | {target["id"]})
                if found:
                    return found
        return None

    places = {}
    for entry in entries:
        if entry["form"] in REGIONAL_FORMS:
            found = anchor(entry, 1, {entry["id"]})
            if found:
                national, depth = found
                places[entry["id"]] = (national, -1, -depth, entry["id"])
    return places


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
    bulbapedia = None if arguments.no_bulbapedia else Wiki(BULBAPEDIA_API, arguments.cache / "bulbapedia", pages_per_request=10)
    try:
        pages = collect_pages(wiki, arguments.names)
        boxes = read_boxes(wiki, pages)
        # A Pokémon only just revealed has no national number yet, nor an identifier on the site.
        unnumbered = [title for title in pages if national_number(boxes[title]) is None]
        for title in unnumbered:
            del pages[title]
        forms = {title: form_of(title, pages.keys()) for title in pages}
        entries = []
        by_title = {}
        # Species first: their forms take from them what their own page does not say.
        for title in sorted(pages, key=lambda title: forms[title] is not None):
            form = forms[title]
            entry = build_entry(title, pages[title], form, by_title.get(form["species"]) if form else None, boxes[title])
            entry["_species"] = form["species"] if form else None
            by_title[title] = entry
            entries.append(entry)
        add_evolutions(entries, pages)
        add_names(entries, pages, bulbapedia)
        add_images(entries, wiki)
        add_forms(entries, wiki, boxes, pages)
    except PageError as error:
        sys.exit(f"Import interrompu — {error}")

    entries.sort(key=lambda entry: entry["_order"])
    print(f"{len(entries)} Pokémon officiels lus ({wiki.requests} requêtes à Poképédia"
          + (f", {bulbapedia.requests} à Bulbapedia" if bulbapedia else "") + ") :")
    report(entries)
    if unnumbered:
        print(f"Laissés de côté, sans numéro national pour l'instant : {', '.join(sorted(unnumbered))}.")
    for entry in entries:
        for key in [key for key in entry if key.startswith("_")]:
            del entry[key]

    kept = []
    if arguments.output.exists() and not arguments.replace:
        imported = {entry["id"] for entry in entries}
        kept = [entry for entry in json.loads(arguments.output.read_text(encoding="utf-8")) if entry["id"] not in imported]
    merged = sorted(kept + entries, key=list_order)
    anchors = regional_anchors(merged)
    merged.sort(key=lambda entry: anchors.get(entry["id"]) or list_order(entry))
    arguments.output.write_text(json.dumps(merged, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{arguments.output} : {len(merged)} Pokémon officiels ({len(kept)} conservés).")


if __name__ == "__main__":
    main()
