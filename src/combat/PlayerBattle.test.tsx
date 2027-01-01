import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import type { SeenBattle } from "../domain/combat/sharedBattle";
import type { SharedBattle } from "../types";
import { PlayerBattle } from "./PlayerBattle";
import { refresh } from "./playersTesting";

// Several fights at once on the page of a player: which one is on the screen. What they do in it is tested with the page of
// the game master (TableBattle.players.test.tsx, ArenaDuels.players.test.tsx).

describe("the fights of a table on the page of a player", () => {
  const SEEN: SeenBattle = {
    turn: 1, outcome: null, weather: "Rien", night: false, field: [], laid: { joueurs: [], adversaires: [] }, trainers: {}, waits: [], fighters: [], log: [],
  };
  let version = 0;
  /** A fight of a character: of the reader when it is Iris. */
  const fight = (character: string, change: Partial<SharedBattle> = {}): SharedBattle => {
    version += 1;
    return {
      id: `combat-${character}`, tableId: "t1", kind: "duel", title: "Solal", encounterId: null, characters: [character], mine: character === "Iris" ? [character] : [],
      step: "2:action", version, seal: `${version}`, ended: false, createdAt: "", chosen: [], balls: [], choices: [], orders: {},
      shown: { ...SEEN, trainers: { [character]: character }, waits: [character], ...(change.ended ? { outcome: "victoire", waits: [], log: [{ turn: 1, kind: "outcome", text: "Victoire !" }] } : {}) },
      ...change,
    } as SharedBattle;
  };
  const show = async (...first: SharedBattle[]) => {
    const state = { battles: first };
    render(<PlayerBattle adapter={{ listBattles: vi.fn(async () => state.battles) } as unknown as GameAdapter} tableId="t1" master={false} />);
    await refresh();
    return { becomes: async (...battles: SharedBattle[]) => { state.battles = battles; await refresh(); } };
  };
  const title = () => screen.getByRole("heading", { level: 2 }).textContent;
  const tabs = () => screen.getAllByRole("tab").map((tab) => `${tab.getAttribute("aria-selected") === "true" ? "> " : ""}${tab.textContent}`);

  it("follows the fight of the reader as it starts, and keeps its end on the screen while others go on", async () => {
    const noe = fight("Noé");
    const { becomes } = await show(noe);
    expect(title()).toBe("⚔️ Noé contre Solal");
    expect(screen.queryByRole("tab")).toBeNull();
    await becomes(noe, fight("Iris"));
    expect(tabs()).toEqual(["> ⚔️ Iris contre Solal", "⚔️ Noé contre Solal"]);
    await becomes(noe, fight("Iris", { ended: true }));
    expect(tabs()).toEqual(["⚔️ Noé contre Solal", "> 🏁 Iris contre Solal"]);
    expect(screen.getByText("Victoire !", { selector: ".combat-outcome" })).toBeInTheDocument();
    // Its end is not told any more: the one that goes on takes its place.
    await becomes(noe);
    expect(title()).toBe("⚔️ Noé contre Solal");
  });

  it("stays on the fight the reader picked, and says when theirs waits for them", async () => {
    const iris = fight("Iris");
    const { becomes } = await show(fight("Noé"), iris);
    fireEvent.click(screen.getByRole("tab", { name: /Noé/ }));
    expect(tabs()).toEqual(["⚔️ Iris contre Solal · à vous de choisir", "> ⚔️ Noé contre Solal"]);
    // Chosen, or a Ball ready: nothing is awaited from them.
    await becomes(fight("Noé"), { ...iris, chosen: ["Iris"] });
    expect(tabs()).toEqual(["⚔️ Iris contre Solal", "> ⚔️ Noé contre Solal"]);
    await becomes(fight("Noé"), { ...iris, balls: ["Iris"] });
    expect(tabs()[0]).toBe("⚔️ Iris contre Solal");
    await becomes(fight("Noé"), iris);
    expect(tabs()[0]).toBe("⚔️ Iris contre Solal · à vous de choisir");
    // Another one that starts does not take them away from a fight that goes on, but does from one that ended.
    await becomes(fight("Noé"), iris, fight("Zoé"));
    expect(title()).toBe("⚔️ Noé contre Solal");
    await becomes(fight("Noé", { ended: true }), iris, fight("Zoé"));
    expect(title()).toBe("⚔️ Noé contre Solal");
    await becomes(fight("Noé", { ended: true }), iris, fight("Zoé"), fight("Léo"));
    expect(title()).toBe("⚔️ Léo contre Solal");
  });

  it("gives the scanner of the Smartphone what it read, and reads everything again after a scan", async () => {
    const iris = fight("Iris");
    const listBattles = vi.fn(async () => [iris]);
    const [told, scanned] = [vi.fn(), vi.fn()];
    const adapter = { listBattles } as unknown as GameAdapter;
    const panel = (scans: number) => <PlayerBattle adapter={adapter} tableId="t1" master={false} scans={scans} onBattles={told} onScan={scanned} />;
    const page = render(panel(0));
    await refresh();
    expect(told).toHaveBeenLastCalledWith([iris]);
    // The fight did not change: the base is asked for nothing more than that.
    expect(listBattles).toHaveBeenLastCalledWith("t1", { [iris.id]: iris.seal });
    listBattles.mockClear();
    page.rerender(panel(1));
    await waitFor(() => expect(listBattles).toHaveBeenCalledWith("t1", {}));
    fireEvent.click(screen.getByRole("button", { name: "Scanner les Pokémon du combat" }));
    expect(scanned).toHaveBeenCalledOnce();
  });

  it("shows nothing while the base has no fight, or does not know them yet", async () => {
    const { becomes } = await show();
    expect(screen.queryByRole("region")).toBeNull();
    await becomes(fight("Noé"));
    expect(title()).toBe("⚔️ Noé contre Solal");
  });
});
