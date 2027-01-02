import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { isBeaten, keptEncounters, sameMeeter, soughtTypes } from "../characters/encounterList";
import { usePokemonEntries } from "../characters/pokemonInfo";
import { reducedMotion } from "../components/reducedMotion";
import { zonesOfScenario } from "../data/encounterRules";
import type { GameAdapter } from "../data/gameAdapter";
import { itemLabel, useItems } from "../data/itemsData";
import { seasonLetter } from "../data/seasonForms";
import { isRoute, zoneLabel, zoneName } from "../data/zoneNames";
import { pokemonName } from "../domain/character";
import { HONEY, MAP_WEATHERS, REPEL, SCENT, WEATHER_EMOJIS } from "../domain/map/mapRules";
import { around, arrivalOf, entranceOf, inside, isFree, openingOf, pathTo, sameSpot, tileAt, type MapPlace, type Opening, type ZoneMap } from "../domain/map/zoneMap";
import { BARTER_PRICE, traderOf } from "../domain/rules/barter";
import { capstickRefusal } from "../domain/rules/capture";
import { isNight } from "../domain/rules/clock";
import { ofName } from "../domain/words";
import { log } from "../logger";
import type { CapstickAction, Encounter, GroundItem, MapMove, MapPokemon, MapSpot, MapWeather, Table, TableCharacter, TableMap } from "../types";
import { MapGround } from "./PixelCanvas";
import { peopleOf, placesOf, playedBy, type Person } from "./people";
import { Portrait } from "./Portrait";
import { at, CapstickNotice, GroundToken, PlaceMark, TerrainMenu, WildFacts, WildToken } from "./TerrainMarks";
import { useMapScroll } from "./useMapScroll";
import { useTableMap } from "./useTableMap";
import { STEP_MS, useWalkers } from "./useWalkers";
import { gather, groundsOf, wildPlaces, type EncounterGround } from "./wild";
import "./map.css";

/*
 * The « terrain » (V0, step 7; DOCUMENT_CODAGE.md, §8 and §10): the map of the zone of the table, with its places and who is there.
 * Each player walks their character by a click or with the arrows: a click on a place leads to its door, which then opens. A game master
 * puts anyone anywhere, gathers the group, sets the weather. On a Route, the first step in the tall grass is an encounter, even on the way
 * to somewhere else, and whoever moves the character; who runs away from it is back where they came from; then one searches it with a
 * button. Nobody leaves their encounter before its end (01/01/2027), and each character has its own (migration 0030): the others may come beside
 * it. Two wild Pokémon a day are in sight, and those their characters ran away from: a character goes to one and meets it, gives it a Baie Nanab or
 * tries its Capstick on it. An object lies on the ground; the Miel and Doux Parfum make one more Pokémon come, a Repousse spares the first
 * encounter of a Route. The map follows the character, or the group; it is smaller during a fight, and shows who fights around what they met.
 */

const MapEditor = lazy(() => import("./MapEditor"));

/** The arrows make several steps: the place is sent once they stop, this long after, in milliseconds. */
export const SAVE_MS = 400;
/** Of a group stopped in the tall grass, each has its own tile, this near in tiles reached on foot. */
const AROUND = 24;
const ARROWS: Readonly<Record<string, MapSpot>> = { ArrowUp: { x: 0, y: -1 }, ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowDown: { x: 0, y: 1 } };
/** A game master moves all the characters of the players together. */
const GROUP = "groupe";
/** A base before the migration 0030 has one encounter at a time for the whole table. */
const ONE_AT_A_TIME = "Une rencontre est déjà en cours : il faut attendre sa fin.";

type Menu = { kind: "place"; place: MapPlace } | { kind: "encounter" | "pokemon"; id: string; name: string } | { kind: "ground" };
/** What a character walks to, and does there; `join`: it comes beside the Pokémon of someone else's encounter, and that is all. */
type Goal = { place: MapPlace } | { pokemon: MapPokemon; act: "approach" | "feed" | "capstick" } | { ground: GroundItem } | { join: string };
/** A character, and where it stands then. */
interface Standing { id: string; spot: MapSpot }
const NOBODY: readonly MapPokemon[] = [];
const NOWHERE: ReadonlyMap<string, MapSpot> = new Map();
const BEGINNING: readonly Encounter[] = [];

const failure = (caught: unknown, fallback: string) => (caught instanceof Error && caught.message ? caught.message : fallback);

export default function Terrain({ adapter, table, master, userId, characters, encounters, version, onOpen, onMoved, onMet, onSee, onBags, onPokemon, onGrounds, onScan, onPhone }: {
  adapter: GameAdapter;
  table: Table;
  /** The user leads the table. */
  master: boolean;
  userId: string;
  characters: TableCharacter[] | null;
  /** The encounters of the table, as their panel last read them. */
  encounters: readonly Encounter[];
  /** Grows with the journal of the tables: the places are read again at once. */
  version: number;
  /** Someone came into a shop, the Centre Pokémon or the workshop. */
  onOpen: (opening: Opening, characterId: string | null) => void;
  /** The table went to another zone, or its weather changed. */
  onMoved: () => Promise<void> | void;
  /** An encounter began: they are to be read again. */
  onMet: () => void;
  /** An encounter is to be shown in its panel. */
  onSee?: (encounterId: string) => void;
  /** An object came into a bag, or left it. */
  onBags?: () => void;
  /** The Pokémon in sight, each time they change. */
  onPokemon?: (pokemon: readonly MapPokemon[]) => void;
  /** The ground of each encounter of the zone, for a fight, each time it changes; null: the base has one encounter at a time. */
  onGrounds?: (grounds: ReadonlyMap<string, EncounterGround> | null) => void;
  /** The Smartphone opens on its scanner. */
  onScan?: () => void;
  /** The Smartphone opens: its round button is in the corner of the window; during a fight, in that of the map, where it hides nothing. */
  onPhone?: () => void;
}) {
  // The end of an encounter may move who ran away from it, and leaves its Pokémon on the map: the places are read again at once.
  const { state, missing, map, version: mapVersion, broken, again, receive, keepMap, writing } = useTableMap(adapter, table.id, `${version} ${table.zone} ${encounters.map((one) => `${one.id} ${one.state}`).join(" ")}`);
  const items = useItems();
  /** Where this page put someone, until the base answers. */
  const [moved, setMoved] = useState<ReadonlyMap<string, MapSpot>>(new Map());
  /** Whom a game master moves. */
  const [chosen, setChosen] = useState("");
  const [type, setType] = useState("");
  const [menu, setMenu] = useState<Menu | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const zone = state?.zone ?? null;
  /** The base has an encounter for each character, and what comes with it (migration 0030). */
  const several = state?.ground !== undefined;
  /** The last step of the character of the user, not sent yet. */
  const unsaved = useRef<MapMove | null>(null);
  const saving = useRef<number | undefined>(undefined);
  // Nothing stays of the zone before, as soon as the new one shows: neither what was clicked, nor a step which the base did not know yet.
  useLayoutEffect(() => {
    window.clearTimeout(saving.current);
    unsaved.current = null;
    setMoved(new Map());
    setBegun([]);
    setMenu(null);
    setError("");
    setMessage("");
  }, [zone]);

  // ——— Who is where ———
  const people = useMemo(() => peopleOf(characters), [characters]);
  const self = playedBy(people, userId, master);
  /** The encounters just begun on this page, until their panel reads them: until then it has `before` for the same character. */
  const [begun, setBegun] = useState<ReadonlyArray<{ encounter: Encounter; before: string | undefined }>>([]);
  const last = useRef(encounters);
  last.current = encounters;
  useEffect(() => setBegun((all) => {
    const left = all.filter((one) => sameMeeter(encounters, one.encounter)?.id === one.before);
    return left.length === all.length ? all : left;
  }), [encounters]);
  const sight = state?.pokemon ?? NOBODY;
  const entries = usePokemonEntries(sight.map(({ formId }) => formId));
  useEffect(() => onPokemon?.(sight), [onPokemon, sight]);
  /** Those of this zone that go on. One whose Pokémon is in sight on its own is over: its panel does not know it yet. */
  const active = useMemo(() => {
    const left = new Set(sight.map(({ id }) => id));
    const going = begun.reduce<readonly Encounter[]>((list, one) => keptEncounters(list, one.encounter), encounters).filter((one) => one.state === "active" && !left.has(one.id));
    return going.length > 0 ? going : BEGINNING;
  }, [encounters, begun, sight]);
  const here = useMemo(() => active.filter((one) => one.zone === zone), [active, zone]);
  /** Where the wild Pokémon are, those in sight and those met, with the object on the ground. */
  const wild = useMemo(() => (map && state ? wildPlaces(map, state, active) : NOWHERE), [map, state, active]);
  const battles = useMemo(
    () => state?.fights ?? (state && state.fighting.length > 0 ? [{ characters: state.fighting, encounters: active.map(({ id }) => id) }] : []),
    [state, active],
  );
  const placed = useMemo(() => {
    if (!map || !state) return NOWHERE;
    const spots = placesOf(map, state, people, moved);
    gather(map, spots, battles, active, wild);
    return spots;
  }, [map, state, moved, people, battles, active, wild]);
  const { shown, walking, walk } = useWalkers(map, placed);

  const fights = (id: string | undefined) => id !== undefined && state?.fighting.includes(id) === true;
  /** Why someone stays where it is, whoever moves it: its fight, or its encounter; "": nothing holds it. */
  const holds = ({ id, name }: Person) => (fights(id) ? `⚔️ ${name} est en combat.`
    : here.some((one) => one.metBy === id) ? `🌿 ${name} fait une rencontre : il faut attendre qu'elle se termine.` : "");
  /** What keeps anyone from beginning another encounter; "": nothing. */
  const queue = several || active.length === 0 ? "" : ONE_AT_A_TIME;
  // Who could still come and fight beside who met one.
  const grounds = map && several ? JSON.stringify([...groundsOf(map, here, wild, placed, people.filter((one) => !one.npc && !one.resting && holds(one) === "").map((one) => one.id))]) : "";
  useEffect(() => onGrounds?.(grounds ? new Map(JSON.parse(grounds) as Array<[string, EncounterGround]>) : null), [onGrounds, grounds]);
  const small = (state?.fighting.length ?? 0) > 0 && (master || fights(self?.id));
  const mover = master ? people.find((one) => one.id === chosen) : self;
  /** A click puts someone, or the group, there at once; else the character of the user walks. */
  const putting = master && chosen !== "";
  /** The wild Pokémon of the fight shown: that of the user; for a game master, the first one. */
  const arena = (() => {
    const shownFights = [...battles].sort((a, b) => Number(b.characters.includes(self?.id ?? "")) - Number(a.characters.includes(self?.id ?? "")));
    return small ? shownFights.flatMap(({ encounters: met }) => met.flatMap((id) => wild.get(id) ?? []))[0] : undefined;
  })();
  /** What the map follows: the Pokémon in a fight, the character moved, else the one in the middle of the group. */
  const watched = (() => {
    if (!map || !state) return null;
    if (arena) return arena;
    const one = mover && shown.get(mover.id);
    if (one) return one;
    const group = people.filter((person) => !person.npc).map((person) => shown.get(person.id)).filter((spot) => spot !== undefined);
    const mean = { x: group.reduce((sum, spot) => sum + spot.x, 0) / group.length, y: group.reduce((sum, spot) => sum + spot.y, 0) / group.length };
    const far = (spot: MapSpot) => Math.hypot(spot.x - mean.x, spot.y - mean.y);
    return group.length > 0 ? group.reduce((best, spot) => (far(spot) < far(best) ? spot : best)) : arrivalOf(map, state.cameFrom);
  })();
  const view = useRef<HTMLDivElement>(null);
  // A menu shows whole where it opened: the map waits for its end to follow whoever walks meanwhile.
  const scroll = useMapScroll(view, { spot: menu ? null : watched, columns: map?.width ?? 1, scene: `${zone} ${map?.width}×${map?.height} ${small}` });

  // ——— The moves ———
  const forget = (ids: readonly string[]) => setMoved((before) => new Map([...before].filter(([id]) => unsaved.current?.characterId === id || !ids.includes(id))));
  const send = async (moves: MapMove[]) => {
    if (!zone) return;
    try {
      receive(await writing(() => adapter.moveOnMap(table.id, zone, moves)));
    } catch (caught) {
      setError(failure(caught, "Déplacement impossible."));
      again();
    } finally {
      forget(moves.map((one) => one.characterId));
    }
  };
  const save = () => {
    window.clearTimeout(saving.current);
    const move = unsaved.current;
    unsaved.current = null;
    if (move) void send([move]);
  };
  const saved = useRef(save);
  saved.current = save;
  // Nothing walked is lost when the page closes.
  useEffect(() => () => saved.current(), []);

  const livingHere = zonesOfScenario(table.scenario ?? "campagne").find((one) => one.id === zone)?.places ?? [];
  const grassHere = livingHere.includes("herbes");
  /** On a Route, the tall grass still has an encounter that this character does not escape: neither an NPC, nor one whose Repousse acts. */
  const firstHere = (id: string) => zone !== null && isRoute(zone) && grassHere && people.some((one) => one.id === id && !one.npc) && state?.repelled?.includes(id) !== true
    && state?.places.some((one) => one.characterId === id && one.zone === zone && one.searched) !== true;
  const inGrass = (spot: MapSpot | undefined) => map !== null && spot !== undefined && tileAt(map, spot)?.id === "hautes";
  /** Why the character of the user stays where it is; "": it may go. The camp and the absence of a game master do not hold that of one. */
  const wait = !state || !self || putting ? "" : holds(self) || master ? holds(self) : self.resting ? `⛺ ${self.name} campe : il faut attendre que le meneur avance l'heure.`
    : !state.masterOnline ? "Aucun meneur n'est connecté : il faut attendre son retour." : "";

  /** An encounter begins, or not: that of a character, where it then stands, or that of the whole table. `next`: what went wrong before stays told. */
  async function begin(who: Standing | null, action: () => Promise<Encounter | null>, done: string, fallback: string, next = false) {
    window.clearTimeout(saving.current);
    unsaved.current = null;
    setMenu(null);
    if (!next) setError("");
    setMessage("");
    setBusy(true);
    if (who) setMoved((before) => new Map(before).set(who.id, who.spot));
    try {
      const found = await writing(action);
      log("action", `${done} (${zoneName(zone ?? "")})`);
      if (found) {
        const one = { encounter: found, before: sameMeeter(last.current, found)?.id };
        setBegun((all) => (several ? [...all.filter(({ encounter }) => encounter.metBy !== found.metBy), one] : [one]));
        onMet();
      }
      // The places say where it is now: read before this page forgets where it put it.
      await adapter.tableMap(table.id).then(receive, again);
    } catch (caught) {
      setError(failure(caught, fallback));
      // No encounter: the character went there all the same.
      if (who) await send([{ characterId: who.id, ...who.spot }]);
    } finally {
      setBusy(false);
      if (who) forget([who.id]);
    }
  }
  const nameOf = (id: string | undefined) => people.find((one) => one.id === id)?.name ?? "Un personnage";
  const search = (id: string, spot: MapSpot, { sought = null, from = null, next = false }: { sought?: string | null; from?: MapSpot | null; next?: boolean } = {}) =>
    begin({ id, spot }, () => adapter.searchGrass(table.id, id, zone ?? "", spot, sought, from), `🌿 ${nameOf(id)} fouille les hautes herbes`, "Fouille impossible.", next);
  const approach = (pokemon: MapPokemon, who: Standing | null) =>
    begin(who, () => adapter.approachPokemon(table.id, pokemon.id, who?.id ?? null, who?.spot ?? null), `🐾 ${who ? nameOf(who.id) : "Le groupe"} approche un Pokémon sauvage`, "Rencontre impossible.");
  const take = (ground: GroundItem, who: Standing) => begin(who, async () => {
    const { item, encounter } = await adapter.takeGround(table.id, ground.id, who.id, who.spot);
    setMessage(encounter ? `❗ « ${item} » était en fait un Pokémon sauvage !` : `🎒 ${nameOf(who.id)} ramasse ${itemLabel(items, item)}.`);
    if (!encounter) onBags?.();
    return encounter;
  }, `🎒 ${nameOf(who.id)} ramasse « ${ground.item} »`, "Objet impossible à ramasser.");
  /** Something else a character does on the map: what the base answers is told, then the bags are read again. */
  async function use(action: () => Promise<unknown>, done: string, fallback: string) {
    setMenu(null);
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const found = await writing(action);
      log("action", done);
      setMessage(done);
      if (found && typeof found === "object" && "places" in found) receive(found as TableMap);
      else again();
      onBags?.();
    } catch (caught) {
      setError(failure(caught, fallback));
      again();
    } finally {
      setBusy(false);
    }
  }
  const wildName = (pokemon: Pick<MapPokemon, "formId">) => `${entries.get(pokemon.formId)?.nameFr ?? "Pokémon"} sauvage`;
  const feed = (pokemon: MapPokemon, id: string) =>
    use(() => adapter.feedPokemon(table.id, id, pokemon.id), `🍌 ${nameOf(id)} donne une ${BARTER_PRICE} à ${wildName(pokemon)}.`, `${BARTER_PRICE} impossible à donner.`);
  const capstick = async (pokemon: MapPokemon, action: CapstickAction, id: string | null) => {
    const who = nameOf(id ?? pokemon.triedBy ?? pokemon.heldBy ?? undefined);
    const told: Readonly<Record<CapstickAction, string>> = {
      try: `🌀 ${who} essaie son Capstick sur ${wildName(pokemon)}.`, stop: `🌀 ${who} renonce au Capstick.`, caught: `🌀 ${wildName(pokemon)} obéit à ${who}.`,
      attack: `⚔️ ${wildName(pokemon)} attaque ${who}.`, flee: `💨 ${wildName(pokemon)} s'enfuit.`, stay: `🐾 ${wildName(pokemon)} reste là.`, free: `🌀 ${wildName(pokemon)} est libéré.`,
    };
    await use(() => adapter.capstickPokemon(table.id, pokemon.id, action, id), told[action], "Capstick impossible.");
    // An attempt stays told as long as it lasts.
    if (action === "try") setMessage("");
    if (action === "attack") onMet();
  };

  /** Someone stopped on a wild Pokémon or on the object: its menu opens, as if it had been clicked. */
  const openAt = (spot: MapSpot) => {
    const on = ({ id }: { id: string }) => wild.has(id) && sameSpot(wild.get(id)!, spot);
    const [encounter, pokemon] = [here.find(on), sight.find(on)];
    const one = encounter ?? pokemon;
    if (one) setMenu({ kind: encounter ? "encounter" : "pokemon", id: one.id, name: wildName(one) });
    else if (state?.ground && on(state.ground)) setMenu({ kind: "ground" });
  };

  /** The arrow held down. */
  const held = useRef("");
  const nextTo = (here: MapSpot, key: string): MapSpot[] => {
    const step = ARROWS[key];
    const next = step && { x: here.x + step.x, y: here.y + step.y };
    return next && map && isFree(map, next) ? [next] : [];
  };
  // A walk lasts: it asks what is true at each step, not what was when it began.
  const rules = {
    /** On a Route, one step in the tall grass is enough to meet a wild Pokémon, the first time, whoever makes the character of a player do it. */
    mustMeet: (id: string, spot: MapSpot) => firstHere(id) && inGrass(spot) && !queue && !busy && !wait
      && people.some((one) => one.id === id && !one.resting && holds(one) === ""),
    held: (id: string) => people.some((one) => one.id === id && holds(one) !== ""),
    arrive(id: string, spot: MapSpot, from: MapSpot, goal?: Goal) {
      const onward = goal ? [] : nextTo(spot, held.current);
      if (rules.mustMeet(id, spot)) void search(id, spot, { from });
      // An encounter a game master gave it on its way: it stays where the base knows it.
      else if (rules.held(id)) {
        unsaved.current = null;
        forget([id]);
      }
      else if (onward.length > 0 && !wait) walkAlong(id, spot, onward);
      else {
        setMoved((before) => new Map(before).set(id, spot));
        window.clearTimeout(saving.current);
        saving.current = window.setTimeout(() => saved.current(), SAVE_MS);
        if (goal) rules.reach(goal, id, spot);
        else openAt(spot);
      }
    },
    reach(goal: Goal, id: string, spot: MapSpot) {
      if ("place" in goal) enter(goal.place);
      else if ("ground" in goal) void take(goal.ground, { id, spot });
      else if ("join" in goal) setMessage(`🐾 ${nameOf(id)} rejoint cette rencontre : le meneur lance le combat.`);
      else if (goal.act === "approach") void approach(goal.pokemon, { id, spot });
      else if (goal.act === "feed") void feed(goal.pokemon, id);
      else void capstick(goal.pokemon, "try", id);
    },
  };
  const now = useRef(rules);
  now.current = rules;
  /** Where a walk came from: its last tile out of the tall grass, else the one before. */
  const before = (from: MapSpot, last: MapSpot) => (!inGrass(last) || inGrass(from) ? last : from);
  function walkAlong(id: string, here: MapSpot, path: MapSpot[], goal?: Goal) {
    if (path.length === 0) return;
    scroll.follow();
    window.clearTimeout(saving.current);
    let [from, last] = [here, here];
    walk(id, path, {
      onStep: (spot) => {
        from = before(from, last);
        last = spot;
        unsaved.current = { characterId: id, ...spot };
        return now.current.mustMeet(id, spot) || now.current.held(id);
      },
      onEnd: (spot) => now.current.arrive(id, spot, from, goal),
    });
  }
  /** The character of the user walks there, then does what it went for, unless something stops it on its way; false: it does not go. */
  const goTo = (spot: MapSpot, goal?: Goal): boolean => {
    const here = self && shown.get(self.id);
    if (!map || !here || wait || busy) return false;
    // The tall grass just stopped it: its encounter begins.
    if (walking.has(self.id) && rules.mustMeet(self.id, here)) return true;
    const path = pathTo(map, here, spot);
    if (path.length > 0) walkAlong(self.id, here, path, goal);
    else if (goal) rules.reach(goal, self.id, here);
    return true;
  };
  /** What waits in the tall grass for someone put there, on its way as if it walked; null: nothing. */
  const caughtOn = (id: string, to: MapSpot): { characterId: string; spot: MapSpot; from: MapSpot } | null => {
    const here = shown.get(id) ?? to;
    const path = map ? pathTo(map, here, to) : [];
    let [from, last] = [here, here];
    for (const spot of path.length > 0 && sameSpot(path[path.length - 1], to) ? path : [to]) {
      from = before(from, last);
      last = spot;
      if (rules.mustMeet(id, spot)) return { characterId: id, spot, from };
    }
    return null;
  };
  /** A game master puts someone, or the group, where they click; false: something keeps the one they chose from getting there. */
  const put = (spot: MapSpot): boolean => {
    const wanted = chosen === GROUP ? people.filter((one) => !one.npc) : mover ? [mover] : [];
    const ids = wanted.filter((one) => holds(one) === "").map((one) => one.id);
    if (wanted.length > 0 && ids.length === 0) setError(holds(wanted[0]));
    if (!map || ids.length === 0) return wanted.length === 0;
    // Each one has its own tile, and nobody is put on a wild Pokémon nor on the object, unless there is no other room.
    const clear = (one: MapSpot) => ![...wild.values()].some((other) => sameSpot(one, other));
    const near = around(map, spot, ids.length + wild.size);
    const spots = ids.length === 1 && isFree(map, spot) ? [spot] : near.some(clear) ? near.filter(clear) : near;
    const moves = ids.map((characterId, index) => ({ characterId, ...spots[index % spots.length] }));
    log("action", `📍 ${mover?.name ?? "Le groupe"} : ${zoneName(zone ?? "")}`);
    // What waits for each of them in the tall grass of a Route begins; before the migration 0030, for the first one only.
    const taken: MapSpot[] = [];
    const apart = (one: MapSpot) => {
      const free = around(map, one, AROUND).find((other) => inGrass(other) === inGrass(one) && clear(other) && !taken.some((known) => sameSpot(known, other))) ?? one;
      taken.push(free);
      return free;
    };
    const caught = moves.flatMap(({ characterId, x, y }) => caughtOn(characterId, { x, y }) ?? []).slice(0, several ? undefined : 1)
      .map((one) => ({ ...one, spot: apart(one.spot), from: apart(one.from) }));
    const others = moves.filter((one) => !caught.some(({ characterId }) => characterId === one.characterId));
    setMoved((known) => new Map([...known, ...others.map(({ characterId, x, y }) => [characterId, { x, y }] as const), ...caught.map((one) => [one.characterId, one.spot] as const)]));
    if (others.length > 0) void send(others);
    void caught.reduce((before, one, index) => before.then(() => search(one.characterId, one.spot, { from: one.from, next: index > 0 })), Promise.resolve());
    return caught.length === 0 || others.length > 0;
  };
  const click = (event: MouseEvent<HTMLDivElement>) => {
    if (scroll.wasDragged() || (event.target as Element).closest("button, .terrain-menu")) return;
    const ground = view.current?.querySelector(".terrain-ground")?.getBoundingClientRect();
    if (!map || !ground?.width) return;
    const spot = { x: Math.floor(((event.clientX - ground.left) / ground.width) * map.width), y: Math.floor(((event.clientY - ground.top) / ground.height) * map.height) };
    if (!inside(map, spot)) return;
    setMenu(null);
    setError("");
    setMessage("");
    if (putting) put(spot);
    else goTo(spot);
  };
  const stepped = useRef(-STEP_MS);
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") setMenu(null);
    const one = putting ? undefined : self;
    // From a menu, an arrow walks on: nothing there needs it.
    const outside = event.target !== event.currentTarget && !(event.target as Element).closest(".terrain-menu");
    if (!ARROWS[event.key] || outside || !one || wait) return;
    event.preventDefault();
    // Without motion, a step for each press, at the same pace; else it walks on by itself as long as the arrow is held.
    const still = reducedMotion();
    held.current = still ? "" : event.key;
    const here = shown.get(one.id);
    if (!here || busy || walking.has(one.id) || (still && event.timeStamp - stepped.current < STEP_MS)) return;
    stepped.current = event.timeStamp;
    setMenu(null);
    walkAlong(one.id, here, nextTo(here, event.key));
  };
  const release = (key?: string) => { if (key === undefined || held.current === key) held.current = ""; };

  async function lead(action: () => Promise<unknown>, done: string, fallback: string) {
    setError("");
    setBusy(true);
    try {
      await writing(action);
      log("action", done);
      await onMoved();
      again();
      setMenu(null);
    } catch (caught) {
      setError(failure(caught, fallback));
    } finally {
      setBusy(false);
    }
  }

  /** A shop opens; of the other places, a menu tells what they are. */
  const enter = (place: MapPlace) => {
    const opening = openingOf(place);
    if (opening && opening.kind !== "exit") onOpen(opening, mover?.id ?? self?.id ?? null);
    else setMenu({ kind: "place", place });
  };
  /** Who goes to what was clicked, and from where: whom a game master moves, else the character of the user. */
  const leaving = (putting ? mover && shown.get(mover.id) : self && shown.get(self.id)) ?? watched;
  /** A click on a place leads to its entrance, then it opens; at once when nobody walks there. */
  const openPlace = (place: MapPlace) => {
    setMenu(null);
    setError("");
    setMessage("");
    if (map && leaving) {
      const entrance = entranceOf(map, place, leaving);
      if (putting ? !put(entrance) : goTo(entrance, { place })) return;
    }
    // Held by its encounter, it goes into no shop.
    const opening = openingOf(place);
    if (self && !putting && holds(self) && !fights(self.id) && opening && opening.kind !== "exit") {
      setError(holds(self));
      return;
    }
    enter(place);
  };
  /** Who acts on what was clicked: whom a game master moves, else the character of the user; and what keeps it from it. */
  const actor = putting ? mover : self;
  const stopped = putting ? (mover ? holds(mover) : "") : wait;
  /** It goes beside a wild Pokémon, where nobody stands yet, or on the object, and does what it went for, unless the tall grass stops it on its way. */
  const goDo = (spot: MapSpot | undefined, goal: Goal) => {
    setMenu(null);
    setError("");
    setMessage("");
    if (!map || !spot || !leaving) return;
    const others = [...[...shown].filter(([id]) => id !== actor?.id).map(([, one]) => one), ...wild.values()];
    const there = "ground" in goal ? spot : entranceOf(map, { ...spot, w: 1, h: 1, look: "rien", solid: true }, leaving, others);
    if (self && !putting) {
      goTo(there, goal);
      return;
    }
    const caught = mover && caughtOn(mover.id, there);
    if (caught) void search(caught.characterId, caught.spot, { from: caught.from });
    else if (mover) {
      // What begins an encounter says where the character stands then.
      if ("join" in goal || ("act" in goal && goal.act !== "approach")) {
        setMoved((known) => new Map(known).set(mover.id, there));
        void send([{ characterId: mover.id, ...there }]);
      }
      rules.reach(goal, mover.id, there);
    } else if ("act" in goal && goal.act === "approach") void approach(goal.pokemon, null);
  };

  if (missing) {
    return master ? <section className="panel terrain" aria-label="Terrain"><p className="hint">🗺️ La carte de la zone attend la mise à jour de la base (migration 0028).</p></section> : null;
  }
  if (!state || !zone) return <section className="panel terrain" aria-label="Terrain"><p className="empty">Chargement du terrain…</p></section>;

  const { weather } = state;
  const searcher = mover && inGrass(shown.get(mover.id)) && !walking.has(mover.id) && grassHere && !fights(mover.id) ? mover : undefined;
  const kept = searcher ? holds(searcher) || (putting ? "" : wait) || queue : "";
  const types = searcher ? soughtTypes((characters ?? []).filter((one) => one.id === searcher.id)) : [];
  const sought = types.includes(type) ? type : "";
  const elsewhere = new Map(state.places.map((one) => [one.characterId, one.zone]));
  /** In the list of a game master: an NPC stays where it was put, here, in another zone, or nowhere. */
  const choiceOf = ({ id, name, npc }: Person) => {
    const where = elsewhere.get(id);
    return npc ? `${name} (PNJ${where === zone ? "" : where ? `, ${zoneName(where)}` : ", sur aucune carte"})` : name;
  };
  const place = menu?.kind === "place" ? menu.place : null;
  const exit = place && openingOf(place);
  /** Someone stands there: what is on that tile shows behind them. */
  const under = (spot: MapSpot) => [...shown.values()].some((one) => sameSpot(one, spot));
  const inMeeting = new Set(here.flatMap((one) => one.visibleId ?? []));
  const near = menu?.kind === "pokemon" ? sight.find((one) => one.id === menu.id && !inMeeting.has(one.id)) : undefined;
  const nearSpot = near && wild.get(near.id);
  const met = menu?.kind === "encounter" ? here.find((one) => one.id === menu.id) : undefined;
  const metSpot = met && wild.get(met.id);
  const ground = menu?.kind === "ground" ? state.ground : null;
  const groundSpot = ground ? wild.get(ground.id) : undefined;
  /** What the character that acts has on it: its bag, its Capstick, a Pokémon that knows Doux Parfum. */
  const acting = several && actor && !stopped ? characters?.find((one) => one.id === actor.id) : undefined;
  const inBag = (item: string) => acting?.items?.find((one) => one.item === item)?.quantity ?? 0;
  const scented = acting?.full ? acting.pokemon.find((one) => one.slot !== null && !one.sealed && one.hp !== 0 && one.moves.includes(SCENT)) : undefined;
  const attracts = livingHere.includes("visible");
  /** « avec Noé », when a game master acts for a character. */
  const withActor = putting && actor ? ` avec ${actor.name}` : "";
  const refusal = acting?.full && acting.capstick && near ? capstickRefusal(acting.capstickUpgrades ?? 0, { types: near.types ?? [], water: near.place === "eau" }) : null;
  const useItem = (item: string, done: string) => actor && void use(() => adapter.applyItem(table.id, actor.id, item, null, ""), done, `${item} impossible à utiliser.`);
  return (
    <section className="panel terrain" aria-labelledby="terrain-title" data-small={small || undefined}>
      <header className="sheet-header">
        <h2 id="terrain-title">{zoneLabel(zone)} {weather && !master && <small>{WEATHER_EMOJIS[weather]} {weather}</small>}</h2>
        {master && (
          <div className="sheet-actions">
            <select
              aria-label="Météo" title="Météo de la zone" value={weather ?? ""} disabled={busy}
              onChange={(event) => {
                const next = (event.target.value || null) as MapWeather | null;
                void lead(() => adapter.setTableWeather(table.id, next), `🌦️ Météo : ${next ?? "aucune"}`, "Changement de météo impossible.");
              }}
            >
              <option value="">🌤️ Aucune météo</option>
              {MAP_WEATHERS.map((one) => <option key={one} value={one}>{WEATHER_EMOJIS[one]} {one}</option>)}
            </select>
            <button type="button" className="secondary" aria-label="Modifier la carte" title="Modifier la carte de cette zone, pour cette table" disabled={!map} onClick={() => setEditing(true)}>✏️</button>
          </div>
        )}
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="terrain-message" role="status">{message}</p>}
      {broken && master && <p className="hint">La carte enregistrée pour cette table est illisible : celle du site la remplace.</p>}
      <div className="terrain-stage" style={map ? { "--w": map.width, "--h": map.height } as CSSProperties : undefined}>
        <div
          ref={view} className="terrain-view" tabIndex={0} role="group" aria-label={self ? `Terrain : un clic ou les flèches, et ${self.name} s'y rend` : "Terrain"}
          onClick={click} onKeyDown={press} onKeyUp={(event) => release(event.key)} onBlur={() => release()} {...scroll.handlers}
        >
          {map ? (
            <div className="terrain-ground" data-aim={putting || (self && !wait) || undefined}>
              <MapGround map={map} season={seasonLetter()} />
              {table.clock != null && isNight(table.clock) && <div className="terrain-night" aria-hidden="true" />}
              {map.places.map((one, index) => <PlaceMark key={index} map={map} place={one} onOpen={() => openPlace(one)} />)}
              {state.ground && wild.has(state.ground.id) && <GroundToken ground={state.ground} spot={wild.get(state.ground.id)!} under={under(wild.get(state.ground.id)!)} onOpen={() => setMenu({ kind: "ground" })} />}
              {sight.map((one) => {
                const spot = wild.get(one.id);
                return spot && !inMeeting.has(one.id) && <WildToken key={one.id} pokemon={one} spot={spot} under={under(spot)} onOpen={(name) => setMenu({ kind: "pokemon", id: one.id, name })} />;
              })}
              {here.map((one) => {
                const spot = wild.get(one.id);
                return spot && <WildToken key={one.id} pokemon={one} spot={spot} met={{ by: one.metByName ?? null }} beaten={isBeaten(one)} under={under(spot)} onOpen={(name) => setMenu({ kind: "encounter", id: one.id, name })} />;
              })}
              {people.map((one) => {
                const spot = shown.get(one.id);
                if (!spot) return null;
                const token = { className: `terrain-token${one.id === self?.id ? " is-self" : ""}${one.npc ? " is-npc" : ""}`, style: at(spot), "data-walking": walking.has(one.id) || undefined };
                const figure = (
                  <>
                    <span className="terrain-figure"><Portrait adapter={adapter} person={one} /></span>
                    <span className="terrain-name">{fights(one.id) ? "⚔️ " : one.resting ? "⛺ " : ""}{one.name}</span>
                  </>
                );
                // In another zone it does not slide from where it was. A game master takes a character with a click, then says where it goes.
                const key = `${zone} ${one.id}`;
                return master ? (
                  <button key={key} type="button" {...token} aria-pressed={chosen === one.id} title={`Déplacer ${one.name}`} onClick={() => setChosen((before) => (before === one.id ? "" : one.id))}>{figure}</button>
                ) : <div key={key} {...token}>{figure}</div>;
              })}
              {place && (
                <TerrainMenu key={`${place.x} ${place.y} ${place.name}`} name={`${place.emoji} ${place.name}`} spot={{ x: place.x + Math.floor((place.w - 1) / 2), y: place.y + Math.floor((place.h - 1) / 2) }} map={map} onClose={() => setMenu(null)}>
                  {place.note && <p className="terrain-note">{place.note}</p>}
                  {exit?.kind === "exit" && (master ? (
                    <button type="button" className="primary" disabled={busy} onClick={() => void lead(() => adapter.setTableZone(table.id, exit.zone), `📍 « ${table.name} » : ${zoneLabel(exit.zone)}`, "Changement de zone impossible.")}>👥 Y mener la table</button>
                  ) : <p className="hint">C'est un meneur qui y mène la table.</p>)}
                </TerrainMenu>
              )}
              {menu?.kind === "pokemon" && near && nearSpot && (
                <TerrainMenu key={near.id} name={menu.name} spot={nearSpot} map={map} onClose={() => setMenu(null)}>
                  <WildFacts pokemon={near} holder={near.heldBy ? nameOf(near.heldBy) : null} />
                  {queue || stopped ? <p className="hint">{queue || stopped}</p> : (master || self) && (
                    <button type="button" className="primary" disabled={busy} onClick={() => goDo(nearSpot, { pokemon: near, act: "approach" })}>🐾 {actor ? `L'approcher${withActor}` : "Lancer la rencontre"}</button>
                  )}
                  {!near.fed && !traderOf(near.formId) && inBag(BARTER_PRICE) > 0 && (
                    <button type="button" className="secondary" disabled={busy} title="Une Baie Nanab le rend plus facile à capturer" onClick={() => goDo(nearSpot, { pokemon: near, act: "feed" })}>🍌 Lui donner une {BARTER_PRICE} ({inBag(BARTER_PRICE)})</button>
                  )}
                  {acting?.full && acting.capstick && !near.heldBy && !near.triedBy && (
                    <>
                      <button type="button" className="secondary" disabled={busy || refusal !== null} onClick={() => goDo(nearSpot, { pokemon: near, act: "capstick" })}>🌀 Le capsticker{withActor}</button>
                      {refusal && <p className="hint">{refusal}</p>}
                    </>
                  )}
                  {master && near.heldBy && <button type="button" className="secondary" disabled={busy} onClick={() => void capstick(near, "free", null)}>🌀 Le libérer</button>}
                  {onScan && <button type="button" className="secondary" onClick={() => { setMenu(null); onScan(); }}>📱 Scanner</button>}
                </TerrainMenu>
              )}
              {menu?.kind === "encounter" && met && metSpot && (
                <TerrainMenu key={met.id} name={menu.name} spot={metSpot} map={map} onClose={() => setMenu(null)}>
                  {several && met.metByName && <p className="hint">Rencontré par {met.metByName}.</p>}
                  {several && actor && !stopped && !battles.some((one) => one.encounters.includes(met.id)) && (
                    <button type="button" className="secondary" disabled={busy} onClick={() => goDo(metSpot, { join: met.id })}>🐾 Le rejoindre{withActor}</button>
                  )}
                  {onScan && <button type="button" className="secondary" onClick={() => { setMenu(null); onScan(); }}>📱 Scanner</button>}
                  <button type="button" className="secondary" onClick={() => { setMenu(null); onSee?.(met.id); }}>🌿 Voir la rencontre</button>
                </TerrainMenu>
              )}
              {ground && groundSpot && (
                <TerrainMenu key={ground.id} name={itemLabel(items, ground.item)} spot={groundSpot} map={map} onClose={() => setMenu(null)}>
                  {stopped ? <p className="hint">{stopped}</p> : actor ? (
                    <button type="button" className="primary" disabled={busy} onClick={() => goDo(groundSpot, { ground })}>🎒 Le ramasser{withActor}</button>
                  ) : <p className="hint">{master ? "Choisissez d'abord qui le ramasse, dans « Déplacer »." : "Il faut un personnage à cette table pour le ramasser."}</p>}
                </TerrainMenu>
              )}
            </div>
          ) : <p className="empty">Chargement de la carte…</p>}
        </div>
        {weather && <div className="terrain-weather" data-weather={weather} aria-hidden="true" />}
        {map && !scroll.following && (
          <button type="button" className="terrain-follow secondary" onClick={scroll.follow}>🎯 Suivre {arena ? "le combat" : mover?.name ?? "le groupe"}</button>
        )}
        {onPhone && <button type="button" className="phone-button" aria-label="Smartphone" title="Smartphone" onClick={onPhone}>📱</button>}
      </div>
      {sight.filter((one) => one.triedBy).map((one) => (
        <CapstickNotice
          key={one.id} pokemon={one} name={nameOf(one.triedBy!)} master={master} mine={one.triedBy === self?.id} town={!isRoute(zone)} busy={busy}
          onAnswer={(action) => void capstick(one, action, action === "stop" ? one.triedBy ?? null : null)}
        />
      ))}
      <div className="terrain-bar">
        {master && (
          <label>Déplacer{" "}
            <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
              <option value="">{self ? `${self.name}, à pied` : "Personne"}</option>
              <option value={GROUP}>👥 Tout le groupe</option>
              {people.map((one) => <option key={one.id} value={one.id}>{choiceOf(one)}</option>)}
            </select>
          </label>
        )}
        {putting && <span className="hint">Cliquez sur la carte : {chosen === GROUP ? "le groupe s'y rassemble" : `${mover?.name ?? "ce personnage"} y est aussitôt`}.</span>}
        {master && mover?.npc && elsewhere.has(mover.id) && <button type="button" className="secondary" onClick={() => void send([{ characterId: mover.id }])}>🚪 Retirer de la carte</button>}
        {searcher && (
          <>
            {types.length > 0 && (
              <select aria-label="Type attiré au Capstick" title="Type attiré au Capstick" value={sought} disabled={busy || kept !== ""} onChange={(event) => setType(event.target.value)}>
                <option value="">🌀 N'importe quel type</option>
                {types.map((one) => <option key={one} value={one}>🌀 {one}</option>)}
              </select>
            )}
            <button
              type="button" className="secondary" disabled={busy || kept !== ""} title={kept || undefined}
              onClick={() => { const spot = shown.get(searcher.id); if (spot) void search(searcher.id, spot, { sought: sought || null }); }}
            >🌿 Fouiller les hautes herbes{master ? ` avec ${searcher.name}` : ""}</button>
          </>
        )}
        {actor && firstHere(actor.id) && inBag(REPEL) > 0 && (
          <button
            type="button" className="secondary" disabled={busy} title={`Pas de rencontre obligatoire pour ${actor.name} dans les hautes herbes, jusqu'à ce que la table quitte la zone`}
            onClick={() => useItem(REPEL, `🍾 ${actor.name} utilise une ${REPEL} : pas de rencontre obligatoire jusqu'à la sortie de la zone.`)}
          >{itemLabel(items, REPEL)} ({inBag(REPEL)}){withActor}</button>
        )}
        {actor && attracts && inBag(HONEY) > 0 && (
          <button
            type="button" className="secondary" disabled={busy} title={`Attire un Pokémon visible de plus près ${ofName(actor.name)}`}
            onClick={() => useItem(HONEY, `🍯 Le ${HONEY} ${ofName(actor.name)} attire un Pokémon.`)}
          >{itemLabel(items, HONEY)} ({inBag(HONEY)}){withActor}</button>
        )}
        {actor && attracts && scented && (
          <button
            type="button" className="secondary" disabled={busy} title={`Attire un Pokémon visible de plus près ${ofName(actor.name)}`}
            onClick={() => {
              const name = pokemonName(scented.nickname, entries.get(scented.formId)?.nameFr ?? "Pokémon");
              void use(() => adapter.sweetScent(table.id, actor.id, scented.id, name), `🌸 Le ${SCENT} ${ofName(name)} attire un Pokémon.`, `${SCENT} impossible.`);
            }}
          >🌸 {SCENT}{withActor}</button>
        )}
        {actor && state.repelled?.includes(actor.id) && <span className="hint">🍾 {REPEL} active pour {actor.name}, jusqu'à la sortie de la zone.</span>}
        {wait && <span className="hint">{wait}</span>}
        {master && !state.pokemon && <span className="hint">🐾 Les Pokémon visibles attendent la mise à jour de la base (migration 0029).</span>}
        {master && state.pokemon && !several && <span className="hint">🐾 Une rencontre par personnage attend la mise à jour de la base (migration 0030).</span>}
        {!master && characters && !self && <span className="hint">Il faut un personnage à cette table pour s'y déplacer.</span>}
      </div>
      {editing && map && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Chargement de l'éditeur…</p></div>}>
          <MapEditor
            adapter={adapter} tableId={table.id} zone={zone} map={map} version={mapVersion} onClose={() => setEditing(false)}
            onSaved={(version, next) => { keepMap({ zone, version, map: next }); again(); }}
          />
        </Suspense>
      )}
    </section>
  );
}
