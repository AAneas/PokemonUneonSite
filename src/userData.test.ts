import { afterEach, describe, expect, it } from "vitest";
import { clearLogs, getLogs } from "./logger";
import { DEFAULT_SITE_COLOR } from "./palette";
import { currentSiteColor, currentTheme, setSiteColor, setTheme } from "./theme";
import type { UserSettings } from "./types";
import { endUserSession, startUserSession } from "./userData";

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
    const store = fakeStore({ sacha: { theme: "bleu", color: "rouge", spoilers: 3, captured: "U1" } as unknown as UserSettings });
    await startUserSession(store, "sacha");
    expect(currentTheme()).toBe("light");
    expect(currentSiteColor()).toBe(DEFAULT_SITE_COLOR);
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
