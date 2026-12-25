"""Builds src/data/evolutions.json from src/data/officiels.json: for each national number, the national numbers of the
Pokémon it evolves into in the official games ("1": [2], "133": [134, 135, …]). The Pokédex draws the evolution chain
of a Pokémon of the workbook from it, without downloading the official Pokémon.

    python -I -X utf8 scripts/build_evolutions.py --officiels src/data/officiels.json --output src/data/evolutions.json
"""

import argparse
import json
import re
from pathlib import Path


def targets(evolution):
    """The names after the arrows: "Nv16 → Herbizarre ; Pierre Eau → Aquali" gives Herbizarre and Aquali."""
    found = []
    for part in re.split(r"\s*;\s*", evolution or ""):
        if "→" in part:
            found.append(part.rsplit("→", 1)[1].strip())
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--officiels", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    arguments = parser.parse_args()

    officials = json.loads(arguments.officiels.read_text(encoding="utf-8"))
    national_of = {official["nameFr"]: official["national"] for official in officials}
    evolutions = {}
    # Species and regional forms (Miaouss de Galar evolves into Berserkatt); not the Mega and Gigantamax forms.
    for official in officials:
        if official["form"] not in (None, "Alola", "Galar", "Hisui", "Paldea"):
            continue
        for name in targets(official["evolution"]):
            national = national_of.get(name)
            if national is None:
                print(f"  {official['nameFr']} : évolution inconnue « {name} »")
                continue
            if national == official["national"]:
                continue
            numbers = evolutions.setdefault(str(official["national"]), [])
            if national not in numbers:
                numbers.append(national)
    ordered = {key: sorted(value) for key, value in sorted(evolutions.items(), key=lambda item: int(item[0]))}
    arguments.output.write_text(json.dumps(ordered, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{arguments.output} : {len(ordered)} Pokémon qui évoluent.")


if __name__ == "__main__":
    main()
