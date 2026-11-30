import { vi } from "vitest";
import { createRng } from "../../core/rng";
import { setRunSeedOverride } from "../../core/runSeed";
import { BootScene } from "../../scenes/BootScene";
import { TownScene } from "../../scenes/TownScene";
import { createNewSave } from "../../core/save/GameState";
import { persistSave } from "../../core/save/saveRepository";
import type { SaveGame } from "../../core/save/saveTypes";
import { resetLazyScenesForTests } from "../../scenes/loading/lazyScenes";
import { bootHeadlessGame, type HeadlessGame } from "./phaserHarness";
import { startPublicServer, type StaticServer } from "./staticServer";

export interface TownBoot {
  h: HeadlessGame;
  server: StaticServer;
  town: TownScene;
  /** Wait for background loads, destroy the game and stop the server. */
  teardown(): Promise<void>;
}

/**
 * Seeded Math.random (mulberry32) so spawns / procs replay identically, and the
 * same seed for the run's own gameplay stream (`core/rng`), which no longer
 * draws from Math.random.
 */
export function seedMathRandom(seed: number): void {
  setRunSeedOverride(seed);
  vi.spyOn(Math, "random").mockImplementation(createRng(seed));
}

/**
 * The real production path: BootScene loads shipped `public/` data and
 * textures over HTTP, then hands off to TownScene (same scene list as gameMain).
 */
export async function bootToTown(
  opts: {
    save?: (save: SaveGame) => SaveGame;
    /** Runs once the server is up, before the game boots (e.g. `hold`). */
    beforeBoot?: (server: StaticServer) => void;
  } = {},
): Promise<TownBoot> {
  if (opts.save) {
    // BootScene reads the save from localStorage, like a returning player.
    persistSave(opts.save(createNewSave()));
  }
  // Lazy scene imports are cached per module, not per game.
  resetLazyScenesForTests();
  const server = await startPublicServer();
  vi.stubEnv("BASE_URL", server.url);
  opts.beforeBoot?.(server);
  const h = await bootHeadlessGame({ scene: [BootScene, TownScene] });
  await h.stepUntil(() => h.game.scene.isActive("Town"), { maxFrames: 1200 });
  const town = h.game.scene.getScene("Town") as TownScene;
  return {
    h,
    server,
    town,
    async teardown() {
      // Let in-flight loads (e.g. the Town prefetch, which chains loader
      // batches and chunk imports) settle: no scene loading for 10 frames.
      const busy = () =>
        h.game.scene.getScenes(false).some((s) => s.load?.isLoading());
      let idle = 0;
      await h.stepUntil(
        () => {
          idle = busy() ? 0 : idle + 1;
          return idle >= 10;
        },
        { timeoutMs: 20_000 },
      );
      h.destroy();
      await server.close();
      vi.unstubAllEnvs();
    },
  };
}
