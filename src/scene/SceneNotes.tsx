import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Dialog } from "../components/Dialog";
import { Required } from "../components/Required";
import type { GameAdapter } from "../data/gameAdapter";
import { NOTE_MOVED_ON, RpcError } from "../data/rpc";
import { startZone, ZONES, zoneLabel } from "../data/zoneNames";
import { DEFAULT_SCENARIO } from "../domain/character";
import {
  cleanNoteText, cleanSceneNote, GENERAL, NOTE_GONE, NOTE_SCENARIOS, NOTE_TEXT_MAX, NOTE_TITLE_MAX, NOTES_MISSING, notePlace, textLength,
} from "../domain/rules/sceneNotes";
import { log } from "../logger";
import { saveFile } from "../saveFile";
import type { Scenario, SceneNote, SceneNoteDraft, Table } from "../types";
import { dropDraft, keepDraft, readDraft, sameDraft, type NoteForm } from "./noteDraft";
import { decodeText, fileBytes, NOTE_FILE_MAX_BYTES, NOTE_FILE_TOO_HEAVY, noteFile, readNoteFile } from "./noteFile";

/**
 * The scene notes of a table, once its panel is open (ScenePanel.tsx): those of a scenario and of a zone, where the table is
 * unless its game master looks elsewhere. Each one unfolds on what is said to the players, then on what stays with the game
 * master. A game master adds some, changes them, puts them in order, deletes them, and takes them from a file or to one.
 */

type Place = Pick<SceneNote, "scenario" | "zone">;

/**
 * What a game master was doing in the panel of a table, kept while the page is open: coming back from a fight or from a sheet,
 * they find the zone they looked at, the notes they unfolded, and above all the note they were writing. That one outlives the page
 * too (noteDraft.ts).
 */
interface Kept {
  here: string;
  chosen: Place | null;
  unfolded: string[];
  form: NoteForm | null;
}
const KEPT = new Map<string, Kept>();

const GENERAL_LABEL = "🗒️ Général";
const placeLabel = (zone: string) => (zone === GENERAL ? GENERAL_LABEL : zoneLabel(zone));
const scenarioLabel = (scenario: Scenario) => NOTE_SCENARIOS.find((one) => one.value === scenario)?.label ?? scenario;
const draftOf = ({ scenario, zone, title, spoken, secret }: SceneNoteDraft): SceneNoteDraft => ({ scenario, zone, title, spoken, secret });
const plural = (count: number) => (count > 1 ? "s" : "");
const reason = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

const OTHER_WROTE = "Un autre meneur a modifié cette note pendant que vous l'écriviez : sa version est affichée sous le formulaire. Enregistrez de nouveau pour la remplacer par la vôtre, ou annulez pour garder la sienne.";
const OTHER_DELETED = "Un autre meneur a supprimé cette note pendant que vous l'écriviez. Enregistrez de nouveau pour la recréer.";

/** How long a text is, shown once it comes close to the most the base keeps. */
function Count({ text, max }: { text: string; max: number }) {
  const length = textLength(cleanNoteText(text));
  if (length <= max * 0.8) return null;
  return <p className="scene-count" data-over={length > max || undefined}>{length.toLocaleString("fr-FR")} / {max.toLocaleString("fr-FR")} caractères</p>;
}

/** The scenarios and the zones a note may be written for; `counts`: how many notes each already has. */
function PlaceFields({ name, place, counts, disabled, onChange }: {
  /** Starts the `id` of its two lists. */
  name: string;
  place: Place;
  counts?: ReadonlyMap<string, number>;
  disabled: boolean;
  onChange: (place: Place) => void;
}) {
  const inScenario = (scenario: Scenario) => [...(counts ?? [])].reduce((total, [key, count]) => total + (key.startsWith(`${scenario} `) ? count : 0), 0);
  const counted = (label: string, count: number | undefined) => (count ? `${label} (${count})` : label);
  return (
    <>
      <label>
        Scénario
        <select id={`${name}-scenario`} value={place.scenario} disabled={disabled} onChange={(event) => onChange({ scenario: event.target.value as Scenario, zone: place.zone })}>
          {NOTE_SCENARIOS.map((one) => <option key={one.value} value={one.value}>{counted(one.label, counts && inScenario(one.value))}</option>)}
        </select>
      </label>
      <label>
        Zone
        <select id={`${name}-zone`} value={place.zone} disabled={disabled} onChange={(event) => onChange({ scenario: place.scenario, zone: event.target.value })}>
          {[GENERAL, ...ZONES.map((one) => one.id)].map((zone) => (
            <option key={zone} value={zone}>{counted(placeLabel(zone), counts?.get(notePlace({ scenario: place.scenario, zone })))}</option>
          ))}
        </select>
      </label>
    </>
  );
}

/** The two texts of a note, as they were typed: their lines, their lists. Nothing of them is read as a layout. */
function NoteTexts({ note, children }: {
  note: Pick<SceneNote, "spoken" | "secret">;
  /** What can be done with the text to say: its buttons. */
  children?: ReactNode;
}) {
  return (
    <>
      {note.spoken && (
        <section className="scene-part scene-spoken" aria-label="À dire aux joueurs">
          <h4>
            🗣️ À dire aux joueurs
            {children && <span>{children}</span>}
          </h4>
          <p className="scene-text">{note.spoken}</p>
        </section>
      )}
      {note.secret && (
        <section className="scene-part scene-secret" aria-label="Pour le meneur seul">
          <h4>🤫 Pour le meneur seul</h4>
          <p className="scene-text">{note.secret}</p>
        </section>
      )}
    </>
  );
}

export default function SceneNotes({ adapter, table, userId }: { adapter: GameAdapter; table: Table; userId: string }) {
  const id = useId();
  const memory = `${userId} ${table.id}`;
  const tableScenario = table.scenario ?? DEFAULT_SCENARIO;
  const tableZone = table.zone ?? startZone(tableScenario);
  /** Where the table is. */
  const here = notePlace({ scenario: tableScenario, zone: tableZone });
  const [kept] = useState(() => KEPT.get(memory));
  const [notes, setNotes] = useState<SceneNote[] | null>(null);
  /** Why the notes could not be read. */
  const [failure, setFailure] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  /** Where the game master looks; null: where the table is, which the panel then follows. */
  const [chosen, setChosen] = useState<Place | null>(() => (kept?.here === here ? kept.chosen : null));
  const [unfolded, setUnfolded] = useState<string[]>(() => kept?.unfolded ?? []);
  const [form, setForm] = useState<NoteForm | null>(() => (kept ? kept.form : readDraft(userId, table.id)));
  /** This browser cannot keep the draft. */
  const [unkept, setUnkept] = useState(false);
  /** The notes of a file, read and waiting for « Importer ». */
  const [incoming, setIncoming] = useState<{ name: string; drafts: SceneNoteDraft[] } | null>(null);
  const [replace, setReplace] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  /** Grows with each list the base gave back: a reading asked before does not come over it. */
  const given = useRef(0);
  /** The elements the focus was last sent to, and how many times it was sent: the screen is drawn again each time. */
  const focus = useRef<string[] | null>(null);
  const [sent, setSent] = useState(0);
  const headOf = (note: string) => `${id}-head-${note}`;
  /**
   * Sends the focus, once the screen is drawn again, to the first of these elements that can take it: what held it may have gone
   * away with what the game master did, or have been disabled meanwhile.
   */
  const focusOn = (...ids: (string | false | null | undefined)[]) => {
    focus.current = ids.filter((one): one is string => Boolean(one));
    setSent((count) => count + 1);
  };
  useEffect(() => {
    if (busy || !focus.current) return;
    const wanted = focus.current;
    focus.current = null;
    const active = document.activeElement;
    // Never taken from where the game master went meanwhile.
    if (active && active !== document.body && !active.matches(":disabled")) return;
    wanted.map((one) => document.getElementById(one)).find((one) => one && !one.matches(":disabled"))?.focus();
  }, [sent, busy]);

  useEffect(() => {
    KEPT.set(memory, { here, chosen, unfolded, form });
  }, [memory, here, chosen, unfolded, form]);

  // What is typed is kept in this browser, until it is saved or given up.
  const written = useRef<string | null>(null);
  useEffect(() => {
    if (form && !sameDraft(form.draft, form.from)) setUnkept(!keepDraft(userId, table.id, form));
    else if (written.current) dropDraft(userId, table.id, written.current);
    written.current = form?.key ?? null;
  }, [form, userId, table.id]);

  // The table went elsewhere: its notes are those of where it is now.
  const last = useRef(here);
  useEffect(() => {
    if (last.current === here) return;
    last.current = here;
    setChosen(null);
  }, [here]);

  const place: Place = chosen ?? { scenario: tableScenario, zone: tableZone };
  const show = (found: SceneNote[]) => {
    given.current += 1;
    setNotes(found);
    setFailure("");
  };

  // Read when the panel opens, then each time the game master looks elsewhere: another game master may have written since.
  useEffect(() => {
    let current = true;
    const asked = given.current;
    adapter.listSceneNotes(table.id).then(
      (found) => {
        if (!current || given.current !== asked) return;
        given.current += 1;
        setNotes(found);
        setFailure("");
      },
      (caught: unknown) => { if (current && given.current === asked) setFailure(reason(caught, "Lecture des notes de scène impossible.")); },
    );
    return () => { current = false; };
  }, [adapter, table.id, place.scenario, place.zone]);

  const counts = useMemo(() => {
    const found = new Map<string, number>();
    for (const note of notes ?? []) found.set(notePlace(note), (found.get(notePlace(note)) ?? 0) + 1);
    return found;
  }, [notes]);
  const shown = (notes ?? []).filter((note) => note.scenario === place.scenario && note.zone === place.zone);

  /**
   * What a game master asks for; after a refusal the notes are read again, as they may be what changed. The focus comes back to
   * the button that asked, else to the first of `after`.
   */
  async function act(action: () => Promise<void>, fallback: string, after: (string | undefined)[] = []) {
    const from = document.activeElement?.id;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      setError(reason(caught, fallback));
      await adapter.listSceneNotes(table.id).then(show, () => undefined);
    } finally {
      focusOn(from, ...after);
      setBusy(false);
    }
  }

  const look = (next: Place) => {
    setError("");
    setMessage("");
    // « 📍 Zone de la table » goes away once the panel is back there.
    focusOn(`${id}-bar-zone`);
    setChosen(notePlace(next) === here ? null : next);
  };
  const fold = (note: string) => setUnfolded((ids) => (ids.includes(note) ? ids.filter((one) => one !== note) : [...ids, note]));
  const allUnfolded = shown.length > 0 && shown.every((note) => unfolded.includes(note.id));
  const foldAll = () => setUnfolded((ids) => {
    const others = ids.filter((one) => !shown.some((note) => note.id === one));
    return allUnfolded ? others : [...others, ...shown.map((note) => note.id)];
  });

  const move = (note: SceneNote, by: -1 | 1) => {
    const order = shown.map((one) => one.id);
    const index = order.indexOf(note.id);
    [order[index], order[index + by]] = [order[index + by], order[index]];
    // An arrow that can go no further gives the focus to the title of its note.
    void act(async () => show(await adapter.orderSceneNotes(table.id, order)), "Rangement impossible.", [headOf(note.id)]);
  };

  const remove = (note: SceneNote) => {
    if (!window.confirm(`Supprimer la note « ${note.title} » ?\n\nSes textes seront perdus.`)) return;
    const index = shown.indexOf(note);
    const beside = shown[index + 1] ?? shown[index - 1];
    void act(async () => {
      show(await adapter.deleteSceneNote(table.id, note.id));
      setMessage("Note supprimée.");
      log("action", "🗑️ Note de scène supprimée");
    }, "Suppression impossible.", [beside && headOf(beside.id), `${id}-add`]);
  };

  const copy = (text: string) => {
    setError("");
    // No clipboard at all on a page that is not served over HTTPS.
    (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error("Presse-papiers absent."))).then(
      () => setMessage("Texte copié."),
      () => setError("Copie impossible : vérifiez les permissions du presse-papiers."),
    );
  };

  const tell = (note: SceneNote) => {
    if (!window.confirm(`Envoyer dans le journal de la table le texte à dire de « ${note.title} » ?\n\nTous les joueurs pourront le lire.`)) return;
    void act(async () => {
      show(await adapter.tellSceneNote(table.id, note.id, note.version));
      setMessage("Texte envoyé dans le journal de la table.");
      log("action", "📣 Texte de scène envoyé dans le journal");
    }, "Envoi impossible.");
  };

  const edit = (note: SceneNote | null) => {
    const draft = note ? draftOf(note) : { ...place, title: "", spoken: "", secret: "" };
    setError("");
    setMessage("");
    focusOn(`${id}-title`);
    setForm({ key: crypto.randomUUID(), id: note?.id ?? null, version: note?.version ?? null, draft, from: draft });
  };
  const type = (changes: Partial<SceneNoteDraft>) => setForm((current) => current && { ...current, draft: { ...current.draft, ...changes } });
  const cancel = () => {
    if (form && !sameDraft(form.draft, form.from) && !window.confirm("Abandonner ce que vous avez écrit dans cette note ?")) return;
    setError("");
    focusOn(form?.id && headOf(form.id), `${id}-add`);
    setForm(null);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form || busy) return;
    setError("");
    setMessage("");
    let clean: SceneNoteDraft;
    try {
      clean = cleanSceneNote(form.draft);
    } catch (caught) {
      setError(reason(caught, "Note illisible."));
      return;
    }
    const known = new Set((notes ?? []).map((note) => note.id));
    const from = document.activeElement?.id;
    setBusy(true);
    try {
      const saved = await adapter.saveSceneNote(table.id, form.id, clean, form.version);
      show(saved);
      // The note is shown where it now is, unfolded.
      const written = form.id ?? saved.filter((note) => !known.has(note.id) && notePlace(note) === notePlace(clean) && note.title === clean.title).at(-1)?.id;
      if (written) setUnfolded((ids) => (ids.includes(written) ? ids : [...ids, written]));
      setChosen(notePlace(clean) === here ? null : { scenario: clean.scenario, zone: clean.zone });
      focusOn(written && headOf(written), `${id}-add`);
      setForm(null);
      setMessage("Note enregistrée.");
      log("action", "📜 Note de scène enregistrée");
    } catch (caught) {
      focusOn(from);
      const moved = caught instanceof RpcError && caught.code === NOTE_MOVED_ON;
      const gone = caught instanceof Error && caught.message === NOTE_GONE;
      if (!moved && !gone) {
        setError(reason(caught, "Enregistrement impossible."));
        return;
      }
      // Another game master wrote it, or deleted it, meanwhile: nothing typed here is lost, and the game master decides.
      const latest = await adapter.listSceneNotes(table.id).catch(() => null);
      if (latest) show(latest);
      const theirs = latest?.find((note) => note.id === form.id);
      if (latest && !theirs) {
        setForm((current) => current && { ...current, id: null, version: null });
        setError(OTHER_DELETED);
      } else {
        setForm((current) => current && { ...current, version: theirs?.version ?? null });
        setError(OTHER_WROTE);
      }
    } finally {
      setBusy(false);
    }
  };

  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setMessage("");
    try {
      if (file.size > NOTE_FILE_MAX_BYTES) throw new Error(NOTE_FILE_TOO_HEAVY);
      const drafts = readNoteFile(decodeText(await fileBytes(file)));
      setReplace(false);
      setIncoming({ name: file.name, drafts });
    } catch (caught) {
      setError(reason(caught, "Lecture du fichier impossible."));
    }
  };

  const bring = () => {
    if (!incoming) return;
    const { length } = incoming.drafts;
    void act(async () => {
      show(await adapter.importSceneNotes(table.id, incoming.drafts, replace));
      setIncoming(null);
      setMessage(`${length} note${plural(length)} importée${plural(length)}.`);
      log("action", `📥 Notes de scène importées : ${length}`);
    }, "Import impossible.");
  };

  const send = () => {
    if (!notes?.length) return;
    setError("");
    saveFile(noteFile(notes, table.name));
    setMessage(`${notes.length} note${plural(notes.length)} exportée${plural(notes.length)}.`);
    log("action", `📤 Notes de scène exportées : ${notes.length}`);
  };

  if (form) {
    const stored = form.id ? notes?.find((note) => note.id === form.id) : undefined;
    /** What another game master wrote of it since the form opened. */
    const theirs = stored && !sameDraft(draftOf(stored), form.from) ? stored : null;
    return (
      <form className="scene-form" aria-labelledby={`${id}-form`} onSubmit={(event) => { void save(event); }}>
        <h3 id={`${id}-form`}>{form.id ? "✏️ Modifier la note" : "➕ Nouvelle note"}</h3>
        <label htmlFor={`${id}-title`}>Titre<Required /></label>
        <input id={`${id}-title`} value={form.draft.title} required readOnly={busy} autoComplete="off" onChange={(event) => type({ title: event.target.value })} />
        <Count text={form.draft.title} max={NOTE_TITLE_MAX} />
        <div className="scene-bar">
          <PlaceFields name={`${id}-in`} place={form.draft} disabled={busy} onChange={type} />
        </div>
        <label htmlFor={`${id}-spoken`}>🗣️ À dire aux joueurs</label>
        <textarea id={`${id}-spoken`} rows={7} value={form.draft.spoken} readOnly={busy} onChange={(event) => type({ spoken: event.target.value })} />
        <Count text={form.draft.spoken} max={NOTE_TEXT_MAX} />
        <label htmlFor={`${id}-secret`}>🤫 Pour le meneur seul</label>
        <textarea id={`${id}-secret`} rows={9} value={form.draft.secret} readOnly={busy} onChange={(event) => type({ secret: event.target.value })} />
        <Count text={form.draft.secret} max={NOTE_TEXT_MAX} />
        {!sameDraft(form.draft, form.from) && (unkept
          ? <p className="error" role="status">Ce navigateur ne peut pas garder votre brouillon : il sera perdu à la fermeture de la page.</p>
          : <p className="hint">Brouillon gardé dans ce navigateur pour votre compte.</p>)}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="scene-form-actions">
          <button id={`${id}-save`} type="submit" className="primary" disabled={busy}>Enregistrer</button>
          <button id={`${id}-cancel`} type="button" className="secondary" disabled={busy} onClick={cancel}>Annuler</button>
        </div>
        {theirs && (
          <aside className="scene-theirs" aria-labelledby={`${id}-theirs`}>
            <h4 id={`${id}-theirs`}>Version enregistrée par un autre meneur</h4>
            <p><strong>{theirs.title}</strong> — {scenarioLabel(theirs.scenario)}, {placeLabel(theirs.zone)}</p>
            <NoteTexts note={theirs} />
          </aside>
        )}
      </form>
    );
  }

  /** The notes of the file, by scenario and zone, in its order. */
  const arriving = [...(incoming?.drafts ?? []).reduce((found, draft) => found.set(notePlace(draft), [draft, (found.get(notePlace(draft))?.[1] ?? 0) + 1]), new Map<string, [Place, number]>()).values()];
  /** The notes of the table that « Remplacer » takes away. */
  const lost = arriving.reduce((total, [one]) => total + (counts.get(notePlace(one)) ?? 0), 0);

  return (
    <>
      <div className="scene-bar">
        <PlaceFields name={`${id}-bar`} place={place} counts={counts} disabled={busy} onChange={look} />
        {chosen && <button type="button" className="secondary" disabled={busy} title="Revenir aux notes de la zone où se trouve la table" onClick={() => look({ scenario: tableScenario, zone: tableZone })}>📍 Zone de la table</button>}
        <div className="scene-bar-end">
          {shown.length > 1 && <button type="button" className="secondary" onClick={foldAll}>{allUnfolded ? "Tout replier" : "Tout déplier"}</button>}
          <button id={`${id}-add`} type="button" className="secondary" disabled={busy || notes === null} onClick={() => edit(null)}>➕ Ajouter une note</button>
          <button type="button" className="secondary" disabled={busy || notes === null} title="Ajouter à la table les notes d'un fichier" onClick={() => fileInput.current?.click()}>📥 Importer</button>
          <input ref={fileInput} className="visually-hidden" type="file" accept=".json,application/json" tabIndex={-1} aria-label="Fichier de notes de scène" onChange={(event) => { void pick(event); }} />
          <button type="button" className="secondary" disabled={busy || !notes?.length} title="Enregistrer toutes les notes de la table dans un fichier" onClick={send}>📤 Exporter</button>
        </div>
      </div>
      {message && <p className="scene-message" role="status">{message}</p>}
      {error && !incoming && <p className="error" role="alert">{error}</p>}
      {failure && (failure === NOTES_MISSING ? <p className="hint" role="status">{failure}</p> : <p className="error" role="alert">{failure}</p>)}
      {notes === null && !failure && <p role="status">Chargement des notes de scène…</p>}
      {notes !== null && shown.length === 0 && (
        <p className="empty">Aucune note pour {placeLabel(place.zone)} ({scenarioLabel(place.scenario)}).</p>
      )}
      <ul className="scene-notes">
        {shown.map((note, index) => {
          const open = unfolded.includes(note.id);
          return (
            <li key={note.id} className="scene-note">
              <h3>
                <button id={headOf(note.id)} type="button" className="scene-note-title" aria-expanded={open} aria-controls={`${id}-body-${note.id}`} onClick={() => fold(note.id)}>
                  <span aria-hidden="true">{open ? "▾" : "▸"}</span>
                  {note.title}
                </button>
              </h3>
              {open && (
                <div id={`${id}-body-${note.id}`} className="scene-note-body">
                  <NoteTexts note={note}>
                    <button type="button" className="secondary" aria-label="Copier" title="Copier le texte à dire aux joueurs" onClick={() => copy(note.spoken)}>📋</button>
                    <button id={`${id}-tell-${note.id}`} type="button" className="secondary" disabled={busy} aria-label="Envoyer dans le journal" title="Envoyer ce texte dans le journal de la table, où les joueurs le lisent" onClick={() => tell(note)}>📣</button>
                  </NoteTexts>
                  {!note.spoken && !note.secret && <p className="hint">Cette note n'a que son titre.</p>}
                  <div className="scene-note-actions">
                    <button type="button" className="secondary" disabled={busy} aria-label="Modifier" title="Modifier cette note" onClick={() => edit(note)}>✏️</button>
                    <button id={`${id}-up-${note.id}`} type="button" className="secondary" disabled={busy || index === 0} aria-label="Monter" title="Monter cette note d'un rang" onClick={() => move(note, -1)}>⬆️</button>
                    <button id={`${id}-down-${note.id}`} type="button" className="secondary" disabled={busy || index === shown.length - 1} aria-label="Descendre" title="Descendre cette note d'un rang" onClick={() => move(note, 1)}>⬇️</button>
                    <button id={`${id}-delete-${note.id}`} type="button" className="secondary" disabled={busy} aria-label="Supprimer" title="Supprimer cette note" onClick={() => remove(note)}>🗑️</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {incoming && (
        <Dialog className="scene-import" titleId={`${id}-import`} title="📥 Importer des notes de scène" busy={busy} onClose={() => { if (!busy) { setIncoming(null); setError(""); } }}>
          <div className="panel scene-import-body">
            <p>Le fichier « {incoming.name} » contient {incoming.drafts.length} note{plural(incoming.drafts.length)} :</p>
            <ul className="scene-import-places">
              {arriving.map(([one, count]) => <li key={notePlace(one)}>{scenarioLabel(one.scenario)}, {placeLabel(one.zone)} : {count}</li>)}
            </ul>
            <fieldset className="scene-import-mode">
              <legend>Que deviennent les notes déjà dans la table ?</legend>
              <label className="checkbox">
                <input type="radio" name={`${id}-mode`} checked={!replace} disabled={busy} onChange={() => setReplace(false)} />
                Elles restent : celles du fichier s'ajoutent à la suite
              </label>
              <label className="checkbox">
                <input type="radio" name={`${id}-mode`} checked={replace} disabled={busy} onChange={() => setReplace(true)} />
                Celles des mêmes zones sont remplacées par celles du fichier
              </label>
            </fieldset>
            {replace && (
              <p className="hint" role="status">
                {lost > 0 ? `${lost} note${plural(lost)} de la table ${lost > 1 ? "seront supprimées" : "sera supprimée"} ; celles des autres zones restent.` : "La table n'a encore aucune note dans ces zones : rien ne sera supprimé."}
              </p>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            <div className="dialog-question-actions">
              <button type="button" className="primary" disabled={busy} onClick={bring}>Importer</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => { setIncoming(null); setError(""); }}>Annuler</button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
