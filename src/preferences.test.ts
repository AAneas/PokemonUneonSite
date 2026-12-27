import { afterEach, describe, expect, it } from "vitest";
import { currentFontSize, currentVolume, DEFAULT_FONT_SIZE, DEFAULT_VOLUME, isFontSize, MAX_FONT_SIZE, MIN_FONT_SIZE, isVolume, setFontSize, setVolume, subscribePreferences } from "./preferences";

const scale = () => document.documentElement.style.getPropertyValue("--font-scale");

describe("size of the texts and volume of the sounds", () => {
  afterEach(() => {
    setFontSize(DEFAULT_FONT_SIZE);
    setVolume(DEFAULT_VOLUME);
    localStorage.clear();
  });

  it("starts with the size the site was drawn with, and the whole volume", () => {
    expect(currentFontSize()).toBe(100);
    expect(currentVolume()).toBe(100);
    expect(scale()).toBe("");
  });

  it("puts the size chosen on the root element, where the stylesheet multiplies every size by it", () => {
    setFontSize(130);
    expect(currentFontSize()).toBe(130);
    expect(scale()).toBe("1.3");
    // Kept for this browser: `index.html` applies it before the first paint.
    expect(localStorage.getItem("pokemon-uneon:font-size")).toBe("130");
    setFontSize(85);
    expect(scale()).toBe("0.85");
    setFontSize(100);
    expect(scale()).toBe("");
  });

  it("only takes the sizes of its slider, from 80 to 150 % by 5, and a volume from 0 to 100", () => {
    expect([MIN_FONT_SIZE, MAX_FONT_SIZE]).toEqual([80, 150]);
    setFontSize(130);
    setFontSize(999);
    expect(currentFontSize()).toBe(100);
    setVolume(40);
    expect(currentVolume()).toBe(40);
    expect(localStorage.getItem("pokemon-uneon:volume")).toBe("40");
    setVolume(0);
    expect(currentVolume()).toBe(0);
    setVolume(-5);
    expect(currentVolume()).toBe(100);
    setVolume(12.5);
    expect(currentVolume()).toBe(100);
    expect([isFontSize(115), isFontSize(120), isFontSize(80), isFontSize(75), isFontSize(155), isFontSize(117), isFontSize("115")])
      .toEqual([true, true, true, false, false, false, false]);
    expect([isVolume(0), isVolume(100), isVolume(101), isVolume("50")]).toEqual([true, true, false, false]);
  });

  it("tells who listens, and follows what another tab chose", () => {
    let calls = 0;
    const stop = subscribePreferences(() => { calls += 1; });
    setVolume(60);
    expect(calls).toBe(1);
    localStorage.setItem("pokemon-uneon:font-size", "150");
    localStorage.setItem("pokemon-uneon:volume", "20");
    window.dispatchEvent(new StorageEvent("storage", { key: "pokemon-uneon:font-size" }));
    expect(currentFontSize()).toBe(150);
    expect(currentVolume()).toBe(20);
    expect(scale()).toBe("1.5");
    expect(calls).toBe(2);
    stop();
    setVolume(80);
    expect(calls).toBe(2);
    // A damaged value gives the default back.
    localStorage.setItem("pokemon-uneon:font-size", "énorme");
    localStorage.setItem("pokemon-uneon:volume", "");
    window.dispatchEvent(new StorageEvent("storage", { key: "pokemon-uneon:volume" }));
    expect(currentFontSize()).toBe(100);
    expect(currentVolume()).toBe(100);
  });
});
