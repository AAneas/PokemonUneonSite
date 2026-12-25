import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { artworkDirection, startArtworkDirections, turnArtwork, useArtworkDirection } from "./artworkDirections";
import { ARTWORK_DIRECTIONS_KEY } from "./data/localAdapter";
import { clearLogs, getLogs } from "./logger";
import type { PokemonEntry } from "./types/pokemon";

/** A Pokémon as far as the direction of its artwork goes: its identifier, and what was noted by eye if anything. */
const pokemon = (id: string, facesRight?: boolean) => ({ id, ...(facesRight === undefined ? {} : { facesRight }) }) as PokemonEntry;
const flamiaou = pokemon("U725", false);
const herbizarre = pokemon("U2", true);
const salameche = pokemon("U4");

/** What game masters turned round, kept in memory as the adapter of the site keeps it. */
function fakeStore(initial: Record<string, boolean> = {}) {
  const saved = { ...initial };
  return {
    saved,
    loadArtworkDirections: async () => ({ ...saved }),
    saveArtworkDirection: async (pokemonId: string, facesRight: boolean) => { saved[pokemonId] = facesRight; },
  };
}

/** A store that answers when the test says so. */
function slowStore() {
  let answer!: (saved: Record<string, boolean>) => void;
  const read = new Promise<Record<string, boolean>>((resolve) => { answer = resolve; });
  return { ...fakeStore(), loadArtworkDirections: () => read, answer };
}

describe("direction of the artworks", () => {
  afterEach(async () => {
    // Nothing turned round is left for the next test.
    await startArtworkDirections(fakeStore());
    localStorage.clear();
    clearLogs();
  });

  it("takes an artwork nobody looked at to face left, and tells it was not checked", () => {
    expect(artworkDirection(salameche, {})).toEqual({ facesRight: false, checked: false });
    expect(artworkDirection(herbizarre, {})).toEqual({ facesRight: true, checked: true });
    expect(artworkDirection(flamiaou, {})).toEqual({ facesRight: false, checked: true });
    // What a game master saved comes first, whatever was noted; what is saved for another Pokémon changes nothing.
    expect(artworkDirection(herbizarre, { U2: false })).toEqual({ facesRight: false, checked: true });
    expect(artworkDirection(salameche, { U4: true })).toEqual({ facesRight: true, checked: true });
    expect(artworkDirection(salameche, { U2: true })).toEqual({ facesRight: false, checked: false });
  });

  it("reads what game masters turned round once a user is signed in", async () => {
    await startArtworkDirections(fakeStore({ U725: true }));
    expect(artworkDirection(flamiaou)).toEqual({ facesRight: true, checked: true });
    expect(artworkDirection(herbizarre)).toEqual({ facesRight: true, checked: true });
    expect(artworkDirection(salameche)).toEqual({ facesRight: false, checked: false });
  });

  it("turns an artwork round at once, and saves it", async () => {
    const store = fakeStore();
    await startArtworkDirections(store);
    turnArtwork(flamiaou);
    expect(artworkDirection(flamiaou).facesRight).toBe(true);
    expect(store.saved).toEqual({ U725: true });

    // Back as it was noted: saved too, so that everyone gets the last word of the game master.
    turnArtwork(flamiaou);
    expect(artworkDirection(flamiaou).facesRight).toBe(false);
    expect(store.saved).toEqual({ U725: false });

    turnArtwork(salameche);
    expect(artworkDirection(salameche)).toEqual({ facesRight: true, checked: true });
    expect(store.saved).toEqual({ U725: false, U4: true });
  });

  it("keeps an artwork turned round while the saved ones were still being read", async () => {
    const store = slowStore();
    const reading = startArtworkDirections(store);
    turnArtwork(flamiaou);
    expect(artworkDirection(flamiaou).facesRight).toBe(true);
    expect(store.saved).toEqual({ U725: true });

    // The answer was sent before the click: it still says that Flamiaou faces left.
    store.answer({ U725: false, U2: false });
    await reading;
    expect(artworkDirection(flamiaou).facesRight).toBe(true);
    expect(artworkDirection(herbizarre).facesRight).toBe(false);
  });

  it("drops a reading that ends after a later one started", async () => {
    const first = slowStore();
    const firstReading = startArtworkDirections(first);
    await startArtworkDirections(fakeStore({ U2: false }));
    first.answer({ U2: true, U725: true });
    await firstReading;
    expect(artworkDirection(herbizarre).facesRight).toBe(false);
    expect(artworkDirection(flamiaou).facesRight).toBe(false);
  });

  it("writes in the journal that the saved directions could not be read, and goes on with those noted", async () => {
    await startArtworkDirections({ ...fakeStore(), loadArtworkDirections: async () => { throw new Error("serveur injoignable"); } });
    expect(getLogs().at(-1)).toMatchObject({ kind: "erreur" });
    expect(getLogs().at(-1)?.message).toContain("Lecture du sens des illustrations impossible");
    expect(getLogs().at(-1)?.message).toContain("serveur injoignable");
    expect(artworkDirection(herbizarre)).toEqual({ facesRight: true, checked: true });
    turnArtwork(herbizarre);
    expect(artworkDirection(herbizarre).facesRight).toBe(false);
  });

  it("leaves the artwork turned on this page when it could not be saved", async () => {
    const attempts: string[] = [];
    await startArtworkDirections({
      ...fakeStore(),
      saveArtworkDirection: async (pokemonId: string) => { attempts.push(pokemonId); throw new Error("écriture refusée"); },
    });
    turnArtwork(flamiaou);
    // The failure is the business of the adapter of the site, which writes it in the journal: nothing is thrown here.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(attempts).toEqual(["U725"]);
    expect(artworkDirection(flamiaou).facesRight).toBe(true);
  });

  it("follows an artwork turned round in another tab of the browser", async () => {
    await startArtworkDirections(fakeStore());
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify({ U725: true }));
    window.dispatchEvent(new StorageEvent("storage", { key: ARTWORK_DIRECTIONS_KEY }));
    expect(artworkDirection(flamiaou).facesRight).toBe(true);

    // What else the browser keeps is none of its business.
    localStorage.setItem(ARTWORK_DIRECTIONS_KEY, JSON.stringify({}));
    window.dispatchEvent(new StorageEvent("storage", { key: "pokemon-uneon:theme" }));
    expect(artworkDirection(flamiaou).facesRight).toBe(true);
  });

  it("tells the sheet that shows the Pokémon", async () => {
    await startArtworkDirections(fakeStore());
    const { result } = renderHook(() => useArtworkDirection(flamiaou));
    expect(result.current).toEqual({ facesRight: false, checked: true });
    act(() => turnArtwork(flamiaou));
    expect(result.current).toEqual({ facesRight: true, checked: true });
    act(() => turnArtwork(pokemon("U726", false)));
    expect(result.current).toEqual({ facesRight: true, checked: true });
  });
});
