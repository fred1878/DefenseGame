import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * The economy simulator's own suite (`src/sim/**`). It lives in its own config
 * so it is **not** part of `npm test` / `npm run verify`: the sim describes the
 * balance, and a balance move (a new affix, a price tweak, extra affixes per
 * rarity) must never be a build failure. A red run here means "the sim thinks
 * the balance moved", which is a thing to read, not a thing to satisfy.
 *
 * Run with `npm run test:sim`, only when a sim run is explicitly requested:
 * nothing schedules it (only the hand-dispatched `sim.yml`). See
 * docs/ECONOMY_SIM.md.
 */
const PHASER_STUB = path.resolve(import.meta.dirname, "src/test/phaserStub.ts");

export default defineConfig({
  resolve: { alias: { phaser: PHASER_STUB } },
  test: {
    name: "sim",
    environment: "node",
    setupFiles: ["src/test/bootPublicConfig.ts"],
    include: ["src/sim/**/*.test.ts"],
    // Sim files swap the shared catalog via `loadSimData`, so give each file
    // its own module graph instead of sharing workers.
    isolate: true,
  },
});
