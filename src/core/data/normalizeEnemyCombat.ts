import { finalizeEnemyMeleeFxTiming } from "../../combat/fx/meleeFxTiming";
import {
  ConfigLoadError,
  optionalFiniteNumber,
  requireBoolean,
  requireNumberFields,
  requireRecord,
} from "./configValidation";
import { parseOnHitPlayerDebuffs } from "./normalizeEnemyOnHitPlayer";
import type {
  EnemyArrowRainCombat,
  EnemyAttackMovement,
  EnemyAuraCombat,
  EnemyBlinkCombat,
  EnemyChargerCombat,
  EnemyHybridCombat,
  EnemyJavelineerCombat,
  EnemyLobberCombat,
  EnemyMeleeCombat,
  EnemyShieldCombat,
  EnemySplitCombat,
  EnemyHealCombat,
  EnemyStationaryRangedCombat,
  EnemyStructureCastCombat,
  EnemyWallCombat,
  EnemyWallSiegeCombat,
  EnemyWardCombat,
  EnemyCombatPartial,
} from "../enemyTuning";

const MELEE_CHASE_STANDOFF_BEHAVIORS = new Set([
  "meleeChaser",
  "bruiser",
  "wallSiege",
  "charger",
  "ward",
  "javelineer",
  "rangedHybrid",
  "shieldBearer",
  "blinkStalker",
]);

export const ENEMY_COMBAT_WALL_KEYS = [
  "damage",
  "triggerRangeWu",
  "hitRangeWu",
] as const;
export const ENEMY_COMBAT_MELEE_KEYS = [
  "critChancePct",
  "critDamagePct",
  "triggerRangeWu",
  "rangeWu",
  "arcDeg",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "cooldownMs",
  "fxStartMs",
  "vfxDisplayW",
  "vfxDisplayH",
  "vfxOffsetWu",
] as const;
export const ENEMY_COMBAT_MELEE_OPTIONAL_KEYS = ["fxDurationMs"] as const;
/** Optional debuffs when a kit damages the player (melee, bolts, caster/artillery zones). */
export const ENEMY_COMBAT_ON_HIT_PLAYER_KEY = "onHitPlayer" as const;
export const ENEMY_COMBAT_MELEE_BOOL_KEYS = [
  "fxRecycleOnDeath",
  "fxSurvivesStun",
] as const;
export const ENEMY_COMBAT_MELEE_CHASE_STANDOFF_KEY =
  "meleeChaseStandoffWu" as const;
export const ENEMY_COMBAT_ARROW_RAIN_KEYS = [
  "damage",
  "critChancePct",
  "critDamagePct",
  "preferredRangeWu",
  "attackTriggerRangeWu",
  "kiteBandSlackWu",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "cooldownMs",
  "zoneRadiusWu",
  "tickIntervalMs",
  "tickDamageScale",
  "maxTicks",
] as const;
export const ENEMY_COMBAT_JAVELINEER_KEYS = [
  "damage",
  "critChancePct",
  "critDamagePct",
  "minRangeWu",
  "maxRangeWu",
  "kiteBandSlackWu",
  "strafeSpeedMul",
  "orbitFlipMs",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "cooldownMs",
  "projectileSpeedWu",
  "projectileMaxTravelWu",
] as const;
export const ENEMY_COMBAT_STATIONARY_RANGED_KEYS = [
  "damage",
  "critChancePct",
  "critDamagePct",
  "preferredRangeWu",
  "attackTriggerRangeWu",
  "kiteBandSlackWu",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "cooldownMs",
  "projectileSpeedWu",
  "projectileMaxTravelWu",
] as const;
export const ENEMY_COMBAT_WALL_SIEGE_KEYS = ["playerAggroRadiusWu"] as const;
export const ENEMY_COMBAT_CHARGER_KEYS = [
  "chargeDamage",
  "critChancePct",
  "critDamagePct",
  "dashMinRangeWu",
  "dashTriggerRangeWu",
  "dashWindupMs",
  "dashDurationMs",
  "dashSpeedMul",
  "dashCooldownMs",
  "dashOvershootRangeWu",
  "chargeHitSlackWu",
] as const;
export const ENEMY_COMBAT_LOBBER_KEYS = [
  "damage",
  "critChancePct",
  "critDamagePct",
  "preferredRangeWu",
  "attackTriggerRangeWu",
  "kiteBandSlackWu",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "cooldownMs",
  "projectileSpeedWu",
  "blastRadiusWu",
  "blastDamageScale",
  "impactVfxBlastMul",
  "attackCreepSpeedMul",
] as const;
export const ENEMY_COMBAT_STRUCTURE_CAST_KEYS = [
  "damage",
  "critChancePct",
  "critDamagePct",
  "preferredRangeWu",
  "attackTriggerRangeWu",
  "kiteBandSlackWu",
  "castRangeWu",
  "zoneRadiusWu",
  "structureDamageScale",
  "windupMs",
  "activeMs",
  "recoveryMs",
  "cooldownMs",
] as const;
export const ENEMY_COMBAT_WARD_KEYS = [
  "protectRadiusWu",
  "screenOffsetWu",
  "playerAggroRadiusWu",
  "postHoldRadiusWu",
  "postHoldExitRadiusWu",
  "postBreakMoveWu",
  "postGraceMs",
  "postFacingSlackDeg",
] as const;
export const ENEMY_COMBAT_HYBRID_KEYS = [
  "closeMeleeRadiusWu",
  "preferredRangeWu",
  "maxMeleeSwings",
  "retreatRangeSlackWu",
] as const;
export const ENEMY_COMBAT_SHIELD_KEYS = [
  "blockRadiusWu",
  "blockCooldownMs",
] as const;
export const ENEMY_COMBAT_BLINK_KEYS = [
  "blinkMinRangeWu",
  "blinkMaxRangeWu",
  "blinkWindupMs",
  "blinkCooldownMs",
  "blinkLandingRangeWu",
] as const;
export const ENEMY_COMBAT_AURA_KEYS = ["radiusWu", "speedMul"] as const;
export const ENEMY_COMBAT_SPLIT_KEYS = [
  "count",
  "hpPct",
  "radiusWu",
  "maxDepth",
] as const;
export const ENEMY_COMBAT_HEAL_KEYS = [
  "radiusWu",
  "amount",
  "cooldownMs",
] as const;

/** All boot-required combat section key lists keyed by `combat` property name. */
export const ENEMY_COMBAT_KIT_KEY_LISTS = {
  wall: ENEMY_COMBAT_WALL_KEYS,
  melee: ENEMY_COMBAT_MELEE_KEYS,
  arrowRain: ENEMY_COMBAT_ARROW_RAIN_KEYS,
  javelineer: ENEMY_COMBAT_JAVELINEER_KEYS,
  stationaryRanged: ENEMY_COMBAT_STATIONARY_RANGED_KEYS,
  wallSiege: ENEMY_COMBAT_WALL_SIEGE_KEYS,
  charger: ENEMY_COMBAT_CHARGER_KEYS,
  lobber: ENEMY_COMBAT_LOBBER_KEYS,
  caster: ENEMY_COMBAT_STRUCTURE_CAST_KEYS,
  artillery: ENEMY_COMBAT_STRUCTURE_CAST_KEYS,
  ward: ENEMY_COMBAT_WARD_KEYS,
  hybrid: ENEMY_COMBAT_HYBRID_KEYS,
  shield: ENEMY_COMBAT_SHIELD_KEYS,
  blink: ENEMY_COMBAT_BLINK_KEYS,
  aura: ENEMY_COMBAT_AURA_KEYS,
  split: ENEMY_COMBAT_SPLIT_KEYS,
  heal: ENEMY_COMBAT_HEAL_KEYS,
} as const;

const BEHAVIOR_KIT_SECTIONS: Record<string, (keyof EnemyCombatPartial)[]> = {
  arrowRainArcher: ["arrowRain"],
  javelineer: ["javelineer"],
  stationaryRanged: ["stationaryRanged"],
  wallSiege: ["wallSiege"],
  charger: ["charger"],
  lobber: ["lobber"],
  caster: ["caster"],
  artillery: ["artillery"],
  ward: ["ward"],
  rangedHybrid: ["stationaryRanged", "hybrid"],
  shieldBearer: ["ward", "shield"],
  blinkStalker: ["stationaryRanged", "hybrid", "blink"],
};

function section<T extends Record<string, number>>(
  raw: unknown,
  path: string,
  keys: readonly string[],
): T {
  const block = requireRecord(raw, path);
  return requireNumberFields(block, keys, path) as T;
}

/**
 * Crit fields are required on every kit that deals player damage, and a chance
 * outside 0–100 or a negative crit damage is a data error, not a clamp.
 */
function requireCritStats(
  stats: { critChancePct: number; critDamagePct: number },
  path: string,
): void {
  if (stats.critChancePct < 0 || stats.critChancePct > 100) {
    throw new ConfigLoadError(
      `${path}.critChancePct must be between 0 and 100`,
    );
  }
  if (stats.critDamagePct < 0) {
    throw new ConfigLoadError(`${path}.critDamagePct must be >= 0`);
  }
}

/** Boot-required keys for `attackMovement` on phased attack kits. */
export const ENEMY_ATTACK_MOVEMENT_KEYS = [
  "windupMul",
  "activeMul",
  "recoveryMul",
] as const;

export function requireAttackMovement(
  raw: unknown,
  path: string,
): EnemyAttackMovement {
  const block = requireRecord(raw, path);
  const nums = requireNumberFields(block, ENEMY_ATTACK_MOVEMENT_KEYS, path);
  const out: EnemyAttackMovement = {
    windupMul: nums.windupMul!,
    activeMul: nums.activeMul!,
    recoveryMul: nums.recoveryMul!,
  };
  for (const key of ENEMY_ATTACK_MOVEMENT_KEYS) {
    const value = out[key];
    if (value < 0) {
      throw new ConfigLoadError(`${path}.${key} must be >= 0`);
    }
  }
  return out;
}

function withAttackMovement<T extends Record<string, number>>(
  raw: unknown,
  path: string,
  base: T,
): T & { attackMovement: EnemyAttackMovement } {
  const block = requireRecord(raw, path);
  return {
    ...base,
    attackMovement: requireAttackMovement(
      block.attackMovement,
      `${path}.attackMovement`,
    ),
  };
}

export function requireEnemyWallCombat(
  raw: unknown,
  path: string,
): EnemyWallCombat {
  return section<EnemyWallCombat>(raw, path, ENEMY_COMBAT_WALL_KEYS);
}

export function requireEnemyMeleeCombat(
  behavior: string,
  raw: unknown,
  path: string,
  enemyId: string,
): EnemyMeleeCombat {
  const block = requireRecord(raw, path);
  const base = requireNumberFields(block, ENEMY_COMBAT_MELEE_KEYS, path);
  const fxDurationMs = optionalFiniteNumber(
    block.fxDurationMs,
    `${path}.fxDurationMs`,
  );
  const preFx: Omit<EnemyMeleeCombat, "attackMovement"> = {
    critChancePct: base.critChancePct!,
    critDamagePct: base.critDamagePct!,
    triggerRangeWu: base.triggerRangeWu!,
    rangeWu: base.rangeWu!,
    arcDeg: base.arcDeg!,
    windupMs: base.windupMs!,
    activeMs: base.activeMs!,
    recoveryMs: base.recoveryMs!,
    cooldownMs: base.cooldownMs!,
    fxStartMs: base.fxStartMs!,
    fxDurationMs,
    fxRecycleOnDeath: requireBoolean(
      block.fxRecycleOnDeath,
      `${path}.fxRecycleOnDeath`,
    ),
    fxSurvivesStun: requireBoolean(
      block.fxSurvivesStun,
      `${path}.fxSurvivesStun`,
    ),
    vfxDisplayW: base.vfxDisplayW!,
    vfxDisplayH: base.vfxDisplayH!,
    vfxOffsetWu: base.vfxOffsetWu!,
  };
  requireCritStats(preFx, path);
  if (MELEE_CHASE_STANDOFF_BEHAVIORS.has(behavior)) {
    const standoff = requireNumberFields(block, ["meleeChaseStandoffWu"], path)
      .meleeChaseStandoffWu!;
    preFx.meleeChaseStandoffWu = standoff;
  }
  const attackMovement = requireAttackMovement(
    block.attackMovement,
    `${path}.attackMovement`,
  );
  const onHitPlayer = parseOnHitPlayerDebuffs(
    block.onHitPlayer,
    `${path}.onHitPlayer`,
  );
  const melee = {
    ...preFx,
    attackMovement,
    ...(onHitPlayer ? { onHitPlayer } : {}),
  };
  return finalizeEnemyMeleeFxTiming(enemyId, melee);
}

export function requireEnemyArrowRainCombat(
  raw: unknown,
  path: string,
): EnemyArrowRainCombat {
  const resolved = withAttackMovement(
    raw,
    path,
    section<Omit<EnemyArrowRainCombat, "attackMovement">>(
      raw,
      path,
      ENEMY_COMBAT_ARROW_RAIN_KEYS,
    ),
  );
  requireCritStats(resolved, path);
  return resolved;
}

export function requireEnemyJavelineerCombat(
  raw: unknown,
  path: string,
): EnemyJavelineerCombat {
  const resolved = withAttackMovement(
    raw,
    path,
    section<Omit<EnemyJavelineerCombat, "attackMovement">>(
      raw,
      path,
      ENEMY_COMBAT_JAVELINEER_KEYS,
    ),
  );
  requireCritStats(resolved, path);
  return resolved;
}

export function requireEnemyStationaryRangedCombat(
  raw: unknown,
  path: string,
): EnemyStationaryRangedCombat {
  const resolved = withAttackMovement(
    raw,
    path,
    section<
      Omit<EnemyStationaryRangedCombat, "attackMovement" | "onHitPlayer">
    >(raw, path, ENEMY_COMBAT_STATIONARY_RANGED_KEYS),
  );
  requireCritStats(resolved, path);
  const block = requireRecord(raw, path);
  const onHitPlayer = parseOnHitPlayerDebuffs(
    block.onHitPlayer,
    `${path}.onHitPlayer`,
  );
  return onHitPlayer ? { ...resolved, onHitPlayer } : resolved;
}

export function requireEnemyWallSiegeCombat(
  raw: unknown,
  path: string,
): EnemyWallSiegeCombat {
  return section<EnemyWallSiegeCombat>(raw, path, ENEMY_COMBAT_WALL_SIEGE_KEYS);
}

export function requireEnemyChargerCombat(
  raw: unknown,
  path: string,
): EnemyChargerCombat {
  const resolved = section<EnemyChargerCombat>(
    raw,
    path,
    ENEMY_COMBAT_CHARGER_KEYS,
  );
  requireCritStats(resolved, path);
  return resolved;
}

export function requireEnemyLobberCombat(
  raw: unknown,
  path: string,
): EnemyLobberCombat {
  const resolved = withAttackMovement(
    raw,
    path,
    section<Omit<EnemyLobberCombat, "attackMovement">>(
      raw,
      path,
      ENEMY_COMBAT_LOBBER_KEYS,
    ),
  );
  if (resolved.attackCreepSpeedMul < 0) {
    throw new ConfigLoadError(`${path}.attackCreepSpeedMul must be >= 0`);
  }
  const aggro = optionalFiniteNumber(
    requireRecord(raw, path).playerAggroRadiusWu,
    `${path}.playerAggroRadiusWu`,
  );
  requireCritStats(resolved, path);
  return aggro === undefined
    ? resolved
    : { ...resolved, playerAggroRadiusWu: aggro };
}

/** `caster` and `artillery` author the same kit; only the aim rule differs. */
export function requireEnemyStructureCastCombat(
  raw: unknown,
  path: string,
): EnemyStructureCastCombat {
  const resolved = withAttackMovement(
    raw,
    path,
    section<Omit<EnemyStructureCastCombat, "attackMovement" | "onHitPlayer">>(
      raw,
      path,
      ENEMY_COMBAT_STRUCTURE_CAST_KEYS,
    ),
  );
  requireCritStats(resolved, path);
  const block = requireRecord(raw, path);
  const onHitPlayer = parseOnHitPlayerDebuffs(
    block.onHitPlayer,
    `${path}.onHitPlayer`,
  );
  return onHitPlayer ? { ...resolved, onHitPlayer } : resolved;
}

export function requireEnemyWardCombat(
  raw: unknown,
  path: string,
): EnemyWardCombat {
  return section<EnemyWardCombat>(raw, path, ENEMY_COMBAT_WARD_KEYS);
}

export function requireEnemyHybridCombat(
  raw: unknown,
  path: string,
): EnemyHybridCombat {
  return section<EnemyHybridCombat>(raw, path, ENEMY_COMBAT_HYBRID_KEYS);
}

export function requireEnemyShieldCombat(
  raw: unknown,
  path: string,
): EnemyShieldCombat {
  return section<EnemyShieldCombat>(raw, path, ENEMY_COMBAT_SHIELD_KEYS);
}

export function requireEnemyBlinkCombat(
  raw: unknown,
  path: string,
): EnemyBlinkCombat {
  return section<EnemyBlinkCombat>(raw, path, ENEMY_COMBAT_BLINK_KEYS);
}

export function requireEnemyAuraCombat(
  raw: unknown,
  path: string,
): EnemyAuraCombat {
  return section<EnemyAuraCombat>(raw, path, ENEMY_COMBAT_AURA_KEYS);
}

export function requireEnemySplitCombat(
  raw: unknown,
  path: string,
): EnemySplitCombat {
  return section<EnemySplitCombat>(raw, path, ENEMY_COMBAT_SPLIT_KEYS);
}

export function requireEnemyHealCombat(
  raw: unknown,
  path: string,
): EnemyHealCombat {
  return section<EnemyHealCombat>(raw, path, ENEMY_COMBAT_HEAL_KEYS);
}

/** Required `combat` kit sections for a behavior id. */
export function behaviorCombatKitSections(
  behavior: string,
): (keyof EnemyCombatPartial)[] {
  return BEHAVIOR_KIT_SECTIONS[behavior] ?? [];
}
