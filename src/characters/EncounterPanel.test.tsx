import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BALL_COLORS } from "../components/BallIcon";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { RpcError } from "../data/rpc";
import { emptySheet } from "../domain/character";
import type { BallThrow, Encounter, EncounterAction, EncounterChanges, FightLaunch, TableCharacter, ThrowResult, ThrowsResolved } from "../types";
import { ENCOUNTER_POLL_MS, EncounterPanel } from "./EncounterPanel";
import { SHAKE_MS, STARS_MS, WILD_BALLS } from "./EncounterView";

// The encounter of a table (migration 0011, slice 1): a game master starts it and says what follows, the players throw
// the Balls of their bag, the Ball shakes, then closes or opens.

function encounter(overrides: Partial<Encounter> = {}): Encounter {
  return {
    id: "e1", tableId: "t1", zone: "V1", place: "herbes", period: "jour", season: "", formId: "U1", level: 4, sex: "f",
    shiny: false, types: ["Glace"], restricted: false, status: null, turns: 0, attacked: false, awaiting: false,
    rerollRequest: null, throws: 0, lastThrow: null, state: "active", capturedBy: null, capturedByName: null, hpPercent: 100,
    createdAt: "", endedAt: null, ...overrides,
  };
}

function thrown(overrides: Partial<BallThrow> = {}): BallThrow {
  return { n: 1, ball: "Poké Ball", outcome: "failed", shakes: 2, characterId: "iris", characterName: "Iris", destination: null, at: "", ...overrides };
}

/** The encounter once the Ball of Iris (or another) has closed on the Pokémon « p9 ». */
function captured(by: Partial<BallThrow> = {}): Encounter {
  const ball = thrown({ outcome: "captured", shakes: 3, destination: "team", ...by });
  return encounter({ state: "captured", capturedBy: ball.characterId, capturedByName: ball.characterName, throws: 1, lastThrow: ball, turnThrows: [ball], capturedPokemonId: "p9" });
}

/** The characters of the table: Iris of the user, active, and Zoé of another player. */
const CHARACTERS = [
  {
    id: "iris", userId: "me", ownerName: "Moi", npc: false, draft: false, sheet: { ...emptySheet("t1"), name: "Iris" }, ptdr: 0,
    expertise: "confirme", nuzlocke: false, title: null, tableIds: ["t1"], activeIn: ["t1"], pokemon: [], createdAt: "", updatedAt: "",
    items: [{ item: "Poké Ball", quantity: 3 }, { item: "Potion", quantity: 1 }, { item: "Snatch Ball", quantity: 1 }], full: true, active: true,
  },
  { id: "zoe", userId: "other", ownerName: "Sam", npc: false, draft: false, title: null, name: "Zoé", gender: "f", illustration: "", items: [], full: false, active: true },
] as TableCharacter[];

function fakeAdapter(initial: Encounter | null) {
  const state = { current: initial };
  return {
    state,
    listEncounters: vi.fn(async () => (state.current ? [state.current] : [])),
    startEncounter: vi.fn(async (): Promise<Encounter> => (state.current = encounter())),
    updateEncounter: vi.fn(async (_id: string, changes: EncounterChanges): Promise<Encounter> => (state.current = { ...state.current!, ...changes })),
    encounterAction: vi.fn(async (_id: string, action: EncounterAction): Promise<Encounter> => (state.current = action === "request_reroll"
      ? { ...state.current!, rerollRequest: "iris" }
      : action === "flee" ? { ...state.current!, state: "fled", awaiting: false } : { ...state.current!, awaiting: false })),
    throwBall: vi.fn(async (_id: string, characterId: string, ball: string): Promise<ThrowResult> => {
      const after = state.current!.state === "active"
        ? { ...state.current!, throwRequests: [{ characterId, characterName: "Iris", ball, at: "" }] }
        : state.current!;
      state.current = after;
      return { outcome: "requested", message: "Votre Ball est prête : le meneur choisit l'ordre des lancers. Elle ne quitte le sac que si elle est lancée.", encounter: after };
    }),
    cancelThrow: vi.fn(async (_id: string, characterId: string): Promise<Encounter> => (state.current = {
      ...state.current!, throwRequests: (state.current!.throwRequests ?? []).filter((one) => one.characterId !== characterId),
    })),
    resolveThrows: vi.fn(async (_id: string, order: string[]): Promise<ThrowsResolved> => {
      const throws = order.map((characterId, index) => thrown({
        n: index + 1, characterId, characterName: characterId === "iris" ? "Iris" : "Zoé", ball: characterId === "iris" ? "Poké Ball" : "Super Ball", shakes: index + 1,
      }));
      state.current = { ...state.current!, throwRequests: [], awaiting: true, throws: throws.length, lastThrow: throws[throws.length - 1], turnThrows: throws };
      return { throws, pokemon: null, encounter: state.current };
    }),
    updatePokemon: vi.fn(async () => ({}) as never),
    giveDrop: vi.fn(async (_id: string, characterId: string): Promise<Encounter> => (state.current = {
      ...state.current!, loot: { item: "Baie Oran", characterId, characterName: characterId === "iris" ? "Iris" : "Zoé" },
    })),
  };
}

function show(adapter: ReturnType<typeof fakeAdapter>, master = false, onThrown = vi.fn(), onReady = vi.fn(), zone?: string) {
  return render(<EncounterPanel adapter={adapter as unknown as GameAdapter} tableId="t1" zone={zone} master={master} userId="me" characters={CHARACTERS} onThrown={onThrown} onReady={onReady} />);
}

/** A browser that asks for less motion: the outcome of a Ball is told at once. */
function lessMotion() {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" }));
}

describe("the encounter of a table", () => {
  beforeAll(async () => { await loadItems(); });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("lets a game master start an encounter for a zone and a place, at the hour of the table", async () => {
    const adapter = fakeAdapter(null);
    show(adapter, true);
    const form = within(await screen.findByRole("form", { name: "Lancer une rencontre" }));
    expect(within(form.getByRole("combobox", { name: "Zone" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["Bourg Saint Fines-Herbes", "Plaine Conscience", "Coin Plante-au-feu",
      "Forêt Alizé", "Regroupement Chantier", "Mine de rien", "Métropole Igone", "Cité Les Viseurs"]);
    fireEvent.change(form.getByRole("combobox", { name: "Lieu" }), { target: { value: "eau" } });
    expect(form.queryByRole("combobox", { name: "Moment" })).not.toBeInTheDocument();
    fireEvent.click(form.getByRole("button", { name: "🌿 Lancer une rencontre" }));
    await waitFor(() => expect(adapter.startEncounter).toHaveBeenCalledWith("t1", "V1", "eau"));
    expect(await screen.findByRole("heading", { name: /Bulbizarre sauvage/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Commandes du meneur" })).toBeInTheDocument();
    // No other encounter while this one lasts.
    expect(screen.queryByRole("form", { name: "Lancer une rencontre" })).not.toBeInTheDocument();
  });

  it("opens on the zone of the table, and follows it as long as no other is chosen", async () => {
    const adapter = fakeAdapter(null);
    const { rerender } = show(adapter, true, vi.fn(), vi.fn(), "V3");
    const zone = () => within(screen.getByRole("form", { name: "Lancer une rencontre" })).getByRole("combobox", { name: "Zone" });
    await screen.findByRole("form", { name: "Lancer une rencontre" });
    expect(zone()).toHaveValue("V3");
    const at = (where: string) => rerender(<EncounterPanel adapter={adapter as unknown as GameAdapter} tableId="t1" zone={where} master userId="me" characters={CHARACTERS} onThrown={vi.fn()} onReady={vi.fn()} />);
    at("R3");
    expect(zone()).toHaveValue("R3");
    // A zone without wild Pokémon: the first one.
    at("V11");
    expect(zone()).toHaveValue("V1");
  });

  it("tells everyone what a Pokémon beaten or caught leaves, and to whom", async () => {
    const loot = { item: "Baie Oran", characterId: "zoe", characterName: "Zoé" };
    lessMotion();
    show(fakeAdapter({ ...captured(), loot }));
    expect(await screen.findByText(/laisse/)).toHaveTextContent("🎁 Bulbizarre laisse Baie Oran à Zoé.");
    cleanup();
    show(fakeAdapter(encounter({ state: "ended", hp: 0, loot })));
    expect(await screen.findByText(/laisse/)).toHaveTextContent("🎁 Bulbizarre laisse Baie Oran à Zoé.");
    cleanup();
    // A zone without objects: nothing to tell.
    show(fakeAdapter({ ...captured(), loot: { item: null, characterId: "zoe", characterName: "Zoé" } }), true);
    await screen.findByRole("region", { name: /Rencontre/ });
    expect(screen.queryByText(/laisse/)).toBeNull();
    expect(screen.queryByRole("form", { name: "Objet laissé" })).toBeNull();
  });

  it("asks a game master who gets the object of a Pokémon beaten away from a fight", async () => {
    const adapter = fakeAdapter(encounter({ state: "ended", hp: 0, maxHp: 20, metBy: "zoe", metByName: "Zoé", loot: null }));
    show(adapter, true);
    const form = within(await screen.findByRole("form", { name: "Objet laissé" }));
    const receiver = form.getByRole("combobox", { name: "Personnage qui le reçoit" });
    expect(receiver).toHaveDisplayValue(["Iris"]);
    fireEvent.click(form.getByRole("button", { name: "Donner" }));
    await waitFor(() => expect(adapter.giveDrop).toHaveBeenCalledWith("e1", "iris"));
    expect(await screen.findByText(/laisse/)).toHaveTextContent("🎁 Bulbizarre laisse Baie Oran à Iris.");
    expect(screen.queryByRole("form", { name: "Objet laissé" })).toBeNull();
    cleanup();
    // Not to a player, nor when it fled or stands, nor on a base without the migration 0021.
    for (const [shown, master] of [
      [encounter({ state: "ended", hp: 0, loot: null }), false], [encounter({ state: "fled", hp: 5, loot: null }), true],
      [encounter({ state: "ended", hp: 5, loot: null }), true], [encounter({ state: "ended", hp: 0 }), true],
    ] as const) {
      const other = fakeAdapter(shown);
      show(other, master);
      await waitFor(() => expect(other.listEncounters).toHaveBeenCalled());
      await act(async () => undefined);
      expect(screen.queryByRole("form", { name: "Objet laissé" })).toBeNull();
      cleanup();
    }
  });

  it("shows nothing to a player without an encounter, and tells only a game master when the base lacks the capture", async () => {
    const none = fakeAdapter(null);
    const view = show(none);
    await waitFor(() => expect(none.listEncounters).toHaveBeenCalled());
    expect(view.container).toBeEmptyDOMElement();
    view.unmount();
    const old = fakeAdapter(null);
    old.listEncounters.mockRejectedValue(new RpcError("Could not find the function", "PGRST202"));
    const player = show(old);
    await waitFor(() => expect(old.listEncounters).toHaveBeenCalled());
    expect(player.container).toBeEmptyDOMElement();
    player.unmount();
    show(old, true);
    expect(await screen.findByText("La capture attend la mise à jour de la base (migration 0011).")).toBeInTheDocument();
  });

  it("lets a player make a Ball of the bag of their character ready, take it back, then name the Pokémon caught", async () => {
    lessMotion();
    const adapter = fakeAdapter(encounter());
    const onThrown = vi.fn();
    const onReady = vi.fn();
    show(adapter, false, onThrown, onReady);
    const form = within(await screen.findByRole("form", { name: "Lancer une Ball" }));
    // Only their character throws, and only the Balls that serve against a wild Pokémon.
    expect(form.queryByRole("combobox", { name: "Personnage qui lance" })).not.toBeInTheDocument();
    expect(within(form.getByRole("combobox", { name: "Ball" })).getAllByRole("option").map((option) => option.textContent)).toEqual(["🔴 Poké Ball (×3)"]);
    // A bar from « Confirmé » on, never the HP in numbers.
    expect(screen.getByRole("meter", { name: "PV du Pokémon sauvage" })).toHaveAttribute("aria-valuetext", "100 %");

    fireEvent.click(form.getByRole("button", { name: "Lancer" }));
    await waitFor(() => expect(adapter.throwBall).toHaveBeenCalledWith("e1", "iris", "Poké Ball", expect.any(Array)));
    expect(await screen.findByText(/Votre Ball est prête/)).toBeInTheDocument();
    const queue = within(screen.getByRole("group", { name: "Balls prêtes" }));
    expect(queue.getByText("Iris : Poké Ball")).toBeInTheDocument();
    // The fight above says so at once: the Ball stands for her turn.
    expect(onReady).toHaveBeenCalledTimes(1);
    // Another Ball may be made ready meanwhile: it takes the place of the first.
    expect(form.getByRole("button", { name: "Lancer" })).toBeEnabled();
    fireEvent.click(queue.getByRole("button", { name: "Retirer ma Ball" }));
    await waitFor(() => expect(adapter.cancelThrow).toHaveBeenCalledWith("e1", "iris"));
    await waitFor(() => expect(screen.queryByRole("group", { name: "Balls prêtes" })).not.toBeInTheDocument());
    expect(onReady).toHaveBeenCalledTimes(2);

    // The game master throws it: the encounter read again shows the Ball that closes, then the nickname is asked.
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("Bubu");
    adapter.state.current = captured();
    fireEvent.click(form.getByRole("button", { name: "Lancer" }));
    await waitFor(() => expect(adapter.throwBall).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("🎉 Capturé avec la Poké Ball d'Iris après 3 secousses, dans l'équipe !")).toBeInTheDocument();
    expect(prompt).toHaveBeenCalledWith(expect.stringMatching(/^Quel surnom donner à Bulbizarre \?/), "Bulbizarre");
    await waitFor(() => expect(adapter.updatePokemon).toHaveBeenCalledWith(null, "p9", { nickname: "Bubu" }));
    expect(onThrown).toHaveBeenCalled();
    // The encounter is over: no Ball any more.
    expect(screen.queryByRole("form", { name: "Lancer une Ball" })).not.toBeInTheDocument();
  });

  it("asks no nickname for a Pokémon caught with the Ball of another player, and keeps the name of the species", async () => {
    lessMotion();
    const adapter = fakeAdapter(encounter());
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("Bulbizarre");
    show(adapter);
    await screen.findByRole("form", { name: "Lancer une Ball" });
    adapter.state.current = captured({ characterId: "zoe", characterName: "Zoé" });
    await act(async () => { await new Promise((done) => setTimeout(done, ENCOUNTER_POLL_MS + 50)); });
    expect(await screen.findByText(/Capturé avec la Poké Ball de Zoé/)).toBeInTheDocument();
    expect(prompt).not.toHaveBeenCalled();
    cleanup();

    adapter.state.current = encounter();
    show(adapter);
    await screen.findByRole("form", { name: "Lancer une Ball" });
    adapter.state.current = captured();
    await act(async () => { await new Promise((done) => setTimeout(done, ENCOUNTER_POLL_MS + 50)); });
    await waitFor(() => expect(prompt).toHaveBeenCalled());
    expect(adapter.updatePokemon).not.toHaveBeenCalled();
  }, 20_000);

  it("tells the HP as the expertise of the character allows: words, then a bar, then the number", async () => {
    for (const [expertise, percent, bar, line] of [
      ["debutant", 60, false, "PV : En pleine forme"], ["debutant", 40, false, "PV : Fatigué"], ["debutant", 15, false, "PV : À bout de forces"],
      ["confirme", 60, true, null], ["avance", 60, true, null], ["expert", 60, true, "PV : 60 %"],
    ] as const) {
      const characters = CHARACTERS.map((one) => (one.id === "iris" ? { ...one, expertise } : one)) as TableCharacter[];
      const { container } = render(<EncounterPanel adapter={fakeAdapter(encounter({ hpPercent: percent })) as unknown as GameAdapter} tableId="t1" master={false} userId="me" characters={characters} onThrown={vi.fn()} />);
      await screen.findByText(/^Statut/);
      expect(screen.queryByRole("meter") !== null).toBe(bar);
      if (line) expect(container).toHaveTextContent(line);
      else expect(container).not.toHaveTextContent("PV :");
      if (expertise !== "expert") expect(container).not.toHaveTextContent(`${percent} %`);
      cleanup();
    }
  });

  it("follows what the base sends since the migration 0019: a word alone, or the numbers of an expert", async () => {
    const { hpPercent: _percent, ...told } = encounter();
    show(fakeAdapter({ ...told, hpWord: "Fatigué" }));
    expect(await screen.findByText("Fatigué")).toHaveClass("is-tired");
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    cleanup();
    const characters = CHARACTERS.map((one) => (one.id === "iris" ? { ...one, expertise: "expert" } : one)) as TableCharacter[];
    render(<EncounterPanel adapter={fakeAdapter(encounter({ hpPercent: 60, hp: 12, maxHp: 20 })) as unknown as GameAdapter} tableId="t1" master={false} userId="me" characters={characters} onThrown={vi.fn()} />);
    expect(await screen.findByText("PV : 60 % (12 / 20)")).toBeInTheDocument();
  });

  it("lets the game master start the fight from here, with the characters ticked", async () => {
    const onFight = vi.fn();
    const iris = CHARACTERS[0] as TableCharacter & { full: true };
    const both = [iris, { ...iris, id: "leo", sheet: { ...iris.sheet, name: "Léo" } }, { ...iris, id: "pnj", npc: true, sheet: { ...iris.sheet, name: "Prof" } }] as TableCharacter[];
    render(<EncounterPanel adapter={fakeAdapter(encounter()) as unknown as GameAdapter} tableId="t1" master userId="me" characters={both} onThrown={() => undefined} onFight={onFight} />);
    const form = within(await screen.findByRole("form", { name: "Combat contre ce Pokémon" }));
    expect(form.getByRole("checkbox", { name: "Prof (PNJ)" })).not.toBeChecked();
    fireEvent.click(form.getByRole("checkbox", { name: "Léo" }));
    fireEvent.click(form.getByRole("button", { name: "⚔️ Lancer le combat" }));
    expect(onFight).toHaveBeenCalledWith({ characters: ["iris"], encounters: ["e1"] });
  });

  it("keeps the Balls of who camps until a game master moves the clock, and leaves them out of the fight (V0, step 5)", async () => {
    const iris = { ...CHARACTERS[0], restingIn: ["t1"] } as TableCharacter & { full: true };
    const adapter = fakeAdapter(encounter());
    const panel = (master: boolean, characters: TableCharacter[], onFight?: (launch: Omit<FightLaunch, "tableId">) => void) =>
      <EncounterPanel adapter={adapter as unknown as GameAdapter} tableId="t1" master={master} userId="me" characters={characters} onThrown={() => undefined} onFight={onFight} />;
    const view = render(panel(false, [iris]));
    const balls = () => within(screen.getByRole("form", { name: "Lancer une Ball" }));
    await screen.findByRole("form", { name: "Lancer une Ball" });
    expect(balls().getByText("⛺ Iris campe jusqu'à ce que le meneur avance l'heure.")).toBeInTheDocument();
    expect(balls().getByRole("button", { name: "Lancer" })).toBeDisabled();
    // At another table, or for the other character of the same player: nothing waits.
    view.rerender(panel(false, [{ ...iris, tableIds: ["t1", "t2"], restingIn: ["t2"] }]));
    expect(balls().getByRole("button", { name: "Lancer" })).toBeEnabled();
    view.rerender(panel(false, [iris, { ...CHARACTERS[0], id: "leo", active: false, sheet: { ...emptySheet("t1"), name: "Léo" } } as TableCharacter]));
    expect(balls().getByRole("button", { name: "Lancer" })).toBeEnabled();
    fireEvent.change(balls().getByRole("combobox", { name: "Personnage qui lance" }), { target: { value: "iris" } });
    expect(balls().getByRole("button", { name: "Lancer" })).toBeDisabled();

    // A game master throws for anyone; who camps only fights when they say so.
    const onFight = vi.fn();
    view.rerender(panel(true, [iris, { ...CHARACTERS[0], id: "leo", active: false, sheet: { ...emptySheet("t1"), name: "Léo" } } as TableCharacter], onFight));
    expect(balls().getByRole("button", { name: "Lancer" })).toBeEnabled();
    const fight = within(screen.getByRole("form", { name: "Combat contre ce Pokémon" }));
    expect(fight.getByRole("checkbox", { name: "Iris (⛺ au camp)" })).not.toBeChecked();
    fireEvent.click(fight.getByRole("button", { name: "⚔️ Lancer le combat" }));
    fireEvent.click(fight.getByRole("checkbox", { name: "Iris (⛺ au camp)" }));
    fireEvent.click(fight.getByRole("button", { name: "⚔️ Lancer le combat" }));
    expect(onFight.mock.calls).toEqual([[{ characters: ["leo"], encounters: ["e1"] }], [{ characters: ["iris", "leo"], encounters: ["e1"] }]]);
  });

  it("draws each Ball in its own colour, and tells a player how the fight starts", async () => {
    const fills = new Set(WILD_BALLS.map((ball) => BALL_COLORS[ball]));
    expect(fills.size).toBe(WILD_BALLS.length);
    expect(fills.has(undefined as unknown as string)).toBe(false);
    const adapter = fakeAdapter(encounter({ throws: 1, lastThrow: thrown({ ball: "Soin Ball" }) }));
    render(<EncounterPanel adapter={adapter as unknown as GameAdapter} tableId="t1" master={false} userId="me" characters={CHARACTERS} onThrown={() => undefined} />);
    expect(await screen.findByText(/le meneur lance le combat/)).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector(".encounter-ball path")).toHaveAttribute("fill", BALL_COLORS["Soin Ball"]));
  });

  it("lets little stars spring from the Ball that closes, then asks the nickname with the name of the species alone", async () => {
    vi.useFakeTimers();
    const prompt = vi.spyOn(window, "prompt").mockReturnValue("Larveyette");
    const adapter = fakeAdapter(encounter({ formId: "U540H" }));
    show(adapter);
    await act(async () => { await Promise.resolve(); });
    adapter.state.current = { ...captured(), formId: "U540H" };
    await act(async () => { vi.advanceTimersByTime(ENCOUNTER_POLL_MS); });
    await act(async () => { await Promise.resolve(); });
    // While it shakes, nothing tells that it will close.
    expect(document.querySelector(".encounter-throw.is-shaking")).not.toBeNull();
    expect(document.querySelector(".encounter-stars")).toBeNull();
    await act(async () => { vi.advanceTimersByTime(4 * SHAKE_MS); });
    expect(document.querySelector(".encounter-ball .ball-button")).toHaveAttribute("fill", "#8c8c8c");
    // Its button is grey (data-outcome) and three stars spring from it, before the question stops the page.
    expect(document.querySelector('.encounter-throw[data-outcome="captured"]')).not.toBeNull();
    expect(document.querySelectorAll(".encounter-stars i")).toHaveLength(3);
    expect(prompt).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(STARS_MS); });
    expect(prompt).toHaveBeenCalledWith("Quel surnom donner à Larveyette ? (laisser tel quel pour garder le nom de l'espèce)", "Larveyette");
    // The name of the species is no nickname: it goes on following the evolution.
    expect(adapter.updatePokemon).not.toHaveBeenCalled();
    cleanup();

    // Opened after the capture, the page shows the Ball closed, without the stars.
    show(adapter);
    await act(async () => { await Promise.resolve(); });
    expect(document.querySelector('.encounter-throw[data-outcome="captured"]')).not.toBeNull();
    expect(document.querySelector(".encounter-stars")).toBeNull();
  });

  it("lets a game master change the wild Pokémon and say what it does after a Ball that failed", async () => {
    const adapter = fakeAdapter(encounter({ awaiting: true, hp: 12, maxHp: 20, hpPercent: 60, bonus: 0, wantsToJoin: false, throws: 1, lastThrow: thrown() }));
    show(adapter, true);
    const orders = within(await screen.findByRole("group", { name: "Commandes du meneur" }));
    // The HP in numbers for a game master.
    expect(screen.getByRole("meter", { name: "PV du Pokémon sauvage" })).toHaveAttribute("aria-valuetext", "60 % (12 / 20)");
    // The Ball thrown before the page opened is told at once, without shaking (the effect that tells it follows the
    // first rendering: under load, the line comes a moment after the wild Pokémon).
    expect(await screen.findByText("💢 Le Pokémon sort de la Poké Ball d'Iris après 2 secousses.")).toBeInTheDocument();
    expect(document.querySelector(".encounter-throw.is-shaking")).toBeNull();

    fireEvent.change(orders.getByRole("combobox", { name: "Statut" }), { target: { value: "Sommeil" } });
    await waitFor(() => expect(adapter.updateEncounter).toHaveBeenCalledWith("e1", { status: "Sommeil" }));
    fireEvent.click(orders.getByRole("button", { name: "Tour suivant" }));
    await waitFor(() => expect(adapter.updateEncounter).toHaveBeenLastCalledWith("e1", { turns: 1 }));
    fireEvent.click(orders.getByRole("checkbox", { name: /Il a été attaqué/ }));
    await waitFor(() => expect(adapter.updateEncounter).toHaveBeenLastCalledWith("e1", { attacked: true }));
    fireEvent.click(orders.getByRole("checkbox", { name: "Il veut rejoindre l'équipe" }));
    await waitFor(() => expect(adapter.updateEncounter).toHaveBeenLastCalledWith("e1", { wantsToJoin: true }));
    fireEvent.change(orders.getByRole("spinbutton", { name: "Niveau" }), { target: { value: "9" } });
    fireEvent.click(within(orders.getByRole("spinbutton", { name: "Niveau" }).closest("form")!).getByRole("button", { name: "Fixer" }));
    await waitFor(() => expect(adapter.updateEncounter).toHaveBeenLastCalledWith("e1", { level: 9 }));
    fireEvent.change(orders.getByRole("spinbutton", { name: "PV" }), { target: { value: "5" } });
    fireEvent.click(within(screen.getByRole("form", { name: "PV de ce Pokémon sauvage" })).getByRole("button", { name: "Retirer" }));
    await waitFor(() => expect(adapter.updateEncounter).toHaveBeenLastCalledWith("e1", { hp: 7 }));

    fireEvent.click(orders.getByRole("button", { name: "attaque" }));
    await waitFor(() => expect(adapter.encounterAction).toHaveBeenCalledWith("e1", "attack"));
    await waitFor(() => expect(orders.queryByRole("button", { name: "attaque" })).not.toBeInTheDocument());
    fireEvent.click(orders.getByRole("button", { name: "💨 Il s'enfuit" }));
    expect(await screen.findByText("Bulbizarre s'est enfui.")).toBeInTheDocument();
    // Another encounter may start.
    expect(screen.getByRole("form", { name: "Lancer une rencontre" })).toBeInTheDocument();
  });

  it("says that running away from the first encounter of a zone leads back, which a game master grants (V0, step 7)", async () => {
    const met = encounter({ metBy: "iris", metByName: "Iris", mandatory: true });
    show(fakeAdapter(met));
    expect(await screen.findByText("Rencontré par Iris dès l'entrée dans les hautes herbes : fuir ramène ce personnage d'où il venait.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /s'enfuit/ })).toBeNull();
    cleanup();
    const adapter = fakeAdapter(met);
    show(adapter, true);
    fireEvent.click(await screen.findByRole("button", { name: "🏃 Iris s'enfuit" }));
    await waitFor(() => expect(adapter.encounterAction).toHaveBeenCalledWith("e1", "escape"));
    cleanup();
    // Any other one is left freely.
    show(fakeAdapter({ ...met, mandatory: false }), true);
    expect(await screen.findByText("Rencontré par Iris.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "🏃 Iris s'enfuit" })).toBeNull();
  });

  it("lets a game master order the Balls ready, take one back and throw them, told one after the other", async () => {
    lessMotion();
    const ready = [
      { characterId: "zoe", characterName: "Zoé", ball: "Super Ball", at: "" },
      { characterId: "iris", characterName: "Iris", ball: "Poké Ball", at: "" },
    ];
    const adapter = fakeAdapter(encounter({ hp: 20, maxHp: 20, bonus: 0, wantsToJoin: false, throwRequests: ready }));
    show(adapter, true);
    const queue = within(await screen.findByRole("group", { name: "Ordre des lancers" }));
    expect(queue.getAllByRole("listitem").map((item) => item.querySelector("span")!.textContent)).toEqual(["Zoé : Super Ball", "Iris : Poké Ball"]);
    expect(queue.getByRole("button", { name: "Lancer avant : Zoé" })).toBeDisabled();
    fireEvent.click(queue.getByRole("button", { name: "Lancer avant : Iris" }));
    expect(queue.getAllByRole("listitem").map((item) => item.querySelector("span")!.textContent)).toEqual(["Iris : Poké Ball", "Zoé : Super Ball"]);
    fireEvent.click(queue.getByRole("button", { name: "🎯 Lancer dans cet ordre" }));
    await waitFor(() => expect(adapter.resolveThrows).toHaveBeenCalledWith("e1", ["iris", "zoe"]));
    // Both Balls failed: the first is told above the last.
    expect(await screen.findByText("💢 Le Pokémon sort de la Poké Ball d'Iris après 1 secousse.")).toBeInTheDocument();
    expect(screen.getByText("💢 Le Pokémon sort de la Super Ball de Zoé après 2 secousses.")).toBeInTheDocument();
    // What the Pokémon does comes first, before other Balls.
    expect(screen.getByRole("button", { name: "attaque" })).toBeInTheDocument();
    cleanup();

    adapter.state.current = encounter({ awaiting: true, throwRequests: ready, hp: 20, maxHp: 20, bonus: 0, wantsToJoin: false, throws: 1, lastThrow: thrown() });
    show(adapter, true);
    const later = within(await screen.findByRole("group", { name: "Ordre des lancers" }));
    expect(later.getByRole("button", { name: "🎯 Lancer dans cet ordre" })).toBeDisabled();
    fireEvent.click(later.getByRole("button", { name: "Retirer la Ball de Zoé" }));
    await waitFor(() => expect(adapter.cancelThrow).toHaveBeenCalledWith("e1", "zoe"));
  });

  it("shows the logo « unknown » for the types not known yet, and lets a player scan the wild Pokémon", async () => {
    const adapter = fakeAdapter(encounter({ types: [], typesKnown: false }));
    show(adapter);
    await screen.findByRole("heading", { name: /Bulbizarre sauvage/ });
    expect(screen.queryByText("Types : ?")).not.toBeInTheDocument();
    expect(document.querySelector(".encounter-facts .pokemon-type-icon")!.getAttribute("src")).toMatch(/Type_Inconnu/);
    fireEvent.click(screen.getByRole("button", { name: "📱 Scanner" }));
    await waitFor(() => expect(adapter.encounterAction).toHaveBeenCalledWith("e1", "scan"));
    cleanup();
    // Known: the types, and no scan.
    adapter.state.current = encounter({ typesKnown: true });
    show(adapter);
    await screen.findByRole("heading", { name: /Bulbizarre sauvage/ });
    expect(document.querySelector(".encounter-facts .pokemon-type-icon")!.getAttribute("src")).toMatch(/Type_Glace/);
    expect(screen.queryByRole("button", { name: "📱 Scanner" })).not.toBeInTheDocument();
  });

  it("tells, once scanned, how strong the wild Pokémon is beside the team of the character", async () => {
    // Iris has a Bulbizarre of level 20 in her team; the wild one is of level 4.
    const team = [{
      id: "p1", formId: "U1", nickname: "", sex: "f", level: 20, hp: null, status: null, shiny: false, moves: [], heldItem: null,
      slot: 1, starter: true, region: "",
    }];
    const characters = CHARACTERS.map((one) => (one.id === "iris" ? { ...one, pokemon: team } : one)) as TableCharacter[];
    const adapter = fakeAdapter(encounter({ types: [], typesKnown: false }));
    const panel = () => <EncounterPanel adapter={adapter as unknown as GameAdapter} tableId="t1" master={false} userId="me" characters={characters} onThrown={vi.fn()} />;
    render(panel());
    await screen.findByRole("heading", { name: /Bulbizarre sauvage/ });
    expect(document.querySelector(".encounter-strength")).not.toBeInTheDocument();
    cleanup();
    adapter.state.current = encounter({ typesKnown: true });
    render(panel());
    expect(await screen.findByText("📱 Très faible par rapport à l'équipe d'Iris.")).toBeInTheDocument();
  });

  it("lets a player ask for another encounter, which a game master gives or refuses", async () => {
    const adapter = fakeAdapter(encounter());
    const player = show(adapter);
    fireEvent.click(await screen.findByRole("button", { name: "Demander une autre rencontre" }));
    await waitFor(() => expect(adapter.encounterAction).toHaveBeenCalledWith("e1", "request_reroll"));
    expect(await screen.findByText("Une autre rencontre est demandée au meneur.", { selector: "[role=status]" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Demander une autre rencontre" })).not.toBeInTheDocument();
    player.unmount();

    show(adapter, true);
    expect(await screen.findByText("Un joueur demande une autre rencontre.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Accorder" }));
    await waitFor(() => expect(adapter.encounterAction).toHaveBeenLastCalledWith("e1", "reroll"));
  });

  it("shakes the Ball of a throw read from the table, once per shake, then tells how it ended", async () => {
    vi.useFakeTimers();
    const adapter = fakeAdapter(encounter());
    show(adapter);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByRole("heading", { name: /Bulbizarre sauvage/ })).toBeInTheDocument();
    expect(document.querySelector(".encounter-throw")).toBeNull();

    // Another player threw a Ball: the encounter read again shows it.
    adapter.state.current = encounter({ awaiting: true, throws: 1, lastThrow: thrown() });
    await act(async () => { vi.advanceTimersByTime(ENCOUNTER_POLL_MS); });
    await act(async () => { await Promise.resolve(); });
    const ball = document.querySelector<HTMLElement>(".encounter-throw.is-shaking .encounter-ball")!;
    expect(ball.style.animationIterationCount).toBe("2");
    expect(screen.getByText("Iris lance une Poké Ball…")).toBeInTheDocument();
    // Nothing tells the outcome before the Ball opens.
    expect(screen.queryByText(/Après la Ball ratée, le meneur dit ce que fait le Pokémon/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sort de la Poké Ball/)).not.toBeInTheDocument();
    // Read again meanwhile, it goes on shaking.
    await act(async () => { vi.advanceTimersByTime(SHAKE_MS); });
    expect(document.querySelector(".encounter-throw.is-shaking")).not.toBeNull();
    await act(async () => { vi.advanceTimersByTime(2 * SHAKE_MS); });
    expect(document.querySelector(".encounter-throw.is-shaking")).toBeNull();
    expect(screen.getByText("💢 Le Pokémon sort de la Poké Ball d'Iris après 2 secousses.")).toBeInTheDocument();
    expect(screen.getByText(/Après la Ball ratée, le meneur dit ce que fait le Pokémon/)).toBeInTheDocument();
  });
});
