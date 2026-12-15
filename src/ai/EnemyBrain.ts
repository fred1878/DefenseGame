import { tuning } from "../tuning/gameTuning";
import { DEFENSE_MAP } from "../config";
import { worldUnit } from "../config/worldScale";
import type { NavGrid, NavPeerAgent } from "../pathfinding/grid";
import type { EnemyInstance } from "../entities/Enemy";
import { getEnemyBehavior } from "./behaviors";
import type { EnemyPeerAlly } from "./behaviors/types";
import type { SapperTurretTarget } from "../structures/breach";
import {
  type EnemyNavState,
  type EnemyObjectiveMode,
  type EnemyTargetKind,
  noteEnemyPathProgress,
  type PlayerAggroProbe,
  type WallSpotCrowd,
} from "./brainShared";

/** Optional per-tick inputs for one enemy's brain step. */
type EnemyBrainOptions = {
  peerAgents?: readonly NavPeerAgent[] | undefined;
  peerAllies?: readonly EnemyPeerAlly[] | undefined;
  /** Frame scan of the wall bodies (wall spot crowd). */
  wallCrowd?: WallSpotCrowd | undefined;
  objective?: EnemyObjectiveMode;
  /** Shared target-resolution cache; the tick reuses it for the combat target. */
  playerAggroProbe?: PlayerAggroProbe | undefined;
  ignorePlayerAggro?: boolean | undefined;
  sapperTurrets?: readonly SapperTurretTarget[] | undefined;
};

/**
 * Per-frame enemy brain entry point. Shared helpers that behaviours use live
 * in `brainShared.ts`, so `behaviors/*` never import this module (no cycle).
 */
export function updateEnemyBrain(
  enemy: EnemyInstance,
  nav: EnemyNavState,
  grid: NavGrid,
  playerX: number,
  playerY: number,
  deltaMs: number,
  options: EnemyBrainOptions = {},
): { targetX: number; targetY: number; targetKind: EnemyTargetKind } {
  const reg = enemy.sprite.scene.registry;
  noteEnemyPathProgress(
    nav,
    enemy.sprite.x,
    enemy.sprite.y,
    deltaMs,
    worldUnit(DEFENSE_MAP.pathWaypointRadius, reg),
    DEFENSE_MAP.pathStallMs,
    worldUnit(tuning("enemyAi").pathing.stallProgressWu, reg),
  );
  const behavior = getEnemyBehavior(enemy.behavior);
  return behavior({
    enemy,
    nav,
    grid,
    playerX,
    playerY,
    deltaMs,
    peerAgents: options.peerAgents,
    peerAllies: options.peerAllies,
    wallCrowd: options.wallCrowd,
    objective: options.objective ?? "defendWall",
    playerAggroProbe: options.playerAggroProbe,
    ignorePlayerAggro: options.ignorePlayerAggro,
    sapperTurrets: options.sapperTurrets,
  });
}
