import { FormEvent, lazy, Suspense, useEffect, useState } from "react";
import { LocalAdapter } from "./data/localAdapter";
import { SupabaseAdapter } from "./data/supabaseAdapter";
import { startArtworkDirections } from "./artworkDirections";
import { LegalFooter } from "./components/LegalFooter";
import { PHOBIA_CATEGORIES } from "./data/phobias";
import { JournalButton, SiteControls, SuggestionsButton } from "./components/SiteControls";
import type { GameAdapter } from "./data/gameAdapter";
import { log, setLogUser, useLogsOpen, withLogging } from "./logger";
import LogsScreen from "./LogsScreen";
import { closeSuggestions, setSuggestionProposer, useSuggestionsOpen } from "./suggestionsDialog";
import type { Table, TableMembership } from "./types";
import { endUserSession, startUserSession } from "./userData";

const PokedexScreen = lazy(() => import("./PokedexScreen"));
const CombatScreen = lazy(() => import("./CombatScreen"));
const SuggestionsScreen = lazy(() => import("./SuggestionsScreen"));

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
// Each of these calls is written in the journal, with its failure if any (never its parameters: passwords).
const adapter: GameAdapter = withLogging<GameAdapter>(
  supabaseUrl && supabaseKey ? new SupabaseAdapter(supabaseUrl, supabaseKey) : new LocalAdapter(),
  {
    signIn: "Connexion",
    signUp: "Création du compte",
    signOut: "Déconnexion",
    changePassword: "Changement de mot de passe",
    createTable: "Création d'une table",
    joinTable: "Arrivée dans une table",
    setCapstickObtained: "Bouton « 🌀 Capstick obtenu »",
    promoteToMaster: "Passage d'un joueur meneur",
    demoteToPlayer: "Retour d'un meneur en joueur",
    removeMember: "Retrait d'un membre d'une table",
    leaveTable: "Départ d'une table",
    renameTable: "Changement du nom d'une table",
    deleteTable: "Suppression d'une table",
    regenerateInviteCode: "Nouveau code d'invitation",
    saveArtworkDirection: "Enregistrement du sens d'une illustration",
    addSuggestion: "Envoi d'une proposition",
    answerSuggestion: "Réponse à une proposition",
    addSuggestionComment: "Commentaire d'une proposition",
    reactToSuggestion: "Réaction à une proposition",
    deleteSuggestion: "Suppression d'une proposition",
  },
);

function AuthScreen({ onConnected }: { onConnected: () => void }) {
  const [pseudonyme, setPseudonyme] = useState("");
  const [password, setPassword] = useState("");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [pseudonymeExists, setPseudonymeExists] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!pseudonyme.trim()) {
      setSuggestions([]);
      return;
    }
    adapter.findPseudonymes(pseudonyme).then((names) => {
      if (active) {
        const normalized = pseudonyme.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        const exactMatch = names.some((name) =>
          name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === normalized
        );
        setPseudonymeExists(exactMatch);
        setSuggestions(exactMatch ? [] : names);
      }
    });
    return () => { active = false; };
  }, [pseudonyme]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    // The journal says who signs in, or who tried to.
    setLogUser(pseudonyme.trim());
    try {
      if (pseudonymeExists) await adapter.signIn(pseudonyme.trim(), password);
      else await adapter.signUp(pseudonyme.trim(), password);
      onConnected();
    } catch (caught) {
      setLogUser(null);
      setError(caught instanceof Error ? caught.message : "Connexion impossible.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="corner-controls"><SiteControls className="secondary" /></div>
      <section className="auth-card" aria-labelledby="auth-title">
        <img className="auth-mark" src="https://drive.google.com/thumbnail?id=1xcDd6hYDELBio1vXQ87slOP8QMU5EAhv&sz=w200" alt="Logo Pokémon Uneon" />
        <p className="eyebrow">Jeu de rôle</p>
        <h1 id="auth-title">Pokémon Uneon</h1>
        <p className="subtitle">Prépare tes équipes, rejoins une table et poursuis l'aventure.</p>

        <form onSubmit={submit}>
          <label htmlFor="pseudonyme">Pseudonyme</label>
          <input
            id="pseudonyme"
            value={pseudonyme}
            onChange={(event) => setPseudonyme(event.target.value)}
            autoComplete="username"
            required
            maxLength={32}
          />
          {suggestions.length > 0 && (
            <div className="suggestions" aria-label="Pseudonymes existants">
              {suggestions.map((name) => (
                <button type="button" key={name} onClick={() => setPseudonyme(name)}>{name}</button>
              ))}
            </div>
          )}

          <label htmlFor="password">Mot de passe</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={pseudonymeExists ? "current-password" : "new-password"}
            minLength={pseudonymeExists ? 1 : 8}
            required
          />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary" type="submit" disabled={loading}>
            {loading ? "Chargement…" : pseudonymeExists ? "Se connecter" : "Créer un compte"}
          </button>
        </form>
      </section>
      <LegalFooter />
    </main>
  );
}

function TableScreen({ onSignOut }: { onSignOut: () => void }) {
  const [user, setUser] = useState<Awaited<ReturnType<GameAdapter["currentUser"]>>>(null);
  const [tables, setTables] = useState<Table[]>([]);
  const [memberships, setMemberships] = useState<TableMembership[]>([]);
  const [tableName, setTableName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  // The table whose phobias are shown to its game master, if any.
  const [phobiasOf, setPhobiasOf] = useState<string | null>(null);
  // The page shown instead of the tables, if any.
  const [page, setPage] = useState<"tables" | "pokedex" | "combat">("tables");
  // The "Boîte à propositions" opens over whatever page is shown.
  const suggestionsOpen = useSuggestionsOpen();
  // Once signed in, the site may send proposals for the user (another phobia to create).
  useEffect(() => {
    if (!user) return;
    setSuggestionProposer((text) => adapter.addSuggestion(text));
    return () => setSuggestionProposer(null);
  }, [user]);

  async function refresh(currentUser = user) {
    if (!currentUser) return;
    const result = await adapter.listTables(currentUser.id);
    setTables(result.tables);
    setMemberships(result.memberships);
  }

  useEffect(() => {
    let active = true;
    adapter.currentUser().then(async (currentUser) => {
      if (!active) return;
      setUser(currentUser);
      setLogUser(currentUser?.displayName ?? null);
      if (currentUser) {
        // The colour, theme and captured Pokémon of this account.
        void startUserSession(adapter, currentUser.id);
        // The artworks that game masters turned round in the Pokédex.
        void startArtworkDirections(adapter);
        await refresh(currentUser);
      }
    });
    return adapter.subscribe(() => { refresh().catch(() => undefined); });
  }, []);

  async function createTable(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setError("");
    setLoading(true);
    try {
      await adapter.createTable(user.id, tableName);
      setTableName("");
      await refresh(user);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Création impossible.");
    } finally {
      setLoading(false);
    }
  }

  async function joinTable(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    setError("");
    setLoading(true);
    try {
      await adapter.joinTable(user.id, inviteCode);
      setInviteCode("");
      await refresh(user);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Impossible de rejoindre la table.");
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    await adapter.signOut();
    setLogUser(null);
    endUserSession();
    onSignOut();
  }

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setPasswordMessage("");
    setLoading(true);
    try {
      await adapter.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage("Mot de passe modifié.");
    } catch (caught) {
      setPasswordMessage(caught instanceof Error ? caught.message : "Modification impossible.");
    } finally {
      setLoading(false);
    }
  }

  async function setCapstick(table: Table, obtained: boolean) {
    setError("");
    try {
      await adapter.setCapstickObtained(table.id, obtained);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Modification impossible.");
    }
  }

  async function promote(table: Table, member: TableMembership) {
    if (!window.confirm(`Faire passer ${member.displayName ?? "ce joueur"} meneur de « ${table.name} » ? Il gardera tout ce qu'il a comme joueur.`)) return;
    setError("");
    try {
      await adapter.promoteToMaster(table.id, member.userId);
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Impossible de faire passer ce joueur meneur.");
    }
  }

  /** Runs a change of a table, asking first when `question` is given, then shows the tables again. */
  async function tableAction(action: () => Promise<unknown>, failure: string, question?: string) {
    if (question && !window.confirm(question)) return;
    setError("");
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : failure);
    }
  }

  function demote(table: Table, member: TableMembership) {
    void tableAction(() => adapter.demoteToPlayer(table.id, member.userId), "Impossible de faire repasser ce meneur joueur.",
      `Faire repasser ${member.displayName ?? "ce meneur"} joueur de « ${table.name} » ?`);
  }

  function removeMember(table: Table, member: TableMembership) {
    void tableAction(() => adapter.removeMember(table.id, member.userId), "Impossible de retirer ce membre.",
      `Retirer ${member.displayName ?? "ce membre"} de « ${table.name} » ?`);
  }

  function leave(table: Table) {
    void tableAction(() => adapter.leaveTable(table.id), "Impossible de quitter la table.", `Quitter « ${table.name} » ?`);
  }

  function remove(table: Table) {
    void tableAction(() => adapter.deleteTable(table.id), "Suppression impossible.",
      `Supprimer « ${table.name} » pour tous ses membres ? Cette action est définitive.`);
  }

  function rename(table: Table) {
    const name = window.prompt(`Nouveau nom de « ${table.name} »`, table.name);
    if (name === null || name.trim() === table.name) return;
    void tableAction(() => adapter.renameTable(table.id, name), "Changement de nom impossible.");
  }

  function newInviteCode(table: Table) {
    void tableAction(() => adapter.regenerateInviteCode(table.id), "Impossible de changer le code d'invitation.",
      `Donner un nouveau code d'invitation à « ${table.name} » ? L'ancien ne marchera plus.`);
  }

  async function copyInviteCode(inviteCode: string) {
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopyMessage("Code copié");
      window.setTimeout(() => setCopyMessage(""), 1800);
    } catch {
      setError("Impossible de copier le code d'invitation. Vérifiez les permissions du presse-papiers.");
    }
  }

  if (!user) return null;
  const suggestionsWindow = suggestionsOpen && (
    <Suspense fallback={null}>
      <SuggestionsScreen adapter={adapter} isMaster={memberships.some((membership) => membership.userId === user.id && membership.role === "mj")} onClose={closeSuggestions} />
    </Suspense>
  );
  // The memberships hold every member of the user's tables: only their own role counts.
  const isMaster = memberships.some((membership) => membership.userId === user.id && membership.role === "mj");
  // The Capstick: every game master; a player once a game master of one of their tables ticked « 🌀 ».
  const capstickOpen = isMaster || tables.some((table) => table.capstickObtained);
  if (page === "pokedex") {
    return (
      <>
        <Suspense fallback={<main className="loading">Chargement du Pokédex…</main>}>
          <PokedexScreen onBack={() => setPage("tables")} isMaster={isMaster} />
        </Suspense>
        {suggestionsWindow}
      </>
    );
  }

  // The fight to try the rules: game masters only, as it shows the statistics of every Pokémon.
  if (page === "combat" && isMaster) {
    return (
      <>
        <Suspense fallback={<main className="loading">Chargement du combat…</main>}>
          <CombatScreen onBack={() => setPage("tables")} />
        </Suspense>
        {suggestionsWindow}
      </>
    );
  }

  return (
    <>
    <main className="dashboard">
      <header className="topbar">
        <div>
          <p className="eyebrow">Pokémon Uneon</p>
          <h1>Mes tables</h1>
        </div>
        <div className="profile">
          <span className="avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
          <strong>{user.displayName}</strong>
          {/* Emoji buttons: their name is in the tooltip, and read out by screen readers. */}
          <SiteControls journal={false} />
          <button type="button" aria-label="Pokédex" title="Pokédex" onClick={() => setPage("pokedex")}>📕</button>
          {isMaster && <button type="button" aria-label="Combat (essai)" title="Combat (essai des règles, meneurs)" onClick={() => setPage("combat")}>⚔️</button>}
          <a className="profile-link" aria-label="Pêche" title="Pêche" href={`${import.meta.env.BASE_URL}peche-minijeu.html`}>🎣</a>
          {capstickOpen && <a className="profile-link" aria-label="Capstick" title="Capstick" href={`${import.meta.env.BASE_URL}capture-styler-autonome.html`}>🌀</a>}
          <JournalButton />
          <SuggestionsButton />
          <button type="button" aria-label="Modifier le mot de passe" title="Modifier le mot de passe" aria-expanded={passwordOpen} onClick={() => setPasswordOpen((open) => !open)}>🔐</button>
          <button type="button" aria-label="Déconnexion" title="Déconnexion" onClick={signOut}>⏻</button>
        </div>
      </header>

      {passwordOpen && (
        <section className="password-panel panel" aria-labelledby="password-title">
          <h2 id="password-title">Modifier mon mot de passe</h2>
          <form onSubmit={changePassword}>
            <label htmlFor="current-password">Mot de passe actuel</label>
            <input id="current-password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" />
            <label htmlFor="new-password">Nouveau mot de passe</label>
            <input id="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required minLength={8} autoComplete="new-password" />
            <button className="primary" type="submit" disabled={loading}>Modifier</button>
            {passwordMessage && <p className={passwordMessage.includes("modifié") ? "success" : "error"} role="status">{passwordMessage}</p>}
          </form>
        </section>
      )}

      <section className="table-grid">
        <article className="panel">
          <h2>Tables auxquelles je participe</h2>
          {tables.length === 0 ? (
            <p className="empty">Aucune table pour le moment.</p>
          ) : (
            <div className="table-list">
              {tables.map((table) => {
                // The memberships of every member of the table are listed: the role shown is the one of the user.
                const membership = memberships.find((item) => item.tableId === table.id && item.userId === user.id);
                const tableMembers = memberships.filter((item) => item.tableId === table.id);
                const masters = tableMembers.filter((item) => item.role === "mj");
                const players = tableMembers.filter((item) => item.role === "joueur");
                const mastersHere = membership?.role === "mj";
                const owns = table.ownerId === user.id;
                const name = (member: TableMembership) => member.displayName ?? "Joueur inconnu";
                const phobias = table.phobias ?? [];
                return (
                  <div className="table-card" key={table.id}>
                    <button
                      type="button"
                      className="table-card-copy"
                      onClick={() => { void copyInviteCode(table.inviteCode); }}
                      aria-label={`Copier le code d'invitation de ${table.name}`}
                    >
                      <span className="table-icon">⌂</span>
                      <span className="table-card-details">
                        <strong>{table.name}</strong>
                        <small>{mastersHere ? "Meneur" : "Joueur"} · {table.inviteCode}</small>
                      </span>
                    </button>
                    <span className="table-members">
                      <b>Meneurs :</b>
                      {/* A game master of the table makes another one a player again with a click; never its creator. */}
                      <small>
                        {masters.length === 0 ? "Aucun" : masters.map((master, index) => (
                          <span key={master.userId}>
                            {index > 0 && ", "}
                            {mastersHere && master.userId !== table.ownerId ? (
                              <button type="button" className="member-promote" title="Faire repasser joueur" onClick={() => demote(table, master)}>
                                {name(master)}
                              </button>
                            ) : name(master)}
                          </span>
                        ))}
                      </small>
                    </span>
                    <span className="table-members">
                      <b>Joueurs :</b>
                      {/* A game master of the table makes a player a game master with a click. */}
                      <small>
                        {players.length === 0 ? "Aucun" : mastersHere
                          ? players.map((player, index) => (
                            <span key={player.userId}>
                              {index > 0 && ", "}
                              <button
                                type="button"
                                className="member-promote"
                                title="Faire passer meneur"
                                onClick={() => { void promote(table, player); }}
                              >
                                {name(player)}
                              </button>
                              <button
                                type="button"
                                className="member-remove"
                                aria-label={`Retirer ${name(player)}`}
                                title={`Retirer ${name(player)} de la table`}
                                onClick={() => removeMember(table, player)}
                              >
                                ✕
                              </button>
                            </span>
                          ))
                          : players.map(name).join(", ")}
                      </small>
                    </span>
                    {/* Two rows: the phobias and the Capstick, then renaming, the invitation code and leaving. */}
                    <span className="table-actions">
                    <span className="table-actions-row">
                    {/* The phobias of the table, for its game masters, when one of its members ticked some. */}
                    {mastersHere && phobias.length > 0 && (
                      <span className="table-phobias">
                        <button
                          type="button"
                          className="table-action"
                          aria-label={`Phobies de la table (${table.name})`}
                          title="Phobies de la table"
                          aria-expanded={phobiasOf === table.id}
                          onClick={() => setPhobiasOf((current) => current === table.id ? null : table.id)}
                        >
                          🫣
                        </button>
                        {phobiasOf === table.id && (
                          <span className="table-phobias-list" role="list" aria-label={`Phobies de ${table.name}`}>
                            {phobias.map((key) => (
                              <span role="listitem" key={key}>{PHOBIA_CATEGORIES.find((category) => category.key === key)?.label ?? key}</span>
                            ))}
                          </span>
                        )}
                      </span>
                    )}
                    {/* Grey until a game master of the table presses it: its players then get the Capstick. */}
                    {mastersHere && (
                      <button
                        type="button"
                        className="capstick-toggle"
                        aria-pressed={table.capstickObtained}
                        aria-label={`Capstick obtenu (${table.name})`}
                        title={table.capstickObtained ? "Capstick obtenu (cliquer pour annuler)" : "Capstick obtenu ?"}
                        onClick={() => { void setCapstick(table, !table.capstickObtained); }}
                      >
                        🌀
                      </button>
                    )}
                    </span>
                    <span className="table-actions-row">
                    {mastersHere && (
                      <>
                        <button type="button" className="table-action" aria-label={`Renommer ${table.name}`} title="Renommer la table" onClick={() => rename(table)}>✏️</button>
                        <button type="button" className="table-action" aria-label={`Nouveau code d'invitation (${table.name})`} title="Nouveau code d'invitation" onClick={() => newInviteCode(table)}>🔄</button>
                      </>
                    )}
                    {owns
                      ? <button type="button" className="table-action" aria-label={`Supprimer ${table.name}`} title="Supprimer la table" onClick={() => remove(table)}>🗑️</button>
                      : <button type="button" className="table-action" aria-label={`Quitter ${table.name}`} title="Quitter la table" onClick={() => leave(table)}>🚪</button>}
                    </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <aside className="side-actions">
          <article className="panel">
            <h2>Créer une table</h2>
            <form onSubmit={createTable}>
              <label htmlFor="table-name">Nom de la campagne</label>
              <input id="table-name" value={tableName} onChange={(event) => setTableName(event.target.value)} required maxLength={60} />
              <button className="primary" type="submit" disabled={loading}>Créer</button>
            </form>
          </article>

          <article className="panel">
            <h2>Rejoindre une table</h2>
            <form onSubmit={joinTable}>
              <label htmlFor="invite-code">Code d'invitation</label>
              <div className="invite-input-wrapper">
                <input
                  id="invite-code"
                  value={inviteCode}
                  onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
                  required
                  maxLength={8}
                />
                <button
                  type="button"
                  className="paste-btn"
                  title="Coller et rejoindre"
                  aria-label="Coller et rejoindre"
                  onClick={async () => {
                    try {
                      const text = await navigator.clipboard.readText();
                      const cleaned = text.trim().toUpperCase().slice(0, 8);
                      setInviteCode(cleaned);
                      // Submit the form after paste (same as clicking Rejoindre)
                      const form = document.getElementById('invite-code')?.closest('form');
                      if (form) form.requestSubmit();
                    } catch {
                      setError("Impossible de lire le presse-papiers.");
                    }
                  }}
                >
                  📝
                </button>
              </div>
              <button className="secondary" type="submit" disabled={loading}>Rejoindre</button>
            </form>
          </article>
        </aside>
      </section>
      {error && <p className="error dashboard-error" role="alert">{error}</p>}
      {copyMessage && <div className="copy-toast" role="status" aria-live="polite">{copyMessage}</div>}
      <LegalFooter />
    </main>
    {suggestionsWindow}
    </>
  );
}

export default function App() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const logsOpen = useLogsOpen();

  useEffect(() => {
    adapter.currentUser().then((user) => setConnected(Boolean(user)));
  }, []);
  useEffect(() => {
    if (connected !== null) log("info", connected ? "Écran : mes tables" : "Écran : connexion");
  }, [connected]);

  return (
    <>
      {logsOpen && <LogsScreen />}
      {/* The page under the journal stays as it was: it is only hidden. */}
      <div style={{ display: logsOpen ? "none" : "contents" }}>
        {connected === null
          ? <main className="loading">Chargement…</main>
          : connected
            ? <TableScreen onSignOut={() => setConnected(false)} />
            : <AuthScreen onConnected={() => setConnected(true)} />}
      </div>
    </>
  );
}
