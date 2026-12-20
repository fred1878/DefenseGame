import { tuning } from "../../tuning/gameTuning";
import type { EnemyInstance } from "../../entities/Enemy";
import { combinedSlowSpeedMultiplier } from "../../systems/wallDefenses";
import { northWallAttackY } from "../../config";
import {
  defenseWallFieldSign,
  defenseWallHitPoint,
} from "../../config/defense";
import { setEnemyChaseVelocity } from "../../combat/rules/enemyKnockback";
import {
  requireMeleeChaseStandoffWu,
  wallMeleeApproachStandoffWu,
} from "../../core/enemyTuning";
import { worldUnit } from "../../config/worldScale";
import { enemyIsAttacking } from "../../entities/EnemyCombat";
import {
  enemyCollisionBodyRadius,
  isMeleeBodyCollisionBehavior,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import type { EnemyNavState, EnemyTargetKind } from "../brainShared";

/** World units — ignore player nudge smaller than this for pack holds / chord tests. */
const MELEE_PACK_ANCHOR_HYSTERESIS_WU = 4;
import type { EnemyPeerAlly } from "./types";

export { setEnemyChaseVelocity };

export type MeleeChasePeer = {
  x: number;
  y: number;
  defId: string;
};

export type ChaseVelocityOptions = {
  nav?: EnemyNavState | undefined;
  deltaMs?: number | undefined;
  targetKind?: EnemyTargetKind | undefined;
  /** Live player position — used for melee standoff while chasing the player. */
  playerX?: number | undefined;
  playerY?: number | undefined;
  /** Live ally positions for peer chord blocking on direct player closes. */
  meleeChasePeers?: readonly MeleeChasePeer[] | undefined;
  /** Overrides {@link attackMovementScale} for this call. */
  phaseScale?: number | undefined;
};

export function meleeChasePeersFromAllies(
  selfId: string,
  peerAllies?: readonly EnemyPeerAlly[],
): readonly MeleeChasePeer[] | undefined {
  if (!peerAllies?.length) return undefined;
  return peerAllies
    .filter((p) => p.id !== selfId)
    .map((p) => ({ x: p.x, y: p.y, defId: p.defId }));
}

export function playerChaseVelocityOpts(
  enemy: EnemyInstance,
  params: {
    nav?: EnemyNavState | undefined;
    deltaMs?: number;
    targetKind: EnemyTargetKind;
    playerX: number;
    playerY: number;
    peerAllies?: readonly EnemyPeerAlly[] | undefined;
  },
): ChaseVelocityOptions {
  return {
    nav: params.nav,
    deltaMs: params.deltaMs,
    targetKind: params.targetKind,
    playerX: params.playerX,
    playerY: params.playerY,
    meleeChasePeers: meleeChasePeersFromAllies(enemy.id, params.peerAllies),
  };
}

/** Center distance at which melee archetypes stop closing on the player. */
export function playerMeleeChaseStandoffCenterDist(
  enemy: EnemyInstance,
): number {
  const reg = enemy.sprite.scene?.registry;
  const melee = enemy.combatTuning.melee;
  if (!melee) {
    throw new Error(
      `playerMeleeChaseStandoffCenterDist requires combat.melee for ${enemy.behavior}`,
    );
  }
  const gapWu = requireMeleeChaseStandoffWu(melee, enemy.behavior, enemy.defId);
  return (
    worldUnit(playerBodyRadiusPx(), reg) +
    worldUnit(enemyCollisionBodyRadius(enemy.defId), reg) +
    worldUnit(gapWu, reg)
  );
}

export function shouldHoldAtPlayerMelee(
  enemy: EnemyInstance,
  targetKind: EnemyTargetKind,
  playerX: number,
  playerY: number,
): boolean {
  if (targetKind !== "player") return false;
  if (!isMeleeBodyCollisionBehavior(enemy.behavior)) return false;
  const dist = Math.hypot(playerX - enemy.sprite.x, playerY - enemy.sprite.y);
  return dist <= playerMeleeChaseStandoffCenterDist(enemy);
}

export function applyPlayerMeleeHold(enemy: EnemyInstance): void {
  setEnemyChaseVelocity(enemy, 0, 0);
}

/** Hold point on the line to the player at melee chase standoff (player center frame). */
export function playerMeleeChaseHoldPoint(
  enemy: EnemyInstance,
  playerX: number,
  playerY: number,
): { x: number; y: number } {
  const ex = enemy.sprite.x;
  const ey = enemy.sprite.y;
  const dx = ex - playerX;
  const dy = ey - playerY;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return { x: ex, y: ey };
  }
  const holdDist = playerMeleeChaseStandoffCenterDist(enemy);
  return {
    x: playerX + (dx / len) * holdDist,
    y: playerY + (dy / len) * holdDist,
  };
}

function distSqPointToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return (px - x1) ** 2 + (py - y1) ** 2;
  }
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return (px - cx) ** 2 + (py - cy) ** 2;
}

function circleBlocksSegment(
  cx: number,
  cy: number,
  radius: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  return distSqPointToSegment(cx, cy, x1, y1, x2, y2) <= radius * radius;
}

function isClosingOnPlayer(
  ex: number,
  ey: number,
  moveX: number,
  moveY: number,
  playerX: number,
  playerY: number,
): boolean {
  const toPlayerX = playerX - ex;
  const toPlayerY = playerY - ey;
  const toMoveX = moveX - ex;
  const toMoveY = moveY - ey;
  return toPlayerX * toMoveX + toPlayerY * toMoveY > 0;
}

function isDirectPlayerChaseMove(
  moveX: number,
  moveY: number,
  playerX: number,
  playerY: number,
): boolean {
  return Math.hypot(moveX - playerX, moveY - playerY) < 1;
}

/** True when melee may cut from A* to a LOS line-of-march toward the player (not mid-flank). */
export function shouldMeleeLosShortcutToPlayer(
  _enemy: EnemyInstance,
  nav: EnemyNavState,
  _playerX: number,
  _playerY: number,
): boolean {
  if (!nav.pathGoalReached) return false;
  return nav.path.length === 0 || nav.pathIndex >= nav.path.length;
}

/** Keep unreachable player goals sticky until standoff engage (avoids knockback LOS resync). */
export function commitPlayerChasePathGoal(
  nav: EnemyNavState,
  reachedGoal: boolean,
  wasReachable: boolean,
  inStandoff: boolean,
): void {
  if (!reachedGoal) {
    nav.pathGoalReached = false;
    return;
  }
  if (!wasReachable) {
    nav.pathGoalReached = inStandoff;
    return;
  }
  nav.pathGoalReached = true;
}

/**
 * Player position for pack chord/hold math — anchors while unreachable or chord-blocked
 * so micro knockback does not re-open LOS closes for the whole ring.
 */
export function meleePackPlayerAnchor(
  nav: EnemyNavState,
  playerX: number,
  playerY: number,
  anchorActive: boolean,
  hysteresisPx: number,
): { x: number; y: number } {
  if (!anchorActive) {
    nav.meleePackAnchorX = undefined;
    nav.meleePackAnchorY = undefined;
    return { x: playerX, y: playerY };
  }
  if (
    nav.meleePackAnchorX === undefined ||
    nav.meleePackAnchorY === undefined
  ) {
    nav.meleePackAnchorX = playerX;
    nav.meleePackAnchorY = playerY;
    return { x: playerX, y: playerY };
  }
  const d = Math.hypot(
    playerX - nav.meleePackAnchorX,
    playerY - nav.meleePackAnchorY,
  );
  if (d > hysteresisPx) {
    nav.meleePackAnchorX = playerX;
    nav.meleePackAnchorY = playerY;
  }
  return { x: nav.meleePackAnchorX, y: nav.meleePackAnchorY };
}

export function meleePackAnchorHysteresisPx(
  registry: Phaser.Data.DataManager,
): number {
  return worldUnit(MELEE_PACK_ANCHOR_HYSTERESIS_WU, registry);
}

/** True when a closer ally's body blocks the direct close line toward the player. */
export function shouldHoldMeleeChaseChordBlocked(
  enemy: EnemyInstance,
  playerX: number,
  playerY: number,
  peers?: readonly MeleeChasePeer[],
): boolean {
  if (!peers?.length || !isMeleeBodyCollisionBehavior(enemy.behavior)) {
    return false;
  }
  const ex = enemy.sprite.x;
  const ey = enemy.sprite.y;
  const distSelf = Math.hypot(playerX - ex, playerY - ey);
  const hold = playerMeleeChaseHoldPoint(enemy, playerX, playerY);
  const reg = enemy.sprite.scene?.registry;
  const selfR = worldUnit(enemyCollisionBodyRadius(enemy.defId), reg);

  for (const peer of peers) {
    const distPeer = Math.hypot(playerX - peer.x, playerY - peer.y);
    if (distPeer >= distSelf) continue;
    const peerR = worldUnit(enemyCollisionBodyRadius(peer.defId), reg);
    const occupyR = selfR + peerR;
    if (
      circleBlocksSegment(peer.x, peer.y, occupyR, ex, ey, playerX, playerY) ||
      circleBlocksSegment(peer.x, peer.y, occupyR, ex, ey, hold.x, hold.y)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Distance to the point of the wall this body can hit: its own column on a
 * normal map, the nearest point of the gate on a gate map.
 */
export function wallMeleeDistToAttackPlane(enemy: EnemyInstance): number {
  const reg = enemy.sprite.scene?.registry;
  const hit = defenseWallHitPoint(enemy.sprite.x, reg);
  return Math.hypot(hit.x - enemy.sprite.x, hit.y - enemy.sprite.y);
}

/** Hold at the wall standoff while in range but not free to close (cooldown / swing). */
export function shouldHoldAtWallMelee(
  enemy: EnemyInstance,
  targetKind: EnemyTargetKind,
): boolean {
  if (targetKind !== "wall") return false;
  const { wall } = enemy.combatTuning;
  const reg = enemy.sprite.scene.registry;
  // A gate-only wall is hit at the gate, so this distance is measured to the
  // gate edge: a body that reached the wall beside it is out of range and keeps
  // walking instead of swinging at stone that never gets hurt.
  const dist = wallMeleeDistToAttackPlane(enemy);
  if (dist > worldUnit(wall.triggerRangeWu, reg)) return false;
  if (enemyIsAttacking(enemy.combat)) return true;
  if (dist > worldUnit(wall.hitRangeWu, reg)) return false;
  return enemy.combat.phase === "idle";
}

export function wallMeleeStandoffY(enemy: EnemyInstance): number {
  const reg = enemy.sprite.scene.registry;
  const standoffWu = wallMeleeApproachStandoffWu(enemy.combatTuning.wall);
  return (
    northWallAttackY(reg) + defenseWallFieldSign() * worldUnit(standoffWu, reg)
  );
}

export function applyWallMeleeHold(enemy: EnemyInstance): void {
  setEnemyChaseVelocity(enemy, 0, 0);
  const approachY = wallMeleeStandoffY(enemy);
  // Hold on the field side of the standoff line: a body that walked past it is
  // put back on the line.
  if (defenseWallFieldSign() * (enemy.sprite.y - approachY) < 1) {
    enemy.sprite.y = approachY;
  }
}

/**
 * `attackMovement` block for the attack currently executing.
 * Hybrid enemies use melee or ranged kits based on `rangedHybrid.mode`.
 */
function attackMovementForCurrentAttack(
  enemy: EnemyInstance,
): { windupMul: number; activeMul: number; recoveryMul: number } | undefined {
  const tuning = enemy.combatTuning;
  switch (enemy.behavior) {
    case "arrowRainArcher":
      return tuning.arrowRain?.attackMovement;
    case "javelineer":
      return tuning.javelineer?.attackMovement;
    case "stationaryRanged":
      return tuning.stationaryRanged?.attackMovement;
    case "lobber":
      return tuning.lobber?.attackMovement;
    case "rangedHybrid":
    case "blinkStalker":
      if (enemy.rangedHybrid?.mode === "melee") {
        return tuning.melee?.attackMovement;
      }
      return tuning.stationaryRanged?.attackMovement;
    default:
      return tuning.melee?.attackMovement;
  }
}

/**
 * Walk-speed multiplier for the current combat phase.
 * Idle is always 1. Missing config while attacking is 0 (held still).
 */
export function attackMovementScale(enemy: EnemyInstance): number {
  const phase = enemy.combat.phase;
  if (phase === "idle") return 1;
  const move = attackMovementForCurrentAttack(enemy);
  if (!move) return 0;
  if (phase === "windup") return move.windupMul;
  if (phase === "active") return move.activeMul;
  return move.recoveryMul;
}

export function applyChaseVelocity(
  enemy: EnemyInstance,
  moveX: number,
  moveY: number,
  speedMul = 1,
  opts?: ChaseVelocityOptions,
): void {
  if (opts?.targetKind && shouldHoldAtWallMelee(enemy, opts.targetKind)) {
    applyWallMeleeHold(enemy);
    return;
  }
  const ex = enemy.sprite.x;
  const ey = enemy.sprite.y;
  if (
    opts?.targetKind &&
    opts.playerX !== undefined &&
    opts.playerY !== undefined &&
    shouldHoldAtPlayerMelee(enemy, opts.targetKind, opts.playerX, opts.playerY)
  ) {
    applyPlayerMeleeHold(enemy);
    return;
  }
  if (
    opts?.targetKind === "player" &&
    opts.playerX !== undefined &&
    opts.playerY !== undefined &&
    isDirectPlayerChaseMove(moveX, moveY, opts.playerX, opts.playerY) &&
    isClosingOnPlayer(ex, ey, moveX, moveY, opts.playerX, opts.playerY) &&
    shouldHoldMeleeChaseChordBlocked(
      enemy,
      opts.playerX,
      opts.playerY,
      opts.meleeChasePeers,
    )
  ) {
    applyPlayerMeleeHold(enemy);
    return;
  }
  const chaseScale = opts?.phaseScale ?? attackMovementScale(enemy);
  if (chaseScale <= 0) {
    setEnemyChaseVelocity(enemy, 0, 0);
    return;
  }
  const statusMul = enemySpeedMultiplier(enemy);
  const reg = enemy.sprite.scene.registry;
  const speed =
    worldUnit(enemy.speedWu, reg) * speedMul * chaseScale * statusMul;
  const angle = Math.atan2(moveY - ey, moveX - ex);
  const desiredVx = Math.cos(angle) * speed;
  const desiredVy = Math.sin(angle) * speed;

  const nav = opts?.nav;
  const deltaMs = opts?.deltaMs ?? 0;
  const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
  if (nav && body && nav.wallTransitionMs > 0 && deltaMs > 0) {
    nav.wallTransitionMs = Math.max(0, nav.wallTransitionMs - deltaMs);
    const blend = Math.min(1, deltaMs / tuning("enemyAi").wallVelocityBlendMs);
    const chaseVx = body.velocity.x - enemy.knockbackVx;
    const chaseVy = body.velocity.y - enemy.knockbackVy;
    const vx = chaseVx * (1 - blend) + desiredVx * blend;
    const vy = chaseVy * (1 - blend) + desiredVy * blend;
    setEnemyChaseVelocity(enemy, vx, vy);
    return;
  }

  setEnemyChaseVelocity(enemy, desiredVx, desiredVy);
}

/** Spell slow + terrain slow, then herald aura, on every chase and direct velocity. */
function enemySpeedMultiplier(enemy: EnemyInstance): number {
  const combined = combinedSlowSpeedMultiplier(
    enemy.statusSpeedMul ?? 1,
    enemy.terrainSlowPct ?? 0,
    tuning("gameplay").combat.minSlowSpeedMul,
  );
  return combined * (enemy.auraSpeedMul ?? 1);
}

export type DirectVelocityOptions = {
  /** Overrides {@link attackMovementScale} for this call. */
  phaseScale?: number | undefined;
};

export function applyDirectVelocity(
  enemy: EnemyInstance,
  dirX: number,
  dirY: number,
  speedMul = 1,
  opts?: DirectVelocityOptions,
): void {
  const len = Math.hypot(dirX, dirY);
  if (len < 0.001) {
    setEnemyChaseVelocity(enemy, 0, 0);
    return;
  }
  const chaseScale = opts?.phaseScale ?? attackMovementScale(enemy);
  if (chaseScale <= 0) {
    setEnemyChaseVelocity(enemy, 0, 0);
    return;
  }
  const statusMul = enemySpeedMultiplier(enemy);
  const reg = enemy.sprite.scene.registry;
  const speed =
    worldUnit(enemy.speedWu, reg) * speedMul * chaseScale * statusMul;
  setEnemyChaseVelocity(enemy, (dirX / len) * speed, (dirY / len) * speed);
}
