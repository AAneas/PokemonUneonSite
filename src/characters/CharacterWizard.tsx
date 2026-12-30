import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronIcon } from "../components/Icons";
import { LargePokemon } from "../components/LargePokemon";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { mapZoneId, RegionMap } from "../components/RegionMap";
import { Required } from "../components/Required";
import { TypeFilter } from "../components/TypeFilter";
import { getTypeGroup, TypeIcon } from "../components/TypeIcon";
import type { GameAdapter } from "../data/gameAdapter";
import { inPokedexOrder } from "../data/pokedexOrder";
import { requestOfficials, usePokedex } from "../data/pokemonData";
import { bestRank, byRank, nameRank, nameSearch, searchKey, textRank, type NameRank } from "../data/pokemonNames";
import zoneData from "../data/zones.json";
import {
  cleanHeight, DEFAULT_AGE, DEFAULT_SHELL, drawSex, GENDERS, genderOf, keptNickname, MISSING_LABELS, missingFields, movesByLevel, SCENARIOS,
  SEX_LABELS, SHEET_LIMITS, sexOptions, speciesName, withSexEmojis, withStarter, type MissingField,
} from "../domain/character";
import { log } from "../logger";
import { playNegative, playPositive } from "../sounds";
import type { Character, CharacterSheet, PokemonSex, Table, TableMembership } from "../types";
import type { PokemonEntry } from "../types/pokemon";
import { formatHeight, HeightField } from "./HeightField";
import { IllustrationPicker, illustrationSource } from "./Illustration";
import {
  evolutionLines, evolvedSpeciesName, isNewPreEvolution, namedSex, otherSexTwin, regionalForms, STARTER_CATEGORIES, starterBoxes, starterOf,
  starterOffered, STARTERS, starterVariant, startingMoves, talentOf, usePokemonEntries, withoutDayNight, type StarterBox, type StarterEntry,
} from "./pokemonInfo";
import { FixedSizeSwitch, portraitSizes, TrainerPortrait, useFixedSize } from "./TrainerPortrait";

/**
 * The creation of a character, in steps (DOCUMENT_CODAGE.md, §14 and S25): saved as a draft at each change, and in
 * the way of the rest of the site until it ends. The name of the trainer and the first Pokémon are required
 * (decision of 25/12/2026); when one is missing, it is marked and a negative sound is played.
 */

export const ZONES = zoneData as Array<{ id: string; name: string; emoji: string; kind: string }>;

/** « de Tropius », « d'Agrenon ». */
function ofName(name: string): string {
  return /^[aeiouyhâàäéèêëîïôöûüœ]/i.test(name) ? `d'${name}` : `de ${name}`;
}

const STEPS = [
  { key: "partie", label: "Partie" },
  { key: "pokemon", label: "Premier Pokémon" },
  { key: "dresseur", label: "Dresseur" },
  { key: "apparence", label: "Apparence" },
  { key: "fin", label: "Récapitulatif" },
] as const;
type Step = typeof STEPS[number]["key"];
/** The step where a missing field is filled. */
const STEP_OF: Record<MissingField, Step> = { name: "dresseur", starter: "pokemon" };
/** How long after the last change the draft is saved. */
const SAVE_DELAY = 600;
const SEX_EMOJIS: Record<PokemonSex, string> = { m: "♂️", f: "♀️" };
/**
 * The drafts saved during this visit, as last saved: one opened again is a creation taken up again, from what was
 * typed, even before the list of the characters is read again.
 */
const SAVED_DRAFTS = new Map<string, CharacterSheet>();

function reason(caught: unknown, fallback: string): string {
  return caught instanceof Error ? caught.message : fallback;
}

/** Each first Pokémon by its identifier: the form of day or of night of a box, when it is a first Pokémon itself. */
const STARTER_BY_OWN_ID = new Map(STARTERS.map((starter) => [starter.ids[0], starter]));

/** The forms a box shows: both of day and of night, or the first Pokémon alone. */
function boxForms(box: StarterBox): string[] {
  return box.day && box.night ? [box.day, box.night] : [box.starter.ids[0]];
}

/**
 * The first Pokémon in the order of the Pokédex: Uneon and Sinnoh as their list, the official ones by family
 * (Pichu at the place of Pikachu); every list by the national numbers when « Ordre officiel » is ticked.
 */
function ordered(starters: readonly StarterEntry[], official: boolean): StarterEntry[] {
  return (["uneon", "official", "sinnoh"] as const).flatMap((category) => {
    const list = starters.filter((starter) => starter.category === category);
    if (!official && category !== "official") return list;
    return inPokedexOrder(list.map((starter) => ({ sourceId: starter.ids[0], starter })), official).map((item) => item.starter);
  });
}

/**
 * Every origin at once (decision of 26/12/2026): each species with its forms beside it, the official one first, then
 * that of Uneon, then that of Sinnoh (Bulbizarre, Bulbizarre of Uneon, Salamèche…). The Pokémon made for this
 * role-play alone (Packdeux), whose numbers follow every official one, end the list.
 */
function interleaved(starters: readonly StarterEntry[], official: boolean): StarterEntry[] {
  const byOrigin = (["official", "uneon", "sinnoh"] as const).flatMap((category) => starters.filter((starter) => starter.category === category));
  return inPokedexOrder(byOrigin.map((starter) => ({ sourceId: starter.ids[0], starter })), official).map((item) => item.starter);
}

/** The names of the species of the official games: a form of this role-play of one of them tells its region. */
function useOfficialNames(): ReadonlySet<string> {
  const { pokedex } = usePokedex();
  return useMemo(() => new Set([
    ...pokedex.filter((pokemon) => pokemon.category === "official").map((pokemon) => speciesName(pokemon.nameFr)),
    ...STARTERS.filter((starter) => starter.category === "official").map((starter) => speciesName(starter.pokedexName)),
  ]), [pokedex]);
}

/** The region of a form of this role-play, after its name: « de Uneon », « de Sinnoh » (decision of 26/12/2026). */
function regionOf(starter: StarterEntry): string {
  return starter.category === "sinnoh" ? "de Sinnoh" : "de Uneon";
}

/**
 * What the form of a first Pokémon is, in the window of the regional forms: its region is told only when the official
 * games have a Pokémon of that name (« Muciole de Uneon », but « Petiplant »).
 */
function formLabel(starter: StarterEntry, officialNames: ReadonlySet<string>): string {
  if (starter.category === "official" || !officialNames.has(speciesName(starter.pokedexName))) return withSexEmojis(starter.pokedexName);
  return `${starter.pokedexName} ${regionOf(starter)}`;
}

/**
 * What a new pre-evolution is called until the mouse goes over it: « Pré-évolution de Tropius de Uneon ». The region
 * is told only when the official games have a Pokémon of that name (Muciole, but not Agrenon).
 */
function preEvolutionLabel(starter: StarterEntry, officialNames: ReadonlySet<string>): string {
  const evolved = evolvedSpeciesName(starter);
  if (!evolved) return "Pré-évolution";
  const region = officialNames.has(evolved) ? ` ${regionOf(starter)}` : "";
  return `Pré-évolution ${ofName(evolved)}${region}`;
}

/**
 * The window that offers the forms of this role-play of an official first Pokémon (decision of 26/12/2026). Those of
 * this role-play stay a surprise until the mouse goes over them (or the keyboard reaches them): a « ? » in a circle
 * instead of their artwork, no type, and « Pré-évolution de … » instead of the name of a new pre-evolution.
 */
function RegionalFormDialog({ official, forms, entries, onPick }: {
  official: StarterEntry;
  forms: StarterEntry[];
  entries: Map<string, PokemonEntry>;
  onPick: (starter: StarterEntry) => void;
}) {
  const officialNames = useOfficialNames();
  const choices = [official, ...forms];
  const several = forms.length > 1;
  return (
    <div className="account-overlay">
      <div className="panel regional-forms" role="dialog" aria-modal="true" aria-labelledby="regional-forms-title">
        <h2 id="regional-forms-title">{several ? "Des formes régionales" : "Une forme régionale"}</h2>
        <p>
          Dans ce jeu de rôle, il existe {several ? "des formes régionales" : "une forme régionale"} de {withSexEmojis(official.pokedexName)}.
          <br />
          Quelle forme voulez-vous pour votre Pokémon ?
        </p>
        {/* Four forms: two rows of two. */}
        <ul className={`regional-form-list${choices.length === 4 ? " two-by-two" : ""}`}>
          {choices.map((choice) => {
            const entry = entries.get(choice.ids[0]);
            const mystery = choice.category !== "official";
            const hiddenName = mystery && isNewPreEvolution(choice) ? preEvolutionLabel(choice, officialNames) : null;
            const art = entry
              ? <PokemonArtwork pokemon={entry} className="starter-art" thumbnail={96} interactive={false} />
              : <span className="pokemon-art-placeholder starter-art" aria-hidden="true">?</span>;
            return (
              <li key={choice.ids[0]}>
                <button type="button" className={`starter-choice${mystery ? " mystery" : ""}`} onClick={() => onPick(choice)}>
                  {mystery ? (
                    <span className="mystery-art">
                      <span className="mystery-mark when-hidden" aria-hidden="true">?</span>
                      <span className="when-shown">{art}</span>
                    </span>
                  ) : art}
                  {hiddenName ? (
                    <span className="starter-name">
                      <span className="when-hidden">{hiddenName}</span>
                      <span className="when-shown">{formLabel(choice, officialNames)}</span>
                    </span>
                  ) : <span className="starter-name">{formLabel(choice, officialNames)}</span>}
                  <span className={`starter-types${mystery ? " when-shown-types" : ""}`}>{choice.types.map((type) => <TypeIcon key={type} type={type} />)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function StarterPicker({ sheet, onChange, missing, officialsOnly, discoveries, master, sinnohVisited }: {
  sheet: CharacterSheet;
  onChange: (sheet: CharacterSheet) => void;
  missing: boolean;
  /** The very first character of a player starts from the official list, then chooses a regional form. */
  officialsOnly: boolean;
  discoveries: ReadonlySet<string>;
  master: boolean;
  /** Whether one of the tables of the player went to Sinnoh: the origin « Sinnoh » is offered only then. */
  sinnohVisited: boolean;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<StarterEntry["category"] | "all">("all");
  const [officialOrder, setOfficialOrder] = useState(false);
  const [excludedTypes, setExcludedTypes] = useState<ReadonlySet<string>>(() => new Set());
  const [regional, setRegional] = useState<{ official: StarterEntry; forms: StarterEntry[] } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  // The official Pokémon carry the share of females of each species, and the artworks of the official forms.
  useEffect(() => requestOfficials(), []);
  useEffect(() => {
    if (!zoomed) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setZoomed(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [zoomed]);
  const chosenId = sheet.starter?.pokemonId ?? "";
  const chosen = chosenId ? starterOf(chosenId) : undefined;
  // Every first Pokémon the table allows; the very first character of a player lists the official ones only.
  const allowed = useMemo(() => STARTERS.filter((starter) => starterOffered(starter, discoveries, master)), [discoveries, master]);
  const offered = useMemo(() => allowed.filter((starter) => !officialsOnly || starter.category === "official"), [allowed, officialsOnly]);
  // Every origin at once: the forms of a species side by side, each telling its region.
  const mixed = category === "all" && !officialsOnly;
  const list = useMemo(() => (mixed ? interleaved(offered, officialOrder) : ordered(offered, officialOrder)), [offered, officialOrder, mixed]);
  const officialNames = useOfficialNames();
  const { pokedex, officials } = usePokedex();
  const pokedexById = useMemo(() => new Map(pokedex.map((pokemon) => [pokemon.id, pokemon])), [pokedex]);
  // What each one evolves into, along its own line: « rb » finds Abo, which becomes Arbok.
  const lines = useMemo(() => evolutionLines(pokedex), [pokedex]);
  // The forms of day and of night of a Pokémon share one box (decision of 27/12/2026).
  const boxes = useMemo(() => starterBoxes(list), [list]);
  // The types of a form: those of the list for a first Pokémon, of the Pokédex for the other form of one.
  const typesOf = useCallback(
    (id: string) => STARTER_BY_OWN_ID.get(id)?.types ?? pokedexById.get(id)?.types ?? [],
    [pokedexById],
  );
  // The types of the Pokémon offered; those without a picture of their own share one entry, as in the Pokédex.
  const types = useMemo(
    () => [...new Set(offered.flatMap((starter) => starter.types.map(getTypeGroup)))].sort((a, b) => a.localeCompare(b, "fr")),
    [offered],
  );
  const categories = STARTER_CATEGORIES.filter((item) => item.value !== "sinnoh" || master || sinnohVisited);
  const found = useMemo(() => {
    const search = nameSearch(query);
    const shown = boxes.filter((box) => (officialsOnly || category === "all" || box.starter.category === category)
      && (excludedTypes.size === 0 || boxForms(box).some((id) => typesOf(id).some((type) => !excludedTypes.has(getTypeGroup(type))))));
    if (!search) return shown;
    // By its name in every language, its identifier, or the names of what it evolves into: the name itself first, then
    // those that start with the search, those that hold it, and last the near ones (a few wrong keys away, or heard the
    // same); at equal closeness, the language of the site, then English, then the other languages.
    const rank = (box: StarterBox): NameRank | null => {
      const forms = [...new Set([...boxForms(box), ...box.starters.map((starter) => starter.ids[0])])];
      if (forms.some((id) => searchKey(id) === search.plain)) return 0;
      return bestRank(forms.flatMap((id) => {
        const entry = pokedexById.get(id);
        const listed = STARTER_BY_OWN_ID.get(id);
        return [
          listed ? textRank(listed.pokedexName, search) : null,
          entry ? nameRank(entry, search) : null,
          ...(lines.get(id) ?? []).map((stage) => nameRank(stage, search)),
        ];
      }));
    };
    return byRank(shown, rank);
  }, [boxes, query, category, officialsOnly, excludedTypes, typesOf, pokedexById, lines]);
  const entries = usePokemonEntries([...found.flatMap(boxForms), ...(chosenId ? [chosenId] : [])]);
  const entry = chosenId ? entries.get(chosenId) : undefined;
  const starter = sheet.starter;
  // « Hippopotas mâle » is a male; its other sex is « Hippopotas femelle », when the player may take it (also when it
  // was chosen as the form of an official one, which the list of a first character lacks).
  const sexInName = chosen ? namedSex(chosen) : null;
  const twin = chosen ? otherSexTwin(chosen, allowed) : undefined;
  const sexes: PokemonSex[] = sexInName
    ? (["m", "f"] as const).filter((sex) => sex === sexInName || Boolean(twin))
    : sexOptions(entry?.species?.femaleRatio);

  // A sex the Pokémon cannot have is dropped; a Pokémon with one sex only, or whose name tells it, gets it. The sex is
  // always filled (decision of 26/12/2026): one nobody chose is drawn by the share of females of the species, once
  // the official Pokémon, which carry it, are there (or out of reach).
  const ratio = entry?.species?.femaleRatio;
  const ratioKnown = officials === "loaded" || officials === "failed";
  useEffect(() => {
    if (!starter) return;
    let sex = sexInName ?? (starter.sex && sexes.includes(starter.sex) ? starter.sex : sexes.length === 1 ? sexes[0] : null);
    if (sex === null && ratioKnown) sex = drawSex(ratio);
    if (sex !== starter.sex) onChange(withStarter(sheet, { sex }));
  }, [starter, sexInName, sexes.join(), ratio, ratioKnown, sheet, onChange]);

  function select(item: StarterEntry, sex?: PokemonSex, pokemonId = item.ids[0]) {
    const named = namedSex(item);
    // Another Pokémon: its sex is drawn anew, unless its name tells it or the player just chose it.
    const kept = pokemonId === chosenId ? starter?.sex ?? null : null;
    onChange(withStarter(sheet, { pokemonId, sex: named ?? sex ?? kept }));
  }

  /**
   * A box of both forms of day and of night: the one whose picture was clicked; elsewhere in the box, the form already
   * chosen in it, or else the one of day.
   */
  function chooseBox(box: StarterBox, clicked: EventTarget) {
    if (!box.day || !box.night) {
      choose(box.starter);
      return;
    }
    const picture = clicked instanceof Element ? clicked.closest(".starter-art") : null;
    const inBox = [box.day, box.night].includes(chosenId) ? chosenId : box.day;
    const pokemonId = picture?.classList.contains("night") ? box.night : picture?.classList.contains("day") ? box.day : inBox;
    select(STARTER_BY_OWN_ID.get(pokemonId) ?? box.starter, undefined, pokemonId);
  }

  function choose(item: StarterEntry) {
    select(item);
    if (!officialsOnly || item.category !== "official") return;
    const forms = regionalForms(item, discoveries, master);
    if (forms.length) setRegional({ official: item, forms });
  }

  function chooseSex(sex: PokemonSex) {
    if (sexInName && sex !== sexInName && twin) select(twin, sex);
    else onChange(withStarter(sheet, { sex }));
  }

  // A form of day or of night: its emoji beside the name, which takes the other one.
  const dayNight = chosen?.dayNight;
  const isDay = Boolean(dayNight?.day.includes(chosenId));
  const otherForm = dayNight ? (isDay ? dayNight.night[0] : dayNight.day[0]) : undefined;
  const otherEntry = otherForm ? entries.get(otherForm) : undefined;
  const otherName = otherEntry?.nameFr ?? (otherForm ? starterOf(otherForm)?.pokedexName : undefined) ?? "l'autre forme";
  // The official chosen stands for the regional form taken instead, which the list of the first character lacks.
  const chosenNational = chosen ? Number(/\d+/.exec(chosenId)?.[0] ?? 0) : 0;
  const chosenListed = found.some((box) => boxForms(box).includes(chosenId) || box.starters.some((item) => item.ids.includes(chosenId)));
  const variant = entry && starter ? starterVariant(entry, starter.sex, starter.shiny === true) : "normal";
  const shownName = entry?.nameFr ?? chosen?.pokedexName ?? "";

  return (
    <div className={`wizard-section${missing ? " missing" : ""}`}>
      <h2>Premier Pokémon</h2>
      <p className="hint">N'importe quel Pokémon non évolué, légendaire, fabuleux, paradoxe, ou Ultra-chimère, ni Type:0</p>
      {missing && <p className="error" role="alert">Choisissez le premier Pokémon de votre dresseur.</p>}
      <div className={`starter-filters${officialsOnly ? " officials-only" : ""}`}>
        <label>
          Rechercher
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nom ou numéro" />
        </label>
        {!officialsOnly && (
          <label>
            Origine
            <select value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
              {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        )}
        <TypeFilter types={types} excluded={excludedTypes} isMaster={master} onChange={setExcludedTypes} />
        {/* As in the Pokédex: pressed, the national numbers; a click again, the order of the families. */}
        <button
          type="button"
          className="order-toggle"
          aria-pressed={officialOrder}
          title={officialOrder ? "Revenir à l'ordre des familles" : "Trier par numéro national"}
          onClick={() => setOfficialOrder((current) => !current)}
        >
          Ordre officiel
        </button>
      </div>
      {/* Every Pokémon at once, its image loaded once the scroll brings it close, as in the lists of the Pokédex. */}
      <ul className="starter-list" aria-label="Pokémon de départ" data-lazy-scroll>
        {found.map((box) => {
          const item = box.starter;
          const id = item.ids[0];
          const forms = boxForms(box);
          const both = Boolean(box.day && box.night);
          const own = [...forms, ...box.starters.map((listed) => listed.ids[0])].includes(chosenId);
          // The form chosen, of day or of night; or, when it is not in the list, its official species.
          const selected = own || (!chosenListed && (
            Boolean(item.dayNight && [...item.dayNight.day, ...item.dayNight.night].includes(chosenId))
            || (officialsOnly && Number(/\d+/.exec(id)?.[0] ?? -1) === chosenNational)));
          // The types of the form chosen in the small sheet, of day until then; those of a picture under the mouse.
          const nightChosen = both && (chosenId === box.night || Boolean(item.dayNight?.night.includes(chosenId)));
          const art = (formId: string, side: string) => {
            const pokemon = entries.get(formId);
            return pokemon
              ? <PokemonArtwork key={formId} pokemon={pokemon} className={`starter-art${side}`} thumbnail={48} lazy interactive={false} />
              : <span key={formId} className={`pokemon-art-placeholder starter-art${side}`} aria-hidden="true">?</span>;
          };
          const name = mixed ? formLabel(item, officialNames) : withSexEmojis(item.pokedexName);
          const types = (formId: string, side: string) => (
            <span className={`starter-types${side}`}>{typesOf(formId).map((type) => <TypeIcon key={type} type={type} />)}</span>
          );
          return (
            <li key={box.key}>
              <button
                type="button"
                className={`starter-choice${selected ? " selected" : ""}${both ? " day-night" : ""}${nightChosen ? " night-chosen" : ""}`}
                aria-pressed={own}
                onClick={(event) => chooseBox(box, event.target)}
              >
                {both ? <span className="starter-arts">{art(box.day!, " day")}{art(box.night!, " night")}</span> : art(id, "")}
                <span className="starter-name">{both ? withoutDayNight(name) : name}</span>
                {both ? <>{types(box.day!, " day-types")}{types(box.night!, " night-types")}</> : types(id, "")}
              </button>
            </li>
          );
        })}
      </ul>
      {found.length === 0 && <p className="empty">Aucun Pokémon de départ ne correspond.</p>}

      {chosen && starter && (
        <div className="starter-details" aria-label="Pokémon choisi">
          {/* A click shows it large, as in the Pokédex; a click again closes it. */}
          {entry && (
            <div
              className="starter-details-zoom"
              role="button"
              tabIndex={0}
              aria-label={`Agrandir l'illustration de ${shownName}`}
              title="Agrandir"
              onClick={() => setZoomed(true)}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setZoomed(true); } }}
            >
              <PokemonArtwork pokemon={entry} variant={variant} className="starter-details-art" interactive={false} />
            </div>
          )}
          {entry && zoomed && (
            <div className="artwork-zoom" role="dialog" aria-modal="true" aria-label={`Illustration de ${shownName}`} onClick={() => setZoomed(false)}>
              <LargePokemon pokemon={entry} variant={variant} />
            </div>
          )}
          <div className="starter-details-fields">
            <h3 className="starter-details-title">
              <span>{withSexEmojis(shownName)}</span>
              {otherForm && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Prendre plutôt ${otherName}`}
                  title={`Forme de ${isDay ? "jour" : "nuit"} : prendre plutôt ${otherName}`}
                  onClick={() => onChange(withStarter(sheet, { pokemonId: otherForm }))}
                >
                  {isDay ? "☀️" : "🌙"}
                </button>
              )}
              {master && (
                <button
                  type="button"
                  className={`icon-button${starter.shiny ? " active" : ""}`}
                  aria-label="Chromatique"
                  title="Chromatique : force le 777 au d1000"
                  aria-pressed={starter.shiny === true}
                  onClick={() => onChange(withStarter(sheet, { shiny: !starter.shiny }))}
                >
                  🌟
                </button>
              )}
            </h3>
            <p className="starter-types">{(entry?.types ?? chosen.types).map((type) => <TypeIcon key={type} type={type} />)}</p>
            {talentOf(entry, true) && <p>Talent : {talentOf(entry, true)}</p>}
            <label htmlFor="starter-nickname">Surnom</label>
            <input
              id="starter-nickname"
              value={starter.nickname}
              maxLength={SHEET_LIMITS.nickname}
              placeholder={speciesName(chosen.name)}
              onChange={(event) => onChange(withStarter(sheet, { nickname: event.target.value }))}
            />
            <div className="sex-choices" role="radiogroup" aria-label="Sexe">
              {sexes.map((sex: PokemonSex) => (
                <label key={sex}>
                  <input type="radio" name="starter-sex" checked={starter.sex === sex} onChange={() => chooseSex(sex)} />
                  {SEX_LABELS[sex]}
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
      {regional && (
        <RegionalFormDialog
          official={regional.official}
          forms={regional.forms}
          entries={entries}
          onPick={(form) => {
            select(form);
            setRegional(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * Where the first Pokémon lives, to help write the story: its habitats in Uneon, the regions of the official games
 * for an official one. Only a hint, never kept (decision of 26/12/2026).
 */
function HabitatHint({ entry, name }: { entry: PokemonEntry | undefined; name: string }) {
  const [map, setMap] = useState(false);
  const closeMap = useCallback(() => setMap(false), []);
  if (!entry) return null;
  const official = entry.category === "official";
  const places = official
    ? entry.regions ?? []
    : [...new Set(entry.habitats
      .filter((habitat) => habitat.encounters.some((encounter) => !encounter.scenario && !encounter.postGame && !encounter.casino))
      .map((habitat) => habitat.zone))];
  // The zones of Uneon that the map frames; the regions of the official games are not on it.
  const framed = official ? [] : places.flatMap((place) => mapZoneId(place) ?? []);
  const icon = framed.length > 0
    ? (
      <button type="button" className="icon-button map-button" aria-label={`Voir sur la carte où vit ${name}`} title="Voir sur la carte" onClick={() => setMap(true)}>
        🗺️
      </button>
    )
    : <span aria-hidden="true">🗺️</span>;
  return (
    <p className="hint habitat-hint">
      {places.length
        ? <>{icon} Pour vous inspirer, {name} vit {official ? (places.length > 1 ? "dans ces régions" : "dans cette région") : (places.length > 1 ? "dans ces lieux" : "dans ce lieu")} : {places.join(", ")}.</>
        : <>{icon} Le Pokédex ne dit pas encore où vit {name}.</>}
      {map && <RegionMap zones={framed} label={`où vit ${name}`} onClose={closeMap} />}
    </p>
  );
}

/** Joins a table by its invitation code, typed or pasted, without leaving the creation (30/12/2026). */
function JoinTable({ adapter, userId, onJoined }: {
  adapter: GameAdapter;
  userId: string;
  onJoined: (table: Table) => Promise<void> | void;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [joinedName, setJoinedName] = useState("");
  // No `maxLength` on the field: it would cut a pasted code that starts with a space.
  const clean = (text: string) => text.trim().toUpperCase().slice(0, 8);

  async function join(value: string) {
    if (!value || busy) return;
    setError("");
    setJoinedName("");
    setBusy(true);
    try {
      const joined = await adapter.joinTable(userId, value);
      setCode("");
      setJoinedName(joined.name);
      await onJoined(joined);
    } catch (caught) {
      setError(reason(caught, "Impossible de rejoindre la table."));
    } finally {
      setBusy(false);
    }
  }

  async function paste() {
    let text: string;
    try {
      text = clean(await navigator.clipboard.readText());
    } catch {
      setError("Impossible de lire le presse-papiers.");
      return;
    }
    setCode(text);
    await join(text);
  }

  return (
    <form className="wizard-join" onSubmit={(event: FormEvent) => { event.preventDefault(); void join(code); }}>
      <label htmlFor="wizard-invite-code">Rejoindre une autre table : code d'invitation</label>
      <div className="invite-input-wrapper">
        <input id="wizard-invite-code" value={code} autoComplete="off" onChange={(event) => setCode(clean(event.target.value))} />
        <button type="button" className="paste-btn" title="Coller et rejoindre" aria-label="Coller et rejoindre" disabled={busy} onClick={() => { void paste(); }}>📝</button>
        <button type="submit" className="secondary" disabled={busy || !code}>Rejoindre</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {joinedName && !error && <p role="status">Vous avez rejoint « {joinedName} » : votre personnage y jouera.</p>}
    </form>
  );
}

export function CharacterWizard({ adapter, draft, tables, memberships, userId, characters = [], onFinished, onAbandoned, onTablesChanged }: {
  adapter: GameAdapter;
  draft: Character;
  tables: Table[];
  memberships: TableMembership[];
  userId: string;
  /** The characters of the account: the very first one of a player starts from the official Pokémon. */
  characters?: Character[];
  onFinished: (character: Character) => void;
  onAbandoned: () => void;
  /** A table was joined during the creation: the tables are to be read again. */
  onTablesChanged?: () => Promise<void> | void;
}) {
  const [start] = useState(() => SAVED_DRAFTS.get(draft.id) ?? draft.sheet);
  // A draft never saved yet: the age offered is kept, unless the player empties it (decision of 26/12/2026).
  const [fresh] = useState(() => draft.createdAt === draft.updatedAt && !SAVED_DRAFTS.has(draft.id));
  const [sheet, setSheet] = useState<CharacterSheet>(() => ({
    ...start,
    shell: start.shell || DEFAULT_SHELL,
    age: start.age || (fresh ? DEFAULT_AGE : ""),
  }));
  // A creation taken up again opens on the first step where something required is missing.
  const [step, setStep] = useState<Step>(() => {
    if (fresh) return "partie";
    const absent = new Set(missingFields(start).map((field) => STEP_OF[field]));
    return STEPS.find((item) => absent.has(item.key))?.key ?? "fin";
  });
  const [missing, setMissing] = useState<Set<MissingField>>(new Set());
  const [status, setStatus] = useState<"saved" | "pending" | "error">("saved");
  const [error, setError] = useState("");
  // Apart: a save that succeeds clears it, never the message of a missing field.
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  // The character just made, when its first Pokémon came out shiny: the player may refuse it.
  const [shinyOffer, setShinyOffer] = useState<Character | null>(null);
  // « Taille fixe », at the step « Apparence »: the Pokémon keeps its size, the trainer follows the slider of their height.
  // Switching, the one that followed the slider keeps the size it had (27/12/2026).
  const fixedSize = useFixedSize("pokemon");

  const latest = useRef(sheet);
  latest.current = sheet;
  const savedKey = useRef(JSON.stringify(start));
  const timer = useRef<number | undefined>(undefined);
  const saving = useRef<Promise<void>>(Promise.resolve());

  /** What is saved: an address of artwork only once it is one, the rest as typed. */
  const toSave = (value: CharacterSheet): CharacterSheet => ({ ...value, illustration: illustrationSource(value.illustration) ? value.illustration.trim() : "" });

  /** Saves the sheet as it is now, after the saves already asked; resolves once done (or failed). */
  const save = useCallback((): Promise<void> => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    const value = toSave(latest.current);
    const key = JSON.stringify(value);
    saving.current = saving.current.then(async () => {
      if (key === savedKey.current) return;
      try {
        await adapter.saveCharacter(draft.id, value);
        savedKey.current = key;
        SAVED_DRAFTS.set(draft.id, value);
        setStatus((current) => (current === "error" || JSON.stringify(toSave(latest.current)) === key ? "saved" : current));
        setSaveError("");
      } catch (caught) {
        setStatus("error");
        setSaveError(reason(caught, "Enregistrement impossible."));
      }
    });
    return saving.current;
  }, [adapter, draft.id]);

  useEffect(() => {
    if (JSON.stringify(toSave(sheet)) === savedKey.current) return;
    setStatus("pending");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void save(); }, SAVE_DELAY);
  }, [sheet, save]);
  // Leaving the page (signing out, another tab of the account) keeps what was typed.
  useEffect(() => () => { void save(); }, [save]);

  const change = useCallback((next: CharacterSheet) => {
    setSheet(next);
    setMissing((current) => {
      if (current.size === 0) return current;
      const still = new Set(missingFields(next).filter((field) => current.has(field)));
      return still.size === current.size ? current : still;
    });
  }, []);
  const field = <K extends keyof CharacterSheet>(key: K) => (value: CharacterSheet[K]) => change({ ...latest.current, [key]: value });

  const master = memberships.some((item) => item.userId === userId && item.role === "mj");
  // The very first character of a player: not an NPC, and none of theirs finished yet.
  const officialsOnly = !draft.npc && !characters.some((character) => !character.draft && !character.npc);
  // The tables a character may join: not those left without a game master; for an NPC, those the user leads.
  const eligible = tables.filter((table) => table.ownerId !== null
    && (!draft.npc || memberships.some((item) => item.tableId === table.id && item.userId === userId && item.role === "mj")));
  const table = tables.find((item) => item.id === sheet.tableId);
  // One of the tables of the player went to Sinnoh: its forms may be looked for (a game master sees them all).
  const sinnohVisited = tables.some((item) => item.discoveries?.includes("sinnoh"));
  const discoveries = useMemo(() => new Set(table?.discoveries ?? []), [table?.discoveries?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const starterEntries = usePokemonEntries(sheet.starter ? [sheet.starter.pokemonId] : []);
  const starterEntry: PokemonEntry | undefined = sheet.starter ? starterEntries.get(sheet.starter.pokemonId) : undefined;
  const starterName = speciesName(sheet.starter ? starterOf(sheet.starter.pokemonId)?.name ?? starterEntry?.nameFr ?? sheet.starter.pokemonId : "");

  async function finish() {
    const absent = missingFields(sheet);
    if (absent.length > 0) {
      setMissing(new Set(absent));
      setStep(STEP_OF[absent[0]]);
      setError("");
      playNegative();
      return;
    }
    setBusy(true);
    setError("");
    try {
      const starter = sheet.starter!;
      // A nickname equal to the name of the species is none: it follows the evolution.
      const nickname = keptNickname(starter.nickname, starterName);
      // The sex is never left empty (decision of 26/12/2026): the step of the Pokémon fills it, unless it was left
      // before the official Pokémon, which tell the share of females, were there.
      const named = starterOf(starter.pokemonId);
      const sex = starter.sex ?? (named ? namedSex(named) : null) ?? drawSex(starterEntry?.species?.femaleRatio);
      if (nickname !== starter.nickname || sex !== starter.sex) {
        latest.current = withStarter(sheet, { nickname, sex });
        setSheet(latest.current);
      }
      await save();
      if (savedKey.current !== JSON.stringify(toSave(latest.current))) return;
      const done = await adapter.completeCharacter(draft.id, movesByLevel((at) => startingMoves(starter.pokemonId, sex, at)));
      log("action", `Personnage créé : ${done.sheet.name}`);
      // Shiny by the d1000, or forced to 777 by a game master making their own character (Doc, Q78): it may be refused.
      if (done.pokemon[0]?.shiny) {
        setShinyOffer(done);
        return;
      }
      playPositive();
      onFinished(done);
    } catch (caught) {
      setError(reason(caught, "Création impossible."));
      playNegative();
    } finally {
      setBusy(false);
    }
  }

  async function abandon() {
    if (!window.confirm("Abandonner ce personnage ? Ce qui a été écrit sera perdu.")) return;
    window.clearTimeout(timer.current);
    setBusy(true);
    try {
      await saving.current;
      await adapter.deleteCharacter(draft.id);
      SAVED_DRAFTS.delete(draft.id);
      // Nothing left to save: the draft is gone.
      savedKey.current = JSON.stringify(toSave(latest.current));
      onAbandoned();
    } catch (caught) {
      setError(reason(caught, "Abandon impossible."));
    } finally {
      setBusy(false);
    }
  }

  async function answerShiny(keep: boolean) {
    if (!shinyOffer) return;
    setBusy(true);
    try {
      if (!keep) await adapter.refuseShiny(shinyOffer.pokemon[0].id);
      log("action", keep ? "Chromatique gardé" : "Chromatique refusé");
      playPositive();
      onFinished(keep ? shinyOffer : { ...shinyOffer, pokemon: shinyOffer.pokemon.map((pokemon, index) => index === 0 ? { ...pokemon, shiny: false } : pokemon) });
    } catch (caught) {
      setError(reason(caught, "Choix impossible."));
    } finally {
      setBusy(false);
    }
  }

  const index = STEPS.findIndex((item) => item.key === step);
  const missingAt = (key: Step) => [...missing].some((item) => STEP_OF[item] === key);
  const gender = genderOf(sheet.gender);
  const starter = sheet.starter;
  const sexEmoji = starter?.sex ? ` ${SEX_EMOJIS[starter.sex]}` : "";
  const starterArt = starterEntry && starter ? starterVariant(starterEntry, starter.sex, starter.shiny === true) : "normal";
  // The trainer and their Pokémon, each at their height: in the recap and where the illustration is chosen.
  const portraitPokemon = starterEntry ? { entry: starterEntry, variant: starterArt } : null;

  return (
    <section className="panel wizard" aria-labelledby="wizard-title">
      <header className="wizard-header">
        <h2 id="wizard-title">{draft.npc ? "Nouveau PNJ" : "Nouveau personnage"}</h2>
        <span className={`wizard-status ${status}`} role="status">
          {status === "saved" ? "Brouillon enregistré" : status === "pending" ? "Enregistrement…" : "Brouillon non enregistré"}
        </span>
      </header>
      <nav className="wizard-steps" aria-label="Étapes de la création">
        {STEPS.map((item, position) => (
          <button
            type="button"
            key={item.key}
            className={`wizard-step${item.key === step ? " current" : ""}${missingAt(item.key) ? " missing" : ""}`}
            aria-current={item.key === step ? "step" : undefined}
            onClick={() => setStep(item.key)}
          >
            {position + 1}. {item.label}
          </button>
        ))}
      </nav>

      {step === "partie" && (
        <div className="wizard-section">
          <h2>Partie</h2>
          <fieldset className="table-choices">
            <legend>Table où {draft.npc ? "ce PNJ joue" : "votre personnage joue"}</legend>
            {eligible.map((item) => (
              <label key={item.id}>
                <input type="radio" name="wizard-table" checked={sheet.tableId === item.id} onChange={() => field("tableId")(item.id)} />
                {item.name} — {SCENARIOS.find((scenario) => scenario.value === (item.scenario ?? "campagne"))?.label}
              </label>
            ))}
            <label>
              <input type="radio" name="wizard-table" checked={!sheet.tableId || !table} onChange={() => field("tableId")(null)} />
              {draft.npc ? "Aucune table pour l'instant" : "En recherche de partie (aucune table pour l'instant)"}
            </label>
          </fieldset>
          {/* An NPC plays only at a table the user leads: nothing to join for it. */}
          {!draft.npc && (
            <JoinTable
              adapter={adapter}
              userId={userId}
              onJoined={async (joined) => {
                field("tableId")(joined.id);
                await onTablesChanged?.();
              }}
            />
          )}
        </div>
      )}

      {step === "pokemon" && (
        <StarterPicker sheet={sheet} onChange={change} missing={missing.has("starter")} officialsOnly={officialsOnly} discoveries={discoveries} master={master} sinnohVisited={sinnohVisited} />
      )}

      {step === "dresseur" && (
        <div className="wizard-section">
          <h2>Dresseur</h2>
          <label htmlFor="trainer-name">Nom du dresseur <Required /></label>
          <input
            id="trainer-name"
            className={missing.has("name") ? "missing" : undefined}
            aria-invalid={missing.has("name") || undefined}
            aria-required="true"
            value={sheet.name}
            maxLength={SHEET_LIMITS.name}
            onChange={(event) => field("name")(event.target.value)}
          />
          {missing.has("name") && <p className="error" role="alert">Le nom du dresseur est obligatoire.</p>}
          <div className="wizard-row">
            <label>
              Âge
              <input value={sheet.age} maxLength={SHEET_LIMITS.age} placeholder={DEFAULT_AGE} onChange={(event) => field("age")(event.target.value)} />
            </label>
            <label>
              Genre
              <select value={sheet.gender} onChange={(event) => field("gender")(event.target.value as CharacterSheet["gender"])}>
                {GENDERS.map((item) => <option key={item.value} value={item.value}>{item.emoji} {item.label}</option>)}
              </select>
            </label>
          </div>
          <label htmlFor="trainer-story">Histoire du dresseur, du Pokémon, et de leur rencontre</label>
          <HabitatHint entry={starterEntry} name={starterEntry?.nameFr ?? starterName} />
          <textarea id="trainer-story" rows={6} value={sheet.story} maxLength={SHEET_LIMITS.story} onChange={(event) => field("story")(event.target.value)} />
        </div>
      )}

      {step === "apparence" && (
        <div className="wizard-section">
          <h2>Apparence</h2>
          {/* The trainer with their Pokémon at their feet, as in the recap; right under them, in the same frame, the
              height of the trainer, beside that of the Pokémon. */}
          <IllustrationPicker
            adapter={adapter}
            value={sheet.illustration}
            onChange={field("illustration")}
            master={master}
            gender={sheet.gender}
            preview={<TrainerPortrait adapter={adapter} illustration={sheet.illustration} trainerHeightCm={sheet.heightCm} pokemon={portraitPokemon} alt="Illustration choisie" height={220} fixed={fixedSize.fixed} kept={fixedSize.kept} />}
            below={(
              <HeightField
                value={sheet.heightCm ?? null}
                onChange={field("heightCm")}
                companion={starterEntry ? { name: starterName, heightCm: starterEntry.species?.heightCm ?? null } : null}
                after={portraitPokemon && (
                  <FixedSizeSwitch
                    value={fixedSize.fixed}
                    onChange={(next) => fixedSize.choose(next, portraitSizes(sheet.heightCm, portraitPokemon.entry.species?.heightCm, 220, fixedSize.fixed, fixedSize.kept))}
                    gender={sheet.gender}
                  />
                )}
              />
            )}
          />
        </div>
      )}

      {step === "fin" && (
        <div className="wizard-section">
          <h2>Récapitulatif</h2>
          <div className="wizard-recap">
            <TrainerPortrait adapter={adapter} illustration={sheet.illustration} trainerHeightCm={sheet.heightCm} pokemon={portraitPokemon} alt={`Illustration de ${sheet.name || "votre dresseur"}`} height={RECAP_HEIGHT} />
            <dl className="character-facts">
              <dt>Dresseur</dt>
              <dd className={missing.has("name") ? "missing" : undefined}>
                <span aria-label={gender.label} title={gender.label}>{gender.emoji}</span> {sheet.name || "[nom manquant]"}{sheet.age.trim() ? `, ${sheet.age.trim()}` : ""}
                {cleanHeight(sheet.heightCm) !== null && `, ${formatHeight(cleanHeight(sheet.heightCm)!)}`}
              </dd>
              <dt>Premier Pokémon</dt>
              <dd className={missing.has("starter") ? "missing" : undefined}>
                {starter
                  ? starter.nickname ? `${starter.nickname} (${starterName}${sexEmoji})` : `${starterName}${sexEmoji}`
                  : "à choisir"}
                {starter?.shiny ? " 🌟" : ""}
              </dd>
              <dt>Table</dt><dd>{table?.name ?? "aucune pour l'instant"}</dd>
            </dl>
          </div>
        </div>
      )}

      {saveError && <p className="error" role="alert">{saveError}</p>}
      {/* What is still missing, as it is filled. */}
      {missing.size > 0 && <p className="error" role="alert">Il manque {[...missing].map((item) => MISSING_LABELS[item]).join(" et ")}.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="wizard-nav">
        <button type="button" className="secondary with-chevron" disabled={index === 0} onClick={() => setStep(STEPS[index - 1].key)}>
          <ChevronIcon direction="left" /> Précédent
        </button>
        {index < STEPS.length - 1
          ? (
            <button type="button" className="secondary with-chevron" onClick={() => setStep(STEPS[index + 1].key)}>
              Suivant <ChevronIcon direction="right" />
            </button>
          )
          : <button type="button" className="primary" disabled={busy} onClick={() => { void finish(); }}>{draft.npc ? "Créer le PNJ" : "Créer le personnage"}</button>}
        <button type="button" className="link-button wizard-abandon" disabled={busy} onClick={() => { void abandon(); }}>Abandonner</button>
      </div>
      {/* The first Pokémon came out shiny (the d1000, or the 🌟 of a game master): the player keeps it or not. */}
      {shinyOffer && (
        <div className="account-overlay">
          <div className="panel shiny-offer" role="dialog" aria-modal="true" aria-labelledby="shiny-title">
            {starterEntry && <ShinyCompare entry={starterEntry} sex={shinyOffer.pokemon[0]?.sex ?? starter?.sex} />}
            <h2 id="shiny-title">Votre Pokémon de départ s'avère être chromatique, cela vous convient-il ?</h2>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="wizard-nav">
              <button type="button" className="primary" disabled={busy} onClick={() => { void answerShiny(true); }}>Oui</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => { void answerShiny(false); }}>Non</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * The first Pokémon that came out shiny, in the question asked about it: under the pointer, its usual colours, to
 * compare. A click shows it large, as in a sheet of the Pokédex, where the pointer does the same (only there: the
 * other large pictures of the site keep theirs). Both pictures are loaded at once, so that the pointer waits for none.
 */
function ShinyCompare({ entry, sex }: { entry: PokemonEntry; sex: PokemonSex | null | undefined }) {
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    if (!zoomed) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setZoomed(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [zoomed]);
  const pictures = (className: string | undefined, full: boolean) => (
    <span className="shiny-compare">
      <PokemonArtwork pokemon={entry} variant={starterVariant(entry, sex, true)} className={`shiny-compare-shiny ${className ?? ""}`} full={full} interactive={false} />
      <span className="shiny-compare-usual" aria-hidden="true">
        <PokemonArtwork pokemon={entry} variant={starterVariant(entry, sex, false)} className={className} full={full} interactive={false} />
      </span>
    </span>
  );
  return (
    <>
      <div
        className="starter-details-zoom"
        role="button"
        tabIndex={0}
        aria-label={`Agrandir l'illustration de ${entry.nameFr}`}
        title="Agrandir"
        onClick={() => setZoomed(true)}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setZoomed(true); } }}
      >
        {pictures("starter-details-art", false)}
      </div>
      {zoomed && (
        <div className="artwork-zoom" role="dialog" aria-modal="true" aria-label={`Illustration de ${entry.nameFr}`} onClick={() => setZoomed(false)}>
          <LargePokemon pokemon={entry} variant={starterVariant(entry, sex, true)}>{pictures(undefined, true)}</LargePokemon>
        </div>
      )}
    </>
  );
}

/** The height of the recap's portrait, in pixels, for the taller of the trainer and their Pokémon. */
const RECAP_HEIGHT = 260;


