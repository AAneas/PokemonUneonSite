import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MAP_ZONES, ZONE_MAP } from "../components/RegionMap";
import { localAccounts, tableOf, withoutDrops, type TestAccount } from "../data/localTesting";
import { siteMap } from "../data/maps";
import { openingOf } from "../domain/map/zoneMap";
import type { Character, Table, TableCharacter } from "../types";
import MapApp from "./MapApp";

// The map of the Smartphone (V0, step 7), on the local adapter: the zone with its places, the region with its names, who is where, and
// what the menu of a zone offers to a player and to a game master.

const SLOW = { timeout: 8000 };
const MASTER = "Meneuse";
const IRIS = "Joueur d'Iris";
const NOE = "Joueur de Noé";

describe("the map of the Smartphone", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let characters: Record<string, Character>;
  let guard: Character;
  const entered = vi.fn();
  const pokedex = vi.fn();

  beforeAll(async () => {
    localStorage.clear();
    await withoutDrops();
    accounts = await localAccounts(MASTER, IRIS, NOE);
    ({ tableId, characters } = await tableOf(accounts, MASTER, { [IRIS]: { name: "Iris", pokemonId: "U1" }, [NOE]: { name: "Noé", pokemonId: "U7" } }));
    guard = await master().createCharacter({ npc: true, tableId });
    await master().saveCharacter(guard.id, { ...guard.sheet, tables: [tableId], name: "Garde", starter: { pokemonId: "U4", nickname: "", sex: "f", shiny: false } } as Character["sheet"]);
    guard = await master().completeCharacter(guard.id, { 5: ["Charge"] });
  });
  afterEach(() => { cleanup(); entered.mockReset(); pokedex.mockReset(); });
  afterAll(() => localStorage.clear());

  const master = () => accounts[MASTER].adapter;
  function Screen({ who }: { who: string }) {
    const { adapter, user } = accounts[who];
    const [table, setTable] = useState<Table | null>(null);
    const [list, setList] = useState<TableCharacter[] | null>(null);
    const read = useCallback(async () => {
      setTable((await adapter.listTables(user.id)).tables[0]);
      setList(await adapter.listTableCharacters(tableId));
    }, [adapter, user.id]);
    useEffect(() => { void read(); }, [read]);
    return table && list && <MapApp places={{ adapter, table, master: who === MASTER, userId: user.id, characters: list, version: 0, enter: entered, changed: read }} pokedex={pokedex} />;
  }
  const open = async (who: string) => {
    render(<Screen who={who} />);
    await screen.findByRole("tab", { name: "🏘️ Zone" }, SLOW);
  };
  const region = async () => {
    fireEvent.click(screen.getByRole("tab", { name: "🌍 Région" }));
    return screen.findByRole("group", { name: "Carte de la région" });
  };
  const button = (name: string | RegExp) => screen.getByRole("button", { name });
  const frames = () => [...document.querySelectorAll<HTMLElement>("button.region-map-zone")];
  const known = () => frames().filter((one) => !one.dataset.unknown).map((one) => one.textContent).sort();
  /** The zones whose frame and name show without the pointer. */
  const shown = () => frames().filter((one) => !one.dataset.quiet).map((one) => one.textContent).sort();
  const logos = () => screen.getAllByRole("img").filter((one) => one.classList.contains("phone-logo")).map((one) => one.getAttribute("aria-label"));
  const zoneOf = (id: string) => MAP_ZONES.find((one) => one.id === id)!.name;
  const menu = (id: string) => within(screen.getByRole("group", { name: zoneOf(id) }));

  it("shows the whole zone with its places: a shop opens, a house tells its note, a way out leads to the region", async () => {
    await open(IRIS);
    const { places } = siteMap("V1");
    for (const place of places) expect(screen.getAllByRole("button", { name: place.name }).length, place.name).toBeGreaterThan(0);
    expect(logos().sort()).toEqual(["Iris", "Noé"]);
    expect(screen.queryByRole("checkbox", { name: "Déjà visitée" })).toBeNull();
    fireEvent.click(button("Marché"));
    expect(entered).toHaveBeenLastCalledWith({ kind: "shop", shop: "Marché" });
    fireEvent.click(button("Centre Pokémon"));
    expect(entered).toHaveBeenLastCalledWith({ kind: "center" });
    const told = places.find((one) => one.note && !openingOf(one))!;
    fireEvent.click(button(told.name));
    expect(screen.getByRole("status")).toHaveTextContent(told.note!);
    const exit = places.find((one) => openingOf(one)?.kind === "exit")!;
    fireEvent.click(button(exit.name));
    const to = openingOf(exit) as { zone: string };
    expect(screen.getByRole("tab", { name: "🌍 Région" })).toHaveAttribute("aria-selected", "true");
    expect(menu(to.zone).getByText("La table n'y est pas encore allée.")).toBeInTheDocument();
  });

  it("frames every zone of the region for a player, who reads the Pokémon of those the table went to", async () => {
    await open(IRIS);
    const map = await region();
    const framed = MAP_ZONES.filter(({ id }) => ZONE_MAP.zones[id]);
    expect(frames().map((one) => one.textContent).sort()).toEqual(framed.map((one) => one.name).sort());
    expect(framed).toHaveLength(21);
    expect(known()).toEqual([zoneOf("V1")]);
    // The others wait for the pointer, or for their menu.
    expect(shown()).toEqual([zoneOf("V1")]);
    fireEvent.click(button(zoneOf("V1")));
    expect(menu("V1").getByText("📍 La table est ici.")).toBeInTheDocument();
    fireEvent.click(menu("V1").getByRole("button", { name: "📕 Pokémon de la zone" }));
    expect(pokedex).toHaveBeenCalledWith({ zone: "Bourg Saint Fines-Herbes" });
    fireEvent.click(button(zoneOf("V8")));
    expect(menu("V8").getByText("La table n'y est pas encore allée.")).toBeInTheDocument();
    expect(shown()).toEqual(["V1", "V8"].map(zoneOf).sort());
    expect(menu("V8").getAllByRole("button").map((one) => one.textContent)).toEqual(["✕"]);
    // Échap closes the menu alone; so does a click elsewhere on the map.
    fireEvent.keyDown(menu("V8").getByRole("button"), { key: "Escape" });
    expect(screen.queryByRole("group", { name: zoneOf("V8") })).toBeNull();
    fireEvent.click(button(zoneOf("V8")));
    fireEvent.click(map.querySelector("img")!);
    expect(screen.queryByRole("group", { name: zoneOf("V8") })).toBeNull();
    // A zone kept out of the map stays unknown to the players.
    expect(screen.queryByText(new RegExp(zoneOf("D2")))).toBeNull();
  });

  it("lets a game master lead the table to a zone, and say which ones it already went to", async () => {
    await open(MASTER);
    await region();
    expect(screen.getByText("Hors de la carte :").parentElement).toHaveTextContent(new RegExp(["D2", "S", "MD"].map(zoneOf).join(".*")));
    fireEvent.click(button(zoneOf("V2")));
    expect(menu("V2").getByRole("button", { name: "📕 Pokémon de la zone" })).toBeInTheDocument();
    fireEvent.click(menu("V2").getByRole("checkbox", { name: "Déjà visitée" }));
    await waitFor(() => expect(menu("V2").getByRole("checkbox", { name: "Déjà visitée" })).toBeChecked(), SLOW);
    expect((await master().tableMap(tableId)).visited).toEqual(["V1", "V2"]);
    fireEvent.click(button(zoneOf("R1")));
    fireEvent.click(menu("R1").getByRole("button", { name: "👥 Y mener la table" }));
    await waitFor(() => expect(menu("R1").getByText("📍 La table est ici.")).toBeInTheDocument(), SLOW);
    expect((await master().tableMap(tableId)).zone).toBe("R1");
    await waitFor(() => expect(known()).toEqual(["V1", "V2", "R1"].map(zoneOf).sort()), SLOW);
    // Everyone follows: their logos are in the frame of the zone.
    const [left, top, width, height] = ZONE_MAP.zones.R1;
    await waitFor(() => {
      for (const name of ["Iris", "Noé"]) {
        const { style } = screen.getByRole("img", { name });
        const spot = { x: (parseFloat(style.left) / 100) * ZONE_MAP.width, y: (parseFloat(style.top) / 100) * ZONE_MAP.height };
        expect(spot.x >= left && spot.x <= left + width && spot.y >= top && spot.y <= top + height, name).toBe(true);
      }
    }, SLOW);
    fireEvent.click(button(new RegExp(zoneOf("D2"))));
    expect(menu("D2").getByRole("button", { name: "👥 Y mener la table" })).toBeInTheDocument();
  });

  it("shows the NPCs once their box is ticked, even in a zone the table left", async () => {
    await master().moveOnMap(tableId, "R1", [{ characterId: guard.id, x: 9, y: 9 }]);
    await master().setTableZone(tableId, "V2");
    await open(IRIS);
    await screen.findByRole("heading", { name: /Coin Plante-au-feu/ }, SLOW);
    await region();
    expect(logos().sort()).toEqual(["Iris", "Noé"]);
    expect(shown()).toEqual([zoneOf("V2")]);
    fireEvent.click(screen.getByRole("checkbox", { name: "PNJ" }));
    expect(logos().sort()).toEqual(["Garde", "Iris", "Noé"]);
    expect(shown()).toEqual(["R1", "V2"].map(zoneOf).sort());
    fireEvent.click(screen.getByRole("tab", { name: "🏘️ Zone" }));
    expect(logos().sort()).toEqual(["Iris", "Noé"]);
    expect(characters.Iris.id).not.toBe(guard.id);
  });
});
