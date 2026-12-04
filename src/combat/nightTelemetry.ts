/**
 * Per-night combat telemetry for the night report's Damage tab: damage the
 * enemies took (by what dealt it), damage the hero took (by how it arrived),
 * and who landed the killing blows. Recorded from the scene's damage hooks and
 * read once at night end; never a rule input.
 */
import type { DamageHit } from "./rules/DamageSystem";
import {
  presentationFamily,
  type DamageDelivery,
  type PresentationFamily,
} from "./rules/damageTypes";

/** What dealt the damage: the report's Damage dealt / kill rows. */
export const NIGHT_DAMAGE_SOURCES = [
  "weapon",
  "spells",
  "structures",
  "allies",
  "other",
] as const;

export type NightDamageSource = (typeof NIGHT_DAMAGE_SOURCES)[number];

/** How a hit on the hero arrived: the report's Damage taken rows. */
export const NIGHT_DAMAGE_TAKEN_SOURCES = [
  "melee",
  "ranged",
  "lingering",
] as const;

export type NightDamageTakenSource =
  (typeof NIGHT_DAMAGE_TAKEN_SOURCES)[number];

/** Totals for one night, sparse so an unused source costs nothing. */
export type NightTelemetrySnapshot = {
  dealt: Partial<Record<NightDamageSource, number>>;
  taken: Partial<Record<NightDamageTakenSource, number>>;
  kills: Partial<Record<NightDamageSource, number>>;
  /** Player spell damage (the "spells" dealt row) split by damage school. */
  spellSchools: Partial<Record<PresentationFamily, number>>;
};

/**
 * Which report row a hit to an enemy belongs to. The owner wins over the cause
 * (an ally swings a weapon, a structure fires its own bolt); a player's gear
 * procs, reflects and thorns are their own "other" row rather than spells.
 */
export function dealtSourceOf(hit: DamageHit): NightDamageSource {
  if (hit.origin === "ally") return "allies";
  if (hit.origin === "structure") return "structures";
  // A world hazard is nobody's row but its own.
  if (hit.origin !== "player") return "other";
  if (hit.cause === "weapon") return "weapon";
  if (hit.cause === "spell" || hit.cause === "talent") return "spells";
  // Gear procs, reflects and thorns are not spells.
  return "other";
}

/** Deliveries that tick over time rather than land as one hit. */
const LINGERING_DELIVERIES = new Set<DamageDelivery>([
  "dot",
  "lingerTick",
  "channelTick",
  "channelAoeTick",
]);

/** Which report row a hit on the hero belongs to, read from its delivery. */
export function takenSourceOf(
  delivery: DamageDelivery,
): NightDamageTakenSource {
  if (delivery === "melee") return "melee";
  return LINGERING_DELIVERIES.has(delivery) ? "lingering" : "ranged";
}

/** Mutable tally of one defense run; the scene resets it when a run starts. */
export class NightTelemetry {
  private dealt: Partial<Record<NightDamageSource, number>> = {};
  private taken: Partial<Record<NightDamageTakenSource, number>> = {};
  private kills: Partial<Record<NightDamageSource, number>> = {};
  private spellSchools: Partial<Record<PresentationFamily, number>> = {};

  /** Damage an enemy took, after mitigation. */
  recordDealt(hit: DamageHit, amount: number): void {
    if (!(amount > 0)) return;
    const key = dealtSourceOf(hit);
    this.dealt[key] = (this.dealt[key] ?? 0) + amount;
    // The school rows are the "spells" row split by damage type, so they
    // always add up to it.
    if (key === "spells") {
      const school = presentationFamily(hit.type);
      this.spellSchools[school] = (this.spellSchools[school] ?? 0) + amount;
    }
  }

  /** Damage the hero took (aegis blocks never reach here). */
  recordTaken(hit: DamageHit, amount: number): void {
    if (!(amount > 0)) return;
    const key = takenSourceOf(hit.delivery);
    this.taken[key] = (this.taken[key] ?? 0) + amount;
  }

  /** A killing blow on an enemy, credited to what landed it. */
  recordKill(hit: DamageHit): void {
    const key = dealtSourceOf(hit);
    this.kills[key] = (this.kills[key] ?? 0) + 1;
  }

  /** Copy of the totals; the live tally keeps accumulating. */
  snapshot(): NightTelemetrySnapshot {
    return {
      dealt: { ...this.dealt },
      taken: { ...this.taken },
      kills: { ...this.kills },
      spellSchools: { ...this.spellSchools },
    };
  }

  reset(): void {
    this.dealt = {};
    this.taken = {};
    this.kills = {};
    this.spellSchools = {};
  }
}
