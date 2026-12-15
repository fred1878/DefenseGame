import type Phaser from "phaser";
import { tuning } from "../tuning/gameTuning";
import {
  defenseGatePlayerStart,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseMapGameplay,
  defenseSideSpawnBand,
  defenseTopSpawnBand,
} from "../config/defense";
import { worldUnit } from "../config/worldScale";
import { gameplayRandom, randInt } from "../core/rng";

/**
 * How far past a field edge a road wave spawns, in authored world units. The
 * camera stops at the field edge, so a body this far out is off screen and walks
 * in from the road.
 */
const ROAD_SPAWN_MARGIN_WU = 48;

/** Room past the spawn for the widest body (38 wu), so the floor never clamps it. */
const ROAD_SPAWN_GUTTER_SLACK_WU = 56;

/** Share of a road band's half-width a road spawn may jitter across. */
const ROAD_SPAWN_SPREAD = 0.6;

/** Authored world units to world px for the active world scale. */
function worldPx(wu: number, registry?: Phaser.Data.DataManager): number {
  return registry ? worldUnit(wu, registry) : wu;
}

/**
 * How far the physics floor reaches past each edge a wave enters from, so a road
 * spawn is not clamped on its first frame. Zero for maps whose waves enter from
 * the south band.
 */
export function defenseSpawnGutter(registry?: Phaser.Data.DataManager): {
  x: number;
  y: number;
} {
  const mode = defenseMapGameplay().enemySpawn;
  const onSide = mode === "sides" || mode === "roads";
  const gutter = onSide
    ? worldPx(ROAD_SPAWN_MARGIN_WU + ROAD_SPAWN_GUTTER_SLACK_WU, registry)
    : 0;
  return { x: gutter, y: mode === "roads" ? gutter : 0 };
}

/** Spawn point for the next night body: the south band, or an open road edge. */
export function pickWaveSpawnPoint(
  e2e: boolean,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const mode = defenseMapGameplay().enemySpawn;
  if (mode === "sides" || mode === "roads") {
    return pickRoadSpawnPoint(e2e, registry, mode === "roads");
  }
  const halfW = defenseHalfWidth(registry);
  const halfH = defenseHalfHeight(registry);
  const band = tuning("gameplay").spawn;
  const wu = (v: number) => worldPx(v, registry);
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
 * A road wave enters off one of the roads the map draws: the left edge, the right
 * edge, or the top edge when the map has a vertical road. Every one of them is out
 * of camera, so the body walks in along its road instead of being seen to appear.
 */
function pickRoadSpawnPoint(
  e2e: boolean,
  registry: Phaser.Data.DataManager | undefined,
  topRoad: boolean,
): { x: number; y: number } {
  // e2e pins one road, so a replay meets the same bodies in the same order.
  const roll = e2e
    ? topRoad
      ? 2
      : 0
    : randInt(gameplayRandom, 0, topRoad ? 2 : 1);
  if (roll === 2) return pickTopSpawnPoint(e2e, registry);
  return pickSideSpawnPoint(e2e, registry, roll === 0);
}

/** A point on a road band, jittered within `ROAD_SPAWN_SPREAD` of its half-width. */
function roadJitter(e2e: boolean, center: number, halfPx: number): number {
  const spread = Math.max(0, Math.round(halfPx * ROAD_SPAWN_SPREAD));
  if (e2e || spread === 0) return center;
  return center + randInt(gameplayRandom, -spread, spread);
}

/**
 * A side wave enters off the left or right field edge, on the road band, so it is
 * never seen to appear: it walks into the camera from outside.
 */
function pickSideSpawnPoint(
  e2e: boolean,
  registry: Phaser.Data.DataManager | undefined,
  onLeft: boolean,
): { x: number; y: number } {
  const band = defenseSideSpawnBand(registry);
  const x =
    (onLeft ? -1 : 1) *
    (defenseHalfWidth(registry) + worldPx(ROAD_SPAWN_MARGIN_WU, registry));
  return { x, y: roadJitter(e2e, band.centerY, band.halfHeightPx) };
}

/**
 * A top wave enters off the top field edge, on the vertical road, so the crowd
 * walks down the road to the wall.
 */
function pickTopSpawnPoint(
  e2e: boolean,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const band = defenseTopSpawnBand(registry);
  const y =
    -defenseHalfHeight(registry) - worldPx(ROAD_SPAWN_MARGIN_WU, registry);
  return { x: roadJitter(e2e, band.centerX, band.halfWidthPx), y };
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
