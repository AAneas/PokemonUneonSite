/**
 * What the screen of a fight says besides its journal: the stages of a Pokémon, what holds for it, for its side and for
 * the whole fight. Words only: nothing here changes a fight.
 */
import type { Hazard, Screen, StageName } from "./moveEffect";
import { HIDDEN_TAG } from "./sharedBattle";
import { isActive, type BattleState, type Combatant, type Conditions, type Side } from "./state";
import { STAGE_NAMES, moveAt } from "./turn";

const turns = (left: number) => `${left} tour${left > 1 ? "s" : ""}`;
/** 0.75 → « 0,75 ». */
const french = (value: number) => String(value).replace(".", ",");

/** The stages of a Pokémon that moved: « Attaque +2 », « Vitesse −1 ». */
export function stageLabels(combatant: Combatant): string[] {
  return (Object.keys(STAGE_NAMES) as StageName[]).flatMap((name) => {
    const stage = combatant.stages[name] ?? 0;
    return stage === 0 ? [] : [`${STAGE_NAMES[name]} ${stage > 0 ? "+" : "−"}${Math.abs(stage)}`];
  });
}

/** What holds for a Pokémon while it stays in the fight, besides its statuses and its stages. */
export function conditionLabels(state: BattleState, combatant: Combatant): string[] {
  const c: Conditions = combatant.conditions ?? {};
  const move = (index: number) => moveAt(combatant, index)?.name ?? "une capacité";
  const named = (id: string) => state.combatants.find((other) => other.id === id);
  const labels: string[] = [];
  const add = (label: string | false | 0 | null | undefined) => { if (label) labels.push(label); };

  add(c.charging && `Prépare ${move(c.charging.move)}${c.charging.hidden ? ` ${HIDDEN_TAG}` : ""}`);
  add(c.recharging && "Doit se reposer");
  add(c.locked && `Enchaîne ${move(c.locked.move)}`);
  add(c.substitute && `Clone (${c.substitute.hp} PV)`);
  add(c.trapped && `Pris au piège (${turns(c.trapped.left)})`);
  const holder = c.bound ? named(c.bound) : undefined;
  add(holder && isActive(holder) && `Retenu par ${holder.name}`);
  add(c.seeded && "Vampigraine");
  add(c.peppered && "Piments");
  add(c.syrup && `Bombe au Sirop (${turns(c.syrup)})`);
  add(c.yawn && "Bâillement");
  add(c.perish && `Requiem (K.O. dans ${turns(c.perish)})`);
  add(c.ring && "Anneau Hydro");
  add(c.rooted && "Enraciné");
  add(c.taunt && `Provoc (${turns(c.taunt)})`);
  add(c.encore && `Encore : ${move(c.encore.move)} (${c.encore.left} fois)`);
  add(c.disabled && `Entrave : ${c.disabled.name} (${turns(c.disabled.left)})`);
  add(c.torment && "Tourmente");
  add(c.silenced && `Exécu-Son (${turns(c.silenced)})`);
  add(c.healBlock && `Soins bloqués (${turns(c.healBlock)})`);
  add(c.halfTurns && `Un tour sur deux (${c.halfTurns === "skip" ? "perd" : "joue"} le prochain)`);
  add(c.awake && "Ne peut pas s'endormir");
  add(c.imprisons && "Possessif");
  add(c.destiny && "Lien du Destin");
  add(c.focus && `Critique +${c.focus}`);
  add(c.charged && "Chargé (Électrique ×2)");
  const aimed = c.aimed ? named(c.aimed) : undefined;
  add(aimed && `Verrouillage sur ${aimed.name}`);
  add(c.retyped && `Prochaine capacité de type ${c.retyped}`);
  add(c.stockpile && `Stockage ×${c.stockpile}`);
  add(c.levitates && `Lévite (${turns(c.levitates)})`);
  add(c.grounded && "Cloué au sol");
  add(c.shield && `Prochain coup subi ×${french(c.shield)}`);
  add(combatant.item && `Objet : ${combatant.item}`);
  return labels;
}

/** What holds for a whole side: its screens with the turns they have left, what was laid at its feet, a wish to come. */
export function sideLabels(state: BattleState, side: Side): string[] {
  const of = state.sides?.[side];
  if (!of) return [];
  const labels: string[] = [];
  for (const screen of Object.keys(of.screens) as Screen[]) labels.push(`${screen} (${turns(of.screens[screen] ?? 0)})`);
  for (const hazard of Object.keys(of.hazards) as Hazard[]) {
    const layers = of.hazards[hazard] ?? 0;
    labels.push(layers > 1 ? `${hazard} ×${layers}` : hazard);
  }
  if (of.wish) labels.push(`Vœu (${of.wish.amount} PV à la fin du tour ${of.wish.on})`);
  if (of.healingWish) labels.push("Vœu Soin (pour le prochain entrant)");
  return labels;
}

/** The weather, with what a move made of it: « Pluie (4 tours, puis Zénith) ». */
export function weatherLabel(state: BattleState): string {
  if (state.weatherTurns === undefined) return state.weather;
  const back = state.zoneWeather && state.zoneWeather !== "Rien" ? `, puis ${state.zoneWeather}` : "";
  return `${state.weather} (${turns(state.weatherTurns)}${back})`;
}

/** What holds for the whole fight besides its weather. */
export function fieldLabels(state: BattleState): string[] {
  const labels: string[] = [];
  if (state.terrain) labels.push(`${state.terrain.name} (${turns(state.terrain.left)})`);
  if (state.trickRoom) labels.push(`Distorsion (${turns(state.trickRoom)})`);
  for (const item of state.future ?? []) {
    const target = state.combatants.find((combatant) => combatant.id === item.target);
    labels.push(`${item.move.name} sur ${target?.name ?? "sa cible"} (fin du tour ${item.on})`);
  }
  return labels;
}
