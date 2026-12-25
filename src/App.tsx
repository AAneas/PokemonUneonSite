import { FormEvent, lazy, Suspense, useEffect, useState } from "react";
import { LocalAdapter } from "./data/localAdapter";
import { SupabaseAdapter } from "./data/supabaseAdapter";
import { startArtworkDirections } from "./artworkDirections";
import { SiteControls } from "./components/SiteControls";
import type { GameAdapter } from "./data/gameAdapter";
import { log, useLogsOpen, withLogging } from "./logger";
import LogsScreen from "./LogsScreen";
import type { Table, TableMembership } from "./types";
import { endUserSession, startUserSession } from "./userData";

const PokedexScreen = lazy(() => import("./PokedexScreen"));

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
    saveArtworkDirection: "Enregistrement du sens d'une illustration",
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
    try {
      if (pseudonymeExists) await adapter.signIn(pseudonyme.trim(), password);
      else await adapter.signUp(pseudonyme.trim(), password);
      onConnected();
    } catch (caught) {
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
  const [showPokedex, setShowPokedex] = useState(false);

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
  if (showPokedex) {
    return (
      <Suspense fallback={<main className="loading">Chargement du Pokédex…</main>}>
        {/* The memberships hold every member of the user's tables: only their own role counts. */}
        <PokedexScreen
          onBack={() => setShowPokedex(false)}
          isMaster={memberships.some((membership) => membership.userId === user.id && membership.role === "mj")}
        />
      </Suspense>
    );
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div>
          <p className="eyebrow">Pokémon Uneon</p>
          <h1>Mes tables</h1>
        </div>
        <div className="profile">
          <span className="avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
          <strong>{user.displayName}</strong>
          <SiteControls />
          <button type="button" onClick={() => setShowPokedex(true)}>Pokédex</button>
          <a className="profile-link" href={`${import.meta.env.BASE_URL}peche-minijeu.html`}>Pêche</a>
          <button type="button" onClick={() => setPasswordOpen((open) => !open)}>Modifier le mot de passe</button>
          <button type="button" onClick={signOut}>Déconnexion</button>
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
                const masters = tableMembers.filter((item) => item.role === "mj").map((item) => item.displayName ?? "Joueur inconnu");
                const players = tableMembers.filter((item) => item.role === "joueur").map((item) => item.displayName ?? "Joueur inconnu");
                return (
                  <button
                    type="button"
                    className="table-card"
                    key={table.id}
                    onClick={() => { void copyInviteCode(table.inviteCode); }}
                    aria-label={`Copier le code d'invitation de ${table.name}`}
                  >
                    <span className="table-icon">⌂</span>
                    <span className="table-card-details">
                      <strong>{table.name}</strong>
                      <small>{membership?.role === "mj" ? "Meneur" : "Joueur"} · {table.inviteCode}</small>
                    </span>
                    <span className="table-members">
                      <b>Meneurs :</b>
                      <small>{masters.length ? masters.join(", ") : "Aucun"}</small>
                    </span>
                    <span className="table-members">
                      <b>Joueurs :</b>
                      <small>{players.length ? players.join(", ") : "Aucun"}</small>
                    </span>
                  </button>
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
    </main>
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
