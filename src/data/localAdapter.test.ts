import { beforeEach, describe, expect, it } from "vitest";
import { ARTWORK_DIRECTIONS_KEY, LocalAdapter } from "./localAdapter";

beforeEach(() => {
  localStorage.clear();
});

describe("LocalAdapter", () => {
  it("creates a table and assigns the creator as MJ", async () => {
    const adapter = new LocalAdapter();
    const user = await adapter.signUp("Ludovic", "motdepasse");
    const table = await adapter.createTable(user.id, "Campagne Uneon");
    const result = await adapter.listTables(user.id);

    expect(result.tables).toHaveLength(1);
    expect(result.tables[0].name).toBe("Campagne Uneon");
    expect(result.memberships[0].role).toBe("mj");
    expect(table.inviteCode).toHaveLength(8);
  });

  it("allows a second user to join by invite code", async () => {
    const adapter = new LocalAdapter();
    const owner = await adapter.signUp("Owner", "motdepasse");
    await adapter.signOut();
    const table = await adapter.createTable(owner.id, "Table 2");
    await adapter.signOut();
    const player = await adapter.signUp("Player", "motdepasse");

    const joined = await adapter.joinTable(player.id, table.inviteCode);
    const result = await adapter.listTables(player.id);

    expect(joined.id).toBe(table.id);
    expect(result.tables[0].id).toBe(table.id);
    expect(result.memberships).toEqual(expect.arrayContaining([
      expect.objectContaining({ role: "mj", displayName: "Owner" }),
      expect.objectContaining({ role: "joueur", displayName: "Player" }),
    ]));
  });

  it("reuses pseudonymes without case or accent ambiguity", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("Éléonore", "motdepasse");
    const names = await adapter.findPseudonymes("eleon");
    expect(names).toContain("Éléonore");
  });

  it("rejects a short password", async () => {
    const adapter = new LocalAdapter();
    await expect(adapter.signUp("Test", "court")).rejects.toThrow("8 caractères");
  });

  it("changes a password after verifying the current password", async () => {
    const adapter = new LocalAdapter();
    await adapter.signUp("PasswordUser", "ancienmot");

    await adapter.changePassword("ancienmot", "nouveaumot");

    await expect(adapter.signIn("PasswordUser", "ancienmot")).rejects.toThrow("incorrect");
    await expect(adapter.signIn("PasswordUser", "nouveaumot")).resolves.toMatchObject({ pseudonyme: "PasswordUser" });
  });

  it("keeps the artworks that game masters turned round, for every account of the browser", async () => {
    const adapter = new LocalAdapter();
    expect(await adapter.loadArtworkDirections()).toEqual({});

    await adapter.saveArtworkDirection("U725", true);
    await adapter.saveArtworkDirection("0002", false);
    // Turned back: the last word is kept, the other artworks stay as they were saved.
    await adapter.saveArtworkDirection("U725", false);
    expect(await adapter.loadArtworkDirections()).toEqual({ U725: false, "0002": false });

    // The direction of an artwork belongs to the Pokémon, not to an account: anyone signed in here reads it.
    await adapter.signUp("Meneuse", "motdepasse");
    expect(await new LocalAdapter().loadArtworkDirections()).toEqual({ U725: false, "0002": false });
  });

  it("only reads the directions it wrote, and keeps them when it saves another one", async () => {
    const adapter = new LocalAdapter();
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, "ceci n'est pas du JSON");
    expect(await adapter.loadArtworkDirections()).toEqual({});
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify("droite"));
    expect(await adapter.loadArtworkDirections()).toEqual({});

    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify({ U1: true, U2: "droite", U3: 1, U4: null }));
    expect(await adapter.loadArtworkDirections()).toEqual({ U1: true });
    await adapter.saveArtworkDirection("U5", false);
    expect(JSON.parse(localStorage.getItem(ARTWORK_DIRECTIONS_KEY)!)).toEqual({ U1: true, U5: false });
  });
});
