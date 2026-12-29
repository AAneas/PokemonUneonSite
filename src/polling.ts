/**
 * Reads the base again and again while the page is shown (DOCUMENT_CODAGE.md, « Relecture de la base (sans temps réel) »):
 * at once, then some time after the reading before ended; nothing while the tab is hidden, at once when it is shown again.
 */
export interface Repeated {
  /** Reads at once: after what the user just did, or when something is known to have changed. */
  again: () => void;
  stop: () => void;
}

/** How often a fight is read again while it goes on, and what else may have changed on the page. */
export const FIGHT_POLL_MS = 3000;
export const QUIET_POLL_MS = 10_000;

/** `every`: how long to wait after each reading; null: until `again`, or until the tab is shown again. */
export function repeat(read: () => Promise<unknown>, every: () => number | null): Repeated {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading = false;
  let asked = false;
  let stopped = false;
  const hidden = () => document.visibilityState === "hidden";

  async function run(): Promise<void> {
    clearTimeout(timer);
    if (stopped || hidden()) return;
    // The reading going on may be older than what is to be read.
    if (reading) {
      asked = true;
      return;
    }
    reading = true;
    do {
      asked = false;
      try {
        await read();
      } catch {
        // Read again the next time.
      }
    } while (asked && !stopped && !hidden());
    reading = false;
    const delay = every();
    if (!stopped && delay !== null) timer = setTimeout(() => { void run(); }, delay);
  }

  const shown = () => { void run(); };
  document.addEventListener("visibilitychange", shown);
  void run();
  return {
    again: () => { void run(); },
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", shown);
    },
  };
}
