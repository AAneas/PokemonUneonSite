/**
 * The hour of the table changes during a fight (decision of 01/01/2027): the Pokémon of day and of night change their form there too,
 * those in reserve as those on the field. They keep their share of HP, their status, their stages and their
 * moves. A Téracristallisation and a Méga-évolution last; what a move changed of its types too, and what it made its statistics win
 * or lose, until the end of the fight.
 * A nickname stays; a Pokémon called by its form takes the name of the new one.
 */
import { hourForm } from "../data/dayForms";
import { shownTypes } from "../data/workshop";
import type { BattleState } from "../domain/combat/battle";
import { copyOf } from "../domain/combat/state";
import { withSpice } from "../domain/rules/camping";
import type { Moment } from "../domain/rules/clock";
import { sameShare, statsAtLevel, withGains, withVitamins } from "../domain/rules/stats";
import type { Character, OwnedPokemon } from "../types";
import type { PokemonEntry, SpeciesData } from "../types/pokemon";
import type { Vitamins } from "./battlePlan";
import { talentOf } from "./tableFighters";

interface HourFight {
  battle: BattleState;
  entries: Record<string, PokemonEntry>;
  vitamins: Record<string, Vitamins | undefined>;
  spices: Record<string, Character["spice"]>;
  owned: Record<string, OwnedPokemon>;
}

/** The name of a form, or that name and the number that tells it from another: « Évoli de jour », « Évoli de jour 2 ». */
const namedAs = (name: string, form: string) => name === form || (name.startsWith(`${form} `) && /^\d+$/.test(name.slice(form.length + 1)));

/** The fight at this hour; the same one when nothing changes: it is over, its table has no clock, or it already is that hour there. */
export function atHour<Fight extends HourFight>(
  fight: Fight, moment: Moment | null, entryOf: (formId: string) => PokemonEntry | undefined, speciesOf: (formId: string) => SpeciesData | undefined,
): Fight {
  const night = moment === "nuit";
  if (moment === null || fight.battle.outcome || (fight.battle.night ?? false) === night) return fight;
  const battle = copyOf(fight.battle);
  const entries = { ...fight.entries };
  const turn = battle.turn + 1;
  if (night) battle.night = true;
  else delete battle.night;
  battle.log.push({ turn, kind: "field", text: night ? "La nuit tombe." : "Le jour se lève.", rolls: [] });
  const changed: { one: BattleState["combatants"][number]; name: string; entry: PokemonEntry }[] = [];
  for (const one of battle.combatants) {
    const before = entries[one.id];
    const pokemon = fight.owned[one.id];
    const entry = before && entryOf(hourForm(before.id, pokemon?.sex ?? one.sex ?? null, moment));
    if (!entry || entry.id === before.id || entry.baseStats?.length !== 6 || one.fled || one.captured) continue;
    entries[one.id] = entry;
    const stats = withSpice(withVitamins(statsAtLevel(entry.baseStats, one.level), fight.vitamins[one.id]), fight.spices[one.id]);
    const types = shownTypes(entry.types, pokemon?.mainType);
    const { lasting } = one.conditions;
    if (one.mega) {
      // Its Méga form stays; the HP it goes back to after the fight are those of its new form.
      one.plainHp = stats.hp;
    } else {
      const full = one.hp >= one.stats.hp;
      one.hp = full ? stats.hp : sameShare(one.hp, one.stats.hp, stats.hp);
      one.stats = { ...withGains(stats, lasting?.stats) };
      const talent = talentOf(entry, pokemon?.starter ?? false);
      if (talent) one.talent = talent;
      else delete one.talent;
      if (one.tera) one.stabTypes = [...new Set([...types, one.tera])];
      else if (lasting?.types) lasting.types = [...types];
      else one.types = [...types];
      const mass = speciesOf(entry.id)?.massG;
      if (mass) one.massKg = mass / 1000;
    }
    const name = one.name;
    // A Pokémon without a nickname is called by its form; « 2 » tells it from another of the same name.
    if (!pokemon?.nickname.trim() && namedAs(name, before.nameFr)) one.name = entry.nameFr + name.slice(before.nameFr.length);
    changed.push({ one, name, entry });
  }
  // Two Feuforêve of the night, a male and a female, bear one name by day: a number tells them apart, as at the start of a fight.
  const names = battle.combatants.map((one) => one.name);
  for (const { one, entry } of changed) {
    if (one.name !== entry.nameFr || names.filter((name) => namedAs(name, entry.nameFr)).length < 2) continue;
    let number = 1;
    while (names.includes(`${entry.nameFr} ${number}`)) number += 1;
    one.name = `${entry.nameFr} ${number}`;
    names[battle.combatants.indexOf(one)] = one.name;
  }
  for (const { one, name, entry } of changed) {
    // What is in reserve is not told: it may be hidden from the players.
    if (!one.waiting && one.hp > 0) battle.log.push({ turn, kind: "effect", text: one.name === name ? `${name} change de forme : ${entry.nameFr}.` : `${name} devient ${one.name}.`, actor: one.id, rolls: [] });
  }
  return { ...fight, battle, entries };
}
