import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { loadItems } from "../data/itemsData";
import { emptySheet } from "../domain/character";
import type { OwnedPokemon, PointCharacter, RestorePoint, RestorePointView } from "../types";
import { pointChanges } from "./changes";
import RestorePointExplorer from "./RestorePointExplorer";

const POINT: RestorePoint = { id: 7, tableId: "t1", reason: "battle", payload: {}, createdAt: "2026-12-29T18:00:00Z" };

function pokemon(id: string, overrides: Partial<OwnedPokemon> = {}): OwnedPokemon {
  return {
    id, formId: "U1", nickname: "", sex: "f", level: 5, hp: null, status: null, shiny: false, moves: ["Charge"], heldItem: null, slot: 1,
    starter: false, region: "", createdAt: "", ...overrides,
  };
}

function character(id: string, name: string, overrides: Partial<PointCharacter> = {}): PointCharacter {
  return {
    id, userId: `player-${id}`, ownerName: "", npc: false, draft: false, sheet: { ...emptySheet("t1"), name }, ptdr: 2000, expertise: "debutant",
    nuzlocke: false, title: null, capstick: false, capstickUpgrades: 0, badges: [], teraType: null, tableIds: ["t1"], activeIn: ["t1"],
    levelUpLockedIn: [], pokemon: [], items: [], pokedex: [], createdAt: "", updatedAt: "", ...overrides,
  };
}

/** Everything that may change did, once at least. */
function everything(): RestorePointView {
  const iris = character("iris", "Iris", {
    pokemon: [
      pokemon("a"), pokemon("b", { slot: 2, formId: "U4", nickname: "Flamme" }), pokemon("c", { slot: null, formId: "U7" }),
      pokemon("season", { slot: 3, formId: "U540A" }), pokemon("gift", { slot: 4, formId: "U16" }),
    ],
    items: [{ item: "Potion", quantity: 3 }, { item: "Poké Ball", quantity: 5 }, { item: "Baie Oran", quantity: 1 }],
    pokedex: [{ pokemonId: "U1", seen: true, owned: true, shiny: false }, { pokemonId: "U4", seen: true, owned: false, shiny: false }],
  });
  const now = character("iris", "Iris la Grande", {
    ptdr: 2500, expertise: "expert", nuzlocke: true, title: "Pêcheur", capstick: true, capstickUpgrades: 2, badges: ["Piment"], teraType: "Feu",
    activeIn: [], levelUpLockedIn: ["t1"],
    sheet: { ...emptySheet("t1"), name: "Iris la Grande", age: "13 ans", gender: "fille", heightCm: 160, story: "Une longue histoire.", illustration: "https://exemple.fr/iris.png" },
    pokemon: [
      pokemon("a", {
        formId: "U2", nickname: "Bulbi", sex: "m", level: 16, hp: 12, status: "Poison", shiny: true, moves: ["Charge", "Rugissement"], heldItem: "Baie Oran", slot: 2,
        vitamins: { attack: 2 }, mainType: "Feu",
      }),
      pokemon("c", { slot: 1, formId: "U7" }), pokemon("season", { slot: 3, formId: "U540H" }), pokemon("new", { slot: null, formId: "U25", nickname: "Pika" }),
    ],
    items: [{ item: "Potion", quantity: 1 }, { item: "Poké Ball", quantity: 5 }, { item: "Super Bonbon", quantity: 2 }],
    pokedex: [{ pokemonId: "U1", seen: true, owned: true, shiny: true }, { pokemonId: "U4", seen: true, owned: true, shiny: false }, { pokemonId: "U25", seen: true, owned: true, shiny: false }],
  });
  return {
    before: { scenario: "prologue1", discoveries: ["S704"], characters: [iris, character("noe", "Noé"), character("zoe", "Zoé")] },
    now: { scenario: "campagne", discoveries: ["sinnoh"], characters: [now, character("zoe", "Zoé", { pokemon: [pokemon("gift", { formId: "U16" })] }), character("lea", "Léa")] },
  };
}

const text = (view: RestorePointView) => pointChanges(view, (formId) => formId).map((change) => change.text);

function open(view: RestorePointView) {
  const adapter = { viewRestorePoint: vi.fn(async () => view), loadIllustration: vi.fn(async () => null) };
  render(<RestorePointExplorer adapter={adapter as unknown as GameAdapter} point={POINT} />);
  return adapter;
}
const lit = () => [...document.querySelectorAll<HTMLElement>(".point-body [data-lit]")].map((element) => element.dataset.spot);
const list = () => within(screen.getByRole("complementary", { name: "Changements depuis ce point" }));

describe("what changed since a restore point", () => {
  it("tells nothing when nothing changed", () => {
    const { before } = everything();
    expect(text({ before, now: structuredClone(before) })).toEqual([]);
  });

  it("tells the table, the sheet, the Pokémon, the bag and the Pokédex, but not a form that follows the season", () => {
    const told = text(everything());
    expect(told.slice(0, 5)).toEqual([
      "Scénario : Prologue 1 (niveau 2) → Campagne (niveau 5)", "La table est allée à Sinnoh (formes de Sinnoh) : coché",
      "Mucuscule de Sinnoh éclos ou rencontré : décoché", "Noé : ne joue plus à la table", "Léa : joue à la table depuis",
    ]);
    for (const line of [
      "Badges : — → Piment", "Histoire : changée", "Illustration : changée", "Expertise : Débutant → Expert",
      "U1 : espèce U1 → U2", "U1 : niveau 5 → 16", "U1 : PV au maximum → 12", "U1 : capacités + Rugissement", "U1 : objet tenu — → Baie Oran",
      "U1 : place équipe, place 1 → équipe, place 2", "U1 : vitamines — → Attaque ×2",
      "Flamme : parti", "U7 : place PC → équipe, place 1", "U16 : passé à Zoé", "U16 : reçu de Iris (équipe, place 1)", "Pika : arrivé (PC)",
      "Potion : 3 → 1", "Baie Oran : 1 → 0", "Super Bonbon : 0 → 2",
      "Pokédex, U1 : possédé → possédé ✨", "Pokédex, U4 : vu → possédé", "Pokédex, U25 : inconnu → possédé",
    ]) expect(told).toContain(line);
    expect(told.join("\n")).not.toMatch(/U540|Poké Ball/);
  });

  it("does not compare what the point is too old to know", () => {
    const { before, now } = everything();
    const [iris] = before.characters;
    const { badges: _badges, capstickUpgrades: _upgrades, teraType: _tera, ...old } = iris;
    const told = text({ before: { ...before, characters: [{ ...old, items: null, pokedex: null }] }, now });
    expect(told.join("\n")).not.toMatch(/Badges|Améliorations|Téra|Potion|Pokédex/);
  });
});

describe("a restore point explored", () => {
  beforeAll(async () => { await loadItems(); });
  afterEach(cleanup);

  it("shows the table as it was, in tabs, and has a place for each change on the page the list leads to", async () => {
    const view = everything();
    const adapter = open(view);
    expect(await screen.findByRole("tab", { name: /La table/ })).toHaveAttribute("aria-selected", "true");
    expect(adapter.viewRestorePoint).toHaveBeenCalledWith(7);
    const changes = pointChanges(view, (formId) => formId);
    const lines = () => list().getAllByRole("button").slice(1);
    expect(lines()).toHaveLength(changes.length);
    // Each one has its own place, on the page a click opens; it alone stands out there.
    expect(new Set(changes.map((change) => change.spot)).size).toBe(changes.length);
    changes.forEach((change, index) => {
      fireEvent.click(lines()[index]);
      expect(lit()).toEqual([change.spot]);
    });
  }, 30000);

  it("makes what the pointer is on stand out, with the tabs that lead to it, and everything with « Tous »", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    open(everything());
    const tab = (name: RegExp) => screen.getByRole("tab", { name });
    await screen.findByRole("tab", { name: /La table/ });
    expect(lit()).toEqual([]);
    fireEvent.mouseEnter(list().getByRole("button", { name: "Potion : 3 → 1" }));
    // The page does not change under the pointer: the tab of the character says where it is.
    expect(lit()).toEqual([]);
    expect(tab(/Iris/)).toHaveAttribute("data-lit");
    expect(tab(/Zoé/)).not.toHaveAttribute("data-lit");
    fireEvent.mouseLeave(list().getByRole("button", { name: "Potion : 3 → 1" }));
    expect(tab(/Iris/)).not.toHaveAttribute("data-lit");

    fireEvent.click(list().getByRole("button", { name: "Potion : 3 → 1" }));
    expect(tab(/Sac/)).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByRole("list", { name: "Sac" })).getByText(/Potion ×3/)).toHaveAttribute("data-lit");
    await waitFor(() => expect(scroll).toHaveBeenCalled());
    // What came since is kept apart.
    expect(within(screen.getByRole("region", { name: "Arrivés depuis ce point" })).getByText(/Super Bonbon ×2/)).toBeInTheDocument();

    const all = list().getByRole("button", { name: /^Tous \(\d+\)$/ });
    fireEvent.mouseEnter(all);
    expect(lit()).toEqual(["iris/sac/Potion", "iris/sac/Baie Oran", "iris/sac/Super Bonbon"].sort((a, b) => lit().indexOf(a) - lit().indexOf(b)));
    fireEvent.mouseLeave(all);
    expect(lit()).toEqual(["iris/sac/Potion"]);
    // A click keeps them all standing out, another one stops it.
    fireEvent.click(all);
    expect(lit()).toHaveLength(3);
    fireEvent.click(all);
    expect(lit()).toEqual([]);

    // The Pokémon as they were, not as they are.
    fireEvent.click(tab(/Équipe/));
    expect(screen.getByRole("article", { name: "Flamme" })).toBeInTheDocument();
    expect(screen.queryByText("Bulbi")).not.toBeInTheDocument();
    fireEvent.click(tab(/Zoé/));
    expect(screen.getByText("Aucun Pokémon dans l'équipe.")).toBeInTheDocument();
    delete (Element.prototype as Partial<Element>).scrollIntoView;
  }, 30000);

  it("says so when nothing changed, or when the point cannot be read", async () => {
    const { before } = everything();
    open({ before, now: structuredClone(before) });
    expect(await screen.findByText("Rien n'a changé depuis.")).toBeInTheDocument();
    cleanup();
    render(<RestorePointExplorer adapter={{ viewRestorePoint: async () => { throw new Error("Point de restauration introuvable."); } } as unknown as GameAdapter} point={POINT} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Point de restauration introuvable.");
  });
});
