/**
 * What the tests of the map of the zone share (Terrain.test.tsx, Terrain.wild.test.tsx): a table of the browser with its game master, two players
 * and an NPC, the page that shows its map and reads the base again when told to, what one reads on it and what one does there.
 * Without motion: a walk is over at once.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { localAccounts, tableOf, withoutDrops, type TestAccount } from "../data/localTesting";
import type { Character, Encounter, MapPokemon, MapSpot, Table, TableCharacter } from "../types";
import Terrain from "./Terrain";
import type { EncounterGround } from "./wild";

export const SLOW = { timeout: 8000 };
export const MASTER = "Meneuse";
export const IRIS = "Joueur d'Iris";
export const NOE = "Joueur de Noé";
const SIDE = 32;

/** To call in a `describe`: Iris, Noé and the guard, an NPC, are in `characters` by their names once the tests begin. */
export function terrainStage() {
  const accounts: Record<string, TestAccount> = {};
  const characters: Record<string, Character> = {};
  const stage = { tableId: "" };
  /** What the map tells the page of the table. */
  const told = { opened: vi.fn(), scanned: vi.fn(), bags: vi.fn(), asked: vi.fn<(id: string) => void>(), seen: vi.fn<(pokemon: readonly MapPokemon[]) => void>(), grounds: vi.fn<(grounds: ReadonlyMap<string, EncounterGround> | null) => void>() };
  const { opened, scanned, bags, asked, seen, grounds } = told;
  const master = () => accounts[MASTER].adapter;

  beforeAll(async () => {
    localStorage.clear();
    await withoutDrops();
    Object.assign(accounts, await localAccounts(MASTER, IRIS, NOE));
    const made = await tableOf(accounts, MASTER, { [IRIS]: { name: "Iris", pokemonId: "U1" }, [NOE]: { name: "Noé", pokemonId: "U7" } });
    stage.tableId = made.tableId;
    const guard = await master().createCharacter({ npc: true, tableId: stage.tableId });
    await master().saveCharacter(guard.id, { ...guard.sheet, tables: [stage.tableId], name: "Garde", starter: { pokemonId: "U4", nickname: "", sex: "f", shiny: false } } as Character["sheet"]);
    Object.assign(characters, made.characters, { Garde: await master().completeCharacter(guard.id, { 5: ["Charge"] }) });
  });
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduced-motion") }));
    // Each tile is 32 pixels wide, the map from the top left corner of the page.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const shown = this.classList.contains("terrain-ground") ? this.closest<HTMLElement>(".terrain-stage") : null;
      const [width, height] = ["--w", "--h"].map((side) => Number(shown?.style.getPropertyValue(side) ?? 0) * SIDE);
      return { left: 0, top: 0, right: width, bottom: height, x: 0, y: 0, width, height } as DOMRect;
    });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); for (const one of Object.values(told)) one.mockReset(); });
  afterAll(() => localStorage.clear());

  const places = async () => new Map((await master().tableMap(stage.tableId)).places.map(({ characterId, zone, x, y, searched }) => [characterId, { zone, x, y, searched }]));
  /** Where the base keeps a character. */
  const kept = (id: string, spot: MapSpot, zone = "R1") => waitFor(async () => expect((await places()).get(id)).toMatchObject({ zone, ...spot }), SLOW);
  const put = (moves: Array<[Character, MapSpot]>, zone = "R1") => master().moveOnMap(stage.tableId, zone, moves.map(([{ id }, spot]) => ({ characterId: id, ...spot })));

  /** The page of the table: it reads its table and its characters again, and the encounters once someone met one. */
  function Page({ who, adapter: given, version = 0 }: { who: string; adapter?: GameAdapter; version?: number }) {
    const { adapter: own, user } = accounts[who];
    const adapter = given ?? own;
    const [table, setTable] = useState<Table | null>(null);
    const [list, setList] = useState<TableCharacter[] | null>(null);
    const [encounters, setEncounters] = useState<readonly Encounter[]>([]);
    const read = useCallback(async () => {
      setTable((await own.listTables(user.id)).tables[0]);
      setList(await own.listTableCharacters(stage.tableId));
      setEncounters(await adapter.listEncounters(stage.tableId));
    }, [adapter, own, user.id]);
    useEffect(() => { void read(); }, [read, version]);
    return table && (
      <Terrain
        adapter={adapter} table={table} master={who === MASTER} userId={user.id} characters={list} encounters={encounters} version={version} onOpen={opened} onMoved={read} onMet={() => void read()}
        onSee={asked} onBags={() => { bags(); void read(); }} onPokemon={seen} onGrounds={grounds} onScan={scanned}
      />
    );
  }
  const open = async (who: string, name = /Plaine Conscience/, adapter?: GameAdapter) => {
    await master().listTableEvents(0, null);
    const page = render(<Page who={who} adapter={adapter} />);
    await screen.findByRole("region", { name }, SLOW);
    await screen.findByText(/Iris$/, { selector: ".terrain-name" }, SLOW);
    let version = 0;
    return { news: () => page.rerender(<Page who={who} adapter={adapter} version={(version += 1)} />) };
  };

  const token = (name: string) => [...document.querySelectorAll<HTMLElement>(".terrain-token")].find((one) => one.querySelector(".terrain-name")?.textContent?.endsWith(name))!;
  const spotOf = (element: HTMLElement): MapSpot => ({ x: Number(element.style.getPropertyValue("--x")), y: Number(element.style.getPropertyValue("--y")) });
  const view = () => document.querySelector<HTMLElement>(".terrain-view")!;
  const click = ({ x, y }: MapSpot) => fireEvent.click(document.querySelector(".terrain-ground")!, { clientX: (x + 0.5) * SIDE, clientY: (y + 0.5) * SIDE });
  const press = (key: string) => { fireEvent.keyDown(view(), { key }); fireEvent.keyUp(view(), { key }); };
  const place = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const stands = (name: string, spot: MapSpot) => waitFor(() => expect(spotOf(token(name))).toEqual(spot), SLOW);
  /** One that is met says by whom, unless it is by the whole table; those in sight, their level. */
  const met = (by = "(, rencontré par .+)?") => screen.findByRole("button", { name: new RegExp(`sauvage${by}$`) }, SLOW);
  const inSight = () => screen.findAllByRole("button", { name: /sauvage, niv\. \d+/ }, SLOW);
  const menu = () => within(document.querySelector<HTMLElement>(".terrain-menu")!);
  /** The last encounter of the table, whether it goes on or not; then those that go on. */
  const last = () => master().getTableEncounter(stage.tableId);
  const going = async () => (await master().listEncounters(stage.tableId)).filter((one) => one.state === "active");
  /** Every encounter is over, and nothing of them stays on the map. */
  const end = async () => {
    for (const { id } of await going()) await master().encounterAction(id, "flee");
    for (const one of (await master().tableMap(stage.tableId)).pokemon ?? []) {
      if (one.left) await master().encounterAction((await master().approachPokemon(stage.tableId, one.id, null, null)).id, "flee");
    }
  };
  /** The game master was last seen more than an hour ago, until what it returns is called. */
  const leaveMaster = () => {
    const users = JSON.parse(localStorage.getItem("capture-styler.users")!) as Array<{ id: string; pseudonyme: string }>;
    const here = localStorage.getItem("capture-styler.presence")!;
    const away = { [users.find((one) => one.pseudonyme === MASTER)!.id]: new Date(Date.now() - 61 * 60_000).toISOString() };
    localStorage.setItem("capture-styler.presence", JSON.stringify({ ...JSON.parse(here), ...away }));
    return () => localStorage.setItem("capture-styler.presence", here);
  };
  return { stage, accounts, characters, told, master, places, kept, put, Page, open, token, spotOf, click, press, place, stands, met, inSight, menu, last, going, end, leaveMaster };
}
