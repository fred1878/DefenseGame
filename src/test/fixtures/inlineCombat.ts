import type {
  EnemyArrowRainCombat,
  EnemyAttackMovement,
  EnemyChargerCombat,
  EnemyCombatPartial,
  EnemyMeleeCombat,
  EnemyHybridCombat,
  EnemyJavelineerCombat,
  EnemyLobberCombat,
  EnemyStationaryRangedCombat,
  EnemyWallCombat,
  EnemyWallSiegeCombat,
} from "../../core/enemyTuning";

/** Shipped default for most kits: hold still while the attack plays. */
export const stillAttackMovement: EnemyAttackMovement = {
  windupMul: 0,
  activeMul: 0,
  recoveryMul: 0,
};

/** Minimal inline combat blocks for behavior tests (not shipped tuning). */
export const testWallCombat: EnemyWallCombat = {
  damage: 6,
  triggerRangeWu: 42,
  hitRangeWu: 34,
};

export const testMeleeCombat: NonNullable<EnemyCombatPartial["melee"]> = {
  critChancePct: 0,
  critDamagePct: 0,
  triggerRangeWu: 72,
  rangeWu: 68,
  meleeChaseStandoffWu: 3,
  arcDeg: 70,
  windupMs: 160,
  activeMs: 150,
  recoveryMs: 300,
  cooldownMs: 350,
  fxStartMs: 160,
  fxDurationMs: 200,
  fxRecycleOnDeath: false,
  fxSurvivesStun: false,
  vfxDisplayW: 112,
  vfxDisplayH: 112,
  vfxOffsetWu: 26,
  attackMovement: stillAttackMovement,
};

/** Full `EnemyMeleeCombat` for tests (fixture is complete; partial type is for JSON blocks). */
export function inlineEnemyMeleeCombat(
  overrides: Partial<EnemyMeleeCombat> = {},
): EnemyMeleeCombat {
  return { ...testMeleeCombat, ...overrides } as EnemyMeleeCombat;
}

export const testChargerCombat: EnemyChargerCombat = {
  critChancePct: 0,
  critDamagePct: 0,
  chargeDamage: 30,
  dashMinRangeWu: 40,
  dashTriggerRangeWu: 120,
  dashWindupMs: 280,
  dashDurationMs: 400,
  dashSpeedMul: 2,
  dashCooldownMs: 2000,
  dashOvershootRangeWu: 64,
  chargeHitSlackWu: 0,
};

export const testWallSiegeCombat: EnemyWallSiegeCombat = {
  playerAggroRadiusWu: 80,
};

export const testStationaryRangedCombat: EnemyStationaryRangedCombat = {
  critChancePct: 0,
  critDamagePct: 0,
  damage: 10,
  preferredRangeWu: 210,
  attackTriggerRangeWu: 290,
  kiteBandSlackWu: 22,
  windupMs: 400,
  activeMs: 80,
  recoveryMs: 400,
  cooldownMs: 1200,
  projectileSpeedWu: 300,
  projectileMaxTravelWu: 200,
  attackMovement: stillAttackMovement,
};

export const testArrowRainCombat: EnemyArrowRainCombat = {
  critChancePct: 0,
  critDamagePct: 0,
  damage: 10,
  preferredRangeWu: 120,
  attackTriggerRangeWu: 150,
  kiteBandSlackWu: 24,
  windupMs: 800,
  activeMs: 1000,
  recoveryMs: 500,
  cooldownMs: 2000,
  zoneRadiusWu: 60,
  tickIntervalMs: 250,
  tickDamageScale: 0.5,
  maxTicks: 4,
  attackMovement: stillAttackMovement,
};

export const testJavelineerCombat: EnemyJavelineerCombat = {
  critChancePct: 0,
  critDamagePct: 0,
  damage: 10,
  minRangeWu: 80,
  maxRangeWu: 289,
  kiteBandSlackWu: 28,
  strafeSpeedMul: 0.9,
  orbitFlipMs: 1200,
  windupMs: 300,
  activeMs: 100,
  recoveryMs: 400,
  cooldownMs: 1000,
  projectileSpeedWu: 320,
  projectileMaxTravelWu: 220,
  attackMovement: stillAttackMovement,
};

export const testLobberCombat: EnemyLobberCombat = {
  critChancePct: 0,
  critDamagePct: 0,
  damage: 10,
  preferredRangeWu: 200,
  attackTriggerRangeWu: 260,
  kiteBandSlackWu: 20,
  windupMs: 400,
  activeMs: 100,
  recoveryMs: 300,
  cooldownMs: 1200,
  projectileSpeedWu: 260,
  blastRadiusWu: 50,
  blastDamageScale: 0.6,
  impactVfxBlastMul: 1,
  attackCreepSpeedMul: 0.5,
  attackMovement: stillAttackMovement,
};

export const testHybridCombat: EnemyHybridCombat = {
  closeMeleeRadiusWu: 90,
  preferredRangeWu: 220,
  maxMeleeSwings: 2,
  retreatRangeSlackWu: 40,
};
