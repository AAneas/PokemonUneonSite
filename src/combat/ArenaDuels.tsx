/**
 * The duels of an arena (DOCUMENT_CODAGE.md, slice 12; questionnaires 112, 113, 144, 145 and 146). Each challenger of a
 * table fights its own copy of a champion, chosen among all of them (each has its own team, demand of 28/12/2026),
 * with its arena team or its « vraie équipe ». The trainers choose the number of Pokémon of the fight; the challenger
 * then sends any Pokémon of its team as it goes, until that many different ones entered (an official fight). Against a
 * pair of champions, a duo: two Pokémon of each side on the field. The game master plays the copies, or ticks « Auto »
 * for the site to play them; the objects of the bag are allowed (one a turn, without losing the turn), and the bracelet
 * of the character (Bracelet Téra, Bracelet Téra-Méga) too.
 *
 * A simulation touches no sheet, until the game master clicks « Reporter sur la fiche »: its badges and the HP its
 * challenger starts with may be set. In an official fight, every change of HP or status is written on the sheet at
 * once, and the winner gets the badge; after a defeat at the first arena, the site offers the badge all the same and
 * the game master gives it or not. From the second arena, a defeat gives no badge.
 *
 * Demands of 28/12/2026 (evening): the champion is chosen among frames (ChampionPicker), Rose among them at the first
 * arena; in an official fight the Pokémon of the champion stay out of sight until they enter; each trainer may change
 * Pokémon while a turn is prepared, without its cost; a pair of champions is one team, the pair only shows. After an
 * official duel the site proposes PtdR (questionnaire 95) and the rise of the team, for the game master to give.
 *
 * The game master leads the duels here; in an official one, the player of the challenger follows it and chooses on their
 * own screen (PlayerBattle, migration 0018), as the fights of a table do. A simulation stays on this page.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ClockBar } from "../clock/ClockBar";
import { HoldButton } from "../components/HoldButton";
import { orderedBadges } from "../data/badges";
import { hourForm } from "../data/dayForms";
import { stagesFinder } from "../data/evolution";
import type { GameAdapter } from "../data/gameAdapter";
import { requestOfficials, usePokedex, workbookPokedex } from "../data/pokemonData";
import { isMissingFunction } from "../data/rpc";
import { TYPE_NAMES } from "../data/typeEffectiveness";
import { createBattle, isBattleItem, type BattleState, type CombatantInput, type Side } from "../domain/combat/battle";
import { restsAt } from "../domain/character";
import { momentOf } from "../domain/rules/clock";
import {
  BADGE_LEVELS, CHAMPIONS, PTDR_BASES, TRUE_TEAM_LEVEL, championLevel, championMost, championTeam, championTrueTeam, duelReward, isPair, ptdrProposal,
  type Champion, type EvolveAt,
} from "../domain/rules/gym";
import { signedPtdr } from "../domain/rules/shop";
import { ofName } from "../domain/words";
import { showBattleOf } from "../liveBattles";
import { log } from "../logger";
import type { AppUser, BagItem, Character, LoadedBattle, OwnedPokemon, SharedBattle, Table, TableMembership } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { BattleView } from "./BattleView";
import type { SideTransforms, Vitamins } from "./battlePlan";
import { ChampionPicker, hostOf } from "./ChampionPicker";
import { FIGHTERS_BY_ID, workbookEntry } from "./combatData";
import { NOT_SHARED_YET, OtherBattles, SharingNote } from "./SharingNotes";
import { playersOf, saveOf, type PlayedFight } from "./sharedPlay";
import { newLink, screenId, useSharing, type SharedFight, type SharedLink } from "./sharing";
import { atHour } from "./fightHour";
import { braceletOf, characterFighter, fightValues, namesApart, opposingFighter, sheetValues, teamOf, writeFighters, type Written } from "./tableFighters";
import "./combat.css";

const stagesOf = stagesFinder(workbookPokedex);
/** What a Pokémon of a champion evolves into at a level: its first evolution by level that can fight, or none. */
const evolveAt: EvolveAt = (pokemonId, level) => {
  const stages = stagesOf(workbookEntry(pokemonId)).filter((stage) => stage.level !== null && stage.level <= level && FIGHTERS_BY_ID.has(stage.entry.id));
  return stages[0]?.entry.id ?? null;
};

/** The most badges a simulation may take into account. */
const MOST_BADGES = BADGE_LEVELS.length;

/** The champion proposed to a character: the first one, in the order of the route, whose badge it lacks. */
function nextChampion(badges: readonly string[] | undefined): Champion {
  return CHAMPIONS.find((champion) => !badges?.includes(champion.badge)) ?? CHAMPIONS[CHAMPIONS.length - 1];
}

type Mode = "simulation" | "officiel";

/** What a challenger chose before the duels. */
interface Setup {
  on: boolean;
  champion: string;
  count: number;
  /** The « vraie équipe » of the champion: for the rematches and the last fight. */
  trueTeam: boolean;
  /** Against a pair of champions: two Pokémon of each side on the field. */
  duo: boolean;
  /** A simulation: the badges taken into account (those of the sheet when left out). */
  badges?: number;
  /** A simulation: the challenger starts with all its HP, or with those of its sheet. */
  fullHp: boolean;
}

/** What the end of a duel gave. */
interface DuelEnd {
  /** « pending » while the HP and statuses are written on the sheet, « done » once they are, « simulation »; else what went wrong. */
  saved: string;
  reward: ReturnType<typeof duelReward>;
  /** The badge was given: to the winner by the site, or after a defeat at the first arena by the game master. */
  given: boolean;
  error?: string;
  /** The PtdR the game master gave after the duel (taken back when negative), and the PtdR of the character then. */
  ptdr?: number;
  ptdrTotal?: number;
  /** How many times the game master raised the whole team by one level after the duel. */
  levels?: number;
  /** What went wrong with the PtdR or the levels. */
  rewardError?: string;
}

interface Duel {
  key: string;
  tableId: string;
  character: Character;
  champion: Champion;
  battle: BattleState;
  entries: Record<string, PokemonEntry>;
  vitamins: Record<string, Vitamins | undefined>;
  /** The spice of the last camping of the character, for each fighter of its side. */
  spices: Record<string, Character["spice"]>;
  /** The Pokémon of the character behind each fighter of its side. */
  owned: Record<string, OwnedPokemon>;
  /** The fighters of the champion that may mega-evolve (« [Méga-] » in its team). */
  megaIds: string[];
  auto: boolean;
  bag: BagItem[];
  end: DuelEnd | null;
  /** An official fight; a simulation when false. Duels kept before 28/12/2026 have none: official. */
  official?: boolean;
  /** Its « vraie équipe »: Téracristallisation free. */
  trueTeam?: boolean;
  /** The badges the copy of the champion was made for. */
  badges?: number;
  /** What the sheet holds now for each fighter of the challenger, as the duel knows it. */
  written?: Written;
  /** What each fighter of the challenger started the fight with. */
  start?: Written;
  /** How the last writing on the sheet went: « pending », « done », or what went wrong. */
  sheet?: string;
  /** How its player follows it; none: they do not, for the reason `unshared` gives (none for a simulation). */
  shared?: SharedLink;
  unshared?: string;
}

/** What the base keeps of it: what the sheet holds and the sharing are read again when it is resumed. */
type KeptDuel = Omit<Duel, "written" | "sheet" | "shared" | "unshared">;
function keptOf(duel: Duel): KeptDuel {
  const { written: _written, sheet: _sheet, shared: _shared, unshared: _unshared, ...kept } = duel;
  return kept;
}

const OUTCOME_MARKS: Record<string, string> = { victoire: "🏅", défaite: "❌", fuite: "🏳️", capture: "🏳️" };

/**
 * The duels of a game master, turn after turn, kept by their browser (slice 2, « Sauvegarder les tours »): a reload of
 * the page loses none of them, until « Nouveaux duels ». A duel whose end was being written is told to be checked.
 */
const SAVED_DUELS = "uneon.duels.v1";
const RELOADED = "la page a été rechargée pendant l'enregistrement : vérifiez la fiche";
const readAgain = (duel: Duel): Duel => ({
  ...duel, ...(duel.end?.saved === "pending" ? { end: { ...duel.end, saved: RELOADED } } : {}), ...(duel.sheet === "pending" ? { sheet: RELOADED } : {}),
});

function savedDuels(userId: string): Duel[] {
  try {
    const saved = JSON.parse(localStorage.getItem(`${SAVED_DUELS}.${userId}`) ?? "[]") as unknown;
    if (!Array.isArray(saved)) return [];
    return (saved as Duel[]).filter((duel) => duel && typeof duel.key === "string" && duel.battle && duel.character && duel.champion).map(readAgain);
  } catch {
    return [];
  }
}

function saveDuels(userId: string, duels: readonly Duel[]): void {
  try {
    if (duels.length > 0) localStorage.setItem(`${SAVED_DUELS}.${userId}`, JSON.stringify(duels));
    else localStorage.removeItem(`${SAVED_DUELS}.${userId}`);
  } catch {
    // A full storage: the duels stay on the page only.
  }
}

const failure = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

/** In an official fight, the Pokémon of the champion stay out of sight until they enter (demand of 28/12/2026). */
const SECRET: readonly Side[] = ["adversaires"];

/**
 * The PtdR the site proposes after an official duel (questionnaire 95): the base of a champion, more or less with the
 * gap of level; a loss after a defeat; nothing after a duel given up. ASSUMPTION (28/12/2026): the gap is that of the
 * highest levels each side sent into the fight.
 */
function ptdrOf(duel: Duel): { amount: number; theirs: number; mine: number } | null {
  const outcome = duel.battle.outcome;
  if (outcome !== "victoire" && outcome !== "défaite") return null;
  const top = (side: Side) => Math.max(0, ...duel.battle.combatants.filter((one) => one.side === side && (one.entered || !one.waiting)).map((one) => one.level));
  const theirs = top("adversaires");
  const mine = top("joueurs");
  if (theirs === 0 || mine === 0) return null;
  return { amount: ptdrProposal(PTDR_BASES.champion, theirs, mine, outcome), theirs, mine };
}

export function ArenaDuels({ adapter, user, tables, memberships, onTablesChanged }: {
  adapter: GameAdapter;
  user: AppUser;
  tables: readonly Table[];
  memberships: readonly TableMembership[];
  /** The hour of the table changed: the tables are to be read again. */
  onTablesChanged?: () => Promise<void> | void;
}) {
  const mastered = tables.filter((table) => memberships.some((item) => item.tableId === table.id && item.userId === user.id && item.role === "mj"));
  const [chosenTable, setChosenTable] = useState("");
  const tableId = mastered.some((table) => table.id === chosenTable) ? chosenTable : mastered[0]?.id ?? "";
  const [characters, setCharacters] = useState<Character[] | null>(null);
  const [reload, setReload] = useState(0);
  // A simulation first: nothing is written on a sheet unless the game master asks.
  const [mode, setMode] = useState<Mode>("simulation");
  const official = mode === "officiel";
  const [setups, setSetups] = useState<Record<string, Partial<Setup>>>({});
  const [duels, setDuels] = useState<Duel[]>(() => savedDuels(user.id));
  const [shown, setShown] = useState(() => {
    const saved = savedDuels(user.id);
    return (saved.find((duel) => duel.end === null) ?? saved[0])?.key ?? "";
  });
  useEffect(() => saveDuels(user.id, duels), [user.id, duels]);
  /** The table of the duels on the page, else the one they are prepared for. */
  const played = duels[0]?.tableId;
  // The Monde Distorsion, ticked by the game masters of the table: one transformation of each kind a fight.
  const table = mastered.find((item) => item.id === (played ?? tableId));
  const distortion = table?.discoveries?.includes("distorsion") ?? false;
  /** Day or night at the table: the duels follow it, as the forms that change with it (decision of 31/12/2026). */
  const moment = table?.clock === undefined ? null : momentOf(table.clock);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  /** The duels that what another screen made of them replaced on this page. */
  const [moved, setMoved] = useState<Record<string, boolean>>({});
  // The PtdR the game master types after each duel, and the duel whose reward is being written.
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [rewarding, setRewarding] = useState("");
  // What each duel wrote on the sheet, read by the writing that follows (the state of the page may lag behind).
  const written = useRef<Record<string, Written>>({});
  // The writings of each duel, one after the other.
  const queues = useRef<Record<string, Promise<void>>>({});

  const { pokedex: everyPokemon } = usePokedex();
  useEffect(() => requestOfficials(), []);
  const byId = useMemo(() => new Map(everyPokemon.map((pokemon) => [pokemon.id, pokemon])), [everyPokemon]);
  const lookup = useMemo(() => (id: string) => byId.get(id), [byId]);
  const speciesById = useMemo(() => new Map(everyPokemon.map((pokemon) => [pokemon.id, pokemon.species])), [everyPokemon]);
  /** Its Pokémon in the Pokédex, when it has the statistics a fight needs. */
  const fighterOf = (pokemon: OwnedPokemon) => {
    const entry = byId.get(pokemon.formId) ?? workbookEntry(pokemon.formId);
    return entry?.baseStats?.length === 6 ? entry : undefined;
  };

  // A game master moved the clock during the duels: they follow, and the players see it.
  useEffect(() => {
    setDuels((all) => {
      const next = all.map((duel) => atHour(duel, moment, (formId) => byId.get(formId) ?? workbookEntry(formId), (formId) => speciesById.get(formId)));
      return next.every((duel, index) => duel === all[index]) ? all : next;
    });
  }, [moment, duels, byId, speciesById]);

  const readTable = played ?? tableId;
  useEffect(() => {
    if (!readTable) return undefined;
    let live = true;
    setCharacters(null);
    adapter.listTableCharacters(readTable)
      .then((list) => {
        if (live) setCharacters(list.flatMap((item) => (item.full && !item.draft ? [item] : [])));
      })
      .catch((caught: unknown) => {
        if (live) setError(caught instanceof Error ? caught.message : "Personnages illisibles.");
      });
    return () => { live = false; };
  }, [adapter, readTable, reload, moment]);

  /**
   * What a challenger chose, completed by what the site proposes: the first champion whose badge it lacks, its arena
   * team, a duo against a pair, as many Pokémon as the champion may send and it has; its badges and HP of the sheet.
   */
  function setupOf(character: Character): Setup & { most: number; sheetBadges: number; fit: OwnedPokemon[] } {
    const stored = setups[character.id] ?? {};
    const champion = CHAMPIONS.find((one) => one.id === stored.champion) ?? nextChampion(character.badges);
    const sheetBadges = orderedBadges(character.badges).length;
    const badges = official ? sheetBadges : Math.max(0, Math.min(MOST_BADGES, stored.badges ?? sheetBadges));
    // A rival has no « vraie équipe ».
    const trueTeam = (stored.trueTeam ?? false) && champion.trueTeam.length > 0;
    const duo = isPair(champion) && (stored.duo ?? true);
    const fullHp = !official && (stored.fullHp ?? false);
    // A Pokémon K.O. fights only when the simulation gives it all its HP back.
    const fit = teamOf(character).filter((pokemon) => fighterOf(pokemon) && (fullHp || pokemon.hp !== 0));
    const most = championMost(champion, badges, trueTeam);
    const least = duo ? Math.min(2, most) : 1;
    const count = Math.max(least, Math.min(most, stored.count ?? Math.max(least, Math.min(most, fit.length))));
    return { on: stored.on ?? (!character.npc && !restsAt(character, tableId)), champion: champion.id, count, trueTeam, duo, badges, fullHp, most, sheetBadges, fit };
  }
  const changeSetup = (character: Character, change: Partial<Setup>) => setSetups((all) => ({ ...all, [character.id]: { ...all[character.id], ...change } }));

  const challengers = (characters ?? []).filter((character) => setupOf(character).on);
  const unready = challengers.flatMap((character) => (setupOf(character).fit.length > 0 ? [] : [`${character.sheet.name} : aucun Pokémon en état de combattre.`]));

  /** The duel of a challenger against its own copy of the champion. */
  function duelOf(character: Character, setup: Setup, champion: Champion): Duel {
    const badges = setup.badges ?? orderedBadges(character.badges).length;
    const field = setup.duo ? 2 : 1;
    const entries: Record<string, PokemonEntry> = {};
    const vitamins: Record<string, Vitamins | undefined> = {};
    const spices: Record<string, Character["spice"]> = {};
    const owned: Record<string, OwnedPokemon> = {};
    const team = teamOf(character).filter((pokemon) => fighterOf(pokemon) && (setup.fullHp || pokemon.hp !== 0));
    const picks = (setup.trueTeam ? championTrueTeam(champion, setup.count) : championTeam(champion, badges, setup.count, evolveAt))
      .map((pick) => ({ ...pick, pokemonId: hourForm(pick.pokemonId, null, moment) }))
      .filter((pick) => FIGHTERS_BY_ID.has(pick.pokemonId));
    // Two Pokémon of the same name are told apart in the journal: « Wagomine 1 », « Wagomine 2 ».
    const names = [
      ...team.map((pokemon) => pokemon.nickname.trim() || fighterOf(pokemon)!.nameFr),
      ...picks.map((pick) => FIGHTERS_BY_ID.get(pick.pokemonId)!.nameFr),
    ];
    const named = namesApart(names);
    // Its whole team waits: the challenger sends its Pokémon as the fight goes (demand of 28/12/2026).
    const mine: CombatantInput[] = team.map((pokemon, index) => {
      const entry = fighterOf(pokemon)!;
      const id = `j${index + 1}`;
      entries[id] = entry;
      vitamins[id] = pokemon.vitamins;
      spices[id] = character.spice ?? null;
      owned[id] = pokemon;
      return characterFighter({
        id, name: named(pokemon.nickname.trim() || entry.nameFr), pokemon, entry, species: speciesById.get(entry.id), spice: character.spice, fullHp: setup.fullHp,
      });
    });
    const megaIds: string[] = [];
    const theirs: CombatantInput[] = picks.map((pick, index) => {
      const entry = FIGHTERS_BY_ID.get(pick.pokemonId)!;
      const id = `c${index + 1}`;
      entries[id] = entry;
      if (pick.mega) megaIds.push(id);
      // A pair of champions sends its first two together: one each.
      return opposingFighter({ id, name: named(entry.nameFr), entry, species: speciesById.get(entry.id), level: pick.level, waiting: index >= field });
    });
    // A pair of champions is one team (demand of 28/12/2026): one list of Pokémon, two of them on the field. The
    // champion chooses who enters too: the game master among those proposed, or the site with « Auto ».
    const battle = createBattle({
      combatants: [...mine, ...theirs], night: moment === "nuit",
      rosters: { joueurs: { most: setup.count, field, chooses: true }, adversaires: { field, chooses: true } },
    });
    return {
      key: `${character.id}:${champion.id}:${Date.now()}`, tableId, character, champion, battle,
      entries, vitamins, spices, owned, megaIds, auto: false, bag: character.items ?? [], end: null,
      official, trueTeam: setup.trueTeam, badges, start: fightValues(battle, owned),
      written: sheetValues(owned),
    };
  }

  async function start() {
    if (unready.length > 0 || challengers.length === 0 || starting) return;
    setError("");
    let made: Duel[];
    try {
      made = challengers.map((character) => {
        const setup = setupOf(character);
        return duelOf(character, setup, CHAMPIONS.find((one) => one.id === setup.champion) ?? CHAMPIONS[0]);
      });
    } catch (caught) {
      setError(failure(caught, "Duels impossibles à lancer."));
      return;
    }
    // Their players follow them from their start: the base makes a restore point first. A simulation stays on this page.
    if (official) {
      setStarting(true);
      try {
        const begun = await adapter.startBattles(tableId, made.map((duel) => ({
          kind: "duel", title: duel.champion.name, encounterId: null, characters: [duel.character.id], save: { ...savedOf(duel), writer: screenId() },
        })));
        made = made.map((duel, index) => ({ ...duel, shared: newLink(begun[index]) }));
      } catch (caught) {
        if (!isMissingFunction(caught)) {
          setError(failure(caught, "Duels impossibles à lancer."));
          return;
        }
        made = made.map((duel) => ({ ...duel, unshared: NOT_SHARED_YET }));
      } finally {
        setStarting(false);
      }
    }
    written.current = {};
    setMoved({});
    setDuels(made);
    setShown(made[0].key);
    log("info", `Duels d'arène (${official ? "combat officiel" : "simulation"}) : ${made.length} challenger${made.length > 1 ? "s" : ""}`);
  }

  /** Back to the choice of the duels, proposed again from what the duels changed (badges won, Pokémon K.O.). */
  function newDuels() {
    for (const { shared } of duels) if (shared) void stopSharing(shared.id, shared.version);
    if (played) setChosenTable(played);
    setDuels([]);
    setShown("");
    setError("");
    setMoved({});
    setSetups({});
    setAmounts({});
    written.current = {};
    setReload((value) => value + 1);
  }

  const updateDuel = (key: string, change: (duel: Duel) => Duel) => setDuels((all) => all.map((duel) => (duel.key === key ? change(duel) : duel)));

  // ---- The players on their own screen --------------------------------------------------------------------------------

  // The HP of the duels are on the screen: the journal of the table does not announce them once more.
  useEffect(() => (played ? showBattleOf(played) : undefined), [played]);
  const playedOf = useCallback((duel: Duel): PlayedFight => ({
    battle: duel.battle, characters: [duel.character], entries: duel.entries, link: duel.shared, leader: user.id,
    toolsOf: (character) => ({
      belongs: (one) => one.side === "joueurs", rights: braceletOf(character, duel.bag), bag: duel.bag, duel: true,
      entries: duel.entries, lookup, vitamins: duel.vitamins, spices: duel.spices, distortion,
    }),
  }), [lookup, distortion, user.id]);
  const savedOf = useCallback((duel: Duel) => saveOf(playedOf(duel), { duel: keptOf(duel) }), [playedOf]);

  /** A duel as the base keeps it, shown here from now on: with the bag and the HP of the sheet as they are now. */
  const resumeDuel = useCallback(async (loaded: LoadedBattle): Promise<string> => {
    const kept = (loaded.state as { duel?: KeptDuel } | null)?.duel;
    if (!kept?.battle || !kept.character || !kept.champion) throw new Error("Duel illisible.");
    const now = (await adapter.listTableCharacters(loaded.tableId)).find((one) => one.id === kept.character.id);
    const pokemon = new Map((now?.full ? now.pokemon : []).map((one) => [one.id, one]));
    const held = sheetValues(Object.fromEntries(Object.entries(kept.owned).map(([id, one]) => [id, pokemon.get(one.id) ?? one])));
    written.current[kept.key] = held;
    // The character stays the one who began the duel: what the duel gives depends on the badges it had then.
    const duel = readAgain({ ...kept, bag: now?.full ? now.items ?? [] : kept.bag, written: held, sheet: "done", shared: newLink(loaded) });
    setDuels((all) => (all.some((one) => one.key === duel.key) ? all.map((one) => (one.key === duel.key ? duel : one)) : [...all, duel]));
    return duel.key;
  }, [adapter]);

  // Several duels at once: what one of them changes makes nothing again of the others.
  const made = useMemo(() => ({ savedOf, fights: new WeakMap<Duel, SharedFight>() }), [savedOf]);
  const shared = useMemo<readonly SharedFight[]>(() => duels.flatMap((duel) => {
    if (!duel.shared) return [];
    const fight = made.fights.get(duel) ?? { link: duel.shared, save: () => made.savedOf(duel) };
    made.fights.set(duel, fight);
    return [fight];
  }), [duels, made]);
  const changeLink = (id: string, change: (duel: Duel, link: SharedLink) => Duel) => setDuels((all) => all.map((duel) => (duel.shared?.id === id ? change(duel, duel.shared) : duel)));
  const sharing = useSharing({
    adapter, tableId: readTable, fights: shared, live: duels.some((duel) => duel.shared && !duel.battle.outcome),
    onSaved: (id, version) => changeLink(id, (duel, link) => ({ ...duel, shared: { ...link, version } })),
    onMoved: async (loaded) => {
      const key = await resumeDuel(loaded);
      setMoved((all) => ({ ...all, [key]: true }));
    },
    onOver: (id) => changeLink(id, ({ shared: _shared, ...duel }) => ({ ...duel, unshared: "ce duel a été arrêté : un autre l'a remplacé, ou la table est revenue en arrière" })),
  });

  /** A duel of the table that this page does not play: led from another device, or left as the page was closed. */
  async function resume(battle: SharedBattle) {
    setError("");
    setStarting(true);
    try {
      setShown(await resumeDuel(await adapter.loadBattle(battle.id)));
      log("info", "Duel d'arène repris sur cet écran");
    } catch (caught) {
      setError(failure(caught, "Duel impossible à reprendre."));
    } finally {
      setStarting(false);
    }
  }

  const stopSharing = (id: string, version: number) => sharing.close(id, version)
    .catch((caught: unknown) => setError(`Les joueurs suivent encore ce duel : ${failure(caught, "il n'a pas pu être arrêté.")}`));

  const elsewhere = (
    <OtherBattles
      battles={sharing.battles.filter((one) => !one.closed && one.kind === "duel" && !duels.some((duel) => duel.shared?.id === one.id))} busy={starting}
      nameOf={(id) => characters?.find((character) => character.id === id)?.sheet.name}
      onResume={(battle) => void resume(battle)} onStop={(battle) => void stopSharing(battle.id, battle.version)}
    />
  );

  /** Runs a writing of a duel once the ones before it are done. */
  function queued(key: string, task: () => Promise<void>): Promise<void> {
    const next = (queues.current[key] ?? Promise.resolve()).then(task, task);
    queues.current[key] = next;
    return next;
  }

  /**
   * Writes on the sheet of the challenger the HP and status its Pokémon have in the fight, when they differ from what the
   * sheet holds: those that entered the fight, or that the game master changed. The others, which a simulation may have
   * given all their HP, are left as they are on the sheet.
   */
  function writeSheet(duel: Duel, battle: BattleState): Promise<void> {
    return queued(duel.key, async () => {
      updateDuel(duel.key, (current) => ({ ...current, sheet: "pending" }));
      let before = written.current[duel.key] ?? duel.written ?? {};
      let sheet = "done";
      try {
        await writeFighters({
          adapter, tableId: duel.tableId, battle, owned: duel.owned, entries: duel.entries, start: duel.start, before,
          onWritten: (now) => { before = now; written.current[duel.key] = now; },
        });
      } catch (caught) {
        sheet = caught instanceof Error ? caught.message : "enregistrement impossible.";
      }
      updateDuel(duel.key, (current) => ({ ...current, written: { ...before }, sheet }));
    });
  }

  async function giveBadge(duel: Duel) {
    const badges = orderedBadges([...(duel.character.badges ?? []), duel.champion.badge]);
    await adapter.updateCharacter(duel.tableId, duel.character.id, { badges });
  }

  /** The end of an official duel: once its last HP and statuses are on the sheet, the badge to the winner. */
  async function finish(duel: Duel, battle: BattleState) {
    if (duel.official === false) {
      updateDuel(duel.key, (current) => ({ ...current, end: { saved: "simulation", reward: null, given: false } }));
      return;
    }
    const reward = duelReward(duel.champion, battle.outcome!, duel.character.badges ?? []);
    updateDuel(duel.key, (current) => ({ ...current, end: { saved: "pending", reward, given: false } }));
    await writeSheet(duel, battle);
    await queued(duel.key, async () => {
      let given = false;
      let error: string | undefined;
      if (reward === "badge") {
        try {
          await giveBadge(duel);
          given = true;
        } catch (caught) {
          error = caught instanceof Error ? caught.message : "Badge impossible à remettre.";
        }
      }
      updateDuel(duel.key, (current) => ({ ...current, end: { saved: current.sheet ?? "done", reward, given, ...(error ? { error } : {}) } }));
    });
  }

  function changeBattle(duel: Duel, next: BattleState) {
    setMoved((all) => ({ ...all, [duel.key]: false }));
    updateDuel(duel.key, (current) => ({ ...current, battle: next }));
    if (next.outcome && !duel.battle.outcome) void finish(duel, next);
    // An official fight: every change of HP or status goes on the sheet at once (demand of 28/12/2026).
    else if (duel.official !== false) void writeSheet(duel, next);
  }

  async function offerBadge(duel: Duel) {
    try {
      await giveBadge(duel);
      updateDuel(duel.key, (current) => ({ ...current, end: current.end && { ...current.end, given: true, error: undefined } }));
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Badge impossible à remettre.";
      updateDuel(duel.key, (current) => ({ ...current, end: current.end && { ...current.end, error: message } }));
    }
  }

  /** What went wrong with a reward, kept with the duel. */
  const rewardFailed = (duel: Duel, caught: unknown, fallback: string) => {
    const message = caught instanceof Error ? caught.message : fallback;
    updateDuel(duel.key, (current) => ({ ...current, end: current.end && { ...current.end, rewardError: message } }));
  };

  /**
   * The game master gives the PtdR of a victory, or takes back those of a defeat (questionnaire 95): the amount the
   * site proposed, or the one they typed. The balance may go under 0 (DOCUMENT_CODAGE.md, section 17).
   */
  async function givePtdr(duel: Duel, delta: number) {
    setRewarding(duel.key);
    try {
      // Added to the balance of the sheet as it is now, not as the duel began; the note is for its journal (migration 0021).
      const note = `${duel.battle.outcome === "défaite" ? "Défaite" : "Victoire"} contre ${duel.champion.name}`;
      const changed = delta === 0 ? null : await adapter.changePtdr(duel.tableId, duel.character.id, delta, "battle", note);
      log("action", `PtdR après un duel d'arène : ${signedPtdr(delta)}`);
      updateDuel(duel.key, (current) => ({ ...current, end: current.end && { ...current.end, ptdr: delta, ptdrTotal: changed?.ptdr, rewardError: undefined } }));
    } catch (caught) {
      rewardFailed(duel, caught, "PtdR impossibles à enregistrer.");
    } finally {
      setRewarding("");
    }
  }

  /** The game master raises the whole team of the winner by one level, as the button of its sheet does; as often as wanted. */
  async function raiseTeam(duel: Duel) {
    setRewarding(duel.key);
    try {
      // Named by the form of the hour it is: the hour may have changed since the duel read the sheet.
      const labels = Object.fromEntries(teamOf(duel.character).map((pokemon) => {
        const formId = hourForm(pokemon.formId, pokemon.sex, moment);
        return [pokemon.id, pokemon.nickname.trim() || (byId.get(formId) ?? workbookEntry(formId))?.nameFr || formId];
      }));
      await adapter.levelUpTeam(duel.tableId, duel.character.id, 1, labels);
      log("action", "⬆️ Équipe montée d'un niveau après un duel d'arène");
      updateDuel(duel.key, (current) => ({ ...current, end: current.end && { ...current.end, levels: (current.end.levels ?? 0) + 1, rewardError: undefined } }));
    } catch (caught) {
      rewardFailed(duel, caught, "Montée de niveau impossible.");
    } finally {
      setRewarding("");
    }
  }

  /** What each side may do with its bracelet: the challenger with its own, the champion with its Téra and its Méga. */
  function transformsOf(duel: Duel): Partial<Record<"joueurs" | "adversaires", SideTransforms>> {
    // The « vraie équipe »: Téracristallisation free.
    const free = duel.trueTeam || duel.champion.tera === "tout";
    return {
      joueurs: braceletOf(duel.character, duel.bag),
      adversaires: { teraTypes: free ? TYPE_NAMES : duel.champion.tera as readonly string[], mega: (combatant) => duel.megaIds.includes(combatant.id) },
    };
  }

  function rewardOf(duel: Duel): ReactNode {
    const end = duel.end;
    if (!end) return null;
    const name = duel.character.sheet.name;
    const badge = duel.champion.badge;
    const lost = duel.battle.outcome === "défaite";
    if (end.saved === "simulation") {
      return (
        <div className="panel arena-reward" role="status" aria-label="Fin du duel">
          <p>Fin de la simulation : ni badge ni PV reportés sur la fiche {ofName(name)}, sauf avec « Reporter sur la fiche ».</p>
        </div>
      );
    }
    return (
      <div className="panel arena-reward" role="status" aria-label="Fin du duel">
        {end.reward === "badge" && <p>{end.given ? `🏅 Badge ${badge} remis à ${name}.` : end.error ? `Badge ${badge} non remis.` : `Remise du badge ${badge}…`}</p>}
        {end.reward === "offered" && (end.given ? <p>🏅 Badge {badge} donné à {name} malgré la défaite.</p> : (
          <>
            <p>Défaite à la 1re arène : le site propose de donner quand même le badge {badge} à {name}.</p>
            <button className="primary" type="button" onClick={() => void offerBadge(duel)}>Donner le badge {badge}</button>
          </>
        ))}
        {end.reward === "owned" && <p>{name} avait déjà le badge {badge}.</p>}
        {end.reward === null && (
          <p>
            {lost ? "Défaite" : "Duel abandonné"} : pas de badge{lost && duel.champion.arena > 1 ? " (dès la 2e arène, une défaite ne le donne pas)" : ""}.
            {" "}Le meneur décide quand {name} peut retenter.
          </p>
        )}
        <p className="combat-note">
          {end.saved === "pending" ? "Enregistrement des PV et des statuts…" : end.saved === "done" ? `PV et statuts enregistrés sur la fiche ${ofName(name)}.` : `PV et statuts non enregistrés : ${end.saved}`}
        </p>
        {end.error && <p className="error" role="alert">{end.error}</p>}
        {ptdrRow(duel, end)}
        {levelRow(duel, end)}
        {end.rewardError && <p className="error" role="alert">{end.rewardError}</p>}
      </div>
    );
  }

  /** The PtdR of the duel (questionnaire 95): the site proposes, the game master confirms or changes. */
  function ptdrRow(duel: Duel, end: DuelEnd): ReactNode {
    const proposal = ptdrOf(duel);
    if (!proposal) return null;
    const name = duel.character.sheet.name;
    if (end.ptdr !== undefined) {
      const total = end.ptdrTotal === undefined ? "" : ` (${end.ptdrTotal} PtdR désormais)`;
      return <p>💰 {end.ptdr >= 0 ? `${end.ptdr} PtdR donnés à ${name}` : `${-end.ptdr} PtdR retirés à ${name}`}{total}.</p>;
    }
    const won = proposal.amount > 0;
    const proposed = Math.abs(proposal.amount);
    const typed = amounts[duel.key];
    const amount = typed === undefined ? proposed : Math.max(0, Math.floor(Number(typed) || 0));
    const gap = proposal.theirs - proposal.mine;
    const how = gap === 0 ? "même niveau" : `niveau ${proposal.theirs} contre ${proposal.mine}`;
    return (
      <div className="arena-reward-row" role="group" aria-label={`PtdR ${ofName(name)}`}>
        <label>{won ? "PtdR gagnés" : "PtdR perdus"}{" "}
          <input
            type="number" min={0} step={1} value={typed ?? String(proposed)} aria-label={won ? `PtdR gagnés par ${name}` : `PtdR perdus par ${name}`}
            onChange={(event) => setAmounts((all) => ({ ...all, [duel.key]: event.target.value }))}
          />
        </label>
        <button className="secondary" type="button" disabled={rewarding === duel.key || end.saved === "pending"} onClick={() => void givePtdr(duel, won ? amount : -amount)}>
          {won ? "Donner les PtdR" : "Retirer les PtdR"}
        </button>
        <small className="combat-note">
          Proposition du site : {proposed} PtdR ({won ? "victoire" : "défaite : la moitié d'une victoire"} contre un champion, base {PTDR_BASES.champion}, {how}).
          Le meneur confirme ou change.
        </small>
      </div>
    );
  }

  /** The levels after a victory: nothing by itself, the game master raises the team as on its sheet (questionnaire 88). */
  function levelRow(duel: Duel, end: DuelEnd): ReactNode {
    if (duel.battle.outcome !== "victoire") return null;
    const name = duel.character.sheet.name;
    // The level advised against the next champion (S15): that of the arena reached with the badges of now.
    const badges = orderedBadges(duel.character.badges).length + (end.reward === "badge" && end.given ? 1 : 0);
    const advised = badges < BADGE_LEVELS.length ? championLevel(badges) : null;
    return (
      <div className="arena-reward-row" role="group" aria-label={`Niveaux de l'équipe ${ofName(name)}`}>
        <button
          className="secondary" type="button" disabled={rewarding === duel.key || end.saved === "pending"}
          title={`Toute l'équipe ${ofName(name)} monte d'un niveau, comme avec le bouton de sa fiche ; à répéter autant que voulu`}
          onClick={() => void raiseTeam(duel)}
        >
          ⬆️ Monter l'équipe d'un niveau
        </button>
        <small className="combat-note">
          {end.levels ? `Équipe ${ofName(name)} montée de ${end.levels} niveau${end.levels > 1 ? "x" : ""}. ` : ""}
          {advised === null ? "Le meneur décide des niveaux." : `Niveau conseillé contre le prochain champion : ${advised}. Le meneur décide.`}
        </small>
      </div>
    );
  }

  /** Over the fight: what reaches the sheet, and in a simulation the button that writes on it. */
  function sheetBar(duel: Duel): ReactNode {
    const name = duel.character.sheet.name;
    const state = duel.sheet === "pending" ? "Écriture sur la fiche…" : duel.sheet && duel.sheet !== "done" ? `Fiche non mise à jour : ${duel.sheet}` : null;
    return (
      <div className="arena-sheet">
        {duel.official === false ? (
          <>
            <span className="combat-note">🧪 Simulation{duel.trueTeam ? " contre la vraie équipe" : ""} ({duel.badges ?? 0} badge{(duel.badges ?? 0) > 1 ? "s" : ""}) : la fiche {ofName(name)} ne change pas.</span>
            <button className="secondary" type="button" disabled={duel.sheet === "pending"} title={`Écrit sur la fiche ${ofName(name)} les PV et statuts de ses Pokémon qui ont changé pendant la simulation`} onClick={() => void writeSheet(duel, duel.battle)}>
              Reporter sur la fiche
            </button>
            {duel.sheet === "done" && <span className="combat-note">PV et statuts reportés sur la fiche {ofName(name)}.</span>}
          </>
        ) : (
          <span className="combat-note">⚔️ Combat officiel : chaque changement de PV ou de statut est reporté aussitôt sur la fiche {ofName(name)}.</span>
        )}
        {state && <span className={duel.sheet === "pending" ? "combat-note" : "error"} role={duel.sheet === "pending" ? undefined : "alert"}>{state}</span>}
      </div>
    );
  }

  if (mastered.length === 0) {
    return <p className="empty">Les duels d'arène se jouent avec les personnages d'une table dont vous êtes meneur.</p>;
  }

  const bar = table && <ClockBar adapter={adapter} table={table} master onChanged={() => onTablesChanged?.()} />;
  if (duels.length > 0) {
    const running = duels.some((duel) => !duel.battle.outcome);
    return (
      <section className="arena-duels" aria-label="Duels d'arène">
        {bar}
        <div className="arena-bar">
          <div className="arena-tabs" role="tablist" aria-label="Duels">
            {duels.map((duel) => (
              <button
                key={duel.key} type="button" role="tab" className="secondary" aria-selected={duel.key === shown}
                onClick={() => setShown(duel.key)}
              >
                {duel.battle.outcome ? OUTCOME_MARKS[duel.battle.outcome] : "⚔️"} {duel.character.sheet.name} contre {duel.champion.name}
              </button>
            ))}
          </div>
          {running ? (
            <HoldButton title="Clic maintenu : abandonner les duels en cours et en préparer d'autres" onClick={() => setError("Maintenez le clic pour abandonner les duels en cours.")} onHold={newDuels}>
              Nouveaux duels
            </HoldButton>
          ) : (
            <button className="secondary" type="button" onClick={newDuels}>Nouveaux duels</button>
          )}
        </div>
        {elsewhere}
        {error && <p className="error" role="alert">{error}</p>}
        {duels.map((duel) => (
          <div key={duel.key} role="tabpanel" aria-label={`${duel.character.sheet.name} contre ${duel.champion.name}`} hidden={duel.key !== shown}>
            {sheetBar(duel)}
            {duel.official !== false && <SharingNote shared={duel.shared !== undefined} reason={duel.unshared} trouble={sharing.trouble} moved={moved[duel.key] ?? false} />}
            <BattleView
              battle={duel.battle}
              onChange={(next) => changeBattle(duel, next)}
              entries={duel.entries}
              speciesById={speciesById}
              vitamins={duel.vitamins}
              spices={duel.spices}
              duel
              transforms={transformsOf(duel)}
              distortion={distortion}
              lookup={lookup}
              secret={duel.official === false ? undefined : SECRET}
              items={{
                stock: duel.bag.filter((item) => isBattleItem(item.item)).map((item) => ({ item: item.item, quantity: item.quantity })),
                // A simulation spends nothing from the bag: only its own copy of it.
                onUse: async (item) => {
                  const bag = duel.official === false
                    ? duel.bag.map((line) => (line.item === item ? { ...line, quantity: line.quantity - 1 } : line))
                    : await adapter.addItem(duel.tableId, duel.character.id, item, -1);
                  updateDuel(duel.key, (current) => ({ ...current, bag }));
                },
              }}
              players={playersOf(playedOf(duel), {
                battles: sharing.battles, onLink: (change) => updateDuel(duel.key, (current) => (current.shared ? { ...current, shared: change(current.shared) } : current)),
              })}
              auto={{ on: duel.auto, onChange: (on) => updateDuel(duel.key, (current) => ({ ...current, auto: on })) }}
              reward={rewardOf(duel)}
            />
          </div>
        ))}
      </section>
    );
  }

  return (
    <>
    {bar}
    <section className="panel arena-setup" aria-label="Préparer les duels d'arène">
      {elsewhere}
      <div className="arena-setup-row">
        {mastered.length > 1 && (
          <label>Table
            <select value={tableId} onChange={(event) => { setChosenTable(event.target.value); setSetups({}); }}>
              {mastered.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        )}
        <fieldset className="arena-mode">
          <legend>Combat</legend>
          <label title="La fiche ne change que si le meneur clique sur « Reporter sur la fiche » ; badges et PV de départ réglables">
            <input type="radio" name="arena-mode" checked={!official} onChange={() => setMode("simulation")} /> 🧪 Simulation
          </label>
          <label title="Chaque changement de PV ou de statut est reporté aussitôt sur la fiche ; le vainqueur reçoit le badge">
            <input type="radio" name="arena-mode" checked={official} onChange={() => setMode("officiel")} /> ⚔️ Combat officiel
          </label>
        </fieldset>
      </div>
      {distortion && <p className="combat-note">🌀 Monde Distorsion atteint : le bracelet permet une transformation de chaque sorte par combat.</p>}
      {characters === null ? <p className="loading">Chargement des personnages…</p> : characters.length === 0 ? <p className="empty">Aucun personnage dans cette table.</p> : (
        <ul className="arena-challengers" aria-label="Challengers">
          {characters.map((character) => {
            const setup = setupOf(character);
            const champion = CHAMPIONS.find((one) => one.id === setup.champion) ?? CHAMPIONS[0];
            const owned = orderedBadges(character.badges).includes(champion.badge);
            const team = teamOf(character);
            const name = character.sheet.name;
            const level = setup.trueTeam ? TRUE_TEAM_LEVEL : championLevel(setup.badges ?? setup.sheetBadges);
            return (
              <li key={character.id} className={`arena-challenger${setup.on ? "" : " is-off"}`}>
                <label className="combat-check">
                  <input type="checkbox" checked={setup.on} onChange={(event) => changeSetup(character, { on: event.target.checked })} />
                  <strong>{name}</strong>{character.npc ? " (PNJ)" : ""}{restsAt(character, tableId) ? " · ⛺ au camp" : ""} · {setup.sheetBadges} badge{setup.sheetBadges > 1 ? "s" : ""}
                </label>
                {setup.on && (
                  <>
                    {/* Every champion on its own, each in its frame with its team (demands of 28/12/2026). */}
                    <div className="arena-champion-choice">
                      <span className="arena-picks-title">
                        Champion : {champion.name} · arène {champion.arena}, badge {champion.badge}
                        {hostOf(champion) ? ` (à la place ${ofName(hostOf(champion)!.name)})` : ""}
                      </span>
                      <ChampionPicker label={`Champion ${ofName(name)}`} value={champion.id} onChange={(id) => changeSetup(character, { champion: id, count: undefined })} />
                    </div>
                    {champion.trueTeam.length > 0 && (
                      <label className="combat-check" title="L'équipe des revanches et du combat final, Téracristallisation libre">
                        <input type="checkbox" checked={setup.trueTeam} onChange={(event) => changeSetup(character, { trueTeam: event.target.checked, count: undefined })} />
                        Vraie équipe {ofName(champion.name)}
                      </label>
                    )}
                    {isPair(champion) && (
                      <label className="combat-check" title="Chaque camp a deux Pokémon sur le terrain. La paire de champions ne forme qu'une seule équipe.">
                        <input type="checkbox" checked={setup.duo} onChange={(event) => changeSetup(character, { duo: event.target.checked })} />
                        Combat duo (2 Pokémon de chaque camp sur le terrain)
                      </label>
                    )}
                    {!official && (
                      <fieldset className="arena-options">
                        <legend>Simulation</legend>
                        <label>Badges pris en compte{" "}
                          <input
                            type="number" min={0} max={MOST_BADGES} value={setup.badges ?? setup.sheetBadges} aria-label={`Badges pris en compte pour ${name}`}
                            onChange={(event) => changeSetup(character, { badges: Math.max(0, Math.min(MOST_BADGES, Math.floor(Number(event.target.value) || 0))), count: undefined })}
                          />
                        </label>
                        <label>PV au départ{" "}
                          <select aria-label={`PV de départ ${ofName(name)}`} value={setup.fullHp ? "max" : "fiche"} onChange={(event) => changeSetup(character, { fullHp: event.target.value === "max" })}>
                            <option value="fiche">Ceux de la fiche</option>
                            <option value="max">Tous ses PV</option>
                          </select>
                        </label>
                      </fieldset>
                    )}
                    <p className="combat-note">
                      {setup.trueTeam
                        ? `Vraie équipe ${ofName(champion.name)} au niveau ${level}, son dernier Pokémon deux niveaux au-dessus, Téracristallisation libre ; ${setup.most} Pokémon au plus.`
                        : `Copie ${ofName(champion.name)} au niveau ${level}, son dernier Pokémon deux niveaux au-dessus ; ${setup.most} Pokémon au plus.`}
                      {owned ? ` ${name} a déjà le badge ${champion.badge}.` : ""}
                    </p>
                    <label title="Choisi par les dresseurs : le champion en envoie autant ; le challenger les choisit dans son équipe au fil du combat">Nombre de Pokémon{" "}
                      <input
                        type="number" min={setup.duo ? 2 : 1} max={setup.most} value={setup.count} aria-label={`Nombre de Pokémon ${ofName(name)}`}
                        onChange={(event) => changeSetup(character, { count: Math.max(1, Math.min(setup.most, Math.floor(Number(event.target.value) || 1))) })}
                      />
                    </label>
                    <div className="arena-picks" role="group" aria-label={`Équipe ${ofName(name)}`}>
                      <span className="arena-picks-title">Équipe {ofName(name)}</span>
                      <p className="combat-note">
                        {name} envoie ses Pokémon au fil du combat, parmi toute son équipe ; une fois {setup.count} Pokémon engagés, les autres ne peuvent plus entrer.
                      </p>
                      {team.length === 0 && <p className="combat-note">Aucun Pokémon dans l'équipe.</p>}
                      <ul>
                        {team.map((pokemon) => {
                          const entry = fighterOf(pokemon);
                          const out = !entry ? "statistiques de base à compléter" : pokemon.hp === 0 && !setup.fullHp ? "K.O. : à soigner avant le combat" : null;
                          return (
                            <li key={pokemon.id} className={out ? "arena-pick-out" : undefined}>
                              {pokemon.nickname.trim() || entry?.nameFr || pokemon.formId} · niv. {pokemon.level}{out ? ` (${out})` : ""}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="arena-start">
        <button className="primary" type="button" disabled={challengers.length === 0 || unready.length > 0 || starting} onClick={() => void start()}>
          Lancer {challengers.length > 1 ? `les ${challengers.length} duels` : "le duel"}
        </button>
        {unready.map((line) => <span key={line} className="combat-note">{line}</span>)}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    </>
  );
}
