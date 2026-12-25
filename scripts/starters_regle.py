"""Compare la liste « Starters possibles » avec la règle des Pokémon de départ, et ajoute à src/data/starters.json
les Pokémon officiels et de Sinnoh que la règle retient.

La règle : n'importe quel Pokémon, de Uneon ou non, qui n'est ni évolué, ni légendaire, ni fabuleux, ni paradoxe,
ni Ultra-Chimère, ni Type:0, ni un Métamorph de Uneon. Les Méga-Évolutions, formes Gigamax et fusions ne sont pas
des Pokémon de départ.

    python -I -X utf8 scripts/starters_regle.py

starters.json : les Pokémon de Uneon sont ceux de la liste (scripts/starters_liste.txt, copie de la liste en tête du
document « Scénario », qui fait foi) ; ceux de Sinnoh et les officiels viennent de la règle ("source": "règle").
Une forme de jour ou de nuit porte l'identifiant de l'autre ("dayNight"), pour le bouton qui passe de l'une à l'autre.
"""

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import extract_a_coder as base  # noqa: E402

# Pokémon Paradoxe : officiels.json ne les marque pas (les légendaires, fabuleux et Ultra-Chimères le sont).
PARADOX = set(range(984, 996)) | {1005, 1006, 1009, 1010, 1020, 1021, 1022, 1023}
# Évolutions que officiels.json ne donne pas : Poltchageist → Théffroyable.
MISSING_EVOLVED = {1013}
# Lignées propres au classeur : Packdeux (9997) → Combassecour ou Mairecotte (9998) → Cocombattant ou Grêlotte (9999).
WORKBOOK_EVOLVED = {9998, 9999}
# Formes d'état, écartées (décision du 25/12/2026) : brûlées, glacées, empoisonnées, électrifiées, puis les Motisma
# de jeu vidéo, les Morphéo de météo et les Tapatoès à pierre (tout identifiant de ces espèces qui porte une lettre).
STATE_WORDS = ("brule", "enflamme", "allume", "grille", "glace", "gele", "empoisonne", "empoisone", "electrifie")
STATE_SPECIES = {479, 351, 931}
TYPE_NULL = 772
DITTO = 132
REGIONAL = ("Alola", "Galar", "Hisui", "Paldea")


class Rule:
    def __init__(self, pokedex):
        self.pokedex = pokedex
        evolutions = json.loads((base.DATA / "evolutions.json").read_text(encoding="utf-8"))
        self.evolved = {target for targets in evolutions.values() for target in targets} | MISSING_EVOLVED
        self.species = {entry["national"]: entry for entry in pokedex.officials if entry["form"] is None}
        # "U357-1", Petiplant: a Pokémon of Uneon that evolves into number 357, which is therefore evolved there.
        self.preceded = {}
        for entry in pokedex.workbook:
            parsed = self.parse(entry)
            if parsed and parsed[2] is not None:
                self.preceded.setdefault((entry["category"], parsed[1]), set()).add(parsed[2])

    @staticmethod
    def parse(entry):
        """(prefix, national, steps before the species or None, rest) of an identifier of the workbook."""
        match = re.match(r"^[US]([A-Z]*)(\d+)(?:-(\d+)(?![a-z]))?(.*)$", entry["id"])
        if not match:
            return None
        return match.group(1), int(match.group(2)), int(match.group(3)) if match.group(3) else None, match.group(4)

    def national_reason(self, national):
        species = self.species.get(national)
        if national > 1025 and national not in WORKBOOK_EVOLVED | {9997}:
            return "lignée évolutive incomplète"
        if national in WORKBOOK_EVOLVED:
            return "évolué"
        if national == TYPE_NULL:
            return "Type:0"
        if national in PARADOX:
            return "paradoxe"
        if species and species["legendary"]:
            return "légendaire, fabuleux ou Ultra-Chimère"
        if national in self.evolved:
            return "évolué"
        return None

    def workbook_reason(self, entry):
        """Why a Pokémon of the workbook is not a starter, or None when the rule keeps it."""
        parsed = self.parse(entry)
        if parsed is None:
            return "identifiant illisible"
        prefix, national, before, rest = parsed
        if prefix:
            return "Méga-Évolution, Gigamax ou autre transformation"
        if any(mark in rest for mark in "+&/"):
            return "évolution ou fusion propre au classeur"
        if national == DITTO and entry["category"] == "uneon":
            return "Métamorph de Uneon"
        if base.fold(entry["nameFr"]).startswith("metamorph") and entry["category"] == "uneon":
            return "Métamorph de Uneon"
        words = base.fold(entry["nameFr"]).split()
        if (national in STATE_SPECIES and rest) or any(word in STATE_WORDS for word in words[1:]):
            return "forme d'état (brûlée, glacée, météo, pierre…)"
        reason = self.national_reason(national)
        if before is not None:
            # A pre-evolution of the workbook: only the earliest one is not evolved.
            earliest = max(self.preceded[(entry["category"], national)])
            if before < earliest:
                return "évolué"
            return reason if reason and reason != "évolué" else None
        if (entry["category"], national) in self.preceded:
            return "évolué (pré-évolution propre au classeur)"
        return reason

    def official_reason(self, entry):
        if entry["form"] is not None and entry["form"] not in REGIONAL:
            return "Méga-Évolution, Gigamax ou autre transformation"
        return self.national_reason(entry["national"])


def shown(entry):
    return f"{entry['nameFr']} ({'/'.join(entry['types']) or 'sans type'}) [{entry['id']}]"


def read_list(path, pokedex):
    lines = path.read_text(encoding="utf-8").splitlines()
    section = next((line for line in lines if len(base.MARK.findall(line)) > 50), None)
    if section is None:
        sys.exit(f"{path} : aucune liste de Pokémon numérotés.")
    report = base.Report()
    forms = base.parse_numbered_list(base.clean_text(section), default_uneon=True)
    linked = [(base.link_form(pokedex, form, report, "liste"), form) for form in forms]
    return [result | {"text": form["text"]} for result, form in linked if result], report


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--list", type=Path, default=Path(__file__).with_name("starters_liste.txt"),
                        help="fichier qui contient la liste « Starters possibles »")
    parser.add_argument("--starters", type=Path, default=base.DATA / "starters.json")
    parser.add_argument("--report", type=Path, default=Path(__file__).with_suffix(".rapport.md"))
    args = parser.parse_args()

    pokedex = base.Pokedex()
    rule = Rule(pokedex)
    by_id = {entry["id"]: entry for entry in pokedex.workbook}
    listed, list_report = read_list(args.list, pokedex)
    every_id = {identifier for entry in listed for identifier in entry["ids"]}
    # "132-Métamorph pas de Uneon": the list may name an official Pokémon, which the rule reads further down.
    listed_ids = every_id & set(by_id)
    listed_officials = [entry for entry in pokedex.officials if entry["id"] in every_id - listed_ids]

    uneon = [entry for entry in pokedex.workbook if entry["category"] == "uneon"]
    kept = [entry for entry in uneon if rule.workbook_reason(entry) is None]
    kept_ids = {entry["id"] for entry in kept}
    listed_nationals = {rule.parse(by_id[identifier])[1] for identifier in listed_ids if identifier in by_id}

    refused = [(by_id[identifier], rule.workbook_reason(by_id[identifier]))
               for identifier in sorted(listed_ids - kept_ids, key=lambda value: by_id[value]["sourceRow"])]
    absent = [entry for entry in kept if entry["id"] not in listed_ids]
    absent_species = [entry for entry in absent if rule.parse(entry)[1] not in listed_nationals]
    absent_forms = [entry for entry in absent if rule.parse(entry)[1] in listed_nationals]
    unknown = [entry for entry in kept if rule.parse(entry)[1] not in rule.species]

    sinnoh = [entry for entry in pokedex.workbook
              if entry["category"] == "sinnoh" and rule.workbook_reason(entry) is None]
    officials = [entry for entry in pokedex.officials if rule.official_reason(entry) is None]

    # Day and night forms of one species: each one names the other.
    twins = {}
    for entry in pokedex.workbook:
        parsed, name = rule.parse(entry), base.fold(entry["nameFr"])
        moment = "day" if " de jour" in name else "night" if " de nuit" in name else None
        if parsed and moment and not parsed[0] and rule.workbook_reason(entry) is None:
            key = (entry["category"], parsed[1], parsed[2], name.split(" de jour")[0].split(" de nuit")[0])
            twins.setdefault(key, {"day": [], "night": []})[moment].append(entry["id"])
    day_night = {identifier: pair for pair in twins.values() if pair["day"] and pair["night"]
                 for identifier in pair["day"] + pair["night"]}
    from_list = [entry | {"category": "uneon" if entry["ids"][0] in by_id else "official", "source": "liste"}
                 | ({"dayNight": day_night[entry["ids"][0]]} if entry["ids"][0] in day_night else {})
                 for entry in listed]
    lone = [entry for entry in listed if any(word in base.fold(entry["pokedexName"]) for word in (" de jour", " de nuit"))
            and entry["ids"][0] not in day_night]
    added = [{"name": entry["nameFr"], "types": entry["types"], "ids": [entry["id"]], "pokedexName": entry["nameFr"],
              "category": category, "source": "règle"}
             for category, entries in (("sinnoh", sinnoh), ("official", officials)) for entry in entries]
    named = {entry["ids"][0] for entry in from_list}
    merged = from_list + [entry for entry in added if entry["ids"][0] not in named]
    args.starters.write_text(base.dump(merged) + "\n", encoding="utf-8")

    lines = ["# Pokémon de départ : la liste comparée à la règle", "",
             "Écrit par `scripts/starters_regle.py`.", "",
             "La règle : n'importe quel Pokémon, de Uneon ou non, ni évolué, ni légendaire, ni fabuleux, ni paradoxe, "
             "ni Ultra-Chimère, ni Type:0, ni Métamorph de Uneon. Les Méga-Évolutions, formes Gigamax et fusions "
             "sont écartées. « Évolué » se lit dans les jeux officiels (`evolutions.json`), sauf quand le classeur "
             "donne une pré-évolution (« 357-1 ») ou une évolution (« 778+1 ») qui lui est propre.", "",
             "## Comptes", "",
             f"- Liste « Starters possibles » : {len(listed)} formes, {len(listed_ids)} identifiants.",
             f"- Règle, Pokémon de Uneon : {len(kept)} formes ; {len(kept_ids & listed_ids)} sont dans la liste.",
             f"- Règle, Pokémon de Sinnoh : {len(sinnoh)} ; Pokémon officiels : {len(officials)} "
             f"(ajoutés à `starters.json`, `\"source\": \"règle\"`).",
             "", f"## Dans la liste, mais écartés par la règle ({len(refused)})", ""]
    lines += [f"- {shown(entry)} : {reason}" for entry, reason in refused] or ["Aucun."]
    lines += ["", f"## Retenus par la règle, espèce absente de la liste ({len(absent_species)})", ""]
    lines += [f"- {shown(entry)}" for entry in absent_species] or ["Aucun."]
    lines += ["", f"## Retenus par la règle, autre forme d'une espèce de la liste ({len(absent_forms)})", ""]
    lines += [f"- {shown(entry)}" for entry in absent_forms] or ["Aucun."]
    paired = [entry for entry in from_list if "dayNight" in entry]
    missing_twin = [entry for entry in paired
                    if not set(entry["dayNight"]["day"] + entry["dayNight"]["night"]) <= listed_ids]
    lines += ["", f"## Formes de jour et de nuit ({len(paired)} formes de la liste avec bouton)", "",
              "Formes de la liste dont l'autre moitié n'est pas dans la liste (le bouton y mène quand même) :", ""]
    lines += [f"- {entry['pokedexName']} [{entry['ids'][0]}]" for entry in missing_twin] or ["Aucune."]
    lines += ["", "Formes « de jour » ou « de nuit » de la liste sans autre moitié dans le Pokédex :", ""]
    lines += [f"- {entry['pokedexName']} [{entry['ids'][0]}]" for entry in lone] or ["Aucune."]
    lines += ["", f"## Pokémon officiels nommés par la liste ({len(listed_officials)})", ""]
    lines += [f"- {shown(entry)} : {rule.official_reason(entry) or 'retenu par la règle'}"
              for entry in listed_officials] or ["Aucun."]
    lines += ["", f"## Retenus sans numéro national connu ({len(unknown)})", "",
              "La règle ne peut pas savoir s'ils sont évolués ou légendaires.", ""]
    lines += [f"- {shown(entry)}{' (dans la liste)' if entry['id'] in listed_ids else ''}" for entry in unknown] or ["Aucun."]
    for title, items in (("Noms de la liste introuvables dans le Pokédex", list_report.missing),
                         ("Noms de la liste qui désignent plusieurs Pokémon", list_report.ambiguous),
                         ("Types de la liste différents de ceux du Pokédex", list_report.types)):
        lines += ["", f"## {title} ({len(items)})", ""]
        lines += [f"- {item}" for item in items] or ["Aucun."]
    lines += ["", f"## Pokémon de Sinnoh retenus ({len(sinnoh)})", ""]
    lines += [f"- {shown(entry)}" for entry in sinnoh]
    lines += ["", f"## Pokémon officiels retenus ({len(officials)})", "",
              ", ".join(f"{entry['nameFr']} [{entry['id']}]" for entry in officials)]
    args.report.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"liste : {len(listed)} formes ; règle Uneon : {len(kept)} ; écartés : {len(refused)} ; "
          f"espèces absentes : {len(absent_species)} ; autres formes : {len(absent_forms)} ; "
          f"Sinnoh : {len(sinnoh)} ; officiels : {len(officials)} ; starters.json : {len(merged)}")


if __name__ == "__main__":
    main()
