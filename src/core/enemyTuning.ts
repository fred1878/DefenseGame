import {
  enemyCollisionBodyRadius,
  playerBodyRadiusPx,
} from "../entities/entityPhysics";
import { ConfigLoadError } from "./data/configValidation";
import {
  behaviorCombatKitSections,
  requireEnemyArrowRainCombat,
  requireEnemyStructureCastCombat,
  requireEnemyChargerCombat,
  requireEnemyHybridCombat,
  requireEnemyJavelineerCombat,
  requireEnemyLobberCombat,
  requireEnemyMeleeCombat,
  requireEnemyStationaryRangedCombat,
  requireEnemyWallCombat,
  requireEnemyWallSiegeCombat,
  requireEnemyWardCombat,
  requireEnemyShieldCombat,
  requireEnemyBlinkCombat,
  requireEnemyAuraCombat,
  requireEnemySplitCombat,
  requireEnemyHealCombat,
} from "./data/normalizeEnemyCombat";

/**
 * Crit stats a kit's player damage rolls, authored per kit in `enemies.json`.
 * Both are required wherever the kit defines attack damage (0 = never crits).
 */
export type EnemyCritStats = {
  /** Percent chance one of this kit's hits on the player crits. */
  critChancePct: number;
  /** Extra damage a crit adds, in percent (50 = ×1.5). */
  critDamagePct: number;
};

/** A kit or slot that never crits (every authored kit defaults to this at 0). */
export const NO_CRIT_STATS: EnemyCritStats = {
  critChancePct: 0,
  critDamagePct: 0,
};

/** Movement speed multipliers during an attack kit's combat phases. `0` holds still. */
export type EnemyAttackMovement = {
  windupMul: number;
  activeMul: number;
  recoveryMul: number;
};

/** Telegraphed building cast: the `caster` cluster and the `artillery` shell. */
type StructureCastCombatPartial = {
  damage?: number;
  /** Required in JSON: chance the cast crits the player (+ its damage below). */
  critChancePct?: number;
  /** Required in JSON: extra damage a crit adds, in percent. */
  critDamagePct?: number;
  preferredRangeWu?: number;
  attackTriggerRangeWu?: number;
  kiteBandSlackWu?: number;
  /** Furthest WU from the caster a building may sit and still be aimed at. */
  castRangeWu?: number;
  /** Px radius of the telegraphed zone and the blast it lands. */
  zoneRadiusWu?: number;
  /** Dimensionless share of `damage` each building in the zone takes. */
  structureDamageScale?: number;
  windupMs?: number;
  activeMs?: number;
  recoveryMs?: number;
  cooldownMs?: number;
  /** Speed multipliers while this cast is in windup/active/recovery. */
  attackMovement?: {
    windupMul?: number;
    activeMul?: number;
    recoveryMul?: number;
  };
};

/** Partial combat stats as authored in `public/data/enemies.json` (`combat` object). */
export type EnemyCombatPartial = {
  /** Wall objective attacks (all behaviors). */
  wall?: {
    damage?: number;
    triggerRangeWu?: number;
    hitRangeWu?: number;
  };
  /** Melee arc vs player (`meleeChaser` and javelineer too-close fallback). */
  melee?: {
    /** Required in JSON: chance this swipe crits (+ its damage below). */
    critChancePct?: number;
    /** Required in JSON: extra damage this swipe's crit adds, in percent. */
    critDamagePct?: number;
    triggerRangeWu?: number;
    rangeWu?: number;
    /** Extra gap (WU) when chase stops before player body contact — per enemy only, no global default. */
    meleeChaseStandoffWu?: number;
    arcDeg?: number;
    windupMs?: number;
    activeMs?: number;
    recoveryMs?: number;
    cooldownMs?: number;
    /** Ms after windup begins before melee swipe VFX spawns (required when `melee` is authored). */
    fxStartMs?: number;
    /** Target on-screen VFX length in ms; default sheet natural duration. */
    fxDurationMs?: number;
    /** Required in JSON: stop and recycle a playing swipe when the enemy dies. */
    fxRecycleOnDeath?: boolean;
    /** Required in JSON: keep a playing swipe running when a stun interrupts. */
    fxSurvivesStun?: boolean;
    /** Art px display width before world display scaling (melee swipe PVFX). */
    vfxDisplayW?: number;
    /** Art px display height before world display scaling. */
    vfxDisplayH?: number;
    /** Spawn offset along attack facing from attacker center (WU). */
    vfxOffsetWu?: number;
    /** Speed multipliers while this melee attack is in windup/active/recovery. */
    attackMovement?: {
      windupMul?: number;
      activeMul?: number;
      recoveryMul?: number;
    };
  };
  /** Floor AoE (`arrowRainArcher` behavior). */
  arrowRain?: {
    damage?: number;
    /** Required in JSON: chance a rain tick crits (+ its damage below). */
    critChancePct?: number;
    /** Required in JSON: extra damage a rain tick's crit adds, in percent. */
    critDamagePct?: number;
    preferredRangeWu?: number;
    attackTriggerRangeWu?: number;
    kiteBandSlackWu?: number;
    windupMs?: number;
    activeMs?: number;
    recoveryMs?: number;
    cooldownMs?: number;
    zoneRadiusWu?: number;
    tickIntervalMs?: number;
    tickDamageScale?: number;
    maxTicks?: number;
    /** Speed multipliers while this volley is in windup/active/recovery. */
    attackMovement?: {
      windupMul?: number;
      activeMul?: number;
      recoveryMul?: number;
    };
  };
  /** Kite + javelin toss (`javelineer` behavior). */
  javelineer?: {
    damage?: number;
    /** Required in JSON: chance a toss crits (+ its damage below). */
    critChancePct?: number;
    /** Required in JSON: extra damage a toss's crit adds, in percent. */
    critDamagePct?: number;
    minRangeWu?: number;
    maxRangeWu?: number;
    kiteBandSlackWu?: number;
    strafeSpeedMul?: number;
    orbitFlipMs?: number;
    windupMs?: number;
    activeMs?: number;
    recoveryMs?: number;
    cooldownMs?: number;
    projectileSpeedWu?: number;
    projectileMaxTravelWu?: number;
    /** Speed multipliers while this javelin throw is in windup/active/recovery. */
    attackMovement?: {
      windupMul?: number;
      activeMul?: number;
      recoveryMul?: number;
    };
  };
  /** Hold position + straight bolt (`stationaryRanged` behavior). */
  stationaryRanged?: {
    damage?: number;
    /** Required in JSON: chance a bolt crits (+ its damage below). */
    critChancePct?: number;
    /** Required in JSON: extra damage a bolt's crit adds, in percent. */
    critDamagePct?: number;
    preferredRangeWu?: number;
    attackTriggerRangeWu?: number;
    kiteBandSlackWu?: number;
    windupMs?: number;
    activeMs?: number;
    recoveryMs?: number;
    cooldownMs?: number;
    projectileSpeedWu?: number;
    projectileMaxTravelWu?: number;
    /** Speed multipliers while this bolt is in windup/active/recovery. */
    attackMovement?: {
      windupMul?: number;
      activeMul?: number;
      recoveryMul?: number;
    };
  };
  /** North-wall priority (`wallSiege` behavior). */
  wallSiege?: {
    playerAggroRadiusWu?: number;
  };
  /** Burst dash toward player (`charger` behavior). */
  charger?: {
    chargeDamage?: number;
    /** Required in JSON: chance a dash hit crits (+ `chargeDamage`). */
    critChancePct?: number;
    /** Required in JSON: extra damage a dash crit adds, in percent. */
    critDamagePct?: number;
    dashMinRangeWu?: number;
    dashTriggerRangeWu?: number;
    dashWindupMs?: number;
    dashDurationMs?: number;
    dashSpeedMul?: number;
    dashCooldownMs?: number;
    dashOvershootRangeWu?: number;
  };
  /** Arcing ground blast (`lobber` behavior). */
  lobber?: {
    damage?: number;
    /** Required in JSON: chance a lob blast crits (rolled per blast). */
    critChancePct?: number;
    /** Required in JSON: extra damage a blast crit adds, in percent. */
    critDamagePct?: number;
    preferredRangeWu?: number;
    attackTriggerRangeWu?: number;
    kiteBandSlackWu?: number;
    windupMs?: number;
    activeMs?: number;
    recoveryMs?: number;
    cooldownMs?: number;
    projectileSpeedWu?: number;
    blastRadiusWu?: number;
    blastDamageScale?: number;
    /** Smoke / blast VFX diameter multiplier on `blastRadiusWu` at impact (dimensionless). */
    impactVfxBlastMul?: number;
    /** In-range mid-attack creep toward the target. `0` stays still. */
    attackCreepSpeedMul?: number;
    /**
     * Wall-siege lobbing: player goes unseen beyond this range, so the enemy
     * walks to its lob standoff from the wall and bombs the wall instead.
     * Omit → the shared `enemyAi.playerAggroRadiusWu`.
     */
    playerAggroRadiusWu?: number;
    /** Speed multipliers for shared chase/path helpers during this lob (not stacked on creep). */
    attackMovement?: {
      windupMul?: number;
      activeMul?: number;
      recoveryMul?: number;
    };
  };
  /** Building-cluster AoE spell (`caster` behavior). */
  caster?: StructureCastCombatPartial;
  /** Long-range building shell (`artillery` behavior). */
  artillery?: StructureCastCombatPartial;
  /** Bodyguard screening (`ward` behavior). */
  ward?: {
    protectRadiusWu?: number;
    screenOffsetWu?: number;
    playerAggroRadiusWu?: number;
    postHoldRadiusWu?: number;
    postHoldExitRadiusWu?: number;
    postBreakMoveWu?: number;
    postGraceMs?: number;
    postFacingSlackDeg?: number;
  };
  /** Close-in melee burst then retreat (`rangedHybrid` behavior). */
  hybrid?: {
    closeMeleeRadiusWu?: number;
    preferredRangeWu?: number;
    maxMeleeSwings?: number;
    retreatRangeSlackWu?: number;
  };
  /** Projectile screen (`shieldBearer` behavior). */
  shield?: {
    blockRadiusWu?: number;
    blockCooldownMs?: number;
  };
  /** Blink gap-closer (`blinkStalker` behavior). */
  blink?: {
    blinkMinRangeWu?: number;
    blinkMaxRangeWu?: number;
    blinkWindupMs?: number;
    blinkCooldownMs?: number;
    blinkLandingRangeWu?: number;
  };
  /** Herald speed aura (any behavior). */
  aura?: {
    radiusWu?: number;
    speedMul?: number;
  };
  /** Split on death (any behavior). */
  split?: {
    count?: number;
    hpPct?: number;
    radiusWu?: number;
    maxDepth?: number;
  };
  /** Shaman ally heal (any behavior). */
  heal?: {
    radiusWu?: number;
    amount?: number;
    cooldownMs?: number;
  };
};

export type EnemyWallCombat = {
  damage: number;
  triggerRangeWu: number;
  hitRangeWu: number;
};

export type EnemyMeleeCombat = EnemyCritStats & {
  triggerRangeWu: number;
  rangeWu: number;
  arcDeg: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  cooldownMs: number;
  /**
   * Delay from swing windup start (idle→windup) until swipe VFX spawns.
   * `0` = first windup frame; required in JSON (boot).
   */
  fxStartMs: number;
  /**
   * Optional target on-screen swipe length (ms). Omit → sheet plays at natural speed.
   * When set: `timeScale = natural / fxDurationMs` (faster or slower, not clipped early).
   */
  fxDurationMs?: number | undefined;
  vfxDisplayW: number;
  vfxDisplayH: number;
  vfxOffsetWu: number;
  /**
   * Required in JSON. `true` → a playing swing FX is stopped and recycled to the
   * sprite pool the moment the enemy dies; `false` → it finishes after death.
   */
  fxRecycleOnDeath: boolean;
  /**
   * Required in JSON. A stun always ends the swing; `true` → a swipe already
   * playing finishes its animation, `false` → the stun stops it (pool release).
   */
  fxSurvivesStun: boolean;
  /** Per-enemy chase stop gap past combined body radii (WU); required for melee player chasers. */
  meleeChaseStandoffWu?: number;
  attackMovement: EnemyAttackMovement;
};

/** Behaviors that must author `combat.melee.meleeChaseStandoffWu` on each enemy row. */
export const MELEE_CHASE_STANDOFF_BEHAVIORS = new Set([
  "meleeChaser",
  "bruiser",
  "wallSiege",
  "charger",
  "ward",
  "rangedHybrid",
  "shieldBearer",
  "blinkStalker",
]);

/** Ranged kits — no `combat.melee`; phase timings live on the behavior kit block. */
export const RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS = new Set([
  "arrowRainArcher",
  "javelineer",
  "stationaryRanged",
  "lobber",
  "caster",
  "artillery",
]);

export function enemyBehaviorRequiresMeleeBlock(behavior: string): boolean {
  return !RANGED_ONLY_MELEE_ACTIVATION_BEHAVIORS.has(behavior);
}

export type EnemyArrowRainCombat = EnemyCritStats & {
  damage: number;
  preferredRangeWu: number;
  attackTriggerRangeWu: number;
  kiteBandSlackWu: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  cooldownMs: number;
  zoneRadiusWu: number;
  tickIntervalMs: number;
  tickDamageScale: number;
  maxTicks: number;
  attackMovement: EnemyAttackMovement;
};

export type EnemyJavelineerCombat = EnemyCritStats & {
  damage: number;
  minRangeWu: number;
  maxRangeWu: number;
  kiteBandSlackWu: number;
  strafeSpeedMul: number;
  orbitFlipMs: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  cooldownMs: number;
  projectileSpeedWu: number;
  projectileMaxTravelWu: number;
  attackMovement: EnemyAttackMovement;
};

export type EnemyStationaryRangedCombat = EnemyCritStats & {
  damage: number;
  preferredRangeWu: number;
  attackTriggerRangeWu: number;
  kiteBandSlackWu: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  cooldownMs: number;
  projectileSpeedWu: number;
  projectileMaxTravelWu: number;
  attackMovement: EnemyAttackMovement;
};

export type EnemyWallSiegeCombat = {
  playerAggroRadiusWu: number;
};

export type EnemyChargerCombat = EnemyCritStats & {
  chargeDamage: number;
  dashMinRangeWu: number;
  dashTriggerRangeWu: number;
  dashWindupMs: number;
  dashDurationMs: number;
  dashSpeedMul: number;
  dashCooldownMs: number;
  dashOvershootRangeWu: number;
};

export type EnemyLobberCombat = EnemyCritStats & {
  damage: number;
  preferredRangeWu: number;
  attackTriggerRangeWu: number;
  kiteBandSlackWu: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  cooldownMs: number;
  projectileSpeedWu: number;
  blastRadiusWu: number;
  blastDamageScale: number;
  impactVfxBlastMul: number;
  attackCreepSpeedMul: number;
  attackMovement: EnemyAttackMovement;
  /** Wall-siege lobbing: player aggro radius override (WU); omit → global. */
  playerAggroRadiusWu?: number;
};

/** A kit that casts a telegraphed zone on buildings (`caster`, `artillery`). */
export type EnemyStructureCastCombat = EnemyCritStats & {
  damage: number;
  preferredRangeWu: number;
  attackTriggerRangeWu: number;
  kiteBandSlackWu: number;
  castRangeWu: number;
  zoneRadiusWu: number;
  structureDamageScale: number;
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  cooldownMs: number;
  attackMovement: EnemyAttackMovement;
};

export type EnemyWardCombat = {
  protectRadiusWu: number;
  screenOffsetWu: number;
  playerAggroRadiusWu: number;
  /** Within this distance of the screen goal counts as "at post". */
  postHoldRadiusWu: number;
  /** Hysteresis: stay "at post" until this far from the anchored goal. */
  postHoldExitRadiusWu: number;
  /** Player / protectee motion above this ends the grace window. */
  postBreakMoveWu: number;
  /** Ms to stand still at post before allowing a full reposition. */
  postGraceMs: number;
  /** Ignore aim jitter below this angle while holding (degrees). */
  postFacingSlackDeg: number;
};

export type EnemyHybridCombat = {
  closeMeleeRadiusWu: number;
  preferredRangeWu: number;
  maxMeleeSwings: number;
  retreatRangeSlackWu: number;
};

export type EnemyShieldCombat = {
  /** Radius around the shield bearer that stops a player projectile (WU). */
  blockRadiusWu: number;
  /** Ms before the screen can block again. */
  blockCooldownMs: number;
};

export type EnemyBlinkCombat = {
  /** Nearest player range a blink starts from (WU). */
  blinkMinRangeWu: number;
  /** Farthest player range a blink starts from (WU). */
  blinkMaxRangeWu: number;
  /** Stand still this long before landing (telegraph, ms). */
  blinkWindupMs: number;
  /** Ms between blinks. */
  blinkCooldownMs: number;
  /** Landing gap short of the player (WU). */
  blinkLandingRangeWu: number;
};

export type EnemyAuraCombat = {
  /** Radius around the herald that buffs other enemies (WU). */
  radiusWu: number;
  /** Movement multiplier for enemies inside the radius (1 = no change). */
  speedMul: number;
};

export type EnemySplitCombat = {
  /** Bodies that break off when this one dies. */
  count: number;
  /** Each child's HP as a fraction of the parent's authored max HP. */
  hpPct: number;
  /** Spawn ring radius around the corpse (WU). */
  radiusWu: number;
  /** How many splits deep the chain may go (1 = children never split). */
  maxDepth: number;
};

export type EnemyHealCombat = {
  /** Radius the shaman can heal in (WU). */
  radiusWu: number;
  /** HP restored per pulse. */
  amount: number;
  /** Ms between pulses. */
  cooldownMs: number;
};

export type ResolvedEnemyCombat = {
  wall: EnemyWallCombat;
  melee?: EnemyMeleeCombat;
  arrowRain?: EnemyArrowRainCombat;
  javelineer?: EnemyJavelineerCombat;
  stationaryRanged?: EnemyStationaryRangedCombat;
  wallSiege?: EnemyWallSiegeCombat;
  charger?: EnemyChargerCombat;
  lobber?: EnemyLobberCombat;
  caster?: EnemyStructureCastCombat;
  artillery?: EnemyStructureCastCombat;
  ward?: EnemyWardCombat;
  hybrid?: EnemyHybridCombat;
  shield?: EnemyShieldCombat;
  blink?: EnemyBlinkCombat;
  aura?: EnemyAuraCombat;
  split?: EnemySplitCombat;
  heal?: EnemyHealCombat;
};

/** Arcade contact center distance for an enemy vs the player hurtbox (authored WU sum). */
export function enemyMeleeContactCenterDist(defId: string): number {
  return playerBodyRadiusPx() + enemyCollisionBodyRadius(defId);
}

/** Standoff south of {@link northWallAttackY} for path goals and melee holds — inside hit range (WU). */
export function wallMeleeApproachStandoffWu(
  wall: Pick<EnemyWallCombat, "hitRangeWu" | "triggerRangeWu">,
  slackWu = 2,
): number {
  const fromHit = Math.max(0, wall.hitRangeWu - slackWu);
  const fromTrigger = Math.max(0, wall.triggerRangeWu - 6);
  return Math.min(fromHit, fromTrigger);
}

export function requireMeleeChaseStandoffWu(
  melee: Pick<EnemyMeleeCombat, "meleeChaseStandoffWu">,
  behavior: string,
  enemyId: string,
): number {
  if (!MELEE_CHASE_STANDOFF_BEHAVIORS.has(behavior)) {
    throw new ConfigLoadError(
      `meleeChaseStandoffWu resolved for non-chase behavior ${behavior} (${enemyId})`,
    );
  }
  if (melee.meleeChaseStandoffWu === undefined) {
    throw new ConfigLoadError(
      `Missing number at enemies.${enemyId}.combat.melee.meleeChaseStandoffWu`,
    );
  }
  return melee.meleeChaseStandoffWu;
}

/** Optional support kits on top of a behavior's own kit (aura, split, heal). */
function resolveSupportKits(
  combat: EnemyCombatPartial,
  root: string,
  resolved: ResolvedEnemyCombat,
): void {
  if (combat.aura) {
    resolved.aura = requireEnemyAuraCombat(combat.aura, `${root}.aura`);
  }
  if (combat.split) {
    resolved.split = requireEnemySplitCombat(combat.split, `${root}.split`);
  }
  if (combat.heal) {
    resolved.heal = requireEnemyHealCombat(combat.heal, `${root}.heal`);
  }
}

/** Reads one behavior kit's `combat.<section>` block into the result. */
type KitResolver = (
  combat: EnemyCombatPartial,
  root: string,
) => Partial<ResolvedEnemyCombat>;

/** One resolver per behavior kit section; `behaviorCombatKitSections` picks them. */
const KIT_RESOLVERS: Partial<Record<keyof EnemyCombatPartial, KitResolver>> = {
  arrowRain: (combat, root) => ({
    arrowRain: requireEnemyArrowRainCombat(
      combat.arrowRain,
      `${root}.arrowRain`,
    ),
  }),
  javelineer: (combat, root) => ({
    javelineer: requireEnemyJavelineerCombat(
      combat.javelineer,
      `${root}.javelineer`,
    ),
  }),
  stationaryRanged: (combat, root) => ({
    stationaryRanged: requireEnemyStationaryRangedCombat(
      combat.stationaryRanged,
      `${root}.stationaryRanged`,
    ),
  }),
  wallSiege: (combat, root) => ({
    wallSiege: requireEnemyWallSiegeCombat(
      combat.wallSiege,
      `${root}.wallSiege`,
    ),
  }),
  charger: (combat, root) => ({
    charger: requireEnemyChargerCombat(combat.charger, `${root}.charger`),
  }),
  lobber: (combat, root) => ({
    lobber: requireEnemyLobberCombat(combat.lobber, `${root}.lobber`),
  }),
  ward: (combat, root) => ({
    ward: requireEnemyWardCombat(combat.ward, `${root}.ward`),
  }),
  hybrid: (combat, root) => ({
    hybrid: requireEnemyHybridCombat(combat.hybrid, `${root}.hybrid`),
  }),
  caster: (combat, root) => ({
    caster: requireEnemyStructureCastCombat(combat.caster, `${root}.caster`),
  }),
  artillery: (combat, root) => ({
    artillery: requireEnemyStructureCastCombat(
      combat.artillery,
      `${root}.artillery`,
    ),
  }),
  shield: (combat, root) => ({
    shield: requireEnemyShieldCombat(combat.shield, `${root}.shield`),
  }),
  blink: (combat, root) => ({
    blink: requireEnemyBlinkCombat(combat.blink, `${root}.blink`),
  }),
};

/**
 * Resolve per-enemy combat from an explicit `combat` block in `enemies.json`.
 * Missing required keys throw {@link ConfigLoadError} at boot.
 */
/** One `combat` kit block: resolve it and store it on the resolved kit set. */
type KitSectionWriter = (
  combat: EnemyCombatPartial,
  resolved: ResolvedEnemyCombat,
  root: string,
) => void;

const KIT_SECTION_WRITERS: Partial<
  Record<keyof EnemyCombatPartial, KitSectionWriter>
> = {
  arrowRain: (c, r, root) => {
    r.arrowRain = requireEnemyArrowRainCombat(c.arrowRain, `${root}.arrowRain`);
  },
  javelineer: (c, r, root) => {
    r.javelineer = requireEnemyJavelineerCombat(
      c.javelineer,
      `${root}.javelineer`,
    );
  },
  stationaryRanged: (c, r, root) => {
    r.stationaryRanged = requireEnemyStationaryRangedCombat(
      c.stationaryRanged,
      `${root}.stationaryRanged`,
    );
  },
  wallSiege: (c, r, root) => {
    r.wallSiege = requireEnemyWallSiegeCombat(c.wallSiege, `${root}.wallSiege`);
  },
  charger: (c, r, root) => {
    r.charger = requireEnemyChargerCombat(c.charger, `${root}.charger`);
  },
  lobber: (c, r, root) => {
    r.lobber = requireEnemyLobberCombat(c.lobber, `${root}.lobber`);
  },
  caster: (c, r, root) => {
    r.caster = requireEnemyStructureCastCombat(c.caster, `${root}.caster`);
  },
  artillery: (c, r, root) => {
    r.artillery = requireEnemyStructureCastCombat(
      c.artillery,
      `${root}.artillery`,
    );
  },
  ward: (c, r, root) => {
    r.ward = requireEnemyWardCombat(c.ward, `${root}.ward`);
  },
  hybrid: (c, r, root) => {
    r.hybrid = requireEnemyHybridCombat(c.hybrid, `${root}.hybrid`);
  },
};

export function resolveEnemyCombat(
  behavior: string,
  combat: EnemyCombatPartial | undefined,
  enemyId: string,
): ResolvedEnemyCombat {
  const root = `enemies.${enemyId}.combat`;
  if (!combat) {
    throw new ConfigLoadError(`Expected object at ${root}`);
  }
  const resolved: ResolvedEnemyCombat = {
    wall: requireEnemyWallCombat(combat.wall, `${root}.wall`),
  };
  // Support kits are not tied to a behavior: any body may carry one.
  resolveSupportKits(combat, root, resolved);
  if (enemyBehaviorRequiresMeleeBlock(behavior)) {
    resolved.melee = requireEnemyMeleeCombat(
      behavior,
      combat.melee,
      `${root}.melee`,
      enemyId,
    );
  }
  for (const section of behaviorCombatKitSections(behavior)) {
    const read = KIT_RESOLVERS[section];
    if (read) Object.assign(resolved, read(combat, root));
  }
  return resolved;
}
