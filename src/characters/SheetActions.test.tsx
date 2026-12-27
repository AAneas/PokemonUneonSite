import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameAdapter } from "../data/gameAdapter";
import { emptySheet } from "../domain/character";
import type { Character, Table, TableEvent } from "../types";
import { DICE_FLASH_MS, DiceBox } from "./SheetActions";

const table: Table = { id: "table", name: "Table de Chen", inviteCode: "ABC", ownerId: "chen", updatedAt: "", capstickObtained: false };
const character = {
  id: "iris", userId: "iris", ownerName: "Iris", npc: false, draft: false, sheet: { ...emptySheet(null), name: "Iris" }, ptdr: 0,
  expertise: "aucune", nuzlocke: false, title: null, tableIds: [table.id], activeIn: [table.id], pokemon: [], createdAt: "", updatedAt: "",
} as unknown as Character;

/** Dice that give the values told, in order. */
function dice(...values: number[]) {
  const rollDice = vi.fn(async (tableId: string | null, characterId: string, sides: number, label: string, secret: boolean): Promise<TableEvent> => ({
    id: 1, tableId, type: "dice", secret, authorId: "iris", authorName: "Iris", characterId,
    payload: { sides, value: values.shift(), label, characterName: "Iris" }, createdAt: "",
  } as TableEvent));
  render(<DiceBox adapter={{ rollDice } as unknown as GameAdapter} character={character} tables={[table]} contextTable={table.id} masteredTables={[]} />);
  const box = within(screen.getByRole("region", { name: "Dés" }));
  return {
    rollDice,
    result: () => box.getByRole("status", { name: "Résultat du dé" }),
    die: () => box.getByRole("button", { name: "Lancer le dé" }),
    ball: () => box.getByRole("button", { name: "d100 (capture)" }),
    star: () => box.getByRole("button", { name: "d1000 (chromaticité)" }),
    faces: () => box.getByRole("spinbutton", { name: "Faces" }),
  };
}

describe("the dice of a sheet", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("shows the number alone, left of the die, and tells the rest under the pointer", async () => {
    const box = dice(4);
    expect(box.result()).toBeEmptyDOMElement();
    fireEvent.click(box.die());
    await waitFor(() => expect(box.result()).toHaveTextContent(/^4$/));
    expect(box.result()).toHaveAttribute("title", "d6 : 4 — annoncé à « Table de Chen »");
    // Left of the die: before it in the row.
    expect(box.result().compareDocumentPosition(box.die()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.result().parentElement).toBe(box.die().parentElement);
  });

  it("turns the 🌟 yellow for a moment when it rolls a shiny, and only then", async () => {
    const box = dice(776, 777);
    fireEvent.click(box.star());
    await waitFor(() => expect(box.result()).toHaveTextContent(/^776$/));
    expect(box.star()).not.toHaveClass("dice-flash-shiny");
    // From here on the clock is in the hands of the test: the roll and what follows it are run to their end at once,
    // so that the moment of the colour does not depend on how busy the machine is.
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(box.star());
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(box.result()).toHaveTextContent(/^777$/);
    expect(box.star()).toHaveClass("dice-flash-shiny");
    expect(box.ball()).not.toHaveClass("dice-flash-capture");
    act(() => { vi.advanceTimersByTime(DICE_FLASH_MS - 50); });
    expect(box.star()).toHaveClass("dice-flash-shiny");
    act(() => { vi.advanceTimersByTime(100); });
    expect(box.star()).not.toHaveClass("dice-flash-shiny");
    // The number stays.
    expect(box.result()).toHaveTextContent(/^777$/);
  });

  it("turns the Poké Ball green for a moment above 89", async () => {
    const box = dice(89, 90);
    fireEvent.click(box.ball());
    await waitFor(() => expect(box.result()).toHaveTextContent(/^89$/));
    expect(box.ball()).not.toHaveClass("dice-flash-capture");
    fireEvent.click(box.ball());
    await waitFor(() => expect(box.result()).toHaveTextContent(/^90$/));
    expect(box.ball()).toHaveClass("dice-flash-capture");
    expect(box.rollDice).toHaveBeenLastCalledWith(table.id, character.id, 100, "capture", false);
  });

  it("keeps the colours for the two buttons: a plain die of a thousand faces that rolls 777 has none", async () => {
    const box = dice(777);
    fireEvent.change(box.faces(), { target: { value: "1000" } });
    fireEvent.click(box.die());
    await waitFor(() => expect(box.result()).toHaveTextContent(/^777$/));
    expect(box.star()).not.toHaveClass("dice-flash-shiny");
  });
});
