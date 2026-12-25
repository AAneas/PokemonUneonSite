import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearLogs, DELETED_ACCOUNT, forgetLogUser, formatLogs, getLogs, installGlobalLogging, log, logError, logUserName, setLogUser, withLogging,
} from "./logger";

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

  it("never records what is typed in a field marked as secret, even when it is shown in clear", () => {
    // The temporary password that a game master writes for a member, to read it out.
    document.body.innerHTML = `<label for="temporary">Pierre <small>(demande du 25 décembre)</small></label>`
      + `<input id="temporary" data-secret="" placeholder="Mot de passe temporaire">`;
    fireEvent.change(document.querySelector("#temporary")!, { target: { value: "provisoire-42" } });
    expect(messages()).toEqual(["Saisie : « Pierre (demande du 25 décembre) » = « ••• »"]);
    expect(JSON.stringify(getLogs())).not.toContain("provisoire-42");
  });

  it("records once a reading that keeps failing the same way, and what the user asked for each time", async () => {
    let failure: string | null = "Le serveur ne répond pas.";
    const adapter = withLogging({
      // Read again every ten seconds: without a network, the journal would hold nothing else.
      listTables: async () => {
        if (failure) throw new Error(failure);
        return [];
      },
      signIn: async () => { throw new Error("Pseudonyme ou mot de passe incorrect."); },
    }, { signIn: "Connexion" });

    for (let index = 0; index < 3; index += 1) await expect(adapter.listTables()).rejects.toThrow("Le serveur ne répond pas.");
    expect(messages()).toEqual(["Échec de « listTables » — Error : Le serveur ne répond pas."]);
    // Another failure is another entry; and so is the same one after the reading worked again.
    failure = "Connexion requise.";
    await expect(adapter.listTables()).rejects.toThrow();
    await expect(adapter.listTables()).rejects.toThrow();
    failure = null;
    await adapter.listTables();
    failure = "Connexion requise.";
    await expect(adapter.listTables()).rejects.toThrow();
    expect(messages()).toEqual([
      "Échec de « listTables » — Error : Le serveur ne répond pas.",
      "Échec de « listTables » — Error : Connexion requise.",
      "Échec de « listTables » — Error : Connexion requise.",
    ]);

    clearLogs();
    await expect(adapter.signIn()).rejects.toThrow();
    await expect(adapter.signIn()).rejects.toThrow();
    expect(messages()).toEqual([
      "Connexion — Error : Pseudonyme ou mot de passe incorrect.",
      "Connexion — Error : Pseudonyme ou mot de passe incorrect.",
    ]);
  });

  it("shows what an account did under the pseudonym it has now", () => {
    setLogUser("Pierre", "id-pierre");
    log("action", "Clic : « Pokédex »");
    setLogUser(null);
    log("info", "Déconnecté");
    // Renamed since, by themselves or by a game master of their table: the same account signs in again.
    setLogUser("Pierrot", "id-pierre");
    log("action", "Clic : « Journal »");
    const [first, second, third] = getLogs();
    expect(first).toMatchObject({ user: "Pierre", userId: "id-pierre" });
    expect(logUserName(first)).toBe("Pierrot");
    expect(logUserName(second)).toBeUndefined();
    expect(logUserName(third)).toBe("Pierrot");
    expect(formatLogs(getLogs())).toMatch(/\[action\] {2}Pierrot {2}Clic : « Pokédex »/);
    expect(formatLogs(getLogs())).not.toMatch(/Pierre {2}Clic/);
    expect(localStorage.getItem("pokemon-uneon:log-user-id")).toBe("id-pierre");

    // Someone who typed a pseudonym without signing in has no account: the pseudonym of the time stays.
    setLogUser("Inconnu");
    log("erreur", "Connexion — Error : Pseudonyme ou mot de passe incorrect.");
    expect(getLogs()[3]).not.toHaveProperty("userId");
    expect(logUserName(getLogs()[3])).toBe("Inconnu");
    expect(localStorage.getItem("pokemon-uneon:log-user-id")).toBeNull();
  });

  it("signs what a deleted account did « Compte supprimé », and leaves the entries of the others as they are", () => {
    // Before the account is known, the entries of a sign-in bear the pseudonym alone.
    setLogUser("Dora");
    log("info", "Connexion : réussi");
    setLogUser("Dora", "id-dora");
    log("action", "Clic : « Mon compte »");
    setLogUser("Pierre", "id-pierre");
    log("action", "Clic : « Pokédex »");
    setLogUser("Dora", "id-dora");
    log("info", "Suppression du compte : réussi");

    forgetLogUser("id-dora", "Dora");
    expect(getLogs().map(logUserName)).toEqual([DELETED_ACCOUNT, DELETED_ACCOUNT, "Pierre", DELETED_ACCOUNT]);
    expect(DELETED_ACCOUNT).toBe("Compte supprimé");
    // Nothing of the journal bears the pseudonym any more, in the browser either.
    expect(JSON.stringify(getLogs())).not.toContain("Dora");
    expect(localStorage.getItem("pokemon-uneon:logs")).not.toContain("Dora");
    expect(localStorage.getItem("pokemon-uneon:log-user-names")).not.toContain("Dora");
    expect(formatLogs(getLogs())).toMatch(/\[info\] {2}Compte supprimé {2}Suppression du compte : réussi/);
    // What is written before the page leaves the account is signed the same way.
    log("info", "Écran : connexion");
    expect(logUserName(getLogs()[4])).toBe(DELETED_ACCOUNT);
    setLogUser(null);
    log("info", "Écran : connexion");
    expect(logUserName(getLogs()[5])).toBeUndefined();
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
