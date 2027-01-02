import { FormEvent, useState } from "react";
import { LegalFooter } from "./components/LegalFooter";
import { SiteControls } from "./components/SiteControls";
import type { GameAdapter } from "./data/gameAdapter";
import type { ExportFormat } from "./exportData";
import type { AppUser, Character, MasterlessTable, PasswordResetRequest, Table, TableMembership } from "./types";
import { currentUserSettings } from "./userData";
import { ofName } from "./domain/words";

/**
 * What an account needs besides signing in (DOCUMENT_CODAGE.md, §13 and annexe I.7): another password after a
 * temporary one, another pseudonym, the export of its data, its deletion, and for a game master the forgotten
 * passwords that they may give back and the tables that a deleted account left without a game master.
 */

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/** A date as the site writes it: « 25 décembre à 18:04 ». */
function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

/**
 * Shown alone after a sign-in with a temporary password: the database refuses everything else until the user
 * has chosen another one. `knownPassword` is the temporary password when it was just typed to sign in.
 */
export function TemporaryPasswordScreen({ adapter, user, knownPassword, onChanged, onSignOut }: {
  adapter: Pick<GameAdapter, "changePassword" | "signOut">;
  user: AppUser;
  knownPassword: string | null;
  onChanged: () => void;
  onSignOut: () => void;
}) {
  const [temporary, setTemporary] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await adapter.changePassword(knownPassword ?? temporary, password);
      onChanged();
    } catch (caught) {
      setError(reason(caught, "Modification impossible."));
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    await adapter.signOut();
    onSignOut();
  }

  return (
    <main className="auth-page">
      <div className="corner-controls"><SiteControls className="secondary" /></div>
      <section className="auth-card" aria-labelledby="temporary-title">
        <p className="eyebrow">{user.displayName}</p>
        <h1 id="temporary-title">Nouveau mot de passe</h1>
        <p className="subtitle">Un meneur vous a donné un mot de passe temporaire : choisissez maintenant le vôtre.</p>
        <form onSubmit={submit}>
          {/* For the password manager of the browser: the account that the new password belongs to. */}
          <input type="text" name="username" autoComplete="username" value={user.pseudonyme} readOnly hidden />
          {knownPassword === null && (
            <>
              <label htmlFor="temporary-password">Mot de passe temporaire</label>
              <input id="temporary-password" type="password" value={temporary} onChange={(event) => setTemporary(event.target.value)} autoComplete="current-password" />
            </>
          )}
          <label htmlFor="own-password">Nouveau mot de passe</label>
          <input id="own-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" autoFocus />
          <p className="hint">Sans mot de passe, le pseudonyme suffira pour vous connecter.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" type="submit" disabled={loading}>Enregistrer</button>
          <button type="button" className="link-button" onClick={() => { void signOut(); }}>Se déconnecter</button>
        </form>
      </section>
      <LegalFooter />
    </main>
  );
}

/** The user gives themselves another pseudonym, whenever they want: the old one is free again. */
export function PseudonymePanel({ adapter, user, onChanged }: {
  adapter: Pick<GameAdapter, "changePseudonyme">;
  user: AppUser;
  onChanged: (user: AppUser) => void;
}) {
  const [pseudonyme, setPseudonyme] = useState(user.pseudonyme);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      const changed = await adapter.changePseudonyme(pseudonyme);
      setPseudonyme(changed.pseudonyme);
      setMessage({ text: `Pseudonyme modifié : c'est « ${changed.pseudonyme} » qu'il faut maintenant écrire pour vous connecter.`, failed: false });
      onChanged(changed);
    } catch (caught) {
      setMessage({ text: reason(caught, "Modification impossible."), failed: true });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="password-panel panel" aria-labelledby="pseudonyme-title">
      <h2 id="pseudonyme-title">Modifier mon pseudonyme</h2>
      <form onSubmit={submit}>
        <label htmlFor="new-pseudonyme">Nouveau pseudonyme</label>
        <input id="new-pseudonyme" value={pseudonyme} onChange={(event) => setPseudonyme(event.target.value)} required autoComplete="username" />
        <button className="primary" type="submit" disabled={loading}>Modifier</button>
        {message && <p className={message.failed ? "error" : "success"} role="status">{message.text}</p>}
      </form>
    </section>
  );
}

/**
 * The user takes away what the site keeps about their account, in one click: as a JSON file or as a spreadsheet
 * (decision of 25/12/2026). A game master also takes the tables they lead, each in a .xlsx file laid out as the
 * workbook of the protagonists (decision of 26/12/2026: here, and no longer behind the Konami code); the tables are
 * ticked when they lead several. What writes the files is only downloaded then.
 */
export function ExportPanel({ adapter, user, tables, memberships, characters }: {
  adapter: Pick<GameAdapter, "exportTable">;
  user: AppUser;
  tables: Table[];
  memberships: TableMembership[];
  /** The characters of the account, as last read. */
  characters: Character[];
}) {
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  // The tables the user leads, the only ones they may export; while they choose among several, those ticked.
  const led = tables.filter((table) => memberships.some((item) => item.tableId === table.id && item.userId === user.id && item.role === "mj"));
  const [ticked, setTicked] = useState<ReadonlySet<string> | null>(null);

  function tick(id: string) {
    setTicked((current) => {
      const next = new Set(current ?? []);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** One file for each table, in the order of the list; a table that fails does not stop the others. */
  async function exportTables(ids: ReadonlySet<string>) {
    setMessage(null);
    setLoading(true);
    const saved: string[] = [];
    const failed: string[] = [];
    try {
      const [{ tableExportFile }, { saveFile }] = await Promise.all([import("./tableExport"), import("./exportData")]);
      for (const table of led.filter((item) => ids.has(item.id))) {
        try {
          const file = await tableExportFile(await adapter.exportTable(table.id));
          saveFile(file);
          saved.push(file.name);
        } catch (caught) {
          failed.push(`« ${table.name} » : ${reason(caught, "export impossible.")}`);
        }
      }
    } catch (caught) {
      failed.push(reason(caught, "Export impossible."));
    } finally {
      setLoading(false);
    }
    if (failed.length) {
      setMessage({ text: `Export impossible pour ${failed.join(" ; ")}${saved.length ? ` (envoyé : ${quoted(saved)})` : ""}`, failed: true });
      return;
    }
    setTicked(null);
    setMessage({
      text: saved.length === 1 ? `Fichier « ${saved[0]} » envoyé dans vos téléchargements.` : `Fichiers envoyés dans vos téléchargements : ${quoted(saved)}.`,
      failed: false,
    });
  }

  async function download(format: ExportFormat) {
    setMessage(null);
    setLoading(true);
    try {
      const { accountExport, exportFile, saveFile } = await import("./exportData");
      const file = exportFile(format, await accountExport({ user, tables, memberships, settings: currentUserSettings(), characters }));
      saveFile(file);
      setMessage({ text: `Fichier « ${file.name} » envoyé dans vos téléchargements.`, failed: false });
    } catch (caught) {
      setMessage({ text: reason(caught, "Export impossible."), failed: true });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="password-panel panel" aria-labelledby="export-title">
      <h2 id="export-title">Exporter mes données</h2>
      <p className="hint">
        Votre compte, vos tables, vos réglages, vos Pokémon voulus, et vos personnages avec leurs Pokémon, dans un
        fichier.
      </p>
      <div className="export-buttons">
        <button type="button" className="secondary" onClick={() => { void download("json"); }} disabled={loading}>Exporter en JSON</button>
        <button type="button" className="secondary" onClick={() => { void download("xlsx"); }} disabled={loading}>Exporter en .xlsx (Excel)</button>
      </div>
      {led.length > 0 && (
        <div className="export-tables">
          <p className="hint">Les tables que vous menez, chacune dans un fichier .xlsx rangé comme le tableur des protagonistes.</p>
          {ticked === null ? (
            <button
              type="button"
              className="secondary"
              disabled={loading}
              onClick={() => { if (led.length === 1) void exportTables(new Set([led[0].id])); else setTicked(new Set(led.map((table) => table.id))); }}
            >
              Exporter mes tables
            </button>
          ) : (
            <fieldset className="export-table-choice">
              <legend>Tables à exporter</legend>
              {led.map((table) => (
                <label key={table.id} className="checkbox">
                  <input type="checkbox" checked={ticked.has(table.id)} onChange={() => tick(table.id)} />
                  {table.name}
                </label>
              ))}
              <div className="export-buttons">
                <button type="button" className="primary" disabled={loading || ticked.size === 0} onClick={() => { void exportTables(ticked); }}>Exporter</button>
                <button type="button" className="secondary" disabled={loading} onClick={() => setTicked(null)}>Annuler</button>
              </div>
            </fieldset>
          )}
        </div>
      )}
      {message && <p className={message.failed ? "error" : "success"} role={message.failed ? "alert" : "status"}>{message.text}</p>}
    </section>
  );
}

/**
 * What becomes of the tables of a user who deletes their account, as the database decides it: one they created
 * goes to another of its game masters; without one it stays to its players, without a game master; one where
 * they are alone is deleted.
 */
function fateOfTables(userId: string, tables: Table[], memberships: TableMembership[]) {
  const fate = { inherited: [] as string[], masterless: [] as string[], deleted: [] as string[] };
  for (const table of tables) {
    const others = memberships.filter((item) => item.tableId === table.id && item.userId !== userId);
    if (table.ownerId === userId) {
      (others.some((item) => item.role === "mj") ? fate.inherited : others.length ? fate.masterless : fate.deleted).push(table.name);
    } else if (table.ownerId === null && !others.length) {
      fate.deleted.push(table.name);
    }
  }
  return fate;
}

const quoted = (names: string[]) => names.map((name) => `« ${name} »`).join(", ");

/**
 * The user deletes their account, with its settings and its place in the tables (decisions of 25/12/2026). A
 * confirmation is all it takes, the password is not asked again: nothing brings the account back.
 */
export function DeleteAccountPanel({ adapter, user, tables, memberships, onDeleted }: {
  adapter: Pick<GameAdapter, "deleteAccount">;
  user: AppUser;
  tables: Table[];
  memberships: TableMembership[];
  onDeleted: () => void;
}) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const fate = fateOfTables(user.id, tables, memberships);

  async function remove() {
    setError("");
    if (!window.confirm(`Supprimer pour de bon le compte « ${user.pseudonyme} » ? Rien ne permettra de le retrouver.`)) return;
    setLoading(true);
    try {
      await adapter.deleteAccount();
    } catch (caught) {
      setError(reason(caught, "Suppression impossible."));
      setLoading(false);
      return;
    }
    onDeleted();
  }

  return (
    <section className="password-panel panel" aria-labelledby="delete-account-title">
      <h2 id="delete-account-title">Supprimer mon compte</h2>
      <p className="hint">
        Votre compte, vos réglages, vos Pokémon voulus et votre place dans les tables seront supprimés pour de bon.
        Vos propositions et vos commentaires restent : ils sont anonymes. Pensez à exporter vos données avant.
      </p>
      {(fate.inherited.length > 0 || fate.masterless.length > 0 || fate.deleted.length > 0) && (
        <ul className="hint" aria-label="Ce que deviennent vos tables">
          {fate.inherited.length > 0 && <li>{quoted(fate.inherited)} : un autre de ses meneurs en deviendra le créateur.</li>}
          {fate.masterless.length > 0 && <li>{quoted(fate.masterless)} : restera à ses joueurs, sans meneur et figée, jusqu'à ce qu'un meneur du site la reprenne.</li>}
          {fate.deleted.length > 0 && <li>{quoted(fate.deleted)} : sera supprimée, puisque vous y êtes seul.</li>}
        </ul>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="danger-button" type="button" onClick={() => { void remove(); }} disabled={loading}>Supprimer mon compte</button>
    </section>
  );
}

/**
 * For a game master of the site (of one table at least): the tables whose creator deleted their account, frozen
 * since then, each with a button to take it over (decisions of 25/12/2026).
 */
export function MasterlessTables({ tables, onTakeOver }: { tables: MasterlessTable[]; onTakeOver: (table: MasterlessTable) => void }) {
  if (!tables.length) return null;
  return (
    <article className="panel masterless" aria-labelledby="masterless-title">
      <h2 id="masterless-title">Parties sans meneur</h2>
      <p className="hint">
        Leur créateur a supprimé son compte : elles sont figées jusqu'à ce qu'un meneur les reprenne. Qui reprend une
        partie en devient le créateur et le meneur ; ses joueurs y restent.
      </p>
      <ul>
        {tables.map((table) => (
          <li key={table.id}>
            <span>
              <strong>{table.name}</strong>
              <small>{table.members.length ? `Joueurs : ${table.members.join(", ")}` : "Aucun joueur"}</small>
            </span>
            <button type="button" className="secondary" aria-label={`Reprendre ${table.name}`} onClick={() => onTakeOver(table)}>Reprendre</button>
          </li>
        ))}
      </ul>
    </article>
  );
}

/**
 * For a game master: the accounts that clicked « Mot de passe oublié » and that they may help, each with a field
 * to write it a temporary password: the members of their tables, and the accounts that have no game master in
 * their tables, which any game master of the site may help (decision of 25/12/2026) and which are marked, as the
 * game master may not know them. The password is typed in clear, as the game master reads it out to the member,
 * and never goes into the journal (`data-secret`).
 */
export function PasswordResetRequests({ adapter, requests, onDone }: {
  adapter: Pick<GameAdapter, "setTemporaryPassword">;
  requests: PasswordResetRequest[];
  onDone: () => void;
}) {
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent, request: PasswordResetRequest) {
    event.preventDefault();
    setMessage(null);
    setLoading(true);
    try {
      await adapter.setTemporaryPassword(request.userId, passwords[request.userId] ?? "");
      setPasswords(({ [request.userId]: _written, ...others }) => others);
      setMessage({ text: `Mot de passe temporaire enregistré pour ${request.displayName}. Donnez-le-lui : il devra en choisir un autre en se connectant.`, failed: false });
      onDone();
    } catch (caught) {
      setMessage({ text: reason(caught, "Enregistrement impossible."), failed: true });
    } finally {
      setLoading(false);
    }
  }

  if (!requests.length && !message) return null;
  return (
    <section className="reset-requests panel" aria-labelledby="reset-requests-title">
      <h2 id="reset-requests-title">Mots de passe oubliés</h2>
      {requests.length > 0 && (
        <>
          <p className="hint">Écrivez un mot de passe temporaire, puis donnez-le au joueur : il devra en choisir un autre en se connectant. Une demande compte une semaine.</p>
          {requests.some((request) => request.withoutMaster) && (
            <p className="hint">
              « Sans meneur » : ce compte n'est dans aucune table menée par quelqu'un d'autre, donc n'importe quel meneur du
              site peut le dépanner. Assurez-vous que la demande vient bien de lui avant de lui donner un mot de passe.
            </p>
          )}
          <ul>
            {requests.map((request) => (
              <li key={request.userId}>
                <form onSubmit={(event) => { void submit(event, request); }}>
                  <label htmlFor={`temporary-${request.userId}`}>
                    {request.displayName} <small>(demande du {formatDate(request.requestedAt)}{request.withoutMaster && ", sans meneur"})</small>
                  </label>
                  <input
                    id={`temporary-${request.userId}`}
                    data-secret=""
                    value={passwords[request.userId] ?? ""}
                    onChange={(event) => setPasswords((current) => ({ ...current, [request.userId]: event.target.value }))}
                    placeholder="Mot de passe temporaire"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <button className="primary" type="submit" disabled={loading} aria-label={`Enregistrer le mot de passe temporaire ${ofName(request.displayName)}`}>Enregistrer</button>
                </form>
              </li>
            ))}
          </ul>
        </>
      )}
      {message && <p className={message.failed ? "error" : "success"} role="status">{message.text}</p>}
    </section>
  );
}

/**
 * Anyone may click « Mot de passe oublié » for any pseudonym: the user who is signed in is told, and cancels the
 * request when it is not theirs (decision of 25/12/2026). `anyMaster`: no one else is a game master of a table
 * of the user, so any game master of the site may write the temporary password.
 */
export function PasswordResetWarning({ requestedAt, anyMaster, onCancel }: {
  requestedAt: string;
  anyMaster: boolean;
  onCancel: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function cancel() {
    setError("");
    setLoading(true);
    try {
      await onCancel();
    } catch (caught) {
      setError(reason(caught, "Annulation impossible."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="account-notice panel" role="status" aria-label="Mot de passe oublié signalé">
      <p>
        Un mot de passe oublié a été signalé pour votre compte le {formatDate(requestedAt)}. Si ce n'est pas vous, annulez
        la demande : sinon, pendant une semaine, {anyMaster
          ? "n'importe quel meneur du site peut vous écrire un mot de passe temporaire, car vous n'êtes dans aucune table menée par quelqu'un d'autre."
          : "un meneur d'une de vos tables peut vous écrire un mot de passe temporaire."}
      </p>
      <button type="button" className="secondary" onClick={() => { void cancel(); }} disabled={loading}>Annuler la demande</button>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
