// The data the database needs to check the players (base HP of the Pokémon, evolutions of their lines; see
// src/data/baseRules.ts) were written into the migration 0010 while it was not applied. It is now (26/12/2026), and
// an applied migration is never changed.
//
// The evolutions the Pokédex gives and 0010 lacks go into the migration 0011, between « -- <évolutions ajoutées> » and
// « -- </évolutions ajoutées> », while 0011 is not applied: this command writes them there, through the test that
// checks them (src/data/baseRules.test.ts, with WRITE_RULES=1). Once 0011 is applied, they go into a new migration, which
// the test is then pointed at. Base HP that change go into a new migration too: the test says so.
//
// The encounters of the zones (src/data/encounters.json) went into the migration 0011 too, between « -- <rencontres> »
// and « -- </rencontres> », through src/data/encounterRules.test.ts, then into the 0015 and the 0016. All are applied: they now go into the 0017,
// between the same markers, while it is not.
//
//   npm run rules:sql
import { spawnSync } from "node:child_process";

const result = spawnSync("npx", ["vitest", "run", "src/data/baseRules.test.ts", "src/data/encounterRules.test.ts"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, WRITE_RULES: "1" },
});
process.exit(result.status ?? 1);
