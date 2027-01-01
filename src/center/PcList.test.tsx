import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { teamMember, type TeamMember } from "../characters/TeamViews";
import { TestPointerEvent } from "../components/pointerTesting";
import type { OwnedPokemon } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { setPcDisplay } from "../userData";
import { PcList } from "./PcList";
import { pcShown, pcTypes, type PcSort } from "./pcOrder";
import { MOST_WALKING } from "./Promenade";

// The Pokémon of a PC (questionnaire 120): their order, their search and their types; and the same ones walking about, as
// illustrations or as emojis.

const NO_PICTURE = { localFile: null, shinyLocalFile: null, alternateLocalFile: null, shinyAlternateLocalFile: null, drive: null, shinyDrive: null, alternateDrive: null, shinyAlternateDrive: null };

/** A Pokémon of the PC; `day`: the day of December it was caught. */
function stored(formId: string, nameFr: string, types: string[], day: number, pokemon: Partial<OwnedPokemon> = {}, entry: Partial<PokemonEntry> = {}): TeamMember {
  return teamMember(
    {
      id: `p-${formId}-${day}`, formId, nickname: "", sex: "m", level: 5, hp: null, status: null, shiny: false, moves: [], heldItem: null, slot: null, starter: false,
      region: "", createdAt: new Date(Date.UTC(2026, 11, day)).toISOString(), ...pokemon,
    },
    { id: formId, sourceId: formId.slice(1), nameFr, nameEn: null, types, baseStats: null, images: NO_PICTURE, ...entry } as PokemonEntry,
    "debutant", false, null,
  );
}

const members = [
  stored("U25", "Pikachu", ["Électrique"], 3, { level: 12 }, { nameEn: "Pikachu", emoji: "🐭" }),
  stored("U1", "Bulbizarre", ["Plante", "Poison"], 1, { nickname: "Zouzou", level: 30 }, { nameEn: "Bulbasaur", emoji: "🌱" }),
  stored("U130", "Léviator", ["Eau", "Vol"], 5, { level: 12 }, { nameEn: "Gyarados" }),
  stored("U25", "Pikachu", ["Électrique"], 7, { nickname: "Éclair", level: 40 }, { nameEn: "Pikachu", emoji: "🐭" }),
];
const none: ReadonlySet<string> = new Set();

describe("the order of a PC", () => {
  const names = (sort: PcSort, query = "", excluded = none) => pcShown(members, query, excluded, sort).map((member) => member.name);

  it("goes by the day caught, the level, the name, the number or the types; the names decide between equals", () => {
    expect(names("recent")).toEqual(["Éclair", "Léviator", "Pikachu", "Zouzou"]);
    expect(names("old")).toEqual(["Zouzou", "Pikachu", "Léviator", "Éclair"]);
    expect(names("level")).toEqual(["Éclair", "Zouzou", "Léviator", "Pikachu"]);
    expect(names("name")).toEqual(["Éclair", "Léviator", "Pikachu", "Zouzou"]);
    expect(names("number")).toEqual(["Zouzou", "Éclair", "Pikachu", "Léviator"]);
    expect(names("type")).toEqual(["Léviator", "Éclair", "Pikachu", "Zouzou"]);
    // The order of their trainer; what is not in it yet comes first, the latest caught before.
    const own = pcShown(members, "", none, "own", [members[1].pokemon.id, "parti", members[2].pokemon.id]);
    expect(own.map((member) => member.name)).toEqual(["Éclair", "Pikachu", "Zouzou", "Léviator"]);
    // The list given stays as it was.
    expect(members.map((member) => member.name)).toEqual(["Pikachu", "Zouzou", "Léviator", "Éclair"]);
  });

  it("finds a nickname or a species, the closest names first, among the types kept", () => {
    expect(names("recent", "zouzou")).toEqual(["Zouzou"]);
    expect(names("recent", "BULBA")).toEqual(["Zouzou"]);
    expect(names("recent", "leviathor")).toEqual(["Léviator"]);
    expect(names("old", "pika")).toEqual(["Pikachu", "Éclair"]);
    expect(names("recent", "pika", new Set(["Électrique"]))).toEqual([]);
    // One type kept is enough for a Pokémon of two.
    expect(names("recent", "", new Set(["Électrique", "Poison", "Eau"]))).toEqual(["Léviator", "Zouzou"]);
    expect(pcTypes(members)).toEqual(["Eau", "Électrique", "Plante", "Poison", "Vol"]);
  });
});

describe("the list of a PC", () => {
  beforeEach(() => {
    vi.stubGlobal("PointerEvent", TestPointerEvent);
    setPcDisplay({ pcView: "list", pcPictures: true });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(Element.prototype, "animate");
  });

  it("tells an empty PC, without filters", () => {
    render(<PcList members={[]} master={false} onChoose={vi.fn()} />);
    expect(screen.getByText("Aucun Pokémon au PC.")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("chooses one of the list, and keeps the way it shows with the settings", () => {
    const onChoose = vi.fn();
    const { unmount } = render(<PcList members={members} master={false} chosen={members[1].pokemon.id} onChoose={onChoose} />);
    const list = within(screen.getByRole("list", { name: "Pokémon du PC" }));
    expect(list.getAllByRole("button", { pressed: true }).map((tile) => tile.title)).toEqual(["Zouzou (Bulbizarre), niv. 30"]);
    // Its nickname, its level, its species and its types; the species once when it has no nickname.
    expect(list.getByRole("button", { name: /Zouzou/ })).toHaveTextContent(/30ZouzouBulbizarre$/);
    expect(list.getByRole("button", { name: /Léviator/ })).toHaveTextContent(/12Léviator$/);
    expect([...list.getByRole("button", { name: /Zouzou/ }).querySelectorAll<HTMLElement>(".team-view-types img")].map((icon) => icon.title)).toEqual(["Plante", "Poison"]);
    fireEvent.click(list.getByRole("button", { name: /Éclair/ }));
    expect(onChoose).toHaveBeenCalledWith(members[3].pokemon.id);
    expect(screen.queryByRole("checkbox", { name: "Images" })).toBeNull();
    // One button for both: it leads to the other.
    expect(screen.queryByRole("button", { name: "Liste" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Promenade" }));
    expect(screen.queryByRole("button", { name: "Promenade" })).toBeNull();
    expect(screen.getByRole("button", { name: "Liste" })).toHaveTextContent("📋");
    expect(screen.queryByRole("list", { name: "Pokémon du PC" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Images" }));
    unmount();
    render(<PcList members={members} master={false} onChoose={onChoose} />);
    expect(screen.getByRole("group", { name: "Promenade des Pokémon du PC" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Images" })).not.toBeChecked();
  });

  /** The walks started: jsdom draws none. */
  function stubWalks() {
    const walks: Array<{ element: Element; frames: Keyframe[]; duration: number; pause: () => void; play: () => void; cancel: () => void; onfinish: (() => void) | null }> = [];
    Element.prototype.animate = function animate(this: Element, frames: unknown, options: unknown) {
      const walk = { element: this, frames: frames as Keyframe[], duration: (options as { duration: number }).duration, pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), onfinish: null };
      walks.push(walk);
      return walk as unknown as Animation;
    };
    return walks;
  }
  const meadow = () => within(screen.getByRole("group", { name: "Promenade des Pokémon du PC" }));
  /** The picture of one that walks, which is its button; what moves is around it, with its name. */
  const walker = (name: string) => {
    const picture = meadow().getByRole("button", { name });
    return { picture, box: picture.parentElement! };
  };

  it("walks them about: each goes its way after a rest, and stands still under the pointer or with the focus", () => {
    vi.useFakeTimers();
    const walks = stubWalks();
    setPcDisplay({ pcView: "walk" });
    const onChoose = vi.fn();
    const { unmount } = render(<PcList members={members.slice(0, 1)} master={false} onChoose={onChoose} />);
    const { picture: pikachu, box } = walker("Pikachu, niv. 12");
    expect(box).toHaveTextContent("Pikachu · 12");
    expect(box.style.transform).toMatch(/^translate\(/);
    expect(walks).toEqual([]);
    act(() => { vi.advanceTimersByTime(3500); });
    expect(walks).toHaveLength(1);
    expect(walks[0].element).toBe(box);
    expect(walks[0].duration).toBeGreaterThanOrEqual(300);
    expect(box).toHaveAttribute("data-walking");

    // Under the pointer it stops; and goes on once nothing holds it any more.
    fireEvent.pointerEnter(pikachu);
    expect(walks[0].pause).toHaveBeenCalled();
    fireEvent.focus(pikachu);
    fireEvent.pointerLeave(pikachu);
    expect(walks[0].play).not.toHaveBeenCalled();
    fireEvent.blur(pikachu);
    expect(walks[0].play).toHaveBeenCalledTimes(1);

    // Arrived, it stays there, rests, then leaves from there.
    act(() => walks[0].onfinish!());
    expect(box).not.toHaveAttribute("data-walking");
    expect(box.style.transform).toBe(walks[0].frames[1].transform);
    fireEvent.focus(pikachu);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(walks).toHaveLength(1);
    fireEvent.blur(pikachu);
    act(() => { vi.advanceTimersByTime(3500); });
    expect(walks).toHaveLength(2);
    expect(walks[1].frames[0].transform).toBe(walks[0].frames[1].transform);
    fireEvent.click(pikachu);
    expect(onChoose).toHaveBeenCalledWith(members[0].pokemon.id);

    // Gone with the window: nothing moves behind it.
    unmount();
    expect(walks[1].cancel).toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(walks).toHaveLength(2);
  });

  it("looks where it goes, whichever way its illustration looks; the emojis look to the left", () => {
    vi.useFakeTimers();
    const walks = stubWalks();
    setPcDisplay({ pcView: "walk" });
    const [left, right] = [stored("U4", "Salamèche", ["Feu"], 1, {}, { facesRight: false, emoji: "🦎" }), stored("U7", "Carapuce", ["Eau"], 2, {}, { facesRight: true, emoji: "🐢" })];
    // From the middle of the meadow to its right, then to its left.
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    render(<PcList members={[left, right]} master={false} onChoose={vi.fn()} />);
    const turned = () => ["Salamèche, niv. 5", "Carapuce, niv. 5"].map((name) => walker(name).box.hasAttribute("data-turned"));
    const walkTo = (side: number) => {
      random.mockReturnValue(side);
      const before = walks.length;
      act(() => { vi.advanceTimersByTime(3500); });
      expect(walks).toHaveLength(before + 2);
      random.mockReturnValue(0.5);
      act(() => walks.slice(before).forEach((walk) => walk.onfinish!()));
    };
    walkTo(0.9);
    expect(turned()).toEqual([true, false]);
    walkTo(0.1);
    expect(turned()).toEqual([false, true]);
    // Emojis instead: both look to the left.
    fireEvent.click(screen.getByRole("checkbox", { name: "Images" }));
    expect(meadow().getByText("🐢")).toBeInTheDocument();
    walkTo(0.9);
    expect(turned()).toEqual([true, true]);
  });

  it("stands still when the user asks for less motion", () => {
    vi.useFakeTimers();
    const walks = stubWalks();
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" }));
    setPcDisplay({ pcView: "walk" });
    render(<PcList members={members} master={false} onChoose={vi.fn()} />);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(walks).toEqual([]);
    expect(meadow().getAllByRole("button")).toHaveLength(members.length);
  });

  it("walks no more than so many at a time, and says how to see the others", () => {
    setPcDisplay({ pcView: "walk", pcPictures: false });
    const many = Array.from({ length: MOST_WALKING + 3 }, (_, index) => stored(`U${index + 1}`, `Espèce ${index + 1}`, [index < 5 ? "Eau" : "Feu"], 1 + (index % 28), { nickname: `N${index + 1}` }));
    render(<PcList members={many} master={false} onChoose={vi.fn()} />);
    expect(meadow().getAllByRole("button")).toHaveLength(MOST_WALKING);
    expect(screen.getByText(`${MOST_WALKING} Pokémon sur ${MOST_WALKING + 3} se promènent : la recherche, les types et le tri en montrent d'autres.`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filtrer par type" }));
    fireEvent.click(screen.getByRole("button", { name: "Feu" }));
    expect(meadow().getAllByRole("button")).toHaveLength(5);
    expect(screen.queryByText(/se promènent/)).toBeNull();
    cleanup();

    // The ground grows with them, more where less of it shows, as on a phone.
    const ground = (members: TeamMember[], width: number) => {
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width } as DOMRect);
      render(<PcList members={members} master={false} onChoose={vi.fn()} />);
      const found = parseFloat(document.querySelector<HTMLElement>(".pc-ground")!.style.width);
      cleanup();
      return found;
    };
    const sizes = [1, 3, 10, 30, 60, 100].map((count) => ground(many.slice(0, count), 640));
    expect(sizes[0]).toBeGreaterThan(100);
    expect(sizes[0]).toBeLessThan(110);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(new Set(sizes).size).toBe(sizes.length);
    expect(sizes.at(-1)).toBeGreaterThan(250);
    expect(ground(many, 320)).toBeGreaterThan(ground(many, 640));
  });

  it("walks on a virtual grid without the Capstick, in the meadow with it; the mouse pulls the ground by its background", () => {
    setPcDisplay({ pcView: "walk" });
    const { rerender } = render(<PcList members={members} master={false} onChoose={vi.fn()} />);
    const view = screen.getByRole("group", { name: "Promenade des Pokémon du PC" });
    expect(view).toHaveAttribute("data-ground", "grid");
    rerender(<PcList members={members} capstick master={false} onChoose={vi.fn()} />);
    expect(view).toHaveAttribute("data-ground", "meadow");
    view.scrollLeft = 200;
    view.scrollTop = 100;
    const pull = (from: Element, pointerType = "mouse") => {
      fireEvent.pointerDown(from, { pointerId: 1, pointerType, button: 0, clientX: 300, clientY: 300 });
      fireEvent.pointerMove(view, { pointerId: 1, pointerType, clientX: 250, clientY: 320 });
      fireEvent.pointerUp(view, { pointerId: 1, pointerType });
      fireEvent.pointerMove(view, { pointerId: 1, pointerType, clientX: 0, clientY: 0 });
      return [view.scrollLeft, view.scrollTop];
    };
    // One that walks is not the ground; a finger scrolls by itself.
    expect(pull(meadow().getAllByRole("button")[0])).toEqual([200, 100]);
    expect(pull(view.querySelector(".pc-ground")!, "touch")).toEqual([200, 100]);
    expect(pull(view.querySelector(".pc-ground")!)).toEqual([250, 80]);
  });

  it("puts one in another place, among those the types leave, and tells the whole order", () => {
    const onReorder = vi.fn(() => Promise.resolve());
    const ids = members.map(({ pokemon }) => pokemon.id);
    render(<PcList members={members} order={ids} master={false} onChoose={vi.fn()} onReorder={onReorder} />);
    const tiles = () => within(screen.getByRole("list", { name: "Pokémon du PC" })).getAllByRole("button");
    expect(tiles().map((tile) => tile.title.split(",")[0])).toEqual(["Pikachu", "Zouzou (Bulbizarre)", "Léviator", "Éclair (Pikachu)"]);
    fireEvent.click(screen.getByRole("button", { name: "Filtrer par type" }));
    fireEvent.click(screen.getByRole("button", { name: "Plante" }));
    fireEvent.click(screen.getByRole("button", { name: "Poison" }));
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function box(this: Element) {
      const line = this.closest("li");
      const top = line && this.matches(".team-view-tile") ? 100 * [...line.parentElement!.children].indexOf(line) : 0;
      return { left: 0, right: 90, top, bottom: top + (line ? 90 : 900) } as DOMRect;
    });
    fireEvent.pointerDown(tiles()[2], { pointerId: 1, button: 0, clientX: 10, clientY: 210 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 10, clientY: 10 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 10, clientY: 10 });
    // Zouzou, hidden, stays second.
    expect(onReorder).toHaveBeenCalledWith([ids[3], ids[1], ids[0], ids[2]]);
  });
});
