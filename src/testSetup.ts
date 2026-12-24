import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Kept before any test replaces the timers with fake ones.
const realSetTimeout = globalThis.setTimeout;

// Hands control back to Node between two tests. A long file of synchronous tests otherwise never does, and vitest
// gives up on its own messages after a minute: "Timeout calling onTaskUpdate", reported as an error of the run.
afterEach(() => new Promise<void>((resolve) => { realSetTimeout(resolve, 0); }));
afterEach(cleanup);
