/**
 * The zones for the game master (demand of 29/12/2026), three tabs of the page of the trial fight, after the tabs
 * « ❗Rencontres », « Drops V1 »… and « Magasin V1 »… of the workbook: draw encounters of a place, read and roll the
 * objects its Pokémon leave, read what its shops sell. Nothing is saved: an encounter that counts starts from the
 * table of the characters.
 */
import { useEffect, useMemo, useState } from "react";
import { PokemonArtwork } from "../components/PokemonArtwork";
import { TypeIcon } from "../components/TypeIcon";
import {
  capstickRange, blockDie, currentSeason, drawEncounterSlot, encounterBlock, FAN_TITLE, fanRange, loadEncounters, PLACE_LABELS, rareForms,
  type EncounterBlock, type EncounterData, type EncounterDraw, type EncounterPeriod, type EncounterPlace, type EncounterSeason,
} from "../data/encounterRules";
import { itemEffectText, itemInfo, useItems } from "../data/itemsData";
import { evolvedForms } from "../data/localRules";
import { dropShare, FINDER_TITLE, loadDrops, loadShops, rollDrop, type DropRoll, type DropTable, type ZoneShops } from "../data/zoneGoods";
import { zoneLabel } from "../data/zoneNames";
import { drawSex, SEX_LABELS, SHINY_ROLL } from "../domain/character";
import { starterVariant, usePokemonEntries } from "../characters/pokemonInfo";
import { logError } from "../logger";
import { SCENARIOS } from "../domain/character";
import { CAPSTICK_CENTERS } from "../domain/rules/capture";
import type { PokemonSex, Scenario } from "../types";
import { SEASONS } from "./combatData";
import "./zoneSimulator.css";

/** As many as the tab of the workbook draws at once. */
const MOST_DRAWS = 6;
/** With the Charme Chroma, the highest result of the d1000 is a shiny too (DOCUMENT_CODAGE.md, « Rencontres »). */
const CHARM_ROLL = 1000;

const PLACE_EMOJIS: Record<EncounterPlace, string> = { herbes: "🥬", visible: "👀", eau: "💧" };

/** Data loaded when the tab opens: null meanwhile, « échec » when it could not be. */
function useLoaded<T>(load: () => Promise<T>): T | null | "échec" {
  const [data, setData] = useState<T | null | "échec">(null);
  useEffect(() => {
    let left = false;
    load().then((value) => { if (!left) setData(value); }, (error: unknown) => {
      logError("Données des zones illisibles", error);
      if (!left) setData("échec");
    });
    return () => { left = true; };
  }, [load]);
  return data;
}

function Loading({ failed }: { failed: boolean }) {
  return failed ? <p className="error" role="alert">Chargement impossible. Rechargez la page.</p> : <p className="loading">Chargement…</p>;
}

function ZoneSelect({ ids, value, onChange }: { ids: readonly string[]; value: string; onChange: (id: string) => void }) {
  return (
    <label>Lieu
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {ids.map((id) => <option key={id} value={id}>{zoneLabel(id)}</option>)}
      </select>
    </label>
  );
}

function CountSelect({ value, onChange }: { value: number; onChange: (count: number) => void }) {
  return (
    <label>Nombre
      <select value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {Array.from({ length: MOST_DRAWS }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}
      </select>
    </label>
  );
}

const shareText = (share: number, of: number) => `${(Math.round((1000 * share) / of) / 10).toLocaleString("fr-FR")} %`;
const rangeText = (min: number, max: number) => (min === max ? String(min) : `${min} à ${max}`);

function DropLine({ drop, die }: { drop: DropRoll; die: number }) {
  return (
    <>
      <strong>{drop.entry ? `${drop.entry.emoji} ${drop.entry.item}` : "Aucun objet"}</strong>
      <small className="zone-roll"> {drop.rolls.join(" puis ")} / {die}</small>
    </>
  );
}

interface Met extends EncounterDraw {
  key: number;
  /** The bonus range it fell in is that of the title Pokéfan, not that of the Capstick. */
  rare: boolean;
  sex: PokemonSex | null;
  shinyRoll: number;
  shiny: boolean;
  drop: DropRoll | null;
}

function EncounterTab({ data, drops, evolved }: { data: EncounterData; drops: Record<string, DropTable>; evolved: ReadonlySet<string> }) {
  const ids = Object.keys(data);
  const [zoneId, setZoneId] = useState(ids[0]);
  const [wantedPlace, setPlace] = useState<EncounterPlace>("herbes");
  const [period, setPeriod] = useState<EncounterPeriod>("jour");
  const [season, setSeason] = useState<EncounterSeason>(() => currentSeason());
  const [ended, setEnded] = useState(false);
  const [wantedType, setType] = useState("");
  const [capstick, setCapstick] = useState(0);
  const [wantedScenario, setScenario] = useState<Scenario>("campagne");
  const [charm, setCharm] = useState(false);
  const [finder, setFinder] = useState(false);
  const [fan, setFan] = useState(false);
  const [count, setCount] = useState(1);
  const [met, setMet] = useState<{ block: EncounterBlock; zoneId: string; list: Met[] } | null>(null);

  const zone = data[zoneId];
  const places = [...new Set(zone.blocks.map((block) => block.place))];
  const place = places.includes(wantedPlace) ? wantedPlace : places[0];
  // Some zones are met in some scenarios only.
  const scenarios = SCENARIOS.filter((one) => zone.blocks.some((each) => each.scenario === one.value));
  const scenario = scenarios.length === 0 || scenarios.some((one) => one.value === wantedScenario) ? wantedScenario : scenarios[0].value;
  const block = encounterBlock(zone, place, period, season, ended, scenario);
  const types = useMemo(() => [...new Set((block?.slots ?? []).flatMap((slot) => slot.types))].sort((a, b) => a.localeCompare(b, "fr")), [block]);
  const type = types.includes(wantedType) ? wantedType : "";
  const entries = usePokemonEntries(useMemo(() => [...(block?.slots ?? []), ...(met?.list.map((one) => one.slot) ?? [])].map((slot) => slot.pokemonId), [block, met]));
  const nameOf = (id: string) => entries.get(id)?.nameFr ?? id;
  const rare = useMemo(() => (fan && block?.place === "herbes" ? rareForms(data, zoneId, block, evolved) : new Set<string>()), [fan, data, zoneId, block, evolved]);
  const table = drops[zoneId];

  function draw() {
    if (!block) return;
    const list: Met[] = [];
    for (let index = 0; index < count; index += 1) {
      const drawn = drawEncounterSlot(block, type || null, capstick, Math.random, rare);
      if (!drawn) continue;
      const shinyRoll = Math.floor(Math.random() * CHARM_ROLL) + 1;
      list.push({
        ...drawn, key: index, rare: drawn.bonus && drawn.roll > blockDie(block) + capstickRange(block, type || null, capstick), sex: drawn.slot.femaleRatio === null ? null : drawSex(drawn.slot.femaleRatio),
        shinyRoll, shiny: shinyRoll === SHINY_ROLL || (charm && shinyRoll === CHARM_ROLL),
        drop: table ? rollDrop(table, finder) : null,
      });
    }
    setMet({ block, zoneId, list });
  }

  return (
    <>
      <p className="combat-intro">
        Tire au dé les Pokémon d'un lieu, comme l'onglet « Rencontres » du classeur : leur niveau, leur sexe, leur
        chromaticité et l'objet qu'ils laissent. Rien n'est enregistré : une vraie rencontre se lance depuis les
        personnages de la table.
      </p>
      <div className="combat-start zone-fields">
        <ZoneSelect ids={ids} value={zoneId} onChange={setZoneId} />
        {scenarios.length > 0 && (
          <label>Scénario
            <select value={scenario} onChange={(event) => setScenario(event.target.value as Scenario)}>
              {scenarios.map((one) => <option key={one.value} value={one.value}>{one.label}</option>)}
            </select>
          </label>
        )}
        <label>Milieu
          <select value={place} onChange={(event) => setPlace(event.target.value as EncounterPlace)}>
            {places.map((one) => <option key={one} value={one}>{PLACE_EMOJIS[one]} {PLACE_LABELS[one]}</option>)}
          </select>
        </label>
        <label>Moment
          <select value={period} onChange={(event) => setPeriod(event.target.value as EncounterPeriod)}>
            <option value="jour">Jour</option>
            <option value="nuit">Nuit</option>
          </select>
        </label>
        <label>Saison
          <select value={season} onChange={(event) => setSeason(event.target.value as EncounterSeason)}>
            {SEASONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label>Type cherché au Capstick
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">Aucun</option>
            {types.map((one) => <option key={one} value={one}>{one}</option>)}
          </select>
        </label>
        {type && (
          <label>Niveau du Capstick
            <select value={capstick} onChange={(event) => setCapstick(Number(event.target.value))}>
              {CAPSTICK_CENTERS.map((center, level) => <option key={level} value={level}>{center ? `Centre Ranger ${center.slice(1)}` : "Sans amélioration"}</option>)}
            </select>
          </label>
        )}
        <CountSelect value={count} onChange={setCount} />
        <label className="combat-check"><input type="checkbox" checked={ended} onChange={(event) => setEnded(event.target.checked)} /> Partie terminée</label>
        <label className="combat-check" title="1000 au d1000 donne aussi un chromatique"><input type="checkbox" checked={charm} onChange={(event) => setCharm(event.target.checked)} /> Charme Chroma</label>
        <label className="combat-check" title="Deux jets d'objet, le plus rare est gardé"><input type="checkbox" checked={finder} onChange={(event) => setFinder(event.target.checked)} /> Titre {FINDER_TITLE}</label>
        <label className="combat-check" title="Dans les hautes herbes, une plage bonus du dé donne un Pokémon rare : du quart des Pokémon évolués les moins probables, ou qui ne se trouve dans aucune autre zone"><input type="checkbox" checked={fan} onChange={(event) => setFan(event.target.checked)} /> Titre {FAN_TITLE}</label>
        <button type="button" className="primary" disabled={!block} onClick={draw}>🎲 Lancer</button>
      </div>
      {!block && <p className="combat-note">Rien ne se rencontre ici dans ces conditions.</p>}
      {met && (
        <section aria-label="Pokémon rencontrés" aria-live="polite">
          <p className="zone-caption">{zoneLabel(met.zoneId)} · {met.block.label}</p>
          <ul className="zone-met">
            {met.list.map((one) => {
              const entry = entries.get(one.slot.pokemonId);
              return (
                <li key={one.key} className="panel zone-met-one">
                  <span className="zone-met-art">
                    {entry ? <PokemonArtwork pokemon={entry} variant={starterVariant(entry, one.sex, one.shiny)} thumbnail interactive={false} /> : <span className="pokemon-art-placeholder" aria-hidden="true">?</span>}
                  </span>
                  <div>
                    <h3>{entry?.emoji} {nameOf(one.slot.pokemonId)}{one.sex && <span title={SEX_LABELS[one.sex]}> {one.sex === "m" ? "♂️" : "♀️"}</span>}{one.shiny && <span title="Chromatique"> ✨</span>} <small>{one.slot.pokemonId}</small></h3>
                    <p>Niv. {one.slot.level} {one.slot.types.map((each) => <TypeIcon key={each} type={each} />)}</p>
                    <p className="zone-roll">
                      Dé : {one.roll} / {one.faces}{one.bonus && ` · zone bonus du ${one.rare ? `titre ${FAN_TITLE}` : "Capstick"}`} · Chromaticité : {one.shinyRoll} / {CHARM_ROLL}
                    </p>
                    {one.slot.restricted && <p className="zone-roll">Capture impossible avant la dernière amélioration du Capstick.</p>}
                    {one.drop && <p>Objet laissé : <DropLine drop={one.drop} die={drops[met.zoneId].die} /></p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {block && (
        <section className="panel" aria-labelledby="zone-block-title">
          <h2 id="zone-block-title">{block.label}</h2>
          <p className="combat-note">
            Dé à {blockDie(block)} faces{capstickRange(block, type || null, capstick) > 0 && `, ${blockDie(block) + capstickRange(block, type, capstick)} avec le Capstick : au-delà de ${blockDie(block)}, un Pokémon de type ${type}`}
            {rare.size > 0 && `, ${blockDie(block) + capstickRange(block, type || null, capstick) + fanRange(block, rare)} avec le titre ${FAN_TITLE} : les derniers résultats donnent un Pokémon rare (⭐ dans la liste)`}.
          </p>
          <div className="zone-table-wrap">
            <table className="zone-table">
              <thead><tr><th scope="col">Dé</th><th scope="col">Chance</th><th scope="col">Pokémon</th><th scope="col">Niv.</th><th scope="col">Types</th></tr></thead>
              <tbody>
                {block.slots.map((slot) => (
                  <tr key={slot.min} data-sought={(type && slot.types.includes(type)) || undefined}>
                    <td>{rangeText(slot.min, slot.max)}</td>
                    <td>{shareText(slot.max - slot.min + 1, blockDie(block))}</td>
                    <td>{entries.get(slot.pokemonId)?.emoji} {nameOf(slot.pokemonId)}{rare.has(slot.pokemonId) && <span title={`Rare, pour le titre ${FAN_TITLE}`}> ⭐</span>}</td>
                    <td>{slot.level}</td>
                    <td>{slot.types.map((each) => <TypeIcon key={each} type={each} round />)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function DropTab({ data }: { data: Record<string, DropTable> }) {
  const ids = Object.keys(data);
  const items = useItems();
  const [zoneId, setZoneId] = useState(ids[0]);
  const [finder, setFinder] = useState(false);
  const [count, setCount] = useState(1);
  const [rolled, setRolled] = useState<{ zoneId: string; list: DropRoll[] } | null>(null);
  const table = data[zoneId];
  return (
    <>
      <p className="combat-intro">
        Les objets que laissent les Pokémon sauvages d'un lieu, comme les onglets « Drops » du classeur. Rien n'est
        enregistré : un objet obtenu s'ajoute dans le sac du personnage.
      </p>
      <div className="combat-start zone-fields">
        <ZoneSelect ids={ids} value={zoneId} onChange={setZoneId} />
        <CountSelect value={count} onChange={setCount} />
        <label className="combat-check" title="Deux jets, le plus rare est gardé"><input type="checkbox" checked={finder} onChange={(event) => setFinder(event.target.checked)} /> Titre {FINDER_TITLE}</label>
        <button type="button" className="primary" onClick={() => setRolled({ zoneId, list: Array.from({ length: count }, () => rollDrop(table, finder)) })}>🎲 Lancer</button>
      </div>
      {rolled && (
        <section aria-label="Objets tirés" aria-live="polite">
          <p className="zone-caption">{zoneLabel(rolled.zoneId)}</p>
          <ul className="zone-dropped">{rolled.list.map((drop, index) => <li key={index} className="panel"><DropLine drop={drop} die={data[rolled.zoneId].die} /></li>)}</ul>
        </section>
      )}
      <section className="panel" aria-labelledby="zone-drops-title">
        <h2 id="zone-drops-title">Objets de {zoneLabel(zoneId)}</h2>
        <p className="combat-note">Dé à {table.die} faces.</p>
        <div className="zone-table-wrap">
          <table className="zone-table">
            <thead><tr><th scope="col">Dé</th><th scope="col">Chance</th><th scope="col">Objet</th><th scope="col">Effet</th></tr></thead>
            <tbody>
              {table.entries.map((entry) => (
                <tr key={entry.min}>
                  <td>{rangeText(entry.min, entry.max)}</td>
                  <td>{shareText(dropShare(entry), table.die)}</td>
                  <td>{entry.emoji} {entry.item}</td>
                  <td className="zone-effect">{itemEffectText(itemInfo(items, entry.item))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function ShopTab({ data }: { data: Record<string, ZoneShops> }) {
  const ids = Object.keys(data);
  const items = useItems();
  const [zoneId, setZoneId] = useState(ids[0]);
  const [search, setSearch] = useState("");
  const { places, shops } = data[zoneId];
  const wanted = plain(search.trim());
  const estimated = shops.some((shop) => shop.entries.some((entry) => entry.estimated));
  return (
    <>
      <p className="combat-intro">
        Les endroits et les magasins d'un lieu, comme les onglets « Magasin » du classeur. À lire seulement : les
        personnages achètent et vendent depuis la page de leur table.
      </p>
      <div className="combat-start zone-fields">
        <ZoneSelect ids={ids} value={zoneId} onChange={setZoneId} />
        {shops.length > 0 && <label>Rechercher un objet<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>}
      </div>
      <section className="panel" aria-labelledby="zone-places-title">
        <h2 id="zone-places-title">Endroits de {zoneLabel(zoneId)}</h2>
        <ul className="zone-places">
          {places.map((place) => <li key={place.name}>{place.emoji} <strong>{place.name}</strong>{place.note && <span> · {place.note}</span>}</li>)}
        </ul>
      </section>
      {shops.length === 0 && <p className="combat-note">Aucun magasin dans le classeur pour ce lieu.</p>}
      {estimated && <p className="combat-note">≈ : prix absent du classeur, proposé d'après la puissance et l'effet de la capacité.</p>}
      {shops.map((shop) => {
        const shown = shop.entries.filter((entry) => plain(entry.item).includes(wanted));
        return (
          <section key={shop.name} className="panel" aria-label={shop.name}>
            <h2>🏪 {shop.name} <small>({shown.length})</small></h2>
            {shown.length === 0 ? <p className="empty">Aucun objet de ce nom.</p> : (
              <div className="zone-table-wrap">
                <table className="zone-table">
                  <thead><tr><th scope="col">Objet</th><th scope="col">Prix</th><th scope="col">Effet</th></tr></thead>
                  <tbody>
                    {shown.map((entry, index) => (
                      <tr key={`${entry.item}-${index}`}>
                        <td>{entry.emoji} {entry.item}</td>
                        <td className="zone-price">{entry.price === null ? "à fixer" : `${entry.estimated ? "≈ " : ""}${entry.price.toLocaleString("fr-FR")} PtdR`}</td>
                        <td className="zone-effect">{entry.pokemonId ? `Un Pokémon de niveau ${entry.level ?? 1}, sous sa forme de base${entry.shiny ? ", chromatique" : ""}` : itemEffectText(itemInfo(items, entry.item))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

const loadEncounterTab = () => Promise.all([loadEncounters(), loadDrops(), evolvedForms()]);

export type ZoneTool = "rencontres" | "drops" | "magasins";

export default function ZoneSimulator({ tool }: { tool: ZoneTool }) {
  return tool === "rencontres" ? <Encounters /> : tool === "drops" ? <Drops /> : <Shops />;
}

function Encounters() {
  const data = useLoaded(loadEncounterTab);
  return data === null || data === "échec" ? <Loading failed={data !== null} /> : <EncounterTab data={data[0]} drops={data[1]} evolved={data[2]} />;
}
function Drops() {
  const data = useLoaded(loadDrops);
  return data === null || data === "échec" ? <Loading failed={data !== null} /> : <DropTab data={data} />;
}
function Shops() {
  const data = useLoaded(loadShops);
  return data === null || data === "échec" ? <Loading failed={data !== null} /> : <ShopTab data={data} />;
}
