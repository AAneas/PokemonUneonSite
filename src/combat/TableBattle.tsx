/**
 * A fight of the table (order of the V0 accepted on 29/12/2026, step 2): the characters of a table, each with one
 * Pokémon on the field and the rest of its team in reserve, against the wild Pokémon of the current encounter or a
 * trainer the game master makes. The game master leads it here; each player follows it and chooses on their own screen
 * (PlayerBattle, migration 0018), and the game master may play in the place of any of them. The base keeps the fight turn
 * after turn (sharing.ts): the game master goes on with it from another device. A try stays on this page alone.
 *
 * Unless it is a try, every change of HP or status goes at once on the sheets, and on the encounter (its HP, its turns,
 * whether it was attacked) that the players follow. The Balls are those the players make ready from their bag. At the
 * end the site proposes PtdR (questionnaire 95), the same for each character of the fight, and a level, for the game master to
 * give. The object of the zone (§17) that a wild Pokémon leaves goes by itself into a bag, drawn by the base (migration 0021):
 * that of the character who met it, or, when it has no Pokémon left in the fight, of the one who beat or caught it (answer
 * of 29/12/2026).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClockBar } from "../clock/ClockBar";
import { HoldButton } from "../components/HoldButton";
import { Required } from "../components/Required";
import { ENCOUNTER_ZONES, PLACE_LABELS } from "../data/encounterRules";
import ChosenEncounterForm from "../characters/ChosenEncounterForm";
import { hourForm } from "../data/dayForms";
import type { GameAdapter } from "../data/gameAdapter";
import { requestOfficials, usePokedex } from "../data/pokemonData";
import { isMissingFunction } from "../data/rpc";
import { TYPE_NAMES } from "../data/typeEffectiveness";
import { FINDER_TITLE } from "../data/zoneGoods";
import { createBattle, hpOutOfFight, isBattleItem, markCaptured, victorOf, type BattleState, type CombatantInput, type Side, type TrainerKey } from "../domain/combat/battle";
import { restsAt } from "../domain/character";
import { momentOf } from "../domain/rules/clock";
import { WEATHERS, type Weather } from "../domain/rules/damage";
import { PTDR_BASES, ptdrProposal } from "../domain/rules/gym";
import { MAJOR_STATUSES, type MajorStatus } from "../domain/rules/status";
import { showBattleOf } from "../liveBattles";
import { log } from "../logger";
import { FIGHT_POLL_MS, QUIET_POLL_MS, repeat } from "../polling";
import type { AppUser, BagItem, Character, ChosenEncounter, Encounter, EncounterChanges, FightLaunch, LoadedBattle, OwnedPokemon, SharedBattle, Table, TableMembership } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { BattleView } from "./BattleView";
import type { TrainerTools } from "./battleOrders";
import type { SideTransforms, Vitamins } from "./battlePlan";
import { DEFAULT_IDS, FighterForm, choiceOf, type FighterChoice } from "./FighterForm";
import { FIGHTERS, FIGHTERS_BY_ID, SEASONS, workbookEntry } from "./combatData";
import { NOT_SHARED_YET, OtherBattles, SharingNote } from "./SharingNotes";
import { playersOf, saveOf, type PlayedFight } from "./sharedPlay";
import { newLink, screenId, useSharing, type SharedFight, type SharedLink } from "./sharing";
import { atHour } from "./fightHour";
import { braceletOf, characterFighter, fightValues, namesApart, opposingFighter, sheetValues, teamOf, writeFighters, type Written } from "./tableFighters";
import "./combat.css";

/** The most Pokémon of a trainer. */
const MAX_TEAM = 6;

type Opponent = "rencontre" | "dresseur";

/** What the end of the fight gave. */
interface FightEnd {
  /** The PtdR given to each character (taken back when negative), and those it has then (null: none given, nothing read). */
  ptdr: Record<string, { change: number; total: number | null }>;
  /** How many levels the team of each character took. */
  levels: Record<string, number>;
  /** Why the object the wild Pokémon leaves is in no bag. */
  lootError?: string;
  error?: string;
}

interface TableFight {
  tableId: string;
  kind: Opponent;
  /** The trainer faced. */
  name: string;
  /** Written on the sheets; false: a try. */
  official: boolean;
  battle: BattleState;
  characters: Character[];
  bags: Record<string, BagItem[]>;
  entries: Record<string, PokemonEntry>;
  vitamins: Record<string, Vitamins | undefined>;
  spices: Record<string, Character["spice"]>;
  owned: Record<string, OwnedPokemon>;
  auto: boolean;
  /** The character who met the wild Pokémon. */
  meeter?: string;
  /** What the bracelet of the trainer faced does: the types it may terastallize into, and the Méga-évolution. */
  bracelet?: { tera: readonly string[]; mega: boolean };
  start: Written;
  written: Written;
  /** The encounter as last read or written. */
  encounter?: Encounter;
  /** The turns it had when the fight started. */
  turnsBefore?: number;
  /** How the last writing went: « pending », « done », or what went wrong. */
  sheet?: string;
  end: FightEnd;
  /** How the players follow it; none: they do not, for the reason `unshared` gives (none for a try). */
  shared?: SharedLink;
  unshared?: string;
}

/** What the base keeps of it: what the sheets hold, the encounter and the sharing are read again when it is resumed. */
type KeptFight = Omit<TableFight, "written" | "sheet" | "encounter" | "shared" | "unshared">;

function keptOf(fight: TableFight): KeptFight {
  const { written: _written, sheet: _sheet, encounter: _encounter, shared: _shared, unshared: _unshared, ...kept } = fight;
  return kept;
}
/** The characters whose Ball left in this turn, and failed. */
const threwIn = ({ encounter }: TableFight): string[] => (encounter?.awaiting ? (encounter.turnThrows ?? []).map((ball) => ball.characterId) : []);

const RELOADED = "la page a été rechargée pendant l'enregistrement : vérifiez les fiches";
/** The fight of a game master, turn after turn, kept by their browser as the duels are. */
const SAVED_FIGHT = "uneon.combat-table.v1";

function savedFight(userId: string): TableFight | null {
  try {
    const saved = JSON.parse(localStorage.getItem(`${SAVED_FIGHT}.${userId}`) ?? "null") as TableFight | null;
    if (!saved?.battle || !Array.isArray(saved.characters) || !saved.end) return null;
    return saved.sheet === "pending" ? { ...saved, sheet: RELOADED } : saved;
  } catch {
    return null;
  }
}

function saveFight(userId: string, fight: TableFight | null): void {
  try {
    if (fight) localStorage.setItem(`${SAVED_FIGHT}.${userId}`, JSON.stringify(fight));
    else localStorage.removeItem(`${SAVED_FIGHT}.${userId}`);
  } catch {
    // A full storage: the fight stays on the page only.
  }
}

const SECRET: readonly Side[] = ["adversaires"];
const WILD = "s1";
/** The type of the bracelet of a trainer, chosen during the fight. */
const ANY_TYPE = "tous";
const failure = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

/**
 * Who gets the object a wild Pokémon leaves: the character who met it; when it has no Pokémon left in the fight, the one
 * who caught it or beat it.
 */
function receiverOf(fight: TableFight): Character {
  const { battle, characters } = fight;
  const meeter = characters.find((character) => character.id === fight.meeter);
  const present = meeter && battle.combatants.some((one) => one.owner === meeter.id && one.hp > 0 && !one.fled);
  const winner = battle.outcome === "capture" ? fight.encounter?.lastThrow?.characterId : victorOf(battle, WILD);
  return (present ? meeter : characters.find((character) => character.id === winner)) ?? meeter ?? characters[0];
}

/** What the fight changes in the encounter that the players follow; empty when nothing did. */
function encounterChanges(fight: TableFight, battle: BattleState, encounter: Encounter): EncounterChanges {
  const wild = battle.combatants.find((one) => one.id === WILD);
  if (!wild) return {};
  const { hp, most } = hpOutOfFight(wild);
  const value = { hp: hp >= most ? null : hp, status: wild.status?.name ?? null };
  const changes: EncounterChanges = {};
  if (value.hp !== (encounter.hp ?? null)) changes.hp = value.hp;
  // A status that lasts only for the fight, set from the encounter, is left alone while the Pokémon has no other.
  const lasting = (MAJOR_STATUSES as readonly string[]).includes(encounter.status ?? "") ? encounter.status : null;
  if (value.status !== lasting) changes.status = value.status;
  const turns = Math.min(1000, Math.max(encounter.turns, (fight.turnsBefore ?? 0) + battle.turn));
  if (turns !== encounter.turns) changes.turns = turns;
  if (!encounter.attacked && wild.hp < wild.stats.hp && value.hp !== (fight.start[WILD]?.hp ?? null)) changes.attacked = true;
  return changes;
}

export function TableBattle({ adapter, user, tables, memberships, onPokedex, launch, onTablesChanged }: {
  adapter: GameAdapter;
  user: AppUser;
  tables: readonly Table[];
  memberships: readonly TableMembership[];
  /** Opens the Pokédex to choose a Pokémon of the trainer there. */
  onPokedex: (pokemonId: string, onPick: (pokemonId: string) => void, officials?: boolean) => void;
  /** Started from the encounter of a table: the fight begins as soon as the characters are read. */
  launch?: FightLaunch;
  /** The hour of the table changed: the tables are to be read again. */
  onTablesChanged?: () => Promise<void> | void;
}) {
  const mastered = tables.filter((table) => memberships.some((item) => item.tableId === table.id && item.userId === user.id && item.role === "mj"));
  const [chosenTable, setChosenTable] = useState(launch?.tableId ?? "");
  const tableId = mastered.some((table) => table.id === chosenTable) ? chosenTable : mastered[0]?.id ?? "";
  const [characters, setCharacters] = useState<Character[] | null>(null);
  /** The encounter of the table before the fight; undefined: not read yet. */
  const [met, setMet] = useState<Encounter | null | undefined>(undefined);
  const [reload, setReload] = useState(0);
  const [fight, setFight] = useState<TableFight | null>(() => {
    const saved = savedFight(user.id);
    // The last fight is over: the new one takes its place.
    return launch && saved?.battle.outcome ? null : saved;
  });
  const table = tables.find((one) => one.id === (fight?.tableId ?? tableId));
  /** Day or night at the table: the fight follows it, as the forms that change with it (decision of 31/12/2026). */
  const moment = table?.clock === undefined ? null : momentOf(table.clock);
  const [toLaunch, setToLaunch] = useState(launch);
  useEffect(() => saveFight(user.id, fight), [user.id, fight]);
  const [chosenOpponent, setChosenOpponent] = useState<Opponent | null>(launch ? "rencontre" : null);
  const [official, setOfficial] = useState(true);
  const [taking, setTaking] = useState<Record<string, boolean>>({});
  const [trainer, setTrainer] = useState("");
  const [foes, setFoes] = useState<FighterChoice[]>(() => [choiceOf(DEFAULT_IDS[0] ?? FIGHTERS[0].id, 10)]);
  const [field, setField] = useState(1);
  /** The weather of the zone of the table, unless the game master chooses another one for this fight. */
  const [chosenWeather, setChosenWeather] = useState<Weather | null>(null);
  const weather = chosenWeather ?? table?.weather ?? "Rien";
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  /** The fight on the page was replaced by what another screen made of it. */
  const [moved, setMoved] = useState(false);
  /** The PtdR typed in place of those proposed. */
  const [typedPtdr, setTypedPtdr] = useState<string | null>(null);
  const [chosenMeeter, setChosenMeeter] = useState("");
  /** Another Pokémon is being chosen in place of the current encounter. */
  const [choosing, setChoosing] = useState(false);
  const [foeTera, setFoeTera] = useState("");
  const [foeMega, setFoeMega] = useState(false);
  const [rewarding, setRewarding] = useState(false);
  // What the fight wrote, and the encounter as it is: read by the writing that follows (the state of the page may lag).
  const written = useRef<Written>(fight?.written ?? {});
  const wild = useRef<Encounter | undefined>(fight?.encounter);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(fight);
  latest.current = fight;
  // Counts the changes sent to the encounter: one read meanwhile may be older than theirs.
  const writes = useRef(0);

  const { pokedex } = usePokedex();
  useEffect(() => requestOfficials(), []);
  const byId = useMemo(() => new Map(pokedex.map((pokemon) => [pokemon.id, pokemon])), [pokedex]);
  const lookup = useMemo(() => (id: string) => byId.get(id), [byId]);
  const speciesById = useMemo(() => new Map(pokedex.map((pokemon) => [pokemon.id, pokemon.species])), [pokedex]);
  /** A Pokémon in the Pokédex, when it has the statistics a fight needs. */
  const fighterOf = (formId: string) => {
    const entry = byId.get(formId) ?? workbookEntry(formId);
    return entry?.baseStats?.length === 6 ? entry : undefined;
  };
  const updateFight = useCallback((change: (fight: TableFight) => TableFight) => setFight((current) => (current ? change(current) : current)), []);
  // A game master moved the clock during the fight: it follows, and the players see it.
  useEffect(() => {
    updateFight((current) => atHour(current, moment, fighterOf, (formId) => speciesById.get(formId)));
  }, [moment, fight?.battle, byId]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (formId: string) => (byId.get(formId) ?? workbookEntry(formId))?.nameFr ?? formId;

  useEffect(() => {
    if (!tableId) return undefined;
    let live = true;
    setCharacters(null);
    adapter.listTableCharacters(tableId)
      .then((list) => { if (live) setCharacters(list.flatMap((item) => (item.full && !item.draft ? [item] : []))); })
      .catch((caught: unknown) => { if (live) setError(failure(caught, "Personnages illisibles.")); });
    return () => { live = false; };
  }, [adapter, tableId, reload, moment]);

  // The encounter of the table, before the fight: read again and again, it may start on the page of the table meanwhile.
  const preparing = fight === null;
  useEffect(() => {
    if (!tableId || !preparing) return undefined;
    let live = true;
    let going = false;
    setMet(undefined);
    const { stop } = repeat(async () => {
      const before = writes.current;
      const found = await adapter.getTableEncounter(tableId).catch(() => null);
      if (!live || writes.current !== before) return;
      going = found?.state === "active";
      const next = found?.state === "active" ? found : null;
      setMet((current) => (current !== undefined && JSON.stringify(current) === JSON.stringify(next) ? current : next));
    }, () => (going ? FIGHT_POLL_MS : QUIET_POLL_MS));
    return () => { live = false; stop(); };
  }, [adapter, tableId, reload, preparing]);


  /** Runs a writing once the ones before it are done. */
  function queued(task: () => Promise<void>): Promise<void> {
    const next = queue.current.then(task, task);
    queue.current = next;
    return next;
  }

  const keepEncounter = (encounter: Encounter) => {
    wild.current = encounter;
    // Read every few seconds: the same encounter changes nothing of the fight.
    updateFight((current) => (current.encounter?.id === encounter.id && JSON.stringify(current.encounter) !== JSON.stringify(encounter) ? { ...current, encounter } : current));
  };

  /** What the fight changed, on the sheets and on the encounter; then, once it is over, the end of the encounter. */
  function writeTable(of: TableFight, battle: BattleState): Promise<void> {
    return queued(async () => {
      updateFight((current) => ({ ...current, sheet: "pending" }));
      let sheet = "done";
      try {
        await writeFighters({
          adapter, tableId: of.tableId, battle, owned: of.owned, entries: of.entries, start: of.start, before: written.current,
          onWritten: (now) => { written.current = now; },
        });
        const encounter = wild.current;
        if (encounter?.state === "active") {
          writes.current += 1;
          try {
            const changes = encounterChanges(of, battle, encounter);
            if (Object.keys(changes).length > 0) keepEncounter(await adapter.updateEncounter(encounter.id, changes));
            // K.O., or left by the players: the encounter is over; fled, it says so. Who runs away from the first one of the zone goes back.
            if (battle.outcome && battle.outcome !== "capture") {
              const left = battle.combatants.filter((one) => one.fled);
              const back = encounter.mandatory === true && left.some((one) => one.owner === encounter.metBy);
              keepEncounter(await adapter.encounterAction(encounter.id, left.some((one) => one.id === WILD) ? "flee" : back ? "escape" : "end"));
            }
          } finally {
            writes.current += 1;
          }
        }
      } catch (caught) {
        sheet = failure(caught, "enregistrement impossible.");
      }
      const lootError = sheet === "done" ? await giveLoot(of, battle) : undefined;
      updateFight((current) => ({ ...current, written: { ...written.current }, sheet, end: { ...current.end, lootError } }));
    });
  }

  /** The object of a wild Pokémon beaten or caught, in the bag of who gets it: once for each encounter, asked again without harm. */
  async function giveLoot(of: TableFight, battle: BattleState): Promise<string | undefined> {
    const encounter = wild.current;
    if (!encounter || encounter.loot || encounter.state === "active" || (battle.outcome !== "victoire" && battle.outcome !== "capture")) return undefined;
    try {
      keepEncounter(await adapter.giveDrop(encounter.id, receiverOf({ ...of, battle, encounter }).id));
      return undefined;
    } catch (caught) {
      return failure(caught, "objet impossible à donner.");
    }
  }

  function changeBattle(of: TableFight, next: BattleState) {
    setMoved(false);
    updateFight((current) => ({ ...current, battle: next }));
    if (of.official) void writeTable(of, next);
  }

  /** The encounter as the base says: caught by a Ball, from here or from the page of the table, the fight is over. */
  const readEncounter = (encounter: Encounter) => {
    keepEncounter(encounter);
    const of = latest.current;
    if (encounter.state !== "captured" || !of || of.battle.outcome) return;
    const target = of.battle.combatants.find((one) => one.id === WILD);
    if (target) changeBattle(of, markCaptured(of.battle, WILD, `${target.name} est capturé par ${encounter.capturedByName ?? "un joueur"} !`));
  };
  const readRef = useRef(readEncounter);
  readRef.current = readEncounter;

  // During the fight against the encounter: the Balls the players make ready.
  const followed = fight?.official && !fight.battle.outcome ? fight.encounter?.id : undefined;
  const followedTable = fight?.tableId;
  useEffect(() => {
    if (!followed || !followedTable) return undefined;
    let live = true;
    const read = async () => {
      const before = writes.current;
      try {
        const found = await adapter.getTableEncounter(followedTable);
        if (live && found?.id === followed && writes.current === before) readRef.current(found);
      } catch {
        // Read again in a few seconds.
      }
    };
    const { stop } = repeat(read, () => FIGHT_POLL_MS);
    return () => { live = false; stop(); };
  }, [adapter, followed, followedTable]);

  // ---- The players on their own screen --------------------------------------------------------------------------------

  // The HP of the fight are on the screen: the journal of the table does not announce them once more.
  useEffect(() => (followedTable ? showBattleOf(followedTable) : undefined), [followedTable]);
  const distortion = table?.discoveries?.includes("distorsion") ?? false;
  const played = useCallback((of: TableFight): PlayedFight => ({
    battle: of.battle, characters: of.characters, entries: of.entries, link: of.shared, leader: user.id,
    toolsOf: (character): TrainerTools => ({
      belongs: (one) => one.owner === character.id, rights: braceletOf(character, of.bags[character.id] ?? []), bag: of.bags[character.id] ?? [],
      duel: of.kind === "dresseur", entries: of.entries, lookup, vitamins: of.vitamins, spices: of.spices, distortion,
    }),
  }), [lookup, distortion, user.id]);
  const saved = useCallback((of: TableFight) => saveOf(played(of), { fight: keptOf(of) }, threwIn(of)), [played]);

  /** A fight as the base keeps it, shown here from now on: with the sheets, the bags and the encounter as they are now. */
  const resumeFight = useCallback(async (loaded: LoadedBattle) => {
    const kept = (loaded.state as { fight?: KeptFight } | null)?.fight;
    if (!kept?.battle || !Array.isArray(kept.characters) || !kept.end) throw new Error("Combat illisible.");
    const [list, found] = await Promise.all([
      adapter.listTableCharacters(loaded.tableId), loaded.encounterId ? adapter.getTableEncounter(loaded.tableId) : Promise.resolve(null),
    ]);
    const now = new Map(list.flatMap((one) => (one.full ? [[one.id, one] as const] : [])));
    const fighting = kept.characters.map((character) => now.get(character.id) ?? character);
    const pokemon = new Map(fighting.flatMap((character) => character.pokemon.map((one) => [one.id, one] as const)));
    const encounter = found && found.id === loaded.encounterId ? found : undefined;
    const held = sheetValues(Object.fromEntries(Object.entries(kept.owned).map(([id, one]) => [id, pokemon.get(one.id) ?? one])));
    written.current = held;
    wild.current = encounter;
    setTypedPtdr(null);
    setFight({
      ...kept, characters: fighting, bags: Object.fromEntries(fighting.map((character) => [character.id, character.items ?? []])),
      written: held, sheet: "done", shared: newLink(loaded), ...(encounter ? { encounter } : {}),
    });
  }, [adapter]);

  const shared = useMemo<readonly SharedFight[]>(() => (fight?.shared ? [{ link: fight.shared, save: () => saved(fight) }] : []), [fight, saved]);
  const changeLink = (id: string, change: (fight: TableFight, link: SharedLink) => TableFight) => updateFight((current) => (current.shared?.id === id ? change(current, current.shared) : current));
  const sharing = useSharing({
    adapter, tableId: fight?.tableId ?? tableId, fights: shared, live: Boolean(fight?.shared && !fight.battle.outcome),
    onSaved: (id, version) => changeLink(id, (current, link) => ({ ...current, shared: { ...link, version } })),
    onMoved: async (loaded) => {
      await resumeFight(loaded);
      setMoved(true);
    },
    onOver: (id) => changeLink(id, ({ shared: _shared, ...current }) => ({ ...current, unshared: "ce combat a été arrêté : un autre l'a remplacé, ou la table est revenue en arrière" })),
  });

  /** A fight of the table that this page does not play: led from another device, or left as the page was closed. */
  async function resume(battle: SharedBattle) {
    setError("");
    setStarting(true);
    try {
      await resumeFight(await adapter.loadBattle(battle.id));
      log("info", "Combat de la table repris sur cet écran");
    } catch (caught) {
      setError(failure(caught, "Combat impossible à reprendre."));
    } finally {
      setStarting(false);
    }
  }

  const stopSharing = (id: string, version: number) => sharing.close(id, version)
    .catch((caught: unknown) => setError(`Les joueurs suivent encore ce combat : ${failure(caught, "il n'a pas pu être arrêté.")}`));

  /** The Balls ready, thrown in the order they were made ready; what is written before counts for the throw (HP, status). */
  async function throwBalls(): Promise<"captured" | "failed" | null> {
    await queue.current;
    const encounter = wild.current;
    if (!encounter) return null;
    writes.current += 1;
    try {
      const result = await adapter.resolveThrows(encounter.id, (encounter.throwRequests ?? []).map((request) => request.characterId));
      readEncounter(result.encounter);
      if (result.throws.length === 0) throw new Error("Aucune Ball n'a pu être lancée : elle n'est plus dans le sac.");
      return result.encounter.state === "captured" ? "captured" : "failed";
    } finally {
      writes.current += 1;
    }
  }

  /** After a failed Ball, the wild Pokémon attacks: the encounter goes on (its flight is told by the end of the fight). */
  function afterBall(action: "attack" | "flee") {
    const encounter = wild.current;
    if (action === "flee" || encounter?.state !== "active" || !encounter.awaiting) return;
    void queued(async () => {
      writes.current += 1;
      try {
        keepEncounter(await adapter.encounterAction(encounter.id, "attack"));
      } catch (caught) {
        updateFight((current) => ({ ...current, sheet: failure(caught, "enregistrement impossible.") }));
      } finally {
        writes.current += 1;
      }
    });
  }

  // ---- The preparation ------------------------------------------------------------------------------------------------

  // One that starts while a trainer is being written does not take their place.
  const opponent: Opponent = chosenOpponent ?? (met && trainer.trim() === "" ? "rencontre" : "dresseur");
  /** The game master chooses who meets which Pokémon: it becomes the encounter of the table. */
  const meetChosen = async (chosen: ChosenEncounter) => {
    setError("");
    setStarting(true);
    writes.current += 1;
    try {
      setMet(await adapter.startChosenEncounter(tableId, chosen));
      setChosenOpponent("rencontre");
      setChosenMeeter("");
      setChoosing(false);
    } catch (caught) {
      setError(failure(caught, "Impossible de lancer cette rencontre."));
    } finally {
      writes.current += 1;
      setStarting(false);
    }
  };
  /** A Pokémon K.O. stays out of the fight. */
  const fitOf = (character: Character) => teamOf(character).filter((pokemon) => fighterOf(pokemon.formId) && pokemon.hp !== 0);
  const takesPart = (character: Character) => taking[character.id] ?? (launch?.tableId === tableId ? launch.characters.includes(character.id)
    : (!character.npc && !restsAt(character, tableId)) || (opponent === "rencontre" && character.id === met?.metBy));
  /** A Pokémon of the trainer, as the hour of the table makes it. */
  const foeOf = (choice: FighterChoice) => FIGHTERS_BY_ID.get(hourForm(choice.pokemonId, choice.sex ?? null, moment)) ?? FIGHTERS_BY_ID.get(choice.pokemonId)!;
  const team = (characters ?? []).filter(takesPart);
  const meeter = team.find((character) => character.id === chosenMeeter) ?? team.find((character) => character.id === met?.metBy) ?? team[0];
  const metEntry = met ? fighterOf(met.formId) : undefined;
  const missing = team.length === 0 ? "Choisissez au moins un personnage."
    : team.find((character) => fitOf(character).length === 0) ? `${team.find((character) => fitOf(character).length === 0)!.sheet.name} : aucun Pokémon en état de combattre.`
      : opponent === "rencontre" ? (!met ? "Choisissez le Pokémon rencontré." : metEntry ? "" : `${nameOf(met.formId)} : statistiques de base à compléter, il ne peut pas combattre.`)
        : trainer.trim() === "" ? "Donnez un nom au dresseur." : foes.some((choice) => choice.moves.length === 0) ? "Chaque Pokémon doit avoir au moins une capacité." : "";

  async function start() {
    if (missing || starting) return;
    setError("");
    setMoved(false);
    const entries: Record<string, PokemonEntry> = {};
    const vitamins: TableFight["vitamins"] = {};
    const spices: TableFight["spices"] = {};
    const owned: TableFight["owned"] = {};
    const encounter = opponent === "rencontre" ? met! : undefined;
    const mine = team.flatMap((character) => fitOf(character).map((pokemon) => ({ character, pokemon, entry: fighterOf(pokemon.formId)! })));
    const named = namesApart([
      ...mine.map(({ pokemon, entry }) => pokemon.nickname.trim() || entry.nameFr),
      ...(encounter ? [metEntry!.nameFr] : foes.map((choice) => foeOf(choice).nameFr)),
    ]);
    let made: TableFight;
    try {
      const fighters: CombatantInput[] = mine.map(({ character, pokemon, entry }, index) => {
        const id = `j${index + 1}`;
        entries[id] = entry;
        vitamins[id] = pokemon.vitamins;
        spices[id] = character.spice ?? null;
        owned[id] = pokemon;
        return {
          ...characterFighter({ id, name: named(pokemon.nickname.trim() || entry.nameFr), pokemon, entry, species: speciesById.get(entry.id), spice: character.spice }),
          owner: character.id,
        };
      });
      const theirField = encounter ? 1 : Math.min(field, foes.length);
      if (encounter) {
        const entry = metEntry!;
        entries[WILD] = entry;
        const fighter = opposingFighter({ id: WILD, name: named(entry.nameFr), entry, species: speciesById.get(entry.id), level: encounter.level, sex: encounter.sex ?? undefined });
        const status = (MAJOR_STATUSES as readonly string[]).includes(encounter.status ?? "") ? [encounter.status as MajorStatus] : [];
        fighters.push({ ...fighter, ...(encounter.hp != null ? { hp: encounter.hp } : {}), status });
      } else {
        foes.forEach((choice, index) => {
          const entry = foeOf(choice);
          const id = `s${index + 1}`;
          entries[id] = entry;
          fighters.push(opposingFighter({
            id, name: named(entry.nameFr), entry, species: speciesById.get(entry.id), level: choice.level, moves: choice.moves, sex: choice.sex, waiting: index >= theirField,
          }));
        });
      }
      const battle = createBattle({
        combatants: fighters, weather, night: (moment ?? encounter?.period) === "nuit",
        season: SEASONS.find((item) => item.value === encounter?.season)?.season,
        freeFlight: encounter?.restricted === true,
        // Each character has one Pokémon on the field, and sends its own.
        rosters: { joueurs: { field: team.length, chooses: true }, adversaires: { field: theirField, chooses: true } },
      });
      const begun: Written = { ...fightValues(battle, owned), ...(encounter ? { [WILD]: { hp: encounter.hp ?? null, status: encounter.status } } : {}) };
      made = {
        tableId, kind: opponent, name: encounter ? "" : trainer.trim(), official, battle, characters: team,
        bags: Object.fromEntries(team.map((character) => [character.id, character.items ?? []])),
        entries, vitamins, spices, owned, auto: false, start: begun, written: sheetValues(owned),
        ...(encounter ? { encounter, turnsBefore: encounter.turns, meeter: meeter.id }
          : { bracelet: { tera: foeTera === ANY_TYPE ? TYPE_NAMES : foeTera ? [foeTera] : [], mega: foeMega } }),
        end: { ptdr: {}, levels: {} },
      };
    } catch (caught) {
      setError(failure(caught, "Combat impossible à lancer."));
      return;
    }
    // The players follow it from its start: the base makes a restore point first. A try stays on this page.
    if (official) {
      setStarting(true);
      try {
        const [begun] = await adapter.startBattles(tableId, [{
          kind: opponent, title: made.name, encounterId: encounter?.id ?? null, characters: team.map((character) => character.id),
          save: { ...saved(made), writer: screenId() },
        }]);
        made.shared = newLink(begun);
      } catch (caught) {
        if (!isMissingFunction(caught)) {
          setError(failure(caught, "Combat impossible à lancer."));
          return;
        }
        made.unshared = NOT_SHARED_YET;
      } finally {
        setStarting(false);
      }
    }
    written.current = made.written;
    wild.current = encounter && official ? encounter : undefined;
    queue.current = Promise.resolve();
    setTypedPtdr(null);
    setFight(made);
    log("info", `Combat de la table (${official ? "reporté sur les fiches" : "essai"}) : ${team.length} personnage${team.length > 1 ? "s" : ""} contre ${encounter ? "une rencontre" : "un dresseur"}`);
  }

  // Started from the page of the table: at once, unless something is missing or a fight goes on already.
  useEffect(() => {
    if (!toLaunch || (!fight && (characters === null || met === undefined))) return;
    setToLaunch(undefined);
    if (fight) {
      if (fight.tableId !== toLaunch.tableId || !fight.encounter || fight.encounter.state !== "active") setError("Un autre combat est en cours sur cet écran : terminez-le ou quittez-le d'abord.");
      return;
    }
    if (!met || missing) return;
    void adapter.listBattles(tableId, {}).catch(() => []).then((battles) => {
      if (battles.some((one) => !one.ended && one.encounterId === met.id)) setError("Le combat contre ce Pokémon est déjà lancé : reprenez-le ci-dessus.");
      else void start();
    });
  });

  function newFight() {
    if (fight?.shared) void stopSharing(fight.shared.id, fight.shared.version);
    if (fight) setChosenTable(fight.tableId);
    setFight(null);
    setMoved(false);
    setError("");
    setChosenOpponent(null);
    wild.current = undefined;
    setReload((value) => value + 1);
  }

  // ---- The end --------------------------------------------------------------------------------------------------------

  async function reward(task: () => Promise<Partial<FightEnd>>, fallback: string) {
    setRewarding(true);
    try {
      const change = await task();
      updateFight((current) => ({ ...current, end: { ...current.end, ...change, error: undefined } }));
    } catch (caught) {
      updateFight((current) => ({ ...current, end: { ...current.end, error: failure(caught, fallback) } }));
    } finally {
      setRewarding(false);
    }
  }

  /** The same PtdR for each character of the fight; those who already have theirs, when one could not be written, are left. */
  const givePtdr = (of: TableFight, change: number) => reward(async () => {
    // What its journal of the PtdR says (migration 0021).
    const note = `${of.battle.outcome === "défaite" ? "Défaite" : "Victoire"} contre ${of.encounter ? `${nameOf(of.encounter.formId)} sauvage` : of.name}`;
    for (const character of of.characters.filter((one) => !of.end.ptdr[one.id])) {
      // Added to the balance of the sheet as it is now; it may go under 0 (DOCUMENT_CODAGE.md, section 17).
      const changed = change === 0 ? null : await adapter.changePtdr(of.tableId, character.id, change, "battle", note);
      const given = { change, total: changed?.ptdr ?? null };
      updateFight((current) => ({ ...current, end: { ...current.end, ptdr: { ...current.end.ptdr, [character.id]: given } } }));
    }
    return {};
  }, "PtdR impossibles à enregistrer.");

  const raiseTeam = (of: TableFight, character: Character) => reward(async () => {
    // Named by the form of the hour it is: the hour may have changed since the fight read the sheets.
    const labels = Object.fromEntries(teamOf(character).map((pokemon) => [pokemon.id, pokemon.nickname.trim() || nameOf(hourForm(pokemon.formId, pokemon.sex, moment))]));
    await adapter.levelUpTeam(of.tableId, character.id, 1, labels);
    return { levels: { ...of.end.levels, [character.id]: (of.end.levels[character.id] ?? 0) + 1 } };
  }, "Montée de niveau impossible.");

  function endOf(of: TableFight) {
    const outcome = of.battle.outcome;
    if (!outcome) return null;
    if (!of.official) return <div className="panel arena-reward" role="status" aria-label="Fin du combat"><p>Fin de l'essai : les fiches et la rencontre n'ont pas changé.</p></div>;
    const saving = of.sheet === "pending";
    const top = (ids: (one: BattleState["combatants"][number]) => boolean) => Math.max(0, ...of.battle.combatants.filter((one) => ids(one) && (one.entered || !one.waiting)).map((one) => one.level));
    const theirs = top((one) => one.side === "adversaires");
    const won = outcome === "victoire";
    const loot = of.encounter?.loot;
    const base = of.kind === "rencontre" ? PTDR_BASES.sauvage : PTDR_BASES.dresseur;
    // The same for everybody: from the strongest Pokémon of each side. « Étrennes » doubles what is won.
    const ours = top((one) => one.side === "joueurs");
    const doubled = won && of.battle.sides.joueurs.coins === true;
    const proposal = (won || outcome === "défaite") && ours > 0 && theirs > 0 ? Math.abs(ptdrProposal(base, theirs, ours, outcome)) * (doubled ? 2 : 1) : null;
    const amount = typedPtdr === null ? proposal ?? 0 : Math.max(0, Math.floor(Number(typedPtdr) || 0));
    const waiting = of.characters.filter((character) => !of.end.ptdr[character.id]);
    const several = of.characters.length > 1;
    return (
      <div className="panel arena-reward" role="status" aria-label="Fin du combat">
        <p className="combat-note">{saving ? "Enregistrement des PV et des statuts…" : of.sheet === "done" ? "PV et statuts enregistrés sur les fiches." : `Non enregistré : ${of.sheet}`}</p>
        {!saving && of.sheet !== "done" && <button className="secondary" type="button" onClick={() => void writeTable(of, of.battle)}>Réessayer</button>}
        {/* A wild Pokémon beaten or caught leaves an object of its zone. */}
        {of.encounter && (won || outcome === "capture") && (loot || !saving) && (
          <div className="arena-reward-row" role="group" aria-label="Objet laissé">
            {loot ? (
              <p>🎁 {loot.item ? <>{nameOf(of.encounter.formId)} laisse <strong>{loot.item}</strong> à {loot.characterName || "un personnage"}.</> : "Aucun objet laissé dans cette zone."}</p>
            ) : (
              <>
                {of.end.lootError && <span className="error" role="alert">Objet laissé : {of.end.lootError}</span>}
                <button className="secondary" type="button" onClick={() => void writeTable(of, of.battle)}>🎁 Donner l'objet laissé à {receiverOf(of).sheet.name}</button>
              </>
            )}
            {loot?.item && of.characters.find((character) => character.id === loot.characterId)?.title === FINDER_TITLE && (
              <small className="combat-note">Titre {FINDER_TITLE} : deux tirages, le plus rare est gardé.</small>
            )}
          </div>
        )}
        {proposal !== null && waiting.length > 0 && (
          <div className="arena-reward-row" role="group" aria-label={won ? "PtdR gagnés" : "PtdR perdus"}>
            <label>💰 {won ? "PtdR gagnés" : "PtdR perdus"}{several ? " par chacun" : ""}{" "}
              <input type="number" min={0} step={1} value={typedPtdr ?? String(proposal)} onChange={(event) => setTypedPtdr(event.target.value)} />
            </label>
            <button className="secondary" type="button" disabled={rewarding || saving} onClick={() => void givePtdr(of, won ? amount : -amount)}>
              {won ? "Donner" : "Retirer"} les PtdR{several ? " à chacun" : ` à ${of.characters[0].sheet.name}`}
            </button>
            {doubled && <small className="combat-note">« Étrennes » : gain doublé.</small>}
          </div>
        )}
        {of.characters.map((character) => {
          const name = character.sheet.name;
          const given = of.end.ptdr[character.id];
          const levels = of.end.levels[character.id] ?? 0;
          if (!given && !won && outcome !== "capture") return null;
          return (
            <div key={character.id} className="arena-reward-row" role="group" aria-label={`Récompenses de ${name}`}>
              <strong>{name}</strong>
              {given && <span>💰 {given.change >= 0 ? `${given.change} PtdR donnés` : `${-given.change} PtdR retirés`}{given.total === null ? "" : ` (${given.total} désormais)`}</span>}
              {(won || outcome === "capture") && (
                <button
                  className="secondary" type="button" disabled={rewarding || saving} title={`Toute l'équipe de ${name} monte d'un niveau, comme avec le bouton de sa fiche`}
                  onClick={() => void raiseTeam(of, character)}
                >
                  ⬆️ Monter l'équipe d'un niveau{levels > 0 ? ` (+${levels})` : ""}
                </button>
              )}
            </div>
          );
        })}
        {of.end.error && <p className="error" role="alert">{of.end.error}</p>}
      </div>
    );
  }

  if (mastered.length === 0) {
    return <p className="empty">Le combat de la table se joue avec les personnages d'une table dont vous êtes meneur.</p>;
  }

  const bar = table && <ClockBar adapter={adapter} table={table} master onChanged={() => onTablesChanged?.()} />;
  if (fight) {
    const names = Object.fromEntries(fight.characters.map((character) => [character.id, character.sheet.name]));
    const encounter = fight.encounter;
    const over = encounter && fight.official && !fight.battle.outcome && (encounter.state === "fled" || encounter.state === "ended");
    const transforms: Partial<Record<TrainerKey, SideTransforms>> = Object.fromEntries(
      fight.characters.map((character) => [`joueurs:${character.id}`, braceletOf(character, fight.bags[character.id] ?? [])]),
    );
    const { bracelet } = fight;
    if (bracelet) transforms.adversaires = { teraTypes: bracelet.tera, mega: () => bracelet.mega };
    return (
      <section aria-label="Combat de la table">
        {bar}
        <div className="arena-bar">
          <span className="combat-note">
            {fight.official
              ? `⚔️ Chaque changement de PV ou de statut est reporté aussitôt sur les fiches${encounter ? " et sur la rencontre" : ""}.`
              : "🧪 Essai : ni les fiches ni la rencontre ne changent."}
          </span>
          {fight.battle.outcome ? <button className="secondary" type="button" onClick={newFight}>Nouveau combat</button> : (
            <HoldButton title="Clic maintenu : quitter ce combat et en préparer un autre" onClick={() => setError("Maintenez le clic pour quitter le combat en cours.")} onHold={newFight}>Nouveau combat</HoldButton>
          )}
        </div>
        {fight.official && <SharingNote shared={fight.shared !== undefined} reason={fight.unshared} trouble={sharing.trouble} moved={moved} />}
        {error && <p className="error" role="alert">{error}</p>}
        {fight.sheet && fight.sheet !== "done" && fight.sheet !== "pending" && !fight.battle.outcome && (
          <p className="error" role="alert">
            Non enregistré : {fight.sheet}{" "}
            <button className="secondary" type="button" onClick={() => void writeTable(fight, fight.battle)}>Réessayer</button>
          </p>
        )}
        {over && <p className="error" role="alert">La rencontre a été terminée depuis la page de la table : le combat peut continuer, mais plus aucune Ball ne peut être lancée.</p>}
        <BattleView
          battle={fight.battle}
          onChange={(next) => changeBattle(fight, next)}
          entries={fight.entries}
          speciesById={speciesById}
          vitamins={fight.vitamins}
          spices={fight.spices}
          opponent={fight.kind === "dresseur" ? fight.name : undefined}
          trainers={names}
          balls={fight.official && encounter ? {
            ready: encounter.state === "active" ? encounter.throwRequests?.length ?? 0 : 0, awaiting: encounter.state === "active" && encounter.awaiting,
            threw: encounter.turnThrows?.map((ball) => ball.characterId) ?? [], onThrow: throwBalls, onAfter: afterBall,
          } : undefined}
          players={playersOf(played(fight), {
            battles: sharing.battles, balls: encounter?.state === "active" ? encounter.throwRequests?.map((request) => request.characterId) : [],
            onLink: (change) => updateFight((current) => (current.shared ? { ...current, shared: change(current.shared) } : current)),
          })}
          transforms={transforms}
          distortion={distortion}
          lookup={lookup}
          secret={fight.kind === "dresseur" && fight.official ? SECRET : undefined}
          items={{
            stock: fight.characters.flatMap((character) => (fight.bags[character.id] ?? []).filter((line) => isBattleItem(line.item))
              .map((line) => ({ item: line.item, quantity: line.quantity, owner: character.id }))),
            // A try spends nothing from the bags: only its own copy of them.
            onUse: async (item, owner) => {
              if (!owner) return;
              const bag = fight.official ? await adapter.addItem(fight.tableId, owner, item, -1)
                : (fight.bags[owner] ?? []).map((line) => (line.item === item ? { ...line, quantity: line.quantity - 1 } : line));
              updateFight((current) => ({ ...current, bags: { ...current.bags, [owner]: bag } }));
            },
          }}
          auto={{ on: fight.auto, onChange: (on) => updateFight((current) => ({ ...current, auto: on })) }}
          reward={endOf(fight)}
        />
      </section>
    );
  }

  /** Those the hour changes, as they will fight. */
  const turned = foes.filter((choice) => foeOf(choice).id !== choice.pokemonId).map((choice) => foeOf(choice).nameFr);
  return (
    <>
    {bar}
    <section className="panel arena-setup" aria-label="Préparer le combat de la table">
      <OtherBattles
        battles={sharing.battles.filter((one) => !one.closed && one.kind !== "duel")} busy={starting}
        nameOf={(id) => characters?.find((character) => character.id === id)?.sheet.name}
        onResume={(battle) => void resume(battle)} onStop={(battle) => void stopSharing(battle.id, battle.version)}
      />
      <div className="arena-setup-row">
        {mastered.length > 1 && (
          <label>Table
            <select value={tableId} onChange={(event) => { setChosenTable(event.target.value); setChosenWeather(null); setTaking({}); setChosenOpponent(null); setChoosing(false); }}>
              {mastered.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )}
        <fieldset className="arena-mode">
          <legend>Adversaire</legend>
          <label>
            <input type="radio" name="table-opponent" checked={opponent === "rencontre"} onChange={() => setChosenOpponent("rencontre")} /> ❗ {met ? "Rencontre en cours" : "Rencontre"}
          </label>
          <label><input type="radio" name="table-opponent" checked={opponent === "dresseur"} onChange={() => setChosenOpponent("dresseur")} /> 🧑 Dresseur</label>
        </fieldset>
        <label className="combat-check" title="Décochée : un essai, ni les fiches ni la rencontre ne changent">
          <input type="checkbox" checked={official} onChange={(event) => setOfficial(event.target.checked)} /> Reporter sur les fiches
        </label>
        <button className="secondary" type="button" title="Relire les personnages et la rencontre" onClick={() => setReload((value) => value + 1)}>🔄 Actualiser</button>
      </div>
      {characters === null ? <p className="loading">Chargement des personnages…</p> : characters.length === 0 ? <p className="empty">Aucun personnage dans cette table.</p> : (
        <ul className="arena-challengers" aria-label="Personnages qui combattent">
          {characters.map((character) => {
            const fit = fitOf(character).length;
            return (
              <li key={character.id} className={`arena-challenger${takesPart(character) ? "" : " is-off"}`}>
                <label className="combat-check">
                  <input type="checkbox" checked={takesPart(character)} onChange={(event) => setTaking((all) => ({ ...all, [character.id]: event.target.checked }))} />
                  <strong>{character.sheet.name}</strong>{character.npc ? " (PNJ)" : ""}{restsAt(character, tableId) ? " · ⛺ au camp" : ""} · {fit} Pokémon en état de combattre
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <p className="combat-note">Chaque personnage a un Pokémon sur le terrain et garde le reste de son équipe en réserve.</p>
      {met === undefined ? <p className="loading">Recherche d'une rencontre…</p> : opponent === "rencontre" ? (
        <>
        {met ? <p>
          ❗ {nameOf(met.formId)}, niveau {met.level}{met.shiny ? " ✨" : ""} · {met.hp ?? met.maxHp ?? "?"} / {met.maxHp ?? "?"} PV{met.status ? ` · ${met.status}` : ""} · {ENCOUNTER_ZONES.find((zone) => zone.id === met.zone)?.name ?? met.zone}, {PLACE_LABELS[met.place]}{met.metByName ? ` · rencontré par ${met.metByName}` : ""}
        </p> : <p className="combat-note">Aucune rencontre en cours : choisissez-la ici, ou tirez-la au dé depuis la page de la table.</p>}
        {met && team.length > 1 && (
          <label title="L'objet que laisse le Pokémon lui revient, sauf s'il n'a plus de Pokémon en combat">Personnage qui rencontre le Pokémon{" "}
            <select value={meeter.id} onChange={(event) => setChosenMeeter(event.target.value)}>
              {team.map((character) => <option key={character.id} value={character.id}>{character.sheet.name}</option>)}
            </select>
          </label>
        )}
        {met && !choosing ? <button type="button" className="secondary encounter-other" onClick={() => setChoosing(true)}>❗ Choisir un autre Pokémon</button> : characters && characters.length > 0 && (
          <ChosenEncounterForm
            characters={characters.map((character) => ({ id: character.id, name: `${character.sheet.name || "Personnage sans nom"}${character.npc ? " (PNJ)" : ""}` }))}
            scenario={table?.scenario} zone={table?.zone} busy={starting} onStart={(chosen) => void meetChosen(chosen)}
            onPokedex={(pokemonId, onPick) => onPokedex(pokemonId, onPick, true)}
          />
        )}
        </>
      ) : (
        <>
          <div className="arena-setup-row">
            <label><span>Nom du dresseur <Required /></span>
              <input type="text" value={trainer} maxLength={60} aria-label="Nom du dresseur" onChange={(event) => setTrainer(event.target.value)} />
            </label>
            <label title="Les autres attendent en réserve">Ses Pokémon sur le terrain
              <input type="number" min={1} max={foes.length} value={Math.min(field, foes.length)} onChange={(event) => setField(Math.max(1, Math.min(foes.length, Math.floor(Number(event.target.value) || 1))))} />
            </label>
            <label title="Une fois par combat, comme les joueurs">Téracristallisation
              <select value={foeTera} onChange={(event) => setFoeTera(event.target.value)}>
                <option value="">Non</option>
                <option value={ANY_TYPE}>Type choisi en combat</option>
                {TYPE_NAMES.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className="combat-check" title="Une fois par combat, pour un Pokémon qui a une Méga-évolution">
              <input type="checkbox" checked={foeMega} onChange={(event) => setFoeMega(event.target.checked)} /> Méga-évolution
            </label>
          </div>
          <div className="combat-team table-foes">
            {foes.map((choice, index) => (
              <FighterForm
                key={choice.key}
                title={`Pokémon du dresseur ${index + 1}`}
                choice={choice}
                onChange={(next) => setFoes((list) => list.map((item) => (item.key === choice.key ? next : item)))}
                onRemove={foes.length > 1 ? () => setFoes((list) => list.filter((item) => item.key !== choice.key)) : undefined}
                onPokedex={() => onPokedex(choice.pokemonId, (pokemonId) => setFoes((list) => list.map((item) => (item.key === choice.key ? choiceOf(pokemonId, item.level, item.key) : item))))}
              />
            ))}
            {foes.length < MAX_TEAM && (
              <button type="button" className="secondary" onClick={() => setFoes((list) => [...list, choiceOf(list.at(-1)!.pokemonId, list.at(-1)!.level)])}>➕ Ajouter un Pokémon au dresseur</button>
            )}
          </div>
          {turned.length > 0 && <p className="combat-note">{moment === "nuit" ? "🌙 Il fait nuit" : "☀️ Il fait jour"} : {turned.join(", ")}.</p>}
        </>
      )}
      <div className="arena-start">
        <label className="combat-check">Météo{" "}
          <select value={weather} onChange={(event) => setChosenWeather(event.target.value as Weather)}>{WEATHERS.map((name) => <option key={name} value={name}>{name}</option>)}</select>
        </label>
        <button className="primary" type="button" disabled={Boolean(missing) || starting || characters === null || met === undefined} onClick={() => void start()}>Lancer le combat</button>
        {characters !== null && missing && <span className="combat-note">{missing}</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    </>
  );
}
