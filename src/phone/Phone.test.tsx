import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SEASON_NAMES, seasonLetter } from "../data/seasonForms";
import type { SeenFighter } from "../domain/combat/sharedBattle";
import type { Encounter, MapPokemon, SharedBattle, Table } from "../types";
import { givenTo, PHONE_APPS, type PhoneServices } from "./apps";
import Phone from "./Phone";

// The Smartphone of a character (V0, step 7): its first page, what closes it, what each app receives; then its scanner. Its map is
// tested on the local adapter (MapApp.test.tsx), its place on the page of the table with the whole site (App.map.test.tsx).

const SLOW = { timeout: 8000 };
const table = { id: "t1", name: "Uneon", zone: "R1", clock: (2 * 24 + 21) * 60 } as Table;
const met = { id: "rencontre", state: "active", formId: "U4", level: 3, sex: "f", shiny: false, types: [], typesKnown: false } as unknown as Encounter;

afterEach(cleanup);

describe("the Smartphone of a character", () => {
  const closed = vi.fn();
  const pokedex = vi.fn();
  const scan = vi.fn(async () => undefined);
  const services = (changes: Partial<PhoneServices> = {}): PhoneServices => ({
    team: { name: "Iris", pokemon: [{ formId: "U1", level: 5 }] }, pokedex, sight: { encounters: [met], battles: [], pokemon: [], scan }, places: {} as PhoneServices["places"], ...changes,
  });
  const phone = (given: PhoneServices, first: "scanner" | null = null) => <Phone title="Smartphone d'Iris" table={table} services={given} first={first} onClose={closed} />;
  const open = (given = services(), first: "scanner" | null = null) => render(phone(given, first));
  afterEach(() => { closed.mockReset(); pokedex.mockReset(); scan.mockReset(); scan.mockImplementation(async () => undefined); });

  it("tells the hour, the day and the season, and has its apps on its first page", () => {
    open();
    const dialog = screen.getByRole("dialog", { name: "Smartphone d'Iris" });
    expect(dialog).toHaveFocus();
    expect(dialog.querySelector(".phone-clock")).toHaveTextContent(`🌙 Jour 3, 21 h · ${SEASON_NAMES[seasonLetter()]}`);
    expect(within(dialog).getAllByRole("listitem").map((one) => one.textContent)).toEqual(["📕Pokédex", "🔍Scanner", "🗺️Carte"]);
    expect(within(dialog).getByRole("button", { name: "Accueil du Smartphone" })).toBeDisabled();
  });

  it("closes with its cross, with Échap and with a click beside it, and gives the focus back to its button; the page under it stays still", () => {
    const opener = document.body.appendChild(document.createElement("button"));
    opener.focus();
    const page = open();
    expect(document.documentElement.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Fermer le Smartphone" }));
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.mouseDown(document.querySelector(".phone-overlay")!);
    expect(closed).toHaveBeenCalledTimes(3);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(closed).toHaveBeenCalledTimes(3);
    page.unmount();
    expect(opener).toHaveFocus();
    expect(document.documentElement.style.overflow).toBe("");
    opener.remove();
  });

  it("leads to the Pokédex of the character, opens an app, and comes back to its first page", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Pokédex" }));
    expect(pokedex).toHaveBeenCalledWith();
    fireEvent.click(screen.getByRole("button", { name: "Scanner" }));
    expect(await screen.findByRole("list", { name: "Pokémon en vue" }, SLOW)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Smartphone d'Iris : Scanner" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Accueil du Smartphone" }));
    expect(screen.getByRole("dialog", { name: "Smartphone d'Iris" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Carte" })).toBeInTheDocument();
  });

  it("gives an app what its manifest asks for, and nothing else", () => {
    const given = services();
    expect(Object.fromEntries(PHONE_APPS.map((app) => [app.name, Object.keys(givenTo(app, given)).sort()])))
      .toEqual({ Pokédex: ["pokedex"], Scanner: ["pokedex", "sight", "team"], Carte: ["places", "pokedex"] });
  });

  describe("its scanner", () => {
    const fighter = (changes: Partial<SeenFighter>): SeenFighter => ({ id: "f1", name: "Étourmi sauvage", side: "adversaires", level: 4, species: "0396", place: "terrain", statuses: [], stages: [], tags: [], ...changes });
    const rows = () => within(screen.getByRole("list", { name: "Pokémon en vue" })).getAllByRole("button");

    it("scans the wild Pokémon met, tells its types and how strong it is beside the team, then opens its page", async () => {
      const page = open(services(), "scanner");
      const row = await screen.findByRole("button", { name: /Brindibou.*sauvage|sauvage.*Niv\. 3/ }, SLOW);
      fireEvent.click(row);
      expect(await screen.findByText("Lecture des types…", undefined, SLOW)).toBeInTheDocument();
      expect(scan).toHaveBeenCalledWith(expect.objectContaining({ from: { encounterId: "rencontre" }, species: "U4" }));
      // The page reads the encounter again: its types are known from now on.
      page.rerender(phone(services({ sight: { encounters: [{ ...met, typesKnown: true, types: ["Feu"] }], battles: [], pokemon: [], scan } }), "scanner"));
      expect(screen.queryByText("Lecture des types…")).toBeNull();
      expect(screen.getByText(/par rapport à l'équipe d'Iris\.$/)).toBeInTheDocument();
      // Caught meanwhile, or gone: what was scanned stays on the screen.
      page.rerender(phone(services({ sight: { encounters: [], battles: [], pokemon: [], scan } }), "scanner"));
      fireEvent.click(screen.getByRole("button", { name: "📕 Ouvrir sa fiche" }));
      expect(pokedex).toHaveBeenCalledWith({ pokemonId: "U4" });
      fireEvent.click(screen.getByRole("button", { name: "← Autres Pokémon en vue" }));
      expect(screen.getByText("Aucun Pokémon en vue.")).toBeInTheDocument();
    });

    it("scans one that waits on the map, before anyone meets it", async () => {
      const waiting: MapPokemon = { id: "visible", formId: "U7", level: 9, sex: "m", shiny: true, types: null };
      const page = open(services({ sight: { encounters: [], battles: [], pokemon: [waiting], scan } }), "scanner");
      fireEvent.click(await screen.findByRole("button", { name: /sauvage.*Niv\. 9|Niv\. 9.*sauvage/ }, SLOW));
      expect(scan).toHaveBeenCalledWith(expect.objectContaining({ from: { pokemonId: "visible" }, species: "U7", shiny: true }));
      expect(await screen.findByText("Lecture des types…", undefined, SLOW)).toBeInTheDocument();
      page.rerender(phone(services({ sight: { encounters: [], battles: [], pokemon: [{ ...waiting, types: ["Eau"] }], scan } }), "scanner"));
      expect(screen.queryByText("Lecture des types…")).toBeNull();
      expect(screen.getByText(/par rapport à l'équipe d'Iris\.$/)).toBeInTheDocument();
    });

    it("asks the base for nothing it knows, and compares no Pokémon to its own team", async () => {
      const fight = { id: "combat", mine: ["iris"], ended: false, encounterId: null, shown: { fighters: [
        fighter({ types: ["Normal", "Vol"] }), fighter({ id: "f2", name: "Titi", side: "joueurs", owner: "iris", species: "U1", types: ["Plante"] }),
      ] } } as unknown as SharedBattle;
      open(services({ sight: { encounters: [], battles: [fight], pokemon: [], scan } }), "scanner");
      await screen.findByText("Titi", undefined, SLOW);
      expect(rows().map((one) => one.querySelector("small")!.textContent)).toEqual(["Niv. 4 · votre équipe", "Niv. 4 · adversaire"]);
      fireEvent.click(rows()[0]);
      expect(screen.getByRole("heading", { name: /^Titi/ })).toBeInTheDocument();
      expect(screen.queryByText(/par rapport à l'équipe/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "← Autres Pokémon en vue" }));
      fireEvent.click(rows()[1]);
      expect(await screen.findByText(/par rapport à l'équipe d'Iris\.$/, undefined, SLOW)).toBeInTheDocument();
      expect(scan).not.toHaveBeenCalled();
    });

    it("does not reach a Pokémon out of sight, and says why a scan failed", async () => {
      const fight = { id: "combat", mine: ["iris"], ended: false, encounterId: null, shown: { fighters: [fighter({ tags: ["Prépare Vol (hors d'atteinte)"] }), fighter({ id: "f3" })] } } as unknown as SharedBattle;
      scan.mockRejectedValue(new Error("Ce Pokémon n'est pas visible : le scanner ne le voit pas."));
      open(services({ sight: { encounters: [], battles: [fight], pokemon: [], scan } }), "scanner");
      await screen.findByText(/hors de vue/, undefined, SLOW);
      expect(rows().map((one) => (one as HTMLButtonElement).disabled)).toEqual([true, false]);
      fireEvent.click(rows()[1]);
      expect(await screen.findByRole("alert")).toHaveTextContent("Ce Pokémon n'est pas visible");
      expect(rows()).toHaveLength(2);
    });
  });
});
