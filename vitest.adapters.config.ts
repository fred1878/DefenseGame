import { defineConfig } from "vitest/config";
import base from "./vitest.config";

/**
 * Coverage for the E2E-only defense adapters.
 *
 * They are excluded from the main run: they are reached only through the
 * real-Phaser hooks, and including their Playwright-only paths would dilute
 * the game-code totals. This config keeps the same projects and tests, but
 * reports only the three adapters and enforces their floors in
 * `scripts/check-e2e-adapter-coverage.mjs`.
 */
const coverage = base.test?.coverage;

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    coverage: {
      ...coverage,
      include: [
        "src/scenes/defense/DefenseSceneE2ECombat.ts",
        "src/scenes/defense/DefenseSceneE2EHud.ts",
        "src/scenes/defense/DefenseSceneE2EObstacles.ts",
      ],
      exclude: ["src/**/*.test.ts"],
      reportsDirectory: "coverage/adapters",
      // The per-path floors in the main config do not apply to this report.
      thresholds: {},
    },
  },
});
