import type { DamageType, Damageable } from "../combat/rules/DamageSystem";
import type { StackBuffDef } from "../combat/rules/stackBuffs";
import { GearMechanicsRuntime } from "./gearMechanics";
import { emptyGearStats, type GearStats } from "./itemStats";

/** Thorns retaliation waiting for the enemy tick to finish. */
export type PendingThorn = { enemyId: string; flat: number };

/** A soulflare blast waiting for the same end-of-loop flush as thorns. */
export type PendingDetonation = {
  id: string;
  x: number;
  y: number;
  maxHp: number;
  damagePctMaxHp: number;
  radiusWu: number;
  damageType: DamageType;
};

/** Combat-time view of the equipped gear (set by `applyGearLoadout`). */
export type GearRuntime = {
  stats: GearStats;
  /** ms timestamp of the last hit the player took, for `afterHitTakenMs`. */
  lastPlayerHitAt: number | undefined;
  /** ms timestamp the wearer last moved, for `whileStationaryMs`. */
  lastPlayerMoveAt: number;
  /** Whether the wearer moved this tick, for `whileMoving`. */
  playerMoving: boolean;
  /** The live max-HP pool is currently larger than the gear's base max. */
  liveMaxHpApplied: boolean;
  /** Max total cooldown reduction percent (`statCaps.spellCooldownPct`). */
  cooldownCapPct: number;
  /** Cap for stacked attack speed (`statCaps.attackSpeedPct`; Infinity when uncapped). */
  attackSpeedCapPct: number;
  /** Flurry / momentum / rally stacks, aegis and ability timers. */
  mechanics: GearMechanicsRuntime;
  /** Every armour slot holds mail (Shieldwall's condition). */
  armourAllMail: boolean;
  /** Latest frame timestamp (ms), advanced by `gearTick` / hit hooks. */
  now: number;
  /** Scene lookup for thorns retaliation by enemy id. */
  enemyLookup: ((id: string) => Damageable | undefined) | null;
  /** Scene lookup for the player, so a kill heal has someone to land on. */
  playerLookup: (() => Damageable | undefined) | null;
  /** Fractional lifesteal carried between hits so small heals still add up. */
  lifestealCarry: number;
  /**
   * Thorns retaliation waiting for the enemy tick to finish. The hit resolver
   * runs from inside `applyDamage(player, …)`, which the enemy loop itself
   * calls; killing there would free a pooled enemy shell (on death) before
   * `filterDeadEnemies()` drops it from the live list, letting a spawn hand the
   * same object out twice. The queue is flushed right after the enemy loop,
   * before the dead are pruned.
   */
  pendingThorns: PendingThorn[];
  /**
   * Soulflare detonations waiting for the same end-of-loop flush as thorns. A
   * blast can kill, and a kill may queue another blast; running them here means
   * a freed enemy shell is never reused while the live list still holds it.
   */
  pendingDetonations: PendingDetonation[];
  /**
   * Stack behaviours learned from talents (melee flurry, momentum). The talent
   * runtime sets them, so gear never imports talents; they merge with the item
   * stacks of the same id inside one `StackBuffs` runtime.
   */
  talentStackBuffs: readonly StackBuffDef[];
  /**
   * Attack speed (percent) from talents that are not stack buffs — the Wager
   * coin's heads window. The defense scene sets it each frame; 0 clears it.
   */
  talentAttackSpeedPct: number;
  /**
   * Armour from talents that is live during a fight (Adaptive Armor's stacks).
   * The defense scene sets it each frame; 0 clears it.
   */
  talentArmourBonus: number;
  /**
   * Armour a spell buff grants (Lightning Shield). The scene sets it every
   * frame from the buff row, so an expired shield never lingers in the hit path.
   */
  spellArmourBonus: number;
  /** Campaign night whose siege fatigue applies to armour DR (pinned per defense). */
  armourNight: number;
};

/** A "no gear" runtime: every stat empty and every timer at rest. */
export function emptyRuntime(): GearRuntime {
  return {
    stats: emptyGearStats(),
    lastPlayerHitAt: undefined,
    lastPlayerMoveAt: 0,
    playerMoving: false,
    liveMaxHpApplied: false,
    armourAllMail: false,
    cooldownCapPct: 99,
    attackSpeedCapPct: Number.POSITIVE_INFINITY,
    mechanics: new GearMechanicsRuntime(),
    now: 0,
    enemyLookup: null,
    playerLookup: null,
    lifestealCarry: 0,
    pendingThorns: [],
    pendingDetonations: [],
    talentStackBuffs: [],
    talentAttackSpeedPct: 0,
    talentArmourBonus: 0,
    spellArmourBonus: 0,
    armourNight: 1,
  };
}

/**
 * The one live runtime. It is a mutable object, so a reader in another module
 * (`gearRuntimeStats`) sees the loadout without importing the writer; only this
 * module may swap it out, through `replaceGearRuntime` / `resetGearRuntimeState`.
 */
export let gearRuntime: GearRuntime = emptyRuntime();

/** Install a freshly built runtime (loadout applied). */
export function replaceGearRuntime(next: GearRuntime): void {
  gearRuntime = next;
}

/** Back to "no gear" state; the caller resets ramps and combat hooks too. */
export function resetGearRuntimeState(): void {
  gearRuntime = emptyRuntime();
}
