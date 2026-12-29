import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { LocalAdapter } from "../data/localAdapter";
import workbook from "../data/pokedex.json";
import type { BattleState } from "../domain/combat/battle";
import { fight, mon } from "../domain/combat/fightTesting";
import type { AppUser, Table } from "../types";
import { END_OF_GAME, EndGameOffer, LAST_BOSS_IDS, beatLastBoss } from "./EndGameOffer";

// The end of the game proposed once Giratina-Éthernatos is beaten (demand of 28/12/2026): the game master ticks the
// discovery « 🏁 Partie terminée » of a table from the fight, nothing is ticked by itself.

/** A fight between Alpha (the players) and Bêta, ended as told. */
function ended(outcome: BattleState["outcome"], down: string | null, form?: string): BattleState {
  const state = fight([mon("a", ["Charge"]), mon("b", ["Charge"])]);
  return { ...state, outcome, combatants: state.combatants.map((one) => (one.id === down ? { ...one, hp: 0, ...(form ? { form } : {}) } : one)) };
}

describe("the fight against the last boss", () => {
  it("knows Giratina-Éthernatos by its forms of the Pokédex", () => {
    const names = new Map((workbook as unknown as Array<{ id: string; nameFr: string }>).map((entry) => [entry.id, entry.nameFr]));
    expect(LAST_BOSS_IDS.map((id) => names.get(id))).toEqual(["Giratina-Éthernatos", "Giratina-Éthernatos Originel"]);
  });

  it("is won once Giratina-Éthernatos is K.O. on the other side, in a fight the players win", () => {
    const boss = { b: { id: "U487+890" } };
    expect(beatLastBoss(ended("victoire", "b"), boss)).toBe(true);
    expect(beatLastBoss(ended("victoire", "b"), { b: { id: "U487O+890" } })).toBe(true);
    // The form it took in the fight counts as well.
    expect(beatLastBoss(ended("victoire", "b", "U487O+890"), { b: { id: "U487" } })).toBe(true);
    // Not while the fight goes on, nor when it is lost, nor against another Pokémon, nor with the boss among the players.
    expect(beatLastBoss(ended(null, "b"), boss)).toBe(false);
    expect(beatLastBoss(ended("défaite", "a"), boss)).toBe(false);
    expect(beatLastBoss(ended("victoire", null), boss)).toBe(false);
    expect(beatLastBoss(ended("victoire", "b"), { b: { id: "U487" } })).toBe(false);
    expect(beatLastBoss(ended("victoire", "b"), {})).toBe(false);
    expect(beatLastBoss(ended("victoire", "b"), { a: { id: "U487+890" } })).toBe(false);
  });
});

describe("the end of the game proposed to the game master", () => {
  const adapter = new LocalAdapter();
  let master: AppUser;
  let tables: Table[];
  const stored = async () => (await adapter.listTables(master.id)).tables;

  beforeAll(async () => {
    localStorage.clear();
    master = await adapter.signUp("Meneuse", "");
    await adapter.createTable(master.id, "Uneon");
    await adapter.createTable(master.id, "Sinnoh");
    tables = await stored();
  });
  afterEach(() => cleanup());
  afterAll(async () => {
    await adapter.signOut();
    localStorage.clear();
  });

  it("ticks « Partie terminée » for the table the game master chooses, and for no other", async () => {
    render(<EndGameOffer adapter={adapter} tables={tables} />);
    expect(screen.getByRole("group", { name: "Fin de la partie" })).toHaveTextContent("🏁 Giratina-Éthernatos est vaincu : la partie est-elle terminée ?");
    expect(screen.getByText(/Rien n'est coché d'office/)).toBeInTheDocument();
    // Nothing is ticked before the click.
    expect((await stored()).map((table) => table.discoveries ?? [])).toEqual([[], []]);
    expect(screen.getAllByRole("button").map((button) => button.textContent).sort()).toEqual(["🏁 Partie terminée : Sinnoh", "🏁 Partie terminée : Uneon"]);

    fireEvent.click(screen.getByRole("button", { name: "🏁 Partie terminée : Uneon" }));
    await screen.findByText("🏁 Partie terminée : Uneon", { selector: "span" });
    expect(screen.queryByRole("button", { name: "🏁 Partie terminée : Uneon" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "🏁 Partie terminée : Sinnoh" })).toBeEnabled();
    const after = await stored();
    expect(after.find((table) => table.name === "Uneon")!.discoveries).toEqual([END_OF_GAME]);
    expect(after.find((table) => table.name === "Sinnoh")!.discoveries ?? []).toEqual([]);
  });

  it("names no table when there is only one, proposes nothing for a game already over nor without a table", async () => {
    const now = await stored();
    const over = now.find((table) => table.name === "Uneon")!;
    const open = now.find((table) => table.name === "Sinnoh")!;
    const { unmount } = render(<EndGameOffer adapter={adapter} tables={[open]} />);
    expect(screen.getByRole("button", { name: "🏁 Partie terminée" })).toBeEnabled();
    unmount();
    render(<EndGameOffer adapter={adapter} tables={[over]} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("🏁 Partie terminée : Uneon")).toBeInTheDocument();
    cleanup();
    const { container } = render(<EndGameOffer adapter={adapter} tables={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says why when the table cannot be changed", async () => {
    const refusing = { setTableDiscovery: () => Promise.reject(new Error("Réservé au meneur de la table.")) };
    render(<EndGameOffer adapter={refusing} tables={tables.slice(0, 1)} />);
    fireEvent.click(screen.getByRole("button", { name: "🏁 Partie terminée" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Réservé au meneur de la table.");
    expect(screen.getByRole("button", { name: "🏁 Partie terminée" })).toBeEnabled();
  });
});
