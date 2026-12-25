import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearLogs, formatLogs, getLogs, installGlobalLogging, log, logError, setLogUser, withLogging } from "./logger";

installGlobalLogging();
const messages = () => getLogs().map((entry) => entry.message);

describe("journal", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    clearLogs();
    setLogUser(null);
  });

  it("records actions, information and errors with their time", () => {
    log("action", "Ouverture de la fiche");
    logError("Chargement", new TypeError("données illisibles"));
    const [action, error] = getLogs();
    expect(action).toMatchObject({ kind: "action", message: "Ouverture de la fiche" });
    expect(new Date(action.time).getTime()).not.toBeNaN();
    expect(error.kind).toBe("erreur");
    expect(error.message).toBe("Chargement — TypeError : données illisibles");
    expect(error.details).toContain("TypeError");
  });

  it("records every click on a button or a link, with the state it had", () => {
    document.body.innerHTML = `<button role="switch" aria-label="Thème sombre" aria-checked="false"><span>🔅</span></button>`
      + `<button aria-label="Capturé : Bulbizarre" aria-pressed="true"></button><a href="#x">Pêche</a><p>texte</p>`;
    fireEvent.click(document.querySelector("span")!);
    fireEvent.click(document.querySelector("[aria-pressed]")!);
    fireEvent.click(document.querySelector("a")!);
    fireEvent.click(document.querySelector("p")!);
    expect(messages()).toEqual([
      "Clic : « Thème sombre » (était désactivé)",
      "Clic : « Capturé : Bulbizarre » (était activé)",
      "Clic : « Pêche »",
    ]);
  });

  it("records what is typed, except passwords", () => {
    document.body.innerHTML = `
      <label for="pseudo">Pseudonyme</label><input id="pseudo">
      <label for="secret">Mot de passe</label><input id="secret" type="password">
      <label><span>Capture</span><select><option value="all">Tous</option><option value="captured">Capturés</option></select></label>`;
    fireEvent.change(document.querySelector("#pseudo")!, { target: { value: "Sacha" } });
    fireEvent.change(document.querySelector("#secret")!, { target: { value: "motdepasse-123" } });
    fireEvent.change(document.querySelector("select")!, { target: { value: "captured" } });
    expect(messages()).toEqual([
      "Saisie : « Pseudonyme » = « Sacha »",
      "Saisie : « Mot de passe » = « ••• »",
      // The label of a list, without all its choices.
      "Saisie : « Capture » = « captured »",
    ]);
    expect(JSON.stringify(getLogs())).not.toContain("motdepasse-123");
  });

  it("records the errors of the page: uncaught errors, rejected promises and console errors", () => {
    window.dispatchEvent(new ErrorEvent("error", { message: "x is not defined", filename: "app.js", lineno: 12, colno: 3, error: new ReferenceError("x is not defined") }));
    const rejection = new Event("unhandledrejection") as Event & { reason?: unknown };
    rejection.reason = new Error("réseau coupé");
    window.dispatchEvent(rejection);
    const quiet = vi.spyOn(console, "log").mockImplementation(() => {});
    console.error("Avertissement de React", new Error("clé en double"));
    quiet.mockRestore();

    const entries = getLogs();
    expect(entries.every((entry) => entry.kind === "erreur")).toBe(true);
    expect(entries[0].message).toBe("Erreur — ReferenceError : x is not defined");
    expect(entries[0].details).toContain("app.js:12:3");
    expect(entries[1].message).toBe("Promesse rejetée — Error : réseau coupé");
    expect(entries[2].message).toBe("Console : Avertissement de React Error : clé en double");
  });

  it("records the calls it is asked to follow, and every call that fails, without their parameters", async () => {
    const adapter = withLogging({
      signIn: async (_name: string, password: string) => { if (password !== "bon") throw new Error("Mot de passe incorrect."); return "ok"; },
      listTables: async () => { throw new Error("Table illisible"); },
      findNames: async () => ["Sacha"],
    }, { signIn: "Connexion" });

    await expect(adapter.signIn("Sacha", "bon")).resolves.toBe("ok");
    await expect(adapter.signIn("Sacha", "mauvais-secret")).rejects.toThrow("Mot de passe incorrect.");
    await expect(adapter.listTables()).rejects.toThrow("Table illisible");
    await adapter.findNames();
    expect(messages()).toEqual([
      "Connexion : réussi",
      "Connexion — Error : Mot de passe incorrect.",
      "Échec de « listTables » — Error : Table illisible",
    ]);
    expect(JSON.stringify(getLogs())).not.toMatch(/mauvais-secret|"bon"/);
  });

  it("keeps the latest 500 entries, saved in the browser", async () => {
    for (let index = 0; index < 510; index += 1) log("info", `entrée ${index}`);
    expect(getLogs()).toHaveLength(500);
    expect(getLogs()[0].message).toBe("entrée 10");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(JSON.parse(localStorage.getItem("pokemon-uneon:logs")!)).toHaveLength(500);

    clearLogs();
    expect(getLogs()).toEqual([]);
    expect(localStorage.getItem("pokemon-uneon:logs")).toBe("[]");
  });

  it("shows what the fishing page wrote", () => {
    const entry = { time: new Date().toISOString(), kind: "erreur", message: "Pêche — chargement impossible : peerjs.min.js" };
    localStorage.setItem("pokemon-uneon:logs", JSON.stringify([entry]));
    window.dispatchEvent(new StorageEvent("storage", { key: "pokemon-uneon:logs" }));
    expect(getLogs()).toEqual([entry]);
  });

  it("exports the journal as text, with what describes the browser", () => {
    log("action", "Clic : « Pokédex »");
    logError("Erreur", new Error("panne"));
    const text = formatLogs(getLogs());
    expect(text).toContain("Journal du site Pokémon Uneon");
    expect(text).toContain("Navigateur : ");
    expect(text).toMatch(/\[action\] {2}\(non connecté\) {2}Clic : « Pokédex »/);
    expect(text).toMatch(/\[erreur\] {2}\(non connecté\) {2}Erreur — Error : panne\n {4}Error: panne/);
  });

  it("says who was signed in, for the fishing page too", () => {
    setLogUser("Sacha");
    log("action", "Clic : « Pokédex »");
    expect(getLogs()[0].user).toBe("Sacha");
    expect(localStorage.getItem("pokemon-uneon:log-user")).toBe("Sacha");
    expect(formatLogs(getLogs())).toMatch(/\[action\] {2}Sacha {2}Clic/);
    setLogUser(null);
    log("info", "Déconnecté");
    expect(getLogs()[1]).not.toHaveProperty("user");
    expect(localStorage.getItem("pokemon-uneon:log-user")).toBeNull();
  });
});
