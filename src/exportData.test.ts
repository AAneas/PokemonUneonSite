import { afterEach, describe, expect, it, vi } from "vitest";
import { workbookPokedex } from "./data/pokemonData";
import { accountExport, accountSheets, exportFile, saveFile, type AccountData } from "./exportData";
import type { Character, Table } from "./types";

// What the export of an account holds, and the two files made of it. The .xlsx format itself: xlsx.test.ts.

const table = (id: string, name: string, ownerId: string | null): Table =>
  ({ id, name, inviteCode: `CODE${id.toUpperCase()}`, ownerId, updatedAt: "2026-12-25T10:00:00.000Z", capstickObtained: false });

const [first, second] = workbookPokedex;
const NOW = new Date("2026-12-25T18:04:05.000Z");

// A character with two Pokémon, one of them in the PC; it plays at a table the user left since (t9).
const character: Character = {
  id: "c1", userId: "u1", ownerName: "Élodie d'Uneon !", npc: false, draft: false,
  sheet: {
    name: "Iris", age: "12 ans", gender: "fille", story: "Née au bord de la mer.", illustration: "https://exemple.org/iris.png", shell: "v2",
  },
  ptdr: 2150, expertise: "confirme", nuzlocke: true, capstick: true, title: "Gamine", tableIds: ["t1", "t3", "t9"], activeIn: ["t1"],
  pokemon: [
    {
      id: "p1", formId: first.id, nickname: "", sex: "f", level: 5, hp: null, status: null, shiny: true, moves: ["Charge", "Rugissement"],
      heldItem: null, slot: 1, starter: true, region: "Uneon", createdAt: "2026-12-25T11:00:00.000Z",
    },
    {
      id: "p2", formId: "0025", nickname: "Brindille", sex: null, level: 7, hp: 12, status: "Paralysie", shiny: false,
      moves: ["Éclair", "Vive-Attaque", "Mimi-Queue", "Cage-Éclair"], heldItem: "Baie Oran", slot: null, starter: false, region: "Classique",
      createdAt: "2026-12-25T11:30:00.000Z",
    },
  ],
  createdAt: "2026-12-25T11:00:00.000Z", updatedAt: "2026-12-25T12:00:00.000Z",
};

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
    theme: "dark", color: "#dc2626", spoilers: "hidden", statsView: "bars", buttonLabels: "label", fontSize: 130, volume: 45,
    // One of Uneon, an official one (its name is downloaded then), and one that the site no longer has.
    wanted: [first.id, "0025", "disparu"],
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
      version: 4,
      exporteLe: "2026-12-25T18:04:05.000Z",
      compte: { pseudonyme: "Élodie d'Uneon !", identifiant: "u1", motDePasseTemporaire: false, motDePasseOublieLe: null },
      tables: [
        { nom: "La Table", role: "meneur", createur: true, sansMeneur: false, capstickObtenu: false },
        { nom: "Orpheline", role: "joueur", createur: false, sansMeneur: true, capstickObtenu: false },
        { nom: "Chez Chen", role: "meneur", createur: false, sansMeneur: false, capstickObtenu: false },
      ],
      reglages: {
        theme: "sombre", couleur: "#dc2626", nomCouleur: "Rouge vif", spoilers: "cachés", statistiques: "barres",
        boutons: "libellés", tailleDuTexte: 130, volume: 45,
        phobies: ["Araignées et scorpions", "ancienne-phobie"], autresPeurs: ["Clowns tristes"],
      },
      pokemonVoulus: [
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
      reglages: {
        theme: null, couleur: "arc-en-ciel", nomCouleur: "Arc-en-ciel", spoilers: null, statistiques: null, boutons: null, tailleDuTexte: null,
        volume: null, phobies: [], autresPeurs: [],
      },
      pokemonVoulus: [],
      illustrationsDevoilees: [],
    });
    expect(data.personnages).toEqual([]);
    expect(accountSheets(data).map((sheet) => sheet.rows)).toEqual([
      expect.arrayContaining([["Pseudonyme", "Élodie d'Uneon !"]]),
      [["Table", "Rôle", "Créateur", "Sans meneur", "Capstick obtenu"]],
      [
        ["Réglage", "Valeur"], ["Thème", "(choix du site)"], ["Couleur du site", "arc-en-ciel"], ["Nom de la couleur", "Arc-en-ciel"],
        ["Spoilers du Pokédex", "(choix du site)"], ["Statistiques des fiches", "(choix du site)"], ["Boutons", "(choix du site)"],
        ["Taille du texte (%)", "(choix du site)"], ["Volume (%)", "(choix du site)"],
      ],
      [["Identifiant", "Pokémon"]],
      [["Identifiant", "Pokémon"]],
      [expect.arrayContaining(["Personnage", "PNJ", "En création"])],
      [["Personnage", "Table", "Personnage actif"]],
      [expect.arrayContaining(["Personnage", "Identifiant", "Espèce"])],
    ]);
    expect(accountSheets(await accountExport({ ...account, settings: {} }, NOW))[2].rows.slice(2, 4)).toEqual([["Couleur du site", "(choix du site)"], ["Nom de la couleur", "(choix du site)"]]);
  });

  it("writes it as sheets for a reader", async () => {
    const sheets = accountSheets(await accountExport(account, NOW));
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Compte", "Tables", "Réglages", "Pokémon voulus", "Illustrations dévoilées", "Personnages", "Tables des personnages", "Pokémon des personnages",
    ]);
    expect(sheets[0].rows).toEqual([
      ["Donnée", "Valeur"],
      ["Site", "Pokémon Uneon"],
      ["Version du fichier", 4],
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
      ["Boutons", "libellés"],
      ["Taille du texte (%)", 130],
      ["Volume (%)", 45],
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
      characters: [character, { ...character, id: "c2", npc: true, draft: true, title: null, pokemon: [], tableIds: [], activeIn: [] }],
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

  it("holds the characters of the account, with their Pokémon and the tables they play in", async () => {
    const data = await accountExport({ ...account, characters: [character] }, NOW);
    expect(data.personnages).toEqual([{
      nom: "Iris", pnj: false, enCreation: false, age: "12 ans", genre: "Fille", histoire: "Née au bord de la mer.",
      illustration: "https://exemple.org/iris.png", coque: "Apparence v2",
      titre: "Gamine", expertise: "Confirmé", pointsDeReputation: 2150, nuzlocke: true, capstick: true,
      // Not the table it played in before the user left it.
      tables: [{ nom: "La Table", actif: true }, { nom: "Chez Chen", actif: false }],
      creeLe: "2026-12-25T11:00:00.000Z", modifieLe: "2026-12-25T12:00:00.000Z",
      pokemon: [
        {
          identifiant: first.id, espece: first.nameFr, surnom: null, sexe: "femelle", niveau: 5, pv: null, statut: null, chromatique: true,
          capacites: ["Charge", "Rugissement"], objet: null, place: 1, region: "Uneon", premierPokemon: true,
        },
        {
          identifiant: "0025", espece: "Pikachu", surnom: "Brindille", sexe: null, niveau: 7, pv: 12, statut: "Paralysie", chromatique: false,
          capacites: ["Éclair", "Vive-Attaque", "Mimi-Queue", "Cage-Éclair"], objet: "Baie Oran", place: null, region: "Classique", premierPokemon: false,
        },
      ],
    }]);
    const sheets = accountSheets(data);
    expect(sheets[6].rows.slice(1)).toEqual([["Iris", "La Table", true], ["Iris", "Chez Chen", false]]);
    expect(sheets[7].rows.slice(1)).toEqual([
      ["Iris", first.id, first.nameFr, "(aucun)", "femelle", 5, "(au maximum)", "(aucun)", true, "Charge", "Rugissement", "", "", "(aucun)", 1, "Uneon", true],
      ["Iris", "0025", "Pikachu", "Brindille", "(non renseigné)", 7, 12, "Paralysie", false, "Éclair", "Vive-Attaque", "Mimi-Queue", "Cage-Éclair", "Baie Oran", "(PC)", "Classique", false],
    ]);
    // Without an illustration.
    const bare = await accountExport({ ...account, characters: [{ ...character, sheet: { ...character.sheet, illustration: "" } }] }, NOW);
    expect(bare.personnages.map((item) => item.illustration)).toEqual([null]);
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
    expect(archive).toContain('<sheet name="Pokémon voulus" sheetId="4" r:id="rId4"/>');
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
