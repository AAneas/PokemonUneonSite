import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Whatever its box, an artwork of a Pokémon keeps its proportions (demand of 01/01/2027): one rule says it, and no other undoes it.

describe("the artworks of the Pokémon", () => {
  it("are never stretched nor cut by the stylesheets", () => {
    const rules = globSync("src/**/*.css").flatMap((file) => [...readFileSync(file, "utf8").matchAll(/([^{}]*\.pokemon-artwork[^{}]*)\{([^{}]*)\}/g)]);
    expect(rules.length).toBeGreaterThan(10);
    expect(rules.some(([, selector, said]) => /(^|\n)\.pokemon-artwork $/.test(selector) && said.includes("object-fit: contain"))).toBe(true);
    expect(rules.filter(([, , said]) => /object-fit:(?!\s*contain)/.test(said)).map(([, selector]) => selector.trim())).toEqual([]);
  });
});
