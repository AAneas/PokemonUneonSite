import { useEffect, useMemo, useState, type FormEvent } from "react";
import { sexOf } from "../combat/combatData";
import { ComboBox, type ComboOption } from "../components/ComboBox";
import { Required } from "../components/Required";
import { ENCOUNTER_ZONES, firstZone, PLACE_LABELS, isRestricted, zonesOfScenario } from "../data/encounterRules";
import { parseSourceId, requestOfficials, usePokedex } from "../data/pokemonData";
import { sexOptions } from "../domain/character";
import type { ChosenEncounter, EncounterPlace, PokemonSex, Scenario } from "../types";
import type { PokemonEntry } from "../types/pokemon";

/**
 * A game master chooses who meets which Pokémon, instead of the dice (demand of 30/12/2026, migration 0020): a character
 * of the table and a Pokémon of the Pokédex, which becomes the encounter of the table. On the page of the table, and in
 * « Combat de la table ».
 */

const labelOf = (pokemon: PokemonEntry) => `${pokemon.nameFr} [${pokemon.id}]`;
const SEXES: Record<PokemonSex, string> = { m: "♂️ Mâle", f: "♀️ Femelle" };

export default function ChosenEncounterForm({ characters, scenario = "campagne", zone: tableZone, busy, onStart, onPokedex }: {
  characters: ReadonlyArray<{ id: string; name: string }>;
  scenario?: Scenario;
  /** The zone the table is in: the first one offered. */
  zone?: string;
  busy: boolean;
  onStart: (chosen: ChosenEncounter) => void;
  /** Opens the Pokédex to choose the Pokémon there; none: it is chosen in the list alone. */
  onPokedex?: (pokemonId: string, onPick: (pokemonId: string) => void) => void;
}) {
  const { pokedex } = usePokedex();
  useEffect(() => requestOfficials(), []);
  // Without its statistics, a Pokémon could not fight.
  const offered = useMemo(() => pokedex.filter((pokemon) => pokemon.baseStats?.length === 6), [pokedex]);
  const options = useMemo<ComboOption[]>(() => offered.map((pokemon) => ({ value: labelOf(pokemon), emoji: pokemon.emoji ?? undefined })), [offered]);
  const byLabel = useMemo(() => new Map(offered.map((pokemon) => [labelOf(pokemon), pokemon])), [offered]);
  const [characterId, setCharacterId] = useState("");
  const character = characters.find((one) => one.id === characterId) ?? characters[0];
  const [query, setQuery] = useState("");
  const pokemon = byLabel.get(query);
  const [level, setLevel] = useState("5");
  const levelValue = Number(level);
  const [chosenSex, setSex] = useState<PokemonSex | "">("");
  const [shiny, setShiny] = useState(false);
  const [zoneId, setZoneId] = useState("");
  // The table went elsewhere: so do its encounters.
  useEffect(() => setZoneId(""), [tableZone]);
  const zone = zonesOfScenario(scenario).find((one) => one.id === zoneId) ?? firstZone(scenario, tableZone) ?? ENCOUNTER_ZONES[0];
  const [chosenPlace, setPlace] = useState<EncounterPlace>("herbes");
  const place = zone.places.includes(chosenPlace) ? chosenPlace : zone.places[0];
  const [period, setPeriod] = useState<"jour" | "nuit">("jour");

  // A form whose name tells its sex (« Zigzaton femelle ») has that one only.
  const named: PokemonSex | null = !pokemon ? null : / mâle\b|♂/.test(pokemon.nameFr) ? "m" : / femelle\b|♀/.test(pokemon.nameFr) ? "f" : null;
  const sexes = named ? [named] : sexOptions(pokemon?.species?.femaleRatio);
  const sex = chosenSex && sexes.includes(chosenSex) ? chosenSex : "";
  const levelGood = Number.isInteger(levelValue) && levelValue >= 1 && levelValue <= 100;
  const missing = !character ? "Aucun personnage ne joue à cette table." : !pokemon ? "Choisissez un Pokémon dans la liste." : !levelGood ? "Le niveau va de 1 à 100." : "";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || missing || !pokemon || !character) return;
    onStart({
      characterId: character.id, zone: zone.id, place, period, formId: pokemon.id, level: levelValue, sex: sexOf(pokemon, pokemon.species, sex || null), shiny,
      types: pokemon.types.slice(0, 2), restricted: isRestricted(pokemon.species?.legendary === true, parseSourceId(pokemon.sourceId)?.national),
    });
  };
  return (
    <form className="encounter-chosen" aria-label="Choisir le Pokémon rencontré" onSubmit={submit}>
      <label>Dresseur
        <select value={character?.id ?? ""} onChange={(event) => setCharacterId(event.target.value)}>
          {characters.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
        </select>
      </label>
      <div className="encounter-chosen-pokemon">
        <span>Pokémon <Required /></span>
        <ComboBox
          ariaLabel="Pokémon rencontré" value={query} options={options} placeholder="Un Pokémon du Pokédex" onChange={setQuery}
          after={onPokedex && (
            <button type="button" className="secondary combat-pokedex-button" aria-label="Choisir dans le Pokédex" title="Choisir dans le Pokédex"
              onClick={() => onPokedex(pokemon?.id ?? offered[0]?.id ?? "", (id) => {
                const found = offered.find((one) => one.id === id);
                if (found) setQuery(labelOf(found));
              })}>📕</button>
          )}
        />
      </div>
      <label>Niveau
        <input type="number" min={1} max={100} value={level} onChange={(event) => setLevel(event.target.value)} />
      </label>
      <label>Sexe
        <select value={sexes.length === 1 ? sexes[0] : sex} onChange={(event) => setSex(event.target.value as PokemonSex | "")}>
          {sexes.length > 1 && <option value="">Au hasard</option>}
          {sexes.map((one) => <option key={one} value={one}>{SEXES[one]}</option>)}
        </select>
      </label>
      <label>Zone
        <select value={zone.id} onChange={(event) => setZoneId(event.target.value)}>
          {zonesOfScenario(scenario).map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
        </select>
      </label>
      <label>Lieu
        <select value={place} onChange={(event) => setPlace(event.target.value as EncounterPlace)}>
          {zone.places.map((one) => <option key={one} value={one}>{PLACE_LABELS[one]}</option>)}
        </select>
      </label>
      <label>Moment
        <select value={period} onChange={(event) => setPeriod(event.target.value as "jour" | "nuit")}>
          <option value="jour">Jour</option>
          <option value="nuit">Nuit</option>
        </select>
      </label>
      <label className="checkbox"><input type="checkbox" checked={shiny} onChange={(event) => setShiny(event.target.checked)} /> ✨ Chromatique</label>
      <button type="submit" className="secondary" disabled={busy || Boolean(missing)} title={missing || undefined}>❗ Faire la rencontre</button>
    </form>
  );
}
