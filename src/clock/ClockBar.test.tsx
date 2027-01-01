import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useEffect, useState } from "react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useButtonLabels } from "../buttonLabels";
import { localAccounts, tableOf, type TestAccount } from "../data/localTesting";
import { trainerFight } from "../domain/combat/fightTesting";
import { clockAt } from "../domain/rules/clock";
import type { Character, Table } from "../types";
import { currentUserSettings, endUserSession, setButtonLabels } from "../userData";
import { ClockBar } from "./ClockBar";

// The bar of the hour of a table (V0, step 5), on the local adapter: what each member sees of it, and how a game master sets it.

const MASTER = "Meneuse";
const PLAYER = "Joueur d'Iris";

describe("the bar of the hour of a table", () => {
  let accounts: Record<string, TestAccount>;
  let tableId: string;
  let iris: Character;
  const changed = vi.fn();

  const master = () => accounts[MASTER].adapter;
  const table = async () => (await master().listTables(accounts[MASTER].user.id)).tables[0];

  beforeAll(async () => {
    localStorage.clear();
    accounts = await localAccounts(MASTER, PLAYER);
    const made = await tableOf(accounts, MASTER, { [PLAYER]: { name: "Iris", pokemonId: "U1", nickname: "Bulbi" } });
    tableId = made.tableId;
    iris = made.characters.Iris;
    for (const item of ["Tente", "Miel"]) await master().addItem(tableId, iris.id, item, 1);
  });
  beforeEach(async () => {
    changed.mockClear();
    await master().setTableClock(tableId, clockAt(1, 14));
    await master().setTableClock(tableId, null);
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); endUserSession(); });
  afterAll(() => localStorage.clear());

  /** The page of an account: it reads the table again after each change. */
  function Page({ who }: { who: string }) {
    useButtonLabels();
    const { adapter, user } = accounts[who];
    const [found, setFound] = useState<Table | null>(null);
    const read = useCallback(async () => { setFound((await adapter.listTables(user.id)).tables[0]); }, [adapter, user.id]);
    useEffect(() => { void read(); }, [read]);
    return found && <ClockBar adapter={adapter} table={found} master={who === MASTER} onChanged={() => { changed(); return read(); }} />;
  }
  const open = async (who = MASTER) => {
    render(<Page who={who} />);
    return within(await screen.findByRole("region", { name: "Heure de la table" }));
  };
  const bar = () => screen.getByRole("region", { name: "Heure de la table" });
  const point = (name: string | RegExp) => within(screen.getByRole("group", { name: "Choisir l'heure" })).getByRole("button", { name });
  const choice = () => within(screen.getByRole("form", { name: "Changer l'heure" }));
  /** Where a cursor is on the bar, as a part of it. */
  const at = (cursor: string) => Number((bar().querySelector(cursor) as HTMLElement).style.getPropertyValue("--at"));

  it("shows a player the hour and the day, without anything to press", async () => {
    const shown = await open(PLAYER);
    expect(shown.getByText("🕒 Jour 1, 14 h")).toBeInTheDocument();
    expect(shown.queryByRole("button")).toBeNull();
    // Eight hours after 6 h, out of twenty-four.
    expect(at(".clock-cursor")).toBeCloseTo(8 / 24);
    // From the day at the left to the night at the right, with the pictures of four hours.
    const points = [...bar().querySelectorAll<HTMLElement>(".clock-point")];
    expect(points).toHaveLength(24);
    expect(points.map((one) => Number(one.style.getPropertyValue("--at")))).toEqual(Array.from({ length: 24 }, (_, index) => index / 24));
    expect(points.filter((one) => one.textContent).map((one) => `${one.textContent} ${one.title}`)).toEqual([
      "🌅 6 h : le jour se lève", "☀️ 12 h : midi", "🌇 18 h : la nuit tombe", "🌙 0 h : minuit",
    ]);
  });

  it("lets a game master click on one of the 24 hours, and waits for the word", async () => {
    await open();
    expect(screen.getByRole("group", { name: "Choisir l'heure" }).querySelectorAll("button")).toHaveLength(24);
    fireEvent.click(point("20 h"));
    expect(choice().getByLabelText("Jour")).toHaveValue(1);
    expect(choice().getByLabelText("Heure")).toHaveDisplayValue("🌙 20 h");
    expect(choice().getByText("dans 6 h")).toBeInTheDocument();
    expect([at(".clock-cursor.is-chosen"), at(".clock-cursor:not(.is-chosen)")]).toEqual([14 / 24, 8 / 24]);
    expect((await table()).clock).toBe(clockAt(1, 14));
    fireEvent.click(choice().getByRole("button", { name: "Mettre à cette heure" }));
    expect(await screen.findByRole("button", { name: "🕒 Jour 1, 20 h" })).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
    expect(at(".clock-cursor")).toBeCloseTo(14 / 24);
    expect((await table()).clock).toBe(clockAt(1, 20));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("takes an hour that is over to be that of the next day, and goes back only when the day says so", async () => {
    await open();
    fireEvent.click(point("9 h"));
    expect(choice().getByLabelText("Jour")).toHaveValue(2);
    expect(choice().getByText("dans 19 h")).toBeInTheDocument();
    fireEvent.change(choice().getByLabelText("Jour"), { target: { value: "1" } });
    expect(choice().getByText("5 h plus tôt")).toBeInTheDocument();
    fireEvent.change(choice().getByLabelText("Heure"), { target: { value: "2" } });
    expect(choice().getByText("12 h plus tôt")).toBeInTheDocument();
    fireEvent.change(choice().getByLabelText("Jour"), { target: { value: "4" } });
    expect(choice().getByText("dans 2 jours et 12 h")).toBeInTheDocument();
    fireEvent.submit(screen.getByRole("form"));
    expect(await screen.findByRole("button", { name: "🕒 Jour 4, 2 h" })).toBeInTheDocument();
    expect((await table()).clock).toBe(clockAt(4, 2));
  });

  it("lets a game master choose the hour the game day changes at, at once and without moving the clock", async () => {
    await master().setTableClock(tableId, clockAt(3, 2));
    await open();
    expect(screen.queryByLabelText("Changement du jour de jeu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "🕒 Jour 3, 2 h" }));
    const start = () => screen.getByLabelText("Changement du jour de jeu");
    expect(start()).toHaveDisplayValue("Minuit");
    // The hours to choose among come in the order of a game day.
    const hours = () => [...choice().getByLabelText("Heure").querySelectorAll("option")].map((one) => one.textContent);
    expect([hours()[0], hours()[6], hours()[23]]).toEqual(["🌙 0 h", "☀️ 6 h", "🌙 23 h"]);
    expect([...start().querySelectorAll("option")].map((one) => one.textContent)).toEqual(["Minuit", "Début de la journée (6 h)"]);
    fireEvent.change(start(), { target: { value: "6" } });
    expect(await screen.findByRole("button", { name: "🕒 Jour 2, 2 h" })).toBeInTheDocument();
    expect(await table()).toMatchObject({ clock: clockAt(3, 2), dayStart: 6 });
    expect([hours()[0], hours()[23]]).toEqual(["☀️ 6 h", "🌙 5 h"]);
    // The day chosen is the one this hour makes: three in the morning still is the day 2.
    expect(choice().getByLabelText("Jour")).toHaveValue(2);
    fireEvent.change(choice().getByLabelText("Heure"), { target: { value: "3" } });
    expect(choice().getByText("dans 1 h")).toBeInTheDocument();
    fireEvent.change(choice().getByLabelText("Heure"), { target: { value: "6" } });
    expect(choice().getByText("20 h plus tôt")).toBeInTheDocument();
    fireEvent.change(start(), { target: { value: "0" } });
    expect(await screen.findByRole("button", { name: "🕒 Jour 3, 2 h" })).toBeInTheDocument();
    expect(await table()).toMatchObject({ clock: clockAt(3, 2), dayStart: 0 });
  });

  it("opens from the hour written under the bar, and closes without changing anything", async () => {
    await open();
    const label = () => screen.getByRole("button", { name: "🕒 Jour 1, 14 h" });
    expect(label()).toHaveAttribute("title", "Choisir une autre heure");
    fireEvent.click(label());
    expect(label()).toHaveAttribute("aria-expanded", "true");
    expect(choice().getByText("l'heure actuelle")).toBeInTheDocument();
    expect(choice().getByRole("button", { name: "Mettre à cette heure" })).toBeDisabled();
    fireEvent.submit(screen.getByRole("form"));
    fireEvent.keyDown(choice().getByLabelText("Jour"), { key: "Escape" });
    expect(screen.queryByRole("form")).toBeNull();
    fireEvent.click(label());
    fireEvent.click(choice().getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("form")).toBeNull();
    fireEvent.click(label());
    fireEvent.click(label());
    expect(screen.queryByRole("form")).toBeNull();
    expect(changed).not.toHaveBeenCalled();
    expect((await table()).clock).toBe(clockAt(1, 14));
  });

  it("walks along the hours with the arrows, one of them only on the way of the Tab key", async () => {
    await open();
    const points = within(screen.getByRole("group", { name: "Choisir l'heure" })).getAllByRole("button");
    expect(points.filter((one) => one.tabIndex === 0).map((one) => one.title)).toEqual(["14 h"]);
    const go = (key: string) => {
      fireEvent.keyDown(document.activeElement!, { key });
      return (document.activeElement as HTMLElement).title;
    };
    act(() => point("14 h").focus());
    expect([go("ArrowRight"), go("ArrowLeft"), go("ArrowLeft"), go("ArrowLeft"), go("a")]).toEqual(["15 h", "14 h", "13 h", "12 h : midi", "12 h : midi"]);
    act(() => point("5 h").focus());
    expect([go("ArrowRight"), go("ArrowLeft")]).toEqual(["6 h : le jour se lève", "5 h"]);
  });

  it("proposes an hour after a fight, to a game master only, who may turn it down", async () => {
    const fight = async () => {
      const draft = trainerFight(iris);
      const [{ id, version }] = await master().startBattles(tableId, [draft]);
      await master().saveBattle(id, version, { ...draft.save, step: "fin" });
    };
    await fight();
    const shown = await open(PLAYER);
    expect(shown.queryByText(/\+1 h/)).toBeNull();
    cleanup();
    await open();
    const offer = () => within(screen.getByRole("group", { name: "Après le combat : avancer l'heure ?" }));
    expect(offer().getByRole("button", { name: "⏩ +1 h" })).toHaveAttribute("title", "Après le combat : Jour 1, 15 h");
    fireEvent.click(offer().getByRole("button", { name: "⏩ +1 h" }));
    expect(await screen.findByRole("button", { name: "🕒 Jour 1, 15 h" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /avancer l'heure/ })).toBeNull();
    cleanup();
    await fight();
    await open();
    fireEvent.click(offer().getByRole("button", { name: "Ne pas avancer l'heure" }));
    await waitFor(() => expect(screen.queryByRole("group", { name: /avancer l'heure/ })).toBeNull());
    expect(await table()).toMatchObject({ clock: clockAt(1, 15), clockOffer: null });
  });

  it("proposes an hour when the table changes zone", async () => {
    await master().setTableZone(tableId, "R1");
    await open();
    const offer = within(screen.getByRole("group", { name: "Après le trajet : avancer l'heure ?" }));
    fireEvent.click(offer.getByRole("button", { name: "⏩ +1 h" }));
    expect(await screen.findByRole("button", { name: "🕒 Jour 1, 15 h" })).toBeInTheDocument();
    expect(await table()).toMatchObject({ zone: "R1", clock: clockAt(1, 15), clockOffer: null });
  });

  it("proposes eight hours after a rest at the camp, and says what a refusal does", async () => {
    await accounts[PLAYER].adapter.proposeCamp(tableId, iris.id, { food: "Miel", effects: [], score: 50 });
    await master().answerCamp(tableId, iris.id, true);
    await open();
    const offer = within(screen.getByRole("group", { name: "Après le repos au camp : avancer l'heure ?" }));
    expect(offer.getByRole("button", { name: "⏩ +8 h" })).toHaveAttribute("title", "Après le repos au camp : Jour 1, 22 h");
    expect(offer.getByRole("button", { name: "Ne pas avancer l'heure" })).toHaveAttribute("title", "Ne pas avancer l'heure : les personnages au camp jouent de nouveau");
    // The offer does not prevent from choosing another hour.
    fireEvent.click(point("6 h : le jour se lève"));
    fireEvent.click(choice().getByRole("button", { name: "Mettre à cette heure" }));
    expect(await screen.findByRole("button", { name: "🕒 Jour 2, 6 h" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /avancer l'heure/ })).toBeNull();
    expect((await master().listTableCharacters(tableId)).map((one) => one.resting)).toEqual([false]);
  });

  it("says why the hour did not change, and keeps the choice", async () => {
    await open();
    vi.spyOn(accounts[MASTER].adapter, "setTableClock").mockRejectedValue(new Error("Seul un meneur de la table change l'heure."));
    fireEvent.click(point("20 h"));
    fireEvent.submit(screen.getByRole("form"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Seul un meneur de la table change l'heure.");
    expect(screen.getByRole("form", { name: "Changer l'heure" })).toBeInTheDocument();
    expect(changed).not.toHaveBeenCalled();
  });

  it("waits for the migration 0026: a word for a game master, nothing for a player", async () => {
    const { clock: _clock, clockOffer: _offer, ...before } = await table();
    const old = render(<ClockBar adapter={master()} table={before} master={false} onChanged={changed} />);
    expect(old.container).toBeEmptyDOMElement();
    old.rerender(<ClockBar adapter={master()} table={before} master onChanged={changed} />);
    expect(bar()).toHaveTextContent("L'heure de la table attend la mise à jour de la base (migration 0026).");
    expect(within(bar()).queryByRole("button")).toBeNull();
  });

  it("keeps its points small when the buttons are written with their name", async () => {
    setButtonLabels("label");
    expect(currentUserSettings().buttonLabels).toBe("label");
    await open();
    await waitFor(() => expect(document.documentElement.dataset.buttonLabels).toBe("label"));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(bar().querySelector("[data-label]")).toBeNull();
  });
});
