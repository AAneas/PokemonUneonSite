import { beforeEach, describe, expect, it } from "vitest";
import { emptySheet } from "../domain/character";
import { LocalAdapter } from "./localAdapter";

// The illustrations in the browser: the same rules and messages as supabase/migrations/0009_illustrations.sql
// (src/db/illustrations.db.test.ts tries those).

const WEBP = btoa(`RIFF\x10\x00\x00\x00WEBPVP8 ${"\x00".repeat(8)}`);
const DRIVE = "drive:1LYoICWsIbZUGAk6dLdM9x1cdOYjVE051";
const idOf = (ref: string) => ref.slice("fichier:".length);

beforeEach(() => {
  localStorage.clear();
});

describe("the illustrations of the local adapter", () => {
  it("shows a file to its author and the tables of their character, to all once shared; takes reports; lets game masters hide", async () => {
    const adapter = new LocalAdapter();
    const as = async (pseudonyme: string) => { await adapter.signOut(); return adapter.signIn(pseudonyme, ""); };
    const master = await adapter.signUp("Meneuse", "");
    const table = await adapter.createTable(master.id, "La Table");
    await adapter.signOut();
    await adapter.signUp("Inconnu", "");
    await adapter.signOut();
    const player = await adapter.signUp("Joueur", "");
    await adapter.joinTable(player.id, table.inviteCode);

    await expect(adapter.uploadIllustration(btoa("<svg></svg>    "))).rejects.toThrow("L'image doit être au format WebP ou JPEG.");
    const file = await adapter.uploadIllustration(WEBP);
    expect(await adapter.loadIllustration(idOf(file))).toEqual({ data: WEBP, mine: true, shared: false, hidden: false });
    await as("Meneuse");
    await expect(adapter.loadIllustration(idOf(file))).rejects.toThrow("Image introuvable.");

    // Worn by the character of the player, at the table.
    await as("Joueur");
    const draft = await adapter.createCharacter({ tableId: table.id });
    await adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name: "Iris", illustration: file, starter: { pokemonId: "U1", nickname: "", sex: "f", shiny: false } });
    await adapter.completeCharacter(draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] });
    await as("Meneuse");
    expect(await adapter.loadIllustration(idOf(file))).toMatchObject({ data: WEBP, mine: false });
    await as("Inconnu");
    await expect(adapter.loadIllustration(idOf(file))).rejects.toThrow("Image introuvable.");

    await expect(adapter.shareIllustration(idOf(file))).rejects.toThrow("Seul l'auteur d'une image la propose à tous.");
    await as("Joueur");
    await adapter.shareIllustration(idOf(file));
    await as("Inconnu");
    expect((await adapter.listIllustrations()).shared).toEqual([{ ref: file, mine: false }]);
    await adapter.reportIllustration(file);
    await adapter.reportIllustration(DRIVE);
    await expect(adapter.hideIllustration(DRIVE, true)).rejects.toThrow("Seul un meneur masque une illustration.");

    await as("Meneuse");
    expect((await adapter.listIllustrations()).reports).toEqual({ [file]: 1, [DRIVE]: 1 });
    await adapter.hideIllustration(file, true);
    await as("Inconnu");
    expect(await adapter.listIllustrations()).toEqual({ shared: [], hidden: [file], reports: {}, keywords: {} });
    expect(await adapter.loadIllustration(idOf(file))).toMatchObject({ data: null, hidden: true });
    await as("Meneuse");
    await adapter.hideIllustration(file, false);
    expect(await adapter.listIllustrations()).toMatchObject({ hidden: [], reports: { [DRIVE]: 1 } });
  });
});
