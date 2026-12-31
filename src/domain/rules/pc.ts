import type { Character } from "../../types";
import { CAPSTICK_FINAL_LEVEL } from "./capture";

/**
 * What may go between the team of a character and its PC, as `check_pc` (migration 0024): both ways at a Centre Pokémon, and
 * anywhere for an NPC, whom no table follows; elsewhere, the Capstick sends there, and brings back once upgraded at the Centre
 * Ranger 8 (questionnaires 119 and 138). A player does nothing while no game master is connected (31/12/2026): not told here.
 */
export function pcAccess({ npc, capstick, capstickUpgrades = 0 }: Pick<Character, "npc" | "capstick" | "capstickUpgrades">, atCenter = false): { store: boolean; take: boolean } {
  const all = atCenter || npc;
  return { store: all || capstick === true, take: all || (capstick === true && capstickUpgrades >= CAPSTICK_FINAL_LEVEL) };
}
