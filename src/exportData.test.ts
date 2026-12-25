import { afterEach, describe, expect, it, vi } from "vitest";
import { workbookPokedex } from "./data/pokemonData";
import { accountExport, accountSheets, exportFile, saveFile, type AccountData } from "./exportData";
import type { Table } from "./types";

// What the export of an account holds, and the two files made of it. The .xlsx format itself: xlsx.test.ts.

const table = (id: string, name: string, ownerId: string | null): Table =>
  ({ id, name, inviteCode: `CODE${id.toUpperCase()}`, ownerId, updatedAt: "2026-12-25T10:00:00.000Z", capstickObtained: false });

const [first, second] = workbookPokedex;
const NOW = new Date("2026-12-25T18:04:05.000Z");

const account: AccountData = {
  user: { id: "u1", pseudonyme: "Élodie d'Uneon !", displayName: "Élodie d'Uneon !" },
  tables: [table("t1", "La Table", "u1"), table("t2", "Orpheline", null), table("t3", "Chez Chen", "u2")],
  memberships: [
    { tableId: "t1", userId: "u1", role: "mj", displayName: "Élodie d'Uneon !" },
    { tableId: "t1", userId: "u2", role: "joueur", displayName: "Chen" },
    { tableId: "t2", userId: "u1", role: "joueur" },
    { tableId: "t3", userId: "u2", role: "mj", displayName: "Chen" },
    { tableId: "t3", userId: "u1", role: "mj" },
  ],
  settings: {
    theme: "dark", color: "#dc2626", spoilers: "hidden", statsView: "bars",
    // One of Uneon, an official one (its name is downloaded then), and one that the site no longer has.
    captured: [first.id, "0025", "disparu"],
    phobias: ["araignees", "ancienne-phobie"],
    revealed: [second.id],
    customPhobias: ["Clowns tristes"],
  },
};

describe("the export of the data of an account", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("holds what the site keeps about the account, and nothing about anyone else", async () => {
    const data = await accountExport(account, NOW);
    expect(data).toEqual({
      site: "Pokémon Uneon",
      version: 2,
      exporteLe: "2026-12-25T18:04:05.000Z",
      compte: { pseudonyme: "Élodie d'Uneon !", identifiant: "u1", motDePasseTemporaire: false, motDePasseOublieLe: null },
      tables: [
        { nom: "La Table", role: "meneur", createur: true, sansMeneur: false, capstickObtenu: false },
        { nom: "Orpheline", role: "joueur", createur: false, sansMeneur: true, capstickObtenu: false },
        { nom: "Chez Chen", role: "meneur", createur: false, sansMeneur: false, capstickObtenu: false },
      ],
      reglages: {
        theme: "sombre", couleur: "#dc2626", nomCouleur: "Rouge vif", spoilers: "cachés", statistiques: "barres",
        phobies: ["Araignées et scorpions", "ancienne-phobie"], autresPeurs: ["Clowns tristes"],
      },
      pokemonCaptures: [
        { identifiant: first.id, nom: first.nameFr }, { identifiant: "0025", nom: "Pikachu" }, { identifiant: "disparu", nom: null },
      ],
      illustrationsDevoilees: [{ identifiant: second.id, nom: second.nameFr }],
      personnages: [],
    });
    // Neither the other members of the tables, nor their invitation codes.
    expect(JSON.stringify(data)).not.toMatch(/"Chen"|CODE|u2/);
  });

  it("says nothing where the user chose nothing", async () => {
    const data = await accountExport({ ...account, tables: [], memberships: [], settings: { color: "rainbow" } }, NOW);
    expect(data).toMatchObject({
      tables: [],
      reglages: { theme: null, couleur: "arc-en-ciel", nomCouleur: "Arc-en-ciel", spoilers: null, statistiques: null, phobies: [], autresPeurs: [] },
      pokemonCaptures: [],
      illustrationsDevoilees: [],
    });
    expect(accountSheets(data).map((sheet) => sheet.rows)).toEqual([
      expect.arrayContaining([["Pseudonyme", "Élodie d'Uneon !"]]),
      [["Table", "Rôle", "Créateur", "Sans meneur", "Capstick obtenu"]],
      [
        ["Réglage", "Valeur"], ["Thème", "(choix du site)"], ["Couleur du site", "arc-en-ciel"], ["Nom de la couleur", "Arc-en-ciel"],
        ["Spoilers du Pokédex", "(choix du site)"], ["Statistiques des fiches", "(choix du site)"],
      ],
      [["Identifiant", "Pokémon"]],
      [["Identifiant", "Pokémon"]],
      [["Personnage"]],
    ]);
    expect(accountSheets(await accountExport({ ...account, settings: {} }, NOW))[2].rows.slice(2, 4)).toEqual([["Couleur du site", "(choix du site)"], ["Nom de la couleur", "(choix du site)"]]);
  });

  it("writes it as sheets for a reader", async () => {
    const sheets = accountSheets(await accountExport(account, NOW));
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Compte", "Tables", "Réglages", "Pokémon capturés", "Illustrations dévoilées", "Personnages"]);
    expect(sheets[0].rows).toEqual([
      ["Donnée", "Valeur"],
      ["Site", "Pokémon Uneon"],
      ["Version du fichier", 2],
      ["Exporté le", "2026-12-25T18:04:05.000Z"],
      ["Pseudonyme", "Élodie d'Uneon !"],
      ["Identifiant du compte", "u1"],
      ["Mot de passe temporaire à changer", false],
      ["Mot de passe oublié demandé le", "(aucune demande)"],
    ]);
    expect(sheets[1].rows).toEqual([
      ["Table", "Rôle", "Créateur", "Sans meneur", "Capstick obtenu"],
      ["La Table", "meneur", true, false, false],
      ["Orpheline", "joueur", false, true, false],
      ["Chez Chen", "meneur", false, false, false],
    ]);
    expect(sheets[2].rows).toEqual([
      ["Réglage", "Valeur"],
      ["Thème", "sombre"],
      ["Couleur du site", "#dc2626"],
      ["Nom de la couleur", "Rouge vif"],
      ["Spoilers du Pokédex", "cachés"],
      ["Statistiques des fiches", "barres"],
      ["Phobie", "Araignées et scorpions"],
      ["Phobie", "ancienne-phobie"],
      ["Autre peur", "Clowns tristes"],
    ]);
    expect(sheets[3].rows).toEqual([["Identifiant", "Pokémon"], [first.id, first.nameFr], ["0025", "Pikachu"], ["disparu", "(nom inconnu)"]]);
    expect(sheets[4].rows).toEqual([["Identifiant", "Pokémon"], [second.id, second.nameFr]]);
    // A colour of the user's own has no name.
    const own = accountSheets(await accountExport({ ...account, settings: { color: "#123456" } }, NOW));
    expect(own[2].rows.slice(2, 4)).toEqual([["Couleur du site", "#123456"], ["Nom de la couleur", "(couleur personnelle)"]]);
  });

  it("puts in the spreadsheet every value of the JSON file (both exports hold everything)", async () => {
    const data = await accountExport({
      ...account,
      user: { ...account.user, mustChangePassword: true, passwordResetRequestedAt: "2026-12-24T08:00:00.000Z" },
      tables: account.tables.map((item) => ({ ...item, capstickObtained: item.id === "t1" })),
    }, NOW);
    const cells = accountSheets(data).flatMap((sheet) => sheet.rows.flat());
    const leaves = (value: unknown, path: string): Array<[string, unknown]> =>
      Array.isArray(value) ? value.flatMap((item, index) => leaves(item, `${path}[${index}]`))
        : value !== null && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => leaves(item, `${path}.${key}`))
          : value === null ? [] : [[path, value]];
    for (const [path, value] of leaves(data, "export")) expect(cells, path).toContain(value);
    // And every table, in one row: its values side by side.
    const rows = accountSheets(data)[1].rows.slice(1);
    expect(rows).toEqual(data.tables.map((item) => Object.values(item)));
  });

  it("makes a JSON file or a spreadsheet of it, named after the account and the day", async () => {
    const data = await accountExport(account, NOW);
    const json = exportFile("json", data);
    expect(json).toMatchObject({ name: "pokemon-uneon-Élodie-d-Uneon-2026-12-25.json", type: "application/json" });
    expect(JSON.parse(json.content as string)).toEqual(data);
    expect((json.content as string).endsWith("}\n")).toBe(true);

    const xlsx = exportFile("xlsx", data);
    expect(xlsx).toMatchObject({ name: "pokemon-uneon-Élodie-d-Uneon-2026-12-25.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const archive = new TextDecoder().decode(xlsx.content as Uint8Array);
    expect(archive.startsWith("PK\u0003\u0004")).toBe(true);
    expect(archive).toContain('<sheet name="Pokémon capturés" sheetId="4" r:id="rId4"/>');
    expect(archive).toContain(">Élodie d'Uneon !</t>");
    expect(archive).toContain(">Rouge vif</t>");

    // A pseudonym may be anything that is seen: the name of the file keeps its letters and digits only.
    const named = (pseudonyme: string) => exportFile("json", { ...data, compte: { ...data.compte, pseudonyme } }).name;
    expect(named("🎉 ✨")).toBe("pokemon-uneon-compte-2026-12-25.json");
    expect(named("a/b\\c:d*e?f\"g<h>i|j")).toBe("pokemon-uneon-a-b-c-d-e-f-g-h-i-j-2026-12-25.json");
    expect(named("サトシ 42")).toBe("pokemon-uneon-サトシ-42-2026-12-25.json");
    expect(named("x".repeat(40))).toBe(`pokemon-uneon-${"x".repeat(30)}-2026-12-25.json`);
  });

  it("hands the file to the browser, as a download", async () => {
    vi.useFakeTimers();
    const blobs: Blob[] = [];
    const revoked: string[] = [];
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => `blob:essai-${blobs.push(blob)}`,
      revokeObjectURL: (url: string) => { revoked.push(url); },
    });
    const clicked: Array<{ href: string; download: string }> = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download });
    });

    saveFile({ name: "essai.json", type: "application/json", content: "{}\n" });
    expect(clicked).toEqual([{ href: "blob:essai-1", download: "essai.json" }]);
    expect(blobs[0]).toMatchObject({ type: "application/json", size: 3 });
    // The address is left a moment to the browser, which may start the download after the click.
    expect(revoked).toEqual([]);
    vi.advanceTimersByTime(1000);
    expect(revoked).toEqual(["blob:essai-1"]);
  });
});
