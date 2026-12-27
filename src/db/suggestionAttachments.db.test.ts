import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SupabaseAdapter } from "../data/supabaseAdapter";
import type { SuggestionAttachment } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The attachments of the proposals (migration 0011, section 11, questionnaire 130), with the role of the public key
 * only: a game master and two players. Images (by their address or sent as files), blocks of HTML and extracts of the
 * journal, read by the game masters only but the images; the key of the author's browser; the status « Faite ».
 */

type Opened = { token: string; user: { id: string } };
type Attachment = { kind: string; url?: string; file?: string; hidden?: boolean; reports?: number; html?: string; page?: string; entries?: unknown[] };
type Suggestion = { id: string; text: string; category: string | null; status: string; editedAt: string | null; attachments: Attachment[] };
type Image = { data: string | null; hidden: boolean; reports: number };

/** The smallest bytes the base takes for a WebP image: « RIFF », a size, « WEBP ». */
const WEBP = btoa("RIFF\u0010\u0000\u0000\u0000WEBPVP8 \u0000\u0000");
const KEY = "cle-secrete-du-navigateur-0123456789";
const HTML = { kind: "html", html: "<button class=\"primary\">Envoyer</button>", page: "Pokédex › Fiche de Bulbizarre", address: "https://exemple.test/#pokedex", context: { theme: "dark" }, capturedAt: "2026-12-27T10:00:00.000Z", extra: "jeté" };
const JOURNAL = { kind: "journal", entries: [{ time: "2026-12-27T09:59:00.000Z", kind: "action", message: "Ouvre le Pokédex", user: "Joueur" }, { time: "2026-12-27T10:00:00.000Z", kind: "erreur", message: "Lecture impossible", details: "réseau" }] };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("pièces jointes des propositions (0011, section 11)", () => {
  let master: Opened;
  let player: Opened;
  let other: Opened;
  const list = async (who: Opened) => (await call("list_suggestions", who.token)) as Suggestion[];
  const send = (who: Opened, text: string, category: string | null, attachments: unknown[], key: string | null = null) =>
    call("send_suggestion", who.token, text, category, attachments, key) as Promise<Suggestion>;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    other = (await call("sign_up", "Autre", "")) as Opened;
    const table = (await call("create_table", master.token, "Uneon")) as { inviteCode: string };
    await call("join_table", player.token, table.inviteCode);
    await call("join_table", other.token, table.inviteCode);
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps its tables and inner functions closed to the public key", async () => {
    for (const name of ["suggestion_images", "suggestion_image_reports"]) {
      await expect(base.query(`select * from public.${name}`)).rejects.toThrow("permission denied");
    }
    for (const inner of ["clean_suggestion_attachment('{}')", "suggestion_image_data('')", "suggestion_attachments_for('[]', true)",
      "clean_suggestion_category(null)", `suggestion_of_key(gen_random_uuid(), '${KEY}')`]) {
      await expect(base.query(`select public.${inner}`)).rejects.toThrow("permission denied");
    }
  });

  it("keeps a proposal with its attachments, the images only for the players, without its author", async () => {
    const sent = await send(player, "  Un bouton plus visible  ", "site", [
      { kind: "image", url: "https://exemple.test/capture.png" }, { kind: "image", data: WEBP }, HTML, JOURNAL,
    ], KEY);
    expect(sent).toMatchObject({ text: "Un bouton plus visible", category: "site", status: "pending" });
    // The player sees what they sent as the others do: the images, not the blocks.
    expect(sent.attachments.map((item) => item.kind)).toEqual(["image", "image"]);

    const forPlayer = (await list(other)).find((item) => item.id === sent.id) as Suggestion;
    expect(forPlayer.attachments).toEqual([
      { kind: "image", url: "https://exemple.test/capture.png" },
      { kind: "image", file: expect.any(String), hidden: false },
    ]);
    const forMaster = (await list(master)).find((item) => item.id === sent.id) as Suggestion;
    expect(forMaster.attachments.map((item) => item.kind)).toEqual(["image", "image", "html", "journal"]);
    expect(forMaster.attachments[1]).toMatchObject({ hidden: false, reports: 0 });
    // Only the known fields are kept: neither « extra » nor who was signed in.
    expect(forMaster.attachments[2]).toEqual({
      kind: "html", html: HTML.html, page: HTML.page, address: HTML.address, context: HTML.context, capturedAt: HTML.capturedAt,
    });
    expect(forMaster.attachments[3]).toEqual({ kind: "journal", entries: [
      { time: JOURNAL.entries[0].time, kind: "action", message: "Ouvre le Pokédex" },
      { time: JOURNAL.entries[1].time, kind: "erreur", message: "Lecture impossible", details: "réseau" },
    ] });

    // Nothing says who wrote it, even to its owner's eyes.
    const rows = await base.admin("select to_jsonb(s) as row from public.suggestions s where id = $1", [sent.id]);
    const stored = JSON.stringify(rows[0].row);
    expect(stored).not.toContain(player.user.id);
    expect(stored).not.toContain("Joueur");
    const images = await base.admin("select to_jsonb(i) - 'data' as row from public.suggestion_images i where suggestion_id = $1", [sent.id]);
    expect(Object.keys(images[0].row as object).sort()).toEqual(["created_at", "hidden_at", "id", "suggestion_id"]);
  });

  it("refuses what is not allowed", async () => {
    const image = { kind: "image", data: WEBP };
    await expect(send(player, "Quatre images", null, [image, image, image, image])).rejects.toThrow("Trois images au plus par proposition.");
    await expect(send(player, "Six blocs", null, Array(6).fill(HTML))).rejects.toThrow("Cinq blocs HTML au plus par proposition.");
    await expect(send(player, "Inconnue", null, [{ kind: "video" }])).rejects.toThrow("Pièce jointe inconnue.");
    await expect(send(player, "Adresse", null, [{ kind: "image", url: "javascript:alert(1)" }])).rejects.toThrow("Adresse d'image invalide.");
    await expect(send(player, "PNG", null, [{ kind: "image", data: btoa("\u0089PNG\r\n\u001a\n0000") }])).rejects.toThrow("WebP ou JPEG");
    await expect(send(player, "Bloc vide", null, [{ kind: "html", html: "" }])).rejects.toThrow("Bloc HTML vide");
    await expect(send(player, "Catégorie", "spam", [])).rejects.toThrow("Catégorie inconnue.");
    await expect(send(player, "   ", null, [HTML])).rejects.toThrow("La proposition est vide.");
    await expect(send(player, "Clé courte", null, [], "court")).rejects.toThrow("Clé de proposition invalide.");
    await expect(send({ token: "faux", user: { id: "" } }, "Sans session", null, [])).rejects.toThrow();
  });

  it("lets anyone report an image, and a game master hide it or show it again", async () => {
    const sent = await send(player, "Avec une image", "bug", [{ kind: "image", data: WEBP }]);
    const id = sent.attachments[0].file as string;
    expect((await call("load_suggestion_image", other.token, id)) as Image).toEqual({ data: expect.any(String), hidden: false, reports: 0 });
    await call("report_suggestion_image", other.token, id);
    await call("report_suggestion_image", other.token, id);
    expect(((await call("load_suggestion_image", master.token, id)) as Image).reports).toBe(1);
    await expect(call("hide_suggestion_image", player.token, id, true)).rejects.toThrow("Seul un meneur masque une image.");
    await call("hide_suggestion_image", master.token, id, true);
    expect((await call("load_suggestion_image", other.token, id)) as Image).toEqual({ data: null, hidden: true, reports: 0 });
    expect(((await call("load_suggestion_image", master.token, id)) as Image).data).toEqual(expect.any(String));
    expect((await list(other)).find((item) => item.id === sent.id)?.attachments[0]).toMatchObject({ hidden: true });
    await call("hide_suggestion_image", master.token, id, false);
    expect((await call("load_suggestion_image", master.token, id)) as Image).toMatchObject({ hidden: false, reports: 0 });
  });

  it("lets the browser holding the key edit its proposal while unanswered, and withdraw it", async () => {
    const sent = await send(player, "Première idée", null, [{ kind: "image", data: WEBP }], KEY);
    await expect(call("edit_my_suggestion", other.token, sent.id, "une-autre-cle-de-navigateur-000", "Volée", null)).rejects.toThrow("Proposition introuvable.");
    // The key, not the account: the same browser may be signed in to another account.
    await call("edit_my_suggestion", other.token, sent.id, KEY, "Idée précisée", "regle");
    const edited = (await list(player)).find((item) => item.id === sent.id) as Suggestion;
    expect(edited).toMatchObject({ text: "Idée précisée", category: "regle", editedAt: expect.any(String) });

    await call("answer_suggestion", master.token, sent.id, "done", "C'est fait.");
    expect((await list(player)).find((item) => item.id === sent.id)?.status).toBe("done");
    await expect(call("edit_my_suggestion", player.token, sent.id, KEY, "Trop tard", null)).rejects.toThrow("ne se modifie plus");

    const image = (sent.attachments[0].file) as string;
    await expect(call("withdraw_my_suggestion", player.token, sent.id, "une-autre-cle-de-navigateur-000")).rejects.toThrow("Proposition introuvable.");
    await call("withdraw_my_suggestion", player.token, sent.id, KEY);
    expect((await list(player)).some((item) => item.id === sent.id)).toBe(false);
    await expect(call("load_suggestion_image", player.token, image)).rejects.toThrow("Image introuvable.");
    // A proposal sent without a key is nobody's to withdraw.
    const keyless = await send(player, "Sans clé", null, []);
    await expect(call("withdraw_my_suggestion", player.token, keyless.id, KEY)).rejects.toThrow("Proposition introuvable.");
  });

  it("is reached by the adapter of the site, with the names of the parameters it sends", async () => {
    const items = new Map<string, string>();
    const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); }, removeItem: (key: string) => { items.delete(key); } };
    const site = new SupabaseAdapter(base.rpc, { storage });
    await site.signUp("Visiteuse", "motdepasse-123");
    const sent = await site.addSuggestion("Par l'adaptateur", { category: "autre", attachments: [{ kind: "image", data: WEBP }, HTML] as unknown as SuggestionAttachment[], authorKey: KEY });
    expect(sent).toMatchObject({ category: "autre", attachments: [{ kind: "image", file: expect.any(String), hidden: false }] });
    const file = (sent.attachments?.[0] as { file: string }).file;
    expect(await site.loadSuggestionImage(file)).toEqual({ data: WEBP, hidden: false, reports: 0 });
    await site.reportSuggestionImage(file);
    await expect(site.hideSuggestionImage(file, true)).rejects.toThrow("Seul un meneur masque une image.");
    await site.editMySuggestion(sent.id, KEY, "Par l'adaptateur, précisée", null);
    expect((await site.listSuggestions()).find((item) => item.id === sent.id)).toMatchObject({ text: "Par l'adaptateur, précisée", category: null });
    await site.withdrawMySuggestion(sent.id, KEY);
    expect((await site.listSuggestions()).some((item) => item.id === sent.id)).toBe(false);
    // Without anything else, as before.
    expect(await site.addSuggestion("Simple")).toMatchObject({ text: "Simple", status: "pending" });
  });

  it("still takes the proposals of the site, without attachments", async () => {
    const plain = (await call("add_suggestion", player.token, "Créer la phobie « Ballons »")) as Suggestion;
    expect((await list(master)).find((item) => item.id === plain.id)).toMatchObject({ category: null, attachments: [], editedAt: null });
    await expect(call("answer_suggestion", master.token, plain.id, "maybe", "")).rejects.toThrow("Réponse inconnue.");
  });
});
