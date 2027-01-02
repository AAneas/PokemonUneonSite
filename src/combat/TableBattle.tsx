/**
 * The fights of a table (order of the V0 accepted on 29/12/2026, step 2): characters of a table, each with one Pokémon on
 * the field and the rest of its team in reserve, against the wild Pokémon of the encounters going on or a trainer the game
 * master makes. Several go on at once, each with its own characters and its own encounters (migration 0030): one tab for each,
 * and one to prepare another. The game master leads them here (RunningFight); each player follows theirs and chooses on
 * their own screen (PlayerBattle, migration 0018). The base keeps them turn after turn (sharing.ts): the game master goes on
 * with them from another device. A try stays on this page alone.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ClockBar } from "../clock/ClockBar";
import { Required } from "../components/Required";
import { ENCOUNTER_ZONES, PLACE_LABELS } from "../data/encounterRules";
import ChosenEncounterForm from "../characters/ChosenEncounterForm";
import { isBeaten, keptEncounters } from "../characters/encounterList";
import { hourForm } from "../data/dayForms";
import type { GameAdapter } from "../data/gameAdapter";
import { requestOfficials, usePokedex } from "../data/pokemonData";
import { isMissingFunction } from "../data/rpc";
import { TYPE_NAMES } from "../data/typeEffectiveness";
import { createBattle, type CombatantInput } from "../domain/combat/battle";
import { encountersOf } from "../domain/combat/sharedBattle";
import { stepOf } from "../domain/combat/shownBattle";
import { restsAt } from "../domain/character";
import { momentOf } from "../domain/rules/clock";
import { WEATHERS, type Weather } from "../domain/rules/damage";
import { MAJOR_STATUSES, type MajorStatus } from "../domain/rules/status";
import { listed } from "../domain/words";
import { showBattleOf } from "../liveBattles";
import { log } from "../logger";
import { FIGHT_POLL_MS, QUIET_POLL_MS, repeat } from "../polling";
import type { AppUser, Character, ChosenEncounter, Encounter, FightLaunch, LoadedBattle, SharedBattle, Table, TableMembership } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import type { TrainerTools } from "./battleOrders";
import { DEFAULT_IDS, FighterForm, choiceOf, type FighterChoice } from "./FighterForm";
import { FIGHTERS, FIGHTERS_BY_ID, SEASONS, workbookEntry } from "./combatData";
import { NOT_SHARED_YET, OtherBattles } from "./SharingNotes";
import { RunningFight } from "./RunningFight";
import { saveOf, type PlayedFight } from "./sharedPlay";
import { freshChoices, newLink, screenId, useSharing, type SharedFight, type SharedLink } from "./sharing";
import { atHour } from "./fightHour";
import { keptFight, keptOf, saveFights, savedFights, threwIn, type Foe, type Opponent, type TableFight } from "./tableFight";
import { braceletOf, characterFighter, fightValues, namesApart, opposingFighter, sheetValues, teamOf, type Written } from "./tableFighters";
import "./combat.css";

/** The most Pokémon of a trainer. */
const MAX_TEAM = 6;
/** The type of the bracelet of a trainer, chosen during the fight. */
const ANY_TYPE = "tous";
const failure = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);
const goesOn = (fight: TableFight) => !fight.battle.outcome;

export function TableBattle({ adapter, user, tables, memberships, onPokedex, launch, onTablesChanged }: {
  adapter: GameAdapter;
  user: AppUser;
  tables: readonly Table[];
  memberships: readonly TableMembership[];
  /** Opens the Pokédex to choose a Pokémon of the trainer there. */
  onPokedex: (pokemonId: string, onPick: (pokemonId: string) => void, officials?: boolean) => void;
  /** Started from the encounters of a table: the fight begins as soon as the characters are read. */
  launch?: FightLaunch;
  /** The hour of the table changed: the tables are to be read again. */
  onTablesChanged?: () => Promise<void> | void;
}) {
  const mastered = tables.filter((table) => memberships.some((item) => item.tableId === table.id && item.userId === user.id && item.role === "mj"));
  const [fights, setFights] = useState<readonly TableFight[]>(() => {
    const saved = savedFights(user.id);
    // Those of another table leave the page once they are over: the base keeps them.
    return launch ? saved.filter((one) => one.tableId === launch.tableId || goesOn(one)) : saved;
  });
  const latest = useRef(fights);
  latest.current = fights;
  useEffect(() => saveFights(user.id, fights), [user.id, fights]);
  /** The fight on the screen; null: another one is being prepared. */
  const [shown, setShown] = useState<string | null>(() => (launch ? null : (fights.find(goesOn) ?? fights[0])?.key ?? null));
  const preparing = shown === null;
  const [chosenTable, setChosenTable] = useState(launch?.tableId ?? "");
  // The fights of the page are those of one table.
  const tableId = fights[0]?.tableId ?? (mastered.some((table) => table.id === chosenTable) ? chosenTable : mastered[0]?.id ?? "");
  const table = tables.find((one) => one.id === tableId);
  const [characters, setCharacters] = useState<Character[] | null>(null);
  /** The encounters of the table that go on; undefined: not read yet. */
  const [met, setMet] = useState<readonly Encounter[] | undefined>(undefined);
  const [reload, setReload] = useState(0);
  /** Day or night at the table: the fights follow it, as the forms that change with it (decision of 31/12/2026). */
  const moment = table?.clock === undefined ? null : momentOf(table.clock);
  const [toLaunch, setToLaunch] = useState(launch);
  /** What the page of the table asked for, until its fight starts. */
  const [asked, setAsked] = useState(launch);
  const [chosenOpponent, setChosenOpponent] = useState<Opponent | null>(launch ? "rencontre" : null);
  const [official, setOfficial] = useState(true);
  const [taking, setTaking] = useState<Record<string, boolean>>({});
  const [facing, setFacing] = useState<Record<string, boolean>>({});
  const [trainer, setTrainer] = useState("");
  const [foes, setFoes] = useState<FighterChoice[]>(() => [choiceOf(DEFAULT_IDS[0] ?? FIGHTERS[0].id, 10)]);
  const [field, setField] = useState(1);
  /** The weather of the zone of the table, unless the game master chooses another one for this fight. */
  const [chosenWeather, setChosenWeather] = useState<Weather | null>(null);
  const weather = chosenWeather ?? table?.weather ?? "Rien";
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const [chosenMeeter, setChosenMeeter] = useState("");
  /** Another Pokémon is being chosen besides the encounters going on. */
  const [choosing, setChoosing] = useState(false);
  const [foeTera, setFoeTera] = useState("");
  const [foeMega, setFoeMega] = useState(false);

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
  const nameOf = (formId: string) => (byId.get(formId) ?? workbookEntry(formId))?.nameFr ?? formId;
  // A game master moved the clock during a fight: it follows, and the players see it.
  useEffect(() => {
    setFights((all) => {
      const next = all.map((one) => atHour(one, moment, fighterOf, (formId) => speciesById.get(formId)));
      return next.some((one, at) => one !== all[at]) ? next : all;
    });
  }, [moment, fights, byId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!tableId) return undefined;
    let live = true;
    setCharacters(null);
    adapter.listTableCharacters(tableId)
      .then((list) => { if (live) setCharacters(list.flatMap((item) => (item.full && !item.draft ? [item] : []))); })
      .catch((caught: unknown) => { if (live) setError(failure(caught, "Personnages illisibles.")); });
    return () => { live = false; };
  }, [adapter, tableId, reload, moment]);

  // ---- The encounters of the table --------------------------------------------------------------------------------------

  // The changes sent to them: what is read meanwhile may be older than theirs.
  const writes = useRef({ count: 0, going: 0 });
  const writing = useCallback(async <Result,>(task: () => Promise<Result>): Promise<Result> => {
    writes.current.count += 1;
    writes.current.going += 1;
    try {
      return await task();
    } finally {
      writes.current.count += 1;
      writes.current.going -= 1;
    }
  }, []);
  /** The fights that follow them: one reading for all. */
  const listeners = useRef(new Set<(list: readonly Encounter[]) => void>());
  const onEncounters = useCallback((heard: (list: readonly Encounter[]) => void) => {
    listeners.current.add(heard);
    return () => { listeners.current.delete(heard); };
  }, []);
  // Read again and again: one may start on the page of the table while a fight is prepared; during a fight, for the Balls.
  const fighting = fights.some((one) => one.official && one.foes.length > 0 && goesOn(one));
  useEffect(() => {
    if (!tableId || (!preparing && !fighting)) return undefined;
    let live = true;
    let going = fighting;
    setMet(undefined);
    const { stop } = repeat(async () => {
      const before = writes.current.count;
      const list = await adapter.listEncounters(tableId).catch(() => null);
      if (!live || writes.current.going > 0 || writes.current.count !== before) return;
      const active = list?.filter((one) => one.state === "active");
      if (list) for (const heard of [...listeners.current]) heard(list);
      going = fighting || (active?.length ?? 0) > 0;
      setMet((current) => (active === undefined ? current ?? [] : current !== undefined && JSON.stringify(current) === JSON.stringify(active) ? current : active));
    }, () => (going ? FIGHT_POLL_MS : QUIET_POLL_MS));
    return () => { live = false; stop(); };
  }, [adapter, tableId, reload, preparing, fighting]);

  // ---- The players on their own screen --------------------------------------------------------------------------------

  // The HP of a fight are on the screen: the journal of the table does not announce them once more.
  const followedTable = fights[0]?.tableId;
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

  /** A fight as the base keeps it, with the sheets, the bags and the encounters as they are now. */
  const readFight = useCallback(async (loaded: LoadedBattle): Promise<TableFight> => {
    const ids = encountersOf(loaded);
    const kept = keptFight(loaded.state, ids);
    if (!kept) throw new Error("Combat illisible.");
    const [list, found] = await Promise.all([adapter.listTableCharacters(loaded.tableId), ids.length > 0 ? adapter.listEncounters(loaded.tableId) : Promise.resolve([])]);
    const now = new Map(list.flatMap((one) => (one.full ? [[one.id, one] as const] : [])));
    const fighters = kept.characters.map((character) => now.get(character.id) ?? character);
    const pokemon = new Map(fighters.flatMap((character) => character.pokemon.map((one) => [one.id, one] as const)));
    return {
      ...kept, key: crypto.randomUUID(), characters: fighters, bags: Object.fromEntries(fighters.map((character) => [character.id, character.items ?? []])),
      written: sheetValues(Object.fromEntries(Object.entries(kept.owned).map(([id, one]) => [id, pokemon.get(one.id) ?? one]))), sheet: "done",
      encounters: Object.fromEntries(found.filter((one) => ids.includes(one.id)).map((one) => [one.id, one])), shared: newLink(loaded),
    };
  }, [adapter]);

  const updateFight = useCallback((key: string, change: (fight: TableFight) => TableFight) => setFights((all) => {
    const next = all.map((one) => (one.key === key ? change(one) : one));
    return next.some((one, at) => one !== all[at]) ? next : all;
  }), []);
  const changeLinked = (id: string, change: (fight: TableFight, link: SharedLink) => TableFight) => setFights((all) => all.map((one) => (one.shared?.id === id ? change(one, one.shared) : one)));
  const shared = useMemo<readonly SharedFight[]>(() => fights.flatMap((one) => (one.shared ? [{ link: one.shared, save: () => saved(one) }] : [])), [fights, saved]);
  const sharing = useSharing({
    adapter, tableId, fights: shared, live: fights.some((one) => one.shared !== undefined && goesOn(one)),
    onSaved: (id, version) => changeLinked(id, (one, link) => ({ ...one, shared: { ...link, version } })),
    onMoved: async (loaded) => {
      const before = latest.current.find((one) => one.shared?.id === loaded.id);
      const now = { ...await readFight(loaded), moved: true };
      setFights((all) => all.map((one) => (one.key === before?.key ? now : one)));
      setShown((current) => (current === before?.key ? now.key : current));
    },
    onOver: (id) => changeLinked(id, ({ shared: _shared, ...one }) => ({
      ...one, ...(goesOn(one) ? { unshared: "ce combat a été arrêté : un autre l'a remplacé, ou la table est revenue en arrière" } : {}),
    })),
  });

  const stopSharing = (id: string, version: number) => sharing.close(id, version)
    .catch((caught: unknown) => setError(`Les joueurs suivent encore ce combat : ${failure(caught, "il n'a pas pu être arrêté.")}`));

  /** Shows a fight of the page; null: prepares another one, with the characters and the encounters as they are now. */
  function open(key: string | null) {
    setShown(key);
    setError("");
    if (key !== null) return;
    setChosenOpponent(null);
    setReload((value) => value + 1);
  }

  /** A fight of the table that this page does not play: led from another device, or left as the page was closed. */
  async function resume(battle: SharedBattle) {
    setError("");
    setStarting(true);
    try {
      const fight = await readFight(await adapter.loadBattle(battle.id));
      setFights((all) => [...all, fight]);
      setShown(fight.key);
      log("info", "Combat de la table repris sur cet écran");
    } catch (caught) {
      setError(failure(caught, "Combat impossible à reprendre."));
    } finally {
      setStarting(false);
    }
  }

  function close(fight: TableFight) {
    if (fight.shared) void stopSharing(fight.shared.id, fight.shared.version);
    const left = fights.filter((one) => one.key !== fight.key);
    setChosenTable(fight.tableId);
    setFights((all) => all.filter((one) => one.key !== fight.key));
    open((left.find(goesOn) ?? left[0])?.key ?? null);
  }

  // ---- The preparation ------------------------------------------------------------------------------------------------

  /** The fights of the table that this page does not play; a duel is led from its own tab. */
  const elsewhere = sharing.battles.filter((one) => !one.closed && !fights.some((fight) => fight.shared?.id === one.id));
  /** Who fights already, and against what: a character is in one fight at a time. */
  const going = [
    ...fights.filter((one) => one.official && goesOn(one)).map((one) => ({ duel: false, characters: one.characters.map(({ id }) => id), encounters: one.foes.map((foe) => foe.encounter) })),
    ...elsewhere.filter((one) => !one.ended).map((one) => ({ duel: one.kind === "duel", characters: one.characters, encounters: encountersOf(one) })),
  ];
  // A try takes nobody away from their fight.
  const fightOf = (character: Character) => (official ? going.find((one) => one.characters.includes(character.id)) : undefined);
  const isFought = (encounter: Encounter) => going.some((one) => one.encounters.includes(encounter.id));
  const fought = (encounter: Encounter) => official && isFought(encounter);
  /** A base of before the migration 0030: one fight at a time, the next one stops it. */
  const single = sharing.battles.some((one) => one.encounterIds === undefined) && fights.some((one) => one.shared !== undefined && goesOn(one));

  const ready = (met ?? []).filter((one) => !fought(one) && !isBeaten(one));
  const wanted = asked?.tableId === tableId ? asked : undefined;
  const first = ready.find((one) => wanted?.encounters.includes(one.id)) ?? ready[0];
  const faces = (one: Encounter) => ready.length === 1 || (facing[one.id] ?? (one === first || wanted?.encounters.includes(one.id) === true));
  // One that starts while a trainer is being written does not take their place.
  const opponent: Opponent = chosenOpponent ?? (ready.length > 0 && trainer.trim() === "" ? "rencontre" : "dresseur");
  const wild = opponent === "rencontre" ? ready.filter(faces) : [];
  /** The game master chooses who meets which Pokémon: it is the encounter of this character. */
  const meetChosen = async (chosen: ChosenEncounter) => {
    setError("");
    setStarting(true);
    try {
      const begun = await writing(() => adapter.startChosenEncounter(tableId, chosen));
      const list = keptEncounters(met ?? [], begun);
      setMet(list);
      setFacing(Object.fromEntries(list.map((one) => [one.id, one.id === begun.id])));
      setChosenOpponent("rencontre");
      setChosenMeeter("");
      setChoosing(false);
    } catch (caught) {
      setError(failure(caught, "Impossible de lancer cette rencontre."));
    } finally {
      setStarting(false);
    }
  };
  /** A Pokémon K.O. stays out of the fight. */
  const fitOf = (character: Character) => teamOf(character).filter((pokemon) => fighterOf(pokemon.formId) && pokemon.hp !== 0);
  const takesPart = (character: Character) => !fightOf(character) && (taking[character.id] ?? (wanted?.characters.length ? wanted.characters.includes(character.id)
    : (!character.npc && !restsAt(character, tableId)) || wild.some((one) => one.metBy === character.id)));
  /** A Pokémon of the trainer, as the hour of the table makes it. */
  const foeOf = (choice: FighterChoice) => FIGHTERS_BY_ID.get(hourForm(choice.pokemonId, choice.sex ?? null, moment)) ?? FIGHTERS_BY_ID.get(choice.pokemonId)!;
  const team = (characters ?? []).filter(takesPart);
  /** Who gets what it leaves: for a single Pokémon, the game master may say so. */
  const meeterOf = (one: Encounter) => (wild.length === 1 ? team.find((character) => character.id === chosenMeeter) : undefined)
    ?? team.find((character) => character.id === one.metBy) ?? (wild.length === 1 ? team[0] : undefined);
  const unfit = team.find((character) => fitOf(character).length === 0);
  const unknown = wild.find((one) => !fighterOf(one.formId));
  const missing = team.length === 0 ? "Choisissez au moins un personnage."
    : unfit ? `${unfit.sheet.name} : aucun Pokémon en état de combattre.`
      : opponent === "rencontre" ? (wild.length === 0 ? "Choisissez le Pokémon rencontré." : unknown ? `${nameOf(unknown.formId)} : statistiques de base à compléter, il ne peut pas combattre.` : "")
        : trainer.trim() === "" ? "Donnez un nom au dresseur." : foes.some((choice) => choice.moves.length === 0) ? "Chaque Pokémon doit avoir au moins une capacité." : "";

  async function start() {
    if (missing || starting) return;
    setError("");
    const entries: Record<string, PokemonEntry> = {};
    const vitamins: TableFight["vitamins"] = {};
    const spices: TableFight["spices"] = {};
    const owned: TableFight["owned"] = {};
    const mine = team.flatMap((character) => fitOf(character).map((pokemon) => ({ character, pokemon, entry: fighterOf(pokemon.formId)! })));
    const named = namesApart([
      ...mine.map(({ pokemon, entry }) => pokemon.nickname.trim() || entry.nameFr),
      ...(opponent === "rencontre" ? wild.map((one) => fighterOf(one.formId)!.nameFr) : foes.map((choice) => foeOf(choice).nameFr)),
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
      const begun: Written = {};
      const faced: Foe[] = wild.map((encounter, index) => {
        const entry = fighterOf(encounter.formId)!;
        const id = `s${index + 1}`;
        const meeter = meeterOf(encounter);
        entries[id] = entry;
        begun[id] = { hp: encounter.hp ?? null, status: encounter.status };
        fighters.push({
          ...opposingFighter({ id, name: named(entry.nameFr), entry, species: speciesById.get(entry.id), level: encounter.level, sex: encounter.sex ?? undefined }),
          ...(encounter.hp != null ? { hp: encounter.hp } : {}),
          status: (MAJOR_STATUSES as readonly string[]).includes(encounter.status ?? "") ? [encounter.status as MajorStatus] : [],
        });
        return { id, encounter: encounter.id, turnsBefore: encounter.turns, ...(meeter ? { meeter: meeter.id } : {}) };
      });
      // All the wild ones are on the field at once.
      const theirField = opponent === "rencontre" ? wild.length : Math.min(field, foes.length);
      if (opponent === "dresseur") {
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
        combatants: fighters, weather, night: (moment ?? wild[0]?.period) === "nuit",
        season: SEASONS.find((item) => item.value === wild[0]?.season)?.season,
        freeFlight: wild.some((one) => one.restricted),
        // Each character has one Pokémon on the field, and sends its own.
        rosters: { joueurs: { field: team.length, chooses: true }, adversaires: { field: theirField, chooses: true } },
      });
      made = {
        key: crypto.randomUUID(), tableId, kind: opponent, name: opponent === "rencontre" ? "" : trainer.trim(), official, battle, characters: team,
        bags: Object.fromEntries(team.map((character) => [character.id, character.items ?? []])),
        entries, vitamins, spices, owned, auto: false, foes: faced, start: { ...fightValues(battle, owned), ...begun }, written: sheetValues(owned),
        encounters: Object.fromEntries(wild.map((one) => [one.id, one])),
        ...(opponent === "dresseur" ? { bracelet: { tera: foeTera === ANY_TYPE ? TYPE_NAMES : foeTera ? [foeTera] : [], mega: foeMega } } : {}),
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
        const encounters = made.foes.map((foe) => foe.encounter);
        const [begun] = await adapter.startBattles(tableId, [{
          kind: opponent, title: made.name, encounterId: encounters[0] ?? null, ...(encounters.length > 0 ? { encounterIds: encounters } : {}), characters: team.map((character) => character.id),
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
    setFights((all) => [...all, made]);
    setShown(made.key);
    setAsked(undefined);
    setTaking({});
    setFacing({});
    setChosenMeeter("");
    log("info", `Combat de la table (${official ? "reporté sur les fiches" : "essai"}) : ${team.length} personnage${team.length > 1 ? "s" : ""} contre ${opponent === "dresseur" ? "un dresseur" : wild.length > 1 ? `${wild.length} rencontres` : "une rencontre"}`);
  }

  // Started from the page of the table: at once, unless something is missing; one that goes on already is shown.
  useEffect(() => {
    if (!toLaunch) return;
    const here = fights.find((one) => one.official && goesOn(one) && one.foes.some((foe) => toLaunch.encounters.includes(foe.encounter)));
    if (!here && tableId === toLaunch.tableId && (characters === null || met === undefined)) return;
    setToLaunch(undefined);
    if (here) {
      setShown(here.key);
      return;
    }
    const BUSY = "Un autre combat est en cours sur cet écran : terminez-le ou arrêtez-le d'abord.";
    if (tableId !== toLaunch.tableId) {
      setShown(fights[0]?.key ?? null);
      setError(BUSY);
      return;
    }
    void adapter.listBattles(tableId, {}).catch(() => []).then((battles) => {
      const against = battles.find((one) => !one.ended && !one.closed && encountersOf(one).some((id) => toLaunch.encounters.includes(id)));
      if (against && toLaunch.characters.length === 0) void resume(against);
      else if (against) setError("Le combat contre ce Pokémon est déjà lancé : reprenez-le ci-dessus.");
      else if (battles.some((one) => one.encounterIds === undefined) && fights.some((one) => one.shared !== undefined && goesOn(one))) setError(BUSY);
      else if (toLaunch.characters.length > 0 && !missing) void start();
    });
  });

  if (mastered.length === 0) {
    return <p className="empty">Le combat de la table se joue avec les personnages d'une table dont vous êtes meneur.</p>;
  }

  /** « Iris et Noé contre Roucool ». */
  const titleOf = ({ battle, characters: team, foes: wild, name }: TableFight) => {
    const against = wild.flatMap((foe) => battle.combatants.find((one) => one.id === foe.id)?.name ?? []);
    return `${listed(team.map((character) => character.sheet.name))} contre ${listed(against) || name}`;
  };
  /** Out of sight, a player chose what to do, or a Ball is ready. */
  const calls = ({ key, battle, shared: link, encounters }: TableFight) => key !== shown && link !== undefined && !battle.outcome
    && (freshChoices(sharing.battles.find((one) => one.id === link.id), link, stepOf(battle)).size > 0
      || Object.values(encounters).some((one) => one.state === "active" && (one.throwRequests?.length ?? 0) > 0));
  const others = elsewhere.filter((one) => one.kind !== "duel");
  const wildText = (one: Encounter) => `${nameOf(one.formId)}, niveau ${one.level}${one.shiny ? " ✨" : ""} · ${one.hp ?? one.maxHp ?? "?"} / ${one.maxHp ?? "?"} PV${one.status ? ` · ${one.status}` : ""} · ${ENCOUNTER_ZONES.find((zone) => zone.id === one.zone)?.name ?? one.zone}, ${PLACE_LABELS[one.place]}${one.metByName ? ` · rencontré par ${one.metByName}` : ""}`;
  /** Those the hour changes, as they will fight. */
  const turned = foes.filter((choice) => foeOf(choice).id !== choice.pokemonId).map((choice) => foeOf(choice).nameFr);
  /** Who may meet the Pokémon the game master chooses: it takes the place of the encounter they have, unless it is being fought. */
  const meeters = (characters ?? []).filter((character) => !going.some((one) => one.characters.includes(character.id))
    && !met?.some((one) => one.metBy === character.id && isFought(one))).map((character) => ({
    id: character.id,
    name: `${character.sheet.name || "Personnage sans nom"}${character.npc ? " (PNJ)" : ""}${met?.some((one) => one.fed !== undefined && one.metBy === character.id) ? " (remplace sa rencontre)" : ""}`,
  }));
  const problem = error && <p className="error" role="alert">{error}</p>;
  return (
    <>
      {table && <ClockBar adapter={adapter} table={table} master onChanged={() => onTablesChanged?.()} />}
      {(others.length > 0 || fights.length > 0) && (
        <div className="table-fights">
          <OtherBattles
            battles={others} busy={starting}
            nameOf={(id) => characters?.find((character) => character.id === id)?.sheet.name}
            onResume={(battle) => void resume(battle)} onStop={(battle) => void stopSharing(battle.id, battle.version)}
          />
          {fights.length > 0 && (
            <div className="arena-tabs" role="tablist" aria-label="Combats de la table">
              {fights.map((one) => (
                <button key={one.key} type="button" role="tab" className="secondary" aria-selected={shown === one.key} onClick={() => open(one.key)}>
                  {one.official ? "⚔️" : "🧪"} {titleOf(one)}{one.battle.outcome ? " (fini)" : ""}{calls(one) && <span role="img" aria-label="à voir" title="Un joueur a choisi, ou une Ball est prête"> 🔔</span>}
                </button>
              ))}
              {!single && <button type="button" role="tab" className="secondary" aria-selected={preparing} onClick={() => { if (!preparing) open(null); }}>➕ Autre combat</button>}
            </div>
          )}
        </div>
      )}
      {!preparing && problem}
      {fights.map((fight) => (
        <div key={fight.key} hidden={shown !== fight.key}>
          <RunningFight
            adapter={adapter} fight={fight} played={played(fight)} battles={sharing.battles} trouble={sharing.trouble} speciesById={speciesById} lookup={lookup} nameOf={nameOf}
            moment={moment} distortion={distortion} writing={writing} onEncounters={onEncounters} onUpdate={(change) => updateFight(fight.key, change)} onClose={() => close(fight)}
          />
        </div>
      ))}
      {preparing && (
        <section className="panel arena-setup" aria-label="Préparer le combat de la table">
          <div className="arena-setup-row">
            {mastered.length > 1 && (
              <label title={fights.length > 0 ? "Fermez d'abord les combats de cette table" : undefined}>Table
                <select value={tableId} disabled={fights.length > 0} onChange={(event) => { setChosenTable(event.target.value); setChosenWeather(null); setTaking({}); setFacing({}); setChosenOpponent(null); setChoosing(false); }}>
                  {mastered.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            )}
            <fieldset className="arena-mode">
              <legend>Adversaire</legend>
              <label>
                <input type="radio" name="table-opponent" checked={opponent === "rencontre"} onChange={() => setChosenOpponent("rencontre")} /> ❗ {ready.length > 1 ? "Rencontres en cours" : ready.length === 1 ? "Rencontre en cours" : "Rencontre"}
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
                const busy = fightOf(character);
                return (
                  <li key={character.id} className={`arena-challenger${takesPart(character) ? "" : " is-off"}`}>
                    <label className="combat-check" title={busy ? "Un personnage ne mène qu'un combat à la fois" : undefined}>
                      <input type="checkbox" checked={takesPart(character)} disabled={busy !== undefined} onChange={(event) => setTaking((all) => ({ ...all, [character.id]: event.target.checked }))} />
                      <strong>{character.sheet.name}</strong>{character.npc ? " (PNJ)" : ""}{busy ? (busy.duel ? " · 🏟️ en duel" : " · ⚔️ en combat") : ""}{restsAt(character, tableId) ? " · ⛺ au camp" : ""} · {fit} Pokémon en état de combattre
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="combat-note">Chaque personnage a un Pokémon sur le terrain et garde le reste de son équipe en réserve.</p>
          {met === undefined ? <p className="loading">Recherche d'une rencontre…</p> : opponent === "rencontre" ? (
            <>
            {ready.length === 1 ? <p>❗ {wildText(ready[0])}</p> : ready.length > 1 ? (
              <ul className="arena-challengers" aria-label="Pokémon sauvages du combat">
                {ready.map((one) => (
                  <li key={one.id} className={`arena-challenger${faces(one) ? "" : " is-off"}`}>
                    <label className="combat-check">
                      <input type="checkbox" checked={faces(one)} onChange={(event) => setFacing((all) => ({ ...all, [one.id]: event.target.checked }))} /> ❗ {wildText(one)}
                    </label>
                  </li>
                ))}
              </ul>
            ) : <p className="combat-note">{met.some(fought) ? "Les rencontres en cours ont déjà leur combat" : "Aucune rencontre en cours"} : choisissez-la ici, ou tirez-la au dé depuis la page de la table.</p>}
            {wild.length === 1 && team.length > 1 && (
              <label title="L'objet que laisse le Pokémon lui revient, sauf s'il n'a plus de Pokémon en combat">Personnage qui rencontre le Pokémon{" "}
                <select value={meeterOf(wild[0])?.id} onChange={(event) => setChosenMeeter(event.target.value)}>
                  {team.map((character) => <option key={character.id} value={character.id}>{character.sheet.name}</option>)}
                </select>
              </label>
            )}
            {meeters.length > 0 && (ready.length > 0 && !choosing ? <button type="button" className="secondary encounter-other" onClick={() => setChoosing(true)}>❗ Choisir un autre Pokémon</button> : (
              <ChosenEncounterForm
                characters={meeters} scenario={table?.scenario} zone={table?.zone} busy={starting} onStart={(chosen) => void meetChosen(chosen)}
                onPokedex={(pokemonId, onPick) => onPokedex(pokemonId, onPick, true)}
              />
            ))}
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
          {problem}
        </section>
      )}
    </>
  );
}
