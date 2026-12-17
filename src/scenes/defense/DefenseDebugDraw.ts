import { playerTuning } from "../../config/player";
import Phaser from "phaser";
import type { DefenseObstacleRect } from "../../config/defense";
import { collectInteractiveScreenRects } from "../../debug/collectInteractiveScreenRects";
import {
  showCombatRanges,
  showEnemyPaths,
  showHitboxes,
  showTouchInput,
} from "../../debug/DebugState";
import { CombatRangeDebugDraw } from "../../debug/CombatRangeDebugDraw";
import { HitboxDebugDraw } from "../../debug/HitboxDebugDraw";
import { PathDebugDraw, type AllyHoldLine } from "../../debug/PathDebugDraw";
import {
  TouchInputDebugDraw,
  type FocusTapFlash,
} from "../../debug/TouchInputDebugDraw";
import type { EnemyInstance } from "../../entities/Enemy";
import {
  enemyShouldDrawMeleeArcOverlay,
  enemyUsesMeleePlayerActivationRange,
} from "../../entities/EnemyCombat";
import {
  enemyCollisionBodyRadius,
  playerBodyRadiusPx,
} from "../../entities/entityPhysics";
import type { Player } from "../../entities/Player";
import {
  projectileArcadeRadiusPx,
  type EnemyProjectile,
  type PlayerProjectile,
} from "../../entities/Projectile";
import type { NavGrid } from "../../pathfinding/grid";
import type { VirtualStick } from "../../input/VirtualStick";

/** Debug overlays drawn each frame by `DefenseScene.update` (hitboxes, paths, touch input). */

export type DefenseTouchDebugInput = {
  scene: Phaser.Scene;
  registry: Phaser.Data.DataManager;
  touchDebug: TouchInputDebugDraw;
  stick: VirtualStick;
  focusTapFlash: FocusTapFlash | null;
  pointerUiBlocked: (p: Phaser.Input.Pointer) => boolean;
};

/** Draws the touch-input overlay; returns the aged (or cleared) focus tap flash. */
export function drawDefenseTouchDebug(
  input: DefenseTouchDebugInput,
  delta: number,
): FocusTapFlash | null {
  const { touchDebug } = input;
  if (!showTouchInput(input.registry)) {
    touchDebug.clear();
    return null;
  }
  let focusTapFlash = input.focusTapFlash;
  if (focusTapFlash) {
    focusTapFlash = {
      ...focusTapFlash,
      ageMs: focusTapFlash.ageMs + delta,
    };
    if (focusTapFlash.ageMs >= 900) focusTapFlash = null;
  }
  const skipDebug = [touchDebug.uiGraphics(), touchDebug.worldGraphics()];
  touchDebug.draw({
    stick: input.stick,
    excludeZones: input.stick.getDebugLayout().excludeZones,
    uiScreenRects: collectInteractiveScreenRects(input.scene, {
      skip: skipDebug,
    }),
    pointerUiBlocked: input.pointerUiBlocked,
    focusFlash: focusTapFlash,
  });
  return focusTapFlash;
}

export type DefenseEnemyPathsInput = {
  registry: Phaser.Data.DataManager;
  pathDebug: PathDebugDraw;
  navGrid: NavGrid;
  obstacleBlockers: DefenseObstacleRect[];
  enemies: EnemyInstance[];
  enemyPathGoals: ReadonlyMap<
    string,
    { targetKind: "wall" | "player"; x: number; y: number }
  >;
  /** One line per wraith that holds a living enemy. */
  allyHolds?: readonly AllyHoldLine[] | undefined;
  /** Footprint of a structure by uid (breach targets are outlined). */
  structureRect?:
    | ((
        uid: string,
      ) => { x: number; y: number; w: number; h: number } | undefined)
    | undefined;
};

export function drawDefenseEnemyPaths(input: DefenseEnemyPathsInput): void {
  const { pathDebug } = input;
  if (!showEnemyPaths(input.registry)) {
    pathDebug.clear();
    return;
  }
  pathDebug.clear();
  pathDebug.drawObstacleZones(input.navGrid, input.obstacleBlockers);
  for (const e of input.enemies) {
    if (!e.damageable.alive) continue;
    const goal = input.enemyPathGoals.get(e.id);
    if (!goal) continue;
    const breachUid = e.nav.breach?.uid;
    pathDebug.drawEnemy(
      e,
      goal.targetKind,
      goal.x,
      goal.y,
      breachUid ? input.structureRect?.(breachUid) : undefined,
    );
  }
  for (const hold of input.allyHolds ?? []) pathDebug.drawAllyHold(hold);
}

export type DefenseCombatDebugInput = {
  registry: Phaser.Data.DataManager;
  rangeDebug: CombatRangeDebugDraw;
  hitboxDebug: HitboxDebugDraw;
  player: Player;
  enemies: EnemyInstance[];
  projectiles: PlayerProjectile[];
  enemyProjectiles: EnemyProjectile[];
  obstacleBlockers: DefenseObstacleRect[];
  wu: (atDefault2x: number) => number;
  /** Frame delta, used to fade recorded spell hit areas. */
  delta: number;
};

export function drawDefenseCombatDebug(input: DefenseCombatDebugInput): void {
  const { rangeDebug, hitboxDebug, player, wu } = input;
  const showRanges = showCombatRanges(input.registry);
  const showBoxes = showHitboxes(input.registry);

  clearInactiveDebug(rangeDebug, hitboxDebug, showRanges, showBoxes);
  if (!showRanges && !showBoxes) return;

  const pBody = player.sprite.body as Phaser.Physics.Arcade.Body;
  const px = pBody.center.x;
  const py = pBody.center.y;

  if (showRanges) drawPlayerRanges(rangeDebug, px, py, wu);

  if (showBoxes) {
    drawPlayerHitboxes(hitboxDebug, player, px, py, pBody.halfWidth, wu);
  }

  for (const e of input.enemies) {
    if (!e.damageable.alive) continue;
    if (showRanges) drawEnemyCombatRanges(rangeDebug, e);
    if (showBoxes) drawEnemyHitboxes(hitboxDebug, e, wu);
  }

  const projBodyR = projectileArcadeRadiusPx(input.registry);
  drawEnemyProjectileDebug(
    hitboxDebug,
    input.enemyProjectiles,
    projBodyR,
    wu,
    showBoxes,
  );
  drawPlayerProjectileDebug(
    hitboxDebug,
    input.projectiles,
    input.obstacleBlockers,
    projBodyR,
    input.delta,
    showBoxes,
  );
}

/** Clear the overlays that are currently switched off. */
function clearInactiveDebug(
  rangeDebug: CombatRangeDebugDraw,
  hitboxDebug: HitboxDebugDraw,
  showRanges: boolean,
  showBoxes: boolean,
): void {
  if (!showRanges) rangeDebug.clear();
  if (showBoxes) return;
  hitboxDebug.clear();
  hitboxDebug.clearSpellHits();
}

/** Player melee activation / max range rings. */
function drawPlayerRanges(
  rangeDebug: CombatRangeDebugDraw,
  px: number,
  py: number,
  wu: (atDefault2x: number) => number,
): void {
  rangeDebug.clear();
  rangeDebug.drawMeleeActivationRange(
    px,
    py,
    wu(playerTuning().autoAttackMeleeRange),
  );
  rangeDebug.drawMeleeMaxRange(px, py, wu(playerTuning().meleeStrikeRangeWu));
}

/** Player body circle plus the melee arc while a strike is active. */
function drawPlayerHitboxes(
  hitboxDebug: HitboxDebugDraw,
  player: Player,
  px: number,
  py: number,
  bodyR: number,
  wu: (atDefault2x: number) => number,
): void {
  hitboxDebug.clear();
  hitboxDebug.drawCircle(px, py, bodyR);
  if (player.strikeMode() !== "melee" || player.attackPhaseNow !== "active") {
    return;
  }
  const arcHalf = Phaser.Math.DegToRad(playerTuning().meleeArcDeg / 2);
  hitboxDebug.drawMeleeArc(
    px,
    py,
    player.meleeHitboxFacingRad(),
    wu(playerTuning().meleeStrikeRangeWu),
    arcHalf,
  );
}

/** Incoming shells: body circle and the world-unit blast they will leave. */
function drawEnemyProjectileDebug(
  hitboxDebug: HitboxDebugDraw,
  projectiles: EnemyProjectile[],
  projBodyR: number,
  wu: (atDefault2x: number) => number,
  showBoxes: boolean,
): void {
  if (!showBoxes) return;
  for (const p of projectiles) {
    if (!p.sprite.active) continue;
    hitboxDebug.drawProjectileBody(p.sprite.x, p.sprite.y, projBodyR);
    if (p.spellBehavior === "aoe_on_hit" && p.blastRadiusWu !== undefined) {
      // Enemy projectile blast radius is in world units.
      hitboxDebug.drawProjectileBlastRadius(
        p.lobAimX ?? p.sprite.x,
        p.lobAimY ?? p.sprite.y,
        wu(p.blastRadiusWu),
      );
    }
  }
}

/** Player shots, obstacle blockers and the fading spell hit areas. */
function drawPlayerProjectileDebug(
  hitboxDebug: HitboxDebugDraw,
  projectiles: PlayerProjectile[],
  obstacleBlockers: DefenseObstacleRect[],
  projBodyR: number,
  delta: number,
  showBoxes: boolean,
): void {
  if (!showBoxes) return;
  for (const p of projectiles) {
    if (!p.sprite.active) continue;
    hitboxDebug.drawProjectileBody(p.sprite.x, p.sprite.y, projBodyR);
    if (p.blastRadiusWu !== undefined) {
      // Spell projectiles store the blast radius pre-scaled to px at spawn.
      hitboxDebug.drawProjectileBlastRadius(
        p.pendingDetonation?.x ?? p.sprite.x,
        p.pendingDetonation?.y ?? p.sprite.y,
        p.blastRadiusWu,
      );
    }
  }
  for (const obs of obstacleBlockers) {
    hitboxDebug.drawObstacleRect(obs.x, obs.y, obs.w, obs.h);
  }
  hitboxDebug.drawSpellHitAreas(delta);
}

function drawEnemyCombatRanges(
  rangeDebug: CombatRangeDebugDraw,
  e: EnemyInstance,
): void {
  if (enemyUsesMeleePlayerActivationRange(e.behavior)) {
    const melee = e.combatTuning.melee;
    if (melee) {
      rangeDebug.drawMeleeActivationRange(
        e.sprite.x,
        e.sprite.y,
        melee.triggerRangeWu,
      );
      rangeDebug.drawMeleeMaxRange(e.sprite.x, e.sprite.y, melee.rangeWu);
    }
  }
  if (e.behavior === "charger") {
    const extra = e.behaviorExtra;
    if (extra.chargeActiveMs > 0 || extra.chargeWindupMs > 0) {
      rangeDebug.drawChargeDashLine(
        e.sprite.x,
        e.sprite.y,
        extra.chargeAimX,
        extra.chargeAimY,
      );
    }
  }
}

function drawEnemyHitboxes(
  hitboxDebug: HitboxDebugDraw,
  e: EnemyInstance,
  wu: (atDefault2x: number) => number,
): void {
  hitboxDebug.drawCircle(
    e.sprite.x,
    e.sprite.y,
    wu(enemyCollisionBodyRadius(e.defId)),
  );
  if (enemyShouldDrawMeleeArcOverlay(e)) {
    const melee = e.combatTuning.melee;
    if (melee) {
      const arcHalf = Phaser.Math.DegToRad(melee.arcDeg / 2);
      hitboxDebug.drawMeleeArc(
        e.sprite.x,
        e.sprite.y,
        e.combat.facing,
        melee.rangeWu,
        arcHalf,
      );
    }
  }
  if (e.behavior === "charger") {
    const extra = e.behaviorExtra;
    const touchR =
      wu(enemyCollisionBodyRadius(e.defId)) +
      wu(playerBodyRadiusPx()) +
      wu(e.combatTuning.charger!.chargeHitSlackWu);
    if (extra.chargeActiveMs > 0) {
      hitboxDebug.drawChargeTouchRadius(e.sprite.x, e.sprite.y, touchR);
    }
  }
}

export type DefenseDebugDrawers = {
  hitboxDebug: HitboxDebugDraw;
  rangeDebug: CombatRangeDebugDraw;
  pathDebug: PathDebugDraw;
  touchDebug: TouchInputDebugDraw;
};

/** Create the hitbox / path / touch debug drawers and register them with the cameras. */
export function createDefenseDebugDrawers(
  scene: Phaser.Scene,
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void,
  registerUiDraw: (go: Phaser.GameObjects.GameObject) => void,
): DefenseDebugDrawers {
  const hitboxDebug = new HitboxDebugDraw(scene);
  const rangeDebug = new CombatRangeDebugDraw(scene);
  const pathDebug = new PathDebugDraw(scene);
  const touchDebug = new TouchInputDebugDraw(scene);
  registerWorldDraw(hitboxDebug.graphics());
  registerWorldDraw(rangeDebug.graphics());
  registerWorldDraw(pathDebug.graphics());
  registerWorldDraw(touchDebug.worldGraphics());
  registerUiDraw(touchDebug.uiGraphics());
  return { hitboxDebug, rangeDebug, pathDebug, touchDebug };
}
