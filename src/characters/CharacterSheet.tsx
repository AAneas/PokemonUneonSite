import { lazy, Suspense, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { LargePokemon } from "../components/LargePokemon";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { StatusIcon } from "../components/StatusIcon";
import { useWidth } from "../components/useWidth";
import { PokedexLink, Zoomable } from "../components/Zoomable";
import { Required } from "../components/Required";
import { MoveParts } from "../components/MoveSummary";
import { getTypeColor, TypeIcon } from "../components/TypeIcon";
import { BADGES, badgeImage, orderedBadges } from "../data/badges";
import { stagesFinder, type EvolutionStage } from "../data/evolution";
import type { GameAdapter } from "../data/gameAdapter";
import { isHoldable, itemInfo, itemLabel, sortedBag, useItems, type ItemsData } from "../data/itemsData";
import { usePokedex } from "../data/pokemonData";
import { SCALPION_LINE, shownTypes } from "../data/workshop";
import { cleanHeight, EXPERTISES, expertiseLabel, genderOf, GENDERS, pokemonName, SEX_LABELS, SHEET_LIMITS, showsStats } from "../domain/character";
import { spiceEffects } from "../domain/rules/camping";
import { CAPSTICK_FINAL_LEVEL, capstickUpgradeLabel } from "../domain/rules/capture";
import { BREEDER_TITLE, levelAdvice, levelAdviceText } from "../domain/rules/levelAdvice";
import { statsAtLevel, withVitamins } from "../domain/rules/stats";
import { log } from "../logger";
import type { BagItem, Character, CharacterChanges, CharacterSheet, Expertise, OwnedPokemon, PokemonChanges, PokemonSex, Table } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { isPhobic, useUserData } from "../userData";
import { BagPanel, bagAfterHold, bagFailure } from "./BagPanel";
import { characterName } from "./CharacterPrompts";
import { formatHeight, HeightField } from "./HeightField";
import { IllustrationImage, IllustrationModeration, IllustrationPicker, illustrationSource } from "./Illustration";
import { DiceBox, SheetNotices, useSheetNotices } from "./SheetActions";
import { ArtFrame, HpLine, MoveList, StatsBlock, TalentLine, teamMember, TeamView, TeamViewChoice, type TeamActions } from "./TeamViews";
import type { DragBinding } from "./dragOrder";
import { HoldSelect } from "./HoldSelect";
import { DragGrip, EditPokemonButton, LevelUpButton, Matchups, showsMatchups, StatusPicker } from "./teamPieces";
import { useSheetFrame } from "./sheetFrame";
import { TitlePicker } from "./TitlePicker";
import { titleShown, titleTooltip } from "./titles";
import { ctLearnable, learnableMoves, moveData, starterOf, starterVariant, talentOf, usePokemonEntries } from "./pokemonInfo";
import { FixedSizeSwitch, portraitSizes, TrainerPortrait, useFixedSize } from "./TrainerPortrait";

/**
 * The sheet of a character (DOCUMENT_CODAGE.md, §14): identity, title, badges, PtdR, story, team, dice. Its player
 * changes its texts and its look, the nicknames and the moves of their Pokémon; a game master of a table where it
 * plays changes everything, numbers included (decision of 25/12/2026).
 */

// Loaded once opened.
const PtdrJournal = lazy(() => import("../shop/PtdrJournal"));

const SEX_EMOJIS: Record<PokemonSex, string> = { m: "♂️", f: "♀️" };
/** The most moves a Pokémon knows at once. */
const MAX_MOVES = 4;
/** Motisma of Uneon changes form out of a fight: its moves go, and each form keeps its own list (questionnaire 68). */
const ROTOM = /^U479[A-Z]?$/;

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/** The moves whose condition is met: learnt at its level or below, or on evolving. The CT wait for the bag. */
export function unlockedMoves(formId: string, sex: PokemonSex | null, level: number): string[] {
  return learnableMoves(formId, sex)
    .filter((move) => (move.level !== undefined && move.level <= level) || move.when === "Evo")
    .map((move) => move.name);
}

/** What a move is (see components/MoveSummary), from the moves of the workbook and of the official games. */
function MoveSummary({ name, categoryIcon = false }: { name: string; categoryIcon?: boolean }) {
  return <MoveParts name={name} move={moveData(name)} categoryIcon={categoryIcon} />;
}

/** All a move is, for a tooltip: its type, power, category, accuracy and effect; its name first when `withName`. */
function moveTooltip(name: string, withName = true): string {
  const move = moveData(name);
  if (!move) return name;
  const power = move.category === "Statut" ? null : move.power === null ? move.powerNote ?? "?" : move.power === 0 ? "—" : String(move.power);
  const accuracy = move.alwaysHits ? "—" : move.accuracy != null ? `${move.accuracy} %` : move.accuracyNote ?? "?";
  return [...(withName ? [move.name] : []), move.type ?? "type variable", ...(power === null ? [] : [`Puissance ${power}`]), move.category ?? "catégorie variable", `Précision ${accuracy}`, ...(move.effect ? [move.effect] : [])].join(" · ");
}

/** The forms of Motisma of Uneon, from the Pokédex. */
function rotomForms(pokedex: readonly PokemonEntry[]): PokemonEntry[] {
  return pokedex.filter((entry) => entry.category === "uneon" && ROTOM.test(entry.id));
}

interface PokemonSave {
  changes: PokemonChanges;
  /** A new level a game master sets: noted in the journal of the table. */
  level?: number;
  /** A new form of Motisma, with the moves chosen for it. */
  form?: { formId: string; moves: string[] };
}

function PokemonCard({ pokemon, entry, expertise, master, mayChange, stages, editing, onEditing, onSave, onSetHp, onEvolve, bag, items, pokedexOwner, onHold, onRelease, onLevelUp, teraType, canReorder, drag }: {
  pokemon: OwnedPokemon;
  entry: PokemonEntry | undefined;
  expertise: Expertise;
  /** The viewer leads a table where the character plays: they see and change everything. */
  master: boolean;
  /** Its player, or such a game master. */
  mayChange: boolean;
  /** What it may evolve into. */
  stages: EvolutionStage[];
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onSave: (save: PokemonSave) => Promise<void>;
  onSetHp: (hp: number | null) => Promise<void>;
  onEvolve: (stage: EvolutionStage) => void;
  /** The bag of its trainer, whose objects it may hold (migration 0011); undefined: the base gives none yet. */
  bag: readonly BagItem[] | undefined;
  items: ItemsData | null;
  /** The character whose Pokédex the name of its species opens, or null: that of every character of the account. */
  pokedexOwner: string | null;
  /** It holds an object of the bag, or none (null). */
  onHold: (item: string | null) => void;
  /** Its trainer releases it; null for anyone else. */
  onRelease: (() => void) | null;
  /** It rises by one level (demands of 28/12/2026): a game master, or its player while the rise is allowed; else null. */
  onLevelUp: (() => void) | null;
  /** The Téra type of its trainer: its moves of that type get a golden edge. */
  teraType: string | null;
  /** The viewer may drag the card to change the order of the team (demand of 28/12/2026). */
  canReorder: boolean;
  drag?: DragBinding;
}) {
  const setEditing = onEditing;
  const [nickname, setNickname] = useState(pokemon.nickname);
  useEffect(() => { if (!editing) setNickname(pokemon.nickname); }, [editing, pokemon.nickname]);
  // Chromatic or not: a button 🌟 after its sex while it is changed (demand of 27/12/2026), no longer a box to tick.
  const [shiny, setShiny] = useState(pokemon.shiny);
  useEffect(() => { if (!editing) setShiny(pokemon.shiny); }, [editing, pokemon.shiny]);
  // Its level, its status and its sex: a game master changes them where they are shown (demand of 28/12/2026), no
  // longer in fields of their own under the moves.
  const [level, setLevel] = useState(String(pokemon.level));
  useEffect(() => { if (!editing) setLevel(String(pokemon.level)); }, [editing, pokemon.level]);
  const [status, setStatus] = useState(pokemon.status ?? "");
  useEffect(() => { if (!editing) setStatus(pokemon.status ?? ""); }, [editing, pokemon.status]);
  const [sex, setSex] = useState<PokemonSex | null>(pokemon.sex);
  useEffect(() => { if (!editing) setSex(pokemon.sex); }, [editing, pokemon.sex]);
  /** A game master is changing it: what only they change becomes a field in place. */
  const changing = editing && master;
  // Its own width chooses what it shows (demands of 28/12/2026): « Modifier le Pokémon » written or as a sheet and its pencil, the
  // large label of its status at the right of its talent or its small icon on the illustration.
  const card = useRef<HTMLElement | null>(null);
  const facts = useRef<HTMLDivElement>(null);
  const cardWidth = useWidth(card);
  const factsWidth = useWidth(facts);
  const compactEdit = cardWidth > 0 && cardWidth < 430;
  const statusBeside = factsWidth === 0 || factsWidth >= 250;
  const species = entry?.nameFr ?? starterOf(pokemon.formId)?.name ?? `Pokémon ${pokemon.formId}`;
  // With the vitamins it took (migration 0013).
  const stats = entry?.baseStats?.length === 6 ? withVitamins(statsAtLevel(entry.baseStats, pokemon.level), pokemon.vitamins) : null;
  const talent = talentOf(entry, pokemon.starter);
  const shown = pokemonName(pokemon.nickname, species);
  // What it may hold: the berries and the objects held only (demand of 27/12/2026).
  const holdable = sortedBag(bag ?? [], items).filter((line) => isHoldable(items, line.item, line.category));
  // Its sex after its name; a game master who changes it clicks it to change it (no Pokémon without a sex).
  const shownSex = changing ? sex : pokemon.sex;
  const sexEmoji = changing
    ? (
      <>
        {" "}
        <button
          type="button"
          className="secondary sex-toggle"
          aria-label={`Sexe : ${shownSex ? SEX_LABELS[shownSex] : "à choisir"}`}
          title={`${shownSex ? SEX_LABELS[shownSex] : "Sexe à choisir"} (cliquer pour changer)`}
          onClick={() => setSex((current) => current === "m" ? "f" : "m")}
        >
          {shownSex ? SEX_EMOJIS[shownSex] : "⚥"}
        </button>
      </>
    )
    : pokemon.sex ? <span title={SEX_LABELS[pokemon.sex]}> {SEX_EMOJIS[pokemon.sex]}</span> : null;
  const { phobias, buttonLabels } = useUserData();
  const openPokedex = useContext(PokedexLink);
  // The name of its species opens its sheet in the Pokédex: its weaknesses, its evolutions… (questionnaire 111).
  const speciesName = entry && openPokedex && !editing
    ? <button type="button" className="link-button pokedex-link" title="Voir sa fiche dans le Pokédex (faiblesses, évolutions…)" onClick={() => openPokedex(entry.id, pokedexOwner)}>{species}</button>
    : species;
  // While it is changed, the buttons of its sex and 🌟 show it so to this user only, until it is saved (27/12/2026).
  const variant = entry ? starterVariant(entry, shownSex, editing ? shiny : pokemon.shiny) : null;
  // Silvallié robot keeps the first type its Clé USB gave it (migration 0014).
  const types = shownTypes(entry?.types ?? starterOf(pokemon.formId)?.types ?? [], pokemon.mainType);
  // The colours of its types: the band of the layout C.
  const colors = { "--type-1": getTypeColor(types[0] ?? "Inconnu"), "--type-2": getTypeColor(types[types.length - 1] ?? "Inconnu") } as CSSProperties;
  const member = teamMember(pokemon, entry, expertise, master, items, teraType);
  const info = pokemon.heldItem ? itemInfo(items, pokemon.heldItem) : null;
  // At 0 HP it is K.O. and has no status (demand of 28/12/2026).
  const ko = pokemon.hp === 0;

  // Always at the top right of the card, whatever the layout (demand of 28/12/2026): a sheet and its pencil when it is narrow.
  const editButton = mayChange && !editing && <EditPokemonButton className="team-card-edit" compact={compactEdit} onEdit={() => setEditing(true)} />;
  const editMark = mayChange && !editing ? (compactEdit ? "emoji" : "text") : undefined;
  const heading = (
    <h3>
      {entry?.emoji}{entry?.emoji ? " " : ""}
      {/* The nickname is changed where it is written. */}
      {editing
        ? <input className="nickname-input" aria-label="Surnom" value={nickname} maxLength={SHEET_LIMITS.nickname} placeholder={pokemonName("", species)} onChange={(event) => setNickname(event.target.value)} />
        : pokemon.nickname ? shown : speciesName}
      {pokemon.nickname || editing ? <small> ({pokemon.nickname && !editing ? speciesName : species}{sexEmoji})</small> : sexEmoji}
      {changing
        ? <>{" "}<button type="button" className="secondary shiny-toggle" aria-pressed={shiny} aria-label="Chromatique" title={shiny ? "Chromatique (cliquer pour l'enlever)" : "Pas chromatique (cliquer pour le rendre chromatique)"} onClick={() => setShiny((current) => !current)}>🌟</button></>
        : pokemon.shiny && <span title="Chromatique"> ✨</span>}
    </h3>
  );
  const levelLine = (
    <p className="team-card-line">
      <span className="team-card-level">
        {changing
          ? <label className="level-field">Niv. <input type="number" className="level-input" aria-label="Niveau" min={1} max={1000} value={level} onChange={(event) => setLevel(event.target.value)} /></label>
          : <>Niv. {pokemon.level}</>}
        {onLevelUp && !editing && pokemon.level < 1000 && <LevelUpButton label={shown} level={pokemon.level} onLevelUp={onLevelUp} />}
      </span>
      <span className="team-card-types">{types.map((type) => <TypeIcon key={type} type={type} />)}</span>
    </p>
  );
  // Its status, picked by a game master where it is shown: the large labels, and only those its types allow.
  const statusField = changing
    ? ko
      ? <span title="K.O. : aucun statut tant qu'il est à 0 PV"><StatusIcon status="K.O." size="large" /></span>
      : <StatusPicker label={shown} value={status} types={types} onChange={setStatus} />
    : null;
  // A click shows it large, as in the Pokédex; on a phobic Pokémon, the click blurs or clears it instead.
  const picture = entry && variant
    ? isPhobic(entry, phobias)
      ? <PokemonArtwork pokemon={entry} variant={variant} />
      : (
        <Zoomable label={shown} large={<LargePokemon pokemon={entry} variant={variant} />}>
          <PokemonArtwork pokemon={entry} variant={variant} interactive={false} />
        </Zoomable>
      )
    : <span className="pokemon-art-placeholder" aria-hidden="true">?</span>;
  // The object it holds; its trainer, or a game master of the table, gives it one of the bag (questionnaire 79), or
  // none with « — » at the top of the list 🎀 (demands of 28/12/2026).
  const mayHold = mayChange && (holdable.length > 0 || pokemon.heldItem !== null);
  const heldLine = !editing && (pokemon.heldItem || mayHold) ? (
    <p className="team-card-line team-card-held">
      {pokemon.heldItem && <span title={info?.effect || undefined}>Tient : {itemLabel(items, pokemon.heldItem)}</span>}
      {mayHold && <HoldSelect label={shown} held={pokemon.heldItem} holdable={holdable} items={items} emoji={buttonLabels !== "label"} onHold={onHold} />}
    </p>
  ) : null;
  const matchups = showsMatchups(expertise, master) && !editing && <Matchups types={types} master={master} />;
  const evolveButtons = mayChange && !editing && stages
    // Its player once the level is reached (nothing is announced without the Capstick); a game master at any time.
    .filter((stage) => master || (stage.level !== null && pokemon.level >= stage.level))
    .map((stage) => (
      <button key={stage.entry.id} type="button" className="secondary evolve-button" title={stage.condition ?? undefined} onClick={() => onEvolve(stage)}>
        Faire évoluer en {evolutionName(pokemon, stage)}
      </button>
    ));
  const editor = editing && (
    <PokemonEditor
      pokemon={pokemon}
      master={master}
      nickname={nickname}
      shiny={shiny}
      level={level}
      status={ko ? "" : status}
      sex={sex}
      onCancel={() => setEditing(false)}
      onSave={async (save) => { await onSave(save); setEditing(false); }}
      onRelease={onRelease ?? undefined}
    />
  );
  const grip = canReorder && !editing && <DragGrip />;
  // The card is dragged in the team, and measures itself: both take its node.
  const { ref: dragNode, ...dragging } = (editing ? undefined : drag) ?? ({} as Partial<DragBinding>);
  const node = (element: HTMLElement | null) => { card.current = element; dragNode?.(element); };

  // The illustration not cut, over the halo of its types, its object on it; beside it the HP, the talent and its status,
  // the object and the matchups; under both, from the left edge, the statistics and the moves.
  return (
    <article ref={node} className={`team-card team-view-card${editing ? " editing" : ""}`} data-edit={editMark} aria-label={shown} style={colors} {...dragging}>
      {grip}
      {editButton}
      <div className="team-card-head">{heading}{levelLine}</div>
      <div className="team-view-card-top">
        <ArtFrame member={member} className="team-view-card-art" status={!statusBeside && !changing}>{picture}</ArtFrame>
        <div className="team-view-card-facts" ref={facts}>
          <HpLine member={member} onSet={master ? onSetHp : null} />
          <TalentLine member={member} beside={statusBeside} className="team-card-line">{statusField ?? undefined}</TalentLine>
          {heldLine}
          {matchups}
        </div>
      </div>
      {stats && showsStats(expertise, master) && <StatsBlock stats={stats} level={pokemon.level} />}
      {!editing && <MoveList moves={pokemon.moves} stab={member.stab} />}
      {evolveButtons}
      {editor}
    </article>
  );
}

/**
 * The name of what a Pokémon evolves into, on its button: a Scalpion or a Scalproie becomes brave or coward, one chance
 * in two, drawn at the evolution (demand of 27/12/2026).
 */
function evolutionName(pokemon: OwnedPokemon, stage: EvolutionStage): string {
  return SCALPION_LINE.test(pokemon.formId) ? `${stage.entry.nameFr.replace(/\s*(brave|lâche)$/, "")} (brave ou lâche, au hasard)` : stage.entry.nameFr;
}

function PokemonEditor({ pokemon, master, nickname, shiny, level, status, sex, onCancel, onSave, onRelease }: {
  pokemon: OwnedPokemon;
  master: boolean;
  /** Typed in the title of the card. */
  nickname: string;
  /** Chosen with the button 🌟 of the title. */
  shiny: boolean;
  /** What a game master changes where the card shows it (demand of 28/12/2026): its level, its status, its sex. */
  level: string;
  status: string;
  sex: PokemonSex | null;
  onCancel: () => void;
  onSave: (save: PokemonSave) => Promise<void>;
  /** Released for good, after a confirmation: offered while the Pokémon is being changed only. */
  onRelease?: () => void;
}) {
  const { pokedex } = usePokedex();
  const rotom = ROTOM.test(pokemon.formId);
  const forms = useMemo(() => (rotom ? rotomForms(pokedex) : []), [rotom, pokedex]);
  const [formId, setFormId] = useState(pokemon.formId);
  const [chosen, setChosen] = useState<string[]>(pokemon.moves);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const levelNumber = master ? Math.trunc(Number(level)) || pokemon.level : pokemon.level;
  // The moves it may learn now; those it knows stay until taken away, but for Motisma, whose form takes them.
  const unlocked = unlockedMoves(formId, sex, levelNumber);
  const offered = rotom ? unlocked : [...new Set([...pokemon.moves, ...unlocked])];
  const tooMany = chosen.length > MAX_MOVES;

  function changeForm(next: string) {
    setFormId(next);
    // Each form keeps its own moves: those chosen the last time it took this form, still learnable.
    const kept = next === pokemon.formId ? pokemon.moves : pokemon.formMoves?.[next] ?? [];
    const allowed = new Set(unlockedMoves(next, sex, levelNumber));
    setChosen(kept.filter((name) => allowed.has(name)));
  }

  function toggle(name: string) {
    setChosen((current) => current.includes(name) ? current.filter((item) => item !== name) : [...current, name]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (tooMany) return;
    setError("");
    setBusy(true);
    const changes: PokemonChanges = { nickname };
    if (formId === pokemon.formId) changes.moves = chosen;
    if (master) {
      // The HP are changed on the card itself (« PV », Fixer, Ajouter, Retirer), not here.
      Object.assign(changes, { status: status || null, sex, shiny });
    }
    try {
      await onSave({
        changes,
        ...(master && levelNumber !== pokemon.level ? { level: levelNumber } : {}),
        ...(formId !== pokemon.formId ? { form: { formId, moves: chosen } } : {}),
      });
    } catch (caught) {
      setError(reason(caught, "Modification impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="pokemon-editor" onSubmit={submit}>
      {rotom && forms.length > 1 && (
        <label>
          Forme (hors combat)
          <select value={formId} onChange={(event) => changeForm(event.target.value)}>
            {forms.map((form) => <option key={form.id} value={form.id}>{form.nameFr}</option>)}
          </select>
        </label>
      )}
      <fieldset>
        <legend>Capacités : {chosen.length} / {MAX_MOVES}</legend>
        {offered.length === 0
          ? <p className="empty">Aucune capacité apprenable pour l'instant.</p>
          : (
            <ul className="move-list move-choices" aria-label="Capacités apprenables">
              {offered.map((name) => (
                <li key={name}>
                  {/* The round logo of its type before its name; all it is but its name in the tooltip (27/12/2026). */}
                  <button type="button" className={`move-row move-choice${chosen.includes(name) ? " selected" : ""}`} aria-pressed={chosen.includes(name)} title={moveTooltip(name, false)} onClick={() => toggle(name)}>
                    <TypeIcon type={moveData(name)?.type ?? "Inconnu"} round />
                    <MoveSummary name={name} categoryIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wizard-nav">
        {/* Why it cannot be saved: said when the pointer is on the button (a disabled button shows no title of its own). */}
        <span className="save-hint" title={tooMany ? `${MAX_MOVES} capacités au plus : retirez-en ${chosen.length - MAX_MOVES}.` : undefined}>
          <button type="submit" className="primary" disabled={tooMany || busy}>Enregistrer</button>
        </span>
        <button type="button" className="secondary" onClick={onCancel}>Annuler</button>
        {onRelease && <button type="button" className="secondary release-button" onClick={onRelease}>🕊️ Relâcher</button>}
      </div>
    </form>
  );
}

/**
 * The identity of the sheet, changed where it is shown (decision of 26/12/2026): the name, the age, the height, the
 * story and the illustration become fields in place; a game master of the table also changes the numbers.
 */
/**
 * The illustration of a badge (the Drive folder of the badges, 27/12/2026), its name for screen readers when `shown`
 * alone; its name written when it has none.
 */
export function BadgePicture({ badge, shown = false }: { badge: string; shown?: boolean }) {
  const source = badgeImage(badge);
  if (!source) return <span className="badge-name">{badge}</span>;
  return (
    <img
      className="badge-picture"
      src={source}
      alt={shown ? badge : ""}
      title={shown ? badge : undefined}
      referrerPolicy="no-referrer"
      loading="lazy"
    />
  );
}

function IdentityEditor({ adapter, character, master, tableNames, onCancel, onSave }: {
  adapter: GameAdapter;
  character: Character;
  master: boolean;
  tableNames: string[];
  onCancel: () => void;
  /** `given`: the PtdR added to the balance, or taken from it (`given` < 0). */
  onSave: (sheet: CharacterSheet, numbers: CharacterChanges | null, given: number) => Promise<void>;
}) {
  const [sheet, setSheet] = useState(character.sheet);
  const [opening] = useState(character.ptdr);
  const [ptdr, setPtdr] = useState(String(opening));
  const [expertise, setExpertise] = useState<Expertise>(character.expertise);
  const [title, setTitle] = useState(character.title ?? "");
  const [capstick, setCapstick] = useState(character.capstick === true);
  const [capstickUpgrades, setCapstickUpgrades] = useState(character.capstickUpgrades ?? 0);
  // The badges of the arenas, ticked with a click each (demand of 27/12/2026).
  const [badges, setBadges] = useState(orderedBadges(character.badges));
  const toggleBadge = (badge: string) => setBadges((current) => orderedBadges(current.includes(badge) ? current.filter((one) => one !== badge) : [...current, badge]));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = <K extends keyof CharacterSheet>(key: K) => (value: CharacterSheet[K]) => setSheet((current) => ({ ...current, [key]: value }));
  // Their first Pokémon at their feet, as in the recap of the creation.
  const first = character.pokemon.find((pokemon) => pokemon.starter) ?? character.pokemon[0];
  const firstEntry = usePokemonEntries(first ? [first.formId] : []).get(first?.formId ?? "");
  const portraitPokemon = first && firstEntry ? { entry: firstEntry, variant: starterVariant(firstEntry, first.sex, first.shiny) } : null;
  // « Taille fixe »: the Pokémon keeps its size, the trainer follows the slider of their height (decision of 26/12/2026);
  // switching, the one that followed keeps the size it had (27/12/2026).
  const fixedSize = useFixedSize("pokemon");
  const portraitNow = portraitSizes(sheet.heightCm, firstEntry?.species?.heightCm, 220, fixedSize.fixed, fixedSize.kept);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!sheet.name.trim()) {
      setError("Le nom du dresseur est obligatoire.");
      return;
    }
    setBusy(true);
    try {
      // The PtdR that change, not the balance: what the player buys or sells meanwhile still counts. An empty field changes nothing.
      const given = ptdr.trim() === "" ? 0 : Math.trunc(Number(ptdr) || 0) - opening;
      await onSave(sheet, master ? { expertise, title: title.trim() || null, capstick, capstickUpgrades: capstick ? capstickUpgrades : 0, badges } : null, given);
    } catch (caught) {
      setError(reason(caught, "Modification impossible."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel sheet-identity editing" onSubmit={submit} aria-label="Modifier la fiche">
      <header className="sheet-header">
        <h2 className="sheet-name-field">
          <select aria-label="Genre" value={sheet.gender} onChange={(event) => field("gender")(event.target.value as CharacterSheet["gender"])}>
            {GENDERS.map((gender) => <option key={gender.value} value={gender.value}>{gender.emoji} {gender.label}</option>)}
          </select>
          <input aria-label="Nom du dresseur" aria-required="true" value={sheet.name} maxLength={SHEET_LIMITS.name} onChange={(event) => field("name")(event.target.value)} />
          <Required />
        </h2>
        <div className="sheet-actions">
          <button type="submit" className="primary" disabled={busy}>Enregistrer</button>
          <button type="button" className="secondary" onClick={onCancel}>Annuler</button>
        </div>
      </header>
      <div className="sheet-identity-body">
        <div className="sheet-illustration">
          {/* « Adresse web » first; the illustration stays until another one replaces it (decision of 26/12/2026). */}
          <IllustrationPicker
            adapter={adapter}
            value={sheet.illustration}
            onChange={field("illustration")}
            master={master}
            label="Illustration"
            gender={sheet.gender}
            initialMode="web"
            preview={<TrainerPortrait adapter={adapter} illustration={sheet.illustration} trainerHeightCm={sheet.heightCm} pokemon={portraitPokemon} alt="Illustration choisie" height={220} fixed={fixedSize.fixed} kept={fixedSize.kept} />}
            below={(
              <HeightField
                value={sheet.heightCm ?? null}
                onChange={field("heightCm")}
                companion={first && firstEntry ? { name: pokemonName(first.nickname, firstEntry.nameFr), heightCm: firstEntry.species?.heightCm ?? null } : null}
                after={portraitPokemon && <FixedSizeSwitch value={fixedSize.fixed} onChange={(next) => fixedSize.choose(next, portraitNow)} gender={sheet.gender} />}
              />
            )}
          />
        </div>
        <div className="sheet-identity-text">
          <dl className="character-facts">
            <dt><label htmlFor="sheet-age">🎂 Âge</label></dt>
            <dd><input id="sheet-age" value={sheet.age} maxLength={SHEET_LIMITS.age} onChange={(event) => field("age")(event.target.value)} /></dd>
            {master && (
              <>
                <dt>🏷️ Titre</dt>
                <dd><TitlePicker adapter={adapter} value={title} onChange={setTitle} /></dd>
                <dt><label htmlFor="sheet-expertise">🎓 Expertise</label></dt>
                <dd>
                  <select id="sheet-expertise" value={expertise} onChange={(event) => setExpertise(event.target.value as Expertise)}>
                    {EXPERTISES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                  </select>
                </dd>
                <dt><label htmlFor="sheet-ptdr">⭐ Points de réputation</label></dt>
                <dd><input id="sheet-ptdr" type="number" step={1} value={ptdr} onChange={(event) => setPtdr(event.target.value)} /></dd>
                {/* A rare object of the character (questionnaire 68): its player then sees the Capstick in the menu. */}
                <dt>🌀 Capstick</dt>
                <dd><label className="checkbox"><input type="checkbox" checked={capstick} onChange={(event) => setCapstick(event.target.checked)} /> Capstick obtenu</label></dd>
                {/* One upgrade by Centre Ranger (questionnaire 138). */}
                {capstick && (
                  <>
                    <dt><label htmlFor="sheet-capstick-upgrades">🔧 Améliorations</label></dt>
                    <dd>
                      <select id="sheet-capstick-upgrades" value={capstickUpgrades} onChange={(event) => setCapstickUpgrades(Number(event.target.value))}>
                        {Array.from({ length: CAPSTICK_FINAL_LEVEL + 1 }, (_, level) => <option key={level} value={level}>{capstickUpgradeLabel(level)}</option>)}
                      </select>
                    </dd>
                  </>
                )}
                <dt>🏅 Badges</dt>
                <dd>
                  <div className="badge-toggles" role="group" aria-label="Badges d'arène">
                    {BADGES.map(({ badge, types }) => (
                      <button
                        key={badge}
                        type="button"
                        className={`badge-toggle${badgeImage(badge) ? " with-image" : ""}`}
                        aria-pressed={badges.includes(badge)}
                        aria-label={badge}
                        title={`${badge} · Type Téra : ${types.join(", ")}`}
                        onClick={() => toggleBadge(badge)}
                      >
                        {/* Its illustration; written in full, the button shows its name (`buttonLabels`). */}
                        <BadgePicture badge={badge} />
                      </button>
                    ))}
                  </div>
                </dd>
              </>
            )}
            <dt>🗺️ Tables</dt>
            <dd>{tableNames.length === 0 ? "—" : tableNames.join(", ")}</dd>
          </dl>
          <label className="sheet-story-title" htmlFor="sheet-story">📖 Histoire du dresseur, du Pokémon, et de leur rencontre</label>
          <textarea id="sheet-story" rows={6} value={sheet.story} maxLength={SHEET_LIMITS.story} onChange={(event) => field("story")(event.target.value)} />
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

/** The Pokémon out of the team: their name and level; « Numériser » sends one of a closed Ball to the PC. */
function StoredList({ pokemon, labelOf, emojiOf, busy, onDigitize, onRelease }: {
  pokemon: OwnedPokemon[];
  labelOf: (pokemon: OwnedPokemon) => string;
  emojiOf: (pokemon: OwnedPokemon) => string | undefined;
  busy: boolean;
  onDigitize: ((pokemon: OwnedPokemon) => void) | null;
  onRelease: ((pokemon: OwnedPokemon) => void) | null;
}) {
  return (
    <ul className="stored-list">
      {pokemon.map((one) => {
        const emoji = emojiOf(one);
        return (
          <li key={one.id}>
            <span>
              {emoji ? `${emoji} ` : ""}{labelOf(one)} · Niv. {one.level}{one.shiny ? " ✨" : ""}
              {one.heldItem ? <small> (tient {one.heldItem})</small> : null}
            </span>
            {onDigitize && <button type="button" className="secondary" disabled={busy} onClick={() => onDigitize(one)}>💾 Numériser vers le PC</button>}
            {onRelease && <button type="button" className="link-button" disabled={busy} onClick={() => onRelease(one)}>Relâcher</button>}
          </li>
        );
      })}
    </ul>
  );
}

export function CharacterSheetView({ adapter, character, own, masterTable, contextTable = null, masteredTables = [], tables, onChanged, onDeleted }: {
  adapter: GameAdapter;
  character: Character;
  /** The viewer is its player (or the game master who made the NPC). */
  own: boolean;
  /** A table where the character plays and that the viewer leads: they may change everything for it. */
  masterTable: string | null;
  /** The table the sheet was opened from, if any. */
  contextTable?: string | null;
  /** The tables the viewer leads. */
  masteredTables?: string[];
  tables: Table[];
  onChanged: (character: Character) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [readingPtdr, setReadingPtdr] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingPokemon, setEditingPokemon] = useState<string | null>(null);
  // The frames of the sheet as wide as the user drags their sides (demand of 28/12/2026).
  const frame = useSheetFrame();
  const { notices, add: addNotices, dismiss } = useSheetNotices();
  const master = masterTable !== null;
  const entries = usePokemonEntries(character.pokemon.map((pokemon) => pokemon.formId));
  const { pokedex } = usePokedex();
  const finder = useMemo(() => stagesFinder(pokedex), [pokedex]);
  const stagesOf = useMemo(() => {
    const found = new Map<string, EvolutionStage[]>();
    character.pokemon.forEach((pokemon) => found.set(pokemon.id, finder(entries.get(pokemon.formId))));
    return found;
  }, [character.pokemon, entries, finder]);
  // The Capstick belongs to the character (questionnaire 68): with it, evolutions within reach are announced.
  const capstick = master || character.capstick === true;
  // Where a change comes from, for the journal of the other tables of the character.
  const fromTable = masterTable ?? (contextTable && character.tableIds.includes(contextTable) ? contextTable : null);
  // How far the table went, for the advice on the levels; nothing known: the beginning of the way.
  const [visited, setVisited] = useState<readonly string[]>([]);
  const progressTable = fromTable ?? character.tableIds[0];
  useEffect(() => {
    if (!progressTable) return undefined;
    let live = true;
    void (async () => {
      try {
        const zones = await adapter.tableZones(progressTable);
        if (live) setVisited(zones);
      } catch {
        // A base before the migration 0017: the advice stays that of the beginning of the way.
      }
    })();
    return () => { live = false; };
  }, [adapter, progressTable]);
  const labelOf = (pokemon: OwnedPokemon, formId = pokemon.formId) => {
    const species = entries.get(formId)?.nameFr ?? starterOf(formId)?.name ?? formId;
    return pokemonName(pokemon.nickname, species);
  };
  const gender = genderOf(character.sheet.gender);
  const name = characterName(character);
  const team = character.pokemon.filter((pokemon) => pokemon.slot !== null);
  // The view and the strip the user chose for the team.
  const { teamCard, teamStrip, buttonLabels } = useUserData();
  // Out of the team: in the PC, or in a closed Ball while the team was full, without the Capstick (migration 0011).
  const stored = character.pokemon.filter((pokemon) => pokemon.slot === null && !pokemon.sealed);
  const sealed = character.pokemon.filter((pokemon) => pokemon.slot === null && pokemon.sealed);
  const items = useItems();
  // The name of a species opens the Pokédex of the character, for its player; that of the account otherwise.
  const pokedexOwner = own && !character.npc ? character.id : null;
  useEffect(() => setEditing(false), [character.id]);

  // A level reached, whoever raised it: its player is told of the moves to learn, and with the Capstick of the
  // evolutions within reach (questionnaire 68). Not the game master who raised it, unless they play it.
  const levels = useRef(new Map(character.pokemon.map((pokemon) => [pokemon.id, pokemon.level])));
  useEffect(() => {
    const before = levels.current;
    levels.current = new Map(character.pokemon.map((pokemon) => [pokemon.id, pokemon.level]));
    if (!own) return;
    const added: Parameters<typeof addNotices>[0] = [];
    for (const pokemon of character.pokemon.filter((item) => item.slot !== null)) {
      const was = before.get(pokemon.id);
      if (was === undefined || pokemon.level <= was) continue;
      const moves = learnableMoves(pokemon.formId, pokemon.sex)
        .filter((move) => move.level !== undefined && move.level > was && move.level <= pokemon.level && !pokemon.moves.includes(move.name))
        .map((move) => move.name);
      if (moves.length) {
        added.push({
          text: `${labelOf(pokemon)} peut apprendre ${moves.join(", ")} (niv. ${pokemon.level}).`,
          action: { label: "Voir les capacités", run: () => setEditingPokemon(pokemon.id) },
        });
      }
      if (capstick) {
        for (const stage of stagesOf.get(pokemon.id) ?? []) {
          if (stage.level !== null && was < stage.level && pokemon.level >= stage.level) {
            added.push({ text: `${labelOf(pokemon)} peut évoluer en ${stage.entry.nameFr}.`, action: { label: "Faire évoluer", run: () => evolve(pokemon, stage) } });
          }
        }
      }
    }
    if (added.length) addNotices(added);
  }, [character.pokemon]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveSheet(sheet: CharacterSheet, numbers: CharacterChanges | null, given: number) {
    let changed = masterTable
      ? await adapter.updateCharacter(masterTable, character.id, { sheet, ...numbers })
      : await adapter.saveCharacter(character.id, sheet);
    log("action", `Fiche modifiée : ${changed.sheet.name}`);
    try {
      if (masterTable && given !== 0) changed = await adapter.changePtdr(masterTable, character.id, given, "master", "");
    } finally {
      onChanged(changed);
    }
    setEditing(false);
  }

  async function savePokemon(pokemon: OwnedPokemon, save: PokemonSave) {
    let changed = pokemon;
    if (save.form) {
      changed = await adapter.changePokemonForm(fromTable, pokemon.id, save.form.formId, save.form.moves);
      log("action", `🔄 ${labelOf(pokemon)} (${name}) prend la forme ${entries.get(save.form.formId)?.nameFr ?? save.form.formId}`);
    }
    changed = await adapter.updatePokemon(masterTable, pokemon.id, save.changes);
    if (save.level !== undefined && masterTable) {
      changed = await adapter.setPokemonLevel(masterTable, pokemon.id, save.level, labelOf(changed));
      log("action", `📏 ${labelOf(changed)} (${name}) passe au niveau ${save.level}`);
    }
    log("action", `Pokémon modifié : ${changed.nickname || changed.formId} (${name})`);
    onChanged({ ...character, pokemon: character.pokemon.map((item) => item.id === changed.id ? changed : item) });
  }

  async function act(action: () => Promise<void>, failure: string) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (caught) {
      setError(reason(caught, failure));
    } finally {
      setBusy(false);
    }
  }

  /**
   * The whole team rises by one level, without asking (questionnaire 68); a game master may also bring it down by one.
   * The base gives the new HP, and notes it in the journal of the tables.
   */
  function levelUp(delta: 1 | -1) {
    void act(async () => {
      const labels = Object.fromEntries(team.map((pokemon) => [pokemon.id, labelOf(pokemon)]));
      const changed = await adapter.levelUpTeam(fromTable, character.id, delta, labels);
      log("action", delta > 0 ? `⬆️ L'équipe de ${name} monte d'un niveau` : `⬇️ L'équipe de ${name} redescend d'un niveau`);
      onChanged(changed);
    }, delta > 0 ? "Montée de niveau impossible." : "Baisse de niveau impossible.");
  }

  function setTeamLevelUp(allowed: boolean) {
    if (!masterTable) return;
    void act(async () => {
      await adapter.setTeamLevelUp(masterTable, character.userId, allowed);
      const others = (character.levelUpLockedIn ?? []).filter((id) => id !== masterTable);
      onChanged({ ...character, levelUpLockedIn: allowed ? others : [...others, masterTable].sort() });
    }, "Changement impossible.");
  }

  function evolve(pokemon: OwnedPokemon, stage: EvolutionStage) {
    const from = labelOf(pokemon);
    if (!window.confirm(`Faire évoluer ${from} en ${evolutionName(pokemon, stage)} ?`)) return;
    void act(async () => {
      const changed = await adapter.evolvePokemon(fromTable, pokemon.id, stage.entry.id, from, stage.entry.nameFr);
      // A Scalpion: the base drew brave or coward.
      log("action", `✨ ${from} (${name}) évolue en ${entries.get(changed.formId)?.nameFr ?? stage.entry.nameFr}`);
      onChanged({ ...character, pokemon: character.pokemon.map((item) => item.id === changed.id ? changed : item) });
    }, "Évolution impossible.");
  }

  function healTeam() {
    if (!masterTable) return;
    void act(async () => {
      const changed = await adapter.healTeam(masterTable, character.id);
      log("action", `💖 L'équipe de ${name} est soignée`);
      onChanged(changed);
    }, "Soin impossible.");
  }

  /** A Pokémon holds an object of the bag, or none: the one it held goes back to the bag (questionnaire 79). */
  function hold(pokemon: OwnedPokemon, item: string | null) {
    setError("");
    setBusy(true);
    adapter.holdItem(fromTable, pokemon.id, item, labelOf(pokemon)).then((changed) => {
      log("action", item ? `🎒 ${labelOf(pokemon)} (${name}) tient ${item}` : `🎒 ${name} reprend ${pokemon.heldItem ?? "l'objet"} à ${labelOf(pokemon)}`);
      onChanged({
        ...character,
        items: bagAfterHold(character.items ?? [], item, pokemon.heldItem),
        pokemon: character.pokemon.map((one) => one.id === changed.id ? changed : one),
      });
    }, (caught: unknown) => setError(bagFailure(caught, item ? "Impossible de lui faire tenir cet objet." : "Impossible de reprendre cet objet.")))
      .finally(() => setBusy(false));
  }

  /** Its trainer releases a Pokémon, after a restore point; what it held goes back to the bag. */
  function release(pokemon: OwnedPokemon) {
    const label = labelOf(pokemon);
    const heldBack = pokemon.heldItem ? ` ${pokemon.heldItem} revient dans le sac.` : "";
    if (!window.confirm(`Relâcher ${label} ? Il quitte ${name} pour de bon.${heldBack} Un meneur de la table pourra revenir en arrière.`)) return;
    setError("");
    setBusy(true);
    adapter.releasePokemon(fromTable, pokemon.id, label).then((changed) => {
      log("action", `🕊️ ${name} relâche ${label}`);
      onChanged(changed);
    }, (caught: unknown) => setError(bagFailure(caught, "Impossible de relâcher ce Pokémon.")))
      .finally(() => setBusy(false));
  }

  /** With the Capstick, a Pokémon kept in its closed Ball goes to the PC. */
  function digitize(pokemon: OwnedPokemon) {
    setError("");
    setBusy(true);
    adapter.digitizePokemon(fromTable, pokemon.id).then((changed) => {
      log("action", `💾 ${labelOf(pokemon)} (${name}) est envoyé au PC`);
      onChanged({ ...character, pokemon: character.pokemon.map((one) => one.id === changed.id ? changed : one) });
    }, (caught: unknown) => setError(bagFailure(caught, "Numérisation impossible.")))
      .finally(() => setBusy(false));
  }

  /**
   * One Pokémon rises by one level (demands of 28/12/2026): the base gives its new HP and notes it. A game master sets
   * its level; its player raises it as they raise their whole team, while a game master lets them (migration 0015).
   */
  function levelUpOne(pokemon: OwnedPokemon) {
    void act(async () => {
      const changed = masterTable
        ? await adapter.setPokemonLevel(masterTable, pokemon.id, pokemon.level + 1, labelOf(pokemon))
        : await adapter.levelUpPokemon(fromTable, pokemon.id, labelOf(pokemon));
      log("action", `📏 ${labelOf(changed)} (${name}) passe au niveau ${changed.level}`);
      onChanged({ ...character, pokemon: character.pokemon.map((item) => item.id === changed.id ? changed : item) });
    }, "Montée de niveau impossible.");
  }

  /** Its player, or a game master of the table, drags the cards to change the order of the team (demand of 28/12/2026). */
  async function reorder(order: string[]) {
    setError("");
    try {
      const changed = await adapter.reorderTeam(fromTable, character.id, order);
      log("action", `↕️ Nouvel ordre de l'équipe de ${name}`);
      onChanged(changed);
    } catch (caught) {
      setError(reason(caught, "Changement de l'ordre impossible."));
      throw caught;
    }
  }

  async function setHp(pokemon: OwnedPokemon, hp: number | null) {
    if (!masterTable) return;
    const changed = await adapter.setPokemonHp(masterTable, pokemon.id, hp, labelOf(pokemon));
    log("action", `❤️ PV de ${labelOf(pokemon)} (${name}) : ${hp ?? "max"}`);
    onChanged({ ...character, pokemon: character.pokemon.map((item) => item.id === changed.id ? changed : item) });
  }

  async function remove() {
    if (!window.confirm(`Supprimer ${name} partout, avec ses Pokémon ? Cette action est définitive.`)) return;
    setError("");
    try {
      await adapter.deleteCharacter(character.id);
      log("action", `Personnage supprimé : ${name}`);
      onDeleted();
    } catch (caught) {
      setError(reason(caught, "Suppression impossible."));
    }
  }

  const illustration = character.sheet.illustration;
  const tableNames = character.tableIds.map((id) => tables.find((table) => table.id === id)?.name ?? "table d'un autre");
  const heightCm = cleanHeight(character.sheet.heightCm);
  const locked = (character.levelUpLockedIn ?? []).length > 0;
  const lockedHere = masterTable !== null && (character.levelUpLockedIn ?? []).includes(masterTable);
  // Who raises the team raises one Pokémon too: a game master, or its player while no game master forbids it.
  const mayLevelUp = master || (own && !locked);
  // What the views may do, as the cards do.
  const teamActions: TeamActions = {
    master,
    mayChange: own || master,
    editingId: editingPokemon,
    onEdit: (pokemon) => setEditingPokemon(pokemon.id),
    onLevelUp: mayLevelUp ? levelUpOne : null,
    onSetHp: master ? setHp : null,
    onHold: hold,
    holdable: sortedBag(character.items ?? [], items).filter((line) => isHoldable(items, line.item, line.category)),
    items,
    emojiButtons: buttonLabels !== "label",
    onReorder: own || master ? reorder : null,
    busy,
  };
  const canReorder = own || master;
  const spice = character.spice ?? null;
  const advice = levelAdvice(
    team.map((pokemon) => pokemon.level), character.badges?.length ?? 0, visited,
    spice && spiceEffects(spice).includes("XP") ? spice.bonus : 0, character.title === BREEDER_TITLE,
  );
  /** The card of a Pokémon of the team; dragged to change the order of the team when `drag` is given. */
  const cardOf = (pokemon: OwnedPokemon, drag?: DragBinding) => (
    <PokemonCard
      key={pokemon.id}
      drag={drag}
      canReorder={canReorder && drag !== undefined}
      teraType={character.teraType ?? null}
      onLevelUp={mayLevelUp ? () => levelUpOne(pokemon) : null}
      pokemon={pokemon}
      entry={entries.get(pokemon.formId)}
      expertise={character.expertise}
      master={master}
      mayChange={own || master}
      stages={stagesOf.get(pokemon.id) ?? []}
      editing={editingPokemon === pokemon.id}
      onEditing={(open) => setEditingPokemon(open ? pokemon.id : null)}
      onSave={(save) => savePokemon(pokemon, save)}
      onSetHp={(hp) => setHp(pokemon, hp)}
      onEvolve={(stage) => evolve(pokemon, stage)}
      bag={character.items}
      items={items}
      pokedexOwner={pokedexOwner}
      onHold={(item) => hold(pokemon, item)}
      onRelease={own ? () => release(pokemon) : null}
    />
  );
  return (
    <div className={`character-sheet${frame.sized ? " sized" : ""}`} ref={frame.ref} style={frame.style}>
      {editing ? (
        <IdentityEditor adapter={adapter} character={character} master={master} tableNames={tableNames} onCancel={() => setEditing(false)} onSave={saveSheet} />
      ) : (
      <section className="panel sheet-identity" aria-labelledby="sheet-name">
        <header className="sheet-header">
          <h2 id="sheet-name">
            <span aria-label={gender.label} title={gender.label}>{gender.emoji}</span>{" "}
            {illustrationSource(illustration) === "web" ? <a href={illustration} target="_blank" rel="noreferrer noopener">{name}</a> : name}
            {character.npc && <small> (PNJ)</small>}
          </h2>
          <div className="sheet-actions">
            {/* The dice, left of the printer (decision of 26/12/2026). */}
            {(own || master) && (
              <DiceBox adapter={adapter} character={character} tables={tables} contextTable={contextTable} masteredTables={masteredTables} />
            )}
            <button type="button" className="secondary" aria-label="Imprimer la fiche" title="Imprimer la fiche (PDF par le navigateur)" onClick={() => window.print()}>🖨️</button>
            {(own || master) && <button type="button" className="secondary" onClick={() => setEditing(true)}>Modifier la fiche</button>}
            {own && <button type="button" className="secondary" aria-label={`Supprimer ${name}`} title="Supprimer ce personnage partout" onClick={() => { void remove(); }}>🗑️</button>}
          </div>
        </header>
        {!own && <p className="hint">Personnage de {character.ownerName}.</p>}
        <div className="sheet-identity-body">
          {illustrationSource(illustration) && (
            <div className="sheet-illustration">
              {/* A click shows it large, as in the Pokédex (questionnaire 111). */}
              <Zoomable label={name} large={<IllustrationImage adapter={adapter} illustration={illustration} alt={`Illustration de ${name}`} className="zoomed-illustration" />}>
                <IllustrationImage adapter={adapter} illustration={illustration} alt={`Illustration de ${name}`} />
              </Zoomable>
              <IllustrationModeration adapter={adapter} illustration={illustration} master={master} />
            </div>
          )}
          <div className="sheet-identity-text">
            <dl className="character-facts">
              <dt>🎂 Âge</dt><dd>{character.sheet.age || "—"}</dd>
              {heightCm !== null && <><dt>📏 Taille</dt><dd>{formatHeight(heightCm)}</dd></>}
              {/* Its form follows the gender of the character; its effect is in its tooltip (questionnaire 81). */}
              {character.title && (
                <>
                  <dt>🏷️ Titre</dt>
                  <dd><span className={titleTooltip(character.title) ? "title-with-effect" : undefined} title={titleTooltip(character.title)}>{titleShown(character.title, character.sheet.gender)}</span></dd>
                </>
              )}
              {/* The expertise is the game masters' own: its player does not see it (decision of 26/12/2026). */}
              {master && <><dt>🎓 Expertise</dt><dd>{expertiseLabel(character.expertise)}</dd></>}
              <dt>
                ⭐ <span className="label-long">Points de réputation</span>
                <abbr className="label-short" title="Points de réputation">PtdR</abbr>
              </dt>
              <dd>
                {character.ptdr.toLocaleString("fr-FR")}
                {(own || master) && (
                  <button type="button" className="link-button ptdr-journal-open" aria-label="Journal des PtdR" title="Journal des PtdR" onClick={() => setReadingPtdr(true)}>🧾</button>
                )}
              </dd>
              {character.capstick && <><dt>🌀 Capstick</dt><dd>obtenu{(character.capstickUpgrades ?? 0) > 0 ? ` (${capstickUpgradeLabel(character.capstickUpgrades ?? 0)})` : ""}</dd></>}
              {/* The badges won, plainly (demand of 27/12/2026); the type of the Bracelet Téra chosen among theirs. */}
              {(character.badges?.length ?? 0) > 0 && (
                <>
                  <dt>🏅 Badges</dt>
                  {/* Their illustrations while the buttons are emojis, their names when they are written in full. */}
                  <dd className="badge-list">
                    {buttonLabels === "label"
                      ? orderedBadges(character.badges).join(", ")
                      // A click shows it large, as the illustration of a Pokémon in the Pokédex (demand of 27/12/2026).
                      : orderedBadges(character.badges).map((badge) => (
                        <Zoomable key={badge} label={`Badge ${badge}`} large={<img className="badge-zoomed" src={badgeImage(badge, 512) ?? ""} alt={`Badge ${badge}`} referrerPolicy="no-referrer" />}>
                          <BadgePicture badge={badge} shown />
                        </Zoomable>
                      ))}
                  </dd>
                </>
              )}
              {character.teraType && <><dt>💎 Type Téra</dt><dd className="tera-type"><TypeIcon type={character.teraType} round /> {character.teraType}</dd></>}
              <dt>🗺️ Tables</dt>
              <dd>{tableNames.length === 0 ? "—" : tableNames.join(", ")}</dd>
            </dl>
            {character.sheet.story.trim() && (
              <>
                <h3 className="sheet-story-title">📖 Histoire</h3>
                <p className="sheet-text">{character.sheet.story}</p>
              </>
            )}
          </div>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </section>
      )}

      <section className="panel" aria-labelledby="sheet-team">
        <header className="sheet-header">
          <h2 id="sheet-team">Équipe</h2>
          <div className="sheet-actions">
            {mayLevelUp && team.length > 0 && (
              <button type="button" className="secondary" disabled={busy} onClick={() => levelUp(1)}>⬆️ Monter toute l'équipe d'un niveau</button>
            )}
            {/* The loss of a level next to the rise, before the box that lets the player rise (demand of 27/12/2026). */}
            {master && team.length > 0 && (
              <button type="button" className="secondary" disabled={busy} aria-label="Faire redescendre toute l'équipe d'un niveau" title="Faire redescendre toute l'équipe d'un niveau" onClick={() => levelUp(-1)}>⬇️</button>
            )}
            {/* Questionnaire 80: a game master of the table turns the rise of the whole team off, player by player. */}
            {masterTable && !character.npc && !own && (
              <label className="checkbox team-level-up-switch">
                <input type="checkbox" checked={!lockedHere} disabled={busy} onChange={(event) => setTeamLevelUp(event.target.checked)} />
                Montée de l'équipe permise au joueur
              </label>
            )}
            {master && team.length > 0 && (
              <button type="button" className="secondary" disabled={busy} aria-label="Soigner l'équipe" title="Soigner l'équipe" onClick={healTeam}>💖</button>
            )}
            {team.length > 0 && <TeamViewChoice />}
          </div>
        </header>
        {own && !master && locked && <p className="hint">Un meneur de votre table a désactivé la montée de niveau de toute l'équipe.</p>}
        {/* A quiet advice, for who may raise the levels (29/12/2026): the XP of a spice makes it show sooner. */}
        {mayLevelUp && advice && <p className="hint level-advice">{levelAdviceText(advice)}</p>}
        <SheetNotices notices={notices} onDismiss={dismiss} />
        {team.length === 0 && <p className="empty">Aucun Pokémon dans l'équipe.</p>}
        <TeamView
          view={teamCard}
          strip={teamStrip}
          members={team.map((pokemon) => teamMember(pokemon, entries.get(pokemon.formId), character.expertise, master, items, character.teraType ?? null))}
          cardOf={cardOf}
          actions={teamActions}
        />
        {/* Caught while the team was full, without the Capstick: in their closed Ball until they go to the PC. */}
        {sealed.length > 0 && (
          <div className="stored-pokemon">
            <h3>🔒 Balls fermées <small>({sealed.length})</small></h3>
            {!character.capstick && <p className="hint">Capturés alors que l'équipe était complète : il faut le Capstick pour les envoyer au PC.</p>}
            <StoredList
              pokemon={sealed}
              labelOf={labelOf}
              emojiOf={(pokemon) => entries.get(pokemon.formId)?.emoji}
              busy={busy}
              onDigitize={(own || master) && character.capstick ? digitize : null}
              onRelease={own ? release : null}
            />
          </div>
        )}
        {stored.length > 0 && (
          <div className="stored-pokemon">
            <h3>💻 PC <small>({stored.length})</small></h3>
            <StoredList pokemon={stored} labelOf={labelOf} emojiOf={(pokemon) => entries.get(pokemon.formId)?.emoji} busy={busy} onDigitize={null} onRelease={own ? release : null} />
          </div>
        )}
      </section>

      <BagPanel
        adapter={adapter} character={character} own={own} masterTable={masterTable} contextTable={contextTable} tables={tables} labelOf={labelOf}
        stagesOf={(pokemon) => stagesOf.get(pokemon.id) ?? []}
        learnsCt={(pokemon, move) => ctLearnable(pokemon.formId, pokemon.sex, move)}
        onChanged={onChanged}
      />

      {readingPtdr && (
        <Suspense fallback={<div className="account-overlay"><p className="panel empty" role="status">Chargement du journal…</p></div>}>
          <PtdrJournal adapter={adapter} character={character} masterTable={masterTable} onChanged={onChanged} onClose={() => setReadingPtdr(false)} />
        </Suspense>
      )}
      {frame.handles}
    </div>
  );
}
