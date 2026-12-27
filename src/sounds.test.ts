import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_VOLUME, setVolume } from "./preferences";
import { gainFor, playNegative, playPositive } from "./sounds";

/** The least of Web Audio that the sounds of the site use; it notes how loud each note starts. */
function fakeAudio() {
  const gains: number[] = [];
  let built = 0;
  class FakeAudioContext {
    state = "running";
    currentTime = 0;
    destination = {};
    constructor() { built += 1; }
    createOscillator() {
      return { type: "", frequency: { setValueAtTime: vi.fn() }, connect: (node: unknown) => node, start: vi.fn(), stop: vi.fn() };
    }
    createGain() {
      return {
        gain: { setValueAtTime: (value: number) => { gains.push(value); }, exponentialRampToValueAtTime: vi.fn() },
        connect: (node: unknown) => node,
      };
    }
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  return { gains, built: () => built };
}

describe("sounds of the site", () => {
  afterEach(() => {
    setVolume(DEFAULT_VOLUME);
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("plays a sound as loud as the volume of the site says", () => {
    expect(gainFor(0.08, 100)).toBeCloseTo(0.08);
    expect(gainFor(0.08, 50)).toBeCloseTo(0.04);
    expect(gainFor(0.08, 0)).toBe(0);
    // Out of its bounds, the volume counts as the nearest one.
    expect(gainFor(0.08, 250)).toBeCloseTo(0.08);
    expect(gainFor(0.08, -3)).toBe(0);
  });

  it("asks nothing of the browser at volume 0, then plays each note at the volume chosen", () => {
    const audio = fakeAudio();
    setVolume(0);
    playPositive();
    playNegative();
    expect(audio.built()).toBe(0);
    expect(audio.gains).toEqual([]);

    setVolume(50);
    playPositive();
    expect(audio.built()).toBe(1);
    expect(audio.gains).toHaveLength(3);
    audio.gains.forEach((gain) => expect(gain).toBeCloseTo(0.04));

    setVolume(100);
    playNegative();
    expect(audio.gains).toHaveLength(5);
    audio.gains.slice(3).forEach((gain) => expect(gain).toBeCloseTo(0.08));
  });
});
