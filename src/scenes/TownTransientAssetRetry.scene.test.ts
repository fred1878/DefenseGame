import "../test/scene/installLoaderHttpRetry";
import { afterAll, describe, expect, it } from "vitest";
import { findText } from "../test/scene/sceneFlow";
import { bootToTown, seedMathRandom } from "../test/scene/townBoot";

/**
 * A single 503 on a defense spritesheet must not open the town prefetch fatal
 * panel; HTTP retry on the loader should recover on the next attempt.
 */
describe("Town prefetch survives a transient asset 503 (real Phaser)", {
  timeout: 90_000,
}, () => {
  let teardown: (() => Promise<void>) | undefined;

  afterAll(async () => {
    await teardown?.();
  });

  it("does not report could not load town assets after one 503 on a wall sheet", async () => {
    seedMathRandom(7);
    const boot = await bootToTown({
      beforeBoot: (server) => {
        server.failTransient(/wall_sentry\/tier1\/north_idle\.png$/, 503, 1);
      },
    });
    teardown = () => boot.teardown();
    await boot.h.stepUntil(
      () => boot.h.game.registry.get("defenseAssetsReady") === true,
      { maxFrames: 2400, timeoutMs: 60_000 },
    );
    await boot.h.stepUntil(
      () => boot.h.game.registry.get("defenseFxReady") === true,
      { maxFrames: 2400, timeoutMs: 60_000 },
    );
    expect(findText(boot.town, "Could not load town assets")).toBeNull();
    const hits = boot.server.requests.filter((p) =>
      p.includes("wall_sentry/tier1/north_idle.png"),
    );
    expect(hits.length).toBeGreaterThan(1);
  });
});
