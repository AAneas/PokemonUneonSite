import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellSceneStory } from "../data/sceneTesting";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { ZONES } from "../data/zoneNames";
import { cleanSceneNote, NOTE_TEXT_MAX, NOTE_TITLE_MAX, NOTES_FOR_MASTERS } from "../domain/rules/sceneNotes";
import type { SceneNoteDraft } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0027: the scene notes of a table. The story is the one the local adapter is told (src/data/sceneTesting.ts), through the
 * adapter of the site, with the role of the public key only; then what the site and the base each write down is compared. Every
 * text here is invented.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellSceneStory("the scene notes of a table of the base", async () => {
  const base = await openTestDatabase();
  const adapters = new Map<string, SupabaseAdapter>();
  return {
    async as(pseudonyme) {
      const known = adapters.get(pseudonyme);
      if (known) return known;
      const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
      await adapter.signUp(pseudonyme, "");
      adapters.set(pseudonyme, adapter);
      return adapter;
    },
    kept: async (tableId) => Number((await base.admin("select count(*) as count from public.scene_notes where table_id = $1", [tableId]))[0].count),
    close: () => base.close(),
  };
});

describe("the scene notes, as the base itself keeps them", () => {
  let base: TestDatabase;
  const adapters = new Map<string, SupabaseAdapter>();
  const as = async (pseudonyme: string): Promise<SupabaseAdapter> => {
    const known = adapters.get(pseudonyme);
    if (known) return known;
    const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    await adapter.signUp(pseudonyme, "");
    adapters.set(pseudonyme, adapter);
    return adapter;
  };
  const NOTE: SceneNoteDraft = { scenario: "campagne", zone: "V1", title: "Mémo", spoken: "", secret: "" };

  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("are cleaned as the site cleans them, and refused with the same words", async () => {
    const drafts: unknown[] = [
      NOTE,
      { ...NOTE, zone: "", title: "  Deux\tmots\r\n\r\nici \n", spoken: "\r\n\r Une ligne\r\n\tpuis l'autre\r\r\n\n ", secret: "\t\n fin \t\n" },
      { ...NOTE, scenario: "prologue2", zone: "MD", spoken: "- un\n- deux\n\n1. trois *", secret: " à l'intérieur  des   espaces " },
      { ...NOTE, title: "🌲".repeat(NOTE_TITLE_MAX), spoken: "é".repeat(NOTE_TEXT_MAX), secret: "🌲".repeat(NOTE_TEXT_MAX) },
      { ...NOTE, title: `${"🌲".repeat(NOTE_TITLE_MAX)}x` },
      { ...NOTE, title: ` ${"x".repeat(NOTE_TITLE_MAX)} ` },
      { ...NOTE, spoken: `${"é".repeat(NOTE_TEXT_MAX)}x` },
      { ...NOTE, secret: `${"🌲".repeat(NOTE_TEXT_MAX)}x` },
      { ...NOTE, secret: `\n${"x".repeat(NOTE_TEXT_MAX)}\n` },
      { ...NOTE, title: "" }, { ...NOTE, title: "\r\n \t" }, { ...NOTE, title: undefined }, { ...NOTE, title: null }, { ...NOTE, title: 5 }, { ...NOTE, title: ["Mémo"] },
      { ...NOTE, spoken: null, secret: 12 }, { ...NOTE, spoken: { text: "Mémo" }, secret: true },
      { ...NOTE, scenario: "Campagne" }, { ...NOTE, scenario: null }, { ...NOTE, scenario: 1 }, { ...NOTE, scenario: undefined }, { ...NOTE, scenario: ["campagne"] },
      { ...NOTE, zone: "v1" }, { ...NOTE, zone: " V1" }, { ...NOTE, zone: null }, { ...NOTE, zone: undefined }, { ...NOTE, zone: 0 }, { ...NOTE, zone: false },
      { ...NOTE, zone: "Général" }, {}, [], [NOTE], "campagne", 3, null,
    ];
    for (const draft of drafts) {
      let site: unknown;
      try {
        site = cleanSceneNote(draft as SceneNoteDraft);
      } catch (caught) {
        site = (caught as Error).message;
      }
      const given = await base.admin("select public.clean_scene_note($1::text::jsonb) as clean", [JSON.stringify(draft)]).then(([row]) => row.clean, (caught: Error) => caught.message);
      expect(given, JSON.stringify(draft).slice(0, 80)).toEqual(site);
    }
  });

  it("know the zones of the site, and no other", async () => {
    const asked = [...ZONES.map((zone) => zone.id), "", "V99", "v1", " V1", "Général"];
    const rows = await base.admin("select z as zone, public.is_note_zone(z) as known from unnest($1::text[]) z", [asked]);
    expect(rows).toEqual(asked.map((zone) => ({ zone, known: zone === "" || ZONES.some((one) => one.id === zone) })));
    expect((await base.admin("select public.is_note_zone(null) as known"))[0].known).toBe(false);
    // The zones a table may be in (0021) are the very same.
    const [{ definition }] = await base.admin("select pg_get_constraintdef(oid) as definition from pg_constraint where conname = 'tables_zone_check'");
    expect([...String(definition).matchAll(/'([^']+)'/g)].map((found) => found[1])).toEqual(ZONES.map((zone) => zone.id));
  });

  it("refuse by themselves what the site never sends", async () => {
    const master = await as("Meneuse");
    const table = await master.createTable((await master.currentUser())!.id, "Uneon");
    // Without a session.
    for (const name of ["list_scene_notes", "delete_scene_note", "order_scene_notes", "save_scene_note", "import_scene_notes"]) {
      const parameters = { list_scene_notes: {}, delete_scene_note: { p_id: null }, order_scene_notes: { p_ids: [] }, save_scene_note: { p_id: null, p_note: NOTE, p_version: null },
        import_scene_notes: { p_notes: [NOTE], p_replace: false } }[name];
      await expect(base.rpc(name, { p_token: "nope", p_table: table.id, ...parameters })).rejects.toMatchObject({ code: "UN001" });
    }
    // A note the site would have cleaned first, sent as it is.
    const written = await master.saveSceneNote(table.id, null, NOTE, null);
    const call = (name: string, parameters: Record<string, unknown>) => (master as unknown as { call: (name: string, parameters: Record<string, unknown>) => Promise<unknown> }).call(name, parameters);
    await expect(call("save_scene_note", { p_table: table.id, p_id: null, p_note: { ...NOTE, title: "x".repeat(NOTE_TITLE_MAX + 1) }, p_version: null }))
      .rejects.toThrow("Le titre de la note dépasse 120 caractères.");
    await expect(call("save_scene_note", { p_table: table.id, p_id: null, p_note: null, p_version: null })).rejects.toThrow("Scénario inconnu.");
    await expect(call("import_scene_notes", { p_table: table.id, p_notes: { notes: [NOTE] }, p_replace: false })).rejects.toThrow("Aucune note à importer.");
    await expect(call("import_scene_notes", { p_table: table.id, p_notes: null, p_replace: false })).rejects.toThrow("Aucune note à importer.");
    await expect(call("import_scene_notes", { p_table: table.id, p_notes: [NOTE, { ...NOTE, spoken: "é".repeat(NOTE_TEXT_MAX + 1) }], p_replace: null }))
      .rejects.toThrow("Note 2 : Le texte à dire aux joueurs dépasse 10 000 caractères.");
    await expect(call("order_scene_notes", { p_table: table.id, p_ids: null })).rejects.toThrow("Les notes ont changé entre-temps");
    await expect(call("list_scene_notes", { p_table: null })).rejects.toThrow(NOTES_FOR_MASTERS);
    expect(await master.listSceneNotes(table.id)).toEqual(written);
    // Its lines are cleaned by the base too.
    const [, cleaned] = (await call("save_scene_note", { p_table: table.id, p_id: null, p_note: { ...NOTE, title: " Brut\r\nde saisie ", secret: "a\r\nb\r" }, p_version: null })) as Array<{ title: string; secret: string }>;
    expect(cleaned).toMatchObject({ title: "Brut de saisie", secret: "a\nb", position: 2 });
    // Nothing of the table of the notes for the public key.
    await expect(base.query("select public.scene_notes_json($1)", [table.id])).rejects.toThrow("permission denied");
    await expect(base.query("select public.number_scene_notes($1)", [table.id])).rejects.toThrow("permission denied");
    await expect(base.query("select public.scene_notes_master('x', $1, false)", [table.id])).rejects.toThrow("permission denied");
  });

  it("stay with a table left without a game master, for the one who takes it over, and go with the table", async () => {
    const creator = await as("Créatrice");
    const table = await creator.createTable((await creator.currentUser())!.id, "Orpheline");
    const player = await as("Joueuse");
    await player.joinTable((await player.currentUser())!.id, table.inviteCode);
    const [note] = await creator.saveSceneNote(table.id, null, { ...NOTE, spoken: "Pour plus tard.", secret: "À garder." }, null);
    await creator.deleteAccount();
    const count = async () => Number((await base.admin("select count(*) as count from public.scene_notes where table_id = $1", [table.id]))[0].count);
    expect(await count()).toBe(1);
    // Nobody reads them meanwhile: the table has no game master.
    await expect(player.listSceneNotes(table.id)).rejects.toThrow(NOTES_FOR_MASTERS);
    const other = await as("Autre meneur");
    await other.createTable((await other.currentUser())!.id, "La sienne");
    await expect(other.listSceneNotes(table.id)).rejects.toThrow(NOTES_FOR_MASTERS);
    await other.takeOverTable(table.id);
    expect(await other.listSceneNotes(table.id)).toEqual([note]);
    await other.deleteTable(table.id);
    expect(await count()).toBe(0);
  });
});
