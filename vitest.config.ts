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
      reporter: ["text", "json-summary", "html"],
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        // Covered by the advisory sim suite, not by the gated run.
        "src/sim/**",
        "src/vite-env.d.ts",
        "src/bootstrap.ts",
        "src/gameMain.ts",
        "src/scenes/defense/DefenseSceneE2ECombat.ts",
        "src/scenes/defense/DefenseSceneE2EHud.ts",
        "src/scenes/defense/DefenseSceneE2EObstacles.ts",
        "src/appUpdate/apkInstallerPlugin.ts",
        "src/appUpdate/runCheckForUpdate.ts",
      ],
      // Scene files are covered by the real-Phaser `scenes` project; the ones
      // above are production entries, E2E-only adapters and Capacitor stubs.
      // Floors only ratchet up: add tests, never lower them.
      // Temporary drop (Nov 2026, approved by Peter) after the talent rework left
      // talent / defense spell code under-tested; functions are back at 97.5, and
      // the rest still ratchet toward 98 / 93 / 97.5.
      thresholds: {
        lines: 97.8,
        functions: 97.5,
        branches: 92,
        statements: 97,
      },
    },
  },
});
