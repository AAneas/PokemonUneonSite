import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { repeat } from "./polling";

// The base read again and again (« Relecture de la base (sans temps réel) »): never while the tab is hidden, at once when
// it is shown again or when asked, one reading at a time.

describe("reading the base again and again", () => {
  let visibility: DocumentVisibilityState = "visible";
  const show = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event("visibilitychange"));
  };
  beforeEach(() => {
    visibility = "visible";
    vi.useFakeTimers();
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reads at once, then some time after each reading, until it is stopped", async () => {
    const read = vi.fn(async () => undefined);
    const { stop } = repeat(read, () => 3000);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2999);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(9000);
    expect(read).toHaveBeenCalledTimes(5);
    stop();
    await vi.advanceTimersByTimeAsync(9000);
    show("visible");
    expect(read).toHaveBeenCalledTimes(5);
  });

  it("reads nothing while the tab is hidden, and at once when it is shown again", async () => {
    const read = vi.fn(async () => undefined);
    const { stop } = repeat(read, () => 3000);
    await vi.advanceTimersByTimeAsync(0);
    show("hidden");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(1);
    show("visible");
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(read).toHaveBeenCalledTimes(3);
    stop();
  });

  it("reads once more after a reading during which it was asked to, and goes on after a failure", async () => {
    let answer: Array<(ok: boolean) => void> = [];
    const read = vi.fn(() => new Promise<void>((done, fail) => { answer.push((ok) => (ok ? done() : fail(new Error("hors ligne")))); }));
    const { again, stop } = repeat(read, () => 3000);
    again();
    again();
    // The reading going on may be older than what is to be read: one more, not two.
    expect(read).toHaveBeenCalledTimes(1);
    answer.shift()!(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    answer.shift()!(true);
    await vi.advanceTimersByTimeAsync(2999);
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(3);
    answer = [];
    stop();
  });

  it("waits to be asked when nothing goes on, and follows how fast things change", async () => {
    let every: number | null = null;
    const read = vi.fn(async () => undefined);
    const { again, stop } = repeat(read, () => every);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(1);
    every = 1000;
    again();
    await vi.advanceTimersByTimeAsync(2000);
    expect(read).toHaveBeenCalledTimes(4);
    every = null;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(5);
    stop();
  });
});
