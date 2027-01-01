import { useMemo, useState } from "react";
import { starterOf, starterVariant, usePokemonEntries } from "../characters/pokemonInfo";
import { strengthBeside } from "../characters/scan";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { TypeIcon } from "../components/TypeIcon";
import { SEX_LABELS } from "../domain/character";
import { log } from "../logger";
import type { PhoneServices } from "./apps";
import { inSight, type Target } from "./sight";

const SIDES: Readonly<Record<Target["side"], string>> = { own: "votre équipe", ally: "allié", opponent: "adversaire", wild: "sauvage" };
const SEX_EMOJIS = { m: "♂️", f: "♀️" } as const;

/**
 * The scanner: every Pokémon in sight, on the terrain as in a fight. A scan makes the species « seen » by the character, tells its types,
 * and how strong it is beside their team; then its page of the Pokédex opens.
 */
export default function ScannerApp({ sight, team, pokedex }: Pick<PhoneServices, "sight" | "team" | "pokedex">) {
  const targets = useMemo(() => inSight(sight), [sight]);
  const [chosen, setChosen] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // As the page reads it now; what was scanned stays on the screen when it leaves the field.
  const one = chosen && (targets.find(({ key }) => key === chosen.key) ?? chosen);
  const entries = usePokemonEntries([...targets, ...(one ? [one] : [])].flatMap(({ species, art }) => [species, art]).concat(team?.pokemon.map(({ formId }) => formId) ?? []));
  const speciesOf = ({ species }: Target) => entries.get(species)?.nameFr ?? starterOf(species)?.name ?? `Pokémon ${species}`;
  const nameOf = (target: Target) => target.name ?? `${speciesOf(target)} sauvage`;
  const picture = (target: Target, size: number) => {
    const entry = entries.get(target.art) ?? entries.get(target.species);
    return entry ? <PokemonArtwork pokemon={entry} variant={starterVariant(entry, target.sex, target.shiny)} thumbnail={size} interactive={false} /> : <span className="pokemon-art-placeholder" aria-hidden="true">?</span>;
  };

  async function scan(target: Target) {
    setError("");
    if (target.types) {
      setChosen(target);
      return;
    }
    setBusy(true);
    try {
      await sight.scan(target);
      log("action", `📱 ${speciesOf(target)} scanné`);
      setChosen(target);
    } catch (caught) {
      setError(caught instanceof Error && caught.message ? caught.message : "Scan impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (one) {
    const species = speciesOf(one);
    const strength = one.side === "own" ? null : strengthBeside(entries, { formId: one.species, level: one.level }, team);
    return (
      <section className="scan-sheet" aria-label={`Scan : ${nameOf(one)}`}>
        <div className="scan-art">{picture(one, 180)}</div>
        <h3>{nameOf(one)}{one.sex && <span title={SEX_LABELS[one.sex]}> {SEX_EMOJIS[one.sex]}</span>}{one.shiny && <span title="Chromatique"> ✨</span>}</h3>
        <p className="scan-facts">
          {one.name !== null && one.name !== species && !one.name.startsWith(`${species} `) && <span>{species}</span>}
          <span>Niv. {one.level}</span>
          {one.types?.map((type) => <TypeIcon key={type} type={type} />) ?? <span role="status">Lecture des types…</span>}
        </p>
        {strength && <p className="encounter-strength" data-degree={strength.degree}>📱 {strength.text}.</p>}
        <button type="button" className="primary" onClick={() => pokedex({ pokemonId: one.species })}>📕 Ouvrir sa fiche</button>
        <button type="button" className="secondary" onClick={() => setChosen(null)}>← Autres Pokémon en vue</button>
      </section>
    );
  }
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {targets.length === 0 ? <p className="empty">Aucun Pokémon en vue.</p> : (
        <ul className="scan-list" aria-label="Pokémon en vue">
          {targets.map((target) => (
            <li key={target.key}>
              <button type="button" disabled={busy || target.hidden} onClick={() => void scan(target)}>
                <span className="scan-thumb">{picture(target, 40)}</span>
                <span className="scan-name"><strong>{nameOf(target)}</strong><small>Niv. {target.level}{target.side === "wild" ? "" : ` · ${SIDES[target.side]}`}{target.hidden ? " · hors de vue" : ""}</small></span>
                <span aria-hidden="true">{target.hidden ? "🚫" : "🔍"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
