/**
 * What the base and the site both say of the map of a zone (migration 0028), apart from its drawing and its ways (zoneMap.ts): the
 * adapters read this on the first page, which the rest would weigh down.
 */
import type { MapMove, MapWeather } from "../../types";

/** The weathers of a zone (DOCUMENT_CODAGE.md, §8), and how the site shows them; none: « Aucune ». */
export const MAP_WEATHERS: readonly MapWeather[] = ["Zénith", "Pluie", "Grêle", "Tempête de sable"];
export const WEATHER_EMOJIS: Readonly<Record<MapWeather, string>> = { Zénith: "☀️", Pluie: "🌧️", Grêle: "🌨️", "Tempête de sable": "🌪️" };

/** The farthest spot the base keeps, and the heaviest map, in bytes. */
export const LAST_SPOT = 199;
export const MAP_WEIGHT_MAX = 65_536;

/** What the base answers, and the adapter of the browser with it. */
export const MAP_CHANGED = "Cette carte a été modifiée entre-temps.";
export const MAP_TOO_HEAVY = "Cette carte est trop lourde.";
export const MOVED_ZONE = "La table a changé de zone.";
export const NOT_YOUR_CHARACTER = "Un joueur ne déplace que son personnage.";
export const BAD_MOVE = "Déplacement illisible.";
export const IN_ENCOUNTER = "Ce personnage fait une rencontre : il bougera après.";
export const BUSY = "Ce personnage fait déjà une rencontre : il faut attendre sa fin.";
export const TABLE_BUSY = "Une rencontre de toute la table est déjà en cours : il faut attendre sa fin.";
export const FOUGHT = "La rencontre à remplacer est en plein combat : il faut attendre la fin de ce combat.";
export const TAKEN = "Ce Pokémon est déjà en pleine rencontre : ce personnage peut le rejoindre.";
export const FIGHTING = "Ce personnage est en combat : il faut attendre sa fin.";
export const NOT_YOURS = "Seul son joueur, ou un meneur de la table, agit pour un personnage.";
export const GONE = "Ce Pokémon n'est plus là.";
export const OUT_OF_SIGHT = "Ce Pokémon n'est pas visible : le scanner ne le voit pas.";
export const NO_GROUND = "Cet objet n'est plus là.";
export const NOTHING_COMES = "Aucun Pokémon visible ne vit ici à ce moment : rien ne viendrait.";
export const CROWDED = "Il y a déjà trop de Pokémon ici.";
export const REPELLED = "Une Repousse agit déjà pour ce personnage, jusqu'à la sortie de la zone.";
export const NOTHING_TO_REPEL = "Une Repousse ne servirait à rien : aucune rencontre obligatoire n'attend ce personnage ici.";
export const WHICH_TABLE = "Cet objet agit sur la carte d'une zone : ouvrez la table où l'utiliser.";
export const FED = "Ce Pokémon a déjà mangé une Baie Nanab.";
export const FEED_BEFORE = "Une Baie Nanab se donne avant le combat.";
export const FEED_TRADER = "Ce Pokémon échange une Baie Nanab contre un objet : faites le troc pendant sa rencontre.";
/** The most Pokémon in sight at once: the Miel and Doux Parfum bring no more. */
export const MOST_IN_SIGHT = 30;
/** The object that makes a Pokémon in sight come, the one that keeps them away, and the move that makes one come. */
export const HONEY = "Miel";
export const REPEL = "Repousse";
export const SCENT = "Doux Parfum";
/** What the site answers while the base does not have the maps yet, or not yet the Pokémon in sight. */
export const MAP_MISSING = "La base n'est pas encore à jour : la carte de zone attend la migration 0028.";
export const VISIBLE_MISSING = "La base n'est pas encore à jour : les Pokémon visibles attendent la migration 0029.";
export const MENU_MISSING = "La base n'est pas encore à jour : cette action attend la migration 0030.";

const isPlace = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= LAST_SPOT;
/** A spot the base keeps. */
export const isSpot = ({ x, y }: Omit<MapMove, "characterId">): boolean => isPlace(x) && isPlace(y);
