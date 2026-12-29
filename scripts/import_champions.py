"""Les équipes des champions d'arène, tirées de Pokemon_idees.txt (lignes 840 à 1 570), vers src/data/champions.json.

Proposition du 28/12/2026 (questionnaire 112 : « les équipes manquantes seront proposées par Claude puis validées par
l'utilisateur ») : pour chaque champion, son équipe d'arène, ses remplaçants (entre parenthèses dans le fichier) et sa
« vraie équipe », chaque Pokémon retrouvé dans le Pokédex du site par son numéro et ses types. Le fichier ne donne qu'un
niveau par équipe ; l'équipe selon le nombre de badges du challenger est calculée par le site (src/domain/rules/gym.ts).
S'y ajoutent la rivale qui propose le combat de la 1re arène à la place du champion, et l'illustration de chacun.

Lancer depuis la racine du dépôt :  python -I -X utf8 scripts/import_champions.py
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "Pokemon_idees.txt"
POKEDEX = ROOT / "src" / "data" / "pokedex.json"
TARGET = ROOT / "src" / "data" / "champions.json"

# Le titre de chaque équipe dans le fichier, et ce que la documentation dit du champion (4-annexes.md, arènes ; slice 18
# pour les badges ; Pokemon_idees.txt pour les types Téra).
CHAMPIONS = [
    ("solal", "Solal", 1, "Coin Plante-au-feu", "Piment", ["Eau", "Feu", "Plante"], r"^Équipe Champion Eau/Feu/Plante \(Solal\)"),
    ("dwayne", "Dwayne", 2, "Regroupement Chantier", "Fossile", ["Roche", "Sol", "Acier"], r"^Équipe champion roche \(Dwayne\)"),
    ("charles", "Charles", 2, "Regroupement Chantier", "Mineur", ["Roche", "Sol", "Acier"], r"^Équipe champion acier \(Charles\)"),
    ("limus", "Limus", 3, "Côte Eau", "Boue", ["Sol", "Eau", "Combat"], r"^Équipe champion sol \(Limus\)"),
    ("bastien", "Bastien", 3, "Côte Eau", "Poing", ["Sol", "Eau", "Combat"], r"^Équipe champion combat \(Bastien\)"),
    ("eole", "Éole/Carolina", 4, "Val Sahérienne", "Valkyrie", ["Vol", "Dragon"], r"^Équipe championne vol \(Éole/Carolina\)"),
    ("drago", "Drago/Roy", 4, "Val Sahérienne", "Draconique", ["Vol", "Dragon"], r"^Équipe champion dragon \(Roy/Drago\)"),
    ("marie-line", "Marie-Line", 5, "Bourgade Âge-Lointain", "Pixie", ["Fée", "Vol", "Poison"], r"^Équipe champion fée \(Marie-Line\)"),
    ("jeannine", "Jeannine", 5, "Bourgade Âge-Lointain", "Kunai", ["Fée", "Poison"], r"^Équipe championne poison \(Jeannine\)"),
    ("wayne", "Wayne", 6, "Cité Les Viseurs", "Cinéma", ["Ténèbres", "Combat", "Normal", "Spectre"], r"^Équipe champion ténèbres \(Wayne\)"),
    ("violette", "Violette", 6, "Cité Les Viseurs", "Papillon", ["Insecte", "Plante"], r"^Équipe champion insecte \(Violette\)"),
    ("polaris", "Polaris", 7, "Commune Hiver", "Diadème", ["Glace", "Eau"], r"^Équipe championne glace \(Polaris\)"),
    ("inezia", "Inezia", 7, "Commune Hiver", "Microphone", ["Électrique", "Acier"], r"^Équipe championne électrique \(Inezia\)"),
    ("adele-artheon", "Adèle et Arthéon", 8, "Hameau Diable", "Masque", None, r"^Équipe champions spectre \(Adèle\) et normal \(Arthéon\)"),
    ("levy-tatia", "Lévy et Tatia", 8, "Hameau Diable", "Pensées", None, r"^Équipe champions psy \(Lévy et Tatia\)"),
]

# Un rival propose le combat d'une arène à la place de son champion (questionnaires 145 et 146). Demande du 28/12/2026 :
# Rose à la 1re arène, avec ses propres Pokémon de sa première équipe s'ils sont d'un type de l'arène (Eau, Plante ou
# Feu), puis les Pokémon de Solal. Le fichier ne lui donne pas de « vraie équipe ».
RIVALS = [
    ("rose", "Rose", "solal", r"^Équipe de la rivale \(Rose\) au fil de l'aventure"),
]

# Les Pokémon qu'un rival n'a pas encore à la première arène : Rose capture Mammochon après son combat d'arène (réponse
# du 29/12/2026).
NOT_YET = {"U473"}

# Les illustrations des champions : les fichiers du dossier Drive des personnages (demande du 28/12/2026), par leur
# identifiant seulement, jamais par leur nom ; deux pour un champion à deux visages, aucune quand le dossier n'en a pas
# (Lévy et Tatia) : le site écrit alors ses initiales.
ART = {
    "solal": ["1V11p24GLTucw3Mexst1trJBhtg1jrZRi"],
    "rose": ["1ngFa8JE6GKIYwLIPyhyfda_kebgVqEon"],
    "dwayne": ["12pjr_NK9_CTA_6aKOl_H-01ny2y-XgRw"],
    "charles": ["1pnmg_rJ7i6j3UmZKtJqdzghQlYcQvKH8"],
    "limus": ["1viO8SutDqu7BDKL2pBiNOOyk9dO0N3Kp"],
    "bastien": ["1qCZDS_TjQken2LKrOSS6htGAEvhk4lrW"],
    "eole": ["12-uXZgnR6SHi6a3qWN_CObv-pI4IDCfd", "1Wte1s1QsiC44V-Rh57cr2uDdAJRyToOI"],
    "drago": ["1noc7GKGDFW6mylGaGjvFHcF5oRhn-NUU", "10dKAFIVZUrPjHeS186U5OMxD6bXEimR2"],
    "marie-line": ["1gdTGUY5kPb2rNrlFAprPZWa7Ah3KfolF"],
    "jeannine": ["1HiSV9Usl5KH5hOKfH_msAEjE0OU2uC3a"],
    "wayne": ["1n32vF7_o8dTLoY474sak1ZbPhaHGleKO"],
    "violette": ["1HCg4Kz1FeP9jirEjOCAl0XRdxCw8EtXn"],
    "polaris": ["1cfFV8qEN6Cjz1IHjh4GrIVXbGQ3maPLQ"],
    "inezia": ["1pmUZExKio6XIzlWUcJTN3cF1MSv3qI8U"],
    "adele-artheon": ["1Cqpmr-vBfBQHgeBRbK947LCNLZp45FCd"],
}

# « 027-Sabelette de Uneon (roche/sol) », « 354*-[Méga-]Marionnetriste (spectre) », « 618-Limonde (sol/plante) ».
POKEMON = re.compile(r"(\d{3})\*?-(\[Méga-\])?\s*([^()\[\]/\d][^()\[\]]*?)\s*\(([a-zà-ÿé.\s/]+)\)", re.IGNORECASE)
STOP = re.compile(r"^(Équipe |Retour |Route |Détour |Lorsque |Dans |Une fois |Là, |À partir )")


def plain(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text.lower()) if unicodedata.category(c) != "Mn").strip()


def find(pokedex, number: str, name: str, types: list[str]):
    """The form of the Pokédex: by its number, then its types, then its name (sex, form)."""
    n = int(number)
    region = "S" if "de sinnoh" in plain(name) else "U"
    pattern = re.compile(rf"^{region}{n}([a-zA-Z]{{1,2}}|-\d)?$")
    candidates = [entry for entry in pokedex if pattern.match(entry["id"]) and entry.get("baseStats")]
    if not candidates and region == "S":
        candidates = [entry for entry in pokedex if re.match(rf"^U{n}([a-zA-Z]{{1,2}}|-\d)?$", entry["id"]) and entry.get("baseStats")]
    if not candidates:
        return None
    wanted = sorted(plain(t) for t in types)
    by_types = [entry for entry in candidates if sorted(plain(t) for t in entry["types"]) == wanted]
    pool = by_types or candidates
    words = [w for w in plain(name).replace(" de uneon", "").split() if w not in {"de", "uneon", "forme"}]
    named = [entry for entry in pool if all(w.rstrip("s") in plain(entry["nameFr"]) for w in words[1:])]
    return (named or pool)[0]


def block_lines(lines, start):
    """The lines of a team block: until the next title of the scenario."""
    out = []
    for line in lines[start + 1:]:
        if STOP.match(line.strip()):
            break
        out.append(line.rstrip("\n"))
    return out


def parse_block(pokedex, lines):
    """The team of the arena, its substitutes (between brackets) and the « vraie équipe » of a block."""
    team, alternates, true_team, missing = [], [], [], []
    section = "team"
    level = None
    depth = False
    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line.lower().startswith("vraie équipe"):
            section, depth = "true", False
            continue
        found = re.match(r"^~?\s*Nv\s*(\d+)", line)
        if found and level is None:
            level = int(found.group(1))
            # Inezia: « ~Nv 73 et vraie équipe », a single list for both.
            if "vraie équipe" in line.lower():
                section = "both"
            continue
        numbered = re.match(r"^\d+[a-z]?\.\s", line) is not None
        if line.startswith("(") and not numbered:
            depth = True
        for index, match in enumerate(POKEMON.finditer(line)):
            entry = find(pokedex, match.group(1), match.group(3), re.split(r"[/.]", match.group(4)))
            if entry is None:
                missing.append(f"{match.group(1)}-{match.group(3).strip()}")
                continue
            item = {"id": entry["id"], **({"mega": True} if match.group(2) else {})}
            main = index == 0 and not depth and (numbered or section == "both")
            if not main:
                # A substitute: in the list between brackets, or written after the Pokémon it may replace.
                if section != "true":
                    alternates.append(item)
                continue
            if section in ("team", "both"):
                team.append(item)
            if section in ("true", "both"):
                true_team.append(item)
        if depth and line.endswith("))"):
            depth = False
    return level, team, alternates, true_team, missing


def parse_rival(pokedex, lines, types):
    """The first team of a rival: the first Pokémon of each line, kept when it has a type of the arena.

    Its numbered Pokémon, then those written between brackets (its substitutes).
    """
    wanted = {plain(t) for t in types}
    main, extra, missing = [], [], []
    for raw in lines:
        line = raw.strip()
        if not line:
            if main or extra:
                break
            continue
        match = POKEMON.search(line)
        if not match:
            continue
        entry = find(pokedex, match.group(1), match.group(3), re.split(r"[/.]", match.group(4)))
        if entry is None:
            missing.append(f"{match.group(1)}-{match.group(3).strip()}")
            continue
        if entry["id"] in NOT_YET:
            continue
        if not wanted & {plain(t) for t in entry["types"]}:
            continue
        (main if re.match(r"^\d+[a-z]?\.\s", line) else extra).append({"id": entry["id"]})
    return main, extra, missing


def without_doubles(members):
    """Each Pokémon once, in its order."""
    seen, out = set(), []
    for member in members:
        if member["id"] not in seen:
            seen.add(member["id"])
            out.append(member)
    return out


def main() -> int:
    pokedex = json.loads(POKEDEX.read_text(encoding="utf-8"))
    lines = SOURCE.read_text(encoding="utf-8").splitlines()
    champions, missing_all = [], []
    for key, name, arena, city, badge, tera, title in CHAMPIONS:
        start = next((i for i, line in enumerate(lines) if re.match(title, line.strip())), None)
        if start is None:
            print(f"Titre introuvable : {name}", file=sys.stderr)
            return 1
        level, team, alternates, true_team, missing = parse_block(pokedex, block_lines(lines, start))
        missing_all += [f"{name} : {m}" for m in missing]
        champions.append({
            "id": key, "name": name, "arena": arena, "city": city, "badge": badge,
            "tera": tera if tera is not None else "tout", "level": level,
            "team": team, "alternates": [a for a in alternates if a["id"] not in {t["id"] for t in team}],
            "trueTeam": true_team,
        })
    for key, name, stands, title in RIVALS:
        host = next(champion for champion in champions if champion["id"] == stands)
        start = next((i for i, line in enumerate(lines) if re.match(title, line.strip())), None)
        if start is None:
            print(f"Titre introuvable : {name}", file=sys.stderr)
            return 1
        main_team, extra, missing = parse_rival(pokedex, lines[start + 1:], host["tera"])
        missing_all += [f"{name} : {m}" for m in missing]
        if not main_team:
            print(f"Aucun Pokémon d'un type de l'arène : {name}", file=sys.stderr)
            return 1
        # Its own Pokémon first, then those of the champion it stands for.
        own = {member["id"] for member in main_team}
        champions.insert(champions.index(host) + 1, {
            "id": key, "name": name, "arena": host["arena"], "city": host["city"], "badge": host["badge"],
            "tera": host["tera"], "level": host["level"], "team": main_team,
            "alternates": [m for m in without_doubles([*extra, *host["team"], *host["alternates"]]) if m["id"] not in own],
            "trueTeam": [], "standsFor": stands,
        })
    for champion in champions:
        if champion["id"] in ART:
            champion["art"] = ART[champion["id"]]
    # Unix line ends, as the other data files of the site, whatever the machine that runs the script.
    TARGET.write_text(json.dumps({
        "note": "Proposition du 28/12/2026 tirée de Pokemon_idees.txt (équipe d'arène, remplaçants, vraie équipe), à valider par l'utilisateur (questionnaire 112).",
        "champions": champions,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    for champion in champions:
        print(f"{champion['arena']} {champion['name']} niv. {champion['level']} : équipe {len(champion['team'])}, remplaçants {len(champion['alternates'])}, vraie équipe {len(champion['trueTeam'])}")
    for line in missing_all:
        print(f"introuvable : {line}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
