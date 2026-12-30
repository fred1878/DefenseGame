import type Phaser from "phaser";
import { playBruiserMeleeCritHitOnPlayerFx } from "../combat/fx/BruiserPlayerCritHitFx";
import { spawnPlayerMeleeHitFx } from "../combat/fx/ImpactDebrisFx";
import { attachPvfxProjectileFx } from "../combat/fx/SpellPvfxProjectileFx";
import { adventureActorScale, worldUnit } from "../config/worldScale";
import { COMBAT_FX_TEXTURE } from "../content/assets";
import { enemyMeleeFxClipId } from "../content/meleeFxAssets";
import {
  enemyProjectileTextureKey,
  PVFX_TEXTURE,
} from "../content/combatPvfxAssets";
import type { EnemyBehaviorId } from "../core/enemyBehaviorIds";
import type { EnemyOnHitPlayerDebuff } from "../combat/rules/playerDebuffs";
import { NO_CRIT_STATS, type EnemyCritStats } from "../core/enemyTuning";
import type { EnemyInstance } from "../entities/Enemy";
import type { StructureTarget } from "../entities/EnemyRangedCombat";
import { updateEnemyCombat } from "../entities/EnemyCombat";
import {
  updateArrowRainCombat,
  updateArtilleryCombat,
  updateCasterCombat,
  updateJavelineerCombat,
  updateLobberCombat,
  updateRangedHybridCombat,
  updateStationaryRangedCombat,
} from "../entities/EnemyRangedCombat";
import { enemyCollisionBodyRadius } from "../entities/entityPhysics";
import {
  type EnemyProjectile,
  spawnEnemyLobProjectile,
  spawnEnemyProjectile,
} from "../entities/Projectile";

export type EnemyAttackTarget = Parameters<typeof updateEnemyCombat>[1];

/** Everything one enemy's combat step needs for the current frame. */
export type EnemyCombatTickContext = {
  scene: Phaser.Scene;
  enemy: EnemyInstance;
  target: EnemyAttackTarget;
  delta: number;
  playerX: number;
  playerY: number;
  playerRadius: number;
  onWallHit?: (() => void) | undefined;
  nextProjectileId: (prefix: string) => string;
  maskWorldObject?: ((go: Phaser.GameObjects.GameObject) => void) | undefined;
  /** Adds a spawned enemy projectile to the frame's projectile list. */
  addProjectile: (proj: EnemyProjectile) => void;
  /** Live player buildings a building kit can aim at (world px), empty off-structure nights. */
  structureTargets?: readonly StructureTarget[] | undefined;
  /** Lands one caster hit on a building. */
  damageStructure?: ((uid: string, amount: number) => void) | undefined;
};

/**
 * Player damage from one behaviour step this frame, with the crit stats of the
 * kit that dealt it (row `damage` uses the melee kit).
 */
export type EnemyPlayerHit = {
  damage: number;
  onHitPlayerDebuffs?: EnemyOnHitPlayerDebuff[];
} & EnemyCritStats;

const NO_HIT: EnemyPlayerHit = { damage: 0, ...NO_CRIT_STATS };

/** One behaviour's combat step. */
export type EnemyCombatTick = (ctx: EnemyCombatTickContext) => EnemyPlayerHit;

/** A hit from one kit, or no hit at 0 damage (the kit's crit stats ride along). */
function kitHit(
  damage: number,
  crit: EnemyCritStats | undefined,
  onHitPlayerDebuffs?: EnemyOnHitPlayerDebuff[],
): EnemyPlayerHit {
  if (damage <= 0) return NO_HIT;
  return {
    damage,
    critChancePct: crit?.critChancePct ?? 0,
    critDamagePct: crit?.critDamagePct ?? 0,
    ...(onHitPlayerDebuffs?.length ? { onHitPlayerDebuffs } : {}),
  };
}

/** Default melee swipe (row `damage`) for behaviours without a ranged kit. */
const meleeCombat: EnemyCombatTick = (ctx) => {
  const { enemy: e, target } = ctx;
  if (!updateEnemyCombat(e, target, ctx.delta, ctx.onWallHit)) return NO_HIT;
  // Grunt hit sparks on the hero fire on the damage frame: the slash's strike
  // frame is timed to that same tick (finalizeEnemyMeleeFxTiming).
  if (
    target.kind === "player" &&
    enemyMeleeFxClipId(e.defId) === "grunt" &&
    ctx.scene.add
  ) {
    spawnPlayerMeleeHitFx(
      ctx.scene,
      target.x,
      target.y,
      e.combat.facing,
      ctx.maskWorldObject,
    );
  }
  return kitHit(
    e.damage,
    e.combatTuning.melee,
    e.combatTuning.melee?.onHitPlayer,
  );
};

const bruiserCombat: EnemyCombatTick = (ctx) => {
  const { enemy: e, target } = ctx;
  if (!updateEnemyCombat(e, target, ctx.delta, ctx.onWallHit)) return NO_HIT;
  if (target.kind === "player") {
    playBruiserMeleeCritHitOnPlayerFx(
      ctx.scene,
      target.x,
      target.y,
      ctx.maskWorldObject,
    );
  }
  return kitHit(
    e.damage,
    e.combatTuning.melee,
    e.combatTuning.melee?.onHitPlayer,
  );
};

const arrowRainCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.arrowRain) return meleeCombat(ctx);
  const rain = updateArrowRainCombat(
    e,
    ctx.target,
    e.arrowRain,
    ctx.delta,
    ctx.onWallHit,
  );
  return kitHit(rain.hitPlayer ? rain.damage : 0, e.combatTuning.arrowRain);
};

const javelineerCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.javelineer) return meleeCombat(ctx);
  const jav = updateJavelineerCombat(
    e,
    ctx.target,
    e.javelineer,
    ctx.delta,
    ctx.onWallHit,
  );
  if (jav.spawnJavelin) {
    const req = jav.spawnJavelin;
    const id = ctx.nextProjectileId("ej_");
    const javTune = e.combatTuning.javelineer!;
    const javProj = spawnEnemyProjectile(
      ctx.scene,
      req.fromX,
      req.fromY,
      req.toX,
      req.toY,
      worldUnit(javTune.projectileSpeedWu, ctx.scene.registry),
      req.damage,
      worldUnit(javTune.projectileMaxTravelWu, ctx.scene.registry),
      id,
      e.damageType,
    );
    javProj.sourceEnemyId = e.id;
    javProj.attackerCrit = javTune;
    ctx.maskWorldObject?.(javProj.sprite);
    ctx.addProjectile(javProj);
  }
  return kitHit(jav.meleeHit ? e.damage : 0, e.combatTuning.melee);
};

const stationaryRangedCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.stationaryRanged) return meleeCombat(ctx);
  const bolt = updateStationaryRangedCombat(
    e,
    ctx.target,
    e.stationaryRanged,
    ctx.delta,
    ctx.onWallHit,
  );
  if (bolt.spawnBolt) {
    const req = bolt.spawnBolt;
    const tune = e.combatTuning.stationaryRanged!;
    const id = ctx.nextProjectileId("es_");
    const boltTexture = enemyProjectileTextureKey(
      ctx.scene,
      e.defId,
      COMBAT_FX_TEXTURE.stoneThrow,
    );
    const boltProj = spawnEnemyProjectile(
      ctx.scene,
      req.fromX,
      req.fromY,
      req.toX,
      req.toY,
      worldUnit(tune.projectileSpeedWu, ctx.scene.registry),
      req.damage,
      worldUnit(tune.projectileMaxTravelWu, ctx.scene.registry),
      id,
      e.damageType,
      boltTexture,
    );
    if (boltTexture === PVFX_TEXTURE.arrowFlight) {
      attachPvfxProjectileFx(
        ctx.scene,
        boltProj,
        boltTexture,
        ctx.maskWorldObject,
      );
    }
    boltProj.sourceEnemyId = e.id;
    boltProj.attackerCrit = tune;
    if (tune.onHitPlayer?.length) {
      boltProj.onHitPlayerDebuffs = tune.onHitPlayer;
    }
    ctx.maskWorldObject?.(boltProj.sprite);
    ctx.addProjectile(boltProj);
  }
  return NO_HIT;
};

const rangedHybridCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.rangedHybrid) return meleeCombat(ctx);
  const hybrid = updateRangedHybridCombat(
    e,
    ctx.target,
    e.rangedHybrid,
    ctx.delta,
    ctx.onWallHit,
  );
  if (hybrid.spawnBolt) {
    const req = hybrid.spawnBolt;
    const tune = e.combatTuning.stationaryRanged!;
    const id = ctx.nextProjectileId("eh_");
    const hybridProj = spawnEnemyProjectile(
      ctx.scene,
      req.fromX,
      req.fromY,
      req.toX,
      req.toY,
      worldUnit(tune.projectileSpeedWu, ctx.scene.registry),
      req.damage,
      worldUnit(tune.projectileMaxTravelWu, ctx.scene.registry),
      id,
      e.damageType,
    );
    hybridProj.sourceEnemyId = e.id;
    hybridProj.attackerCrit = tune;
    ctx.maskWorldObject?.(hybridProj.sprite);
    ctx.addProjectile(hybridProj);
  }
  return kitHit(
    hybrid.meleeHit ? e.damage : 0,
    e.combatTuning.melee,
    e.combatTuning.melee?.onHitPlayer,
  );
};

const casterCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.caster) return meleeCombat(ctx);
  const spell = updateCasterCombat(
    e,
    ctx.target,
    e.caster,
    ctx.delta,
    ctx.structureTargets,
    ctx.damageStructure,
    ctx.onWallHit,
  );
  return kitHit(
    spell.hitPlayer ? spell.damage : 0,
    e.combatTuning.caster,
    e.combatTuning.caster?.onHitPlayer,
  );
};

const artilleryCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.artillery) return meleeCombat(ctx);
  const shot = updateArtilleryCombat(
    e,
    ctx.target,
    e.artillery,
    ctx.delta,
    ctx.structureTargets,
    ctx.damageStructure,
    ctx.onWallHit,
  );
  return kitHit(
    shot.hitPlayer ? shot.damage : 0,
    e.combatTuning.artillery,
    e.combatTuning.artillery?.onHitPlayer,
  );
};

const chargerCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  const extra = e.behaviorExtra;
  const chargerTune = e.combatTuning.charger!;
  if (
    extra.chargeActiveMs > 0 &&
    ctx.target.kind === "player" &&
    !extra.chargeHitThisDash
  ) {
    const reg = e.sprite.scene.registry;
    const bodyR = worldUnit(enemyCollisionBodyRadius(e.defId), reg);
    const slackWu = worldUnit(chargerTune.chargeHitSlackWu, reg);
    const touch =
      Math.hypot(ctx.playerX - e.sprite.x, ctx.playerY - e.sprite.y) <=
      bodyR + ctx.playerRadius + slackWu;
    if (touch) {
      extra.chargeHitThisDash = true;
      return kitHit(chargerTune.chargeDamage, chargerTune);
    }
    return NO_HIT;
  }
  if (extra.chargeActiveMs <= 0 && extra.chargeWindupMs <= 0) {
    return meleeCombat(ctx);
  }
  return NO_HIT;
};

const lobberCombat: EnemyCombatTick = (ctx) => {
  const e = ctx.enemy;
  if (!e.lobber) return meleeCombat(ctx);
  const lob = updateLobberCombat(
    e,
    ctx.target,
    e.lobber,
    ctx.delta,
    ctx.onWallHit,
  );
  if (lob.spawnLob) {
    const req = lob.spawnLob;
    const tune = e.combatTuning.lobber!;
    const id = ctx.nextProjectileId("el_");
    const proj = spawnEnemyLobProjectile(
      ctx.scene,
      req.fromX,
      req.fromY,
      req.toX,
      req.toY,
      tune.projectileSpeedWu * adventureActorScale(ctx.scene.registry),
      req.damage,
      tune.blastRadiusWu,
      id,
      e.damageType,
    );
    (proj as EnemyProjectile & { lobDamageScale?: number }).lobDamageScale =
      req.blastDamageScale;
    proj.sourceEnemyId = e.id;
    proj.attackerCrit = tune;
    ctx.maskWorldObject?.(proj.sprite);
    ctx.addProjectile(proj);
  }
  return NO_HIT;
};

/**
 * Combat step per behaviour id. Exhaustive: adding an id to
 * `ENEMY_BEHAVIOR_IDS` fails to compile until it has a combat entry here.
 */
const ENEMY_COMBAT: Record<EnemyBehaviorId, EnemyCombatTick> = {
  meleeChaser: meleeCombat,
  bruiser: bruiserCombat,
  arrowRainArcher: arrowRainCombat,
  javelineer: javelineerCombat,
  stationaryRanged: stationaryRangedCombat,
  wallSiege: meleeCombat,
  charger: chargerCombat,
  lobber: lobberCombat,
  caster: casterCombat,
  artillery: artilleryCombat,
  rangedHybrid: rangedHybridCombat,
  ward: meleeCombat,
  shieldBearer: meleeCombat,
  blinkStalker: rangedHybridCombat,
};

export function enemyCombatTick(behavior: EnemyBehaviorId): EnemyCombatTick {
  return ENEMY_COMBAT[behavior];
}
