import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { LocalAdapter } from "./data/localAdapter";
import { localAccounts, tableOf, withoutDrops } from "./data/localTesting";
import { endUserSession } from "./userData";

// The map of the zone and the Smartphone in the site (V0, step 7): what a player does on the page of their table, from the terrain to
// the scanner, to the map of the region, to the Pokédex of a zone and back.

const MASTER = "Meneuse";
const PLAYER = "Joueur d'Iris";
/** The pages of a table are loaded on demand, and its journal is read again every few seconds. */
const SLOW = { timeout: 8000 };
const SESSION_KEY = "capture-styler.session";
const TERRAIN = "🌿 Bourg Saint Fines-Herbes";

/** What someone does in another tab: this one is hidden meanwhile, then shown again, and reads the base at once. */
async function elsewhere(act: () => Promise<unknown>) {
  const session = sessionStorage.getItem(SESSION_KEY)!;
  const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act();
  sessionStorage.setItem(SESSION_KEY, session);
  hidden.mockRestore();
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("the map of the zone and the Smartphone on the page of a table", () => {
  beforeEach(() => withoutDrops());
  afterEach(async () => {
    await new LocalAdapter().signOut();
    localStorage.clear();
    endUserSession();
    vi.restoreAllMocks();
  });

  const openTable = async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Personnages de la table (Uneon)" }, SLOW));
    // The first time, the code of the terrain is read as well.
    return screen.findByRole("region", { name: TERRAIN }, { timeout: 20_000 });
  };
  const phone = () => within(screen.getByRole("dialog", { name: /^Smartphone/ }));
  const press = (name: string | RegExp) => fireEvent.click(phone().getByRole("button", { name }));

  it("leads a player from the terrain to a shop, to the region, to the Pokémon of a zone, and back to the table", async () => {
    const accounts = await localAccounts(MASTER, PLAYER);
    await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1" } });
    await accounts[PLAYER].adapter.currentUser();
    const terrain = within(await openTable());
    fireEvent.click(await terrain.findByRole("button", { name: "Marché" }, SLOW));
    fireEvent.click(await screen.findByRole("button", { name: "Quitter le magasin" }, SLOW));

    fireEvent.click(terrain.getByRole("button", { name: "Smartphone" }));
    expect(await screen.findByRole("dialog", { name: "Smartphone d'Iris" }, SLOW)).toBeInTheDocument();
    press("Carte");
    fireEvent.click(await phone().findByRole("button", { name: "Marché" }, SLOW));
    // The Smartphone closes, and the shop opens.
    expect(await screen.findByRole("button", { name: "Quitter le magasin" }, SLOW)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: /^Smartphone/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quitter le magasin" }));

    fireEvent.click(terrain.getByRole("button", { name: "Smartphone" }));
    press("Carte");
    fireEvent.click(await phone().findByRole("tab", { name: "🌍 Région" }, SLOW));
    press("Bourg Saint Fines-Herbes");
    press("📕 Pokémon de la zone");
    // The Pokédex of the character, on this habitat alone.
    const back = await screen.findByRole("button", { name: "Retour à la table" }, SLOW);
    await waitFor(() => expect(document.querySelector(".pokedex-list-header")).toHaveTextContent("Bourg Saint Fines-Herbes"), SLOW);
    fireEvent.click(back);
    expect(await screen.findByRole("region", { name: TERRAIN }, SLOW)).toBeInTheDocument();
  }, 40_000);

  it("scans the wild Pokémon of the terrain, whose types its panel then shows", async () => {
    const accounts = await localAccounts(MASTER, PLAYER);
    const { tableId, characters: { Iris: iris } } = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1" } });
    await accounts[PLAYER].adapter.currentUser();
    const terrain = within(await openTable());
    await elsewhere(async () => {
      await accounts[MASTER].adapter.setTableZone(tableId, "R1");
      await accounts[MASTER].adapter.startChosenEncounter(tableId, { characterId: iris.id, zone: "R1", place: "herbes", formId: "0019", level: 3, sex: "m", shiny: false, types: ["Normal"], restricted: false });
    });
    const panel = () => within(screen.getByRole("region", { name: "🌿 Rencontre" }));
    await waitFor(() => expect(panel().getByRole("button", { name: "📱 Scanner" })).toBeInTheDocument(), SLOW);
    fireEvent.click(await terrain.findByRole("button", { name: "Rattata sauvage, rencontré par Iris" }, SLOW));
    fireEvent.click(terrain.getByRole("button", { name: "📱 Scanner" }));
    // The one met comes first, then the two in sight on the map.
    const rows = within(await screen.findByRole("list", { name: "Pokémon en vue" }, SLOW)).getAllByRole("button");
    expect(rows).toHaveLength(3);
    fireEvent.click(rows[0]);
    expect(await phone().findByText(/par rapport à l'équipe d'Iris\.$/, {}, SLOW)).toBeInTheDocument();
    await waitFor(() => expect(panel().queryByRole("button", { name: "📱 Scanner" })).toBeNull(), SLOW);
    press("📕 Ouvrir sa fiche");
    expect(await screen.findByRole("button", { name: "Retour à la table" }, SLOW)).toBeInTheDocument();
  }, 40_000);
});
