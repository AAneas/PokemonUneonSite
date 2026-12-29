import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { statsAtLevel } from "../domain/rules/stats";
import { EditPokemonButton, Matchups, showsMatchups, statName, StatsTable, statusChoices, StatusPicker } from "./teamPieces";

// The pieces every card of a team shares (demands of 28/12/2026): the statuses a type may get, the matchups gathered by
// multiplier, the names of the statistics shorter and shorter, « Modifier le Pokémon » written or as a pencil.

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the statuses a game master may give a Pokémon", () => {
  it("leaves out those its types cannot get, and keeps the one it has", () => {
    const all = ["Brûlure", "Gel", "Paralysie", "Poison", "Poison grave", "Sommeil"];
    expect(statusChoices(["Normal"])).toEqual(all);
    expect(statusChoices(["Feu", "Vol"])).toEqual(all.filter((status) => status !== "Brûlure"));
    expect(statusChoices(["Glace"])).toEqual(all.filter((status) => status !== "Gel"));
    expect(statusChoices(["Eau", "Électrique"])).toEqual(all.filter((status) => status !== "Paralysie"));
    expect(statusChoices(["Poison", "Vol"])).toEqual(["Brûlure", "Gel", "Paralysie", "Sommeil"]);
    // A status it already has, whatever its types: still listed, to be seen as chosen.
    expect(statusChoices(["Feu"], "Brûlure")).toEqual(all);
    expect(statusChoices(["Poison"], "Poison grave")).toEqual(["Brûlure", "Gel", "Paralysie", "Poison grave", "Sommeil"]);
  });

  it("is picked among the large labels where it is shown, « — » for none", () => {
    const onChange = vi.fn();
    const { rerender } = render(<StatusPicker label="Bubu" value="" types={["Feu"]} onChange={onChange} />);
    const button = screen.getByRole("button", { name: "Statut de Bubu : aucun" });
    expect(button).toHaveTextContent("—");
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(button);
    const list = screen.getByRole("listbox", { name: "Statut" });
    // No burn for a Pokémon of fire; no word in the list, the labels only.
    expect(within(list).getAllByRole("option").map((option) => option.getAttribute("aria-label")))
      .toEqual(["Aucun statut", "Gel", "Paralysie", "Poison", "Poison grave", "Sommeil"]);
    expect(within(list).getByRole("option", { name: "Aucun statut" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(within(list).getByRole("option", { name: "Gel" }));
    expect(onChange).toHaveBeenLastCalledWith("Gel");
    expect(screen.queryByRole("listbox")).toBeNull();

    rerender(<StatusPicker label="Bubu" value="Gel" types={["Feu"]} onChange={onChange} />);
    const frozen = screen.getByRole("button", { name: "Statut de Bubu : Gel" });
    // Closed by Échap, then by a press anywhere else.
    fireEvent.click(frozen);
    expect(within(screen.getByRole("listbox")).getByRole("option", { name: "Gel" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(frozen);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).toBeNull();
    // « — » takes the status away.
    fireEvent.click(frozen);
    fireEvent.click(screen.getByRole("option", { name: "Aucun statut" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });
});

describe("the weaknesses, resistances and immunities of a card", () => {
  it("is shown to a game master and from « Avancé » on", () => {
    expect(showsMatchups("debutant", false)).toBe(false);
    expect(showsMatchups("confirme", false)).toBe(false);
    expect(showsMatchups("avance", false)).toBe(true);
    expect(showsMatchups("expert", false)).toBe(true);
    expect(showsMatchups("debutant", true)).toBe(true);
  });

  it("gathers the types of each line by multiplier, the nearest to 1 first", () => {
    // Dracaufeu: fire and flying.
    const { container } = render(<Matchups types={["Feu", "Vol"]} master={false} />);
    const groupsOf = (label: string) => {
      const row = [...container.querySelectorAll(".matchups-row")].find((one) => one.querySelector("dt")?.textContent === label)!;
      return [...row.querySelectorAll(".matchup-group")].map((group) => ({
        multiplier: group.querySelector("small")?.textContent ?? "",
        types: [...group.querySelectorAll(".matchup")].map((type) => type.getAttribute("title")!.replace(/ ×.*$/, "")).sort(),
      }));
    };
    expect(groupsOf("Faiblesses")).toEqual([
      { multiplier: "×2", types: ["Eau", "Électrique"].sort() },
      { multiplier: "×4", types: ["Roche"] },
    ]);
    expect(groupsOf("Résistances")).toEqual([
      { multiplier: "×½", types: ["Acier", "Combat", "Feu", "Fée"].sort() },
      { multiplier: "×¼", types: ["Insecte", "Plante"] },
    ]);
    // An immunity has no multiplier to write.
    expect(groupsOf("Immunités")).toEqual([{ multiplier: "", types: ["Sol"] }]);
    // Read aloud as it is seen: a group, its multiplier, then the next.
    const spoken = container.querySelector(".matchups-row:nth-child(2) dd")!.getAttribute("aria-label")!;
    expect(spoken).toMatch(/^Résistances : .+ ×½ ; .+ ×¼$/);
    expect(spoken.indexOf("×½")).toBeLessThan(spoken.indexOf("Plante"));
  });

  it("shows nothing for a Pokémon without a type", () => {
    const { container } = render(<Matchups types={[]} master={false} />);
    expect(container.querySelector(".matchups")).toBeNull();
  });
});

describe("the statistics as a table", () => {
  const stats = statsAtLevel([78, 84, 78, 109, 85, 100], 36);
  const heads = () => [...document.querySelectorAll(".stats-fit-table th")].map((head) => head.textContent);
  /** A table laid out: 8 pixels a letter, in a place `width` pixels wide. */
  const laidOut = (width: number) => {
    const fits = (element: Element) => element.classList.contains("stats-fit");
    vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) { return fits(this) ? width : 0; });
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(function (this: Element) {
      return fits(this) ? [...this.querySelectorAll("th")].reduce((sum, head) => sum + (head.textContent ?? "").length * 8, 0) : 0;
    });
  };

  it("writes each name in full where it holds", () => {
    laidOut(500);
    render(<StatsTable stats={stats} />);
    expect(heads()).toEqual(["PV", "Attaque", "Défense", "Attaque spéciale", "Défense spéciale", "Vitesse"]);
    expect([...document.querySelectorAll(".stats-fit-table td")].map((cell) => Number(cell.textContent))).toEqual(
      [stats.hp, stats.attack, stats.defense, stats.specialAttack, stats.specialDefense, stats.speed],
    );
    expect(document.querySelector(".stats-fit")).toHaveAttribute("data-fit", "0");
  });

  it("shortens « spéciale » first, then « Atq spé » and « Def spé », then keeps the initials only", () => {
    laidOut(400);
    render(<StatsTable stats={stats} />);
    expect(heads()).toEqual(["PV", "Attaque", "Défense", "Attaque spé.", "Défense spé.", "Vitesse"]);
    cleanup();
    laidOut(300);
    render(<StatsTable stats={stats} />);
    expect(heads()).toEqual(["PV", "Attaque", "Défense", "Atq spé", "Def spé", "Vitesse"]);
    // The full name stays under the pointer.
    expect(screen.getByRole("columnheader", { name: "Atq spé" })).toHaveAttribute("title", "Attaque spéciale");
    cleanup();
    laidOut(100);
    render(<StatsTable stats={stats} />);
    expect(heads()).toEqual(["PV", "A", "D", "As", "Ds", "V"]);
    expect(document.querySelector(".stats-fit")).toHaveAttribute("data-fit", "3");
  });

  it("gives the same names to the other views of the statistics", () => {
    expect((["hp", "attack", "defense", "specialAttack", "specialDefense", "speed"] as const).map((key) => statName(key, 2)))
      .toEqual(["PV", "Attaque", "Défense", "Atq spé", "Def spé", "Vitesse"]);
    expect(statName("specialDefense", 0)).toBe("Défense spéciale");
    expect(statName("specialAttack", 3)).toBe("As");
  });
});

describe("« Modifier le Pokémon »", () => {
  it("is written where the card is wide, a pencil where it is narrow, with the same name for a screen reader", () => {
    const onEdit = vi.fn();
    const { rerender } = render(<EditPokemonButton onEdit={onEdit} />);
    const written = screen.getByRole("button", { name: "Modifier le Pokémon" });
    expect(written).toHaveTextContent("Modifier le Pokémon");
    expect(written).not.toHaveAttribute("title");
    rerender(<EditPokemonButton onEdit={onEdit} compact className="team-card-edit" />);
    const pencil = screen.getByRole("button", { name: "Modifier le Pokémon" });
    expect(pencil).toHaveTextContent("📝");
    expect(pencil).toHaveAttribute("title", "Modifier le Pokémon");
    expect(pencil).toHaveClass("pokemon-edit", "compact", "team-card-edit");
    fireEvent.click(pencil);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });
});
