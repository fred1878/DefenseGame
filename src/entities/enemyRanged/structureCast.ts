import type { ArrowRainTelegraphPalette } from "../../combat/fx/ArrowRainTelegraph";
import {
  destroyArrowRainTelegraph,
  spawnArrowRainTelegraph,
  updateArrowRainTelegraph,
} from "../../combat/fx/ArrowRainTelegraph";
import { jitterTelegraphCenter } from "../../combat/fx/aoeTelegraphJitter";
import { stampBattlefieldDecal } from "../../combat/fx/BattlefieldDecals";
import { spawnZoneImpactBurst } from "../../combat/fx/ZoneImpactBurst";
import { worldUnit } from "../../config/worldScale";
import type { EnemyStructureCastCombat } from "../../core/enemyTuning";
import type { EnemyInstance } from "../Enemy";
import type { EnemyAttackTarget } from "../EnemyCombat";
import { commitEnemyAttack } from "./attackCommit";
import { advanceCombatPhase, rangedMinDistance } from "./combatPhase";
import { resolveStructureBlast } from "./structureBlast";
import type { StructureCastState, StructureTarget } from "./types";

/** Where a cast lands, and the building it is locked on (if any). */
export type StructureCastAim = { x: number; y: number; uid?: string };

/** Picks the aim point from the live buildings, or null to fall back to the target. */
export type StructureCastAimFn = (
  structures: readonly StructureTarget[],
  castRangePx: number,
  zonePx: number,
) => StructureCastAim | null;

type StructureCastOptions = {
  enemy: EnemyInstance;
  target: EnemyAttackTarget;
  extra: StructureCastState;
  deltaMs: number;
  kit: EnemyStructureCastCombat;
  palette: ArrowRainTelegraphPalette;
  aim: StructureCastAimFn;
  structures?: readonly StructureTarget[] | undefined;
  onStructureHit?: ((uid: string, amount: number) => void) | undefined;
  onWallHit?: (() => void) | undefined;
};

/**
 * Telegraphed building cast shared by the ranged kits. The enemy stops in its
 * kite band and locks a zone through `aim`; on the active frame the zone shows
 * one burst and `resolveStructureBlast` settles it. With no building in reach
 * the zone falls back to the normal target, so the kit still fights on an
 * empty board.
 */
export function updateStructureCast({
  enemy,
  target,
  extra,
  deltaMs,
  kit,
  palette,
  aim,
  structures = [],
  onStructureHit,
  onWallHit,
}: StructureCastOptions): { hitPlayer: boolean; damage: number } {
  const c = enemy.combat;
  const reg = enemy.sprite.scene.registry;
  if (c.cooldownMs > 0) c.cooldownMs = Math.max(0, c.cooldownMs - deltaMs);

  const dx = target.x - enemy.sprite.x;
  const dy = target.y - enemy.sprite.y;
  const dist = Math.hypot(dx, dy);
  if (c.phase === "idle") c.facing = Math.atan2(dy, dx);

  const zonePx = worldUnit(kit.zoneRadiusWu, reg);
  const minRange = worldUnit(
    rangedMinDistance(target, kit.preferredRangeWu - kit.kiteBandSlackWu),
    reg,
  );
  const inRange =
    dist <= worldUnit(kit.attackTriggerRangeWu, reg) && dist >= minRange;

  if (c.phase === "idle" && c.cooldownMs <= 0 && inRange) {
    beginCast({ enemy, target, extra, kit, zonePx, aim, palette, structures });
  }

  if (c.phase === "windup" && extra.telegraph) {
    updateArrowRainTelegraph(extra.telegraph, deltaMs, false, zonePx);
  }

  advanceCombatPhase(
    c,
    kit.windupMs,
    kit.activeMs,
    kit.recoveryMs,
    kit.cooldownMs,
    deltaMs,
  );

  let hitPlayer = false;
  let damage = 0;
  if (c.phase === "active" && !extra.done) {
    extra.done = true;
    if (extra.telegraph) {
      updateArrowRainTelegraph(extra.telegraph, deltaMs, true, zonePx);
    }
    // The ring has shown the area; the burst shows it went off.
    spawnZoneImpactBurst(
      enemy.sprite.scene,
      extra.zoneX,
      extra.zoneY,
      zonePx,
      palette,
    );
    stampBattlefieldDecal(enemy.sprite.scene, extra.zoneX, extra.zoneY, zonePx);
    const blast = resolveStructureBlast({
      target,
      zone: { x: extra.zoneX, y: extra.zoneY, radiusPx: zonePx },
      tune: kit,
      hitsStructures: extra.hitsStructures,
      structures,
      onlyUid: extra.lockedUid,
      onStructureHit,
      onWallHit,
    });
    hitPlayer = blast.hitPlayer;
    damage = blast.damage;
  }

  if (c.phase === "idle" || c.phase === "recovery") {
    destroyArrowRainTelegraph(extra.telegraph);
    extra.telegraph = undefined;
  }

  return { hitPlayer, damage };
}

/** Lock the aim point, commit the attack and spawn the windup telegraph. */
function beginCast({
  enemy,
  target,
  extra,
  kit,
  zonePx,
  aim,
  palette,
  structures,
}: {
  enemy: EnemyInstance;
  target: EnemyAttackTarget;
  extra: StructureCastState;
  kit: EnemyStructureCastCombat;
  zonePx: number;
  aim: StructureCastAimFn;
  palette: ArrowRainTelegraphPalette;
  structures: readonly StructureTarget[];
}): void {
  const c = enemy.combat;
  const reg = enemy.sprite.scene.registry;
  const locked = aim(structures, worldUnit(kit.castRangeWu, reg), zonePx);
  const point = locked ?? jitterTelegraphCenter(target.x, target.y);
  c.phase = "windup";
  c.phaseMs = 0;
  c.hitThisSwing = false;
  extra.done = false;
  extra.hitsStructures = locked !== null;
  extra.lockedUid = locked?.uid;
  extra.zoneX = point.x;
  extra.zoneY = point.y;
  commitEnemyAttack(
    c,
    enemy.sprite.x,
    enemy.sprite.y,
    target,
    extra.zoneX,
    extra.zoneY,
  );
  destroyArrowRainTelegraph(extra.telegraph);
  extra.telegraph = spawnArrowRainTelegraph(
    enemy.sprite.scene,
    extra.zoneX,
    extra.zoneY,
    kit.windupMs,
    zonePx,
    palette,
  );
}
