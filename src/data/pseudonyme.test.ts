import { describe, expect, it } from "vitest";
import { cleanPseudonyme, pseudonymeKey } from "./pseudonyme";

// `npm run test:db` checks besides that the database applies the very same rules (src/db/migrations.db.test.ts).
describe("the rules of a pseudonym", () => {
  it("gives the same key to pseudonyms that only differ by capitals, accents or spaces", () => {
    for (const same of ["Élodie Dupont", "elodie dupont", "  ÉLODIE \u00A0 DUPONT ", "E\u0301lodie\u3000Dupont", "Élodie \u200D Dupont"]) {
      expect(pseudonymeKey(same), JSON.stringify(same)).toBe("elodie dupont");
    }
    expect(pseudonymeKey("Elodie")).not.toBe(pseudonymeKey("Elodi"));
    expect(pseudonymeKey("Élodie Dupont")).not.toBe(pseudonymeKey("ÉlodieDupont"));
    // An emoji is the same with or without the invisible characters it is built with; another emoji is another one.
    expect(pseudonymeKey("⚔️Sacha")).toBe(pseudonymeKey("⚔Sacha"));
    expect(pseudonymeKey("🙂Sacha")).not.toBe(pseudonymeKey("🙃Sacha"));
    // One character at a time, as the database does: no other sigma at the end of a Greek word.
    expect(pseudonymeKey("ΣΑΣ")).toBe("σασ");
    expect(pseudonymeKey("")).toBe("");
    expect(pseudonymeKey(" \u200D ")).toBe("");
  });

  it("keeps a pseudonym as it was typed, without spaces around it nor doubled", () => {
    expect(cleanPseudonyme("  Chloé \u00A0  Dupont ")).toBe("Chloé Dupont");
    expect(cleanPseudonyme("⚔️Sacha")).toBe("⚔️Sacha");
    expect(cleanPseudonyme("Zo")).toBe("Zo");
    expect(cleanPseudonyme("a".repeat(30))).toBe("a".repeat(30));
    // Counted in characters: an emoji is one, though JavaScript stores it in two units.
    expect(cleanPseudonyme("🙂".repeat(30))).toBe("🙂".repeat(30));
  });

  it("refuses what cannot be seen", () => {
    for (const hidden of ["A\u200Blice", "Bo\nb", "tab\tici", "\u3164\u3164\u3164", "cé\u00ADsure", "braille\u2800", "sens\u202Einverse", "fin\uFEFF"]) {
      expect(() => cleanPseudonyme(hidden), JSON.stringify(hidden)).toThrow("Le pseudonyme contient un caractère invisible.");
    }
  });

  it("refuses less than 2 characters that count, and more than 30 characters", () => {
    for (const wrong of ["", "   ", "x", " x ", "🙂", "\u200D\u200D\u200D", "a".repeat(31), "🙂".repeat(31), "e\u0301".repeat(16)]) {
      expect(() => cleanPseudonyme(wrong), JSON.stringify(wrong)).toThrow("Le pseudonyme doit contenir de 2 à 30 caractères.");
    }
  });
});
