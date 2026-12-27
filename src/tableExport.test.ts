import { afterEach, describe, expect, it } from "vitest";
import { resetOfficials } from "./data/pokemonData";
import { emptySheet } from "./domain/character";
import { setAppliedSpeciesChanges } from "./speciesChanges";
import { characterTab, PC_BLOCK_ROWS, PC_FIRST_ROW, tableExportFile, tableSheets, TEAM_ROWS } from "./tableExport";
import type { Character, OwnedPokemon, Table, TableExport } from "./types";
import { XLSX_TYPE, type Cell, type Sheet } from "./xlsx";

// The export of a table to the spreadsheet: which cell holds what, as the workbook of the protagonists lays them out.

const NOW = new Date("2026-12-26T20:15:00.000Z");
const TABLE: Table = { id: "t1", name: "Table d'Uneon : été !", inviteCode: "ABC", ownerId: "chen", updatedAt: "", capstickObtained: true, scenario: "campagne" };

function pokemon(formId: string, slot: number | null, more: Partial<OwnedPokemon> = {}): OwnedPokemon {
  return {
    id: `p-${formId}-${slot}`, formId, nickname: "", sex: null, level: 5, hp: null, status: null, shiny: false, moves: [], heldItem: null, slot,
    starter: false, region: "", createdAt: "", ...more,
  };
}

function character(id: string, name: string, more: Partial<Character> = {}): Character {
  return {
    id, userId: `u-${id}`, ownerName: `Joueur de ${name}`, npc: false, draft: false, sheet: { ...emptySheet("t1"), name }, ptdr: 2000, expertise: "debutant",
    nuzlocke: false, title: null, tableIds: ["t1"], activeIn: ["t1"], pokemon: [], createdAt: "", updatedAt: "", ...more,
  };
}

const IRIS = character("c1", "Iris", {
  sheet: { ...emptySheet("t1"), name: "Iris", age: "12 ans", gender: "fille", story: "Née à Bourg Saint Fines-Herbes." },
  title: "Richard", ptdr: 2500, capstick: true,
  pokemon: [
    pokemon("U1", 1, { nickname: "Bubu", sex: "f", starter: true, moves: ["Charge", "Rugissement"] }),
    pokemon("U4", 2, { sex: "m", level: 7, shiny: true, hp: 9, status: "Brûlure", heldItem: "Baie Oran", moves: ["Météores", "Capacité inconnue"] }),
    pokemon("XYZ", null, { level: 3 }),
  ],
});
// The same name, by another player; and a character whose Pokémon the Pokédex does not know.
const OTHER_IRIS = character("c2", "Iris", { pokemon: [pokemon("U1", 1, { starter: true })] });
const ZED = character("c3", "Zed", { sheet: { ...emptySheet("t1"), name: "Zed", gender: "garcon" } });
const DATA: TableExport = { table: TABLE, characters: [IRIS, OTHER_IRIS, ZED] };

/** What a cell of a sheet holds, named as a spreadsheet names it: « C4 ». */
function cell(sheet: Sheet, ref: string): Cell {
  const [, letters, digits] = /^([A-Z]+)(\d+)$/.exec(ref) as RegExpExecArray;
  const column = letters.split("").reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  return sheet.rows[Number(digits) - 1]?.[column] ?? null;
}
const cells = (sheet: Sheet, refs: string[]) => refs.map((ref) => cell(sheet, ref));

describe("the export of a table to the spreadsheet", () => {
  afterEach(() => {
    setAppliedSpeciesChanges({});
    resetOfficials();
  });

  it("names the tabs as the workbook does: « 💻PC », each character by the emoji of its first Pokémon, then « Lisez-moi »", async () => {
    const sheets = await tableSheets(DATA, NOW);
    // Two characters of the same name keep each a tab; without a Pokémon known, the gender of the character.
    expect(sheets.map((sheet) => sheet.name)).toEqual(["💻PC", "🐸Iris", "🐸Iris (2)", "👦Zed", "Lisez-moi"]);
    expect(characterTab(character("c4", ""), new Map())).toBe("🧒Sans nom");
  });

  it("writes the tab « 💻PC »: the trainers in its first row, then a block of 16 rows for each Pokémon", async () => {
    const [pc] = await tableSheets(DATA, NOW);
    expect(PC_FIRST_ROW).toBe(3);
    expect(PC_BLOCK_ROWS).toBe(16);
    expect(cells(pc, ["D1", "E1", "F1", "G1", "H1"])).toEqual([null, "🐸Iris", "🐸Iris (2)", "👦Zed", null]);
    // Bubu, the first Pokémon of Iris: its identifier on the site above its block.
    expect(cells(pc, ["A2", "A3", "B3", "C3", "D3", "E3", "F3"])).toEqual(["U1", "🐸", "Bubu", "Bulbizarre", "♀️", "🐸Iris", "🐸Iris"]);
    expect(cells(pc, ["C4", "D4", "B5", "C5", "C6"])).toEqual([5, "Pas shiny", "Glace", "Rien", null]);
    expect(cells(pc, ["B12", "B13", "B14", "B15", "B16", "B17"])).toEqual([23, 11, 11, 13, 13, 11]);
    expect(cells(pc, ["D12", "D13", "D14", "D15", "D16", "D17"])).toEqual([45, 49, 49, 65, 65, 45]);
    // Then Salamèche, without a nickname: the name of its species; shiny, with its talent.
    expect(cells(pc, ["A18", "A19", "B19", "C19", "D19", "E19"])).toEqual(["U4", "🦎", "Salamèche", "Salamèche", "♂️", "🐸Iris"]);
    expect(cells(pc, ["C20", "D20", "B21", "C21", "C22"])).toEqual([7, "🌟", "Dragon", "Rien", "Intimidation"]);
    // A Pokémon the Pokédex no longer has keeps its identifier, without what the Pokédex said of it.
    expect(cells(pc, ["A34", "A35", "B35", "C35", "D35", "E35", "C36", "B37", "C37", "B44", "D44"])).toEqual(["XYZ", null, "XYZ", "XYZ", "?", "🐸Iris", 3, null, null, null, null]);
    // The Pokémon of the next character follows, named after its own tab.
    expect(cells(pc, ["A50", "B51", "E51", "F51"])).toEqual(["U1", "Bulbizarre", "🐸Iris (2)", "🐸Iris (2)"]);
    expect(cell(pc, "A66")).toBeNull();
  });

  it("writes the tab of a character: its identity, then its team in six blocks of 29 rows", async () => {
    const [, iris, , zed] = await tableSheets(DATA, NOW);
    expect(TEAM_ROWS).toEqual([11, 40, 69, 98, 127, 156]);
    expect(cells(iris, ["A2", "B2", "B3", "C4", "D6", "C7", "C8"])).toEqual(["👧", "Iris", "12 ans", "Richarde", 2500, "Capstick", "Née à Bourg Saint Fines-Herbes."]);
    expect(cell(iris, "D4")).toContain("+2 000 PtdR");

    expect(cells(iris, ["A11", "B11", "C11", "D11", "E11", "F11"])).toEqual(["🐸", "1.", "Bubu", "Bulbizarre", "♀️", "Pas shiny"]);
    expect(cells(iris, ["C12", "D12", "B13", "C13", "D13", "C14", "C21"])).toEqual([5, 16, "Glace", "Rien", "Pas de statut", null, null]);
    // Its HP at their most while the site keeps none, then its statistics at its level.
    expect(cells(iris, ["C22", "B23", "B24", "B25", "B26", "B27", "B28"])).toEqual([23, 23, 11, 11, 13, 13, 11]);
    expect(cells(iris, ["B30", "C30", "D30", "E30", "F30", "G30"])).toEqual(["Charge", "Normal", "Physique", 40, 100, null]);
    expect(cells(iris, ["B31", "C31", "D31", "E31", "F31", "G31"])).toEqual(["Rugissement", "Normal", "Statut", 0, 100, "Baisse attaque adverse"]);
    expect(cell(iris, "B32")).toBeNull();

    expect(cells(iris, ["A40", "B40", "C40", "D40", "E40", "F40"])).toEqual(["🦎", "2.", "Salamèche", "Salamèche", "♂️", "🌟"]);
    expect(cells(iris, ["C41", "D41", "B42", "C42", "D42", "C43", "C50", "C51"])).toEqual([7, 16, "Dragon", "Rien", "Brûlure", "Intimidation", "Baie Oran", 9]);
    expect(cell(iris, "B52")).toBe(27);
    // A move that always hits; one the site does not know keeps its name alone.
    expect(cells(iris, ["B59", "C59", "D59", "E59", "F59"])).toEqual(["Météores", "Normal", "Spéciale", 60, "—"]);
    expect(cells(iris, ["B60", "C60", "E60", "F60"])).toEqual(["Capacité inconnue", null, null, null]);
    expect(cell(iris, "A69")).toBeNull();
    // To the right: what is left in the PC.
    expect(cells(iris, ["K2", "L2", "K3", "L3", "M3", "K4"])).toEqual(["Pokémon au PC", "(3 Pokémon capturés)", "XYZ", "Nv 3", "XYZ", null]);

    // A character without a title, a Capstick or a Pokémon.
    expect(cells(zed, ["A2", "B2", "B3", "C4", "D4", "D6", "C7", "C8", "A11", "L2"])).toEqual(["👦", "Zed", null, null, null, 2000, null, null, null, "(0 Pokémon capturé)"]);
  });

  it("never writes the pseudonym of a player, and says in « Lisez-moi » what the file holds", async () => {
    const sheets = await tableSheets(DATA, NOW);
    expect(JSON.stringify(sheets)).not.toContain("Joueur de");
    const guide = sheets[4];
    expect(guide.rows.slice(0, 4)).toEqual([["Export de la table", "Table d'Uneon : été !"], ["Site", "Pokémon Uneon"], ["Exporté le", "2026-12-26T20:15:00.000Z"], ["Personnages", 3]]);
    expect(guide.rows.at(-1)).toEqual(["Non exporté", "", "Le sac, les badges et les Smartphones : le site ne les garde pas encore."]);
  });

  it("shows the species as game masters changed them for the whole site", async () => {
    setAppliedSpeciesChanges({ U1: { types: ["Plante", "Fée"], ability: "Chlorophylle", baseStats: [60, 49, 49, 65, 65, 45] } });
    const [pc, iris] = await tableSheets(DATA, NOW);
    expect(cells(pc, ["B5", "C5", "C6", "D12"])).toEqual(["Plante", "Fée", "Chlorophylle", 60]);
    expect(cells(iris, ["B13", "C13", "C14"])).toEqual(["Plante", "Fée", "Chlorophylle"]);
  });

  it("makes a .xlsx file named after the table and the day", async () => {
    const file = await tableExportFile(DATA, NOW);
    expect(file.name).toBe("pokemon-uneon-table-Table-d-Uneon-été-2026-12-26.xlsx");
    expect(file.type).toBe(XLSX_TYPE);
    // Stored without compression: the names of its tabs are read in it as they are.
    const text = new TextDecoder().decode(file.content as Uint8Array);
    expect(text.startsWith("PK")).toBe(true);
    for (const [index, name] of ["💻PC", "🐸Iris", "🐸Iris (2)", "👦Zed", "Lisez-moi"].entries()) {
      expect(text).toContain(`<sheet name="${name}" sheetId="${index + 1}"`);
    }
    expect((await tableExportFile({ table: { ...TABLE, name: " ?! " }, characters: [] }, NOW)).name).toBe("pokemon-uneon-table-table-2026-12-26.xlsx");
  });
});
