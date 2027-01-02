import { FormEvent, lazy, type ReactNode, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DeleteAccountPanel, ExportPanel, MasterlessTables, PasswordResetRequests, PasswordResetWarning, PseudonymePanel, TemporaryPasswordScreen,
} from "./AccountScreens";
import { LocalAdapter } from "./data/localAdapter";
import { httpRpc, isMissingFunction } from "./data/rpc";
import { seasonLetter } from "./data/seasonForms";
import { SupabaseAdapter } from "./data/supabaseAdapter";
import { startArtworkDirections } from "./artworkDirections";
import { CharacterIntro, CharacterLabel, TableCharacterChooser, type CharacterView } from "./characters/CharacterPrompts";
import { LegalFooter } from "./components/LegalFooter";
import { tablePhobiaLabels } from "./data/phobias";
import { JournalButton, SiteControls, SuggestionsButton } from "./components/SiteControls";
import { PokedexLink } from "./components/Zoomable";
import type { GameAdapter } from "./data/gameAdapter";
import { useButtonLabels } from "./buttonLabels";
import { charactersEmoji, DEFAULT_SCENARIO, SCENARIOS } from "./domain/character";
import { ofName } from "./domain/words";
import { forgetLogUser, log, setLogUser, useLogsOpen, withLogging } from "./logger";
import LogsScreen from "./LogsScreen";
import { startSpeciesChanges } from "./speciesChanges";
import { setSpeciesEditor, setSpeciesProposer, setSuggestionProposer } from "./suggestionsDialog";
// The "Boîte à propositions" opens over whatever page is shown.
import SuggestionsLayer from "./suggestions/SuggestionsLayer";
import type { AppUser, Character, FightLaunch, MasterlessTable, PasswordResetRequest, PseudonymeLookup, Scenario, Table, TableMembership } from "./types";
import { TableEventToasts, useTableEvents } from "./tableEvents";
import { endUserSession, startUserSession } from "./userData";
import logo from "./assets/logo.png";

const PokedexScreen = lazy(() => import("./PokedexScreen"));
const CombatScreen = lazy(() => import("./CombatScreen"));
const CharactersScreen = lazy(() => import("./characters/CharactersScreen"));
const RestorePointsDialog = lazy(() => import("./RestorePoints"));

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
// With the address and the public key of a Supabase project, the site saves in its database; without them, in
// the browser. Each of these calls is written in the journal, with its failure if any (never its parameters:
// passwords).
const adapter: GameAdapter = withLogging<GameAdapter>(
  supabaseUrl && supabaseKey ? new SupabaseAdapter(httpRpc(supabaseUrl, supabaseKey)) : new LocalAdapter(),
  {
    signIn: "Connexion",
    signUp: "Création du compte",
    signOut: "Déconnexion",
    changePassword: "Changement de mot de passe",
    changePseudonyme: "Changement de pseudonyme",
    deleteAccount: "Suppression du compte",
    requestPasswordReset: "Signalement d'un mot de passe oublié",
    cancelPasswordReset: "Annulation d'un mot de passe oublié",
    setTemporaryPassword: "Mot de passe temporaire pour un membre",
    createTable: "Création d'une table",
    joinTable: "Arrivée dans une table",
    setCapstickObtained: "Bouton « 🌀 Capstick obtenu »",
    promoteToMaster: "Passage d'un joueur meneur",
    demoteToPlayer: "Retour d'un meneur en joueur",
    removeMember: "Retrait d'un membre d'une table",
    renameMember: "Changement du pseudonyme d'un joueur",
    leaveTable: "Départ d'une table",
    takeOverTable: "Reprise d'une partie sans meneur",
    renameTable: "Changement du nom d'une table",
    deleteTable: "Suppression d'une table",
    regenerateInviteCode: "Nouveau code d'invitation",
    saveArtworkDirection: "Enregistrement du sens d'une illustration",
    addSuggestion: "Envoi d'une proposition",
    answerSuggestion: "Réponse à une proposition",
    addSuggestionComment: "Commentaire d'une proposition",
    reactToSuggestion: "Réaction à une proposition",
    deleteSuggestion: "Suppression d'une proposition",
    setTableScenario: "Choix du scénario d'une table",
    setTableClock: "Changement de l'heure d'une table",
    setTableDayStart: "Heure où change le jour de jeu d'une table",
    exportTable: "Export d'une table vers le tableur",
    restoreTable: "Retour d'une table à un point de restauration",
    proposeSpeciesChange: "Proposition d'une modification d'espèce",
    applySpeciesChange: "Application d'une modification d'espèce à tout le site",
    createCharacter: "Début de la création d'un personnage",
    completeCharacter: "Fin de la création d'un personnage",
    refuseShiny: "Refus d'un chromatique",
    deleteCharacter: "Suppression d'un personnage",
    setCharacterTable: "Changement des tables d'un personnage",
    setActiveCharacter: "Choix du personnage actif d'une table",
    updateCharacter: "Modification d'une fiche par un meneur",
    updatePokemon: "Modification d'un Pokémon d'une équipe",
    addTrainerTitle: "Ajout d'un titre de dresseur",
    uploadIllustration: "Envoi d'une illustration",
    shareIllustration: "Ajout d'une illustration aux illustrations proposées",
    reportIllustration: "Signalement d'une illustration",
    hideIllustration: "Masquage d'une illustration",
    startBattles: "Début d'un combat",
    saveBattle: "Enregistrement d'un combat",
    closeBattle: "Arrêt du partage d'un combat",
    loadBattle: "Reprise d'un combat",
    chooseInBattle: "Choix dans un combat",
    saveSceneNote: "Enregistrement d'une note de scène",
    deleteSceneNote: "Suppression d'une note de scène",
    orderSceneNotes: "Rangement des notes de scène",
    importSceneNotes: "Import de notes de scène",
    tellSceneNote: "Envoi d'un texte de scène dans le journal",
    setTableWeather: "Changement de la météo d'une table",
    setZoneVisited: "Zone visitée, ou non, par une table",
    searchGrass: "Fouille des hautes herbes",
    approachPokemon: "Approche d'un Pokémon visible",
    scanFighter: "Scan d'un Pokémon en combat",
    scanPokemon: "Scan d'un Pokémon visible",
    saveZoneMap: "Enregistrement de la carte d'une zone",
  },
);

/** For a game master, when the database does not know the characters yet (DOCUMENT_CODAGE.md, §14). */
const CHARACTERS_MISSING = "Mise à jour de la base à faire : les personnages ne sont pas encore disponibles (migration 0007).";

/** One lookup of the pseudonym typed every 300 ms at most (DOCUMENT_CODAGE.md, S22). */
const LOOKUP_PERIOD = 300;
const NO_LOOKUP: PseudonymeLookup & { query: string } = { query: "", exact: null, suggestions: [] };
const SESSION_ENDED = "Votre session a pris fin : reconnectez-vous.";
const ACCOUNT_DELETED = "Votre compte a été supprimé.";

/**
 * The pseudonym this browser last saw for the account signed in here. The pseudonym is what the user types to
 * sign in: when it changes elsewhere (a game master of one of their tables renamed them, or they did it on
 * another device), the site tells them.
 */
const KNOWN_PSEUDONYME_KEY = "pokemon-uneon:known-pseudonyme";

function readKnownPseudonyme(): { id: string; pseudonyme: string } | null {
  try {
    const value = JSON.parse(localStorage.getItem(KNOWN_PSEUDONYME_KEY) ?? "null") as { id?: unknown; pseudonyme?: unknown } | null;
    return value && typeof value.id === "string" && typeof value.pseudonyme === "string"
      ? { id: value.id, pseudonyme: value.pseudonyme }
      : null;
  } catch {
    return null;
  }
}

function writeKnownPseudonyme(user: AppUser | null): void {
  try {
    if (user) localStorage.setItem(KNOWN_PSEUDONYME_KEY, JSON.stringify({ id: user.id, pseudonyme: user.pseudonyme }));
    else localStorage.removeItem(KNOWN_PSEUDONYME_KEY);
  } catch {
    // Private browsing: nothing to compare with later.
  }
}

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

function AuthScreen({ notice, onConnected }: {
  /** Why the user is back on this page, when they did not sign out themselves. */
  notice?: string;
  /** `password` is what was typed: when it is a temporary one, the next screen does not ask for it again. */
  onConnected: (user: AppUser, password: string) => void;
}) {
  const [pseudonyme, setPseudonyme] = useState("");
  const [password, setPassword] = useState("");
  // What the accounts say about a pseudonym, and the pseudonym that was looked up.
  const [lookup, setLookup] = useState(NO_LOOKUP);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const lastLookup = useRef(0);
  const typed = pseudonyme.trim();
  // Until the lookup of what is typed comes back, the page keeps what it showed: the button is checked again
  // when it is pressed.
  const known = lookup.query === typed ? lookup : null;
  const pseudonymeExists = Boolean(lookup.exact);

  useEffect(() => {
    if (!typed) {
      setLookup(NO_LOOKUP);
      return;
    }
    let active = true;
    // At once when nothing was looked up lately, otherwise once the 300 ms are over, for the latest text only.
    const timer = window.setTimeout(() => {
      lastLookup.current = Date.now();
      adapter.findPseudonymes(typed).then(
        (found) => { if (active) setLookup({ query: typed, ...found }); },
        (caught: unknown) => { if (active) setError(reason(caught, "Recherche du pseudonyme impossible.")); },
      );
    }, Math.max(0, lastLookup.current + LOOKUP_PERIOD - Date.now()));
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [typed]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    // The journal says who signs in, or who tried to.
    setLogUser(typed);
    try {
      // The button may be pressed before the lookup came back: a password manager fills both fields at once.
      const found = known ?? await adapter.findPseudonymes(typed);
      const user = found.exact ? await adapter.signIn(typed, password) : await adapter.signUp(typed, password);
      onConnected(user, password);
    } catch (caught) {
      setLogUser(null);
      setError(reason(caught, "Connexion impossible."));
    } finally {
      setLoading(false);
    }
  }

  /**
   * « Mot de passe oublié »: a game master of one of the tables of the account can then write a temporary one,
   * or any game master of the site when the account has none in its tables (decision of 25/12/2026).
   */
  async function forgotPassword() {
    setError("");
    setMessage("");
    if (!typed) {
      setError("Écrivez d'abord votre pseudonyme.");
      return;
    }
    setLoading(true);
    try {
      const found = known ?? await adapter.findPseudonymes(typed);
      if (!found.exact) {
        setError("Aucun compte ne porte ce pseudonyme.");
        return;
      }
      await adapter.requestPasswordReset(typed);
      setMessage("Demande enregistrée. Un meneur d'une de vos tables peut maintenant vous écrire un mot de passe temporaire, que vous changerez en vous connectant : demandez-le-lui dans la semaine. Si vous n'êtes dans aucune table menée par quelqu'un d'autre, n'importe quel meneur du site peut le faire.");
    } catch (caught) {
      setError(reason(caught, "Demande impossible."));
    } finally {
      setLoading(false);
    }
  }

  /** A suggestion is the pseudonym of an account: no need to look it up. */
  function choose(name: string) {
    setLookup({ query: name, exact: name, suggestions: [] });
    setPseudonyme(name);
  }

  return (
    <main className="auth-page">
      <div className="corner-controls"><SiteControls className="secondary" /></div>
      <section className="auth-card" aria-labelledby="auth-title">
        <img className="auth-mark" src={logo} alt="Logo Pokémon Uneon" />
        <p className="eyebrow">Jeu de rôle</p>
        <h1 id="auth-title">Pokémon Uneon</h1>
        <p className="subtitle">Prépare tes équipes, rejoins une table et poursuis l'aventure.</p>

        <form onSubmit={submit}>
          {notice && <p className="notice" role="status">{notice}</p>}
          <label htmlFor="pseudonyme">Pseudonyme</label>
          <input
            id="pseudonyme"
            value={pseudonyme}
            onChange={(event) => setPseudonyme(event.target.value)}
            autoComplete="username"
            required
          />
          {lookup.suggestions.length > 0 && (
            <div className="suggestions" aria-label="Pseudonymes existants">
              {lookup.suggestions.map((name) => (
                <button type="button" key={name} onClick={() => choose(name)}>{name}</button>
              ))}
            </div>
          )}

          {/* No rule for a password: it may even be empty (decision of 25/12/2026). */}
          <label htmlFor="password">Mot de passe</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={pseudonymeExists ? "current-password" : "new-password"}
          />
          {/* Only for a pseudonym that is already an account's (decision of the author, 25/12/2026). */}
          {Boolean(typed) && pseudonymeExists && (
            <button type="button" className="link-button forgot-link" onClick={() => { void forgotPassword(); }} disabled={loading}>
              Mot de passe oublié
            </button>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          {message && <p className="success" role="status">{message}</p>}
          <button className="primary" type="submit" disabled={loading}>
            {loading ? "Chargement…" : pseudonymeExists ? "Se connecter" : "Créer un compte"}
          </button>
        </form>
      </section>
      <LegalFooter />
    </main>
  );
}

/** « Mon compte »: a window over the page; a click outside it, or Escape, closes it. */
function AccountDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  return (
    <div className="account-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title">
        <header className="account-dialog-header">
          <h2 id="account-dialog-title">Mon compte</h2>
          <button type="button" className="secondary" aria-label="Fermer" title="Fermer" onClick={onClose}>✕</button>
        </header>
        <div className="account-panels">{children}</div>
      </div>
    </div>
  );
}

function TableScreen({ user, onUser, onSignOut, onSessionEnd, onAccountDeleted }: {
  user: AppUser;
  /** The account is no longer as the page knew it: another pseudonym, a forgotten password signalled or cancelled. */
  onUser: (user: AppUser) => void;
  onSignOut: () => void;
  /** The session ended without the user signing out. */
  onSessionEnd: () => void;
  /** The user deleted their account. */
  onAccountDeleted: () => void;
}) {
  const [tables, setTables] = useState<Table[]>([]);
  const [memberships, setMemberships] = useState<TableMembership[]>([]);
  // False until the tables were read once: the page then comes with them, not empty first.
  const [loaded, setLoaded] = useState(false);
  // For a game master: the forgotten passwords that they may give back (members of their tables, accounts without a game master).
  const [resetRequests, setResetRequests] = useState<PasswordResetRequest[]>([]);
  // For a game master: the tables that a deleted account left without one, to take over.
  const [masterless, setMasterless] = useState<MasterlessTable[]>([]);
  const [tableName, setTableName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // « Mon compte », a window over the page: the password, the pseudonym, the export of the data, the deletion of the account.
  const [accountOpen, setAccountOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [copyMessage, setCopyMessage] = useState("");
  // The table whose restore points are shown to its game master, if any.
  const [restoreFor, setRestoreFor] = useState<string | null>(null);
  // The pseudonym the account had before it was changed elsewhere, until the user has read the notice.
  const [renamedFrom, setRenamedFrom] = useState<string | null>(null);
  // The table whose phobias are shown to its game master, if any.
  const [phobiasOf, setPhobiasOf] = useState<string | null>(null);
  // A click elsewhere, or the Escape key, closes their list (demand of 30/12/2026).
  useEffect(() => {
    if (!phobiasOf) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element | null)?.closest?.(".table-phobias")) setPhobiasOf(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [phobiasOf]);
  // The page shown instead of the tables, if any.
  // The fight a game master started from the encounter of a table.
  const [launch, setLaunch] = useState<FightLaunch | undefined>(undefined);
  const [page, setPage] = useState<"tables" | "pokedex" | "combat" | "characters">("tables");
  // The Pokédex opened from a character sheet (on the sheet of a Pokémon, questionnaire 111) or from the page of a table,
  // on the Pokédex of a character (migration 0011), and back to the characters.
  const [pokedexAt, setPokedexAt] = useState<{ pokemonId: string | null; characterId: string | null; zone?: string; from: "characters" } | null>(null);
  // The characters of the account (DOCUMENT_CODAGE.md, §14), and the page of them to show.
  const [characters, setCharacters] = useState<Character[]>([]);
  const [characterView, setCharacterView] = useState<CharacterView>({ kind: "list" });
  // True when the database does not have the functions of the characters yet: the rest of the site works without them.
  const [charactersMissing, setCharactersMissing] = useState(false);
  const missingRef = useRef(false);
  /** The season whose forms were asked for (see `readCharacters`). */
  const seasonRef = useRef<string | null>(null);
  // The table whose character is to choose (on joining it, or from its card), if any.
  const [chooserFor, setChooserFor] = useState<string | null>(null);
  const [characterBusy, setCharacterBusy] = useState(false);
  // The journal of the tables, read again every few seconds: what the others do is announced on every page.
  const journal = useTableEvents(adapter, user.id, tables,
    (tableId) => memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj"),
    loaded && !charactersMissing);
  // A game master may have healed or raised a character of the user: read them again.
  useEffect(() => {
    if (journal.version > 0) void readCharacters().catch(() => undefined);
  }, [journal.version]); // eslint-disable-line react-hooks/exhaustive-deps
  // Its hour, its zone, the time proposed to its game masters: a table changed.
  useEffect(() => {
    if (journal.tablesVersion > 0) void readTables().catch(() => undefined);
  }, [journal.tablesVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once signed in, the site may send proposals for the user (another phobia to create).
  useEffect(() => {
    setSuggestionProposer((text) => adapter.addSuggestion(text));
    // A game master proposes a change of a species from the sheet of the Pokédex, or makes it for the tables they lead.
    setSpeciesProposer((pokemonId, changes, text) => adapter.proposeSpeciesChange(pokemonId, changes, text));
    setSpeciesEditor({
      save: (pokemonId, changes) => adapter.setMasterSpeciesChange(pokemonId, changes),
      loadMine: () => adapter.loadMySpeciesChanges(),
    });
    return () => {
      setSuggestionProposer(null);
      setSpeciesProposer(null);
      setSpeciesEditor(null);
    };
  }, [user.id]);

  /** Counts the readings of the tables: one begun before another does not take its place. */
  const tablesRead = useRef(0);
  async function readTables() {
    tablesRead.current += 1;
    const turn = tablesRead.current;
    const result = await adapter.listTables(user.id);
    if (turn === tablesRead.current) {
      setTables(result.tables);
      setMemberships(result.memberships);
    }
    return result;
  }

  /** Reads the tables again, and the account: it may have been renamed, or asked for a password, elsewhere. */
  async function refresh() {
    const [result, account] = await Promise.all([readTables(), adapter.currentUser()]);
    if (!account) {
      onSessionEnd();
      return;
    }
    onUser(account);
    // Only a game master has passwords to give back, and tables without a game master to take over.
    const masters = result.memberships.some((membership) => membership.userId === account.id && membership.role === "mj");
    const [[requests, orphans]] = await Promise.all([
      masters
        ? Promise.all([adapter.listPasswordResetRequests(), adapter.listMasterlessTables()])
        : Promise.resolve<[PasswordResetRequest[], MasterlessTable[]]>([[], []]),
      readCharacters(),
    ]);
    setResetRequests(requests);
    setMasterless(orphans);
  }

  /** Reads the characters of the account, unless the database has none to give (migration 0007 not applied). */
  async function readCharacters() {
    if (missingRef.current) return;
    try {
      // Once when the site opens, and again if the season changes while it stays open: Larveyette, Couverdure and
      // Manternel take the form of the season (demand of 28/12/2026). The characters are read whatever happens.
      if (seasonRef.current !== seasonLetter()) {
        seasonRef.current = seasonLetter();
        await adapter.applySeason().catch(() => undefined);
      }
      setCharacters(await adapter.listCharacters());
    } catch (caught) {
      if (!isMissingFunction(caught)) throw caught;
      missingRef.current = true;
      setCharactersMissing(true);
    }
  }

  /** Begins a character (or an NPC), maybe for a table: a creation begun is taken up again. */
  async function startCharacter(npc: boolean, tableId: string | null) {
    setError("");
    setCharacterBusy(true);
    try {
      // One creation at a time: a creation begun is taken up again.
      if (!characters.some((character) => character.draft)) await adapter.createCharacter({ npc, tableId });
      await readCharacters();
      setChooserFor(null);
      setCharacterView({ kind: "wizard" });
      setPage("characters");
    } catch (caught) {
      setError(reason(caught, "Création impossible."));
    } finally {
      setCharacterBusy(false);
    }
  }

  /** One of the user's characters plays at a table from now on. */
  async function pickCharacter(tableId: string, character: Character) {
    setError("");
    setCharacterBusy(true);
    try {
      await adapter.setCharacterTable(character.id, tableId, true);
      setChooserFor(null);
      await readCharacters();
    } catch (caught) {
      setError(reason(caught, "Choix du personnage impossible."));
    } finally {
      setCharacterBusy(false);
    }
  }

  function openCharacters(view: CharacterView) {
    setCharacterView(view);
    setPage("characters");
  }

  // The journal says who does what, under the pseudonym they have now.
  useEffect(() => {
    setLogUser(user.displayName, user.id);
  }, [user.displayName, user.id]);

  useEffect(() => {
    const known = readKnownPseudonyme();
    if (known?.id === user.id && known.pseudonyme !== user.pseudonyme) setRenamedFrom(known.pseudonyme);
    writeKnownPseudonyme(user);
  }, [user.id, user.pseudonyme]);

  useEffect(() => {
    // The colour, theme and wanted Pokémon of this account; the page waits for them, as they say whether the
    // invitation to make a first character was answered.
    const settings = startUserSession(adapter, user.id);
    // The artworks that game masters turned round in the Pokédex.
    void startArtworkDirections(adapter);
    // What game masters changed in the species, for the whole site.
    void startSpeciesChanges(adapter);
    Promise.all([refresh(), settings])
      .catch((caught: unknown) => setError(reason(caught, "Lecture des tables impossible.")))
      .finally(() => setLoaded(true));
    // The adapter says when to read again: a change in another tab, or every ten seconds with the database. The changes
    // of species too: one applied, or made by a game master of a table of the user, shows within seconds.
    return adapter.subscribe(() => {
      refresh().catch(() => undefined);
      void startSpeciesChanges(adapter);
    });
  }, [user.id]);

  async function createTable(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await adapter.createTable(user.id, tableName);
      setTableName("");
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Création impossible.");
    } finally {
      setLoading(false);
    }
  }

  async function joinTable(event: FormEvent) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const joined = await adapter.joinTable(user.id, inviteCode);
      setInviteCode("");
      await refresh();
      // Which character plays there (decision of 25/12/2026): one of the user's, or a new one.
      if (!missingRef.current) setChooserFor(joined.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Impossible de rejoindre la table.");
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    await adapter.signOut();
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
      // A forgotten password signalled for the account no longer counts.
      refresh().catch(() => undefined);
    } catch (caught) {
      setPasswordMessage(caught instanceof Error ? caught.message : "Modification impossible.");
    } finally {
      setLoading(false);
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

  /** Moderation: a game master gives another pseudonym to a player of the table, who signs in with it from then on. */
  function renameMember(table: Table, member: TableMembership) {
    const current = member.displayName ?? "";
    const pseudonyme = window.prompt(`Nouveau pseudonyme ${ofName(current || "ce joueur")} (c'est lui qu'il écrira pour se connecter)`, current);
    if (pseudonyme === null || pseudonyme.trim() === current) return;
    void tableAction(() => adapter.renameMember(table.id, member.userId, pseudonyme), "Changement de pseudonyme impossible.");
  }

  async function cancelPasswordReset() {
    await adapter.cancelPasswordReset();
    await refresh();
  }

  /** A game master of the site becomes the creator of a table left without one; its players stay. */
  function takeOver(table: MasterlessTable) {
    void tableAction(() => adapter.takeOverTable(table.id), "Reprise impossible.",
      `Reprendre « ${table.name} » ? Vous en deviendrez le créateur et le meneur ; ses joueurs y restent.`);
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

  /** The scenario of a table sets the level of the first Pokémon of the characters made for it. */
  function changeScenario(table: Table, scenario: Scenario) {
    void tableAction(() => adapter.setTableScenario(table.id, scenario), "Changement de scénario impossible.");
  }

  function newInviteCode(table: Table) {
    void tableAction(() => adapter.regenerateInviteCode(table.id), "Impossible de changer le code d'invitation.",
      `Donner un nouveau code d'invitation à « ${table.name} » ? L'ancien ne marchera plus.`);
  }

  /** A few words shown for a moment at the bottom of the page. */
  function toast(message: string) {
    setCopyMessage(message);
    window.setTimeout(() => setCopyMessage((current) => (current === message ? "" : current)), 1800);
  }

  async function copyInviteCode(inviteCode: string) {
    try {
      await navigator.clipboard.writeText(inviteCode);
      toast("Code copié");
    } catch {
      setError("Impossible de copier le code d'invitation. Vérifiez les permissions du presse-papiers.");
    }
  }

  // The Pokémon « possédés » of the Pokédex (red Poké Ball): those of the characters of the account, outside a table
  // (questionnaire 73), but its NPCs.
  const ownedForms = useMemo(
    () => new Set(characters.filter((character) => !character.draft && !character.npc).flatMap((character) => character.pokemon.map((pokemon) => pokemon.formId))),
    [characters],
  );
  // Each of them has a Pokédex of its own (migration 0011, questionnaire 72): the Pokédex lets choose whose it shows.
  const pokedexCharacters = useMemo(
    () => characters.filter((character) => !character.draft && !character.npc).map((character) => ({ id: character.id, name: character.sheet.name })),
    [characters],
  );

  if (!loaded) return <main className="loading">Chargement…</main>;
  const eventToasts = <TableEventToasts toasts={journal.toasts} onDismiss={journal.dismiss} />;
  // The box, its draft and its mode of inspection (questionnaire 130): the names a block must not show without asking.
  const suggestionsWindow = (
    <SuggestionsLayer
      adapter={adapter}
      userId={user.id}
      names={[user.pseudonyme, user.displayName, ...characters.map((character) => character.sheet.name)]}
      isMaster={memberships.some((membership) => membership.userId === user.id && membership.role === "mj")}
    />
  );
  // The memberships hold every member of the user's tables: only their own role counts.
  const isMaster = memberships.some((membership) => membership.userId === user.id && membership.role === "mj");
  // A user with tables who plays at none of them is not offered a character.
  const ownMemberships = memberships.filter((membership) => membership.userId === user.id);
  const onlyMaster = ownMemberships.length > 0 && ownMemberships.every((membership) => membership.role === "mj");
  // The Capstick: every game master; a player once one of their characters has it (questionnaire 68).
  const capstickOpen = isMaster || characters.some((character) => character.capstick === true);
  /**
   * From a character sheet: the Pokédex, on the sheet of one of its Pokémon (questionnaire 111); from the page of a
   * table, on the Pokédex of the active character of the user there (migration 0011), or on the Pokémon of a zone.
   */
  const openPokedexAt = (pokemonId: string | null, characterId: string | null = null, zone?: string) => {
    setPokedexAt({ pokemonId, characterId, zone, from: "characters" });
    setPage("pokedex");
  };
  const charactersPage = (view: CharacterView, back: boolean) => (
    <PokedexLink.Provider value={openPokedexAt}>
      <Suspense fallback={<main className="loading">Chargement des personnages…</main>}>
        <CharactersScreen
          adapter={adapter}
          user={user}
          tables={tables}
          memberships={memberships}
          characters={characters}
          view={view}
          onView={openCharacters}
          onChanged={readCharacters}
          onTablesChanged={refresh}
          journalVersion={journal.version}
          onFight={(fight) => { setLaunch(fight); setPage("combat"); }}
          onBack={back ? () => setPage("tables") : undefined}
          onSignOut={() => { void signOut(); }}
        />
      </Suspense>
      {suggestionsWindow}
      {eventToasts}
    </PokedexLink.Provider>
  );
  // A creation begun blocks nothing: a notice recalls it (questionnaire 62, 26/12/2026).
  const draft = characters.find((character) => character.draft);
  if (page === "characters" && !charactersMissing) return charactersPage(characterView, true);
  const chooserTable = chooserFor ? tables.find((table) => table.id === chooserFor) : undefined;
  const restoreTable = restoreFor ? tables.find((table) => table.id === restoreFor) : undefined;

  if (page === "pokedex") {
    return (
      <>
        <Suspense fallback={<main className="loading">Chargement du Pokédex…</main>}>
          <PokedexScreen
            key={`${pokedexAt?.pokemonId ?? ""}:${pokedexAt?.characterId ?? ""}:${pokedexAt?.zone ?? ""}`}
            onBack={() => { setPage(pokedexAt?.from ?? "tables"); setPokedexAt(null); }}
            backLabel={pokedexAt ? (characterView.kind === "table" ? "Retour à la table" : "Retour à la fiche") : undefined}
            isMaster={isMaster}
            postGame={tables.some((table) => table.discoveries?.includes("apres-jeu"))}
            owned={ownedForms}
            initialPokemonId={pokedexAt?.pokemonId ?? undefined}
            initialZone={pokedexAt?.zone}
            adapter={adapter}
            characters={pokedexCharacters}
            initialCharacterId={pokedexAt?.characterId ?? null}
          />
        </Suspense>
        {suggestionsWindow}
      {eventToasts}
      </>
    );
  }

  // The fight to try the rules: game masters only, as it shows the statistics of every Pokémon.
  if (page === "combat" && isMaster) {
    return (
      <>
        <Suspense fallback={<main className="loading">Chargement du combat…</main>}>
          <CombatScreen onBack={() => setPage(launch ? "characters" : "tables")} adapter={adapter} user={user} tables={tables} memberships={memberships} launch={launch} onTablesChanged={refresh} />
        </Suspense>
        {suggestionsWindow}
      {eventToasts}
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
          {/* The circle of the initial opens « Mon compte » (decision of the author, 27/12/2026). */}
          <button type="button" className="avatar" aria-label="Mon compte" title="Mon compte" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}>
            {user.displayName.slice(0, 1).toUpperCase()}
          </button>
          <strong>{user.displayName}</strong>
          {/* Emoji buttons: their name is in the tooltip, and read out by screen readers. */}
          <SiteControls journal={false} />
          <button type="button" aria-label="Pokédex" title="Pokédex" onClick={() => setPage("pokedex")}>📕</button>
          {!charactersMissing && <button type="button" aria-label="Mes personnages" title="Mes personnages" onClick={() => openCharacters({ kind: "list" })}>{charactersEmoji(characters)}</button>}
          {isMaster && <button type="button" aria-label="Combat (essai)" title="Combat (essai des règles, meneurs)" onClick={() => { setLaunch(undefined); setPage("combat"); }}>⚔️</button>}
          <a className="profile-link" aria-label="Pêche" title="Pêche" href={`${import.meta.env.BASE_URL}peche-minijeu.html`}>🎣</a>
          {capstickOpen && <a className="profile-link" aria-label="Capstick" title="Capstick" href={`${import.meta.env.BASE_URL}capture-styler-autonome.html`}>🌀</a>}
          {/* The journal on the right of the « Boîte à propositions » (decision of the author, 25/12/2026). */}
          <SuggestionsButton />
          <JournalButton />
          <button type="button" aria-label="Déconnexion" title="Déconnexion" onClick={signOut}>⏻</button>
        </div>
      </header>

      {user.passwordResetRequestedAt && (
        <PasswordResetWarning
          requestedAt={user.passwordResetRequestedAt}
          // The memberships hold every member of the user's tables: is someone else a game master of one of them?
          anyMaster={!memberships.some((membership) => membership.userId !== user.id && membership.role === "mj")}
          onCancel={cancelPasswordReset}
        />
      )}
      {renamedFrom && (
        <section className="account-notice panel" role="status" aria-label="Pseudonyme changé">
          <p>
            Votre pseudonyme a changé : vous vous appelez maintenant « {user.pseudonyme} » (avant : « {renamedFrom} »).
            C'est ce nom qu'il faut écrire pour vous connecter.
          </p>
          <button type="button" className="secondary" onClick={() => setRenamedFrom(null)}>Compris</button>
        </section>
      )}
      {!charactersMissing && characters.length === 0 && !onlyMaster && (
        <CharacterIntro busy={characterBusy} onCreate={() => { void startCharacter(false, null); }} />
      )}
      {draft && (
        <section className="account-notice panel" role="status" aria-label="Création en cours">
          <p>{draft.npc ? "Votre PNJ" : "Votre personnage"} n'est pas terminé.</p>
          <button type="button" className="secondary" onClick={() => openCharacters({ kind: "wizard" })}>Reprendre la création</button>
        </section>
      )}
      {charactersMissing && isMaster && <p className="account-notice panel" role="status">{CHARACTERS_MISSING}</p>}
      {accountOpen && (
        <AccountDialog onClose={() => setAccountOpen(false)}>
          <section className="password-panel panel" aria-labelledby="password-title">
            <h2 id="password-title">Modifier mon mot de passe</h2>
            {/* No rule for a password: either may be empty (decision of 25/12/2026). */}
            <form onSubmit={changePassword}>
              <label htmlFor="current-password">Mot de passe actuel</label>
              <input id="current-password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
              <label htmlFor="new-password">Nouveau mot de passe</label>
              <input id="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
              <button className="primary" type="submit" disabled={loading}>Modifier le mot de passe</button>
              {passwordMessage && <p className={passwordMessage.includes("modifié") ? "success" : "error"} role="status">{passwordMessage}</p>}
            </form>
          </section>
          <PseudonymePanel
            adapter={adapter}
            user={user}
            onChanged={(changed) => {
              // Changed here: nothing to tell the user about it later.
              writeKnownPseudonyme(changed);
              onUser(changed);
              refresh().catch(() => undefined);
            }}
          />
          <ExportPanel adapter={adapter} user={user} tables={tables} memberships={memberships} characters={characters} />
          <DeleteAccountPanel adapter={adapter} user={user} tables={tables} memberships={memberships} onDeleted={onAccountDeleted} />
        </AccountDialog>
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
                // Its creator deleted their account: nothing changes in it until a game master takes it over.
                const frozen = table.ownerId === null;
                const name = (member: TableMembership) => member.displayName ?? "Joueur inconnu";
                const phobias = table.phobias ?? [];
                // The user's characters at this table: the active one first.
                const playing = characters.filter((character) => !character.draft && character.tableIds.includes(table.id))
                  .sort((a, b) => Number(b.activeIn.includes(table.id)) - Number(a.activeIn.includes(table.id)));
                return (
                  <div className="table-card" key={table.id}>
                    {frozen ? (
                      // No code to copy: nobody joins a table without a game master.
                      <span className="table-card-copy table-card-frozen">
                        <span className="table-icon">⌂</span>
                        <span className="table-card-details">
                          <strong>{table.name}</strong>
                          <small>Partie sans meneur</small>
                        </span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="table-card-copy"
                        onClick={() => { void copyInviteCode(table.inviteCode); }}
                        aria-label={`Copier le code d'invitation ${ofName(table.name)}`}
                      >
                        <span className="table-icon">⌂</span>
                        <span className="table-card-details">
                          <strong>{table.name}</strong>
                          <small>{mastersHere ? "Meneur" : "Joueur"} · {table.inviteCode}</small>
                        </span>
                      </button>
                    )}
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
                                aria-label={`Renommer le joueur ${name(player)}`}
                                title={`Renommer ${name(player)} (pseudonyme inapproprié)`}
                                onClick={() => renameMember(table, player)}
                              >
                                ✎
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
                    {!charactersMissing && (
                      <span className="table-members">
                        <b>{playing.length > 1 ? "Personnages :" : "Personnage :"}</b>
                        <small>
                          {playing.length === 0 ? "Aucun" : playing.map((character, index) => (
                            <span key={character.id}>
                              {index > 0 && ", "}
                              <button
                                type="button"
                                className="member-promote"
                                title="Voir la fiche"
                                onClick={() => openCharacters({ kind: "sheet", characterId: character.id, tableId: table.id })}
                              >
                                <CharacterLabel character={character} />
                              </button>
                              {character.activeIn.includes(table.id) && playing.length > 1 && " (actif)"}
                            </span>
                          ))}
                          {!frozen && (
                            <button type="button" className="link-button table-character-choose" onClick={() => setChooserFor(table.id)}>
                              {playing.length === 0 ? "Choisir" : "Ajouter"}
                            </button>
                          )}
                        </small>
                      </span>
                    )}
                    {!charactersMissing && mastersHere && !frozen && (
                      <span className="table-members">
                        <b>Scénario :</b>
                        <small>
                          {/* Short names in the card; the level of the first Pokémon in the tooltip. */}
                          <select
                            className="table-scenario"
                            aria-label={`Scénario ${ofName(table.name)}`}
                            title={SCENARIOS.find((scenario) => scenario.value === (table.scenario ?? DEFAULT_SCENARIO))?.label}
                            value={table.scenario ?? DEFAULT_SCENARIO}
                            onChange={(event) => changeScenario(table, event.target.value as Scenario)}
                          >
                            {SCENARIOS.map((scenario) => <option key={scenario.value} value={scenario.value}>{scenario.label.replace(/ \(.*\)$/, "")}</option>)}
                          </select>
                        </small>
                      </span>
                    )}
                    {/* Two rows of three: renaming, the characters and the phobias, then the invitation code, the restore points and leaving. */}
                    <span className="table-actions">
                    <span className="table-actions-row">
                    {mastersHere && <button type="button" className="table-action" aria-label={`Renommer ${table.name}`} title="Renommer la table" onClick={() => rename(table)}>✏️</button>}
                    {!charactersMissing && (
                      <button
                        type="button"
                        className="table-action"
                        aria-label={`Personnages de la table (${table.name})`}
                        title="Personnages de la table"
                        onClick={() => openCharacters({ kind: "table", tableId: table.id })}
                      >
                        👥
                      </button>
                    )}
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
                          <span className="table-phobias-list" role="list" aria-label={`Phobies ${ofName(table.name)}`}>
                            {tablePhobiaLabels(phobias).map((label) => <span role="listitem" key={label}>{label}</span>)}
                          </span>
                        )}
                      </span>
                    )}
                    </span>
                    <span className="table-actions-row">
                    {mastersHere && (
                      <>
                        <button type="button" className="table-action" aria-label={`Nouveau code d'invitation (${table.name})`} title="Nouveau code d'invitation" onClick={() => newInviteCode(table)}>🔄</button>
                        <button type="button" className="table-action" aria-label={`Points de restauration (${table.name})`} title="Points de restauration" onClick={() => setRestoreFor(table.id)}>⏪</button>
                      </>
                    )}
                    {owns
                      ? <button type="button" className="table-action" aria-label={`Supprimer ${table.name}`} title="Supprimer la table" onClick={() => remove(table)}>🗑️</button>
                      : <button type="button" className="table-action" aria-label={`Quitter ${table.name}`} title="Quitter la table" onClick={() => leave(table)}>🚪</button>}
                    </span>
                    </span>
                    {frozen && (
                      <p className="hint table-frozen">
                        Son créateur a supprimé son compte : cette table est figée jusqu'à ce qu'un meneur la reprenne. Vous pouvez la quitter.
                      </p>
                    )}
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

          <MasterlessTables tables={masterless} onTakeOver={takeOver} />
        </aside>
      </section>
      {/* At the bottom of the page (decision of the author, 25/12/2026). */}
      <PasswordResetRequests adapter={adapter} requests={resetRequests} onDone={() => { refresh().catch(() => undefined); }} />
      {error && <p className="error dashboard-error" role="alert">{error}</p>}
      {copyMessage && <div className="copy-toast" role="status" aria-live="polite">{copyMessage}</div>}
      <LegalFooter />
    </main>
    {chooserTable && (
      <TableCharacterChooser
        table={chooserTable}
        characters={characters}
        mastered={memberships.some((item) => item.tableId === chooserTable.id && item.userId === user.id && item.role === "mj")}
        busy={characterBusy}
        onPick={(character) => { void pickCharacter(chooserTable.id, character); }}
        onCreate={() => { void startCharacter(false, chooserTable.id); }}
        onClose={() => setChooserFor(null)}
      />
    )}
    {restoreTable && (
      <Suspense fallback={null}>
        <RestorePointsDialog
          adapter={adapter}
          table={restoreTable}
          onClose={() => setRestoreFor(null)}
          onRestored={() => { refresh().catch(() => undefined); }}
        />
      </Suspense>
    )}
    {suggestionsWindow}
      {eventToasts}
    </>
  );
}

type Session =
  | { status: "loading" }
  /** The database could not be reached, so nothing says whether a session is open. */
  | { status: "unreachable"; message: string }
  | { status: "out"; notice?: string }
  | { status: "in"; user: AppUser };

function sameAccount(a: AppUser, b: AppUser): boolean {
  return a.id === b.id && a.pseudonyme === b.pseudonyme && a.displayName === b.displayName
    && Boolean(a.mustChangePassword) === Boolean(b.mustChangePassword)
    && (a.passwordResetRequestedAt ?? null) === (b.passwordResetRequestedAt ?? null);
}

export default function App() {
  // The buttons in emoji, or written with their name, as the account chose (questionnaire 69).
  useButtonLabels();
  const [session, setSession] = useState<Session>({ status: "loading" });
  const status = useRef(session.status);
  status.current = session.status;
  // The password typed to sign in, when it is a temporary one: the next screen does not ask for it again. Kept
  // in memory only, and dropped as soon as it has been changed.
  const typedPassword = useRef<string | null>(null);
  const logsOpen = useLogsOpen();

  const leave = useCallback((notice?: string) => {
    typedPassword.current = null;
    setLogUser(null);
    endUserSession();
    writeKnownPseudonyme(null);
    setSession({ status: "out", notice });
  }, []);

  /** The same account as before is left untouched: the page is not drawn again for nothing. */
  const setUser = useCallback((user: AppUser) => {
    setSession((current) => current.status === "in" && sameAccount(current.user, user) ? current : { status: "in", user });
  }, []);

  /** Reads the account of the session: when the site opens, and when the adapter says that the session changed. */
  const readSession = useCallback(async (changed: boolean) => {
    try {
      const user = await adapter.currentUser();
      if (user) setUser(user);
      else if (status.current === "in") leave(changed ? SESSION_ENDED : undefined);
      else if (status.current !== "out") setSession({ status: "out" });
    } catch (caught) {
      // Signed in already: the page stays as it is, and what it reads next will say more.
      if (status.current !== "in") setSession({ status: "unreachable", message: reason(caught, "Le serveur ne répond pas.") });
    }
  }, [leave, setUser]);

  useEffect(() => {
    void readSession(false);
    // The session ended elsewhere (expired, closed by a temporary password), or another tab signed in or out.
    return adapter.subscribeSession(() => { void readSession(true); });
  }, [readSession]);

  const user = session.status === "in" ? session.user : null;
  const screen = session.status === "loading" || session.status === "unreachable" ? session.status
    : !user ? "connexion"
      : user.mustChangePassword ? "mot de passe temporaire" : "mes tables";
  useEffect(() => {
    if (screen !== "loading" && screen !== "unreachable") log("info", `Écran : ${screen}`);
  }, [screen]);

  return (
    <>
      {logsOpen && <LogsScreen />}
      {/* The page under the journal stays as it was: it is only hidden. */}
      <div style={{ display: logsOpen ? "none" : "contents" }}>
        {session.status === "loading" && <main className="loading">Chargement…</main>}
        {session.status === "unreachable" && (
          <main className="loading">
            <div className="unreachable">
              <p className="error" role="alert">{session.message}</p>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setSession({ status: "loading" });
                  void readSession(false);
                }}
              >
                Réessayer
              </button>
            </div>
          </main>
        )}
        {session.status === "out" && (
          <AuthScreen
            notice={session.notice}
            onConnected={(connected, password) => {
              typedPassword.current = connected.mustChangePassword ? password : null;
              setUser(connected);
            }}
          />
        )}
        {user && (user.mustChangePassword
          ? (
            <TemporaryPasswordScreen
              adapter={adapter}
              user={user}
              knownPassword={typedPassword.current}
              onChanged={() => {
                typedPassword.current = null;
                setUser({ ...user, mustChangePassword: false, passwordResetRequestedAt: null });
              }}
              onSignOut={() => leave()}
            />
          )
          : (
            // Another account (another tab signed in with it): another page, not the one of the account before.
            <TableScreen
              key={user.id}
              user={user}
              onUser={setUser}
              onSignOut={() => leave()}
              onSessionEnd={() => leave(SESSION_ENDED)}
              onAccountDeleted={() => {
                // What the account did stays in the journal of this browser, without its pseudonym.
                forgetLogUser(user.id, user.pseudonyme);
                leave(ACCOUNT_DELETED);
              }}
            />
          ))}
      </div>
    </>
  );
}
