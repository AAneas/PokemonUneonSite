import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RestorePointsDialog, { restorePointLabel } from "./RestorePoints";
import { RpcError } from "./data/rpc";
import type { GameAdapter } from "./data/gameAdapter";
import type { RestorePoint, Table } from "./types";

const TABLE: Table = { id: "t1", name: "Table de Chen", inviteCode: "ABC", ownerId: "chen", updatedAt: "", capstickObtained: false, scenario: "campagne" };
// Written in the time of the reader: the same labels, whatever the time zone of who runs this.
const at = (hour: number, minute: number) => new Date(2026, 11, 26, hour, minute).toISOString();
const POINTS: RestorePoint[] = [
  { id: 3, tableId: "t1", reason: "character_removed", payload: { characterName: "Iris" }, createdAt: at(15, 30) },
  { id: 2, tableId: "t1", reason: "evolution", payload: { characterName: "Iris", from: "Bulbizarre", to: "Herbizarre" }, createdAt: at(14, 3) },
];

function open(listRestorePoints: () => Promise<RestorePoint[]>, restoreTable: (id: number) => Promise<Table> = async () => TABLE) {
  const viewRestorePoint = vi.fn(async (_id: number): Promise<never> => { throw new RpcError("La base de données n'est pas à jour.", "PGRST202"); });
  const adapter = { listRestorePoints: vi.fn(listRestorePoints), restoreTable: vi.fn(restoreTable), viewRestorePoint };
  const onClose = vi.fn();
  const onRestored = vi.fn();
  render(<RestorePointsDialog adapter={adapter as unknown as GameAdapter} table={TABLE} onClose={onClose} onRestored={onRestored} />);
  return { adapter, onClose, onRestored };
}

const rows = () => within(screen.getByRole("list", { name: "Points de restauration" })).getAllByRole("listitem");

describe("The restore points of a table", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("names a point by its moment, and before what it was made", () => {
    expect(restorePointLabel(POINTS[1])).toBe("26/12/2026 à 14:03 — avant l'évolution de Bulbizarre en Herbizarre (Iris)");
    expect(restorePointLabel({ ...POINTS[0], reason: "autre" as RestorePoint["reason"] })).toBe("26/12/2026 à 15:30");
  });

  it("lists the points of the table, the latest first, in a window that closes", async () => {
    const { adapter, onClose } = open(async () => POINTS);
    expect(screen.getByRole("dialog", { name: "Points de restauration — Table de Chen" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Chargement des points de restauration…");
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(adapter.listRestorePoints).toHaveBeenCalledWith("t1");
    expect(rows().map((row) => row.textContent)).toEqual([
      "26/12/2026 à 15:30 — avant le retrait de Iris de la tableExplorerRevenir🗑️",
      "26/12/2026 à 14:03 — avant l'évolution de Bulbizarre en Herbizarre (Iris)ExplorerRevenir🗑️",
    ]);
    // The cross, the Escape key or a click beside the window closes it.
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.mouseDown(document.querySelector(".account-overlay")!);
    fireEvent.mouseDown(screen.getByRole("dialog"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("says so when the table has no point yet", async () => {
    open(async () => []);
    expect(await screen.findByText("Aucun point de restauration pour le moment.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Revenir" })).not.toBeInTheDocument();
  });

  it("goes back to a point once confirmed, then reads the points again", async () => {
    const after: RestorePoint[] = [{ id: 4, tableId: "t1", reason: "restore", payload: { pointAt: at(14, 3) }, createdAt: at(16, 0) }, ...POINTS];
    const lists = [POINTS, after];
    const { adapter, onRestored } = open(async () => lists.shift() ?? after);
    await waitFor(() => expect(rows()).toHaveLength(2));

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(within(rows()[1]).getByRole("button", { name: "Revenir" }));
    // The question says to which point, and what goes back.
    expect(confirm.mock.calls[0][0]).toContain("Revenir au point du 26/12/2026 à 14:03 — avant l'évolution de Bulbizarre en Herbizarre (Iris) ?");
    expect(confirm.mock.calls[0][0]).toContain("Les données de la table « Table de Chen » redeviennent celles de ce moment");
    expect(confirm.mock.calls[0][0]).toContain("ainsi que la fiche, l'équipe et le PC, les PtdR, le sac et le Pokédex de chacun de ses personnages");
    expect(confirm.mock.calls[0][0]).toContain("La rencontre en cours ne change pas.");
    expect(adapter.restoreTable).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(within(rows()[1]).getByRole("button", { name: "Revenir" }));
    expect(await screen.findByRole("status")).toHaveTextContent("La table est revenue au point du 26/12/2026 à 14:03.");
    expect(adapter.restoreTable).toHaveBeenCalledWith(2);
    expect(onRestored).toHaveBeenCalledTimes(1);
    // The state before the return is a point too: the return may be undone.
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows()[0]).toHaveTextContent("26/12/2026 à 16:00 — avant le retour au point du 26/12/2026 à 14:03");
    expect(within(rows()[0]).getByRole("button", { name: "Revenir" })).toBeEnabled();
  });

  it("deletes a point once confirmed, and says when the base cannot yet", async () => {
    const lists = [POINTS, POINTS.slice(1)];
    const { adapter, onRestored } = open(async () => lists.shift() ?? POINTS.slice(1));
    const remove = vi.fn().mockRejectedValueOnce(new RpcError("absente", "PGRST202")).mockResolvedValue(undefined);
    Object.assign(adapter, { deleteRestorePoint: remove });
    await waitFor(() => expect(rows()).toHaveLength(2));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const click = () => fireEvent.click(within(rows()[0]).getByRole("button", { name: "Supprimer" }));
    click();
    expect(confirm.mock.calls[0][0]).toMatch(/^Supprimer le point du .*Il ne sera plus possible d'y revenir/s);
    expect(remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    click();
    expect(await screen.findByRole("alert")).toHaveTextContent("attend la migration 0020");
    await waitFor(() => expect(within(rows()[0]).getByRole("button", { name: "Supprimer" })).toBeEnabled());
    click();
    expect(await screen.findByRole("status")).toHaveTextContent(/est supprimé\.$/);
    expect(remove).toHaveBeenLastCalledWith(POINTS[0].id);
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(onRestored).not.toHaveBeenCalled();
  });

  it("opens a point to explore it, says when the base cannot yet, and comes back to the list", async () => {
    const { adapter, onClose } = open(async () => POINTS);
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.click(within(rows()[1]).getByRole("button", { name: "Explorer" }));
    expect(screen.getByRole("dialog", { name: "Point du 26/12/2026 à 14:03 — avant l'évolution de Bulbizarre en Herbizarre (Iris)" })).toBeInTheDocument();
    expect(await screen.findByRole("alert", {}, { timeout: 8000 })).toHaveTextContent("Mise à jour de la base à faire : explorer un point attend la migration 0019.");
    expect(adapter.viewRestorePoint).toHaveBeenCalledWith(2);
    // Escape goes back to the list first; so does its button, and the return itself.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(rows()).toHaveLength(2);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(rows()[1]).getByRole("button", { name: "Explorer" }));
    fireEvent.click(screen.getByRole("button", { name: "↩️ Tous les points" }));
    expect(rows()).toHaveLength(2);
    fireEvent.click(within(rows()[1]).getByRole("button", { name: "Explorer" }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "⏪ Revenir à ce point" }));
    expect(await screen.findByText("La table est revenue au point du 26/12/2026 à 14:03.")).toBeInTheDocument();
    expect(adapter.restoreTable).toHaveBeenCalledWith(2);
    expect(rows()).toHaveLength(2);
  }, 20000);

  it("shows why a return failed, and leaves the list as it is", async () => {
    const { onRestored } = open(async () => POINTS, async () => { throw new Error("Seul un meneur de la table peut revenir à un point de restauration."); });
    await waitFor(() => expect(rows()).toHaveLength(2));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(within(rows()[0]).getByRole("button", { name: "Revenir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Seul un meneur de la table peut revenir à un point de restauration.");
    expect(onRestored).not.toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(rows()).toHaveLength(2);
    await waitFor(() => expect(within(rows()[0]).getByRole("button", { name: "Revenir" })).toBeEnabled());
  });

  it("says that the database is to update when it has no restore point yet, and shows any other failure", async () => {
    open(async () => { throw new RpcError("La base de données n'est pas à jour.", "PGRST202"); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Mise à jour de la base à faire : les points de restauration ne sont pas encore disponibles (migration 0011).");
    expect(screen.getByText("Aucun point de restauration pour le moment.")).toBeInTheDocument();
  });

  it("shows any other failure to read the points", async () => {
    open(async () => { throw new Error("Seul un meneur de la table voit ses points de restauration."); });
    expect(await screen.findByRole("alert")).toHaveTextContent("Seul un meneur de la table voit ses points de restauration.");
  });
});
