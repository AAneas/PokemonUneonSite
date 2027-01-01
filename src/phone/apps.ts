import { lazy, type ComponentType } from "react";
import type { ScanTeam } from "../characters/scan";
import type { GameAdapter } from "../data/gameAdapter";
import type { Opening } from "../domain/map/zoneMap";
import type { Table, TableCharacter } from "../types";
import type { Sight, Target } from "./sight";

/*
 * The apps of the Smartphone (V0, step 7), each in its own file. An app declares a manifest: its icon, and what it is allowed to read
 * and to do (DOCUMENT_CODAGE.md, S20); the Smartphone gives it nothing else. A new one is a line here, and its screen.
 */

/** What the page of a table gives to the Smartphone; the names are the permissions of the manifests. */
export interface PhoneServices {
  /** The team of the character, beside which a Pokémon is strong or weak. */
  team: ScanTeam | undefined;
  /** Opens the Pokédex of the character: as it was, on a Pokémon, or on the Pokémon of a zone (its name). */
  pokedex: (where?: { pokemonId?: string; zone?: string }) => void;
  /** The Pokémon in sight, and what makes the base say what one of them is. */
  sight: Sight & { scan: (target: Target) => Promise<void> };
  /** Where everyone is, and the places of the zone. */
  places: {
    adapter: GameAdapter;
    table: Table;
    /** The user leads the table. */
    master: boolean;
    userId: string;
    characters: TableCharacter[] | null;
    /** Grows with the journal of the tables. */
    version: number;
    /** Goes into a shop, the Centre Pokémon or the workshop, as a click on the terrain does. */
    enter: (opening: Opening) => void;
    /** The table went to another zone. */
    changed: () => Promise<void> | void;
  };
}
export type Permission = keyof PhoneServices;
export type PhoneAppId = "pokedex" | "scanner" | "map";

interface Manifest<P extends Permission> {
  id: PhoneAppId;
  name: string;
  icon: string;
  permissions: readonly P[];
  /** On its screen, the Smartphone is turned on its side. */
  wide?: true;
  /** Its screen, downloaded the first time it opens; an app without one only leads elsewhere (`open`). */
  screen?: ComponentType<Pick<PhoneServices, P>>;
  open?: (given: Pick<PhoneServices, P>) => void;
}
export type PhoneApp = Manifest<Permission>;

const app = <P extends Permission>(manifest: Manifest<P>) => manifest as unknown as PhoneApp;

export const PHONE_APPS: readonly PhoneApp[] = [
  app({ id: "pokedex", name: "Pokédex", icon: "📕", permissions: ["pokedex"], open: ({ pokedex }) => pokedex() }),
  app({ id: "scanner", name: "Scanner", icon: "🔍", permissions: ["sight", "team", "pokedex"], screen: lazy(() => import("./ScannerApp")) }),
  app({ id: "map", name: "Carte", icon: "🗺️", permissions: ["places", "pokedex"], wide: true, screen: lazy(() => import("./MapApp")) }),
];

/** What an app receives: what its manifest asks for, and nothing else. */
export const givenTo = ({ permissions }: PhoneApp, services: PhoneServices) => Object.fromEntries(permissions.map((one) => [one, services[one]])) as unknown as PhoneServices;
