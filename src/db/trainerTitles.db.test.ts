import { afterAll, beforeAll, describe, expect, it } from "vitest";
import TRAINER_TITLES from "../data/trainerTitles.json";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/** The titles of trainers of migration 0008, with the role of the public key only. */

type Opened = { token: string };
let base: TestDatabase;
const call = (name: string, ...values: unknown[]) => base.call(name, ...values);

describe("the titles of trainers (migration 0008)", () => {
  let master: Opened;
  let player: Opened;

  beforeAll(async () => {
    base = await openTestDatabase();
    master = (await call("sign_up", "Meneuse", "")) as Opened;
    player = (await call("sign_up", "Joueur", "")) as Opened;
    const table = (await call("create_table", master.token, "Uneon")) as { inviteCode: string };
    await call("join_table", player.token, table.inviteCode);
  });
  afterAll(async () => {
    await base.close();
  });

  it("lists the classes of the rules, in their order, to every account, and keeps the table closed", async () => {
    expect(await call("list_trainer_titles", player.token)).toEqual(TRAINER_TITLES);
    await expect(base.query("select * from public.trainer_titles")).rejects.toThrow("permission denied");
    await expect(call("list_trainer_titles", "faux-jeton")).rejects.toThrow();
  });

  it("lets a game master only add a missing title, once", async () => {
    await expect(call("add_trainer_title", player.token, "Gamine")).rejects.toThrow("Seul un meneur ajoute un titre.");
    await expect(call("add_trainer_title", master.token, "   ")).rejects.toThrow("Un titre fait de 1 à 60 caractères.");
    expect(await call("add_trainer_title", master.token, "  Gamine   des  bois ")).toBe("Gamine des bois");
    expect(await call("add_trainer_title", master.token, "gamine DES bois")).toBe("Gamine des bois");
    expect(await call("add_trainer_title", master.token, "combattant")).toBe("Combattant");
    expect(await call("list_trainer_titles", player.token)).toEqual([...TRAINER_TITLES, "Gamine des bois"]);
  });
});
