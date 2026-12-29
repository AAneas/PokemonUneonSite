"""Lit l'onglet « 🎁Objets » du classeur (colonnes A à G) : la liste des objets que le meneur met dans le sac des joueurs.
Écrit src/data/items.json.

    python -I -X utf8 scripts/import_objets.py --workbook <export.xlsx> [--fetch-images]

Le classeur n'est jamais modifié. Colonnes : A l'emoji, B le nom français, C le nom anglais, D le prix en PtdR, E l'effet,
F le lieu d'obtention, G les ingrédients de l'atelier (« | » : ou, « + » : et). Pour la case B4, seul « Bracelet
Téra-Méga » est gardé (DOCUMENT_CODAGE.md, §17). Chaque objet reçoit une catégorie, pour les onglets du sac : le
tableur n'en a pas, elles sont proposées ici (règles ci-dessous) ; un objet qui n'entre dans aucune va dans « Divers ».

Le lien de la colonne A donne l'illustration de l'objet (champ « image », demandes du 28/12/2026) :
  - un lien qui finit par .png, .gif, .jpg ou .webp est l'image elle-même ;
  - un fichier de Google Drive s'affiche comme les illustrations des Pokémon (lh3.googleusercontent.com/d/<id>) ;
  - une page de DeviantArt ou de Danbooru n'est pas une image : avec --fetch-images, le script demande l'adresse de
    l'image à leur interface publique (oEmbed pour DeviantArt, en grande taille « fullview » ; la fiche .json du billet
    pour Danbooru, s'il est tout public). Il note alors l'image, une miniature (champ « thumbnail ») et la page d'où
    elle vient (champ « imageSource ») ;
  - tout autre lien est essayé avec --fetch-images : gardé s'il répond par une image.
Sans --fetch-images, rien n'est demandé au réseau : les images déjà trouvées sont reprises du fichier de sortie
précédent tant que le lien du classeur n'a pas changé, et les liens encore à résoudre sont listés.
"""

import argparse
import base64
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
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


IMAGE = re.compile(r"^https://\S+\.(?:png|gif|jpe?g|webp)$", re.IGNORECASE)
DRIVE_FILE = re.compile(r"^https://drive\.google\.com/file/d/([\w-]+)")
DEVIANTART = re.compile(r"^https://(?:www\.)?deviantart\.com/[^/]+/art/")
DANBOORU = re.compile(r"^https://danbooru\.donmai\.us/posts/(\d+)")
# Ce que le script dit de lui aux sites à qui il demande une image, et la pause entre deux demandes (en secondes).
USER_AGENT = "pokedex-import/1.0 (script personnel, lecture ponctuelle)"
PAUSE = 1.0


def column_links(path):
    """Les liens de la colonne A, par numéro de ligne (lus hors du mode « lecture seule », qui ne donne pas les liens)."""
    sheet = next((item for item in load_workbook(path, data_only=True).worksheets if item.title.strip() == SHEET), None)
    links = {}
    for cell in (sheet["A"] if sheet is not None else []):
        target = cell.hyperlink.target if cell.hyperlink is not None else None
        if target and target.strip():
            links[cell.row] = target.strip()
    return links


def download(url, save, method="GET"):
    """Le type et le contenu d'une réponse ; avec `save`, le contenu est aussi gardé dans ce dossier (hors du dépôt)."""
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT}, method=method)
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read() if method == "GET" else b""
        kind = response.headers.get("Content-Type", "")
    time.sleep(PAUSE)
    if save is not None and body:
        save.mkdir(parents=True, exist_ok=True)
        # Le nom du fichier : la fin de l'adresse, et une empreinte de l'adresse entière (deux demandes au même service).
        name = re.sub(r"[^A-Za-z0-9.-]+", "_", url.split("?")[0])[-100:] or "reponse"
        (save / f"{hashlib.sha1(url.encode('utf-8')).hexdigest()[:8]}-{name}").write_bytes(body)
    return kind, body


def is_image(url, save):
    """Vrai si l'adresse répond par une image (sans la télécharger quand le site accepte de ne donner que l'en-tête)."""
    try:
        kind, _ = download(url, save, "HEAD")
    except urllib.error.HTTPError as error:
        if error.code not in (403, 405):
            raise
        kind, _ = download(url, save)
    return kind.lower().startswith("image/")


def fullview(url):
    """L'image de DeviantArt dans la plus grande taille que son jeton permet : « …/v1/fill/w_1280,h_1281/…-fullview.png »
    au lieu de l'aperçu « …-pre.png » que donne oEmbed. L'adresse est rendue telle quelle si elle n'a pas cette forme."""
    try:
        payload = url.split("token=")[1].split(".")[1]
        limits = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["obj"][0][0]
        width, height = (int(str(limits[key]).lstrip("<=")) for key in ("width", "height"))
    except (IndexError, KeyError, ValueError, TypeError):
        return url
    return re.sub(r"/v1/(?:fill|fit)/w_\d+,h_\d+(?:,[^/]*)?/(.+?)-pre\.(\w+)\?",
                  lambda found: f"/v1/fill/w_{width},h_{height}/{found.group(1)}-fullview.{found.group(2)}?", url)


def resolve_image(link, save):
    """L'image d'un lien qui n'en est pas une lui-même, demandée au réseau : { image, thumbnail?, imageSource? }.
    Lève une erreur, avec sa raison, quand il n'y en a pas."""
    if DEVIANTART.match(link):
        _, body = download("https://backend.deviantart.com/oembed?format=json&url=" + urllib.parse.quote(link, safe=""), save)
        data = json.loads(body)
        if data.get("type") != "photo" or not data.get("url"):
            raise ValueError("la page de DeviantArt ne donne pas d'image")
        if data.get("safety") not in (None, "nonadult"):
            raise ValueError("image de DeviantArt réservée aux adultes")
        large = fullview(data["url"])
        if large != data["url"] and not is_image(large, save):
            large = data["url"]
        found = {"image": large, "imageSource": link}
        thumbnail = data.get("thumbnail_url_150") or data.get("thumbnail_url")
        if thumbnail:
            found["thumbnail"] = thumbnail
        return found
    post = DANBOORU.match(link)
    if post:
        _, body = download(f"https://danbooru.donmai.us/posts/{post.group(1)}.json", save)
        data = json.loads(body)
        if data.get("rating") != "g" or data.get("is_deleted") or data.get("is_banned") or not data.get("file_url"):
            raise ValueError("billet de Danbooru retiré, ou pas tout public")
        found = {"image": data["file_url"], "imageSource": link}
        if data.get("preview_file_url"):
            found["thumbnail"] = data["preview_file_url"]
        return found
    if not is_image(link, save):
        raise ValueError("le lien ne mène pas à une image")
    return {"image": link}


def images_of(links, previous, fetch, save, problems, names):
    """L'illustration de chaque ligne qui en a une : { image, thumbnail?, imageSource? } par numéro de ligne.
    `previous` : ce que le fichier de sortie précédent avait trouvé, par lien du classeur."""
    images, asked = {}, {}
    for row, link in sorted(links.items()):
        if IMAGE.match(link):
            images[row] = {"image": link}
            continue
        drive = DRIVE_FILE.match(link)
        if drive:
            images[row] = {"image": f"https://lh3.googleusercontent.com/d/{drive.group(1)}"}
            continue
        if link in previous and not fetch:
            images[row] = previous[link]
            continue
        if not fetch:
            problems.append(f"ligne {row} : « {names.get(row, '?')} » sans image, lien à résoudre avec --fetch-images ({link})")
            continue
        if link not in asked:
            try:
                asked[link] = resolve_image(link, save)
            except (urllib.error.URLError, ValueError, KeyError, json.JSONDecodeError, TimeoutError) as error:
                asked[link] = f"{type(error).__name__} : {error}"
        if isinstance(asked[link], dict):
            # Toujours dans le même ordre, trouvé à l'instant ou repris du fichier précédent.
            images[row] = {key: asked[link][key] for key in ("image", "thumbnail", "imageSource") if asked[link].get(key)}
        else:
            problems.append(f"ligne {row} : « {names.get(row, '?')} » sans image ({asked[link]} ; {link})")
    return images


def previous_images(path):
    """Les images du fichier de sortie précédent, par lien du classeur : la page d'où elles viennent, ou l'image même."""
    try:
        items = json.loads(path.read_text(encoding="utf-8")).get("items", [])
    except (OSError, ValueError):
        return {}
    found = {}
    for item in items:
        if item.get("image"):
            found[item.get("imageSource") or item["image"]] = {key: item[key] for key in ("image", "thumbnail", "imageSource") if item.get(key)}
    return found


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
    parser.add_argument("--fetch-images", action="store_true",
                        help="demande au réseau les images des liens qui mènent à une page (DeviantArt, Danbooru…)")
    parser.add_argument("--save-responses", type=Path, default=None,
                        help="dossier vide, hors du dépôt, où garder ce que le réseau a répondu")
    args = parser.parse_args()

    book = load_workbook(args.workbook, read_only=True, data_only=True)
    sheet = next((item for item in book.worksheets if item.title.strip() == SHEET), None)
    if sheet is None:
        sys.exit(f"Onglet « {SHEET} » introuvable.")
    items, seen, problems, ct = [], set(), [], None
    rows = list(enumerate(sheet.iter_rows(min_row=2, max_col=7, values_only=True), 2))
    images = images_of(column_links(args.workbook), previous_images(args.output), args.fetch_images, args.save_responses, problems,
                       {number: clean(row[1]) for number, row in rows if len(row) > 1 and clean(row[1])})
    for number, row in rows:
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
        # L'illustration : l'image, puis sa miniature et la page d'où elle vient quand le lien n'est pas l'image même.
        item.update(images.get(number, {}))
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
