/**
 * Survivor upkeep: the winds that heal as health falls past their thresholds,
 * the heals they still owe, and out-of-combat regeneration. The scene ticks it
 * once a frame; the state here is the night's own.
 */

import type { Damageable } from "../combat/rules/DamageSystem";
import { applyHealAmount } from "../combat/rules/healAmount";
import { combatAbilities } from "./talentCombatState";

/** A started wind: its threshold and the share of max HP it heals. */
export type WindFired = { hpPct: number; healPct: number };

/**
 * A burst that skips several thresholds would otherwise fire the whole ladder
 * at once, so each wind starts `WIND_STAGGER_MS` after the last one began: the
 * cascade is the same total heal, paid over a few extra seconds.
 */
const WIND_STAGGER_MS = 1200;

/** Winds: which thresholds have fired, and the heals still running. */
const windsFired = new Set<number>();
const windHeals: Array<{
  remaining: number;
  perMs: number;
  endsAt: number;
}> = [];
/** Fractional healing carried between frames (winds and Regenerate). */
let windCarry = 0;
let regenCarry = 0;
/** Winds may not start closer together than `WIND_STAGGER_MS`. */
let nextWindAt = 0;

/**
 * Fire every wind whose threshold the player has reached, in tree order. The
 * heals they owe start now and pay out over their own windows.
 */
export function triggerWinds(
  now: number,
  player: Damageable,
  hpPct: number,
): WindFired[] {
  const fired: WindFired[] = [];
  for (const wind of combatAbilities().windHeals) {
    if (hpPct > wind.hpPct || windsFired.has(wind.hpPct)) continue;
    // Not yet: leave it unfired so a later tick starts it in order.
    if (now < nextWindAt) break;
    windsFired.add(wind.hpPct);
    fired.push({ hpPct: wind.hpPct, healPct: wind.healPct });
    const total = (player.maxHp * wind.healPct) / 100;
    if (total <= 0 || wind.ms <= 0) continue;
    windHeals.push({
      remaining: total,
      perMs: total / wind.ms,
      endsAt: now + wind.ms,
    });
    nextWindAt = now + WIND_STAGGER_MS;
  }
  return fired;
}

/** Pay the heals the winds owe this frame, as whole HP. */
export function tickWindHeals(
  now: number,
  deltaMs: number,
  player: Damageable | null,
): void {
  if (!player?.alive) return;
  for (let i = windHeals.length - 1; i >= 0; i--) {
    const heal = windHeals[i]!;
    const amount = Math.min(heal.remaining, heal.perMs * deltaMs);
    heal.remaining -= amount;
    windCarry += amount;
    const whole = Math.floor(windCarry);
    if (whole > 0) {
      windCarry -= whole;
      applyHealAmount(player, whole);
    }
    if (heal.remaining <= 0.01 || now >= heal.endsAt) windHeals.splice(i, 1);
  }
}

/** Out-of-combat regeneration, once `lastHitAt` is old enough. */
export function tickOutOfCombatRegen(
  now: number,
  deltaMs: number,
  player: Damageable | null,
  lastHitAt: number | null,
): void {
  const regen = combatAbilities().outOfCombatRegen;
  if (!regen || !player?.alive || deltaMs <= 0) return;
  if (lastHitAt !== null && now - lastHitAt < regen.delayMs) return;
  regenCarry += (player.maxHp * regen.hpPctPerSec * deltaMs) / (100 * 1000);
  const whole = Math.floor(regenCarry);
  if (whole <= 0) return;
  regenCarry -= whole;
  applyHealAmount(player, whole);
}

/** New night: no wind fired, no heal running, nothing banked. */
export function resetWindHeals(): void {
  windsFired.clear();
  windHeals.length = 0;
  windCarry = 0;
  regenCarry = 0;
  nextWindAt = 0;
}
