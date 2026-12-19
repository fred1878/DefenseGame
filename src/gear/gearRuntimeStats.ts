import { activeRampModifiers } from "./affixRamps";
import { applyActiveRiders, type CombatContext } from "./affixRiders";
import { damageClass } from "../combat/rules/damageTypes";
import type { DamageCause, DamageType } from "../combat/rules/DamageSystem";
import {
  isPhysicalSpell,
  spellCastMult,
} from "../combat/rules/spellDamageMath";
import {
  talentLifestealBonusPct,
  talentSpellDamageMult,
} from "../combat/rules/talentHooks";
import { basePlayerTuning, playerTuning } from "../config/player";
import { spellPoolSchool } from "../content/spellPoolSchools";
import { spellById } from "../content/spells";
import { getGearCatalog } from "./gearCatalog";
import { gearRuntime } from "./gearRuntimeState";
import type { OnHitProc, StatModifier, WeaponKind } from "./gearTypes";
import { armourReduction } from "./itemStats";

/**
 * Reads over the live gear runtime: damage and defence multipliers, weapon
 * types, procs and the lifesteal heal. Every function here only reads the
 * `gearRuntime` singleton (and advances the lifesteal fraction), so the hooks
 * that write it live in `gearRuntime` and stay out of this module.
 */

/**
 * Everything a risen ally inherits from the player. The zombie halves the
 * melee numbers, the wraith takes them whole; both add the tree's ally lines.
 */
export type GearAllySource = {
  maxHp: number;
  armour: number;
  meleeDamage: number;
  damagePct: number;
  critChancePct: number;
  critDamagePct: number;
  lifeStealPct: number;
  attackSpeedPct: number;
  allyArmour: number;
  allyArmourPct: number;
  allyMaxHpPct: number;
  allyFlatReduction: number;
  allyLifeStealPct: number;
  allyDamagePct: number;
  allyAttackSpeedPct: number;
  allyFrostRiderPct: number;
};

export function gearAllySource(): GearAllySource {
  const f = gearRuntime.stats.flat;
  return {
    maxHp: playerTuning().maxHp,
    armour: f.armour,
    meleeDamage: playerTuning().meleeDamage,
    damagePct: f.damagePct,
    critChancePct: playerTuning().critChancePct,
    critDamagePct: playerTuning().critDamagePct,
    lifeStealPct: f.lifestealPct,
    attackSpeedPct: f.attackSpeedPct,
    allyArmour: f.allyArmour,
    allyArmourPct: f.allyArmourPct,
    allyMaxHpPct: f.allyMaxHpPct,
    allyFlatReduction: f.allyFlatReduction,
    allyLifeStealPct: f.allyLifeStealPct,
    allyDamagePct: f.allyDamagePct,
    allyAttackSpeedPct: f.allyAttackSpeedPct,
    allyFrostRiderPct: f.allyFrostRiderPct,
  };
}

/** Spell vamp from gear and talents (Requiem's window is added by the scene). */
export function gearSpellVampPct(): number {
  return gearRuntime.stats.flat.spellVampPct;
}

/** Damage share armour removes at `armour` on the shared curve. */
export function gearArmourReduction(armour: number): number {
  return armourReduction(getGearCatalog(), armour, gearRuntime.armourNight);
}

/**
 * The wearer's live defensive stats: base gear plus every conditional rider
 * whose condition holds in `ctx`. The damage-taken pass reads this for armour
 * and flat reduction; the max-HP part drives `syncLiveMaxHp`.
 */
export type GearDefence = {
  /** Multiplier after armour (1 = no reduction). */
  damageTakenMult: number;
  /** Flat damage removed after armour. A negative value adds damage taken. */
  flatReduction: number;
  /** Extra max HP from active riders, before the live pool is synced. */
  maxHpBonus: number;
};

/** Live state of the wearer, as far as the hit path knows it. */
function livePlayerContext(): CombatContext {
  const player = gearRuntime.playerLookup?.();
  return {
    playerHpPct:
      player && player.maxHp > 0 ? (player.hp / player.maxHp) * 100 : undefined,
    sinceHitTakenMs:
      gearRuntime.lastPlayerHitAt === undefined
        ? undefined
        : Math.max(0, gearRuntime.now - gearRuntime.lastPlayerHitAt),
    moving: gearRuntime.playerMoving,
    stationaryMs: Math.max(0, gearRuntime.now - gearRuntime.lastPlayerMoveAt),
  };
}

/** Feed the wearer's movement so `whileMoving` / `whileStationaryMs` riders can hold. */
export function gearNotePlayerMotion(now: number, moving: boolean): void {
  gearRuntime.now = now;
  gearRuntime.playerMoving = moving;
  if (moving) gearRuntime.lastPlayerMoveAt = now;
}

/** Mark that the player just took a hit, so `afterHitTakenMs` can hold. */
export function notePlayerHitTaken(): void {
  gearRuntime.lastPlayerHitAt = gearRuntime.now;
}

/** Set the armour the active spell buff adds; 0 when no buff holds. */
export function setGearSpellArmourBonus(armour: number): void {
  gearRuntime.spellArmourBonus = Math.max(0, armour);
}

export function gearDefenceStats(
  ctx: CombatContext = livePlayerContext(),
): GearDefence {
  const f = gearRuntime.stats.flat;
  let armour =
    f.armour + gearRuntime.talentArmourBonus + gearRuntime.spellArmourBonus;
  let armourPct = 0;
  let flatReduction = f.flatDamageReduction;
  let maxHp = 0;
  let maxHpPct = 0;
  for (const mod of applyActiveRiders(gearRuntime.stats.riders, ctx)) {
    switch (mod.stat) {
      case "armour":
        armour += mod.value;
        break;
      case "armourPct":
        armourPct += mod.value;
        break;
      case "flatDamageReduction":
        flatReduction += mod.value;
        break;
      case "maxHp":
        maxHp += mod.value;
        break;
      case "maxHpPct":
        maxHpPct += mod.value;
        break;
    }
  }
  armour = Math.max(0, armour * Math.max(0, 1 + armourPct / 100));
  // Same shape as `effectivePlayerTuning`: flat max HP first, then the combined
  // percent (base gear percent plus active rider percent).
  const liveMaxHp = Math.max(
    1,
    Math.round(
      (basePlayerTuning().maxHp + f.maxHp + maxHp) *
        Math.max(0, 1 + (f.maxHpPct + maxHpPct) / 100),
    ),
  );
  return {
    damageTakenMult:
      1 - armourReduction(getGearCatalog(), armour, gearRuntime.armourNight),
    flatReduction,
    maxHpBonus: liveMaxHp - playerTuning().maxHp,
  };
}

/**
 * Grow or shrink the player's live maximum while a max-HP rider is active,
 * preserving the current HP fraction so a threshold condition cannot flicker
 * (gaining max HP must not push the wearer back above the threshold that
 * granted it). Runs on the frame tick and in the damage-taken path.
 */
export function syncLiveMaxHp(ctx: CombatContext = livePlayerContext()): void {
  const player = gearRuntime.playerLookup?.();
  if (!player) return;
  const hasRider = gearRuntime.stats.riders.some(
    (r) => r.modifier.stat === "maxHp" || r.modifier.stat === "maxHpPct",
  );
  if (!hasRider && !gearRuntime.liveMaxHpApplied) return;
  const base = playerTuning().maxHp;
  const desired = Math.max(1, base + gearDefenceStats(ctx).maxHpBonus);
  gearRuntime.liveMaxHpApplied = desired !== base;
  if (Math.abs(player.maxHp - desired) < 0.001) return;
  const fraction = player.maxHp > 0 ? player.hp / player.maxHp : 1;
  player.maxHp = desired;
  player.hp = Math.min(desired, Math.max(0, fraction * desired));
  player.alive = player.hp > 0;
}

/** Incoming damage multiplier from armour (1 = no reduction). */
export function gearDamageTakenMult(ctx?: CombatContext): number {
  return gearDefenceStats(ctx).damageTakenMult;
}

/**
 * The build's bonus for one damage element in percent: the static gear row
 * plus the live ramps that add to it.
 */
export function gearElementDamagePct(type: DamageType): number {
  let pct = gearRuntime.stats.elementDamagePct[type] ?? 0;
  for (const m of activeRampModifiers()) {
    if (m.stat === "elementDamagePct" && m.element === type) pct += m.value;
  }
  return pct;
}

/**
 * Damage bonus for one hit: `elementDamagePct[type]` plus, for physical
 * damage, the general `damagePct`, plus, for a weapon-caused hit,
 * `classDamagePct`. The percents add before they apply, so a hit takes one
 * bonus — see `docs/DAMAGE.md` §4.3. `cause` is required so a caller cannot
 * silently drop the weapon-only stat.
 */
export function gearDamageTypeMult(
  type: DamageType,
  cause: DamageCause,
): number {
  const s = gearRuntime.stats;
  const cls = damageClass(type);
  let pct =
    gearElementDamagePct(type) +
    (cls === "physical" ? s.flat.damagePct : 0) +
    (cause === "weapon" ? (s.classDamagePct[cls] ?? 0) : 0);
  for (const m of activeRampModifiers()) {
    if (m.stat === "classDamagePct" && cause === "weapon" && m.class === cls) {
      pct += m.value;
    } else if (m.stat === "damagePct" && cls === "physical") {
      pct += m.value;
    }
  }
  return Math.max(0, 1 + pct / 100);
}

/**
 * Active rider bonuses that scale this hit, folded the same way the static
 * element / class multipliers are: physical damagePct only on physical hits,
 * element rows on their own type, class rows on weapon hits.
 */
export function riderDamageMult(
  riders: readonly StatModifier[],
  type: DamageType,
  cause: DamageCause,
): number {
  const cls = damageClass(type);
  let pct = 0;
  for (const m of riders) {
    if (m.stat === "elementDamagePct" && m.element === type) pct += m.value;
    else if (
      m.stat === "classDamagePct" &&
      cause === "weapon" &&
      m.class === cls
    ) {
      pct += m.value;
    } else if (m.stat === "damagePct" && cls === "physical") {
      pct += m.value;
    }
  }
  return Math.max(0, 1 + pct / 100);
}

/**
 * Spell power × named-spell × blast bonus, plus talent ramp. Element and class
 * bonuses are not here: they ride the hit through `gearDamageTypeMult`.
 *
 * Physical-class spells (`Rend`, `Swing`) are melee damage: they take the
 * physical class bonus instead of spell power.
 */
export function gearSpellDamageMult(def?: {
  id: string;
  damageType?: DamageType | undefined;
  mechanicType?: string | undefined;
}): number {
  const s = gearRuntime.stats;
  const physical = isPhysicalSpell(def);
  let spellPower = physical
    ? (s.classDamagePct.physical ?? 0)
    : s.flat.spellPowerPct;
  let spellPct = def ? (s.spellDamagePct[def.id] ?? 0) : 0;
  for (const m of activeRampModifiers()) {
    if (physical && m.stat === "classDamagePct" && m.class === "physical") {
      spellPower += m.value;
    } else if (def && m.stat === "spellDamagePct" && m.spell === def.id) {
      spellPct += m.value;
    }
  }
  const mult = spellCastMult(def, {
    spellPower: physical ? 0 : spellPower,
    classPhysical: physical ? spellPower : 0,
    spell: spellPct,
    blast: s.flat.blastDamagePct,
  });
  return Math.max(0, mult * talentSpellDamageMult(def));
}

/** Multiplier from one flat percent stat (1 = no bonus). */
function flatPctMult(pct: number): number {
  return Math.max(0, 1 + pct / 100);
}

/** The build's spell power bonus in percent (Fury of Flames borrows it). */
export function gearSpellPowerPct(): number {
  return gearRuntime.stats.flat.spellPowerPct;
}

/**
 * The build's physical damage bonus in percent: the general `damagePct` plus
 * the physical `classDamagePct`, with the live ramps folded in the same way
 * `gearDamageTypeMult` folds them.
 */
export function gearPhysicalDamagePct(): number {
  const s = gearRuntime.stats;
  let pct = s.flat.damagePct + (s.classDamagePct.physical ?? 0);
  for (const m of activeRampModifiers()) {
    if (m.stat === "damagePct") pct += m.value;
    else if (m.stat === "classDamagePct" && m.class === "physical") {
      pct += m.value;
    }
  }
  return pct;
}

/** Bomb damage multiplier from gear (flasks only). */
export function gearBombDamageMult(): number {
  return flatPctMult(gearRuntime.stats.flat.bombDamagePct);
}

/** Bomb throw-range multiplier from gear. */
export function gearBombRangeMult(): number {
  return flatPctMult(gearRuntime.stats.flat.bombRangePct);
}

/** Bomb blast-radius multiplier from gear. */
export function gearBombRadiusMult(): number {
  return flatPctMult(gearRuntime.stats.flat.bombRadiusPct);
}

/** Bomb knockback multiplier from gear. */
export function gearBombKnockbackMult(): number {
  return flatPctMult(gearRuntime.stats.flat.bombKnockbackPct);
}

/** Cooldown multiplier for a spell (0.8 = 20% shorter); school + named + global, capped. */
export function gearSpellCooldownMul(spellId: string): number {
  const s = gearRuntime.stats;
  const def = spellById(spellId);
  const school = def ? spellPoolSchool(def) : undefined;
  let rampPct = 0;
  for (const m of activeRampModifiers()) {
    if (m.stat === "cooldownPct") rampPct += m.value;
    else if (
      m.stat === "spellCooldownPct" &&
      "school" in m &&
      m.school === school
    ) {
      rampPct += m.value;
    }
  }
  const pct = Math.min(
    gearRuntime.cooldownCapPct,
    (s.spellCooldownPct[spellId] ?? 0) +
      (school ? (s.spellSchoolCooldownPct[school] ?? 0) : 0) +
      s.flat.cooldownPct +
      rampPct,
  );
  return Math.max(0, 1 - pct / 100);
}

export function gearWeaponProcs(): readonly OnHitProc[] {
  return gearRuntime.stats.procs;
}

/** Damage type the equipped weapon deals (`impact` when none is equipped). */
export function gearWeaponDamageType(kind: WeaponKind): DamageType {
  const profile =
    kind === "melee" ? gearRuntime.stats.melee : gearRuntime.stats.ranged;
  return profile?.damageType ?? "impact";
}

/** Whether every armour slot is mail (Shieldwall's condition). */
export function gearArmourIsAllMail(): boolean {
  return gearRuntime.armourAllMail;
}

/** The melee weapon's damage type (slashing, piercing, bludgeoning). */
export function gearMeleeDamageType(): DamageType {
  return gearRuntime.stats.melee?.damageType ?? "bludgeoning";
}

/** Ranged weapon shot sprite (texture key + optional tint), or null for the default stone. */
export function gearRangedProjectile(): {
  textureKey: string;
  tint: number | undefined;
} | null {
  const r = gearRuntime.stats.ranged;
  return r ? { textureKey: r.projectile, tint: r.projectileTint } : null;
}

/**
 * Whole HP to heal from a weapon hit of `damage`, keeping the fraction for
 * later hits. `scale` multiplies the lifesteal rate (low-health talents).
 */
export function takeLifestealHeal(damage: number, scale = 1): number {
  const pct = gearRuntime.stats.flat.lifestealPct + talentLifestealBonusPct();
  if (pct <= 0 || damage <= 0) return 0;
  gearRuntime.lifestealCarry += (damage * pct * scale) / 100;
  const whole = Math.floor(gearRuntime.lifestealCarry);
  gearRuntime.lifestealCarry -= whole;
  return whole;
}
