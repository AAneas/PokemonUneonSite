import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tellClockStory } from "../data/clockTesting";
import { DAY_FORMS, hourForm, isDayNightForm } from "../data/dayForms";
import { evolutionHour } from "../data/evolution";
import { SupabaseAdapter, type TokenStorage } from "../data/supabaseAdapter";
import { emptySheet } from "../domain/character";
import { clockAt, clockDay, isNight, startClock } from "../domain/rules/clock";
import type { Character, Table } from "../types";
import { openTestDatabase, type TestDatabase } from "./testDatabase";

/**
 * Migration 0026: the clock of a table, its day and its night. The story is the one the local adapter is told (src/data/clockTesting.ts),
 * through the adapter of the site, with the role of the public key only; then what the site and the base each write down is compared.
 */

class Browser implements TokenStorage {
  private readonly items = new Map<string, string>();
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => { this.items.set(key, value); };
  removeItem = (key: string) => { this.items.delete(key); };
}

tellClockStory("the clock of a table of the base", async () => {
  const base = await openTestDatabase();
  const adapters = new Map<string, SupabaseAdapter>();
  return {
    async as(pseudonyme) {
      const known = adapters.get(pseudonyme);
      if (known) return known;
      const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
      await adapter.signUp(pseudonyme, "");
      adapters.set(pseudonyme, adapter);
      return adapter;
    },
    close: () => base.close(),
  };
});

describe("the rules of the hour the site and the base both write down", () => {
  let base: TestDatabase;
  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("are the same forms of day and night", async () => {
    const rows = await base.admin("select day_form, night_form, sex, day_types, night_types from public.day_night_forms()");
    expect(rows).toEqual(DAY_FORMS.map((pair) => ({
      day_form: pair.day, night_form: pair.night, sex: pair.sex ?? null, day_types: pair.dayTypes, night_types: pair.nightTypes,
    })));
    // For every Pokémon of the base, either sex or none, by day, by night or without a clock.
    const given = await base.admin(
      "select f.form_id as form, s.sex, n.night, public.hour_form(f.form_id, s.sex, n.night) as hour, public.changes_with_hour(f.form_id) as changes"
      + " from public.pokemon_forms f, (values ('m'), ('f'), (null)) s(sex), (values (true), (false), (null)) n(night)",
    );
    expect(given.length).toBeGreaterThan(10_000);
    const wrong = given.filter((row) => row.hour !== hourForm(row.form as string, row.sex as "m" | "f" | null, row.night === null ? null : row.night ? "nuit" : "jour")
      || row.changes !== isDayNightForm(row.form as string));
    expect(wrong).toEqual([]);
    expect(new Set(given.filter((row) => row.changes).map((row) => row.form)).size).toBe(59);
  });

  it("are the same base HP: those whose two forms differ are noted", async () => {
    const rows = await base.admin("select f.day_form, d.base_hp as day, n.base_hp as night from public.day_night_forms() f"
      + " left join public.pokemon_forms d on d.form_id = f.day_form left join public.pokemon_forms n on n.form_id = f.night_form");
    expect(rows.map((row) => [row.day_form, row.day === row.night ? undefined : [row.day, row.night]])).toEqual(DAY_FORMS.map((pair) => [pair.day, pair.hp]));
    expect(rows.every((row) => row.day !== null && row.night !== null)).toBe(true);
  });

  it("are the same hours: the start of a scenario, the night, the game day", async () => {
    for (const scenario of ["prologue1", "prologue2", "campagne"] as const) {
      expect((await base.admin("select public.start_clock($1) as clock", [scenario]))[0].clock).toBe(startClock(scenario));
    }
    const clocks = [1, 2, 365].flatMap((day) => Array.from({ length: 24 }, (_, hour) => clockAt(day, hour)));
    for (const start of [0, 6]) {
      const rows = await base.admin("select c as clock, public.clock_night(c) as night, public.clock_day(c, $2) as day from unnest($1::integer[]) c", [clocks, start]);
      expect(rows).toEqual(clocks.map((clock) => ({ clock, night: isNight(clock), day: clockDay(clock, start) })));
    }
  });

  it("are the same hours for each evolution by a level", async () => {
    const rows = await base.admin("select from_form, to_form, condition, public.evolution_hour(to_form, condition) as hour from public.allowed_evolutions where level is not null");
    expect(rows.length).toBeGreaterThan(500);
    expect(rows.filter((row) => row.hour !== evolutionHour(row.to_form as string, row.condition as string | null))).toEqual([]);
    expect(rows.filter((row) => row.hour !== null).map((row) => `${row.from_form} → ${row.to_form} : ${row.hour}`).sort()).toEqual([
      "0019A → 0020A : nuit", "0104 → 0105A : nuit", "0264Ga → 0862 : nuit", "0696 → 0697 : jour", "0698 → 0699 : nuit", "0734 → 0735 : jour",
      "0753 → 0754 : jour", "0971 → 0972 : nuit", "U203 → U981F : jour", "U203 → U981T : nuit", "U919 → U920H : jour", "U919 → U920N : nuit",
    ]);
  });
});

describe("what goes away while it is day at a table and night at the other", () => {
  let base: TestDatabase;
  const adapters = new Map<string, SupabaseAdapter>();
  const as = async (pseudonyme: string): Promise<SupabaseAdapter> => {
    const known = adapters.get(pseudonyme);
    if (known) return known;
    const adapter = new SupabaseAdapter(base.rpc, { storage: new Browser() });
    await adapter.signUp(pseudonyme, "");
    adapters.set(pseudonyme, adapter);
    return adapter;
  };
  /** A character whose first Pokémon has a form of day and one of night, hurt, at a table where it is day and at another where it is night. */
  const play = async (player: string, first: Table, second: Table): Promise<Character> => {
    const adapter = await as(player);
    for (const table of [first, second]) await adapter.joinTable((await adapter.currentUser())!.id, table.inviteCode).catch(() => undefined);
    const draft = await adapter.createCharacter({ npc: false, tableId: first.id });
    await adapter.saveCharacter(draft.id, { ...emptySheet(first.id), name: player, starter: { pokemonId: "U200J", nickname: "Feu", sex: "f", shiny: false } });
    await adapter.completeCharacter(draft.id, { 5: ["Charge"] });
    await adapter.setCharacterTable(draft.id, second.id, true);
    return (await adapter.listCharacters()).find((one) => one.id === draft.id)!;
  };
  beforeAll(async () => {
    base = await openTestDatabase();
  });
  afterAll(async () => {
    await base.close();
  });

  it("is deleted as before: a character, an account, a table", async () => {
    const master = await as("Meneuse");
    const owner = (await master.currentUser())!.id;
    const [day, night] = [await master.createTable(owner, "Jour"), await master.createTable(owner, "Nuit")];
    await master.setTableClock(night.id, clockAt(1, 22));
    const gone = await play("Éphémère", day, night);
    // The last table it came to is the one of the night.
    expect([gone.moment, gone.pokemon[0].formId]).toEqual(["nuit", "U200Nf"]);
    await (await as("Éphémère")).deleteCharacter(gone.id);
    expect(await base.admin("select id from public.characters where id = $1", [gone.id])).toEqual([]);
    await play("Éphémère", day, night);
    await (await as("Éphémère")).deleteAccount();
    expect(await base.admin("select c.id from public.characters c join public.profiles p on p.id = c.user_id where p.pseudonyme = 'Éphémère'")).toEqual([]);
    const stays = await play("Fidèle", day, night);
    await master.deleteTable(night.id);
    const [left] = await (await as("Fidèle")).listCharacters();
    expect(left).toMatchObject({ id: stays.id, moment: "jour", tableIds: [day.id] });
    expect(left.pokemon[0].formId).toBe("U200J");
  });

  it("keeps the HP of a restore point, whatever the hours went through on the way", async () => {
    const master = await as("Meneuse");
    const owner = (await master.currentUser())!.id;
    const [here, elsewhere] = [await master.createTable(owner, "Ici"), await master.createTable(owner, "Là-bas")];
    await master.setTableClock(elsewhere.id, clockAt(1, 22));
    const { id, pokemon: [{ id: pokemon }] } = await play("Voyageuse", elsewhere, here);
    await master.updatePokemon(here.id, pokemon, { level: 31 });
    for (const hp of [1, 7, 20, 33, 41]) {
      await master.setPokemonHp(here.id, pokemon, hp, "Feu");
      await master.levelUpTeam(here.id, id, 1, {});
      await master.levelUpTeam(here.id, id, -1, {});
      const before = (await (await as("Voyageuse")).listCharacters()).find((one) => one.id === id)!.pokemon[0];
      await master.evolvePokemon(here.id, pokemon, "U200J", "Feu", "Feu");
      const [point] = await master.listRestorePoints(here.id);
      await master.setTableClock(here.id, clockAt(3, 20));
      await master.setTableClock(elsewhere.id, clockAt(3, 9));
      await master.restoreTable(point.id);
      const after = (await (await as("Voyageuse")).listCharacters()).find((one) => one.id === id)!.pokemon[0];
      expect({ hp: after.hp, formId: after.formId }).toEqual({ hp: before.hp, formId: before.formId });
      // It lives by the clock of « Ici » again, the last one moved.
      await master.setTableClock(elsewhere.id, clockAt(1, 22));
      for (const hour of [13, 12]) await master.setTableClock(here.id, clockAt(1, hour));
    }
  });
});
