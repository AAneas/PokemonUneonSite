import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { clearLogs, getLogs } from "./logger";
import { DEFAULT_SITE_COLOR } from "./palette";
import { currentFontSize, currentVolume, DEFAULT_FONT_SIZE, DEFAULT_VOLUME, setFontSize, setVolume } from "./preferences";
import { currentSiteColor, currentTheme, setSiteColor, setTheme } from "./theme";
import type { UserSettings } from "./types";
import { endUserSession, setPcDisplay, setPcHeldItem, startUserSession, useUserData } from "./userData";

function fakeStore(initial: Record<string, UserSettings> = {}) {
  const saved = { ...initial };
  return {
    saved,
    loadUserSettings: async (userId: string) => saved[userId] ?? null,
    saveUserSettings: async (userId: string, settings: UserSettings) => { saved[userId] = settings; },
  };
}

describe("settings of each account", () => {
  afterEach(() => {
    setTheme("light");
    setSiteColor(DEFAULT_SITE_COLOR);
    setFontSize(DEFAULT_FONT_SIZE);
    setVolume(DEFAULT_VOLUME);
    localStorage.clear();
    endUserSession();
    clearLogs();
  });

  it("applies the colour and the theme saved for the user who signs in", async () => {
    const store = fakeStore({ sacha: { theme: "dark", color: "#7a2fc2" } });
    await startUserSession(store, "sacha");
    expect(currentTheme()).toBe("dark");
    expect(currentSiteColor()).toBe("#7a2fc2");
    expect(document.documentElement).toHaveClass("theme-dark");
    expect(document.documentElement.style.getPropertyValue("--page")).toMatch(/^#[0-9a-f]{6}$/);
    // Applying saved settings does not save them again.
    expect(store.saved.sacha).toEqual({ theme: "dark", color: "#7a2fc2" });
  });

  it("saves the colour and the theme chosen for this account only", async () => {
    const store = fakeStore({ ondine: { theme: "light", color: "#19c9e6" } });
    await startUserSession(store, "sacha");
    setSiteColor("#2e9e41");
    setTheme("dark");
    expect(store.saved.sacha).toMatchObject({ theme: "dark", color: "#2e9e41" });

    // After signing out the look stays; the next account brings its own.
    endUserSession();
    expect(currentSiteColor()).toBe("#2e9e41");
    await startUserSession(store, "ondine");
    expect(currentTheme()).toBe("light");
    expect(currentSiteColor()).toBe("#19c9e6");
    expect(store.saved.sacha).toMatchObject({ theme: "dark", color: "#2e9e41" });

    await startUserSession(store, "sacha");
    expect(currentTheme()).toBe("dark");
    expect(currentSiteColor()).toBe("#2e9e41");
  });

  it("starts a new account with the look in use on the sign-in page", async () => {
    setSiteColor("#ff8c1a");
    const store = fakeStore();
    await startUserSession(store, "pierre");
    expect(currentSiteColor()).toBe("#ff8c1a");
    setTheme("dark");
    expect(store.saved.pierre).toMatchObject({ theme: "dark", color: "#ff8c1a" });
  });

  it("ignores damaged settings", async () => {
    const store = fakeStore({ sacha: { theme: "bleu", color: "rouge", spoilers: 3, captured: "U1", fontSize: 117, volume: "fort" } as unknown as UserSettings });
    await startUserSession(store, "sacha");
    expect(currentTheme()).toBe("light");
    expect(currentSiteColor()).toBe(DEFAULT_SITE_COLOR);
    expect(currentFontSize()).toBe(100);
    expect(currentVolume()).toBe(100);
  });

  it("applies the size of the texts and the volume saved for the user who signs in", async () => {
    const store = fakeStore({ sacha: { fontSize: 130, volume: 0 } });
    await startUserSession(store, "sacha");
    expect(currentFontSize()).toBe(130);
    expect(currentVolume()).toBe(0);
    expect(document.documentElement.style.getPropertyValue("--font-scale")).toBe("1.3");
    // Applying saved settings does not save them again.
    expect(store.saved.sacha).toEqual({ fontSize: 130, volume: 0 });
  });

  it("saves the size of the texts and the volume chosen for this account only", async () => {
    const store = fakeStore({ ondine: { fontSize: 85, volume: 30 } });
    await startUserSession(store, "sacha");
    setFontSize(150);
    expect(store.saved.sacha).toMatchObject({ fontSize: 150, volume: 100 });
    setVolume(45);
    expect(store.saved.sacha).toMatchObject({ fontSize: 150, volume: 45 });

    // After signing out they stay, as the look does; the next account brings its own.
    endUserSession();
    expect(currentFontSize()).toBe(150);
    expect(currentVolume()).toBe(45);
    await startUserSession(store, "ondine");
    expect(currentFontSize()).toBe(85);
    expect(currentVolume()).toBe(30);
    expect(store.saved.sacha).toMatchObject({ fontSize: 150, volume: 45 });
    expect(store.saved.ondine).toEqual({ fontSize: 85, volume: 30 });
  });

  it("keeps how the PC shows, and what becomes of the object of a Pokémon sent there, with the account", async () => {
    const pc = () => {
      const { pcView, pcPictures, pcHeldItem, pcCard, pcStats } = renderHook(() => useUserData()).result.current;
      return { pcView, pcPictures, pcHeldItem, pcCard, pcStats };
    };
    const store = fakeStore({ ondine: { pcView: "walk", pcPictures: false, pcHeldItem: "keep", pcCard: "C", pcStats: "radar" }, pierre: { pcView: "vol", pcPictures: 1, pcHeldItem: "vendre", pcCard: "Z", pcStats: 3 } as unknown as UserSettings });
    await startUserSession(store, "sacha");
    // A list, illustrations in the promenade, and the question asked each time.
    expect(pc()).toEqual({ pcView: "list", pcPictures: true, pcHeldItem: null, pcCard: "jeu", pcStats: "tableau" });
    setPcDisplay({ pcView: "walk" });
    setPcHeldItem("bag");
    expect(store.saved.sacha).toMatchObject({ pcView: "walk", pcHeldItem: "bag" });
    setPcDisplay({ pcPictures: false });
    setPcHeldItem(null);
    expect(pc()).toEqual({ pcView: "walk", pcPictures: false, pcHeldItem: null, pcCard: "jeu", pcStats: "tableau" });
    expect(JSON.parse(JSON.stringify(store.saved.sacha))).not.toHaveProperty("pcHeldItem");
    await startUserSession(store, "ondine");
    expect(pc()).toEqual({ pcView: "walk", pcPictures: false, pcHeldItem: "keep", pcCard: "C", pcStats: "radar" });
    // Damaged settings: those of the site.
    await startUserSession(store, "pierre");
    expect(pc()).toEqual({ pcView: "list", pcPictures: true, pcHeldItem: null, pcCard: "jeu", pcStats: "tableau" });
  });

  it("starts a new account with the size of the texts and the volume in use on the sign-in page", async () => {
    setFontSize(115);
    setVolume(20);
    const store = fakeStore();
    await startUserSession(store, "pierre");
    expect(currentFontSize()).toBe(115);
    expect(currentVolume()).toBe(20);
    // Saved with the next change of the account.
    setTheme("dark");
    expect(store.saved.pierre).toMatchObject({ theme: "dark", fontSize: 115, volume: 20 });
  });

  it("gives the account the theme chosen on the fishing page", async () => {
    const store = fakeStore({ sacha: { theme: "light", color: "#7a2fc2" } });
    // What public/peche-minijeu.html does when its theme button is used, then the site is opened again.
    localStorage.setItem("pokemon-uneon:theme-changed", "1");
    setTheme("dark");
    await startUserSession(store, "sacha");
    expect(currentTheme()).toBe("dark");
    expect(store.saved.sacha).toMatchObject({ theme: "dark", color: "#7a2fc2" });
    expect(localStorage.getItem("pokemon-uneon:theme-changed")).toBeNull();

    // Without that mark, the theme of the account wins.
    endUserSession();
    setTheme("light");
    await startUserSession(store, "sacha");
    expect(currentTheme()).toBe("dark");
  });

  it("gives the account the volume chosen on the page of a mini-game: it is the volume of the whole site", async () => {
    const store = fakeStore({ sacha: { volume: 80 } });
    // What public/peche-minijeu.html and public/capture-styler-autonome.html do when their sound is set, then the
    // site is opened again (src/preferences.ts reads the volume kept in the browser).
    localStorage.setItem("pokemon-uneon:volume-changed", "1");
    setVolume(30);
    await startUserSession(store, "sacha");
    expect(currentVolume()).toBe(30);
    expect(store.saved.sacha).toMatchObject({ volume: 30 });
    expect(localStorage.getItem("pokemon-uneon:volume-changed")).toBeNull();

    // Without that mark, the volume of the account wins.
    endUserSession();
    setVolume(60);
    await startUserSession(store, "sacha");
    expect(currentVolume()).toBe(30);
  });

  it("loads the settings once when the sign-in is announced twice in a row, or followed by a sign-out", async () => {
    const store = fakeStore({ sacha: { theme: "light", color: "#7a2fc2" } });
    localStorage.setItem("pokemon-uneon:theme-changed", "1");
    setTheme("dark");
    clearLogs();
    // What React does in development: the same effect runs twice.
    await Promise.all([startUserSession(store, "sacha"), startUserSession(store, "sacha")]);
    expect(currentTheme()).toBe("dark");
    expect(store.saved.sacha).toMatchObject({ theme: "dark", color: "#7a2fc2" });
    expect(getLogs().filter((entry) => entry.message.startsWith("Réglages chargés"))).toHaveLength(1);

    const pending = startUserSession(fakeStore({ ondine: { theme: "light", color: "#19c9e6" } }), "ondine");
    endUserSession();
    await pending;
    expect(currentSiteColor()).toBe("#7a2fc2");
  });

  it("writes one entry in the journal when the settings cannot be saved", async () => {
    const store = { ...fakeStore(), saveUserSettings: async () => { throw new Error("serveur injoignable"); } };
    await startUserSession(store, "sacha");
    clearLogs();
    setTheme("dark");
    setSiteColor("#2e9e41");
    await new Promise((resolve) => setTimeout(resolve, 0));
    const errors = getLogs().filter((entry) => entry.kind === "erreur");
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toBe("Enregistrement des réglages impossible — Error : serveur injoignable");
    // The choice still applies.
    expect(currentTheme()).toBe("dark");
  });
});
