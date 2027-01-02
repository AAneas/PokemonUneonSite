import { lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ClockBar } from "../clock/ClockBar";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { useFitLevel } from "../components/useFitLevel";
import { orderedBadges } from "../data/badges";
import { itemInfo, sortedBag, useItems, type ItemsData } from "../data/itemsData";
import { PlayerBattle } from "../combat/PlayerBattle";
import { SiteControls } from "../components/SiteControls";
import { PokedexLink } from "../components/Zoomable";
import type { GameAdapter } from "../data/gameAdapter";
import { charactersEmoji, genderOf, pokemonName } from "../domain/character";
import { isMissingFunction } from "../data/rpc";
import type { Opening } from "../domain/map/zoneMap";
import { ofName } from "../domain/words";
import { log } from "../logger";
import type { EncounterGround } from "../map/wild";
import type { PhoneAppId, PhoneServices } from "../phone/apps";
import { ScenePanel } from "../scene/ScenePanel";
import { ShopPanel, type PlaceAsked } from "../shop/ShopPanel";
import { eventText, isShinyRoll } from "../tableEvents";
import type { AppUser, Character, Encounter, FightLaunch, MapPokemon, SharedBattle, Table, TableCharacter, TableEvent, TableEventType, TableMembership } from "../types";
import { CharacterLabel, characterName, type CharacterView } from "./CharacterPrompts";
import { BadgePicture, CharacterSheetView } from "./CharacterSheet";
import { CharacterWizard } from "./CharacterWizard";
import { DISCOVERIES } from "./discoveries";
import { EncounterPanel } from "./EncounterPanel";
import { NpcMenu } from "./NpcMenu";
import { starterOf, starterVariant, usePokemonEntries } from "./pokemonInfo";
import { scannerOf, teamOf } from "./scan";

/** The map of the zone, with its drawings. */
const Terrain = lazy(() => import("../map/Terrain"));
const Phone = lazy(() => import("../phone/Phone"));

/**
 * The pages of the characters (DOCUMENT_CODAGE.md, §14): « Mes personnages », the creation, a sheet, and the
 * characters of a table. Loaded only when one of them is opened: they read the Pokédex.
 */

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

interface Props {
  adapter: GameAdapter;
  user: AppUser;
  tables: Table[];
  memberships: TableMembership[];
  /** The characters of the account, as last read. */
  characters: Character[];
  view: CharacterView;
  onView: (view: CharacterView) => void;
  /** The characters changed: they are to be read again. */
  onChanged: () => Promise<void> | void;
  /** A table was joined: the tables are to be read again. */
  onTablesChanged?: () => Promise<void> | void;
  /** Back to « Mes tables ». */
  onBack?: () => void;
  onSignOut: () => void;
  /** Grows with each new event of the journal of the tables: what is shown is read again. */
  journalVersion?: number;
  /** A game master starts the fight against encounters of a table, on the page of the fights; without one, goes on there with those that go on. */
  onFight?: (launch: FightLaunch) => void;
}

function FirstPokemon({ character }: { character: Character }) {
  // A draft has no Pokémon yet, but its sheet keeps the one chosen (decision of 26/12/2026).
  const chosen = character.draft ? character.sheet.starter : null;
  const first = character.pokemon[0];
  const formId = first?.formId ?? chosen?.pokemonId;
  const entries = usePokemonEntries(formId ? [formId] : []);
  if (!formId) return <span className="empty">Aucun Pokémon</span>;
  const entry = entries.get(formId);
  const species = entry?.nameFr ?? starterOf(formId)?.name ?? formId;
  const sex = first?.sex ?? chosen?.sex ?? null;
  const shiny = first?.shiny ?? chosen?.shiny === true;
  return (
    <span className="first-pokemon">
      {entry && <PokemonArtwork pokemon={entry} variant={starterVariant(entry, sex, shiny)} className="first-pokemon-art" thumbnail={40} />}
      {pokemonName(first?.nickname ?? chosen?.nickname ?? "", species)}{first ? ` · Niv. ${first.level}` : ""}{shiny ? (first ? " ✨" : " 🌟") : ""}
    </span>
  );
}

/** The rare objects first, then in the order of the list of the objects (demand of 27/12/2026). */
function bagLines(lines: ReadonlyArray<{ item: string; quantity: number }>, data: ItemsData | null) {
  const rare = (name: string) => (itemInfo(data, name)?.category === "Objets rares" ? 0 : 1);
  return sortedBag(lines, data).sort((a, b) => rare(a.item) - rare(b.item));
}

/**
 * The bag of a character, which the whole table sees (migration 0011), on one line: « 1 Hyper Ball » for each object;
 * when that does not hold, the emojis (« 2🔴 »); still too long, cut with an ellipsis (demand of 27/12/2026). The
 * tooltip says it all.
 */
function BagLine({ lines }: { lines: ReadonlyArray<{ item: string; quantity: number }> }) {
  const data = useItems();
  const sorted = bagLines(lines, data);
  const full = sorted.map((line) => `${line.quantity} ${line.item}`).join(" · ");
  const short = sorted.map((line) => `${line.quantity}${itemInfo(data, line.item)?.emoji || ` ${line.item}`}`).join(" ");
  const ref = useRef<HTMLSpanElement>(null);
  const level = useFitLevel(ref, 1, full);
  return <span ref={ref} className="character-card-bag" title={full}>🎒 {level === 0 ? full : short}</span>;
}

/** The badges a character won, left of its Pokémon (demand of 27/12/2026). */
function CardBadges({ badges }: { badges: readonly string[] | undefined }) {
  const owned = orderedBadges(badges);
  if (owned.length === 0) return null;
  return (
    <span className="character-card-badges" aria-label={`Badges : ${owned.join(", ")}`} title={owned.join(", ")}>
      {owned.map((badge) => <BadgePicture key={badge} badge={badge} />)}
    </span>
  );
}

function CharacterList({ adapter, user, tables, memberships, characters, onView, onChanged }: Props) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isMaster = memberships.some((item) => item.userId === user.id && item.role === "mj");
  const draft = characters.find((character) => character.draft);
  const leads = (tableId: string) => memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");

  async function act(action: () => Promise<unknown>, failure: string) {
    setError("");
    setBusy(true);
    try {
      await action();
      await onChanged();
    } catch (caught) {
      setError(reason(caught, failure));
    } finally {
      setBusy(false);
    }
  }

  function create(npc: boolean) {
    void act(async () => {
      await adapter.createCharacter({ npc, tableId: null });
      onView({ kind: "wizard" });
    }, "Création impossible.");
  }

  function toggleTable(character: Character, table: Table, inTable: boolean) {
    if (!inTable && !window.confirm(`Retirer ${characterName(character)} de « ${table.name} » ? Il reste dans ses autres tables.`)) return;
    void act(() => adapter.setCharacterTable(character.id, table.id, inTable), "Changement de table impossible.");
  }

  return (
    <section className="panel" aria-labelledby="characters-title">
      <header className="sheet-header">
        <h2 id="characters-title">Mes personnages</h2>
        <div className="sheet-actions">
          {draft
            ? <button type="button" className="primary" onClick={() => onView({ kind: "wizard" })}>Reprendre la création</button>
            : <button type="button" className="primary" disabled={busy} onClick={() => create(false)}>Créer un personnage</button>}
          {isMaster && !draft && <button type="button" className="secondary" disabled={busy} onClick={() => create(true)}>Créer un PNJ</button>}
        </div>
      </header>
      {characters.length === 0 && <p className="empty">Aucun personnage pour le moment.</p>}
      <ul className="character-cards">
        {characters.map((character) => {
          // The tables it may play in: those of the user that have a game master; for an NPC, those the user leads.
          const eligible = character.draft ? [] : tables.filter((table) => (table.ownerId !== null || character.tableIds.includes(table.id)) && (!character.npc || leads(table.id)));
          return (
            <li key={character.id} className="character-card">
              {/* The whole line opens the sheet, or takes the creation up again. */}
              <button
                type="button"
                className="character-card-head character-card-open"
                title={character.draft ? "Reprendre la création" : "Ouvrir la fiche"}
                onClick={() => onView(character.draft ? { kind: "wizard" } : { kind: "sheet", characterId: character.id, tableId: null })}
              >
                <strong><CharacterLabel character={character} /></strong>
                <FirstPokemon character={character} />
                {character.draft && <span className="draft-mark">brouillon</span>}
              </button>
              {eligible.length > 0 && (
                <ul className="character-tables" aria-label={`Tables ${ofName(characterName(character))}`}>
                  {eligible.map((table) => {
                    const inTable = character.tableIds.includes(table.id);
                    const active = character.activeIn.includes(table.id);
                    return (
                      <li key={table.id}>
                        <label className="checkbox">
                          <input type="checkbox" checked={inTable} disabled={busy} onChange={(event) => toggleTable(character, table, event.target.checked)} />
                          Joue à « {table.name} »
                        </label>
                        {inTable && !character.npc && (active
                          ? <span className="active-mark">personnage actif</span>
                          : (
                            <button type="button" className="link-button" disabled={busy} onClick={() => { void act(() => adapter.setActiveCharacter(table.id, character.id), "Choix impossible."); }}>
                              En faire le personnage actif
                            </button>
                          ))}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

/** The kinds of events of the journal, for its filters (questionnaire 69). */
const EVENT_KINDS: ReadonlyArray<{ label: string; types: TableEventType[] }> = [
  { label: "🎲 Dés", types: ["dice"] },
  { label: "⬆️ Niveaux", types: ["level_up", "level"] },
  { label: "✨ Évolutions", types: ["evolution"] },
  { label: "💖 Soins et PV", types: ["heal", "heal_table", "hp"] },
  // The returns of the table to a restore point (migration 0011).
  { label: "⏪ Retours", types: ["restore"] },
  // The encounters, the Balls thrown and the Pokémon released, the bags, the tiers of the Pokédex (migration 0011).
  { label: "🌿 Rencontres", types: ["encounter", "capture", "release"] },
  // The fights of the table, their start and their end (migration 0018).
  { label: "⚔️ Combats", types: ["battle"] },
  { label: "🎒 Objets", types: ["item"] },
  // What the characters buy and sell, and the zones the table goes to (migration 0021).
  { label: "🏪 Boutique", types: ["shop"] },
  // What goes to the PC and comes back from it (migration 0024).
  { label: "💻 PC", types: ["pc"] },
  { label: "📍 Zones", types: ["zone"] },
  // The hours its game masters set (migration 0026).
  { label: "🕒 Heure", types: ["clock"] },
  // What a game master sends of a scene note (migration 0028).
  { label: "📜 Scènes", types: ["scene"] },
  { label: "📕 Pokédex", types: ["pokedex"] },
  // The meals of the camping, proposed, validated or refused (migration 0015).
  { label: "⛺ Camping", types: ["camp"] },
];

/** The characters an event is about: one, or those of a fight. */
const namesIn = ({ payload }: TableEvent): string[] => [
  String(payload.characterName ?? ""), ...(payload.kind !== undefined && Array.isArray(payload.names) ? payload.names.map(String) : []),
].filter(Boolean);

/**
 * The journal of a table, the latest last: what its members did with their sheets (migration 0010). It is filtered
 * by kind and by character, several at once; a game master takes back a rise of level from it (questionnaire 69).
 */
function TableJournal({ adapter, tableId, master, version }: { adapter: GameAdapter; tableId: string; master: boolean; version: number }) {
  const [events, setEvents] = useState<TableEvent[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [reload, setReload] = useState(0);
  const [kinds, setKinds] = useState<ReadonlySet<string>>(() => new Set());
  const [who, setWho] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    adapter.listTableEvents(0, tableId).then(
      (found) => { if (current) setEvents(found); },
      (caught: unknown) => { if (current && isMissingFunction(caught)) setMissing(true); },
    );
    return () => { current = false; };
  }, [adapter, tableId, version, reload]);
  const characterNames = useMemo(
    () => [...new Set((events ?? []).flatMap(namesIn))].sort((a, b) => a.localeCompare(b, "fr")),
    [events],
  );
  // The wild Pokémon are noted by their form (migration 0011).
  const formIds = useMemo(
    () => [...new Set((events ?? []).flatMap(({ payload }) => [payload.formId, payload.outFormId]).filter((id): id is string => typeof id === "string"))],
    [events],
  );
  const entries = usePokemonEntries(formIds);
  const nameOf = (formId: string) => entries.get(formId)?.nameFr;
  if (missing) return null;
  const toggle = (set: ReadonlySet<string>, value: string) => {
    const next = new Set(set);
    if (!next.delete(value)) next.add(value);
    return next;
  };
  const wanted = new Set(EVENT_KINDS.filter((kind) => kinds.has(kind.label)).flatMap((kind) => kind.types));
  const shown = (events ?? []).filter((event) => (wanted.size === 0 || wanted.has(event.type))
    && (who.size === 0 || namesIn(event).some((name) => who.has(name))));

  async function undo(event: TableEvent) {
    if (event.id === null || !window.confirm("Annuler cette montée de niveau ? L'équipe redescend d'un niveau.")) return;
    setError("");
    setBusy(true);
    try {
      await adapter.undoLevelUp(event.id);
      log("action", `↩️ Montée de niveau annulée (${String(event.payload.characterName ?? "")})`);
      setReload((count) => count + 1);
    } catch (caught) {
      setError(reason(caught, "Annulation impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel table-journal" aria-labelledby="table-journal-title">
      <h2 id="table-journal-title">Journal de la table</h2>
      {events && events.length > 0 && (
        <div className="journal-filters">
          <fieldset className="inline-choices">
            <legend>Type</legend>
            {EVENT_KINDS.map((kind) => (
              <label key={kind.label}>
                <input type="checkbox" checked={kinds.has(kind.label)} onChange={() => setKinds(toggle(kinds, kind.label))} />
                {kind.label}
              </label>
            ))}
          </fieldset>
          {characterNames.length > 1 && (
            <fieldset className="inline-choices">
              <legend>Personnage</legend>
              {characterNames.map((name) => (
                <label key={name}>
                  <input type="checkbox" checked={who.has(name)} onChange={() => setWho(toggle(who, name))} />
                  {name}
                </label>
              ))}
            </fieldset>
          )}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {events === null && <p>Chargement…</p>}
      {events?.length === 0 && (
        <p className="empty">Rien pour l'instant : les dés de la fiche, les montées de niveau, les évolutions, les soins, les rencontres, les combats, les captures, les objets, les achats et les échanges avec le PC s'y inscrivent.</p>
      )}
      {events && events.length > 0 && shown.length === 0 && <p className="empty">Rien ne correspond à ces filtres.</p>}
      {shown.length > 0 && (
        <ol className="table-journal-list">
          {[...shown].reverse().map((event) => (
            <li key={event.id} className={isShinyRoll(event) ? "rainbow" : event.type === "scene" ? "scene" : undefined}>
              <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</time>
              <span className="table-journal-author">{event.authorName}</span>
              <span>{eventText(event, master, nameOf)}</span>
              {master && event.type === "level_up" && (event.payload.delta ?? 1) === 1 && !event.payload.undone && (
                <button type="button" className="link-button" disabled={busy} onClick={() => { void undo(event); }}>Annuler</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function TableDiscoveries({ adapter, table }: { adapter: GameAdapter; table: Table }) {
  const [found, setFound] = useState<string[]>(table.discoveries ?? []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setFound(table.discoveries ?? []), [table.discoveries?.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(key: string, on: boolean) {
    setError("");
    setBusy(true);
    try {
      const changed = await adapter.setTableDiscovery(table.id, key, on);
      setFound(changed.discoveries ?? []);
      log("action", `Découverte de « ${table.name} » : ${key} ${on ? "cochée" : "décochée"}`);
    } catch (caught) {
      // A key added by a later migration is « unknown » to a base without it.
      const added: Record<string, string> = { "apres-jeu": "0013", distorsion: "0015" };
      const outdated = isMissingFunction(caught) || (key in added && caught instanceof Error && caught.message === "Découverte inconnue.");
      setError(outdated ? `La base n'est pas encore à jour (migration ${added[key] ?? "0010"}).` : reason(caught, "Changement impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset className="table-choices table-discoveries">
      <legend>Découvertes de la table</legend>
      {DISCOVERIES.map((item) => (
        <label key={item.key}>
          <input type="checkbox" checked={found.includes(item.key)} disabled={busy} onChange={(event) => { void toggle(item.key, event.target.checked); }} />
          {item.label}
        </label>
      ))}
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}

const NO_ENCOUNTERS: readonly Encounter[] = [];

function TableCharacters({ adapter, user, memberships, tables, characters, tableId, onView, onChanged, onTablesChanged, journalVersion = 0, onFight }: Omit<Props, "view" | "onBack" | "onSignOut"> & { tableId: string }) {
  const [list, setList] = useState<TableCharacter[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // Grows after a Ball thrown: the bags and the teams are read again.
  const [reloads, setReloads] = useState(0);
  /** The Balls made ready, or taken back, on this page: each stands for a turn of the fight. */
  const [readied, setReadied] = useState(0);
  /** The encounters of the table, as their panel read them; those that began on the map, after which it reads them again. */
  const [encounters, setEncounters] = useState<readonly Encounter[]>(NO_ENCOUNTERS);
  const [searches, setSearches] = useState(0);
  /** Where each of them is on the map, and the one to show in their panel. */
  const [grounds, setGrounds] = useState<ReadonlyMap<string, EncounterGround> | null>(null);
  const [wanted, setWanted] = useState<{ id: string; n: number } | null>(null);
  const see = (id: string) => setWanted((before) => ({ id, n: (before?.n ?? 0) + 1 }));
  /** The last place clicked on the map, which « 📍 Lieux » opens. */
  const [asked, setAsked] = useState<PlaceAsked | null>(null);
  /** The fights of the table and the Pokémon on its map, as their panels read them; the scans of the Smartphone, after which they read them again. */
  const [battles, setBattles] = useState<readonly SharedBattle[]>([]);
  const [pokemon, setPokemon] = useState<readonly MapPokemon[]>([]);
  const [scans, setScans] = useState(0);
  /** What the Smartphone opens on: an app, or its first page (« accueil »); null: it is closed. */
  const [phone, setPhone] = useState<PhoneAppId | "accueil" | null>(null);
  const table = tables.find((item) => item.id === tableId);
  const master = memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");
  const openPokedex = useContext(PokedexLink);
  useEffect(() => {
    let current = true;
    adapter.listTableCharacters(tableId).then(
      (found) => { if (current) setList(found); },
      (caught: unknown) => { if (current) setError(reason(caught, "Lecture des personnages impossible.")); },
    );
    return () => { current = false; };
  }, [adapter, tableId, journalVersion, reloads]);
  /** A bag changed (a Ball thrown, something bought or sold), or an NPC came: the characters of the table and those of the account. */
  const readAgain = async () => { setReloads((count) => count + 1); await onChanged(); };
  // The Pokédex opens on that of the character the user plays here (migration 0011).
  const activeCharacter = list?.find((character) => character.userId === user.id && character.active && !character.npc) ?? null;
  /** Someone goes into a shop, the Centre Pokémon or the workshop: « 📍 Lieux » opens it. */
  const enter = (opening: Opening, characterId: string | null) => setAsked((before) => ({ opening, characterId, n: (before?.n ?? 0) + 1 }));

  // A Smartphone belongs to a character: the one the user plays here; a game master without one has theirs all the same.
  const carrier = activeCharacter ?? (master ? null : scannerOf(list, user.id, false) ?? null);
  const openPhone = master || carrier ? (app: PhoneAppId | "accueil") => setPhone(app) : undefined;
  const services = (of: Table): PhoneServices => ({
    team: teamOf(scannerOf(list, user.id, master)),
    pokedex: ({ pokemonId, zone } = {}) => openPokedex?.(pokemonId ?? null, carrier?.id ?? null, zone),
    sight: {
      encounters, battles, pokemon,
      scan: async ({ from }) => {
        if ("encounterId" in from) await adapter.encounterAction(from.encounterId, "scan");
        else if ("pokemonId" in from) await adapter.scanPokemon(from.pokemonId);
        else await adapter.scanFighter(from.battleId, from.fighterId);
        setSearches((count) => count + 1);
        setScans((count) => count + 1);
      },
    },
    places: {
      adapter, table: of, master, userId: user.id, characters: list, version: journalVersion,
      enter: (opening) => { setPhone(null); enter(opening, carrier?.id ?? null); },
      changed: async () => { await onTablesChanged?.(); },
    },
  });

  /** A game master heals the teams of every character of the table (questionnaire 67). */
  async function healTable() {
    if (!window.confirm(`Soigner les équipes de tous les personnages de « ${table?.name ?? "la table"} » ?`)) return;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const count = await adapter.healTable(tableId);
      log("action", `💖 Toute la table « ${table?.name ?? ""} » est soignée`);
      setMessage(`${count} équipe${count > 1 ? "s" : ""} soignée${count > 1 ? "s" : ""}.`);
    } catch (caught) {
      setError(isMissingFunction(caught) ? "Soin impossible : la base n'est pas encore à jour (migration 0010)." : reason(caught, "Soin impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    {table && <ClockBar adapter={adapter} table={table} master={master} onChanged={async () => { setReloads((count) => count + 1); await onTablesChanged?.(); }} />}
    {table && (
      <Suspense fallback={<section className="panel"><p className="empty" role="status">Chargement du terrain…</p></section>}>
        <Terrain adapter={adapter} table={table} master={master} userId={user.id} characters={list} encounters={encounters} version={journalVersion + scans}
          onOpen={enter} onMoved={async () => { await onTablesChanged?.(); }} onMet={() => setSearches((count) => count + 1)} onSee={see} onBags={() => void readAgain()} onPokemon={setPokemon} onGrounds={setGrounds}
          onScan={openPhone && (() => openPhone("scanner"))} onPhone={openPhone && (() => openPhone("accueil"))} />
      </Suspense>
    )}
    {table && phone !== null && (
      <Suspense fallback={null}>
        <Phone title={carrier ? `Smartphone ${ofName(carrier.full ? characterName(carrier) : carrier.name || "ce personnage")}` : "Smartphone du meneur"} table={table} services={services(table)}
          first={phone === "accueil" ? null : phone} onClose={() => setPhone(null)} />
      </Suspense>
    )}
    {/* A fight going on comes first: each player chooses there what their character does. */}
    <PlayerBattle adapter={adapter} tableId={tableId} master={master} version={journalVersion + readied} scans={scans} onBattles={setBattles} onScan={openPhone && (() => openPhone("scanner"))}
      onBall={(fought) => { const met = encounters.filter((one) => one.state === "active" && fought.includes(one.id)); see((met.find((one) => list?.some((who) => who.id === one.metBy && who.userId === user.id)) ?? met[0])?.id ?? ""); }} />
    <section className="panel" aria-labelledby="table-characters-title">
      <header className="sheet-header">
        <h2 id="table-characters-title">Personnages de « {table?.name ?? "la table"} »</h2>
        <div className="sheet-actions">
          {openPokedex && (
            <button
              type="button"
              className="secondary"
              aria-label="Pokédex"
              title={activeCharacter ? `Pokédex ${ofName(activeCharacter.full ? activeCharacter.sheet.name : activeCharacter.name)}` : "Pokédex"}
              onClick={() => openPokedex(null, activeCharacter?.id ?? null)}
            >📕</button>
          )}
          {master && <button type="button" className="secondary" disabled={busy} onClick={() => { void healTable(); }}>💖 Soigner toute la table</button>}
          {master && table && <NpcMenu adapter={adapter} table={table} characters={characters} onView={onView} onChanged={readAgain} />}
        </div>
      </header>
      {message && <p role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {master && table && <TableDiscoveries adapter={adapter} table={table} />}
      {list === null && !error && <p>Chargement…</p>}
      {list?.length === 0 && <p className="empty">Aucun personnage ne joue encore à cette table.</p>}
      <ul className="character-cards">
        {list?.map((character) => {
          const name = character.full ? characterName(character) : character.name || "Personnage sans nom";
          const gender = genderOf(character.full ? character.sheet.gender : character.gender);
          const bag = character.items ?? [];
          const camp = character.resting && <span title="Ce personnage campe : il agira quand le meneur aura avancé l'heure."> · ⛺ au camp</span>;
          return (
            <li key={character.id} className="character-card">
              {/* A sheet that may be read opens with a click on its line. */}
              {character.full ? (
                <button type="button" className="character-card-head character-card-open" title="Ouvrir la fiche" onClick={() => onView({ kind: "sheet", characterId: character.id, tableId })}>
                  <strong>{gender.emoji} {name}{character.npc ? " (PNJ)" : ""}</strong>
                  <span>{character.npc ? "PNJ de" : "Joué par"} {character.ownerName}{character.active ? " · personnage actif" : ""}{camp}</span>
                  <CardBadges badges={character.badges} />
                  <FirstPokemon character={character} />
                  {bag.length > 0 && <BagLine lines={bag} />}
                </button>
              ) : (
                <div className="character-card-head">
                  <strong>{gender.emoji} {name}{character.npc ? " (PNJ)" : ""}</strong>
                  <span>{character.npc ? "PNJ de" : "Joué par"} {character.ownerName}{character.active ? " · personnage actif" : ""}{camp}</span>
                  {bag.length > 0 && <BagLine lines={bag} />}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
    <EncounterPanel adapter={adapter} tableId={tableId} master={master} userId={user.id} characters={list} scenario={table?.scenario} zone={table?.zone} version={journalVersion + searches}
      battles={battles} grounds={grounds} ask={wanted} onEncounters={setEncounters} onThrown={() => void readAgain()} onReady={() => setReadied((count) => count + 1)}
      onFight={onFight && ((fight) => onFight({ tableId, ...fight }))} />
    {table && (
      <ShopPanel adapter={adapter} table={table} master={master} userId={user.id} characters={list} version={journalVersion} ask={asked}
        onMoved={async () => { await onTablesChanged?.(); }} onTraded={() => void readAgain()} />
    )}
    {/* The texts of the scenario, which the players never receive. */}
    {master && table && <ScenePanel adapter={adapter} table={table} userId={user.id} />}
    <TableJournal adapter={adapter} tableId={tableId} master={master} version={journalVersion} />
    </>
  );
}

/** A sheet: one of the user's characters, or one of a table read again from it (for its game masters). */
function SheetPage({ adapter, user, tables, memberships, characters, characterId, tableId, onView, onChanged, journalVersion = 0 }: Props & { characterId: string; tableId: string | null }) {
  const own = characters.find((character) => character.id === characterId);
  const [read, setRead] = useState<Character | null>(null);
  const [error, setError] = useState("");
  const leadsTable = tableId !== null && memberships.some((item) => item.tableId === tableId && item.userId === user.id && item.role === "mj");
  // A game master of one of its tables changes everything; the table given wins, else the first such table.
  const masterTable = leadsTable && (own ? own.tableIds.includes(tableId) : true) ? tableId
    : own?.tableIds.find((id) => memberships.some((item) => item.tableId === id && item.userId === user.id && item.role === "mj")) ?? null;

  const load = useCallback(async () => {
    if (own || tableId === null) return;
    const found = (await adapter.listTableCharacters(tableId)).find((character) => character.id === characterId);
    if (found?.full) {
      const { full: _full, active: _active, resting: _resting, ...character } = found;
      setRead(character);
    } else setError("Cette fiche n'est pas visible.");
  }, [adapter, own, tableId, characterId, journalVersion]);
  useEffect(() => {
    load().catch((caught: unknown) => setError(reason(caught, "Lecture de la fiche impossible.")));
  }, [load]);

  const character = own ?? read;
  if (!character) return error ? <p className="error" role="alert">{error}</p> : <p>Chargement de la fiche…</p>;
  return (
    <CharacterSheetView
      adapter={adapter}
      character={character}
      own={character.userId === user.id}
      masterTable={masterTable}
      contextTable={tableId}
      masteredTables={memberships.filter((item) => item.userId === user.id && item.role === "mj").map((item) => item.tableId)}
      tables={tables}
      onChanged={(changed) => {
        if (!own) setRead(changed);
        void onChanged();
      }}
      onDeleted={() => {
        void onChanged();
        onView({ kind: "list" });
      }}
    />
  );
}

export default function CharactersScreen(props: Props) {
  const { adapter, user, tables, memberships, characters, view, onView, onChanged, onBack, onSignOut } = props;
  const liveDraft = characters.find((character) => character.draft);
  // The draft the creation was opened on. The site reads the characters again every few seconds: once the creation is
  // validated the character is no longer a draft there, while the creation may still ask something (a first Pokémon
  // that came out shiny, to keep or not). It then stays on the draft it had, until it says it is over.
  const opened = useRef<Character | undefined>(undefined);
  if (liveDraft) opened.current = liveDraft;
  else if (view.kind !== "wizard" || !characters.some((character) => character.id === opened.current?.id)) opened.current = undefined;
  const draft = liveDraft ?? opened.current;
  // The creation just ended: the characters are read again before the next page shows.
  const [closing, setClosing] = useState(false);
  const leaveWizard = (next: CharacterView) => {
    setClosing(true);
    onView(next);
    void Promise.resolve(onChanged()).finally(() => setClosing(false));
  };
  const origin: CharacterView | null = view.kind === "wizard" && view.tableId !== undefined ? { kind: "table", tableId: view.tableId } : null;
  const title = view.kind === "wizard" ? "Création" : view.kind === "table" ? "Personnages de la table" : view.kind === "sheet" ? "Fiche de personnage" : "Mes personnages";
  return (
    <main className="characters-page">
      <header className="pokedex-header">
        <h1>{title}</h1>
        <div className="pokedex-header-actions">
          {onBack && view.kind !== "list" && (
            <button type="button" className="secondary" aria-label="Mes personnages" title="Mes personnages" onClick={() => onView({ kind: "list" })}>{charactersEmoji(characters)}</button>
          )}
          <SiteControls className="secondary" suggestions />
          {onBack
            ? <button className="secondary" type="button" aria-label="Retour aux tables" title="Retour aux tables" onClick={onBack}>↩️</button>
            : <button className="secondary" type="button" aria-label="Déconnexion" title="Déconnexion" onClick={onSignOut}>⏻</button>}
        </div>
      </header>
      {view.kind === "wizard" && draft && !closing && (
        <CharacterWizard
          key={draft.id}
          adapter={adapter}
          draft={draft}
          tables={tables}
          memberships={memberships}
          userId={user.id}
          characters={characters}
          onFinished={(done) => {
            log("info", `Fiche terminée : ${done.sheet.name}`);
            leaveWizard(origin ?? { kind: "sheet", characterId: done.id, tableId: null });
          }}
          onTablesChanged={props.onTablesChanged}
          onAbandoned={() => leaveWizard(origin ?? { kind: "list" })}
        />
      )}
      {view.kind === "wizard" && (!draft || closing) && <p className="loading-line">Chargement…</p>}
      {view.kind === "list" && <CharacterList {...props} />}
      {view.kind === "table" && (
        <TableCharacters {...props} tableId={view.tableId} />
      )}
      {view.kind === "sheet" && <SheetPage {...props} characterId={view.characterId} tableId={view.tableId} />}
    </main>
  );
}
