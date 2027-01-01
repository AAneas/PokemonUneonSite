import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useButtonLabels } from "../buttonLabels";
import type { GameAdapter } from "../data/gameAdapter";
import { localAccounts, type TestAccount } from "../data/localTesting";
import * as rpc from "../data/rpc";
import { zoneLabel } from "../data/zoneNames";
import { NOTE_TEXT_MAX, NOTES_MISSING } from "../domain/rules/sceneNotes";
import type { SceneNoteDraft, Table } from "../types";
import { NOT_A_NOTE_FILE, NOTE_FILE_FORMAT } from "./noteFile";
import { ScenePanel } from "./ScenePanel";

// The panel of the scene notes of a table (V0, step 6), on the local adapter: what a game master reads there, writes, puts in
// order, takes from a file and to one. Every text here is invented: those of the scenario are in no file of the site.

const MASTER = "Meneuse";
const SECOND = "Second meneur";
const VILLAGE = "Bonjour !\nBienvenue à tous.\n\n- une liste\n  - à puces\n1. puis des numéros";
const KEY = "Le maire cache une clé.\n* n'est pas une mise en forme";

// A browser saves a file through an address made for it, which jsdom does not make: the files are kept here.
const savedFiles: Blob[] = [];
Object.assign(URL, { createObjectURL: (blob: Blob) => `blob:essai-${savedFiles.push(blob)}`, revokeObjectURL: () => undefined });
const textOf = (blob: Blob) => new Promise<string>((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.readAsText(blob);
});

describe("the panel of the scene notes of a table", () => {
  let accounts: Record<string, TestAccount>;
  let table: Table;

  const master = () => accounts[MASTER].adapter;
  const note = (draft: Partial<SceneNoteDraft>): SceneNoteDraft => ({ scenario: "campagne", zone: "V1", title: "Sans titre", spoken: "", secret: "", ...draft });
  const write = (draft: Partial<SceneNoteDraft>, who = MASTER) => accounts[who].adapter.saveSceneNote(table.id, null, note(draft), null);
  const kept = async () => (await master().listSceneNotes(table.id)).map((one) => `${one.scenario} ${one.zone || "général"} ${one.position} ${one.title}`);
  /** Four notes: two where the table is, a general one, one on the road. */
  const seed = async () => {
    await write({ title: "Arrivée au village", spoken: VILLAGE, secret: KEY });
    await write({ title: "Le marché", secret: "Un voleur rôde." });
    await write({ zone: "", title: "Avant la séance", spoken: "Rappel des règles." });
    await write({ zone: "R1", title: "Sur la route" });
  };

  beforeAll(async () => {
    localStorage.clear();
    accounts = await localAccounts(MASTER, SECOND);
    // Loaded on demand in the site: here once, before the tests count their time.
    await import("./SceneNotes");
  });
  beforeEach(async () => {
    // A table for each test: what the panel remembers of one does not come to the next.
    table = await master().createTable(accounts[MASTER].user.id, "Uneon");
    await accounts[SECOND].adapter.joinTable(accounts[SECOND].user.id, table.inviteCode);
    await master().promoteToMaster(table.id, accounts[SECOND].user.id);
    savedFiles.length = 0;
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.removeItem("pokemon-uneon:scene-notes-open");
  });
  afterAll(() => localStorage.clear());

  function Page({ adapter, zone }: { adapter: GameAdapter; zone?: string }) {
    useButtonLabels();
    return <ScenePanel adapter={adapter} table={{ ...table, ...(zone ? { zone } : {}) }} userId={accounts[MASTER].user.id} />;
  }
  const panel = () => within(screen.getByRole("region", { name: /Notes de scène/ }));
  const add = () => panel().getByRole("button", { name: /Ajouter une note/ });
  const ready = () => waitFor(() => expect(add()).toBeEnabled());
  const open = async (adapter = master(), zone?: string) => {
    const view = render(<Page adapter={adapter} zone={zone} />);
    // Closed at first, then as the test before left it.
    const closed = panel().queryByRole("button", { name: "Afficher" });
    if (closed) fireEvent.click(closed);
    await ready();
    return view;
  };
  const title = (name: string) => panel().getByRole("button", { name });
  const titles = () => [...document.querySelectorAll(".scene-note-title")].map((one) => one.textContent?.replace(/^[▸▾]/, "").trim());
  const zone = () => panel().getByLabelText("Zone") as HTMLSelectElement;
  const scenario = () => panel().getByLabelText("Scénario") as HTMLSelectElement;
  const options = (select: HTMLSelectElement) => [...select.options].map((option) => option.textContent);
  const status = (text: string | RegExp) => panel().findByText(text, { selector: "[role=status]" });
  const form = (name = "➕ Nouvelle note") => within(screen.getByRole("form", { name }));
  /** A field of the form, by its label: the title, one of the two texts. */
  const field = (label: RegExp, name?: string) => form(name).getByRole("textbox", { name: label });
  const type = (label: RegExp, value: string, name?: string) => fireEvent.change(field(label, name), { target: { value } });
  const submit = (name?: string) => fireEvent.click(form(name).getByRole("button", { name: "Enregistrer" }));
  const file = (content: unknown, name = "notes.json") => new File([typeof content === "string" ? content : JSON.stringify({ format: NOTE_FILE_FORMAT, version: 1, notes: content })], name, { type: "application/json" });
  const pick = (chosen: File) => fireEvent.change(panel().getByLabelText("Fichier de notes de scène"), { target: { files: [chosen] } });
  /** The adapter of the game master, where the answers to one question wait until the test lets them go. */
  const slow = (method: keyof GameAdapter) => {
    const waiting: (() => void)[] = [];
    const adapter = new Proxy(master(), {
      get: (target, key) => (key === method
        ? async (...given: unknown[]) => {
          await new Promise<void>((resolve) => { waiting.push(resolve); });
          return (Reflect.get(target, key) as (...all: unknown[]) => unknown).apply(target, given);
        }
        : Reflect.get(target, key) as unknown),
    });
    return { adapter, release: () => waiting.splice(0).forEach((one) => one()) };
  };

  it("is closed until a game master opens it, then stays as it was left in this browser", async () => {
    await seed();
    const read = vi.spyOn(Object.getPrototypeOf(master()) as GameAdapter, "listSceneNotes");
    const first = render(<Page adapter={master()} />);
    const toggle = () => panel().getByRole("button", { name: /^(Afficher|Masquer)$/ });
    expect(toggle()).toHaveAccessibleName("Afficher");
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    // Nothing of the notes is even asked for.
    expect(panel().queryByRole("button", { name: /Ajouter une note/ })).toBeNull();
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(toggle());
    await ready();
    expect(toggle()).toHaveAccessibleName("Masquer");
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(titles()).toEqual(["Arrivée au village", "Le marché"]);
    // Back on the page later: still open.
    first.unmount();
    const second = render(<Page adapter={master()} />);
    await ready();
    expect(titles()).toEqual(["Arrivée au village", "Le marché"]);
    fireEvent.click(toggle());
    expect(panel().queryByRole("button", { name: "Arrivée au village" })).toBeNull();
    second.unmount();
    render(<Page adapter={master()} />);
    expect(toggle()).toHaveAccessibleName("Afficher");
  });

  it("shows the notes of the zone of the table, folded, each unfolding on what is said and on what is kept", async () => {
    await seed();
    await open();
    expect(titles()).toEqual(["Arrivée au village", "Le marché"]);
    expect(title("Arrivée au village")).toHaveAttribute("aria-expanded", "false");
    expect(panel().queryByText(/Le maire cache/)).toBeNull();
    fireEvent.click(title("Arrivée au village"));
    expect(title("Arrivée au village")).toHaveAttribute("aria-expanded", "true");
    // The texts as they were typed: their lines, their lists, and no layout read in them.
    const spoken = panel().getByRole("region", { name: "À dire aux joueurs" });
    expect(spoken.querySelector(".scene-text")?.textContent).toBe(VILLAGE);
    const secret = panel().getByRole("region", { name: "Pour le meneur seul" });
    expect(secret.querySelector(".scene-text")?.textContent).toBe(KEY);
    expect(spoken.compareDocumentPosition(secret) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A note that only has one of them, then only a title.
    fireEvent.click(title("Le marché"));
    expect(panel().getAllByRole("region", { name: "À dire aux joueurs" })).toHaveLength(1);
    expect(panel().getAllByRole("region", { name: "Pour le meneur seul" })).toHaveLength(2);
    fireEvent.click(panel().getByRole("button", { name: "Tout replier" }));
    expect(panel().queryByText(/Le maire cache/)).toBeNull();
    fireEvent.click(panel().getByRole("button", { name: "Tout déplier" }));
    expect(panel().getAllByRole("region", { name: "Pour le meneur seul" })).toHaveLength(2);
    // Every button that is only a picture tells what it does, to a screen reader and to a pointer.
    for (const button of panel().getAllByRole("button").filter((one) => /^[^\p{L}\p{N}]*$/u.test(one.textContent ?? ""))) {
      expect(button.getAttribute("aria-label"), button.textContent ?? "").toBeTruthy();
      expect(button.getAttribute("title"), button.textContent ?? "").toBeTruthy();
    }
  });

  it("counts the notes of each zone, shows those of another one, and comes back where the table is", async () => {
    await seed();
    await write({ scenario: "prologue1", zone: "V8", title: "Le prologue" });
    await open();
    expect(options(scenario())).toEqual(["Campagne (4)", "Prologue 1 (1)", "Prologue 2"]);
    expect(options(zone()).slice(0, 4)).toEqual(["🗒️ Général (1)", `${zoneLabel("V1")} (2)`, `${zoneLabel("R1")} (1)`, zoneLabel("V2")]);
    expect(zone().value).toBe("V1");
    expect(panel().queryByRole("button", { name: /Zone de la table/ })).toBeNull();
    fireEvent.change(zone(), { target: { value: "" } });
    expect(titles()).toEqual(["Avant la séance"]);
    fireEvent.change(zone(), { target: { value: "V2" } });
    expect(titles()).toEqual([]);
    expect(panel().getByText(`Aucune note pour ${zoneLabel("V2")} (Campagne).`)).toBeInTheDocument();
    fireEvent.change(scenario(), { target: { value: "prologue1" } });
    fireEvent.change(zone(), { target: { value: "V8" } });
    expect(options(zone()).filter((text) => text?.endsWith(")"))).toEqual([`${zoneLabel("V8")} (1)`]);
    expect(titles()).toEqual(["Le prologue"]);
    fireEvent.click(panel().getByRole("button", { name: /Zone de la table/ }));
    expect([scenario().value, zone().value]).toEqual(["campagne", "V1"]);
    expect(titles()).toEqual(["Arrivée au village", "Le marché"]);
    expect(panel().queryByRole("button", { name: /Zone de la table/ })).toBeNull();
  });

  it("follows the table to another zone, and reads there what another game master just wrote", async () => {
    await seed();
    const view = await open();
    fireEvent.change(zone(), { target: { value: "" } });
    expect(titles()).toEqual(["Avant la séance"]);
    await write({ zone: "R1", title: "Un éboulement" }, SECOND);
    view.rerender(<Page adapter={master()} zone="R1" />);
    await waitFor(() => expect(titles()).toEqual(["Sur la route", "Un éboulement"]));
    expect(zone().value).toBe("R1");
    expect(panel().queryByRole("button", { name: /Zone de la table/ })).toBeNull();
  });

  it("adds a note where the game master looks, or elsewhere, and shows it unfolded", async () => {
    await seed();
    await open();
    fireEvent.click(add());
    // The form takes the place of the list.
    expect(titles()).toEqual([]);
    expect(field(/^Titre/)).toHaveValue("");
    expect(within(field(/^Titre/).previousElementSibling as HTMLElement).getByTitle("Obligatoire")).toHaveTextContent("*");
    expect([(form().getByLabelText("Scénario") as HTMLSelectElement).value, (form().getByLabelText("Zone") as HTMLSelectElement).value]).toEqual(["campagne", "V1"]);
    fireEvent.submit(screen.getByRole("form", { name: "➕ Nouvelle note" }));
    expect(await form().findByRole("alert")).toHaveTextContent("Le titre de la note est requis.");
    type(/^Titre/, "  La fontaine ");
    type(/À dire aux joueurs/, "L'eau est claire.\r\nUn reflet bouge.");
    type(/Pour le meneur seul/, "\n  Rien au fond.\n\n");
    fireEvent.change(form().getByLabelText("Zone"), { target: { value: "R1" } });
    submit();
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    // It is shown where it now is: the last of the road, unfolded.
    expect(zone().value).toBe("R1");
    expect(titles()).toEqual(["Sur la route", "La fontaine"]);
    expect(title("La fontaine")).toHaveAttribute("aria-expanded", "true");
    expect(panel().getByRole("region", { name: "À dire aux joueurs" }).querySelector(".scene-text")?.textContent).toBe("L'eau est claire.\nUn reflet bouge.");
    expect(panel().getByRole("region", { name: "Pour le meneur seul" }).querySelector(".scene-text")?.textContent).toBe("Rien au fond.");
    expect(panel().getByRole("button", { name: /Zone de la table/ })).toBeInTheDocument();
    expect(await kept()).toEqual([
      "campagne général 1 Avant la séance", "campagne V1 1 Arrivée au village", "campagne V1 2 Le marché", "campagne R1 1 Sur la route", "campagne R1 2 La fontaine",
    ]);
  });

  it("changes a note, and gives up what was typed only when told to", async () => {
    await seed();
    await open();
    fireEvent.click(title("Arrivée au village"));
    fireEvent.click(panel().getByRole("button", { name: "Modifier" }));
    const name = "✏️ Modifier la note";
    expect(field(/^Titre/, name)).toHaveValue("Arrivée au village");
    expect(field(/À dire aux joueurs/, name)).toHaveValue(VILLAGE);
    expect(field(/Pour le meneur seul/, name)).toHaveValue(KEY);
    // Nothing typed: nothing to ask.
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(form(name).getByRole("button", { name: "Annuler" }));
    expect(confirm).not.toHaveBeenCalled();
    expect(titles()).toEqual(["Arrivée au village", "Le marché"]);
    // Something typed: asked first.
    fireEvent.click(panel().getByRole("button", { name: "Modifier" }));
    type(/Pour le meneur seul/, "La clé est sous le tapis.", name);
    fireEvent.click(form(name).getByRole("button", { name: "Annuler" }));
    expect(confirm).toHaveBeenCalledWith("Abandonner ce que vous avez écrit dans cette note ?");
    expect(field(/Pour le meneur seul/, name)).toHaveValue("La clé est sous le tapis.");
    submit(name);
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    expect(panel().getByRole("region", { name: "Pour le meneur seul" }).querySelector(".scene-text")?.textContent).toBe("La clé est sous le tapis.");
    expect((await master().listSceneNotes(table.id)).find((one) => one.title === "Arrivée au village")).toMatchObject({ secret: "La clé est sous le tapis.", spoken: VILLAGE, version: 2, position: 1 });
    confirm.mockReturnValue(true);
    fireEvent.click(panel().getByRole("button", { name: "Modifier" }));
    type(/^Titre/, "Autre titre", name);
    fireEvent.click(form(name).getByRole("button", { name: "Annuler" }));
    expect(titles()).toEqual(["Arrivée au village", "Le marché"]);
  });

  it("does not overwrite what another game master wrote meanwhile without saying it", async () => {
    await seed();
    await open();
    const name = "✏️ Modifier la note";
    const [village, market] = await master().listSceneNotes(table.id).then((all) => all.filter((one) => one.zone === "V1"));
    fireEvent.click(title("Arrivée au village"));
    fireEvent.click(panel().getByRole("button", { name: "Modifier" }));
    type(/Pour le meneur seul/, "Ma version.", name);
    await accounts[SECOND].adapter.saveSceneNote(table.id, village.id, note({ title: "Arrivée au bourg", spoken: "Leur texte.", secret: "Leur secret." }), 1);
    submit(name);
    expect(await form(name).findByRole("alert")).toHaveTextContent("Un autre meneur a modifié cette note pendant que vous l'écriviez");
    // Nothing typed is lost, and what the other wrote is shown.
    expect(field(/Pour le meneur seul/, name)).toHaveValue("Ma version.");
    const theirs = within(screen.getByRole("complementary", { name: "Version enregistrée par un autre meneur" }));
    expect(theirs.getByText("Arrivée au bourg")).toBeInTheDocument();
    expect(theirs.getByRole("region", { name: "À dire aux joueurs" })).toHaveTextContent("Leur texte.");
    expect(theirs.getByRole("region", { name: "Pour le meneur seul" })).toHaveTextContent("Leur secret.");
    expect((await master().listSceneNotes(table.id)).find((one) => one.id === village.id)).toMatchObject({ title: "Arrivée au bourg", version: 2 });
    // Saved again: the game master chose.
    submit(name);
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    expect((await master().listSceneNotes(table.id)).find((one) => one.id === village.id)).toMatchObject({ title: "Arrivée au village", secret: "Ma version.", version: 3 });

    // A note the other deleted meanwhile is made again, if the game master says so.
    fireEvent.click(title("Le marché"));
    fireEvent.click(within(title("Le marché").closest("li")!).getByRole("button", { name: "Modifier" }));
    type(/Pour le meneur seul/, "Un voleur rôde, et il court vite.", name);
    await accounts[SECOND].adapter.deleteSceneNote(table.id, market.id);
    submit(name);
    // The form is now that of a new note.
    expect(await within(await screen.findByRole("form", { name: "➕ Nouvelle note" })).findByRole("alert"))
      .toHaveTextContent("Un autre meneur a supprimé cette note pendant que vous l'écriviez. Enregistrez de nouveau pour la recréer.");
    expect(field(/Pour le meneur seul/)).toHaveValue("Un voleur rôde, et il court vite.");
    submit();
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    expect(await kept()).toEqual(["campagne général 1 Avant la séance", "campagne V1 1 Arrivée au village", "campagne V1 2 Le marché", "campagne R1 1 Sur la route"]);
    expect((await master().listSceneNotes(table.id)).find((one) => one.title === "Le marché")).toMatchObject({ secret: "Un voleur rôde, et il court vite.", version: 1 });
  });

  it("warns as a text comes close to the longest the base keeps, and refuses a longer one without cutting it", async () => {
    await open();
    fireEvent.click(add());
    type(/^Titre/, "Longue note");
    expect(document.querySelector(".scene-count")).toBeNull();
    type(/À dire aux joueurs/, "🌲".repeat(NOTE_TEXT_MAX - 10));
    expect(document.querySelector(".scene-count")).toHaveTextContent(/^9.990 \/ 10.000 caractères$/);
    expect(document.querySelector(".scene-count")).not.toHaveAttribute("data-over");
    type(/À dire aux joueurs/, "🌲".repeat(NOTE_TEXT_MAX + 1));
    expect(document.querySelector(".scene-count")).toHaveTextContent(/^10.001 \/ 10.000 caractères$/);
    expect(document.querySelector(".scene-count")).toHaveAttribute("data-over");
    submit();
    expect(await form().findByRole("alert")).toHaveTextContent("Le texte à dire aux joueurs dépasse 10 000 caractères.");
    expect((field(/À dire aux joueurs/) as HTMLTextAreaElement).value).toBe("🌲".repeat(NOTE_TEXT_MAX + 1));
    expect(await kept()).toEqual([]);
    type(/À dire aux joueurs/, "🌲".repeat(NOTE_TEXT_MAX));
    submit();
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    expect(await kept()).toEqual(["campagne V1 1 Longue note"]);
  });

  it("puts the notes of a zone in another order, and deletes one once confirmed", async () => {
    await seed();
    await write({ title: "La fontaine" });
    await open();
    fireEvent.click(panel().getByRole("button", { name: "Tout déplier" }));
    const actions = (name: string) => within(title(name).closest("li")!);
    expect(actions("Arrivée au village").getByRole("button", { name: "Monter" })).toBeDisabled();
    expect(actions("Arrivée au village").getByRole("button", { name: "Descendre" })).toBeEnabled();
    expect(actions("La fontaine").getByRole("button", { name: "Descendre" })).toBeDisabled();
    fireEvent.click(actions("Arrivée au village").getByRole("button", { name: "Descendre" }));
    await waitFor(() => expect(titles()).toEqual(["Le marché", "Arrivée au village", "La fontaine"]));
    fireEvent.click(actions("La fontaine").getByRole("button", { name: "Monter" }));
    await waitFor(() => expect(titles()).toEqual(["Le marché", "La fontaine", "Arrivée au village"]));
    expect((await kept()).filter((one) => one.includes(" V1 "))).toEqual(["campagne V1 1 Le marché", "campagne V1 2 La fontaine", "campagne V1 3 Arrivée au village"]);
    // They stay unfolded through it.
    expect(panel().getAllByRole("region", { name: "Pour le meneur seul" })).toHaveLength(2);

    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(actions("La fontaine").getByRole("button", { name: "Supprimer" }));
    expect(confirm).toHaveBeenCalledWith("Supprimer la note « La fontaine » ?\n\nSes textes seront perdus.");
    expect(titles()).toHaveLength(3);
    confirm.mockReturnValue(true);
    fireEvent.click(actions("La fontaine").getByRole("button", { name: "Supprimer" }));
    expect(await status("Note supprimée.")).toBeInTheDocument();
    expect(titles()).toEqual(["Le marché", "Arrivée au village"]);
    expect((await kept()).filter((one) => one.includes(" V1 "))).toEqual(["campagne V1 1 Le marché", "campagne V1 2 Arrivée au village"]);
  });

  it("reads the notes again when the others changed them, and says why an order was refused", async () => {
    await seed();
    await open();
    fireEvent.click(panel().getByRole("button", { name: "Tout déplier" }));
    await write({ title: "Ajoutée ailleurs" }, SECOND);
    fireEvent.click(within(title("Le marché").closest("li")!).getByRole("button", { name: "Monter" }));
    expect(await panel().findByRole("alert")).toHaveTextContent("Les notes ont changé entre-temps : relisez-les avant de les ranger.");
    await waitFor(() => expect(titles()).toEqual(["Arrivée au village", "Le marché", "Ajoutée ailleurs"]));
  });

  it("takes the notes of a file after showing what it holds, added or in the place of those of the same zones", async () => {
    await seed();
    await open();
    const notes = [
      { scenario: "campagne", zone: "V1", titre: "Du fichier, un", aDire: "Ligne\r\nsuivante", secret: "" },
      { scenario: "campagne", zone: "V3", titre: "Du fichier, deux", aDire: "", secret: "Secret." },
      { scenario: "campagne", zone: "V1", titre: "Du fichier, trois" },
    ];
    // A file written by an editor of Windows: its mark comes first.
    pick(new File([new Uint8Array([0xef, 0xbb, 0xbf]), JSON.stringify({ format: NOTE_FILE_FORMAT, version: 1, notes })], "Notes de la V0.json"));
    const dialog = within(await screen.findByRole("dialog", { name: "📥 Importer des notes de scène" }));
    expect(dialog.getByText("Le fichier « Notes de la V0.json » contient 3 notes :")).toBeInTheDocument();
    expect(dialog.getAllByRole("listitem").map((item) => item.textContent)).toEqual([`Campagne, ${zoneLabel("V1")} : 2`, `Campagne, ${zoneLabel("V3")} : 1`]);
    expect(dialog.getByRole("radio", { name: /Elles restent/ })).toBeChecked();
    expect(dialog.queryByRole("status")).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Importer" }));
    expect(await status("3 notes importées.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(titles()).toEqual(["Arrivée au village", "Le marché", "Du fichier, un", "Du fichier, trois"]);
    expect((await master().listSceneNotes(table.id)).find((one) => one.title === "Du fichier, un")).toMatchObject({ spoken: "Ligne\nsuivante", secret: "", position: 3 });

    // The same file again, in the place of the notes of its zones: those of the other zones stay.
    pick(file(notes));
    const again = within(await screen.findByRole("dialog", { name: "📥 Importer des notes de scène" }));
    fireEvent.click(again.getByRole("radio", { name: /Celles des mêmes zones sont remplacées/ }));
    expect(again.getByRole("status")).toHaveTextContent("5 notes de la table seront supprimées ; celles des autres zones restent.");
    fireEvent.click(again.getByRole("button", { name: "Importer" }));
    expect(await status("3 notes importées.")).toBeInTheDocument();
    expect(await kept()).toEqual([
      "campagne général 1 Avant la séance", "campagne V1 1 Du fichier, un", "campagne V1 2 Du fichier, trois", "campagne R1 1 Sur la route", "campagne V3 1 Du fichier, deux",
    ]);
    // Given up: nothing changes.
    pick(file([{ scenario: "prologue2", zone: "", titre: "Jamais importée" }]));
    const last = within(await screen.findByRole("dialog"));
    fireEvent.click(last.getByRole("radio", { name: /Celles des mêmes zones sont remplacées/ }));
    expect(last.getByRole("status")).toHaveTextContent("La table n'a encore aucune note dans ces zones : rien ne sera supprimé.");
    fireEvent.click(last.getByRole("button", { name: "Annuler" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await kept()).toHaveLength(5);
  });

  it("says what is wrong in a file, and takes none of its notes", async () => {
    await seed();
    await open();
    pick(file("Ceci n'est pas un fichier de notes."));
    expect(await panel().findByRole("alert")).toHaveTextContent(`${NOT_A_NOTE_FILE} Il n'est pas écrit en JSON.`);
    pick(file(JSON.stringify({ format: "autre", notes: [] })));
    await waitFor(() => expect(panel().getByRole("alert").textContent).toBe(NOT_A_NOTE_FILE));
    pick(file([{ scenario: "campagne", zone: "V1", titre: "Bonne" }, { scenario: "campagne", zone: "V1", titre: " " }]));
    await waitFor(() => expect(panel().getByRole("alert")).toHaveTextContent("Note 2 : Le titre de la note est requis."));
    expect(screen.queryByRole("dialog")).toBeNull();
    // Refused by the base once asked: said in the window, which stays.
    const many = Array.from({ length: 497 }, (_, index) => ({ scenario: "campagne", zone: "MD", titre: `Note ${index + 1}` }));
    pick(file(many));
    const dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Importer" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Une table garde 500 notes de scène au plus.");
    // Once, in the window: not under it too.
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    fireEvent.click(dialog.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await kept()).toHaveLength(4);
  });

  it("saves every note of the table in a file that it reads back", async () => {
    await open();
    expect(panel().getByRole("button", { name: /Exporter/ })).toBeDisabled();
    cleanup();
    await seed();
    await write({ scenario: "prologue1", zone: "V8", title: "Le prologue", spoken: "Il était une fois." });
    await open();
    // jsdom follows no link: the name the browser would give the file is kept instead.
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) { names.push(this.download); });
    fireEvent.click(panel().getByRole("button", { name: /Exporter/ }));
    expect(await status("5 notes exportées.")).toBeInTheDocument();
    expect(savedFiles).toHaveLength(1);
    expect(names).toEqual([expect.stringMatching(/^pokemon-uneon-notes-de-scene-Uneon-\d{4}-\d{2}-\d{2}\.json$/)]);
    const saved = await textOf(savedFiles[0]);
    expect(JSON.parse(saved)).toEqual({
      format: "pokemon-uneon-notes-de-scene", version: 1,
      notes: [
        { scenario: "campagne", zone: "", titre: "Avant la séance", aDire: "Rappel des règles.", secret: "" },
        { scenario: "campagne", zone: "V1", titre: "Arrivée au village", aDire: VILLAGE, secret: KEY },
        { scenario: "campagne", zone: "V1", titre: "Le marché", aDire: "", secret: "Un voleur rôde." },
        { scenario: "campagne", zone: "R1", titre: "Sur la route", aDire: "", secret: "" },
        { scenario: "prologue1", zone: "V8", titre: "Le prologue", aDire: "Il était une fois.", secret: "" },
      ],
    });
    // Into another table: the same notes.
    const before = await kept();
    table = await master().createTable(accounts[MASTER].user.id, "Seconde table");
    cleanup();
    await open();
    pick(file(saved, "export.json"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Importer" }));
    expect(await status("5 notes importées.")).toBeInTheDocument();
    expect(await kept()).toEqual(before);
  });

  it("sends the focus where the game master goes on: into a note that opens, then back to it, or to the one beside it", async () => {
    await seed();
    await open();
    /** As a browser does it: what is pressed holds the focus. */
    const press = (button: HTMLElement) => { button.focus(); fireEvent.click(button); };
    const name = "✏️ Modifier la note";

    // A new note: its title first; given up, the button that opened it.
    press(add());
    expect(field(/^Titre/)).toHaveFocus();
    press(form().getByRole("button", { name: "Annuler" }));
    expect(add()).toHaveFocus();

    // Written: its title in the list, where the game master reads it again.
    press(add());
    type(/^Titre/, "La fontaine");
    press(form().getByRole("button", { name: "Enregistrer" }));
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    await waitFor(() => expect(title("La fontaine")).toHaveFocus());

    // Changed or not: the same.
    press(panel().getByRole("button", { name: "Modifier" }));
    expect(field(/^Titre/, name)).toHaveFocus();
    press(form(name).getByRole("button", { name: "Annuler" }));
    expect(title("La fontaine")).toHaveFocus();

    // Moved up: the arrow stays under the finger, until the note is the first one.
    const up = () => panel().getByRole("button", { name: "Monter" });
    press(up());
    await waitFor(() => expect(titles()).toEqual(["Arrivée au village", "La fontaine", "Le marché"]));
    await waitFor(() => expect(up()).toHaveFocus());
    press(up());
    await waitFor(() => expect(titles()).toEqual(["La fontaine", "Arrivée au village", "Le marché"]));
    await waitFor(() => expect(title("La fontaine")).toHaveFocus());

    // Deleted: the note beside it; the button that adds one, once none is left.
    vi.spyOn(window, "confirm").mockReturnValue(true);
    press(panel().getByRole("button", { name: "Supprimer" }));
    expect(await status("Note supprimée.")).toBeInTheDocument();
    await waitFor(() => expect(title("Arrivée au village")).toHaveFocus());
    fireEvent.change(zone(), { target: { value: "R1" } });
    fireEvent.click(title("Sur la route"));
    press(panel().getByRole("button", { name: "Supprimer" }));
    expect(await status("Note supprimée.")).toBeInTheDocument();
    await waitFor(() => expect(add()).toHaveFocus());

    // Back where the table is: the button goes away, the zone it changed takes the focus.
    press(panel().getByRole("button", { name: /Zone de la table/ }));
    await waitFor(() => expect(zone()).toHaveFocus());
    expect(zone().value).toBe("V1");
  });

  it("leaves the focus where the game master went while the base answered", async () => {
    await seed();
    const { adapter, release } = slow("orderSceneNotes");
    await open(adapter);
    fireEvent.click(title("Le marché"));
    const up = panel().getByRole("button", { name: "Monter" });
    up.focus();
    fireEvent.click(up);
    await waitFor(() => expect(panel().getByRole("button", { name: "Supprimer" })).toBeDisabled());
    title("Arrivée au village").focus();
    release();
    await waitFor(() => expect(titles()).toEqual(["Le marché", "Arrivée au village"]));
    await waitFor(() => expect(panel().getByRole("button", { name: "Supprimer" })).toBeEnabled());
    expect(title("Arrivée au village")).toHaveFocus();
  });

  it("holds a note still while it is being saved", async () => {
    const { adapter, release } = slow("saveSceneNote");
    await open(adapter);
    fireEvent.click(add());
    type(/^Titre/, "Lente à partir");
    const text = field(/À dire aux joueurs/);
    text.focus();
    submit();
    // Nothing more is typed, nor sent twice, until the base answered; the field keeps the focus.
    await waitFor(() => expect(form().getByRole("button", { name: "Enregistrer" })).toBeDisabled());
    for (const label of [/^Titre/, /À dire aux joueurs/, /Pour le meneur seul/]) expect(field(label)).toHaveAttribute("readonly");
    expect(form().getByLabelText("Zone")).toBeDisabled();
    expect(form().getByRole("button", { name: "Annuler" })).toBeDisabled();
    expect(text).toHaveFocus();
    fireEvent.submit(screen.getByRole("form", { name: "➕ Nouvelle note" }));
    release();
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    expect(await kept()).toEqual(["campagne V1 1 Lente à partir"]);
  });

  it("keeps a note being written while the game master is elsewhere on the site", async () => {
    await seed();
    const view = await open();
    fireEvent.change(zone(), { target: { value: "R1" } });
    fireEvent.click(title("Sur la route"));
    fireEvent.click(add());
    type(/^Titre/, "Pas encore finie");
    type(/Pour le meneur seul/, "Un long texte, tapé pendant la séance.");
    // To a sheet, to a fight: the page of the table is gone, then back.
    view.unmount();
    render(<Page adapter={master()} />);
    expect(await screen.findByRole("form", { name: "➕ Nouvelle note" })).toBeInTheDocument();
    expect(field(/^Titre/)).toHaveValue("Pas encore finie");
    expect(field(/Pour le meneur seul/)).toHaveValue("Un long texte, tapé pendant la séance.");
    expect((form().getByLabelText("Zone") as HTMLSelectElement).value).toBe("R1");
    // The panel hidden, then shown again: the same.
    fireEvent.click(panel().getByRole("button", { name: "Masquer" }));
    expect(screen.queryByRole("form")).toBeNull();
    fireEvent.click(panel().getByRole("button", { name: "Afficher" }));
    expect(field(/^Titre/)).toHaveValue("Pas encore finie");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(form().getByRole("button", { name: "Annuler" }));
    // And what the game master looked at: the road, its note unfolded.
    await ready();
    expect(zone().value).toBe("R1");
    expect(title("Sur la route")).toHaveAttribute("aria-expanded", "true");
  });

  it("copies what is said to the players, where the browser lets it", async () => {
    await seed();
    await open();
    fireEvent.click(title("Arrivée au village"));
    // No clipboard here: said, and nothing else breaks.
    fireEvent.click(panel().getByRole("button", { name: "Copier" }));
    expect(await panel().findByRole("alert")).toHaveTextContent("Copie impossible : vérifiez les permissions du presse-papiers.");
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      fireEvent.click(panel().getByRole("button", { name: "Copier" }));
      expect(await status("Texte copié.")).toBeInTheDocument();
      expect(writeText).toHaveBeenCalledWith(VILLAGE);
      expect(panel().queryByRole("alert")).toBeNull();
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("sends what is said to the players to the journal of the table, once confirmed", async () => {
    await seed();
    await open();
    const sent = async () => (await accounts[SECOND].adapter.listTableEvents(0, table.id)).filter((one) => one.type === "scene").map((one) => one.payload);
    fireEvent.click(title("Le marché"));
    // Nothing to say there: no button.
    expect(panel().queryByRole("button", { name: "Envoyer dans le journal" })).toBeNull();
    fireEvent.click(title("Arrivée au village"));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(panel().getByRole("button", { name: "Envoyer dans le journal" }));
    expect(confirm).toHaveBeenCalledWith("Envoyer dans le journal de la table le texte à dire de « Arrivée au village » ?\n\nTous les joueurs pourront le lire.");
    expect(await sent()).toEqual([]);
    confirm.mockReturnValue(true);
    fireEvent.click(panel().getByRole("button", { name: "Envoyer dans le journal" }));
    expect(await status("Texte envoyé dans le journal de la table.")).toBeInTheDocument();
    expect(await sent()).toEqual([{ spoken: VILLAGE }]);
    // Another game master changed it: read again first.
    const [village] = (await master().listSceneNotes(table.id)).filter((one) => one.title === "Arrivée au village");
    await accounts[SECOND].adapter.saveSceneNote(table.id, village.id, note({ title: "Arrivée au village", spoken: "Autre texte." }), null);
    fireEvent.click(panel().getByRole("button", { name: "Envoyer dans le journal" }));
    expect(await panel().findByRole("alert")).toHaveTextContent("Cette note a été modifiée entre-temps.");
    expect(await panel().findByText("Autre texte.")).toBeInTheDocument();
    expect(await sent()).toHaveLength(1);
  });

  it("keeps a note being written in this browser once the page is closed, until it is saved or given up", async () => {
    await seed();
    const key = `pokemon-uneon:scene-draft:${accounts[MASTER].user.id}:${table.id}`;
    /** The page loaded again: what it had in memory is gone. */
    const reload = async () => {
      cleanup();
      vi.resetModules();
      // The errors of the adapter, which stays, are still those the page knows.
      vi.doMock("../data/rpc", () => rpc);
      const fresh = await import("./ScenePanel");
      render(<fresh.ScenePanel adapter={master()} table={table} userId={accounts[MASTER].user.id} />);
    };
    await open();
    fireEvent.click(add());
    expect(localStorage.getItem(key)).toBeNull();
    type(/^Titre/, "Pas finie");
    type(/À dire aux joueurs/, VILLAGE);
    expect(form().getByText("Brouillon gardé dans ce navigateur pour votre compte.")).toBeInTheDocument();
    await reload();
    expect(await screen.findByRole("form", { name: "➕ Nouvelle note" })).toBeInTheDocument();
    expect(field(/^Titre/)).toHaveValue("Pas finie");
    expect(field(/À dire aux joueurs/)).toHaveValue(VILLAGE);
    submit();
    expect(await status("Note enregistrée.")).toBeInTheDocument();
    // The draft goes just after the page says it.
    await waitFor(() => expect(localStorage.getItem(key)).toBeNull());

    // A note changed by another game master while the page was closed: said when it is saved.
    const name = "✏️ Modifier la note";
    fireEvent.click(panel().getByRole("button", { name: "Modifier" }));
    type(/Pour le meneur seul/, "Mon ajout.", name);
    const mine = (await master().listSceneNotes(table.id)).find((one) => one.title === "Pas finie")!;
    await accounts[SECOND].adapter.saveSceneNote(table.id, mine.id, note({ title: "Pas finie", secret: "Le leur." }), null);
    await reload();
    expect(await screen.findByRole("form", { name })).toBeInTheDocument();
    submit(name);
    expect(await form(name).findByRole("alert")).toHaveTextContent("Un autre meneur a modifié cette note");
    expect(field(/Pour le meneur seul/, name)).toHaveValue("Mon ajout.");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(form(name).getByRole("button", { name: "Annuler" }));
    expect(localStorage.getItem(key)).toBeNull();

    // What is not a draft is ignored; a browser that keeps nothing says so.
    localStorage.setItem(key, JSON.stringify({ key: "x", draft: { scenario: "ailleurs" }, from: {} }));
    await reload();
    await ready();
    expect(screen.queryByRole("form")).toBeNull();
    fireEvent.click(add());
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("plein"); });
    type(/^Titre/, "Sans place");
    expect(form().getByText(/Ce navigateur ne peut pas garder votre brouillon/)).toBeInTheDocument();
  });

  it("says that the base is not up to date, or why the notes could not be read", async () => {
    const failing = (message: string) => new Proxy(master(), {
      get: (target, key) => (key === "listSceneNotes" ? () => Promise.reject(new Error(message)) : Reflect.get(target, key) as unknown),
    });
    render(<Page adapter={failing(NOTES_MISSING)} />);
    fireEvent.click(panel().getByRole("button", { name: "Afficher" }));
    expect(await status(NOTES_MISSING)).toBeInTheDocument();
    expect(panel().queryByRole("alert")).toBeNull();
    // Nothing to write to meanwhile.
    expect(add()).toBeDisabled();
    expect(panel().getByRole("button", { name: /Importer/ })).toBeDisabled();
    cleanup();
    render(<Page adapter={failing("Le serveur ne répond pas : vérifiez votre connexion à Internet.")} />);
    expect(await panel().findByRole("alert")).toHaveTextContent("Le serveur ne répond pas : vérifiez votre connexion à Internet.");
  });
});
