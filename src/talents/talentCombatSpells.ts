import type { DamageType } from "../combat/rules/DamageSystem";
import { gearPhysicalDamagePct, gearSpellPowerPct } from "../gear/gearRuntime";
import { queueTalentHudEvent } from "./talentCombatHudEvents";
import { stillnessRamp } from "./talentCombatMovement";
import { isInMeleeRange, talentSceneHooks } from "./talentCombatScene";
import {
  combatAbilities,
  combatClockMs,
  noteCombatClock,
} from "./talentCombatState";

/**
 * The spell family: what a spell hit and a spell crit do beyond damage
 * (Burning Effigy's burn and its death blast, Static Charge's surge), the
 * spell-damage multiplier Deathless reads, and the two Fury of Flames riders.
 * Shadowform is tracked here because it is the only state those bonuses need.
 */

/** Shadowform is up (the scene reports it): Deathless's bonuses need it. */
let shadowformUp = false;
/** Burning Effigy: who is burning, until when, and the hit that lit them. */
const burnWindows = new Map<string, { until: number; initial: number }>();

/** Scene hook: Shadowform is up this frame (Deathless's bonuses need it). */
export function noteTalentShadowform(active: boolean): void {
  shadowformUp = active;
}

/**
 * Burning Effigy: a direct fire or shadow spell leaves its target burning for
 * a share of the hit, and the window remembers the hit a death detonates.
 */
export function noteTalentSpellHit(
  targetId: string,
  dealt: number,
  type: DamageType,
): void {
  if (type === "frost" && dealt > 0) {
    const brittle = combatAbilities().frostBrittle;
    if (brittle) {
      talentSceneHooks()?.applyBrittle?.(
        targetId,
        brittle.pct,
        brittle.ms,
      );
    }
  }
  const burn = combatAbilities().elementSpellBurn;
  if (!burn || dealt <= 0) return;
  if (type !== "fire" && type !== "shadow") return;
  const total = (dealt * burn.burnPct) / 100;
  if (total <= 0) return;
  talentSceneHooks()?.applySpellBurn?.(targetId, total, burn.burnMs);
  burnWindows.set(targetId, {
    until: combatClockMs() + burn.burnMs,
    initial: dealt,
  });
}

/**
 * An enemy died, whoever dealt the killing blow: a death-scoped talent such as
 * Burning Effigy's blast pays here; kill-scoped talents use `noteTalentKill`.
 */
export function noteTalentEnemyDied(now: number, targetId: string): void {
  noteCombatClock(now);
  detonateBurn(targetId);
}

/**
 * Burning Effigy: an enemy that dies while burning explodes for a share of the
 * hit that lit it. Each window pays once, and only while it is still running.
 */
function detonateBurn(targetId: string): void {
  const burn = combatAbilities().elementSpellBurn;
  const window = burnWindows.get(targetId);
  if (!burn || !window) return;
  burnWindows.delete(targetId);
  if (combatClockMs() >= window.until) return;
  const damage = (window.initial * burn.explodePct) / 100;
  if (damage <= 0) return;
  talentSceneHooks()?.detonateBurn?.(targetId, damage, burn.radiusWu);
}

/**
 * Spell damage from talents: the stillness ramp, plus Deathless's shadow
 * bonus, which applies only while Shadowform is up.
 */
export function spellDamageMult(def?: {
  damageType?: DamageType | undefined;
}): number {
  const abilities = combatAbilities();
  let mult = 1;
  const still = abilities.stillness;
  if (still) mult *= 1 + (stillnessRamp() * still.maxSpellDamagePct) / 100;
  const deathless = abilities.deathlessShadowform;
  if (deathless && shadowformUp && def?.damageType === "shadow") {
    mult *= 1 + deathless.shadowDamagePct / 100;
  }
  return mult;
}

/** Deathless: extra move speed while Shadowform is up (the scene checks it is up). */
export function deathlessShadowformMoveSpeedPct(): number {
  return combatAbilities().deathlessShadowform?.moveSpeedPct ?? 0;
}

/**
 * A spell landed. At a full Static Charge that is the moment the charge pays
 * off, so the HUD plays its burst. The ramp is not spent: the talent is a
 * standing bonus, so the aura and the tile keep their value after the cast.
 */
export function noteTalentSpellCast(): void {
  if (stillnessRamp() < 1) return;
  queueTalentHudEvent({ kind: "staticSurge" });
}

/** Fury of Flames: melee hits carry extra damage worth the spell power bonus. */
export function meleeElementalRiderPct(): number {
  return combatAbilities().meleeElementalRider
    ? Math.max(0, gearSpellPowerPct())
    : 0;
}

/** Fury of Flames: spells on a close target carry a slashing rider. */
export function spellPhysicalRiderPct(targetId: string): number {
  const rider = combatAbilities().spellPhysicalRider;
  if (!rider || !isInMeleeRange(targetId, rider.rangeWu)) return 0;
  return Math.max(0, gearPhysicalDamagePct());
}

/** Drop Shadowform and every burn window. */
export function resetSpells(): void {
  shadowformUp = false;
  burnWindows.clear();
}
