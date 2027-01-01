import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { TestPointerEvent } from "../components/pointerTesting";
import { localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { siteMap } from "../data/maps";
import { toTiled } from "../domain/map/tiled";
import { PLACE_NAME_MAX, readZoneMap, type ZoneMap } from "../domain/map/zoneMap";
import { saveFile } from "../saveFile";
import type { MapSpot } from "../types";
import MapEditor from "./MapEditor";

// The editor of the map of a zone (V0, step 7; DOCUMENT_CODAGE.md, S18), on the local adapter: what is drawn, the places, the
// arrivals, the size, what is taken back, saved, refused because another game master saved first, and the files of Tiled.

vi.mock("../saveFile", () => ({ saveFile: vi.fn() }));
const SLOW = { timeout: 8000 };
const SIDE = 32;

describe("the editor of the map of a zone", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  const saved = vi.fn();
  const closed = vi.fn();

  beforeAll(async () => {
    localStorage.clear();
    accounts = await localAccounts("Meneuse", "Autre meneur");
    ({ tableId } = await tableOf(accounts, "Meneuse", {}));
  });
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const stage = this.classList.contains("terrain-ground") ? this.closest<HTMLElement>(".terrain-stage") : null;
      const [width, height] = ["--w", "--h"].map((side) => Number(stage?.style.getPropertyValue(side) ?? 0) * SIDE);
      return { left: 0, top: 0, width, height } as DOMRect;
    });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.mocked(saveFile).mockReset(); saved.mockReset(); closed.mockReset(); });
  afterAll(() => localStorage.clear());

  const master = () => accounts.Meneuse.adapter;
  const open = async (zone = "V1") => {
    const { version, map } = await master().zoneMap(tableId, zone);
    render(<MapEditor adapter={master()} tableId={tableId} zone={zone} map={map === null ? siteMap(zone) : readZoneMap(map)} version={version} onSaved={saved} onClose={closed} />);
  };
  const ground = () => document.querySelector(".terrain-ground")!;
  const at = ({ x, y }: MapSpot) => ({ clientX: (x + 0.5) * SIDE, clientY: (y + 0.5) * SIDE, button: 0, pointerId: 1 });
  /** The pointer goes down on the first spot, over the others, then up. */
  const draw = (first: MapSpot, ...others: MapSpot[]) => {
    fireEvent.pointerDown(ground(), at(first));
    for (const spot of others) fireEvent.pointerMove(ground(), at(spot));
    fireEvent.pointerUp(ground(), at(others.at(-1) ?? first));
  };
  const tool = (name: string) => fireEvent.click(within(screen.getByRole("group", { name: "Outils" })).getByRole("button", { name }));
  const button = (name: string | RegExp) => screen.getByRole("button", { name });
  const save = async () => {
    fireEvent.click(button("💾 Enregistrer pour cette table"));
    await screen.findByText("Carte enregistrée pour cette table.", {}, SLOW);
    return saved.mock.lastCall![1] as ZoneMap;
  };
  const places = () => [...document.querySelectorAll(".map-place")].map((one) => one.textContent);

  it("draws with the brush, a rectangle and the bucket, takes each back, and saves for the table", async () => {
    await open();
    expect(button("💾 Enregistrer pour cette table")).toBeDisabled();
    // With the hand, nothing is drawn.
    draw({ x: 3, y: 9 }, { x: 6, y: 9 });
    expect(button("Annuler")).toBeDisabled();
    tool("Pinceau");
    fireEvent.click(button("Eau"));
    draw({ x: 3, y: 9 }, { x: 6, y: 9 });
    tool("Rectangle");
    fireEvent.click(button("Sable"));
    draw({ x: 4, y: 11 }, { x: 5, y: 12 });
    tool("Remplir");
    fireEvent.click(button("Neige"));
    const grass = { x: 14, y: 15 };
    expect(siteMap("V1").rows[grass.y][grass.x]).toBe(".");
    draw(grass);
    // The whole meadow: taken back at once.
    fireEvent.click(button("Annuler"));
    fireEvent.click(button("Annuler"));
    fireEvent.keyDown(ground(), { key: "y", ctrlKey: true });
    const map = await save();
    expect(map.rows[9].slice(2, 8)).toBe(".~~~~.");
    expect([map.rows[11].slice(3, 7), map.rows[12].slice(3, 7)]).toEqual([".ss.", ".ss."]);
    expect(map.rows[grass.y][grass.x]).toBe(".");
    expect(await master().zoneMap(tableId, "V1")).toEqual({ zone: "V1", version: 1, map });
    expect(saved).toHaveBeenCalledWith(1, map);
    expect(button("💾 Enregistrer pour cette table")).toBeDisabled();
  });

  it("adds a place, moves it, writes it, and takes another away", async () => {
    await open();
    tool("Lieux");
    const before = places().length;
    fireEvent.click(button("➕ Tente"));
    draw({ x: 10, y: 15 });
    expect(places()).toHaveLength(before + 1);
    fireEvent.change(screen.getByLabelText(/^Nom/), { target: { value: "Cirque" } });
    fireEvent.change(screen.getByLabelText("Emoji"), { target: { value: "🎪" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Spectacle à 20 h.\nEntrée libre." } });
    // Held by its middle, it goes three tiles to the right.
    draw({ x: 10, y: 15 }, { x: 12, y: 15 }, { x: 13, y: 15 });
    fireEvent.change(screen.getByLabelText("Largeur"), { target: { value: "6" } });
    const opens = screen.getByLabelText("Un clic ouvre");
    await waitFor(() => expect(within(opens).getByRole("option", { name: "le magasin « 🏪 Marché »" })).toBeInTheDocument(), SLOW);
    fireEvent.change(opens, { target: { value: "sortie:R1" } });
    fireEvent.change(screen.getByLabelText("Lieu"), { target: { value: String(siteMap("V1").places.findIndex((one) => one.name === "Parc")) } });
    fireEvent.click(button("🗑️ Supprimer ce lieu"));
    const map = await save();
    expect(map.places.at(-1)).toEqual({ x: 12, y: 14, w: 6, h: 3, emoji: "🎪", name: "Cirque", note: "Spectacle à 20 h.\nEntrée libre.", look: "tente", opens: "sortie:R1" });
    expect(map.places.some((one) => one.name === "Parc")).toBe(false);
    // What is written in a field is taken back in one go: the place taken away, its opening, its width, its move, its description…
    for (let times = 0; times < 5; times += 1) fireEvent.click(button("Annuler"));
    expect(places()).toContain("🎪 Cirque");
    expect(places()).toContain("🛝 Parc");
    for (let times = 0; times < 3; times += 1) fireEvent.click(button("Annuler"));
    expect(places()).toHaveLength(before);
  });

  it("refuses to save a place without a name, and shows it", async () => {
    await open("R1");
    tool("Lieux");
    draw({ x: 30, y: 37 });
    fireEvent.change(screen.getByLabelText(/^Nom/), { target: { value: " " } });
    tool("Pinceau");
    fireEvent.click(button("💾 Enregistrer pour cette table"));
    expect(screen.getByRole("alert")).toHaveTextContent(`Un lieu a un nom de ${PLACE_NAME_MAX} caractères au plus`);
    expect(screen.getByLabelText(/^Nom/)).toBeInvalid();
    expect(await master().zoneMap(tableId, "R1")).toMatchObject({ version: 0 });
  });

  it("sets where one comes in, and changes the size of the map", async () => {
    await open("R1");
    tool("Arrivées");
    fireEvent.change(screen.getByLabelText("On vient de"), { target: { value: "V4" } });
    draw({ x: 20, y: 30 });
    fireEvent.click(button("Retirer l'arrivée : 🌲 Forêt Alizé"));
    fireEvent.click(button("Ajouter une ligne en haut"));
    fireEvent.click(button("Retirer une ligne à gauche"));
    const map = await save();
    const site = siteMap("R1");
    expect([map.width, map.height]).toEqual([site.width - 1, site.height + 1]);
    expect(map.arrivals.V4).toEqual({ x: 19, y: 31 });
    expect(map.arrivals.R2).toBeUndefined();
    expect(map.arrivals.V1).toEqual({ x: site.arrivals.V1.x - 1, y: site.arrivals.V1.y + 1 });
  });

  it("goes back to the map of the site, which the table then follows", async () => {
    await open("R1");
    fireEvent.click(button("↺ Carte du site"));
    expect(await save()).toEqual(siteMap("R1"));
    expect(await master().zoneMap(tableId, "R1")).toEqual({ zone: "R1", version: 2, map: null });
    expect(button("↺ Carte du site")).toBeDisabled();
  });

  it("warns when one goes from an exit of a Route to another without any tall grass, never in a town", async () => {
    const warning = () => screen.queryByText(/Sans traverser de hautes herbes/);
    await open("R2");
    expect(warning()).toBeNull();
    cleanup();
    await open("R1");
    tool("Rectangle");
    fireEvent.click(button("Herbe"));
    // The grass around one way out: the others still have theirs.
    draw({ x: 7, y: 5 }, { x: 15, y: 7 });
    expect(warning()).toBeNull();
    draw({ x: 28, y: 19 }, { x: 30, y: 26 });
    await waitFor(() => expect(warning()).toHaveTextContent("on va de « Coin Plante-au-feu » à « Forêt Alizé » : la rencontre obligatoire de la Route s'évite."), SLOW);
    fireEvent.click(button("Annuler"));
    await waitFor(() => expect(warning()).toBeNull(), SLOW);
    cleanup();
    await open("V5");
    expect(warning()).toBeNull();
  });

  it("asks which one stays when another game master saved first", async () => {
    await open("V2");
    const theirs = { ...siteMap("V2"), places: [] };
    await master().saveZoneMap(tableId, "V2", theirs, 0);
    tool("Lieux");
    fireEvent.click(button("➕ Panneau"));
    draw({ x: 10, y: 10 });
    fireEvent.click(button("💾 Enregistrer pour cette table"));
    const alert = await screen.findByText("Un autre meneur a enregistré cette carte pendant que vous la changiez.", {}, SLOW);
    expect(alert).toBeInTheDocument();
    expect(saved).not.toHaveBeenCalled();
    fireEvent.click(button("Prendre la sienne"));
    expect(places()).toEqual([]);
    expect(button("💾 Enregistrer pour cette table")).toBeDisabled();
    // Mine comes back with « Annuler »: it may still be saved over theirs.
    fireEvent.click(button("Annuler"));
    expect(places()).toContain("🪧 Panneau");
    await save();
    expect(await master().zoneMap(tableId, "V2")).toMatchObject({ version: 2 });
  });

  it("writes over theirs when asked to", async () => {
    await open("V3");
    await master().saveZoneMap(tableId, "V3", { ...siteMap("V3"), places: [] }, 0);
    fireEvent.click(button("Retirer une ligne en bas"));
    fireEvent.click(button("💾 Enregistrer pour cette table"));
    fireEvent.click(await screen.findByRole("button", { name: "La remplacer par la mienne" }, SLOW));
    await screen.findByText("Carte enregistrée pour cette table.", {}, SLOW);
    expect(await master().zoneMap(tableId, "V3")).toMatchObject({ version: 2, map: { height: siteMap("V3").height - 1 } });
  });

  it("exports the map to Tiled, and reads one of its files", async () => {
    await open("R2");
    fireEvent.click(button("📤 Exporter vers Tiled"));
    expect(vi.mocked(saveFile)).toHaveBeenCalledExactlyOnceWith({ name: "carte-R2.tmj", type: "application/json", content: JSON.stringify(toTiled(siteMap("R2"))) });
    const input = screen.getByLabelText("Carte à importer");
    const give = (content: string, name = "foret.tmj") => fireEvent.change(input, { target: { files: [new File([content], name)] } });
    give("<map></map>");
    expect(await screen.findByRole("alert", undefined, SLOW)).toHaveTextContent("dans Tiled, exportez-la en JSON");
    give(JSON.stringify(toTiled({ ...siteMap("R2"), places: [siteMap("R2").places[0]] })));
    await screen.findByText(/« foret\.tmj » est lue/, {}, SLOW);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(places()).toHaveLength(1);
    expect((await save()).places).toHaveLength(1);
  });

  it("asks before it closes on what is not saved", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await open("D1");
    fireEvent.click(button("Fermer"));
    expect(closed).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
    tool("Pinceau");
    fireEvent.click(button("Lave"));
    draw({ x: 20, y: 20 });
    fireEvent.click(button("Fermer"));
    expect(confirm).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });
});
