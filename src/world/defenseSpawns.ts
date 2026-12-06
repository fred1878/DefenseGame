import { tuning } from "../tuning/gameTuning";
import { defenseHalfHeight, defenseHalfWidth } from "../config/defense";
import { worldUnit } from "../config/worldScale";
import { gameplayRandom, randInt } from "../core/rng";

/** South band where night waves enter (north = negative y). */
export function pickWaveSpawnPoint(
  e2e: boolean,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const halfW = defenseHalfWidth(registry);
  const halfH = defenseHalfHeight(registry);
  const band = tuning("gameplay").spawn;
  const wu = (v: number) => (registry ? worldUnit(v, registry) : v);
  const marginX = wu(band.marginXWu);
  const southY = halfH - wu(band.southInsetWu);
  if (e2e) {
    return { x: 0, y: southY };
  }
  const jitterY = wu(band.jitterYWu);
  // Spawn jitter is a gameplay roll, so it draws from the run's seeded
  // stream rather than Phaser's global RND (seeded from the wall clock at
  // boot): a replayed save then meets the same layout, which is what the
  // fixed-step fight harness and `?seed=` need.
  return {
    x: randInt(gameplayRandom, -halfW + marginX, halfW - marginX),
    y: randInt(gameplayRandom, southY - jitterY, southY + jitterY),
  };
}

/** Player start — vertical center of the scrollable field (night + endless). */
export function defensePlayerStart(): { x: number; y: number } {
  return { x: 0, y: 0 };
}
