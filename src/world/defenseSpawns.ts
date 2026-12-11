import type Phaser from "phaser";
import { tuning } from "../tuning/gameTuning";
import {
  defenseGatePlayerStart,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseMapGameplay,
  defenseSideSpawnBand,
} from "../config/defense";
import { worldUnit } from "../config/worldScale";
import { gameplayRandom, randInt } from "../core/rng";

/**
 * How far past the left/right field edge a side wave spawns, in authored world
 * units. The camera stops at the field edge, so a body this far out is off
 * screen and walks in from the side.
 */
const SIDE_SPAWN_MARGIN_WU = 48;

/** Room past the spawn for the widest body (38 wu), so the floor never clamps it. */
const SIDE_SPAWN_GUTTER_SLACK_WU = 56;

/** Share of the side band's half-height a side spawn may jitter across. */
const SIDE_SPAWN_SPREAD = 0.6;

/**
 * How far the physics floor reaches past each side edge, so a side spawn is not
 * clamped on its first frame. Zero for maps whose waves enter from the south.
 */
export function defenseSideSpawnGutter(
  registry?: Phaser.Data.DataManager,
): number {
  if (defenseMapGameplay().enemySpawn !== "sides") return 0;
  const gutter = SIDE_SPAWN_MARGIN_WU + SIDE_SPAWN_GUTTER_SLACK_WU;
  return registry ? worldUnit(gutter, registry) : gutter;
}

/** Spawn point for the next night body: the south band, or a side road edge. */
export function pickWaveSpawnPoint(
  e2e: boolean,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  if (defenseMapGameplay().enemySpawn === "sides") {
    return pickSideSpawnPoint(e2e, registry);
  }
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

/**
 * A side wave enters off the left or right field edge, on the road band, so it
 * is never seen to appear: it walks into the camera from outside.
 */
function pickSideSpawnPoint(
  e2e: boolean,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const halfW = defenseHalfWidth(registry);
  const margin = registry
    ? worldUnit(SIDE_SPAWN_MARGIN_WU, registry)
    : SIDE_SPAWN_MARGIN_WU;
  const band = defenseSideSpawnBand(registry);
  const left = e2e || randInt(gameplayRandom, 0, 1) === 0;
  const spread = Math.max(0, Math.round(band.halfHeightPx * SIDE_SPAWN_SPREAD));
  const y =
    e2e || spread === 0
      ? band.centerY
      : band.centerY + randInt(gameplayRandom, -spread, spread);
  return { x: (left ? -1 : 1) * (halfW + margin), y };
}

/** Player start — vertical center of the scrollable field, or beside the gate. */
export function defensePlayerStart(registry?: Phaser.Data.DataManager): {
  x: number;
  y: number;
} {
  if (defenseMapGameplay().playerStart === "gate") {
    return defenseGatePlayerStart(registry);
  }
  return { x: 0, y: 0 };
}
