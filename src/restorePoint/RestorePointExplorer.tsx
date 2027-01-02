import { createContext, memo, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IllustrationImage, illustrationSource } from "../characters/Illustration";
import { DISCOVERIES } from "../characters/discoveries";
import { starterOf, usePokemonEntries } from "../characters/pokemonInfo";
import { Art, HpLine, MoveList, teamMember } from "../characters/TeamViews";
import { StatusIcon } from "../components/StatusIcon";
import { TypeIcon } from "../components/TypeIcon";
import type { GameAdapter } from "../data/gameAdapter";
import { itemLabel, sortedBag, useItems, type ItemsData } from "../data/itemsData";
import { isMissingFunction } from "../data/rpc";
import { zoneLabel } from "../data/zoneNames";
import { genderOf, SCENARIOS } from "../domain/character";
import { clockLabel, DAY_STARTS } from "../domain/rules/clock";
import { ofName } from "../domain/words";
import type { OwnedPokemon, PointCharacter, RestorePoint, RestorePointView, TableState } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import {
  characterFacts, characterLabel, markText, NONE, pointChanges, pokemonFacts, pokemonPage, reversedTexts, spots, type FormName, type PointChange, type PointPage,
} from "./changes";
import "./restorePoint.css";

/**
 * A restore point explored without going back to it (demand of 30/12/2026, migration 0019): the table as it was, in
 * tabs, and at the right what changed since. Pointing at a change makes it stand out on the page, with the tabs that
 * lead to it; a click opens its page there. « Tous » does so for all of them at once. « Avant / après » shows the page
 * twice, side by side: at the point, and now; the changes may be read from now to the point too.
 */

/** Every change at once. */
const ALL = "*";

const PAGES: ReadonlyArray<{ page: PointPage; label: string }> = [
  { page: "fiche", label: "📋 Fiche" },
  { page: "equipe", label: "👥 Équipe" },
  { page: "pc", label: "💻 PC" },
  { page: "sac", label: "🎒 Sac" },
  { page: "pokedex", label: "📕 Pokédex" },
];

const Lit = createContext<{ changed: ReadonlySet<string>; lit: string | null }>({ changed: new Set(), lit: null });

/** What a change points at: quietly marked while it differs from now, and standing out while the list points at it. */
function Spot({ id, block = false, children }: { id: string; block?: boolean; children: ReactNode }) {
  const { changed, lit } = useContext(Lit);
  const differs = changed.has(id);
  const Tag = block ? "div" : "span";
  return (
    <Tag className="point-spot" data-spot={id} data-changed={differs || undefined} data-lit={(differs && (lit === ALL || lit === id)) || undefined}>
      {children}
    </Tag>
  );
}

/** `now`: what came since is shown apart; none: the page is one of the two frames of the comparison. */
function TablePage({ before, now }: { before: TableState; now?: TableState }) {
  const arrived = (now?.characters ?? []).filter((character) => !before.characters.some((one) => one.id === character.id));
  return (
    <>
      <dl className="point-facts">
        <dt>Scénario</dt>
        <dd><Spot id={spots.scenario}>{SCENARIOS.find((scenario) => scenario.value === before.scenario)?.label ?? before.scenario}</Spot></dd>
        {before.zone && <><dt>Zone</dt><dd><Spot id={spots.zone}>{zoneLabel(before.zone)}</Spot></dd></>}
        {before.clock != null && <><dt>Heure</dt><dd><Spot id={spots.clock}>{clockLabel(before.clock, before.dayStart ?? 0)}</Spot></dd></>}
        {before.dayStart != null && <><dt>Changement du jour</dt><dd><Spot id={spots.dayStart}>{DAY_STARTS[before.dayStart]}</Spot></dd></>}
      </dl>
      <h3>Découvertes</h3>
      <ul className="point-lines">
        {DISCOVERIES.map(({ key, label }) => <li key={key}><Spot id={spots.discovery(key)}>{before.discoveries.includes(key) ? "☑" : "☐"} {label}</Spot></li>)}
      </ul>
      <h3>Personnages</h3>
      {before.characters.length === 0 && <p className="empty">Aucun personnage à cette table.</p>}
      <ul className="point-lines">
        {before.characters.map((character) => (
          <li key={character.id}>
            <Spot id={spots.character(character.id)}>
              {genderOf(character.sheet.gender).emoji} {characterLabel(character)}{character.activeIn.length > 0 ? " · personnage actif" : ""}
            </Spot>
          </li>
        ))}
      </ul>
      <Since show={arrived.length > 0}>
        {arrived.map((character) => (
          <li key={character.id}><Spot id={spots.character(character.id)}>{genderOf(character.sheet.gender).emoji} {characterLabel(character)}</Spot></li>
        ))}
      </Since>
    </>
  );
}

/** What was not there yet at the time of the point: kept apart, so that the page stays that of the point. */
function Since({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null;
  return (
    <section className="point-since" aria-label="Arrivés depuis ce point">
      <h3>Pas encore là : arrivés depuis</h3>
      <ul className="point-lines">{children}</ul>
    </section>
  );
}

function SheetPage({ adapter, character }: { adapter: GameAdapter; character: PointCharacter }) {
  const { illustration } = character.sheet;
  const spot = (key: string) => spots.fact(character.id, key);
  const facts = characterFacts(character);
  return (
    <div className="point-sheet">
      <div className="point-illustration">
        <Spot id={spot("illustration")} block>
          {illustrationSource(illustration)
            ? <IllustrationImage adapter={adapter} illustration={illustration} alt={`Illustration ${ofName(characterLabel(character))}`} />
            : <span className="empty">Sans illustration</span>}
        </Spot>
      </div>
      <dl className="point-facts">
        {facts.filter((fact) => !fact.long).map((fact) => (
          <div key={fact.key}><dt>{fact.label}</dt><dd><Spot id={spot(fact.key)}>{fact.value}</Spot></dd></div>
        ))}
      </dl>
      <div className="point-story">
        <h3>📖 Histoire</h3>
        <Spot id={spot("histoire")} block><p className="sheet-text">{character.sheet.story.trim() || NONE}</p></Spot>
      </div>
    </div>
  );
}

function PokemonCard({ character, pokemon, entry, items, nameOf }: {
  character: PointCharacter;
  pokemon: OwnedPokemon;
  entry: PokemonEntry | undefined;
  items: ItemsData | null;
  nameOf: FormName;
}) {
  // As a game master sees them.
  const member = teamMember(pokemon, entry, character.expertise, true, items, character.teraType ?? null);
  const facts = Object.fromEntries(pokemonFacts(pokemon, nameOf).map((fact) => [fact.key, fact.value]));
  const spot = (key: string) => spots.pokemonFact(character.id, pokemon.id, key);
  return (
    <Spot id={spots.pokemon(character.id, pokemon.id)} block>
      <article className="point-pokemon" aria-label={member.name}>
        <div className="point-pokemon-art"><Art member={member} small /></div>
        <div className="point-pokemon-facts">
          <h3>
            {entry?.emoji ? `${entry.emoji} ` : ""}<Spot id={spot("surnom")}>{pokemon.nickname.trim() || "Sans surnom"}</Spot>
            {" · "}<Spot id={spot("espece")}>{facts.espece}</Spot>
            {" "}<Spot id={spot("sexe")}>{facts.sexe}</Spot>
            {" "}<Spot id={spot("chromatique")}>{pokemon.shiny ? "✨ Chromatique" : "Pas chromatique"}</Spot>
          </h3>
          <p>
            <Spot id={spot("niveau")}>Niv. {pokemon.level}</Spot>
            <Spot id={spot("type")}>{member.types.map((type) => <TypeIcon key={type} type={type} />)}</Spot>
            <Spot id={spot("place")}>{facts.place.charAt(0).toUpperCase() + facts.place.slice(1)}</Spot>
          </p>
          <p>
            <Spot id={spot("pv")}><HpLine member={member} /></Spot>
            <Spot id={spot("statut")}>Statut : {member.status ? <><StatusIcon status={member.status} size="small" /> {pokemon.status || member.status}</> : NONE}</Spot>
          </p>
          <p>
            <Spot id={spot("objet")}>Tient : {pokemon.heldItem ? itemLabel(items, pokemon.heldItem) : NONE}</Spot>
            <Spot id={spot("vitamines")}>Vitamines : {facts.vitamines}</Spot>
          </p>
        </div>
        <div className="point-pokemon-moves"><Spot id={spot("capacites")} block><MoveList moves={pokemon.moves} stab={member.stab} /></Spot></div>
      </article>
    </Spot>
  );
}

function PokemonPage({ page, before, now, other, entries, items, nameOf }: {
  page: "equipe" | "pc";
  before: PointCharacter;
  now?: PointCharacter;
  /** Side by side: the character in the other frame, whose Pokémon of this page may be on another one here. */
  other?: PointCharacter;
  entries: Map<string, PokemonEntry>;
  items: ItemsData | null;
  nameOf: FormName;
}) {
  const shown = before.pokemon.filter((pokemon) => pokemonPage(pokemon) === page);
  const arrived = (now?.pokemon ?? []).filter((pokemon) => pokemonPage(pokemon) === page && !before.pokemon.some((one) => one.id === pokemon.id));
  const elsewhere = before.pokemon.filter((pokemon) => pokemonPage(pokemon) !== page && other?.pokemon.some((one) => one.id === pokemon.id && pokemonPage(one) === page));
  return (
    <>
      {shown.length === 0 && <p className="empty">{page === "equipe" ? "Aucun Pokémon dans l'équipe." : "Aucun Pokémon au PC, ni dans une Ball fermée."}</p>}
      {shown.map((pokemon) => <PokemonCard key={pokemon.id} character={before} pokemon={pokemon} entry={entries.get(pokemon.formId)} items={items} nameOf={nameOf} />)}
      {elsewhere.length > 0 && (
        <section className="point-since">
          <h3>{page === "equipe" ? "Hors de l'équipe" : "Dans l'équipe"}</h3>
          <ul className="point-lines">
            {elsewhere.map((pokemon) => (
              <li key={pokemon.id}><Spot id={spots.pokemonFact(before.id, pokemon.id, "place")}>
                {entries.get(pokemon.formId)?.emoji ?? ""} {pokemon.nickname.trim() || nameOf(pokemon.formId)}, niv. {pokemon.level} : {pokemonFacts(pokemon, nameOf).find((fact) => fact.key === "place")!.value}
              </Spot></li>
            ))}
          </ul>
        </section>
      )}
      <Since show={arrived.length > 0}>
        {arrived.map((pokemon) => (
          <li key={pokemon.id}>
            <Spot id={spots.pokemon(before.id, pokemon.id)}>
              {entries.get(pokemon.formId)?.emoji ?? ""} {pokemon.nickname.trim() ? `${pokemon.nickname} (${nameOf(pokemon.formId)})` : nameOf(pokemon.formId)}, niv. {pokemon.level}
            </Spot>
          </li>
        ))}
      </Since>
    </>
  );
}

function BagPage({ before, now, items }: { before: PointCharacter; now?: PointCharacter; items: ItemsData | null }) {
  if (!before.items) return <p className="empty">Ce point est trop ancien : il n'a pas gardé le sac.</p>;
  const arrived = (now?.items ?? []).filter((line) => !before.items!.some((one) => one.item === line.item));
  return (
    <>
      {before.items.length === 0 && <p className="empty">Le sac est vide.</p>}
      <ul className="point-chips" aria-label="Sac">
        {sortedBag(before.items, items).map((line) => (
          <li key={line.item}><Spot id={spots.item(before.id, line.item)}>{itemLabel(items, line.item)} ×{line.quantity.toLocaleString("fr-FR")}</Spot></li>
        ))}
      </ul>
      <Since show={arrived.length > 0}>
        {sortedBag(arrived, items).map((line) => (
          <li key={line.item}><Spot id={spots.item(before.id, line.item)}>{itemLabel(items, line.item)} ×{line.quantity.toLocaleString("fr-FR")}</Spot></li>
        ))}
      </Since>
    </>
  );
}

function PokedexPage({ before, now, entries, nameOf }: { before: PointCharacter; now?: PointCharacter; entries: Map<string, PokemonEntry>; nameOf: FormName }) {
  if (!before.pokedex) return <p className="empty">Ce point est trop ancien : il n'a pas gardé le Pokédex.</p>;
  const arrived = (now?.pokedex ?? []).filter((mark) => !before.pokedex!.some((one) => one.pokemonId === mark.pokemonId));
  const chip = (mark: NonNullable<PointCharacter["pokedex"]>[number]) => (
    <li key={mark.pokemonId}>
      <Spot id={spots.mark(before.id, mark.pokemonId)}>{entries.get(mark.pokemonId)?.emoji ?? ""} {nameOf(mark.pokemonId)} <small>{markText(mark)}</small></Spot>
    </li>
  );
  const owned = before.pokedex.filter((mark) => mark.owned).length;
  return (
    <>
      <p className="hint">{owned} possédé{owned > 1 ? "s" : ""}, {before.pokedex.length} connu{before.pokedex.length > 1 ? "s" : ""} en tout.</p>
      <ul className="point-chips" aria-label="Pokédex">{before.pokedex.map(chip)}</ul>
      <Since show={arrived.length > 0}>{arrived.map(chip)}</Since>
    </>
  );
}

/** The page open: drawn again when another one opens, not each time the list points at something. */
const OpenPage = memo(function OpenPage({ adapter, view, tab, page, compare, entries, items, nameOf }: {
  adapter: GameAdapter;
  view: RestorePointView;
  tab: string | null;
  page: PointPage;
  /** The page at the point and now, side by side. */
  compare: boolean;
  entries: Map<string, PokemonEntry>;
  items: ItemsData | null;
  nameOf: FormName;
}) {
  const of = (state: TableState) => state.characters.find((character) => character.id === tab);
  /** `since`: what the page adds of what came after it; `other`: the state in the other frame. */
  const draw = (state: TableState, since?: TableState, other?: TableState) => {
    if (tab === null) return <TablePage before={state} now={since} />;
    const character = of(state);
    if (!character) return <p className="empty">Ce personnage ne joue plus à la table.</p>;
    const now = since && of(since);
    switch (page) {
      case "fiche": return <SheetPage adapter={adapter} character={character} />;
      case "sac": return <BagPage before={character} now={now} items={items} />;
      case "pokedex": return <PokedexPage before={character} now={now} entries={entries} nameOf={nameOf} />;
      default: return <PokemonPage page={page} before={character} now={now} other={other && of(other)} entries={entries} items={items} nameOf={nameOf} />;
    }
  };
  if (!compare) return draw(view.before, view.now);
  return (
    <div className="point-sides">
      <section className="point-side" aria-label="Avant"><h2>⏪ Avant</h2>{draw(view.before, undefined, view.now)}</section>
      <section className="point-side" aria-label="Après"><h2>📍 Après (maintenant)</h2>{draw(view.now, undefined, view.before)}</section>
    </div>
  );
});

export default function RestorePointExplorer({ adapter, point }: { adapter: GameAdapter; point: RestorePoint }) {
  const [view, setView] = useState<RestorePointView | null>(null);
  const [error, setError] = useState("");
  // The character whose pages are open; null: the table.
  const [tab, setTab] = useState<string | null>(null);
  const [page, setPage] = useState<PointPage>("fiche");
  // The change the pointer (or the keyboard) is on, and the one clicked, which stays until another click.
  const [pointed, setPointed] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [goTo, setGoTo] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  // The changes read from now to the point, instead of from the point to now.
  const [reversed, setReversed] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const items = useItems();

  useEffect(() => {
    let current = true;
    adapter.viewRestorePoint(point.id).then(
      (found) => { if (current) setView(found); },
      (caught: unknown) => {
        if (!current) return;
        setError(isMissingFunction(caught)
          ? "Mise à jour de la base à faire : explorer un point attend la migration 0019."
          : caught instanceof Error ? caught.message : "Lecture du point impossible.");
      },
    );
    return () => { current = false; };
  }, [adapter, point.id]);

  const ids = useMemo(() => (view ? [...new Set([view.before, view.now].flatMap((state) => state.characters.flatMap((character) => [
    ...character.pokemon.map((pokemon) => pokemon.formId), ...(character.pokedex ?? []).map((mark) => mark.pokemonId),
  ])))] : []), [view]);
  const entries = usePokemonEntries(ids);
  const nameOf = useMemo<FormName>(() => (formId) => entries.get(formId)?.nameFr ?? starterOf(formId)?.name ?? `Pokémon ${formId}`, [entries]);
  const changes = useMemo(() => (view ? pointChanges(view, nameOf) : []), [view, nameOf]);
  const texts = useMemo(() => (view && reversed ? reversedTexts(view, nameOf) : null), [view, reversed, nameOf]);
  const lit = pointed ?? picked;
  const context = useMemo(() => ({ changed: new Set(changes.map((change) => change.spot)), lit }), [changes, lit]);

  // Once the page of the change clicked is drawn, what changed there comes in sight.
  useEffect(() => {
    if (!goTo) return;
    const target = [...(body.current?.querySelectorAll<HTMLElement>("[data-spot]") ?? [])].find((element) => element.dataset.spot === goTo);
    target?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    setGoTo(null);
  }, [goTo]);

  if (error) return <section className="panel"><p className="error" role="alert">{error}</p></section>;
  if (!view) return <section className="panel"><p className="empty" role="status">Lecture du point…</p></section>;

  const isLit = (change: PointChange) => lit === ALL || lit === change.spot;
  const at = (character: string | null, on?: PointPage) => changes.filter((change) => change.character === character && (on === undefined || change.page === on));
  const tabProps = (found: PointChange[], selected: boolean) => ({
    type: "button" as const, role: "tab", className: "secondary", "aria-selected": selected, "data-lit": found.some(isLit) || undefined,
  });
  const count = (found: PointChange[]) => found.length > 0
    && <>{" "}<small className="point-count" title={`${found.length} changement${found.length > 1 ? "s" : ""} depuis ce point`}>{found.length}</small></>;
  const open = (change: PointChange) => {
    setTab(change.character);
    if (change.page) setPage(change.page);
    setPicked(change.spot);
    setGoTo(change.spot);
  };
  const pointing = (spot: string) => ({
    onMouseEnter: () => setPointed(spot), onMouseLeave: () => setPointed(null), onFocus: () => setPointed(spot), onBlur: () => setPointed(null),
  });
  const groups = [{ id: null as string | null, name: "La table" }, ...view.before.characters.map((character) => ({ id: character.id as string | null, name: characterLabel(character) }))]
    .map((group) => ({ ...group, found: at(group.id) })).filter((group) => group.found.length > 0);

  return (
    <div className="point-explorer">
      <section className="panel point-pages" aria-label="Contenu du point">
        <div className="point-top">
        <div className="point-tabs" role="tablist" aria-label="Table et personnages">
          <button {...tabProps(at(null), tab === null)} onClick={() => setTab(null)}>🎲 La table{count(at(null))}</button>
          {view.before.characters.map((character) => (
            <button key={character.id} {...tabProps(at(character.id), tab === character.id)} onClick={() => setTab(character.id)}>
              {genderOf(character.sheet.gender).emoji} {characterLabel(character)}{count(at(character.id))}
            </button>
          ))}
        </div>
          <button type="button" className="secondary point-compare" aria-pressed={compare} title="Montrer la page à ce point et maintenant, côte à côte" onClick={() => setCompare((on) => !on)}>◫ Avant / après</button>
        </div>
        {tab !== null && (
          <div className="point-tabs" role="tablist" aria-label="Pages du personnage">
            {PAGES.map((one) => (
              <button key={one.page} {...tabProps(at(tab, one.page), page === one.page)} onClick={() => setPage(one.page)}>{one.label}{count(at(tab, one.page))}</button>
            ))}
          </div>
        )}
        <Lit.Provider value={context}>
          <div className="point-body" role="tabpanel" ref={body}>
            <OpenPage adapter={adapter} view={view} tab={tab} page={page} compare={compare} entries={entries} items={items} nameOf={nameOf} />
          </div>
        </Lit.Provider>
      </section>
      <aside className="panel point-changes" aria-labelledby="point-changes-title">
        <h3 id="point-changes-title">Changements depuis ce point</h3>
        {changes.length === 0 ? <p className="empty">Rien n'a changé depuis.</p> : (
          <>
            <button type="button" className="secondary point-direction" aria-pressed={reversed} title="Inverser le sens des changements" onClick={() => setReversed((on) => !on)}>
              ⇄ {reversed ? "Maintenant → sauvegarde" : "Sauvegarde → maintenant"}
            </button>
            <button type="button" className="point-change point-change-all" aria-pressed={picked === ALL} title="Survoler pour tout faire ressortir, cliquer pour que cela reste" {...pointing(ALL)} onClick={() => setPicked((current) => current === ALL ? null : ALL)}>
              Tous ({changes.length})
            </button>
            {groups.map((group) => (
              <section key={group.id ?? "table"} aria-label={group.name}>
                <h4>{group.name}</h4>
                <ul>
                  {group.found.map((change) => (
                    <li key={change.spot}>
                      <button type="button" className="point-change" aria-pressed={picked === change.spot} {...pointing(change.spot)} onClick={() => open(change)}><span className="point-change-emoji" aria-hidden="true">{change.emoji}</span><span>{texts?.get(change.spot) ?? change.text}</span></button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </aside>
    </div>
  );
}
