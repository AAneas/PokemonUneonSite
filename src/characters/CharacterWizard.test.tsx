import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalAdapter } from "../data/localAdapter";
import { resetOfficials } from "../data/pokemonData";
import type { Character, Table, TableMembership } from "../types";
import { emptySheet, withStarter } from "../domain/character";
import { CharacterWizard } from "./CharacterWizard";

/** The official Pokémon are loaded on demand: slow when every test runs at once. */
const SLOW = { timeout: 8000 };

/** A wizard for a player who already has a character (`first` false), or none; a game master with `master`. */
async function wizard({ master = false, first = false, discoveries = [] as string[] } = {}) {
  const adapter = new LocalAdapter();
  const user = await adapter.signUp("Iris", "motdepasse-123");
  const draft = await adapter.createCharacter({});
  const table: Table = {
    id: "8f14e45f-ceea-467f-a0e6-7b3c5d2e1f00", name: "Table", inviteCode: "ABC", ownerId: "autre", updatedAt: "", capstickObtained: false,
    scenario: "campagne", discoveries,
  };
  const memberships: TableMembership[] = master ? [{ tableId: table.id, userId: user.id, role: "mj" } as TableMembership] : [];
  const done = { ...draft, id: "fait", draft: false } as Character;
  render(
    <CharacterWizard
      adapter={adapter}
      draft={{ ...draft, sheet: { ...draft.sheet, tableId: table.id } }}
      tables={[table]}
      memberships={memberships}
      userId={user.id}
      characters={first ? [draft] : [draft, done]}
      onFinished={vi.fn()}
      onAbandoned={vi.fn()}
    />,
  );
  fireEvent.click(within(screen.getByRole("navigation", { name: "Étapes de la création" })).getByRole("button", { name: /Premier Pokémon/ }));
}

const list = () => screen.getByRole("list", { name: "Pokémon de départ" });
const names = () => within(list()).getAllByRole("button").map((button) => button.querySelector(".starter-name")?.textContent);

function search(text: string, origin?: string) {
  if (origin) fireEvent.change(screen.getByLabelText("Origine"), { target: { value: origin } });
  fireEvent.change(screen.getByLabelText("Rechercher"), { target: { value: text } });
}

describe("the first Pokémon of a character", () => {
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    resetOfficials();
  });

  it("gives a Pokémon the sex its name tells, and its twin of the other sex for the other one", async () => {
    await wizard();
    search("miaouss", "uneon");
    fireEvent.click(within(list()).getByRole("button", { name: /Miaouss mâle/ }));
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    await waitFor(() => expect(within(chosen).getByRole("radio", { name: "♂️ Mâle" })).toBeChecked());
    fireEvent.click(within(chosen).getByRole("radio", { name: "♀️ Femelle" }));
    await waitFor(() => expect(within(screen.getByLabelText("Pokémon choisi")).getByRole("heading")).toHaveTextContent(/Miaouss femelle/));
    expect(within(screen.getByLabelText("Pokémon choisi")).getByRole("radio", { name: "♀️ Femelle" })).toBeChecked();
    // Only a game master makes it shiny.
    expect(within(screen.getByLabelText("Pokémon choisi")).queryByRole("button", { name: "Chromatique" })).not.toBeInTheDocument();
  }, 20000);

  it("takes the form of night instead of the form of day with the emoji beside its name", async () => {
    await wizard();
    search("évoli de jour", "uneon");
    fireEvent.click(within(list()).getByRole("button", { name: /Évoli de jour/ }));
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    const sun = within(chosen).getByRole("button", { name: "Prendre plutôt Évoli de nuit" });
    expect(sun).toHaveTextContent("☀️");
    fireEvent.click(sun);
    expect(await within(screen.getByLabelText("Pokémon choisi")).findByRole("button", { name: "Prendre plutôt Évoli de jour" })).toHaveTextContent("🌙");
  }, 20000);

  it("puts the forms of day and of night in one box, without saying so, the form of night taken by its picture", async () => {
    await wizard();
    search("évoli", "uneon");
    const box = () => within(list()).getAllByRole("button").find((button) => button.classList.contains("day-night"))!;
    expect(box().querySelector(".starter-name")?.textContent).toBe("Évoli");
    expect(box().querySelectorAll(".starter-art")).toHaveLength(2);
    // The types of day until a form is chosen; those of night once its picture is clicked.
    expect(box()).not.toHaveClass("night-chosen");
    fireEvent.click(box().querySelector(".starter-art.night")!);
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    await waitFor(() => expect(within(chosen).getByRole("heading")).toHaveTextContent(/Évoli de nuit/));
    expect(box()).toHaveClass("night-chosen");
    expect(box()).toHaveAttribute("aria-pressed", "true");
    // A click on the name keeps the form chosen in the box.
    fireEvent.click(box().querySelector(".starter-name")!);
    expect(box()).toHaveClass("night-chosen");
  }, 20000);

  it("lets a game master make the first Pokémon shiny", async () => {
    await wizard({ master: true });
    search("bulbizarre", "uneon");
    fireEvent.click(within(list()).getAllByRole("button")[0]);
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    const shiny = within(chosen).getByRole("button", { name: "Chromatique" });
    expect(shiny).toHaveTextContent("🌟");
    expect(shiny).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(shiny);
    expect(within(screen.getByLabelText("Pokémon choisi")).getByRole("button", { name: "Chromatique" })).toHaveAttribute("aria-pressed", "true");
  }, 20000);

  it("forces the 777 for a game master making their own character, who may still refuse the shiny", async () => {
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Iris", "motdepasse-123");
    const table = await adapter.createTable(user.id, "Table");
    const { tables, memberships } = await adapter.listTables(user.id);
    const draft = await adapter.createCharacter({ tableId: table.id });
    const sheet = withStarter({ ...emptySheet(table.id), name: "Iris" }, { pokemonId: "U1", nickname: "", sex: "f", shiny: true });
    const saved = await adapter.saveCharacter(draft.id, sheet);
    // Never 777 by chance: only the 🌟 makes it shiny.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const onFinished = vi.fn();
    render(
      <CharacterWizard adapter={adapter} draft={saved} tables={tables} memberships={memberships} userId={user.id}
        characters={[saved]} onFinished={onFinished} onAbandoned={vi.fn()} />,
    );
    fireEvent.click(within(screen.getByRole("navigation", { name: "Étapes de la création" })).getByRole("button", { name: /Récapitulatif/ }));
    fireEvent.click(screen.getByRole("button", { name: "Créer le personnage" }));
    const offer = await screen.findByRole("dialog", { name: "Votre Pokémon de départ s'avère être chromatique, cela vous convient-il ?" }, SLOW);
    // Its shiny colours, and under them its usual ones, which the pointer shows instead (the style sheet does it).
    const sources = (within: Element) => [".shiny-compare-shiny", ".shiny-compare-usual img"].map((selector) => within.querySelector(selector)?.getAttribute("src"));
    await waitFor(() => expect(sources(offer).every(Boolean)).toBe(true), SLOW);
    expect(sources(offer)[0]).not.toBe(sources(offer)[1]);
    expect(offer.querySelector(".shiny-compare-usual")).toHaveAttribute("aria-hidden", "true");
    // A click shows it large, as in the Pokédex, with the same two pictures; a click again closes it.
    fireEvent.click(within(offer).getByRole("button", { name: /^Agrandir l'illustration de / }));
    const large = screen.getByRole("dialog", { name: /^Illustration de / });
    expect(large.querySelector(".shiny-compare")).toBeInTheDocument();
    expect(sources(large)[0]).not.toBe(sources(large)[1]);
    fireEvent.click(large);
    expect(screen.queryByRole("dialog", { name: /^Illustration de / })).not.toBeInTheDocument();
    fireEvent.click(within(offer).getByRole("button", { name: "Non" }));
    await waitFor(() => expect(onFinished).toHaveBeenCalled());
    expect(onFinished.mock.calls[0][0].pokemon[0].shiny).toBe(false);
    expect((await adapter.listCharacters())[0].pokemon[0].shiny).toBe(false);
    vi.restoreAllMocks();
  }, 20000);

  it("finds a first Pokémon whose name is mistyped, or written as it is heard", async () => {
    await wizard();
    search("miaouss", "uneon");
    const found = names();
    expect(found.length).toBeGreaterThan(0);
    // Two letters swapped, a letter missing, and the name as it is heard (request of 28/12/2026).
    for (const typed of ["Miaosus", "Miaous", "Myaousse"]) {
      search(typed, "uneon");
      expect(names()).toEqual(found);
    }
    // Under four letters, only the names that hold the search.
    search("mia", "uneon");
    expect(names()).toEqual(expect.arrayContaining(found as string[]));
    search("mai", "uneon");
    expect(within(list()).queryByRole("button", { name: /Miaouss/ })).not.toBeInTheDocument();
  });

  it("offers the forms of Sinnoh once the table went there, Mucuscule de Sinnoh and Kraknoix de Kalos once met", async () => {
    await wizard();
    search("", "sinnoh");
    expect(screen.getByText("Aucun Pokémon de départ ne correspond.")).toBeInTheDocument();
    search("kraknoix", "uneon");
    expect(names()).toEqual(["Kraknoix"]);
  });

  it("offers them to a table that discovered them", async () => {
    await wizard({ discoveries: ["sinnoh", "U328K"] });
    search("", "sinnoh");
    expect(names()).toContain("Machoc");
    expect(names()).not.toContain("Mucuscule");
    search("kraknoix", "uneon");
    expect(names()).toEqual(["Kraknoix", "Kraknoix de Kalos"]);
  });

  it("offers the forms of this role-play of an official Pokémon as a surprise, a new pre-evolution by what it comes before", async () => {
    await wizard({ first: true });
    search("tropius");
    fireEvent.click(within(list()).getByRole("button", { name: /Tropius/ }));
    const dialog = await screen.findByRole("dialog", { name: "Une forme régionale" });
    expect(dialog).not.toHaveTextContent("forme officielle");
    const [official, petiplant] = within(dialog).getAllByRole("button");
    expect(official).toHaveTextContent("Tropius");
    // Until the mouse goes over it: a « ? » in a circle, no type, and what it comes before.
    expect(petiplant).toHaveClass("mystery");
    expect(petiplant.querySelector(".mystery-mark")).toHaveTextContent("?");
    expect(petiplant.querySelector(".starter-name .when-hidden")).toHaveTextContent("Pré-évolution de Tropius de Uneon");
    expect(petiplant.querySelector(".starter-name .when-shown")).toHaveTextContent("Petiplant");
    fireEvent.click(petiplant);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByLabelText("Pokémon choisi", {}, SLOW)).toHaveTextContent("Petiplant");
  }, 20000);

  it("filters by types as the Pokédex does, and offers Sinnoh as an origin once a table of the player went there", async () => {
    await wizard();
    expect(within(screen.getByLabelText("Origine")).queryByRole("option", { name: "Sinnoh" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Filtrer par type/ }));
    const menu = screen.getByRole("group", { name: "Filtrer par type" });
    fireEvent.click(within(menu).getByRole("button", { name: "Aucun type" }));
    expect(screen.getByText("Aucun Pokémon de départ ne correspond.")).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("button", { name: "Feu" }));
    expect(names().length).toBeGreaterThan(0);
    expect(within(list()).getAllByRole("button").every((button) => button.querySelector(".starter-types img[title='Feu']"))).toBe(true);
  }, 20000);

  it("gives the species alone as nickname, and shows the chosen Pokémon large with a click", async () => {
    await wizard();
    search("miaouss", "uneon");
    fireEvent.click(within(list()).getByRole("button", { name: /Miaouss mâle/ }));
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    expect(within(chosen).getByLabelText("Surnom")).toHaveAttribute("placeholder", "Miaouss");
    expect(within(chosen).queryByText("Sexe")).not.toBeInTheDocument();
    const zoom = await within(chosen).findByRole("button", { name: /^Agrandir l'illustration de / }, SLOW);
    fireEvent.click(zoom);
    const large = screen.getByRole("dialog", { name: /^Illustration de / });
    fireEvent.click(large);
    expect(screen.queryByRole("dialog", { name: /^Illustration de / })).not.toBeInTheDocument();
  }, 20000);

  it("lists the official Pokémon only for the very first character, by family unless « Ordre officiel » is ticked", async () => {
    await wizard({ first: true });
    expect(screen.queryByLabelText("Origine")).not.toBeInTheDocument();
    const byFamily = names();
    expect(byFamily.indexOf("Pichu")).toBeLessThan(byFamily.indexOf("Sabelette"));
    // Métamorph at its place in the Pokédex, no longer first.
    expect(byFamily.indexOf("Métamorph")).toBeGreaterThan(byFamily.indexOf("Magicarpe"));
    expect(byFamily.indexOf("Métamorph")).toBeLessThan(byFamily.indexOf("Évoli"));
    const order = screen.getByRole("button", { name: "Ordre officiel" });
    expect(order).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(order);
    expect(order).toHaveAttribute("aria-pressed", "true");
    const national = names();
    expect(national.indexOf("Pichu")).toBeGreaterThan(national.indexOf("Sabelette"));
    expect(screen.getByText("N'importe quel Pokémon non évolué, légendaire, fabuleux, paradoxe, ou Ultra-chimère, ni Type:0")).toBeInTheDocument();
  });

  it("puts four regional forms in two rows of two, and keeps only the species in the nickname", async () => {
    await wizard({ first: true });
    search("magicarpe");
    fireEvent.click(within(list()).getByRole("button", { name: /Magicarpe/ }));
    const dialog = await screen.findByRole("dialog", { name: "Des formes régionales" });
    expect(within(dialog).getByRole("list")).toHaveClass("two-by-two");
    const forms = within(dialog).getAllByRole("button");
    expect(forms).toHaveLength(4);
    const river = forms.find((button) => button.querySelector(".starter-name")?.textContent?.startsWith("Magicarpe de rivière femelle"));
    fireEvent.click(river!);
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    expect(within(chosen).getByLabelText("Surnom")).toHaveAttribute("placeholder", "Magicarpe");
  }, 20000);

  it("finds the twin of the other sex among the forms of this role-play, even when the list shows the official ones only", async () => {
    await wizard({ first: true });
    search("hippopotas");
    fireEvent.click(within(list()).getByRole("button", { name: /Hippopotas/ }));
    const dialog = await screen.findByRole("dialog", { name: "Des formes régionales" });
    expect(within(dialog).getByRole("list")).not.toHaveClass("two-by-two");
    const male = within(dialog).getAllByRole("button").find((button) => button.querySelector(".starter-name")?.textContent?.startsWith("Hippopotas mâle"));
    fireEvent.click(male!);
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    fireEvent.click(within(chosen).getByRole("radio", { name: "♀️ Femelle" }));
    await waitFor(() => expect(within(screen.getByLabelText("Pokémon choisi")).getByRole("heading")).toHaveTextContent(/Hippopotas femelle/));
  }, 20000);

  it("draws the signs of Nidoran as emoji, and leaves them out of its nickname", async () => {
    await wizard({ first: true });
    search("nidoran");
    expect(names()).toEqual(expect.arrayContaining(["Nidoran\u2640\uFE0F", "Nidoran\u2642\uFE0F"]));
    fireEvent.click(within(list()).getByRole("button", { name: /Nidoran\u2640/ }));
    const dialog = await screen.findByRole("dialog", { name: "Une forme régionale" });
    expect(dialog).toHaveTextContent("Nidoran\u2640\uFE0F");
    fireEvent.click(within(dialog).getAllByRole("button")[0]);
    const chosen = await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    expect(within(chosen).getByLabelText("Surnom")).toHaveAttribute("placeholder", "Nidoran");
  }, 20000);

  it("lists every origin at once with the forms of a species side by side, the official one first", async () => {
    await wizard();
    const all = names();
    expect(all.slice(0, 3)).toEqual(["Bulbizarre", "Bulbizarre de Uneon", "Salamèche"]);
    expect(all.slice(-3)).toEqual(["Poltchageist", "Poltchageist de Uneon", "Packdeux"]);
    // A new pre-evolution has no region to tell: no official Pokémon has its name.
    expect(all).toContain("Petiplant");
    // One origin alone: no region either.
    search("", "uneon");
    expect(names().slice(0, 2)).toEqual(["Bulbizarre", "Salamèche"]);
  }, 20000);

  it("finds a Pokémon by the name of what it evolves into", async () => {
    await wizard();
    // « rb »: Arbok, which Abo becomes; Herbizarre, which Bulbizarre becomes.
    search("rb", "official");
    await waitFor(() => expect(names()).toEqual(expect.arrayContaining(["Abo", "Bulbizarre"])), SLOW);
    expect(names()).not.toContain("Salamèche");
    // A new pre-evolution is found by the species it comes before.
    search("tropius", "uneon");
    expect(names()).toEqual(["Petiplant"]);
  }, 20000);

  it("always fills the sex, drawn by the share of females of the species, also when the games give it none", async () => {
    await wizard();
    vi.spyOn(Math, "random").mockReturnValue(0.3);
    // One Bulbizarre in eight is a female: 0.3 draws a male.
    search("bulbizarre", "official");
    fireEvent.click(within(list()).getByRole("button", { name: /Bulbizarre/ }));
    await screen.findByLabelText("Pokémon choisi", {}, SLOW);
    const chosen = () => within(screen.getByLabelText("Pokémon choisi"));
    await waitFor(() => expect(chosen().getByRole("radio", { name: "♂️ Mâle" })).toBeChecked(), SLOW);
    // Magnéti has no sex in the official games: here it is a male or a female like the others, one chance in two.
    search("magnéti", "official");
    fireEvent.click(within(list()).getByRole("button", { name: /Magnéti/ }));
    await waitFor(() => expect(chosen().getByRole("heading")).toHaveTextContent("Magnéti"));
    await waitFor(() => expect(chosen().getByRole("radio", { name: "♀️ Femelle" })).toBeChecked());
    expect(chosen().getByRole("radio", { name: "♂️ Mâle" })).not.toBeChecked();
    expect(screen.getByLabelText("Pokémon choisi")).not.toHaveTextContent(/asexué/i);
    vi.restoreAllMocks();
  }, 20000);

  it("marks the missing name of the trainer in the summary", async () => {
    await wizard();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Étapes de la création" })).getByRole("button", { name: /Récapitulatif/ }));
    expect(await screen.findByText(/\[nom manquant\]/)).toBeInTheDocument();
    expect(screen.queryByText(/à écrire/)).not.toBeInTheDocument();
  }, 20000);
});
