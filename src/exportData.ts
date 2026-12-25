import { PHOBIA_CATEGORIES } from "./data/phobias";
import { workbookPokedex } from "./data/pokemonData";
import { RAINBOW, SITE_COLORS } from "./palette";
import type { AppUser, Table, TableMembership, UserSettings } from "./types";
import { buildXlsx, XLSX_TYPE, type Sheet } from "./xlsx";

/**
 * What the site keeps about an account, for its user to take away in one click, as a JSON file or as a
 * spreadsheet (decision of 25/12/2026): the account, its tables, its settings and its captured Pokémon. The
 * characters and their Pokémon will join them once the site keeps them. This file is only loaded when asked for.
 */

export type ExportFormat = "json" | "xlsx";

export interface ExportedPokemon {
  identifiant: string;
  /** Null for a Pokémon that the site no longer has, or whose name could not be downloaded. */
  nom: string | null;
}

export interface AccountExport {
  site: "Pokémon Uneon";
  /** The version of this file: it changes with what is exported. */
  version: 2;
  /** ISO date. */
  exporteLe: string;
  compte: {
    pseudonyme: string;
    identifiant: string;
    /** A game master wrote a temporary password, still to be changed. */
    motDePasseTemporaire: boolean;
    /** ISO date of a « Mot de passe oublié » still waiting, if any. */
    motDePasseOublieLe: string | null;
  };
  tables: Array<{ nom: string; role: "meneur" | "joueur"; createur: boolean; sansMeneur: boolean; capstickObtenu: boolean }>;
  /** Null where the user chose nothing: the site then decides. */
  reglages: {
    theme: "clair" | "sombre" | null;
    /** "#rrggbb", or "arc-en-ciel". */
    couleur: string | null;
    /** The name the site gives that colour; null for a colour of the user's own. */
    nomCouleur: string | null;
    spoilers: "cachés" | "vignettes" | "affichés" | null;
    statistiques: "barres" | "radar" | null;
    phobies: string[];
    autresPeurs: string[];
  };
  pokemonCaptures: ExportedPokemon[];
  /** The Pokémon whose artwork, blurred for a phobia, the user cleared. */
  illustrationsDevoilees: ExportedPokemon[];
  /** Not kept by the site yet. */
  personnages: never[];
}

export interface AccountData {
  user: AppUser;
  tables: Table[];
  memberships: TableMembership[];
  settings: UserSettings;
}

export interface ExportFile {
  name: string;
  /** What a browser is told when it saves the file. */
  type: string;
  content: string | Uint8Array<ArrayBuffer>;
}

const SPOILERS = { hidden: "cachés", thumbnails: "vignettes", shown: "affichés" } as const;

/** The names of these Pokémon. Those of the official ones are downloaded only when one of them is asked for. */
async function pokemonNames(ids: string[]): Promise<Map<string, string>> {
  const names = new Map(workbookPokedex.map((pokemon) => [pokemon.id, pokemon.nameFr]));
  if (ids.some((id) => !names.has(id))) {
    try {
      const officials = (await import("./data/officiels.json")).default as Array<{ id: string; nameFr: string }>;
      for (const official of officials) if (!names.has(official.id)) names.set(official.id, official.nameFr);
    } catch {
      // Out of reach (no network): those Pokémon are exported with their identifier alone.
    }
  }
  return names;
}

export async function accountExport({ user, tables, memberships, settings }: AccountData, now = new Date()): Promise<AccountExport> {
  const names = await pokemonNames([...(settings.captured ?? []), ...(settings.revealed ?? [])]);
  const named = (ids: string[] = []): ExportedPokemon[] => ids.map((id) => ({ identifiant: id, nom: names.get(id) ?? null }));
  const color = settings.color ?? null;
  return {
    site: "Pokémon Uneon",
    version: 2,
    exporteLe: now.toISOString(),
    compte: {
      pseudonyme: user.pseudonyme,
      identifiant: user.id,
      motDePasseTemporaire: Boolean(user.mustChangePassword),
      motDePasseOublieLe: user.passwordResetRequestedAt ?? null,
    },
    tables: tables.map((table) => ({
      nom: table.name,
      role: memberships.some((item) => item.tableId === table.id && item.userId === user.id && item.role === "mj") ? "meneur" : "joueur",
      createur: table.ownerId === user.id,
      sansMeneur: table.ownerId === null,
      capstickObtenu: table.capstickObtained,
    })),
    reglages: {
      theme: settings.theme === "dark" ? "sombre" : settings.theme === "light" ? "clair" : null,
      couleur: color === RAINBOW ? "arc-en-ciel" : color,
      nomCouleur: SITE_COLORS.find((item) => item.value === color)?.label ?? null,
      spoilers: settings.spoilers ? SPOILERS[settings.spoilers] : null,
      statistiques: settings.statsView === "radar" ? "radar" : settings.statsView === "bars" ? "barres" : null,
      phobies: (settings.phobias ?? []).map((key) => PHOBIA_CATEGORIES.find((category) => category.key === key)?.label ?? key),
      autresPeurs: settings.customPhobias ?? [],
    },
    pokemonCaptures: named(settings.captured),
    illustrationsDevoilees: named(settings.revealed),
    personnages: [],
  };
}

/**
 * The same data as sheets of a spreadsheet, written for a reader: every value of the JSON file is in it (decision of
 * the author, 25/12/2026: both exports hold everything), only worded for a reader.
 */
export function accountSheets(data: AccountExport): Sheet[] {
  const chosen = (value: string | null) => value ?? "(choix du site)";
  const pokemon = (list: ExportedPokemon[]) => list.map((item) => [item.identifiant, item.nom ?? "(nom inconnu)"]);
  return [
    {
      name: "Compte",
      rows: [
        ["Donnée", "Valeur"],
        ["Site", data.site],
        ["Version du fichier", data.version],
        ["Exporté le", data.exporteLe],
        ["Pseudonyme", data.compte.pseudonyme],
        ["Identifiant du compte", data.compte.identifiant],
        ["Mot de passe temporaire à changer", data.compte.motDePasseTemporaire],
        ["Mot de passe oublié demandé le", data.compte.motDePasseOublieLe ?? "(aucune demande)"],
      ],
    },
    {
      name: "Tables",
      rows: [
        ["Table", "Rôle", "Créateur", "Sans meneur", "Capstick obtenu"],
        ...data.tables.map((table) => [table.nom, table.role, table.createur, table.sansMeneur, table.capstickObtenu]),
      ],
    },
    {
      name: "Réglages",
      rows: [
        ["Réglage", "Valeur"],
        ["Thème", chosen(data.reglages.theme)],
        ["Couleur du site", chosen(data.reglages.couleur)],
        ["Nom de la couleur", data.reglages.nomCouleur ?? (data.reglages.couleur ? "(couleur personnelle)" : "(choix du site)")],
        ["Spoilers du Pokédex", chosen(data.reglages.spoilers)],
        ["Statistiques des fiches", chosen(data.reglages.statistiques)],
        ...data.reglages.phobies.map((label) => ["Phobie", label]),
        ...data.reglages.autresPeurs.map((text) => ["Autre peur", text]),
      ],
    },
    { name: "Pokémon capturés", rows: [["Identifiant", "Pokémon"], ...pokemon(data.pokemonCaptures)] },
    { name: "Illustrations dévoilées", rows: [["Identifiant", "Pokémon"], ...pokemon(data.illustrationsDevoilees)] },
    // Empty until the site keeps characters: the JSON file has the same empty list.
    { name: "Personnages", rows: [["Personnage"]] },
  ];
}

/** A pseudonym as a part of the name of a file: its letters and digits, of any alphabet, the rest as dashes. */
function fileNamePart(text: string): string {
  return [...text.normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "")].slice(0, 30).join("") || "compte";
}

export function exportFile(format: ExportFormat, data: AccountExport): ExportFile {
  const name = `pokemon-uneon-${fileNamePart(data.compte.pseudonyme)}-${data.exporteLe.slice(0, 10)}`;
  return format === "json"
    ? { name: `${name}.json`, type: "application/json", content: `${JSON.stringify(data, null, 2)}\n` }
    : { name: `${name}.xlsx`, type: XLSX_TYPE, content: buildXlsx(accountSheets(data), new Date(data.exporteLe)) };
}

/** Has the browser save the file, as a download. */
export function saveFile(file: ExportFile): void {
  const url = URL.createObjectURL(new Blob([file.content], { type: file.type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  // Not at once: some browsers only start the download after the click has returned.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
