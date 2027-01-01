/**
 * The story of the scene notes of a table (migration 0027), told once to both adapters: that of the browser
 * (localAdapter.scene.test.ts) and that of the base, on the migrations kept in memory (src/db/scene.db.test.ts). The same notes, in
 * the same order, with the same messages. Every text here is invented: those of the scenario are in no file of the site.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  NO_NOTE, NOTE_CHANGED, NOTE_GONE, NOTE_TEXT_MAX, NOTE_TITLE_MAX, NOTES_CHANGED, NOTES_FOR_MASTERS, NOTES_MAX, NOTHING_TO_TELL, TOO_MANY_NOTES,
} from "../domain/rules/sceneNotes";
import type { Scenario, SceneNote, SceneNoteDraft, Table, TableEvent } from "../types";
import type { GameAdapter } from "./gameAdapter";
import { NOTE_MOVED_ON } from "./rpc";

export interface SceneStage {
  /** The adapter of an account, created the first time it is called for, signed in. */
  as: (pseudonyme: string) => Promise<GameAdapter>;
  /** How many notes of a table are still kept, whoever may read them. */
  kept: (tableId: string) => Promise<number>;
  close: () => Promise<void>;
}

const BLANK: SceneNoteDraft = { scenario: "campagne", zone: "V1", title: "Sans titre", spoken: "", secret: "" };

export function tellSceneStory(name: string, open: () => Promise<SceneStage>): void {
  describe(name, () => {
    let stage: SceneStage;
    let table: Table;
    let other: Table;
    let second: string;
    let journal: TableEvent[];
    /** A note of the other table. */
    let elsewhere: string;

    const MASTER = "Meneuse";
    const SECOND = "Second meneur";
    const PLAYER = "Joueuse";
    const STRANGER = "Inconnu";
    // Always asked for just before a call: the browser has one session at a time.
    const as = (pseudonyme: string) => stage.as(pseudonyme);
    const read = async (pseudonyme = MASTER, tableId = table.id) => (await as(pseudonyme)).listSceneNotes(tableId);
    const write = async (draft: Partial<SceneNoteDraft>, id: string | null = null, version: number | null = null, pseudonyme = MASTER, tableId = table.id) =>
      (await as(pseudonyme)).saveSceneNote(tableId, id, { ...BLANK, ...draft }, version);
    const bring = async (drafts: SceneNoteDraft[], replace: boolean, pseudonyme = MASTER) => (await as(pseudonyme)).importSceneNotes(table.id, drafts, replace);
    /** « campagne V1 1 Arrivée au village (v1) » for each note, in the order given. */
    const told = (notes: SceneNote[]) => notes.map((note) => `${note.scenario} ${note.zone || "général"} ${note.position} ${note.title} (v${note.version})`);
    const at = (zone: string) => async (pseudonyme = MASTER) => (await read(pseudonyme)).filter((note) => note.zone === zone);
    const named = async (title: string) => {
      const found = (await read()).find((note) => note.title === title);
      if (!found) throw new Error(`Note inconnue : ${title}.`);
      return found;
    };

    beforeAll(async () => {
      stage = await open();
      const master = await as(MASTER);
      const owner = (await master.currentUser())!.id;
      table = await master.createTable(owner, "Uneon");
      other = await master.createTable(owner, "Autre table");
      for (const member of [SECOND, PLAYER]) {
        const adapter = await as(member);
        const { id } = (await adapter.currentUser())!;
        await adapter.joinTable(id, table.inviteCode);
        if (member === SECOND) second = id;
      }
      await (await as(MASTER)).promoteToMaster(table.id, second);
      await as(STRANGER);
      journal = await (await as(PLAYER)).listTableEvents(0, table.id);
    });
    afterAll(() => stage.close());

    it("is empty at first, and for the game masters of the table only", async () => {
      expect(await read()).toEqual([]);
      expect(await read(SECOND)).toEqual([]);
      for (const nobody of [PLAYER, STRANGER]) {
        await expect(read(nobody)).rejects.toThrow(NOTES_FOR_MASTERS);
        await expect(write({ title: "Indiscrétion" }, null, null, nobody)).rejects.toThrow(NOTES_FOR_MASTERS);
        await expect((await as(nobody)).deleteSceneNote(table.id, crypto.randomUUID())).rejects.toThrow(NOTES_FOR_MASTERS);
        await expect((await as(nobody)).orderSceneNotes(table.id, [crypto.randomUUID()])).rejects.toThrow(NOTES_FOR_MASTERS);
        await expect(bring([BLANK], true, nobody)).rejects.toThrow(NOTES_FOR_MASTERS);
      }
      // A game master of a table is nobody at another.
      await expect(read(SECOND, other.id)).rejects.toThrow(NOTES_FOR_MASTERS);
      await expect(read(MASTER, crypto.randomUUID())).rejects.toThrow(NOTES_FOR_MASTERS);
      expect(await read()).toEqual([]);
    });

    it("keeps what a game master writes, cleaned, the last of its scenario and of its zone", async () => {
      expect(await write({ title: "  Arrivée au village\t\n", spoken: "Bonjour !\r\nBienvenue à tous.\r", secret: " \n\n  Le maire cache une clé.  \n \n" })).toEqual([{
        id: expect.any(String) as string, scenario: "campagne", zone: "V1", position: 1, title: "Arrivée au village",
        spoken: "Bonjour !\nBienvenue à tous.", secret: "Le maire cache une clé.", version: 1,
      }]);
      await write({ title: "Le marché", spoken: "Liste :\n- pommes\n\n  - poires\n1. et * ensuite" });
      await write({ zone: "", title: "Avant la séance" });
      await write({ scenario: "prologue1", zone: "V8", title: "Une\tligne\r\n\nseule" });
      await write({ zone: "R1", title: "Sur la route" }, null, null, SECOND);
      await write({ zone: "", title: "Après la séance" });
      // The scenarios, the general notes then the zones of the journey, then their own order: for both game masters.
      const all = [
        "campagne général 1 Avant la séance (v1)", "campagne général 2 Après la séance (v1)", "campagne V1 1 Arrivée au village (v1)",
        "campagne V1 2 Le marché (v1)", "campagne R1 1 Sur la route (v1)", "prologue1 V8 1 Une ligne seule (v1)",
      ];
      expect(told(await read())).toEqual(all);
      expect(told(await read(SECOND))).toEqual(all);
      // The lines of a text stay as they were typed.
      expect((await named("Le marché")).spoken).toBe("Liste :\n- pommes\n\n  - poires\n1. et * ensuite");
    });

    it("refuses what is wrong in a note, and counts an emoji for one character", async () => {
      const before = await read();
      await expect(write({ scenario: "epilogue" as Scenario })).rejects.toThrow("Scénario inconnu.");
      await expect(write({ zone: "V99" })).rejects.toThrow("Zone inconnue.");
      for (const title of ["", " \n\t "]) await expect(write({ title })).rejects.toThrow("Le titre de la note est requis.");
      await expect(write({ title: "🌲".repeat(NOTE_TITLE_MAX + 1) })).rejects.toThrow("Le titre de la note dépasse 120 caractères.");
      await expect(write({ spoken: "é".repeat(NOTE_TEXT_MAX + 1) })).rejects.toThrow("Le texte à dire aux joueurs dépasse 10 000 caractères.");
      await expect(write({ secret: "🌲".repeat(NOTE_TEXT_MAX + 1) })).rejects.toThrow("Le texte pour le meneur seul dépasse 10 000 caractères.");
      expect(await read()).toEqual(before);
      // The longest ones; what a base cannot keep goes away: U+0000, half a pair of UTF-16.
      await write({ zone: "D1", title: "🌲".repeat(NOTE_TITLE_MAX), spoken: "🌲".repeat(NOTE_TEXT_MAX), secret: "é".repeat(NOTE_TEXT_MAX) });
      await write({ zone: "D1", title: "Demi\uD83C paire", spoken: "Rien\u0000 ici", secret: "\uDF32 seule" });
      const [long, odd] = await at("D1")();
      expect([Array.from(long.title).length, Array.from(long.spoken).length, long.secret.length]).toEqual([NOTE_TITLE_MAX, NOTE_TEXT_MAX, NOTE_TEXT_MAX]);
      expect(odd).toMatchObject({ title: "Demi\uFFFD paire", spoken: "Rien ici", secret: "\uFFFD seule", position: 2 });
      for (const { id } of [long, odd]) await (await as(MASTER)).deleteSceneNote(table.id, id);
      expect(await read()).toEqual(before);
    });

    it("changes a note, unless another game master wrote it since", async () => {
      const { id } = await named("Le marché");
      expect(told(await write({ title: "Le marché couvert", spoken: "Entrez." }, id, 1))).toContain("campagne V1 2 Le marché couvert (v2)");
      // The screen of the second game master still shows what it read before.
      await expect(write({ title: "Le marché aux puces" }, id, 1, SECOND)).rejects.toMatchObject({ code: NOTE_MOVED_ON, message: NOTE_CHANGED });
      expect((await named("Le marché couvert")).spoken).toBe("Entrez.");
      expect(told(await write({ title: "Le marché aux puces" }, id, 2, SECOND))).toContain("campagne V1 2 Le marché aux puces (v3)");
      // Nothing changes: nothing is written.
      expect(told(await write({ title: " Le marché aux puces\n" }, id, 3))).toContain("campagne V1 2 Le marché aux puces (v3)");
      // Without a version: whatever it became.
      expect(told(await write({ title: "Le marché", secret: "Un voleur rôde." }, id))).toContain("campagne V1 2 Le marché (v4)");
      // In another zone it is the last, and those it leaves close ranks; then back.
      await write({ zone: "R1", title: "Le marché", secret: "Un voleur rôde." }, id, 4);
      expect(told(await read()).slice(2, 5)).toEqual(["campagne V1 1 Arrivée au village (v1)", "campagne R1 1 Sur la route (v1)", "campagne R1 2 Le marché (v5)"]);
      await write({ scenario: "prologue1", zone: "V1", title: "Le marché" }, id, 5);
      expect(told(await read()).slice(2)).toEqual([
        "campagne V1 1 Arrivée au village (v1)", "campagne R1 1 Sur la route (v1)", "prologue1 V1 1 Le marché (v6)", "prologue1 V8 1 Une ligne seule (v1)",
      ]);
      await write({ title: "Le marché" }, id, 6);
      expect(told(await at("V1")(SECOND))).toEqual(["campagne V1 1 Arrivée au village (v1)", "campagne V1 2 Le marché (v7)"]);
      // A note that is gone, or of another table.
      await expect(write({ title: "Fantôme" }, crypto.randomUUID(), 1)).rejects.toThrow(NOTE_GONE);
      [{ id: elsewhere }] = await write({ title: "Ailleurs" }, null, null, MASTER, other.id);
      await expect(write({ title: "Volée" }, elsewhere, 1)).rejects.toThrow(NOTE_GONE);
      expect(told(await read(MASTER, other.id))).toEqual(["campagne V1 1 Ailleurs (v1)"]);
    });

    it("puts the notes of a zone in another order, all of them", async () => {
      for (const title of ["Un", "Deux", "Trois"]) await write({ zone: "V2", title });
      const [one, two, three] = (await at("V2")()).map((note) => note.id);
      const ordered = await (await as(SECOND)).orderSceneNotes(table.id, [three, one, two]);
      expect(told(ordered.filter((note) => note.zone === "V2"))).toEqual(["campagne V2 1 Trois (v1)", "campagne V2 2 Un (v1)", "campagne V2 3 Deux (v1)"]);
      expect(ordered).toEqual(await read());
      const road = (await named("Sur la route")).id;
      for (const wrong of [[three, one], [three, one, two, road], [three, one, one], [road, one, two], [], [crypto.randomUUID()], [elsewhere]]) {
        await expect((await as(MASTER)).orderSceneNotes(table.id, wrong)).rejects.toThrow(NOTES_CHANGED);
      }
      expect(await read()).toEqual(ordered);
    });

    it("deletes a note, and those left close ranks", async () => {
      const [three, one, two] = (await at("V2")()).map((note) => note.id);
      const left = await (await as(MASTER)).deleteSceneNote(table.id, three);
      expect(told(left.filter((note) => note.zone === "V2"))).toEqual(["campagne V2 1 Un (v1)", "campagne V2 2 Deux (v1)"]);
      expect(left.filter((note) => note.zone === "V2").map((note) => note.id)).toEqual([one, two]);
      // Already gone, or of another table: nothing to do.
      expect(await (await as(SECOND)).deleteSceneNote(table.id, three)).toEqual(left);
      expect(await (await as(MASTER)).deleteSceneNote(table.id, elsewhere)).toEqual(left);
      expect(told(await read(MASTER, other.id))).toEqual(["campagne V1 1 Ailleurs (v1)"]);
    });

    it("imports the notes of a file after the others, all of them or none, and may replace those of the same zones", async () => {
      const file: SceneNoteDraft[] = [
        { scenario: "campagne", zone: "V2", title: "Quatre", spoken: "Ligne\r\nsuivante", secret: "" },
        { scenario: "campagne", zone: "V3", title: "La fontaine", spoken: "", secret: "Elle est vide." },
        { scenario: "campagne", zone: "V2", title: " Cinq ", spoken: "", secret: "" },
        { scenario: "prologue2", zone: "", title: "Ouverture", spoken: "", secret: "" },
      ];
      const shown = (notes: SceneNote[]) => told(notes.filter((note) => ["V2", "V3"].includes(note.zone) || note.scenario === "prologue2"));
      const before = await read();
      const added = await bring(file, false);
      expect(added.length).toBe(before.length + 4);
      expect(shown(added)).toEqual([
        "campagne V2 1 Un (v1)", "campagne V2 2 Deux (v1)", "campagne V2 3 Quatre (v1)", "campagne V2 4 Cinq (v1)", "campagne V3 1 La fontaine (v1)",
        "prologue2 général 1 Ouverture (v1)",
      ]);
      expect(added.find((note) => note.title === "Quatre")).toMatchObject({ spoken: "Ligne\nsuivante", secret: "" });
      // None of them when one is wrong, which is named.
      await expect(bring([file[0], file[1], { ...file[2], title: " " }], false)).rejects.toThrow("Note 3 : Le titre de la note est requis.");
      await expect(bring([{ ...file[0], zone: "V99" }], true)).rejects.toThrow("Note 1 : Zone inconnue.");
      await expect(bring([], true)).rejects.toThrow(NO_NOTE);
      expect(await read()).toEqual(added);
      // Those of the same scenarios and zones go first: here the campaign at V2, neither V3 nor the prologue.
      const replaced = await bring([{ ...file[0], title: "Six" }, { ...file[2], title: "Sept" }], true, SECOND);
      expect(shown(replaced)).toEqual([
        "campagne V2 1 Six (v1)", "campagne V2 2 Sept (v1)", "campagne V3 1 La fontaine (v1)", "prologue2 général 1 Ouverture (v1)",
      ]);
      expect(replaced.length).toBe(added.length - 2);
    });

    it("keeps 500 notes at most", async () => {
      const count = (await read()).length;
      const many = (length: number) => Array.from({ length }, (_, index) => ({ ...BLANK, zone: "MD", title: `Note ${index + 1}` }));
      await expect(bring(many(NOTES_MAX + 1), true)).rejects.toThrow(TOO_MANY_NOTES);
      await expect(bring(many(NOTES_MAX - count + 1), false)).rejects.toThrow(TOO_MANY_NOTES);
      expect((await read()).length).toBe(count);
      expect((await bring(many(NOTES_MAX - count), false)).length).toBe(NOTES_MAX);
      await expect(write({ title: "De trop" })).rejects.toThrow(TOO_MANY_NOTES);
      await expect(bring([BLANK], false)).rejects.toThrow(TOO_MANY_NOTES);
      // Those of the zone replaced leave their room.
      const fewer = await bring(many(2), true);
      expect(fewer.length).toBe(count + 2);
      expect(told(fewer.filter((note) => note.zone === "MD"))).toEqual(["campagne MD 1 Note 1 (v1)", "campagne MD 2 Note 2 (v1)"]);
    });

    it("tells the players what a note says, and nothing else of it, once a game master sends it", async () => {
      const tell = async (pseudonyme: string, id: string, version: number) => (await as(pseudonyme)).tellSceneNote(table.id, id, version);
      const before = await write({ zone: "MD", title: "Titre qui dévoile", spoken: "Le sol tremble.\n\n- une fois\n- deux fois", secret: "C'est le volcan." });
      const note = before.find((one) => one.title === "Titre qui dévoile")!;
      const [silent] = (await write({ zone: "MD", title: "Muette", secret: "Rien à dire." })).filter((one) => one.title === "Muette");
      const list = async (who: string) => (await as(who)).listTableEvents(0, table.id);
      // Until then, nothing of all this was told to anyone.
      expect(await list(PLAYER)).toEqual(journal);
      for (const nobody of [PLAYER, STRANGER]) await expect(tell(nobody, note.id, 1)).rejects.toThrow(NOTES_FOR_MASTERS);
      await expect(tell(MASTER, silent.id, 1)).rejects.toThrow(NOTHING_TO_TELL);
      await expect(tell(MASTER, crypto.randomUUID(), 1)).rejects.toThrow(NOTE_GONE);
      await expect(tell(MASTER, elsewhere, 1)).rejects.toThrow(NOTE_GONE);
      // What another game master wrote since is not sent unread.
      await expect(tell(SECOND, note.id, 2)).rejects.toMatchObject({ code: NOTE_MOVED_ON, message: NOTE_CHANGED });
      expect(await list(PLAYER)).toEqual(journal);
      const notes = await read();
      expect(await tell(SECOND, note.id, 1)).toEqual(notes);
      const added = (await list(PLAYER)).slice(journal.length);
      expect(added).toMatchObject([{ type: "scene", secret: false, authorId: second, characterId: null, payload: { spoken: note.spoken } }]);
      expect(JSON.stringify(added)).not.toMatch(/dévoile|volcan/);
      journal = await list(PLAYER);
    });

    it("is neither in the journal nor in the restore points, and goes with the table", async () => {
      // Nothing of all this was told to anyone.
      expect(await (await as(PLAYER)).listTableEvents(0, table.id)).toEqual(journal);
      expect(await (await as(MASTER)).listTableEvents(0, table.id)).toEqual(journal);
      // A table that goes back to a restore point keeps its notes of today.
      await (await as(MASTER)).setTableZone(table.id, "R1");
      const [point] = await (await as(MASTER)).listRestorePoints(table.id);
      await write({ zone: "S", title: "Écrite après le point" });
      const today = await read();
      await (await as(MASTER)).restoreTable(point.id);
      expect(await read()).toEqual(today);
      // Who is no longer a game master reads nothing any more.
      await (await as(MASTER)).demoteToPlayer(table.id, second);
      await expect(read(SECOND)).rejects.toThrow(NOTES_FOR_MASTERS);
      // The notes of a table go with it, and those of the others stay.
      expect([await stage.kept(table.id), await stage.kept(other.id)]).toEqual([today.length, 1]);
      await (await as(MASTER)).deleteTable(other.id);
      await expect(read(MASTER, other.id)).rejects.toThrow(NOTES_FOR_MASTERS);
      expect([await stage.kept(table.id), await stage.kept(other.id)]).toEqual([today.length, 0]);
    });
  });
}
