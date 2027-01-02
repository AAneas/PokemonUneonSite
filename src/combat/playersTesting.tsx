/**
 * What the tests of a fight followed by its players share: the page of each player next to that of the game master
 * (src/data/localTesting.ts gives each account its own session), and what a player does on theirs.
 */
import { act, fireEvent, render, waitFor, within } from "@testing-library/react";
import { expect, vi } from "vitest";
import { HOLD_DELAY } from "../components/HoldButton";
import type { TestAccount } from "../data/localTesting";
import { PlayerBattle } from "./PlayerBattle";
import { ofName } from "../domain/words";

export const SLOW = { timeout: 8000 };
export type View = ReturnType<typeof within>;

/** Every page reads the base again at once, as when its tab is shown again. */
export const refresh = () => act(async () => {
  document.dispatchEvent(new Event("visibilitychange"));
  await new Promise((done) => { setTimeout(done, 30); });
});
/** Reads again until it holds. */
export const until = (check: () => unknown) => waitFor(async () => { await refresh(); await check(); }, SLOW);

/** The fight as a member of the table sees it on the page of the table. */
export const openPlayer = ({ adapter }: TestAccount, tableId: string, master = false): View => within(render(<PlayerBattle adapter={adapter} tableId={tableId} master={master} />).container);

/** What the player of a character chooses. */
export const choiceOf = (view: View, name: string) => within(view.getByRole("region", { name: `Choix ${ofName(name)}` }));
/** What the page of the game master says of a character. */
export const seat = (view: View, name: string) => within(view.getByRole("list", { name: "Choix des joueurs" })).getAllByRole("listitem").find((line) => line.textContent?.startsWith(name))?.textContent ?? "";

/** Sends in the first Pokémon of the team, or another one. */
export async function sendsIn(view: View, name: string, pokemon?: RegExp): Promise<void> {
  await until(() => expect(choiceOf(view, name).getByRole("button", { name: "Envoyer en combat" })).toBeInTheDocument());
  if (pokemon) fireEvent.click(choiceOf(view, name).getByRole("radio", { name: pokemon }));
  fireEvent.click(choiceOf(view, name).getByRole("button", { name: "Envoyer en combat" }));
  await choiceOf(view, name).findByText(/✅ ➡️ .* entre en combat/, {}, SLOW);
}

export async function attacks(view: View, name: string, move: RegExp): Promise<void> {
  await until(() => expect(choiceOf(view, name).getByRole("button", { name: move })).toBeInTheDocument());
  fireEvent.click(choiceOf(view, name).getByRole("button", { name: move }));
  fireEvent.click(choiceOf(view, name).getByRole("button", { name: "Valider" }));
  await choiceOf(view, name).findByRole("button", { name: "Changer mon choix" }, SLOW);
}

/** Holds a button long enough for its long click (jsdom has no PointerEvent: without it, the press loses its button). */
export async function hold(button: HTMLElement): Promise<void> {
  vi.stubGlobal("PointerEvent", MouseEvent);
  fireEvent.pointerDown(button, { button: 0 });
  await act(() => new Promise((done) => { setTimeout(done, HOLD_DELAY + 50); }));
  fireEvent.pointerUp(button);
}
