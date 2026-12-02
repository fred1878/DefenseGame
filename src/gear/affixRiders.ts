/**
 * Conditional riders: the live-pass half of an affix's rider.
 *
 * `itemStats` stays pure and emits each rider as data (condition, rolled args,
 * bonus); whether it pays out depends on combat state, so the damage / defence
 * path evaluates it here. Nothing about uptime is persisted on the item.
 */
import type { AffixRiderState, StatModifier } from "./gearTypes";

/**
 * Live combat state a rider condition may read. Every field is optional: a
 * condition whose state is unknown never holds, so a missing lookup cannot turn
 * gear into free power.
 */
export type CombatContext = {
  /** Wearer HP as a percent of max. */
  playerHpPct?: number | undefined;
  /** Current target HP as a percent of max. */
  targetHpPct?: number | undefined;
  /** ms since the wearer last moved. */
  stationaryMs?: number | undefined;
  /** Wearer moved this tick. */
  moving?: boolean | undefined;
  /** ms since the wearer's last missed attack. */
  sinceMissMs?: number | undefined;
  /** ms since the wearer last took a hit. */
  sinceHitTakenMs?: number | undefined;
  /** ms since the wearer last dodged. */
  sinceDodgeMs?: number | undefined;
  /** ms since the wearer's last kill. */
  sinceKillMs?: number | undefined;
  /** ms since the wearer last took any damage. */
  sinceDamageMs?: number | undefined;
  /** ms since the wearer was last in combat. */
  outOfCombatMs?: number | undefined;
  /** Distance to the current target, in world units. */
  rangeToTargetWu?: number | undefined;
  /** Enemies within the rider's area-of-effect reach. */
  nearbyEnemies?: number | undefined;
  /** Current target's armour value. */
  targetArmour?: number | undefined;
  /** Current target carries a shield (any remaining shield points). */
  targetShielded?: boolean | undefined;
  /** Wearer's resource (rage / mana / energy) as a percent of max. */
  resourcePct?: number | undefined;
};

/** Whether one resolved rider's condition holds right now. */
export function riderHolds(
  rider: AffixRiderState,
  ctx: CombatContext,
): boolean {
  const a = rider.args;
  switch (rider.condition) {
    case "whileBelowHpPct":
      return (
        ctx.playerHpPct !== undefined &&
        a.pct !== undefined &&
        ctx.playerHpPct < a.pct
      );
    case "whileAboveHpPct":
      return (
        ctx.playerHpPct !== undefined &&
        a.pct !== undefined &&
        ctx.playerHpPct > a.pct
      );
    case "vsBelowHpPct":
      return (
        ctx.targetHpPct !== undefined &&
        a.pct !== undefined &&
        ctx.targetHpPct < a.pct
      );
    case "vsAboveHpPct":
      return (
        ctx.targetHpPct !== undefined &&
        a.pct !== undefined &&
        ctx.targetHpPct > a.pct
      );
    case "whileStationaryMs":
      return (
        ctx.stationaryMs !== undefined &&
        a.ms !== undefined &&
        ctx.stationaryMs >= a.ms
      );
    case "whileMoving":
      return ctx.moving === true;
    case "afterMissMs":
      return (
        ctx.sinceMissMs !== undefined &&
        a.ms !== undefined &&
        ctx.sinceMissMs <= a.ms
      );
    case "afterHitTakenMs":
      return (
        ctx.sinceHitTakenMs !== undefined &&
        a.ms !== undefined &&
        ctx.sinceHitTakenMs <= a.ms
      );
    case "afterDodgeMs":
      return (
        ctx.sinceDodgeMs !== undefined &&
        a.ms !== undefined &&
        ctx.sinceDodgeMs <= a.ms
      );
    case "afterKillMs":
      return (
        ctx.sinceKillMs !== undefined &&
        a.ms !== undefined &&
        ctx.sinceKillMs <= a.ms
      );
    case "noDamageTakenMs":
      return (
        ctx.sinceDamageMs !== undefined &&
        a.ms !== undefined &&
        ctx.sinceDamageMs >= a.ms
      );
    case "outOfCombatMs":
      return (
        ctx.outOfCombatMs !== undefined &&
        a.ms !== undefined &&
        ctx.outOfCombatMs >= a.ms
      );
    case "atRangeMin":
      return (
        ctx.rangeToTargetWu !== undefined &&
        a.wu !== undefined &&
        ctx.rangeToTargetWu >= a.wu
      );
    case "nearbyEnemiesMin":
      return (
        ctx.nearbyEnemies !== undefined &&
        a.n !== undefined &&
        ctx.nearbyEnemies >= a.n
      );
    case "vsArmourAbove":
      return (
        ctx.targetArmour !== undefined &&
        a.value !== undefined &&
        ctx.targetArmour > a.value
      );
    case "vsShielded":
      return ctx.targetShielded === true;
    case "atFullResource":
      return ctx.resourcePct !== undefined && ctx.resourcePct >= 100;
  }
}

/**
 * The rider bonuses active right now. Two affixes with the same condition both
 * apply (no dedupe); a rider is either on or off, never stacked with itself.
 */
export function applyActiveRiders(
  riders: readonly AffixRiderState[],
  ctx: CombatContext,
): StatModifier[] {
  const out: StatModifier[] = [];
  for (const rider of riders) {
    if (riderHolds(rider, ctx)) out.push(rider.modifier);
  }
  return out;
}
