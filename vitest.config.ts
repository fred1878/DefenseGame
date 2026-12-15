import { defineConfig } from "vitest/config";
import fs from "node:fs";
import path from "node:path";

const TEST_GLOB = "src/**/*.test.ts";
/**
 * The economy simulator's suite is deliberately not part of this config: it
 * measures balance, so it belongs in the advisory `vitest.sim.config.ts`
 * (`npm run test:sim`) and must never gate a change. See ECONOMY_SIM.md.
 */
const SIM_TEST_GLOB = "src/sim/**/*.test.ts";
/**
 * Scene tests boot the real (vendored) Phaser build headless under jsdom +
 * node-canvas. Slower than the stub-based projects, so they live in their own
 * project and never share a worker with them.
 */
const SCENE_TEST_GLOB = "src/**/*.scene.test.ts";
const PHASER_STUB = path.resolve(import.meta.dirname, "src/test/phaserStub.ts");
const PHASER_REAL = path.resolve(
  import.meta.dirname,
  "node_modules/phaser/dist/phaser-defensegame.js",
);

/**
 * Test files that replace modules with `vi.mock` / `vi.doMock`. A mock only
 * applies if the module is not already cached, so these run isolated (one
 * module graph per file); every other file shares workers (`isolate: false`),
 * which skips ~200 ms of worker startup per file. Found by scanning, so a new
 * mocking test is isolated automatically.
 */
function mockingTestFiles(): string[] {
  const root = import.meta.dirname;
  return fs
    .globSync(TEST_GLOB, {
      cwd: root,
      exclude: [SCENE_TEST_GLOB, SIM_TEST_GLOB],
    })
    .filter((f) =>
      /\bvi\.(?:mock|doMock)\(/.test(
        fs.readFileSync(path.join(root, f), "utf8"),
      ),
    )
    .sort();
}
const MOCKING_TESTS = mockingTestFiles();

export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["src/test/bootPublicConfig.ts"],
    projects: [
      {
        extends: true,
        resolve: { alias: { phaser: PHASER_STUB } },
        test: {
          name: "shared",
          include: [TEST_GLOB],
          exclude: [...MOCKING_TESTS, SCENE_TEST_GLOB, SIM_TEST_GLOB],
          isolate: false,
        },
      },
      {
        extends: true,
        resolve: { alias: { phaser: PHASER_STUB } },
        test: { name: "isolated", include: MOCKING_TESTS },
      },
      {
        // Config Studio ships as plain browser scripts with no exports, so its
        // tests boot the real markup and drive the DOM (see the file header).
        // No game setup: nothing here reads public/data or Phaser.
        extends: true,
        test: {
          name: "config-editor",
          include: ["tools/**/*.test.ts"],
          // Builds the gitignored public/sample-data.js the tests boot.
          globalSetup: ["tools/config-editor/vitestGlobalSetup.ts"],
          setupFiles: [],
          environment: "jsdom",
          environmentOptions: { jsdom: { pretendToBeVisual: true } },
        },
      },
      {
        extends: true,
        resolve: { alias: { phaser: PHASER_REAL } },
        test: {
          name: "scenes",
          include: [SCENE_TEST_GLOB],
          environment: "jsdom",
          environmentOptions: {
            jsdom: { resources: "usable", pretendToBeVisual: true },
          },
          setupFiles: ["src/test/scene/sceneTestSetup.ts"],
          testTimeout: 30_000,
        },
      },
    ],
    coverage: {
      provider: "v8",
      // `json` feeds scripts/coverage-gaps.mjs (uncovered branches per file).
      reporter: ["text", "json-summary", "json", "html"],
      // A failing test otherwise ends the run before any report is written, so
      // the CI step that uploads `coverage/coverage-summary.json` found no file
      // (proof run 49025216477, 12 Dec 2026). Write the report anyway: it is
      // the only per-file evidence a red `verify` has, and it is 190 KB.
      reportOnFailure: true,
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        // Test scaffolding (fake scenes, fixtures, harnesses). It is exercised
        // by the tests, but it is not game code, and a new helper must not be
        // held to the new-module floor.
        "src/test/**",
        // Covered by the advisory sim suite, not by the gated run.
        "src/sim/**",
        "src/vite-env.d.ts",
        "src/bootstrap.ts",
        "src/gameMain.ts",
        // E2E-only adapters: measured by the separate adapter coverage job,
        // because their Playwright paths would dilute the unit-run totals.
        "src/scenes/defense/DefenseSceneE2ECombat.ts",
        "src/scenes/defense/DefenseSceneE2EHud.ts",
        "src/scenes/defense/DefenseSceneE2EObstacles.ts",
      ],
      // Scene files are covered by the real-Phaser `scenes` project, including
      // the E2E hooks that drive them.
      // Floors only ratchet up: add tests, never lower them.
      // Temporary drop (Nov 2026, approved by Peter) after the talent rework left
      // talent / defense spell code under-tested; functions are back at 97.5 and
      // lines at 98 (1 Dec 2026), and branches / statements still ratchet
      // toward 93 / 98.
      thresholds: {
        lines: 98,
        functions: 97.5,
        branches: 94,
        statements: 97,
        // The global number is an average: a save or economy module can be far
        // weaker than it and still leave the total above the floor. These hold
        // the paths where a wrong branch costs a player their save or gold at
        // their own measured level (1 Dec 2026).
        "src/core/save/**": {
          lines: 99,
          functions: 98,
          branches: 93,
          statements: 98,
        },
        "src/core/economyPolicy.ts": {
          lines: 99,
          functions: 99,
          branches: 95,
          statements: 85,
        },
        // Measured 14 Dec 2026 at 99.92 / 99.79 / 99.73 / 100: the floors sit
        // at that level, rounded down to a tenth.
        "src/combat/rules/**": {
          lines: 99.9,
          functions: 99.7,
          branches: 100,
          statements: 99.7,
        },
        // Measured 14 Dec 2026 at 99.79 / 99.82 / 99.38 / 100, same rule.
        "src/gear/**": {
          lines: 99.7,
          functions: 99.3,
          branches: 100,
          statements: 99.8,
        },
        // The talent runtime is the one area that already slipped once (the
        // Nov 2026 talent rework), and a wrong branch here silently changes
        // what a node does. Measured 14 Dec 2026 at 100 in all four, so every
        // floor is 100.
        "src/talents/**": {
          lines: 100,
          functions: 100,
          branches: 100,
          statements: 100,
        },
        "src/core/data/DataStore.ts": {
          lines: 96,
          functions: 88,
          branches: 85,
          statements: 94,
        },
        // The two largest areas used to sit below the global branch average,
        // and the average hid them: defense scenes were 87.3% and UI 91.4% on
        // 11 Dec 2026. Both reached 100% branches on 14 Dec 2026; the other
        // three metrics sit at their measured level, rounded to a tenth.
        "src/scenes/defense/**": {
          lines: 99.3,
          functions: 96.3,
          branches: 100,
          statements: 99.2,
        },
        "src/ui/**": {
          lines: 99.6,
          functions: 98.3,
          branches: 100,
          statements: 99.6,
        },
      },
    },
  },
});
