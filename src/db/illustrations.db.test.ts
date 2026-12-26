import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * The illustrations of migration 0009, with the role of the public key only, as a story: a game master, a player
 * of their table, and a stranger to it.
 */

type Opened = { token: string; user: { id: string } };
type Loaded = { data: string | null; mine: boolean; shared: boolean; hidden: boolean };
type Listed = { shared: Array<{ ref: string; mine: boolean }>; hidden: string[]; reports: Record<string, number> };

let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);
// The smallest headers that pass for a WebP and a JPEG.
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x10, 0, 0, 0]), Buffer.from("WEBPVP8 "), Buffer.alloc(8)]).toString("base64");
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]).toString("base64");
const DRIVE = "drive:1LYoICWsIbZUGAk6dLdM9x1cdOYjVE051";
const idOf = (ref: string) => ref.slice("fichier:".length);

describe("the illustrations (migration 0009)", () => {
  let master: Opened;
  let player: Opened;
  let stranger: Opened;
  let tableId: string;
  let file: string;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    stranger = (await call("sign_up", "Inconnu", "")) as Opened;
    const table = (await call("create_table", master.token, "Uneon")) as { id: string; inviteCode: string };
    tableId = table.id;
    await call("join_table", player.token, table.inviteCode);
  });
  afterAll(async () => {
    await base.close();
  });

  it("keeps its tables and inner functions closed to the public key", async () => {
    for (const name of ["illustration_files", "illustration_reports", "hidden_illustrations"]) {
      await expect(base.query(`select * from public.${name}`)).rejects.toThrow("permission denied");
    }
    for (const inner of ["illustration_ref_ok('x')", "can_see_illustration_file(null, null)"]) {
      await expect(base.query(`select public.${inner}`)).rejects.toThrow("permission denied");
    }
  });

  it("keeps a WebP or a JPEG of 300 KB at most, and nothing else", async () => {
    file = (await call("upload_illustration", player.token, WEBP)) as string;
    expect(file).toMatch(/^fichier:[0-9a-f-]{36}$/);
    expect(await call("upload_illustration", player.token, JPEG)).toMatch(/^fichier:/);
    await expect(call("upload_illustration", player.token, Buffer.from("<svg></svg>   ").toString("base64"))).rejects.toThrow("L'image doit être au format WebP ou JPEG.");
    await expect(call("upload_illustration", player.token, Buffer.alloc(307201).toString("base64"))).rejects.toThrow("Image trop lourde");
    await expect(call("upload_illustration", "faux-jeton", WEBP)).rejects.toThrow();
  });

  it("shows a file to its author, and to the tables of the character of its author that uses it", async () => {
    expect(await call("load_illustration", player.token, idOf(file))).toEqual({ data: WEBP, mine: true, shared: false, hidden: false });
    await expect(call("load_illustration", master.token, idOf(file))).rejects.toThrow("Image introuvable.");
    // The character of the player, at the table, wears the file.
    const draft = (await call("create_character", player.token, false, tableId)) as { id: string };
    await call("save_character", player.token, draft.id, { name: "Iris", illustration: file, tableId, starter: { pokemonId: "U1", region: "Uneon" } });
    await call("complete_character", player.token, draft.id, { 1: ["Charge"], 2: ["Charge"], 5: ["Charge"] });
    expect(await call("load_illustration", master.token, idOf(file))).toMatchObject({ data: WEBP, mine: false });
    await expect(call("load_illustration", stranger.token, idOf(file))).rejects.toThrow("Image introuvable.");
    // A character of someone else that names the file gives nothing.
    const other = (await call("create_character", stranger.token, false, null)) as { id: string };
    await call("save_character", stranger.token, other.id, { name: "Voleur", illustration: file });
    await expect(call("load_illustration", stranger.token, idOf(file))).rejects.toThrow("Image introuvable.");
    // The sheet takes the references, and refuses the rest.
    await call("save_character", stranger.token, other.id, { name: "Voleur", illustration: DRIVE });
    await expect(call("save_character", stranger.token, other.id, { name: "Voleur", illustration: "javascript:alert(1)" })).rejects.toThrow("L'illustration doit être");
  });

  it("lets only its author propose a file to all, for good", async () => {
    await expect(call("share_illustration", master.token, idOf(file))).rejects.toThrow("Seul l'auteur d'une image la propose à tous.");
    await call("share_illustration", player.token, idOf(file));
    expect(await call("load_illustration", stranger.token, idOf(file))).toMatchObject({ data: WEBP, shared: true });
    expect(((await call("list_illustrations", stranger.token)) as Listed).shared).toEqual([{ ref: file, mine: false }]);
    expect(((await call("list_illustrations", player.token)) as Listed).shared).toEqual([{ ref: file, mine: true }]);
  });

  it("takes reports from everyone, shows their count to game masters, who hide and show again", async () => {
    await call("report_illustration", stranger.token, file);
    await call("report_illustration", stranger.token, file);
    await call("report_illustration", player.token, DRIVE);
    await expect(call("report_illustration", player.token, "drive:../x")).rejects.toThrow("Illustration inconnue.");
    expect(((await call("list_illustrations", master.token)) as Listed).reports).toEqual({ [file]: 1, [DRIVE]: 1 });
    expect(((await call("list_illustrations", player.token)) as Listed).reports).toEqual({});

    await expect(call("hide_illustration", player.token, file, true)).rejects.toThrow("Seul un meneur masque une illustration.");
    await call("hide_illustration", master.token, file, true);
    await call("hide_illustration", master.token, DRIVE, true);
    const listed = (await call("list_illustrations", stranger.token)) as Listed;
    expect(listed).toMatchObject({ shared: [], hidden: [DRIVE, file].sort() });
    expect(await call("load_illustration", stranger.token, idOf(file))).toMatchObject({ data: null, hidden: true });
    expect(await call("load_illustration", master.token, idOf(file))).toMatchObject({ data: WEBP, hidden: true });

    await call("hide_illustration", master.token, file, false);
    expect(await call("list_illustrations", master.token)).toMatchObject({ hidden: [DRIVE], reports: { [DRIVE]: 1 } });
  });
});
