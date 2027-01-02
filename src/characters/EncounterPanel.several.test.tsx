import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { emptySheet } from "../domain/character";
import type { Encounter, EncounterChanges, EncounterPlace, FightLaunch, SharedBattle, TableCharacter, ThrowResult } from "../types";
import type { EncounterGround } from "../map/wild";
import { EncounterPanel } from "./EncounterPanel";

// The encounters of a table, one for each character (V0, step 8; migration 0030): a tab each, who meets what, and the fight that brings them together.

const SLOW = { timeout: 5_000 };

function encounter(overrides: Partial<Encounter> = {}): Encounter {
  return {
    id: "e1", tableId: "t1", zone: "V1", place: "herbes", period: "jour", season: "", formId: "U1", level: 4, sex: "f",
    shiny: false, types: ["Glace"], restricted: false, status: null, turns: 0, attacked: false, awaiting: false,
    rerollRequest: null, throws: 0, lastThrow: null, state: "active", capturedBy: null, capturedByName: null, hpPercent: 100,
    createdAt: "", endedAt: null, metBy: "iris", metByName: "Iris", fed: false, capstick: null, carries: null, ...overrides,
  };
}
/** Iris met a Bulbizarre; Noé, a Carapuce. */
const HERS = encounter();
const HIS = encounter({ id: "e2", formId: "U7", metBy: "noe", metByName: "Noé" });

const sheetOf = (name: string) => ({ ...emptySheet("t1"), name });
const one = (id: string, name: string, overrides: object = {}) => ({
  id, userId: id === "iris" ? "me" : "other", ownerName: "", npc: false, draft: false, sheet: sheetOf(name), ptdr: 0,
  expertise: "confirme", nuzlocke: false, title: null, tableIds: ["t1"], activeIn: ["t1"], pokemon: [], createdAt: "", updatedAt: "",
  items: [{ item: "Poké Ball", quantity: 3 }, { item: "Baie Nanab", quantity: 2 }], full: true, active: true, ...overrides,
}) as unknown as TableCharacter;
const CHARACTERS = [one("iris", "Iris"), one("noe", "Noé"), one("garde", "Garde", { npc: true, active: false })];
const battle = (overrides: Partial<SharedBattle>) => ({ id: "b1", tableId: "t1", encounterId: null, encounterIds: [], characters: [], ended: false, ...overrides }) as SharedBattle;

function fakeAdapter(...initial: Encounter[]) {
  const state = { list: initial, next: 2 };
  const begin = (characterId: string | null, place: EncounterPlace) => {
    const begun = encounter({ id: `e${state.next += 1}`, place, metBy: characterId, metByName: CHARACTERS.flatMap((who) => (who.id === characterId && who.full ? [who.sheet.name] : []))[0] ?? null });
    state.list = [...state.list.filter(({ metBy }) => metBy !== characterId), begun];
    return begun;
  };
  const changed = (id: string, changes: Partial<Encounter>) => {
    state.list = state.list.map((was) => (was.id === id ? { ...was, ...changes } : was));
    return state.list.find((now) => now.id === id)!;
  };
  return {
    state,
    listEncounters: vi.fn(async () => state.list),
    startEncounter: vi.fn(async (_table: string, _zone: string, place: EncounterPlace, _type?: string | null, characterId?: string) => begin(characterId ?? null, place)),
    updateEncounter: vi.fn(async (id: string, changes: EncounterChanges) => changed(id, changes as Partial<Encounter>)),
    encounterAction: vi.fn(async (id: string) => changed(id, { state: "ended" })),
    feedPokemon: vi.fn(async (_table: string, _character: string, id: string) => { changed(id, { fed: true }); }),
    throwBall: vi.fn(async (id: string, characterId: string, ball: string): Promise<ThrowResult> => ({
      outcome: "requested", message: "Prête.", encounter: changed(id, { throwRequests: [{ characterId, characterName: "Iris", ball, at: "" }] }),
    })),
  };
}

type Given = Partial<Parameters<typeof EncounterPanel>[0]>;
const NOWHERE: ReadonlyMap<string, EncounterGround> = new Map();

function panel(adapter: ReturnType<typeof fakeAdapter>, given: Given = {}) {
  return <EncounterPanel adapter={adapter as unknown as GameAdapter} tableId="t1" master={false} userId="me" characters={CHARACTERS} grounds={NOWHERE} onThrown={() => undefined} {...given} />;
}
const tabs = () => within(screen.getByRole("tablist", { name: "Rencontres de la table" })).getAllByRole("tab");
const names = () => tabs().map((tab) => tab.textContent);
const shownTab = () => tabs().find((tab) => tab.getAttribute("aria-selected") === "true")?.textContent;
const wild = () => screen.getByRole("heading", { level: 3 }).textContent!.trim();
const fightForm = async () => within(await screen.findByRole("form", { name: "Combat contre ce Pokémon" }, SLOW));

describe("the encounters of a table, one for each character", () => {
  beforeAll(async () => { await loadItems(); });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("gives each one its tab: that of the player first, the finished ones last, and a bell where the game master is awaited", async () => {
    const adapter = fakeAdapter(HIS, HERS);
    const told = vi.fn();
    const view = render(panel(adapter, { onEncounters: told }));
    await waitFor(() => expect(names()).toEqual(["Bulbizarre · Iris", "Carapuce · Noé"]), SLOW);
    await waitFor(() => expect(told).toHaveBeenLastCalledWith([HIS, HERS]), SLOW);
    expect(wild()).toContain("Bulbizarre sauvage");
    fireEvent.click(tabs()[1]);
    expect(wild()).toContain("Carapuce sauvage");
    expect(shownTab()).toBe("Carapuce · Noé");

    // Hers is over: the other one comes before. A Ball ready tells nothing to a player.
    adapter.state.list = [{ ...HIS, throwRequests: [{ characterId: "noe", characterName: "Noé", ball: "Poké Ball", at: "" }] }, { ...HERS, state: "ended" }];
    view.rerender(panel(adapter, { onEncounters: told, version: 1 }));
    await waitFor(() => expect(names()).toEqual(["Carapuce · Noé", "Bulbizarre · Iris (finie)"]), SLOW);
    view.unmount();
    render(panel(adapter, { master: true }));
    await waitFor(() => expect(names()).toEqual(["Carapuce · Noé 🔔", "Bulbizarre · Iris (finie)"]), SLOW);
    // The bell goes with what it waited for.
    for (const waits of [{ awaiting: true }, { rerollRequest: "noe" }]) {
      cleanup();
      adapter.state.list = [{ ...HIS, ...waits }, HERS];
      render(panel(adapter, { master: true }));
      await waitFor(() => expect(names()).toEqual(["Carapuce · Noé 🔔", "Bulbizarre · Iris"]), SLOW);
    }
  });

  it("opens the one the character of the player has just begun, and the one asked from the map", async () => {
    const adapter = fakeAdapter(HIS);
    const view = render(panel(adapter));
    await waitFor(() => expect(wild()).toContain("Carapuce sauvage"), SLOW);
    fireEvent.click(await screen.findByRole("heading", { level: 3 }));
    adapter.state.list = [HIS, HERS];
    view.rerender(panel(adapter, { version: 1 }));
    await waitFor(() => expect(shownTab()).toBe("Bulbizarre · Iris"), SLOW);
    view.rerender(panel(adapter, { version: 1, ask: { id: "e2", n: 1 } }));
    expect(shownTab()).toBe("Carapuce · Noé");
    // Asked once: the user may go elsewhere since, until another one is asked.
    fireEvent.click(tabs()[0]);
    view.rerender(panel(adapter, { version: 2, ask: { id: "e2", n: 1 } }));
    expect(shownTab()).toBe("Bulbizarre · Iris");
    view.rerender(panel(adapter, { version: 2, ask: { id: "e2", n: 2 } }));
    expect(shownTab()).toBe("Carapuce · Noé");
    view.unmount();

    // A game master stays on theirs when another one begins.
    adapter.state.list = [HIS];
    const master = render(panel(adapter, { master: true }));
    await waitFor(() => expect(wild()).toContain("Carapuce sauvage"), SLOW);
    adapter.state.list = [HIS, HERS];
    fireEvent.click(screen.getByRole("heading", { level: 3 }));
    master.rerender(panel(adapter, { master: true, version: 1 }));
    await waitFor(() => expect(names()).toHaveLength(2), SLOW);
    expect(shownTab()).toBe("Carapuce · Noé");
  });

  it("gives each player their own in the tall grass, one character elsewhere, or a single one for the table", async () => {
    const adapter = fakeAdapter();
    render(panel(adapter, { master: true }));
    const form = within(await screen.findByRole("form", { name: "Lancer une rencontre" }, SLOW));
    const who = form.getByRole("combobox", { name: "Qui rencontre" });
    expect(within(who).getAllByRole("option").map((option) => option.textContent)).toEqual(["👥 Chacun la sienne", "Iris", "Noé", "Garde (PNJ)", "👥 Une pour toute la table"]);
    expect(who).toHaveDisplayValue("👥 Chacun la sienne");
    fireEvent.change(form.getByRole("combobox", { name: "Lieu" }), { target: { value: "eau" } });
    expect(who).toHaveDisplayValue("Iris");
    fireEvent.change(form.getByRole("combobox", { name: "Lieu" }), { target: { value: "herbes" } });
    expect(who).toHaveDisplayValue("👥 Chacun la sienne");
    fireEvent.click(form.getByRole("button", { name: "🌿 Lancer une rencontre" }));
    await waitFor(() => expect(names()).toEqual(["Bulbizarre · Iris", "Bulbizarre · Noé"]), SLOW);
    expect(adapter.startEncounter.mock.calls).toEqual([["t1", "V1", "herbes", null, "iris"], ["t1", "V1", "herbes", null, "noe"]]);
    expect(shownTab()).toBe("Bulbizarre · Iris");

    // Only the NPC has none: another one is for them, unless it is for everyone.
    const other = within(screen.getByText("🌿 Lancer une autre rencontre").closest("details")!);
    const choice = other.getByRole("combobox", { name: "Qui rencontre" });
    expect(within(choice).getAllByRole("option").map((option) => option.textContent)).toEqual(["Garde (PNJ)", "👥 Une pour toute la table"]);
    fireEvent.change(choice, { target: { value: "table" } });
    fireEvent.click(other.getByRole("button", { name: "🌿 Lancer une rencontre" }));
    await waitFor(() => expect(names()).toEqual(["Bulbizarre · Iris", "Bulbizarre · Noé", "Bulbizarre"]), SLOW);
    expect(adapter.startEncounter).toHaveBeenLastCalledWith("t1", "V1", "herbes");
    expect(shownTab()).toBe("Bulbizarre");
    // There is one at a time for the whole table: another one takes its place.
    expect(within(choice).getAllByRole("option").map((option) => option.textContent)).toEqual(["Garde (PNJ)", "👥 Une pour toute la table (remplace celle en cours)"]);
  });

  it("leaves out of it who fights, who camps, and seeks a type only for who has the Capstick and the badge", async () => {
    const adapter = fakeAdapter();
    const characters = [one("iris", "Iris", { capstick: 1, badges: ["Piment"] }), one("noe", "Noé"), one("zoe", "Zoé", { restingIn: ["t1"] }), one("leo", "Léo")];
    render(panel(adapter, { master: true, characters, battles: [battle({ characters: ["leo"] })] }));
    const form = within(await screen.findByRole("form", { name: "Lancer une rencontre" }, SLOW));
    const who = form.getByRole("combobox", { name: "Qui rencontre" });
    // Who camps meets a Pokémon when the game master says so.
    expect(within(who).getAllByRole("option").map((option) => option.textContent)).toEqual(["👥 Chacun la sienne", "Iris", "Noé", "Zoé", "👥 Une pour toute la table"]);
    const types = form.getByRole("combobox", { name: "Type cherché au Capstick" });
    const type = within(types).getAllByRole("option")[1] as HTMLOptionElement;
    fireEvent.change(types, { target: { value: type.value } });
    fireEvent.click(form.getByRole("button", { name: "🌿 Lancer une rencontre" }));
    await waitFor(() => expect(adapter.startEncounter.mock.calls).toEqual([["t1", "V1", "herbes", type.value, "iris"], ["t1", "V1", "herbes", null, "noe"]]), SLOW);
  });

  it("brings together in the fight those of the same tall grass, and who stands beside them", async () => {
    const onFight = vi.fn<(launch: Omit<FightLaunch, "tableId">) => void>();
    const same: ReadonlyMap<string, EncounterGround> = new Map([["e1", { section: "herbes 1", with: ["garde"] }], ["e2", { section: "herbes 1", with: [] }]]);
    render(panel(fakeAdapter(HERS, HIS), { master: true, onFight, grounds: same }));
    const form = await fightForm();
    const others = within(form.getByRole("group", { name: "Autres Pokémon du combat" }));
    expect(others.getByRole("checkbox", { name: "Carapuce (Noé)" })).toBeChecked();
    for (const name of ["Iris", "Noé", "Garde (PNJ)"]) expect(form.getByRole("checkbox", { name })).toBeChecked();
    fireEvent.click(form.getByRole("button", { name: "⚔️ Lancer le combat contre 2 Pokémon" }));
    // Without his, he goes on with it elsewhere.
    fireEvent.click(others.getByRole("checkbox", { name: "Carapuce (Noé)" }));
    expect(form.getByRole("checkbox", { name: "Noé (🌿 autre rencontre)" })).not.toBeChecked();
    fireEvent.click(form.getByRole("button", { name: "⚔️ Lancer le combat" }));
    expect(onFight.mock.calls).toEqual([[{ characters: ["iris", "noe", "garde"], encounters: ["e1", "e2"] }], [{ characters: ["iris", "garde"], encounters: ["e1"] }]]);
    cleanup();

    // In two places, each one has its own fight, unless the game master brings them together.
    const apart: ReadonlyMap<string, EncounterGround> = new Map([["e1", { section: "herbes 1", with: [] }], ["e2", { section: "visibles", with: [] }]]);
    render(panel(fakeAdapter(HERS, HIS), { master: true, onFight, grounds: apart }));
    const second = await fightForm();
    expect(second.getByRole("checkbox", { name: "Carapuce (Noé)" })).not.toBeChecked();
    expect(second.getByRole("checkbox", { name: "Iris" })).toBeChecked();
    expect(second.getByRole("checkbox", { name: "Noé (🌿 autre rencontre)" })).not.toBeChecked();
    expect(second.getByRole("checkbox", { name: "Garde (PNJ)" })).not.toBeChecked();
    fireEvent.click(second.getByRole("checkbox", { name: "Carapuce (Noé)" }));
    expect(second.getByRole("checkbox", { name: "Noé" })).toBeChecked();
    fireEvent.click(second.getByRole("button", { name: "⚔️ Lancer le combat contre 2 Pokémon" }));
    expect(onFight).toHaveBeenLastCalledWith({ characters: ["iris", "noe"], encounters: ["e1", "e2"] });
  });

  it("proposes every player against the Pokémon of the whole table, and nobody who fights already", async () => {
    const onFight = vi.fn<(launch: Omit<FightLaunch, "tableId">) => void>();
    const everyone = encounter({ metBy: null, metByName: null });
    const view = render(panel(fakeAdapter(everyone), { master: true, onFight, battles: [battle({ characters: ["noe"], encounterIds: ["x"] })] }));
    const form = await fightForm();
    expect(form.getByRole("checkbox", { name: "Iris" })).toBeChecked();
    expect(form.getByRole("checkbox", { name: "Noé (⚔️ en combat)" })).toBeDisabled();
    expect(form.getByRole("checkbox", { name: "Noé (⚔️ en combat)" })).not.toBeChecked();
    expect(form.getByRole("checkbox", { name: "Garde (PNJ)" })).not.toBeChecked();
    // His fight is over: he may come.
    view.rerender(panel(fakeAdapter(everyone), { master: true, onFight, battles: [battle({ characters: ["noe"], encounterIds: ["x"], ended: true })] }));
    expect((await fightForm()).getByRole("checkbox", { name: "Noé" })).toBeChecked();
  });

  it("leads to the fight of a Pokémon that is fought, which eats nothing meanwhile", async () => {
    const onFight = vi.fn<(launch: Omit<FightLaunch, "tableId">) => void>();
    const battles = [battle({ characters: ["iris"], encounterIds: ["e1"] })];
    const view = render(panel(fakeAdapter(HERS), { master: true, onFight, battles }));
    expect(await screen.findByText("⚔️ Ce Pokémon est en combat.", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Combat contre ce Pokémon" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Baie Nanab/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "⚔️ Mener le combat" }));
    expect(onFight).toHaveBeenCalledWith({ characters: [], encounters: ["e1"] });
    view.unmount();
    render(panel(fakeAdapter(HERS), { battles }));
    expect(await screen.findByText("⚔️ Ce Pokémon est en combat.", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "⚔️ Mener le combat" })).toBeNull();
    expect(screen.queryByText(/Pour l'affronter/)).toBeNull();
  });

  it("offers nothing in place of an encounter that is fought", async () => {
    const everyone = encounter({ id: "e9", metBy: null, metByName: null, rerollRequest: "Noé" });
    const all = CHARACTERS.map(({ id }) => id);
    const start = () => screen.queryByText("🌿 Lancer une autre rencontre");
    const choose = () => screen.queryByText("❗ Choisir le Pokémon rencontré");
    const adapter = fakeAdapter(everyone);
    const view = render(panel(adapter, { master: true, battles: [battle({ characters: all, encounterIds: ["e9"] })] }));
    expect(await screen.findByText("⚔️ Ce Pokémon est en combat.", {}, SLOW)).toBeInTheDocument();
    expect([start(), choose()]).toEqual([null, null]);
    for (const name of ["🔄 Autre rencontre", "Accorder"]) expect(screen.queryByRole("button", { name })).toBeNull();
    for (const name of ["Refuser", "Terminer la rencontre"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    // Who is out of the fight may meet something, but not in place of that of the table.
    view.rerender(panel(adapter, { master: true, battles: [battle({ characters: ["noe", "garde"], encounterIds: ["e9"] })] }));
    const who = within(start()!.closest("details")!).getByRole("combobox", { name: "Qui rencontre" });
    expect(within(who).getAllByRole("option").map((option) => option.textContent)).toEqual(["Iris"]);
    expect(choose()).toBeInTheDocument();
    // The fight is over: everything comes back.
    view.rerender(panel(adapter, { master: true, battles: [battle({ characters: all, encounterIds: ["e9"], ended: true })] }));
    for (const name of ["🔄 Autre rencontre", "Accorder"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
    view.unmount();

    // Noé fights the Pokémon Iris met: she keeps it, and a player asks for no other one meanwhile.
    const battles = [battle({ characters: ["noe"], encounterIds: ["e1"] })];
    const master = render(panel(fakeAdapter(HERS), { master: true, battles }));
    fireEvent.click(await screen.findByText("❗ Choisir le Pokémon rencontré", {}, SLOW));
    const trainer = await screen.findByRole("combobox", { name: "Dresseur" }, SLOW);
    expect(within(trainer).getAllByRole("option").map((option) => option.textContent)).toEqual(["Garde (PNJ)"]);
    master.unmount();
    const player = render(panel(fakeAdapter(HERS), { battles }));
    await screen.findByText("⚔️ Ce Pokémon est en combat.", {}, SLOW);
    expect(screen.queryByRole("button", { name: "Demander une autre rencontre" })).toBeNull();
    player.rerender(panel(fakeAdapter(HERS)));
    expect(await screen.findByRole("button", { name: "Demander une autre rencontre" }, SLOW)).toBeInTheDocument();
  });

  it("offers a game master another draw when the same Pokémon came out twice of the tall grass", async () => {
    const hint = "Ce Pokémon est déjà sorti pour un autre personnage : vous pouvez en tirer un autre.";
    const double = { ...HIS, formId: "U1" };
    const view = render(panel(fakeAdapter(HERS, double), { master: true }));
    await screen.findByRole("group", { name: "Commandes du meneur" }, SLOW);
    expect(within(screen.getByRole("group", { name: "Commandes du meneur" })).getByText(hint)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "🔄 Autre rencontre" })).toHaveClass("primary");
    view.unmount();
    // Neither for a player, nor elsewhere, nor once the other one is over.
    for (const [list, master] of [[[HERS, double], false], [[HERS, { ...double, place: "eau" as const }], true], [[HERS, { ...double, state: "fled" as const }], true], [[HERS, HIS], true]] as const) {
      render(panel(fakeAdapter(...list), { master }));
      await screen.findByRole("heading", { level: 3 }, SLOW);
      expect(screen.queryByText(hint)).toBeNull();
      cleanup();
    }
  });

  it("gives a Baie Nanab of the bag, once, and tells what helps to catch it", async () => {
    const adapter = fakeAdapter(HERS);
    const onThrown = vi.fn();
    render(panel(adapter, { onThrown }));
    fireEvent.click(await screen.findByRole("button", { name: "🍌 Lui donner une Baie Nanab (2)" }, SLOW));
    await waitFor(() => expect(adapter.feedPokemon).toHaveBeenCalledWith("t1", "iris", "e1"), SLOW);
    expect(await screen.findByText("🍌 A mangé une Baie Nanab : +15 à la capture", {}, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Lui donner/ })).toBeNull();
    expect(onThrown).toHaveBeenCalledTimes(1);
    cleanup();

    render(panel(fakeAdapter({ ...HERS, fed: true, capstick: 2, carries: "Baie Oran" })));
    expect(await screen.findByText("🌀 Capstické : +10 à la capture", {}, SLOW)).toBeInTheDocument();
    expect(screen.getByText("🎒 Il passait pour « Baie Oran » : battu ou capturé, il le laisse.")).toBeInTheDocument();
    cleanup();
    // To Sapereau, it is the price of a trade; and nothing to give in an empty bag.
    const empty: Array<[Encounter, TableCharacter[]]> = [[{ ...HERS, formId: "U659" }, CHARACTERS], [HERS, [one("iris", "Iris", { items: [] })]]];
    for (const [shown, characters] of empty) {
      render(panel(fakeAdapter(shown), { characters }));
      await screen.findByRole("heading", { level: 3 }, SLOW);
      expect(screen.queryByRole("button", { name: /Lui donner/ })).toBeNull();
      cleanup();
    }
  });

  it("reads them again once a Ball is ready: that for another Pokémon is back in the bag", async () => {
    const adapter = fakeAdapter({ ...HERS, throwRequests: [{ characterId: "iris", characterName: "Iris", ball: "Poké Ball", at: "" }] }, HIS);
    render(panel(adapter));
    await waitFor(() => expect(shownTab()).toBe("Bulbizarre · Iris"), SLOW);
    fireEvent.click(tabs()[1]);
    adapter.throwBall.mockImplementationOnce(async (id, characterId, ball) => {
      adapter.state.list = adapter.state.list.map((was) => ({ ...was, throwRequests: was.id === id ? [{ characterId, characterName: "Iris", ball, at: "" }] : [] }));
      return { outcome: "requested", message: "Prête.", encounter: adapter.state.list[1] };
    });
    const reads = adapter.listEncounters.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Lancer" }));
    await waitFor(() => expect(adapter.listEncounters.mock.calls.length).toBeGreaterThan(reads), SLOW);
    expect(await screen.findByRole("group", { name: "Balls prêtes" }, SLOW)).toHaveTextContent("Iris : Poké Ball");
    fireEvent.click(tabs()[0]);
    await waitFor(() => expect(screen.queryByRole("group", { name: "Balls prêtes" })).toBeNull(), SLOW);
  });

  it("keeps one for the whole table with the base of before", async () => {
    const { fed: _fed, capstick: _capstick, carries: _carries, ...before } = HERS;
    const adapter = fakeAdapter(before);
    const view = render(panel(adapter, { master: true, grounds: null }));
    await screen.findByRole("group", { name: "Commandes du meneur" }, SLOW);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByText("🌿 Lancer une autre rencontre")).toBeNull();
    expect(screen.queryByRole("button", { name: /Lui donner/ })).toBeNull();
    expect(screen.getByText("❗ Remplacer par un Pokémon choisi")).toBeInTheDocument();
    // It is over: another one may begin, for the table.
    adapter.state.list = [{ ...before, state: "ended" }];
    view.rerender(panel(adapter, { master: true, grounds: null, version: 1 }));
    const form = within(await screen.findByRole("form", { name: "Lancer une rencontre" }, SLOW));
    expect(form.queryByRole("combobox", { name: "Qui rencontre" })).toBeNull();
    fireEvent.click(form.getByRole("button", { name: "🌿 Lancer une rencontre" }));
    await act(async () => undefined);
    await waitFor(() => expect(adapter.startEncounter).toHaveBeenCalledWith("t1", "V1", "herbes"), SLOW);
  });
});
