import type { CSSProperties, ReactNode } from "react";
import { usePokemonEntries } from "../characters/pokemonInfo";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { TypeIcon } from "../components/TypeIcon";
import { itemInfo, useItems } from "../data/itemsData";
import { zoneName } from "../data/zoneNames";
import { SEX_EMOJIS, SEX_LABELS } from "../domain/character";
import { openingOf, standsInTheWay, type MapPlace, type ZoneMap } from "../domain/map/zoneMap";
import { CAPSTICK_BONUSES, NANAB_BONUS } from "../domain/rules/capture";
import { ofName } from "../domain/words";
import type { CapstickAction, GroundItem, MapPokemon, MapSpot } from "../types";
import { MapMenu } from "./MapMenu";

/* What the terrain shows besides the characters (Terrain.tsx): the places, the wild Pokémon, the object on the ground, and the menu of each. */

/** A name this near to a side of the map, in tiles, does not go past it. */
const EDGE = 3;

export const at = ({ x, y }: MapSpot) => ({ "--x": x, "--y": y }) as CSSProperties;

/** The menu of what was clicked, toward the middle of the map. */
export function TerrainMenu({ name, spot, map, onClose, children }: { name: string; spot: MapSpot; map: ZoneMap; onClose: () => void; children: ReactNode }) {
  return (
    <MapMenu className="terrain-menu" name={name} title={name} frame=".terrain-view" style={at(spot)} data-left={spot.x > map.width / 2 || undefined} data-up={spot.y > map.height / 2 || undefined} onClose={onClose}>{children}</MapMenu>
  );
}

/** A place of the zone: a building, a sign, or an area whose name alone is clicked, the ground around it staying free. */
export function PlaceMark({ map, place, onOpen }: { map: ZoneMap; place: MapPlace; onOpen: () => void }) {
  const opening = openingOf(place);
  const middle = place.x + place.w / 2;
  return (
    <button
      type="button" className="terrain-place" data-look={place.look} data-area={!standsInTheWay(place) || undefined} data-exit={opening?.kind === "exit" || undefined}
      data-side={middle < EDGE ? "left" : middle > map.width - EDGE ? "right" : undefined} title={place.name} aria-label={place.look === "panneau" ? place.name : undefined}
      style={{ ...at(place), "--pw": place.w, "--ph": place.h } as CSSProperties} onClick={onOpen}
    >
      {place.look !== "panneau" && (
        <span className="terrain-sign"><span aria-hidden="true">{place.emoji}</span> <span className="terrain-name">{opening?.kind === "exit" ? zoneName(opening.zone) : place.name}</span></span>
      )}
    </button>
  );
}

/**
 * A wild Pokémon on the map: its emoji, else its picture. `met`: its encounter goes on, with that character, or with the whole table. `under`:
 * someone stands on its tile.
 */
export function WildToken({ pokemon, spot, met, beaten = false, under, onOpen }: {
  pokemon: Pick<MapPokemon, "formId" | "level" | "shiny" | "heldBy" | "triedBy">;
  spot: MapSpot;
  met?: { by: string | null };
  beaten?: boolean;
  under: boolean;
  onOpen: (name: string) => void;
}) {
  const entry = usePokemonEntries([pokemon.formId]).get(pokemon.formId);
  const name = `${entry?.nameFr ?? "Pokémon"} sauvage`;
  const label = met ? `${name}${met.by ? `, rencontré par ${met.by}` : ""}${beaten ? ", K.O." : ""}` : `${name}, niv. ${pokemon.level}${pokemon.shiny ? ", chromatique" : ""}`;
  const mark = pokemon.heldBy || pokemon.triedBy ? "🌀" : beaten ? "💫" : "";
  return (
    <button
      type="button" className={`terrain-token is-wild${met ? " is-met" : ""}`} data-beaten={beaten || undefined} data-held={Boolean(pokemon.heldBy) || undefined} data-under={under || undefined}
      style={at(spot)} title={label} aria-label={label} onClick={() => onOpen(name)}
    >
      <span className="terrain-figure">
        {entry?.emoji ? <span className="portrait-emoji" aria-hidden="true">{entry.emoji}</span> : entry ? <PokemonArtwork pokemon={entry} thumbnail interactive={false} /> : <span className="portrait-emoji" aria-hidden="true">❔</span>}
      </span>
      {pokemon.shiny && <span className="terrain-shiny" aria-hidden="true">✨</span>}
      {mark && <span className="terrain-mark" aria-hidden="true">{mark}</span>}
    </button>
  );
}

/** The object on the ground. */
export function GroundToken({ ground, spot, under, onOpen }: { ground: GroundItem; spot: MapSpot; under: boolean; onOpen: () => void }) {
  const items = useItems();
  const label = `${ground.item}, au sol`;
  return (
    <button type="button" className="terrain-token is-ground" data-under={under || undefined} style={at(spot)} title={label} aria-label={label} onClick={onOpen}>
      <span className="terrain-figure"><span className="portrait-emoji" aria-hidden="true">{itemInfo(items, ground.item)?.emoji || "🎁"}</span></span>
    </button>
  );
}

/** What is to be known of a Pokémon in sight before going to it. */
export function WildFacts({ pokemon, holder }: { pokemon: MapPokemon; holder: string | null }) {
  const { level, sex, shiny, types, fed, capstick, left } = pokemon;
  return (
    <>
      <p className="terrain-facts">
        <span>Niv. {level}</span>
        {sex && <span title={SEX_LABELS[sex]}>{SEX_EMOJIS[sex]}</span>}
        {shiny && <span title="Chromatique">✨</span>}
        {types?.map((one) => <TypeIcon key={one} type={one} round />)}
      </p>
      {(fed || capstick || left) && (
        <p className="terrain-facts">
          {fed && <span title="Il a mangé une Baie Nanab">🍌 +{NANAB_BONUS} à la capture</span>}
          {capstick ? <span title="Un Capstick l'a contrôlé">🌀 +{CAPSTICK_BONUSES[capstick] ?? 0} à la capture</span> : null}
          {left && <span title="Il reste là jusqu'à ce que la table quitte la zone">🏃 Déjà rencontré</span>}
        </p>
      )}
      {holder && <p className="hint">🌀 Sous le contrôle {ofName(holder)}</p>}
    </>
  );
}

/** What a game master answers to who tries the Capstick, the likeliest first after a failure: in a town no wild Pokémon attacks (rule of the workbook). */
const OUTCOMES: Readonly<Record<"caught" | "attack" | "flee" | "stay", string>> = {
  caught: "✅ Réussi", attack: "⚔️ Raté : il attaque", flee: "💨 Raté : il s'enfuit", stay: "🐾 Raté : il reste là",
};

/** Someone tries the Capstick on a Pokémon in sight: everyone is told, its user may give up, and a game master says what it gives. */
export function CapstickNotice({ pokemon, name, master, mine, town, busy, onAnswer }: {
  pokemon: MapPokemon;
  /** Who tries. */
  name: string;
  master: boolean;
  mine: boolean;
  town: boolean;
  busy: boolean;
  onAnswer: (action: CapstickAction) => void;
}) {
  const entry = usePokemonEntries([pokemon.formId]).get(pokemon.formId);
  const answers = master ? (["caught", ...(town ? [] : ["attack"] as const), "flee", "stay"] as const) : [];
  return (
    <div className="terrain-notice" role="group" aria-label={`Capstick ${ofName(name)}`}>
      <p>🌀 Capstick {ofName(name)} sur {entry?.nameFr ?? "un Pokémon"} sauvage.{master ? " Que donne le mini-jeu ?" : mine ? " Jouez le mini-jeu, puis dites au meneur ce qu'il donne." : ""}</p>
      <p className="terrain-answers">
        {mine && <a href={`${import.meta.env.BASE_URL}capture-styler-autonome.html`} target="_blank" rel="noopener">🌀 Ouvrir le mini-jeu</a>}
        {answers.map((action) => <button key={action} type="button" className="secondary" disabled={busy} onClick={() => onAnswer(action)}>{OUTCOMES[action]}</button>)}
        {mine && !master && <button type="button" className="secondary" disabled={busy} onClick={() => onAnswer("stop")}>✖ Renoncer</button>}
      </p>
    </div>
  );
}
