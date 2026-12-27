/**
 * The lure used from the bag goes in the fishing game of its player (demand of 27/12/2026): `public/peche-minijeu.html`
 * reads it, on this device, for the account signed in, and keeps the last one used.
 */
export const FISHING_LURE_KEY = "pokemon-uneon:fishing-lure";

/** Notes the lure (its type: « Eau ») for the account `userId`. */
export function rememberLure(userId: string, type: string): void {
  try {
    localStorage.setItem(`${FISHING_LURE_KEY}:${userId}`, type);
  } catch {
    // A browser that keeps nothing: the player chooses the lure in the game.
  }
}
