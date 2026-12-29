import { beforeAll, describe, expect, it } from "vitest";
import { RARE_ITEMS, UNIQUE_POCKETS } from "../domain/rules/uniqueItems";
import { isUnique, loadItems, type ItemsData } from "./itemsData";

// The list of the objects (src/data/items.json, written by scripts/import_objets.py): their pictures (demands of
// 28/12/2026) and the unique ones.

describe("the list of the objects", () => {
  let data: ItemsData;
  beforeAll(async () => { data = await loadItems(); });

  it("has a picture for each object, but those whose link is dead or missing in the workbook", () => {
    expect(data.items.filter((item) => !item.image).map((item) => item.name)).toEqual(["Lance électrique", "Masques"]);
    for (const item of data.items) {
      if (item.image) expect(item.image).toMatch(/^https:\/\//);
      // A picture found on a page (DeviantArt, Danbooru): the page is kept, with a small version of the picture.
      if (item.imageSource) expect([item.name, Boolean(item.image), Boolean(item.thumbnail)]).toEqual([item.name, true, true]);
      else expect(item.thumbnail).toBeUndefined();
    }
  });

  it("takes from the pages of DeviantArt their large image, not the reduced one", () => {
    const fromPages = data.items.filter((item) => item.imageSource?.startsWith("https://www.deviantart.com/"));
    expect(fromPages.map((item) => item.category)).toEqual(Array.from({ length: 11 }, () => "Balls"));
    for (const item of fromPages) {
      expect(item.image).toMatch(/^https:\/\/images-wixmp-[^/]+\.wixmp\.com\/.+\/v1\/fill\/w_\d+,h_\d+\/[^/]+-fullview\.\w+\?token=/);
      expect(item.thumbnail).toMatch(/^https:\/\/images-wixmp-[^/]+\.wixmp\.com\//);
      expect(item.thumbnail).not.toBe(item.image);
    }
    // The lures share one picture, found on its page of Danbooru; a file of Google Drive is shown by its identifier.
    const lures = data.items.filter((item) => item.category === "Leurres");
    expect(lures).toHaveLength(18);
    expect(new Set(lures.map((item) => item.image)).size).toBe(1);
    expect(lures[0].imageSource).toMatch(/^https:\/\/danbooru\.donmai\.us\/posts\/\d+$/);
    expect(data.byName.get("smartphone")?.image).toMatch(/^https:\/\/lh3\.googleusercontent\.com\/d\/[\w-]+$/);
  });

  it("knows the unique objects: the rare objects and the lures, of the list or put in their pockets by a game master", () => {
    // The names the base and the local mode know are those of the list.
    expect(data.items.filter((item) => item.category === "Objets rares").map((item) => item.name)).toEqual([...RARE_ITEMS]);
    for (const item of data.items) {
      expect([item.name, isUnique(data, item.name)]).toEqual([item.name, UNIQUE_POCKETS.includes(item.category)]);
      // Before the list is downloaded too, and whatever its case.
      expect([item.name, isUnique(null, item.name.toUpperCase())]).toEqual([item.name, UNIQUE_POCKETS.includes(item.category)]);
    }
    expect(isUnique(data, "CT Lance-Flammes")).toBe(false);
    expect(isUnique(data, "Leurres en vrac")).toBe(false);
    // An object of no list: its pocket tells it; one of the list keeps its own pocket.
    expect(isUnique(data, "Clé du phare")).toBe(false);
    expect(isUnique(data, "Clé du phare", "Objets rares")).toBe(true);
    expect(isUnique(data, "Appât doré", "Leurres")).toBe(true);
    expect(isUnique(data, "Carte au trésor", "Trésors")).toBe(false);
    expect(isUnique(data, "Poké Ball", "Objets rares")).toBe(false);
  });
});
