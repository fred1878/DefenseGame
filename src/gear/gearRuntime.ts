import type { DamageFlavor, Damageable } from "../combat/rules/DamageSystem";
import {
  setDamageDealtModifier,
  setPlayerHitResolver,
} from "../combat/rules/DamageSystem";
import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { applyEffectivePlayerTuning, basePlayerTuning } from "../config/player";
import { getGearCatalog } from "./gearCatalog";
import {
  applyThorns,
  GearMechanicsRuntime,
  type RallyResult,
} from "./gearMechanics";
import type {
  ActiveAbilityDef,
  GearCatalog,
  OnHitProc,
  SaveGear,
  StatBonus,
  WeaponKind,
} from "./gearTypes";
import {
  armourReduction,
  effectivePlayerTuning,
  emptyGearStats,
  gearStatsFor,
  type GearStats,
} from "./itemStats";

/** Combat-time view of the equipped gear (set by `applyGearLoadout`). */
type GearRuntime = {
  stats: GearStats;
  damageTakenMult: number;
  /** Max total cooldown reduction percent (`statCaps.spellCooldownPct`). */
  cooldownCapPct: number;
  /** Cap for stacked attack speed (`statCaps.attackSpeedPct`; Infinity when uncapped). */
  attackSpeedCapPct: number;
  /** Flurry / momentum / rally stacks, aegis and ability timers. */
  mechanics: GearMechanicsRuntime;
  /** Latest frame timestamp (ms), advanced by `gearTick` / hit hooks. */
  now: number;
  /** Scene lookup for thorns retaliation by enemy id. */
  enemyLookup: ((id: string) => Damageable | undefined) | null;
};

function emptyRuntime(): GearRuntime {
  return {
    stats: emptyGearStats(),
    damageTakenMult: 1,
    cooldownCapPct: 99,
    attackSpeedCapPct: Number.POSITIVE_INFINITY,
    mechanics: new GearMechanicsRuntime(),
    now: 0,
    enemyLookup: null,
  };
}

let runtime: GearRuntime = emptyRuntime();
/** Fractional lifesteal carried between hits so small heals still add up. */
let lifestealCarry = 0;
/**
 * Thorns retaliation waiting for the enemy tick to finish. The hit resolver runs
 * from inside `applyDamage(player, …)`, which the enemy loop itself calls; killing
 * there would free a pooled enemy shell (on death) before `filterDeadEnemies()`
 * drops it from the live list, letting a spawn hand the same object out twice.
 * The queue is flushed right after the enemy loop, before the dead are pruned.
 */
let pendingThorns: { enemyId: string; flat: number }[] = [];

/** Back to "no gear" combat hooks (test setup; runs share module state). */
export function resetGearRuntime(): void {
  runtime = emptyRuntime();
  runtime.mechanics.configure([], null, []);
  talentStackBuffs = [];
  setDamageDealtModifier(null);
  setPlayerHitResolver(null);
  lifestealCarry = 0;
  pendingThorns = [];
}

/**
 * Stack behaviours learned from talents (melee flurry, momentum). The talent runtime
 * sets them, so gear never imports talents; they merge with the item stacks of
 * the same id inside one `StackBuffs` runtime.
 */
let talentStackBuffs: readonly StackBuffDef[] = [];

/** Replace the talent-provided stack buffs (call before `applyGearLoadout`). */
export function setTalentStackBuffs(defs: readonly StackBuffDef[]): void {
  talentStackBuffs = defs;
}

/** Recompute player tuning from the equipped stats plus live stacks. */
function applyTuning(): void {
  const stats = runtime.stats;
  const attackSpeedPct = Math.min(
    runtime.attackSpeedCapPct,
    stats.flat.attackSpeedPct + runtime.mechanics.attackSpeedBonus,
  );
  applyEffectivePlayerTuning(
    effectivePlayerTuning(basePlayerTuning(), {
      ...stats,
      flat: { ...stats.flat, attackSpeedPct },
    }),
  );
}

/** Install the damage choke-point hooks (player-dealt / player-taken). */
function installCombatHooks(): void {
  setDamageDealtModifier((target, amount, source) =>
    Math.max(0, amount * runtime.mechanics.damageDealtMult(target, source)),
  );
  setPlayerHitResolver((amount, meleeAttackerId) => {
    const hit = runtime.mechanics.playerHit(runtime.now);
    // Thorns is melee-only: shots and splash never pass an attacker id. Queue it
    // rather than hit back from inside the enemy loop; `gearFlushThorns` lands it.
    if (hit.thorns > 0 && meleeAttackerId) {
      pendingThorns.push({ enemyId: meleeAttackerId, flat: hit.thorns });
    }
    // Flat mitigation lands after armour: the amount here is already reduced.
    if (hit.blocked) return { damage: 0, blocked: true };
    return {
      damage: Math.max(0, amount - runtime.stats.flat.flatDamageReduction),
      blocked: false,
    };
  });
}

/**
 * Land queued thorns retaliation. Call once per frame after the enemy tick and
 * before `filterDeadEnemies()`: kills it causes are then pruned in the same
 * frame, so a freed shell is never reused while the list still holds it.
 */
export function gearFlushThorns(): void {
  if (pendingThorns.length === 0) return;
  const queue = pendingThorns;
  pendingThorns = [];
  for (const { enemyId, flat } of queue) {
    applyThorns(runtime.enemyLookup?.(enemyId), flat);
  }
}

/**
 * Apply equipped gear (plus `bonus`, e.g. learned talents): player tuning
 * (weapons, attack speed, HP, move speed) plus the combat hooks below. Call
 * when a run starts and after equipment or talent changes.
 */
export function applyGearLoadout(
  gear: SaveGear,
  catalog: GearCatalog = getGearCatalog(),
  bonus?: StatBonus,
): GearStats {
  const stats = gearStatsFor(catalog, gear, bonus);
  runtime = {
    ...emptyRuntime(),
    stats,
    damageTakenMult: 1 - armourReduction(catalog, stats.flat.armour),
    cooldownCapPct: catalog.statCaps.spellCooldownPct ?? 99,
    attackSpeedCapPct:
      catalog.statCaps.attackSpeedPct ?? Number.POSITIVE_INFINITY,
    enemyLookup: runtime.enemyLookup,
  };
  runtime.mechanics.configure(stats.mechanics, stats.active, talentStackBuffs);
  applyTuning();
  installCombatHooks();
  lifestealCarry = 0;
  pendingThorns = [];
  return stats;
}

/**
 * Scene hook: resolve thorns retaliation by enemy id. Set once per scene; it
 * survives `applyGearLoadout` so a reload does not lose it.
 */
export function setGearEnemyLookup(
  lookup: ((id: string) => Damageable | undefined) | null,
): void {
  runtime.enemyLookup = lookup;
}

/** Frame tick: advance stack / aegis / ability timers and re-apply attack speed. */
export function gearTick(now: number): void {
  runtime.now = now;
  if (runtime.mechanics.tick(now)) applyTuning();
}

/** A weapon hit landed: that weapon's flurry gains a stack. */
export function gearNoteWeaponHit(now: number, weapon: WeaponKind): void {
  runtime.now = now;
  if (runtime.mechanics.weaponHit(now, weapon)) applyTuning();
}

/** An enemy died from player damage: momentum gains a stack. */
export function gearNoteEnemyKilled(now: number): void {
  runtime.now = now;
  if (runtime.mechanics.enemyKilled(now)) applyTuning();
}

/** Wallbond proximity, set each frame by the defense scene. */
export function gearSetWallProximity(nearWall: boolean): void {
  runtime.mechanics.setNearWall(nearWall);
}

/** Wallbond radius in world units (0 = no wallbond gear). */
export function gearWallbondRangeWu(): number {
  return runtime.mechanics.wallbondRangeWu;
}

/** Spell echo power percent for this cast (0 = no echo), rolled per cast. */
export function gearSpellEchoPowerPct(): number {
  return runtime.mechanics.spellEchoPowerPct(Math.random);
}

/** Active ability granted by the equipped gear, or null. */
export function gearActiveAbility(): ActiveAbilityDef | null {
  return runtime.mechanics.activeAbility;
}

/** Milliseconds until the active ability is ready again. */
export function gearActiveCooldownRemaining(now: number): number {
  return runtime.mechanics.activeCooldownRemaining(now);
}

/** Use the equipped active ability (heals the player, buffs attack speed). */
export function gearUseActiveAbility(
  now: number,
  player: Damageable,
): RallyResult | null {
  runtime.now = now;
  const result = runtime.mechanics.useActive(now, player);
  if (result) applyTuning();
  return result;
}

/** Incoming damage multiplier from armour (1 = no reduction). */
export function gearDamageTakenMult(): number {
  return runtime.damageTakenMult;
}

/** Spell power × element bonus × named-spell bonus for one spell. */
export function gearSpellDamageMult(def?: {
  id: string;
  damageFlavor?: DamageFlavor | undefined;
}): number {
  const s = runtime.stats;
  let mult = 1 + s.flat.spellPowerPct / 100;
  if (def?.damageFlavor) {
    mult *= 1 + (s.elementDamagePct[def.damageFlavor] ?? 0) / 100;
  }
  if (def) mult *= 1 + (s.spellDamagePct[def.id] ?? 0) / 100;
  return Math.max(0, mult);
}

/** Cooldown multiplier for a spell (0.8 = 20% shorter); named + global, capped. */
export function gearSpellCooldownMul(spellId: string): number {
  const s = runtime.stats;
  const pct = Math.min(
    runtime.cooldownCapPct,
    (s.spellCooldownPct[spellId] ?? 0) + s.flat.cooldownPct,
  );
  return Math.max(0, 1 - pct / 100);
}

export function gearWeaponProcs(): readonly OnHitProc[] {
  return runtime.stats.procs;
}

/** Ranged weapon shot sprite (texture key + optional tint), or null for the default stone. */
export function gearRangedProjectile(): {
  textureKey: string;
  tint: number | undefined;
} | null {
  const r = runtime.stats.ranged;
  return r ? { textureKey: r.projectile, tint: r.projectileTint } : null;
}

/**
 * Whole HP to heal from a weapon hit of `damage`, keeping the fraction for
 * later hits. `scale` multiplies the lifesteal rate (low-health talents).
 */
export function takeLifestealHeal(damage: number, scale = 1): number {
  const pct = runtime.stats.flat.lifestealPct;
  if (pct <= 0 || damage <= 0) return 0;
  lifestealCarry += (damage * pct * scale) / 100;
  const whole = Math.floor(lifestealCarry);
  lifestealCarry -= whole;
  return whole;
}
