import { moveData, talentOf } from "./characters/pokemonInfo";
import { titleForm, titleShown } from "./characters/titles";
import { evolutionLevel } from "./data/evolution";
import { loadPokedex } from "./data/pokemonData";
import { genderOf, pokemonName } from "./domain/character";
import { statsAtLevel } from "./domain/rules/stats";
import type { ExportFile } from "./exportData";
import type { Character, OwnedPokemon, TableExport } from "./types";
import type { PokemonEntry } from "./types/pokemon";
import { buildXlsx, sheetNames, XLSX_TYPE, type Cell, type Sheet } from "./xlsx";

/**
 * The export of a table to the spreadsheet, for its game masters (DOCUMENT_CODAGE.md, « Export ») : a .xlsx file laid
 * out as the workbook of the protagonists is (docs/lectures/protagonistes.md, §1.4 and §1.5), so that a sheet may be
 * copied into it: a tab « 💻PC » with every Pokémon of the table, 16 rows each, then one tab for each character, with
 * its identity at the top and its team in six blocks of 29 rows. What the site does not keep yet (the bag, the
 * badges) is left empty. Only loaded when asked for: it reads the Pokédex and the moves.
 */

/** A sheet written cell by cell, as the workbook is read: « C4 », « B12 ». */
class Grid {
  readonly rows: Cell[][] = [];

  set(column: string, row: number, value: Cell): void {
    if (value === null || value === undefined || value === "") return;
    const index = column.split("").reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
    while (this.rows.length < row) this.rows.push([]);
    const cells = this.rows[row - 1];
    while (cells.length <= index) cells.push(null);
    cells[index] = value;
  }
}

const PC_TAB = "💻PC";
const GUIDE_TAB = "Lisez-moi";
/** The first row of a block of the tab « 💻PC », and how many rows each takes. */
export const PC_FIRST_ROW = 3;
export const PC_BLOCK_ROWS = 16;
/** The first row of each of the six Pokémon of a team, in the tab of a character. */
export const TEAM_ROWS = [11, 40, 69, 98, 127, 156] as const;

const SEX = { m: "♂️", f: "♀️" } as const;
const NO_STATUS = "Pas de statut";
const shinyText = (pokemon: OwnedPokemon) => (pokemon.shiny ? "🌟" : "Pas shiny");
const sexText = (pokemon: OwnedPokemon) => (pokemon.sex ? SEX[pokemon.sex] : "?");

/** What the Pokédex says of a Pokémon of a character; its identifier alone when the Pokédex no longer has it. */
function described(pokemon: OwnedPokemon, pokedex: Map<string, PokemonEntry>) {
  const entry = pokedex.get(pokemon.formId);
  const species = entry?.nameFr ?? pokemon.formId;
  const base = entry?.baseStats?.length === 6 ? entry.baseStats : null;
  const stats = base ? statsAtLevel(base, pokemon.level) : null;
  return {
    entry,
    species,
    // As the workbook: the nickname, or the name of the species for a Pokémon without one.
    name: pokemonName(pokemon.nickname, species),
    emoji: entry?.emoji ?? "",
    types: [entry?.types[0] ?? "", entry?.types[1] ?? (entry ? "Rien" : "")],
    talent: talentOf(entry, pokemon.starter) ?? "",
    base,
    stats: stats ? [stats.hp, stats.attack, stats.defense, stats.specialAttack, stats.specialDefense, stats.speed] : null,
  };
}

/**
 * The name of the tab of a character, as the workbook names it: the emoji of its first Pokémon, then its name
 * (« 👻Abby »); its gender stands for a character without a Pokémon the Pokédex knows.
 */
export function characterTab(character: Character, pokedex: Map<string, PokemonEntry>): string {
  const first = character.pokemon.find((pokemon) => pokemon.starter) ?? character.pokemon[0];
  const emoji = (first && pokedex.get(first.formId)?.emoji) || genderOf(character.sheet.gender).emoji;
  return `${emoji}${character.sheet.name || "Sans nom"}`;
}

/** The tab « 💻PC »: the trainers in its first row, then every Pokémon of the table, those of a team first. */
function pcSheet(characters: Character[], tabs: Map<string, string>, pokedex: Map<string, PokemonEntry>): Sheet {
  const grid = new Grid();
  characters.forEach((character, index) => grid.set(columnName(4 + index), 1, tabs.get(character.id)));
  let row = PC_FIRST_ROW;
  for (const character of characters) {
    for (const pokemon of character.pokemon) {
      const { species, name, emoji, types, talent, base, stats } = described(pokemon, pokedex);
      // Where the workbook keeps the row of the Pokémon in its Pokédex: its identifier on the site.
      grid.set("A", row - 1, pokemon.formId);
      grid.set("A", row, emoji);
      grid.set("B", row, name);
      grid.set("C", row, species);
      grid.set("D", row, sexText(pokemon));
      grid.set("E", row, tabs.get(character.id));
      grid.set("F", row, tabs.get(character.id));
      grid.set("C", row + 1, pokemon.level);
      grid.set("D", row + 1, shinyText(pokemon));
      grid.set("B", row + 2, types[0]);
      grid.set("C", row + 2, types[1]);
      grid.set("C", row + 3, talent);
      stats?.forEach((value, index) => grid.set("B", row + 9 + index, value));
      base?.forEach((value, index) => grid.set("D", row + 9 + index, value));
      row += PC_BLOCK_ROWS;
    }
  }
  return { name: PC_TAB, rows: grid.rows };
}

/** The letters of a column: 0 → A, 25 → Z, 26 → AA. */
function columnName(index: number): string {
  let name = "";
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + (rest - 1) % 26) + name;
  return name;
}

/** The tab of a character: its identity, its team in six blocks, and to their right its Pokémon left in the PC. */
function characterSheet(character: Character, tab: string, pokedex: Map<string, PokemonEntry>): Sheet {
  const grid = new Grid();
  const { sheet } = character;
  grid.set("A", 2, genderOf(sheet.gender).emoji);
  grid.set("B", 2, sheet.name);
  grid.set("B", 3, sheet.age);
  if (character.title) {
    grid.set("C", 4, titleShown(character.title, sheet.gender));
    grid.set("D", 4, titleForm(character.title)?.effect);
  }
  grid.set("D", 6, character.ptdr);
  // « Sac » : the objects there is only one of.
  if (character.capstick) grid.set("C", 7, "Capstick");
  grid.set("C", 8, sheet.story);

  const team = character.pokemon.filter((pokemon) => pokemon.slot !== null);
  for (const pokemon of team) {
    const row = TEAM_ROWS[(pokemon.slot as number) - 1];
    if (row === undefined) continue;
    const { entry, species, name, emoji, types, talent, stats } = described(pokemon, pokedex);
    grid.set("A", row, emoji);
    grid.set("B", row, `${pokemon.slot}.`);
    grid.set("C", row, name);
    grid.set("D", row, species);
    grid.set("E", row, sexText(pokemon));
    grid.set("F", row, shinyText(pokemon));
    grid.set("C", row + 1, pokemon.level);
    grid.set("D", row + 1, evolutionLevel(entry?.evolution ?? null));
    grid.set("B", row + 2, types[0]);
    grid.set("C", row + 2, types[1]);
    grid.set("D", row + 2, pokemon.status || NO_STATUS);
    grid.set("C", row + 3, talent);
    grid.set("C", row + 10, pokemon.heldItem);
    // The HP it has now: at their most when the site keeps none.
    grid.set("C", row + 11, pokemon.hp ?? stats?.[0]);
    stats?.forEach((value, index) => grid.set("B", row + 12 + index, value));
    pokemon.moves.slice(0, 4).forEach((name, index) => {
      const move = moveData(name);
      grid.set("B", row + 19 + index, name);
      grid.set("C", row + 19 + index, move?.type ?? move?.typeNote);
      grid.set("D", row + 19 + index, move?.category ?? move?.categoryNote);
      grid.set("E", row + 19 + index, move?.power ?? move?.powerNote);
      grid.set("F", row + 19 + index, move?.alwaysHits ? "—" : move?.accuracy ?? move?.accuracyNote);
      grid.set("G", row + 19 + index, move?.effect);
    });
  }

  // To the right, where the workbook has the bag: the Pokémon out of the team.
  const stored = character.pokemon.filter((pokemon) => pokemon.slot === null);
  grid.set("K", 2, "Pokémon au PC");
  grid.set("L", 2, `(${character.pokemon.length} Pokémon capturé${character.pokemon.length > 1 ? "s" : ""})`);
  stored.forEach((pokemon, index) => {
    const { species, name } = described(pokemon, pokedex);
    grid.set("K", 3 + index, name);
    grid.set("L", 3 + index, `Nv ${pokemon.level}`);
    grid.set("M", 3 + index, species);
  });
  return { name: tab, rows: grid.rows };
}

/** What each tab holds, and where: for who opens the file without the workbook beside it. */
function guideSheet(data: TableExport, exportedAt: string): Sheet {
  return {
    name: GUIDE_TAB,
    rows: [
      ["Export de la table", data.table.name],
      ["Site", "Pokémon Uneon"],
      ["Exporté le", exportedAt],
      ["Personnages", data.characters.length],
      [],
      ["Onglet", "Cellules", "Contenu"],
      ["💻PC", "E1 et suivantes", "Les dresseurs de la table (le nom de leur onglet)"],
      ["💻PC", `Blocs de ${PC_BLOCK_ROWS} lignes à partir de la ligne ${PC_FIRST_ROW}`, "Un Pokémon par bloc, ceux de l'équipe d'abord, puis ceux du PC"],
      ["💻PC", "Ligne du bloc", "A emoji, B surnom, C espèce, D sexe, E et F dresseur ; la ligne au-dessus, en A : identifiant du Pokémon sur le site"],
      ["💻PC", "Lignes suivantes", "+1 : C niveau, D chromatique ; +2 : B et C types ; +3 : C talent ; +9 à +14 : B statistiques au niveau, D statistiques de base (PV, Atq, Déf, AtqSp, DéfSp, Vit)"],
      ["Fiche", "A2, B2, B3", "Genre, nom, âge"],
      ["Fiche", "C4, D4, D6", "Titre, effet du titre, points de réputation"],
      ["Fiche", "C7, C8", "Objets uniques du sac, histoire"],
      ["Fiche", `Blocs aux lignes ${TEAM_ROWS.join(", ")}`, "Les six Pokémon de l'équipe : A emoji, B place, C surnom, D espèce, E sexe, F chromatique"],
      ["Fiche", "Lignes suivantes", "+1 : C niveau, D niveau d'évolution ; +2 : B et C types, D statut ; +3 : C talent ; +10 : C objet tenu ; +11 : C PV actuels ; +12 à +17 : B statistiques ; +19 à +22 : capacités (B nom, C type, D catégorie, E puissance, F précision, G effet)"],
      ["Fiche", "K2 et dessous", "Les Pokémon hors de l'équipe : K surnom, L niveau, M espèce"],
      [],
      ["Non exporté", "", "Le sac, les badges et les Smartphones : le site ne les garde pas encore."],
    ],
  };
}

/** The sheets of the export of a table, in the order of the workbook: « 💻PC », then each character. */
export async function tableSheets(data: TableExport, now = new Date()): Promise<Sheet[]> {
  const pokedex = new Map((await loadPokedex()).map((pokemon) => [pokemon.id, pokemon]));
  // The names as the file will bear them (two characters of the same name), so that « 💻PC » names the right tab.
  const names = sheetNames([PC_TAB, ...data.characters.map((character) => characterTab(character, pokedex)), GUIDE_TAB]);
  const tabs = new Map(data.characters.map((character, index) => [character.id, names[index + 1]]));
  return [
    pcSheet(data.characters, tabs, pokedex),
    ...data.characters.map((character) => characterSheet(character, tabs.get(character.id) as string, pokedex)),
    guideSheet(data, now.toISOString()),
  ];
}

/** The name of a table as a part of the name of a file: its letters and digits, the rest as dashes. */
function fileNamePart(text: string): string {
  return [...text.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")].slice(0, 30).join("") || "table";
}

export async function tableExportFile(data: TableExport, now = new Date()): Promise<ExportFile> {
  return {
    name: `pokemon-uneon-table-${fileNamePart(data.table.name)}-${now.toISOString().slice(0, 10)}.xlsx`,
    type: XLSX_TYPE,
    content: buildXlsx(await tableSheets(data, now), now),
  };
}
