/**
 * Several accounts of the browser (local mode) at once in a test, each as if in its own tab: a session is kept by tab
 * (localAdapter.ts), and a test has one tab only. The adapter of an account signs it in before each call; the calls of all
 * of them go one after the other, so that none runs with the session of another.
 */
import { emptySheet } from "../domain/character";
import { clockDay } from "../domain/rules/clock";
import type { AppUser, Character, OwnedPokemon, Table, TableMembership } from "../types";
import type { GameAdapter } from "./gameAdapter";
import { CHARACTERS_KEY, LocalAdapter } from "./localAdapter";
import { loadDrops } from "./zoneGoods";

const SESSION_KEY = "capture-styler.session";

export interface TestAccount {
  user: AppUser;
  adapter: GameAdapter;
}

/** The wild Pokémon of every zone leave nothing: for the tests that count what the bags hold. */
export async function withoutDrops(): Promise<void> {
  const drops = await loadDrops();
  for (const zone of Object.keys(drops)) drops[zone] = { die: 0, entries: [] };
}

export async function localAccounts(...pseudonymes: string[]): Promise<Record<string, TestAccount>> {
  const local = new LocalAdapter();
  const accounts: Record<string, TestAccount> = {};
  let last: Promise<unknown> = Promise.resolve();
  for (const pseudonyme of pseudonymes) {
    // Another tab: the one before stays signed in, so its account counts as connected.
    const user = await local.signUp(pseudonyme, "");
    const session = sessionStorage.getItem(SESSION_KEY)!;
    accounts[pseudonyme] = {
      user,
      adapter: new Proxy(local, {
        get(target, key) {
          const value = Reflect.get(target, key) as unknown;
          if (typeof value !== "function") return value;
          if (String(key).startsWith("subscribe")) return value.bind(target);
          return (...given: unknown[]) => {
            const next = last.then(() => {
              sessionStorage.setItem(SESSION_KEY, session);
              return value.apply(target, given) as unknown;
            });
            last = next.catch(() => undefined);
            return next;
          };
        },
      }) as GameAdapter,
    };
  }
  return accounts;
}

/** A table led by an account, with a character for each of the others: its first Pokémon is the one given. */
export async function tableOf(accounts: Record<string, TestAccount>, leader: string, players: Record<string, { name: string; pokemonId: string; nickname?: string }>): Promise<{
  tableId: string; characters: Record<string, Character>; tables: Table[]; memberships: TableMembership[];
}> {
  const { adapter, user } = accounts[leader];
  const table = await adapter.createTable(user.id, "Uneon");
  const characters: Record<string, Character> = {};
  for (const [pseudonyme, { name, pokemonId, nickname = "" }] of Object.entries(players)) {
    const player = accounts[pseudonyme];
    if (pseudonyme !== leader) await player.adapter.joinTable(player.user.id, table.inviteCode);
    const draft = await player.adapter.createCharacter({ tableId: table.id });
    await player.adapter.saveCharacter(draft.id, { ...emptySheet(table.id), name, starter: { pokemonId, nickname, sex: "f", shiny: false } });
    characters[name] = await player.adapter.completeCharacter(draft.id, { 5: ["Charge"] });
  }
  return { tableId: table.id, characters, ...await adapter.listTables(user.id) };
}

/** The object on the ground of the zone where a table is, this game day, from now on. */
export function layOnGround(tableId: string, item: string): void {
  const read = <T>(key: string) => JSON.parse(localStorage.getItem(key) ?? "[]") as T[];
  const table = read<{ id: string; zone: string; clock: number; dayStart?: number }>("capture-styler.tables").find((one) => one.id === tableId)!;
  const here = { tableId, zone: table.zone, day: clockDay(table.clock, table.dayStart) };
  const others = read<typeof here>("capture-styler.map-items").filter((one) => one.tableId !== tableId || one.zone !== here.zone || one.day !== here.day);
  localStorage.setItem("capture-styler.map-items", JSON.stringify([...others, { id: crypto.randomUUID(), ...here, item, takenAt: null, takenBy: null }]));
}

/** A Pokémon put in the team of a character, whatever the rules say. */
export function giveLocalPokemon(characterId: string, pokemon: Partial<OwnedPokemon> & Pick<OwnedPokemon, "formId" | "slot">): void {
  const rows = JSON.parse(localStorage.getItem(CHARACTERS_KEY)!) as Array<{ id: string; pokemon: OwnedPokemon[] }>;
  rows.find((row) => row.id === characterId)!.pokemon.push({
    id: crypto.randomUUID(), nickname: "", sex: "m", level: 50, hp: null, status: null, shiny: false, moves: ["Charge"],
    heldItem: null, starter: false, region: "", createdAt: new Date().toISOString(), ...pokemon,
  });
  localStorage.setItem(CHARACTERS_KEY, JSON.stringify(rows));
}
