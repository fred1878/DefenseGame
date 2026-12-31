/**
 * Per-night combat telemetry for the night report: damage the enemies took (by
 * what dealt it), damage the hero took (by how it arrived), who landed the
 * killing blows, the spells and structures the night ran on, and the moments
 * worth remembering. Recorded from the scene's own hooks and read once at
 * night end; never a rule input.
 */
import type { SpellDefinition } from "../content/spells";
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

/**
 * What enemy damage reached besides the hero. Hero damage is already in
 * `taken` and is not repeated here.
 */
export const NIGHT_LANDED_TARGETS = ["allies", "structures", "wall"] as const;

export type NightLandedTarget = (typeof NIGHT_LANDED_TARGETS)[number];

/** What the hero's defences did with the night's incoming hits. */
export type NightMitigationSnapshot = {
  /** HP that reached the hero after talents and enemy crits, before gear. */
  incoming: number;
  /** HP that got through the gear / talent mitigation of `incoming`. */
  landed: number;
  /** Hits a talent ignored outright (De-sync). */
  dodged: number;
  /** HP actually restored to the hero, every source. */
  healed: number;
  /** The lifesteal share of `healed`. */
  lifesteal: number;
};

/** One spell's night: how often it was cast, what it hit and for how much. */
export type NightSpellTally = {
  /** Spell id (`spells.json`). */
  id: string;
  /** Display name at cast time. */
  name: string;
  /** Damage school; null for a spell that never dealt damage. */
  school: PresentationFamily | null;
  casts: number;
  /** Hits that dealt damage. */
  hits: number;
  crits: number;
  damage: number;
};

/** One enemy kind's night: how many came and how many stayed. */
export type NightEnemyTally = {
  /** Enemy def id (`enemies.json`). */
  id: string;
  name: string;
  spawned: number;
  slain: number;
};

/** One structure kind's night: what it dealt, what it took, what fell. */
export type NightStructureTally = {
  /** Structure type id (`structures.json`). */
  id: string;
  label: string;
  dealt: number;
  taken: number;
  lost: number;
};

/** One spawn group of the night's wave plan. */
export type NightWaveTally = {
  /** Bar label: the group's index in the wave, 1-based. */
  label: string;
  spawned: number;
};

/** A dated line for the Field tab's breach log. */
export type NightMoment = {
  atMs: number;
  text: string;
};

/** The Bone Choir's night. */
export type NightAllyTally = {
  raised: number;
  lost: number;
  kills: number;
  damage: number;
  /** Bodies a field edge would not hold: they took the nearest free spot. */
  rescues?: number | undefined;
  /** Player hits that sent a wraith at an enemy. */
  retargets?: number | undefined;
};

/** The largest single hit the hero dealt, with what landed it. */
export type NightBiggestHit = {
  amount: number;
  label: string;
};

/** One structure's place in the night's roster (uid → type, label). */
export type NightStructureRow = {
  uid: string;
  id: string;
  label: string;
};

/** One buff's night: time live, stack-seconds and the highest stack count. */
export type NightBuffTally = {
  id: string;
  label: string;
  liveMs: number;
  /** Sum of live stacks over time, so average stacks = stackMs / liveMs. */
  stackMs: number;
  peakStacks: number;
};

/** A live tile the HUD sampled this frame. */
export type NightBuffSample = {
  id: string;
  label: string;
  stacks?: number;
};

/** Totals for one night, sparse so an unused source costs nothing. */
export type NightTelemetrySnapshot = {
  dealt: Partial<Record<NightDamageSource, number>>;
  taken: Partial<Record<NightDamageTakenSource, number>>;
  kills: Partial<Record<NightDamageSource, number>>;
  /** Player spell damage (the "spells" dealt row) split by damage school. */
  spellSchools: Partial<Record<PresentationFamily, number>>;
  /** Enemy damage that reached an ally, a structure or the wall. */
  landed: Partial<Record<NightLandedTarget, number>>;
  mitigation: NightMitigationSnapshot;
  /** Per-spell rows (Damage dealt's spell share, the Spells tab). */
  spells?: Partial<Record<string, NightSpellTally>>;
  /** Per-enemy-kind spawned / slain counts (the Field tab). */
  enemies?: Partial<Record<string, NightEnemyTally>>;
  /** Per-structure-kind dealt / taken / lost (the Field tab). */
  structures?: Partial<Record<string, NightStructureTally>>;
  /** The night's spawn groups, in order (the Overview's shape). */
  waves?: readonly NightWaveTally[];
  /** Dated events for the Field tab's breach log. */
  moments?: readonly NightMoment[];
  /** The Bone Choir's night. */
  allies?: NightAllyTally;
  /** Spells begun, and how they were begun. */
  spellsCast?: number;
  spellsInterrupted?: number;
  manualCasts?: number;
  autoCasts?: number;
  /** The largest single hit dealt this night. */
  biggestHit?: NightBiggestHit | null;
  /** Lowest wall HP seen, and when. */
  wallLow?: number | null;
  wallLowAtMs?: number | null;
  /** Run length, from the first spawn to the night-end card. */
  elapsedMs?: number;
  /** Per-buff uptime and stacks (the Buffs tab). */
  buffs?: Partial<Record<string, NightBuffTally>>;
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

/** How many dated events the breach log keeps. */
const MOMENT_CAP = 6;

/** Mutable tally of one defense run; the scene resets it when a run starts. */
export class NightTelemetry {
  private dealt: Partial<Record<NightDamageSource, number>> = {};
  private taken: Partial<Record<NightDamageTakenSource, number>> = {};
  private kills: Partial<Record<NightDamageSource, number>> = {};
  private spellSchools: Partial<Record<PresentationFamily, number>> = {};
  private landed: Partial<Record<NightLandedTarget, number>> = {};
  private mitigation: NightMitigationSnapshot = {
    incoming: 0,
    landed: 0,
    dodged: 0,
    healed: 0,
    lifesteal: 0,
  };
  private spells: Record<string, NightSpellTally> = {};
  private enemies: Record<string, NightEnemyTally> = {};
  private structures: Record<string, NightStructureTally> = {};
  private structureByUid = new Map<string, string>();
  private waves: NightWaveTally[] = [];
  private moments: NightMoment[] = [];
  private allies: NightAllyTally = {
    raised: 0,
    lost: 0,
    kills: 0,
    damage: 0,
    rescues: 0,
    retargets: 0,
  };
  private spellsCast = 0;
  private spellsInterrupted = 0;
  private manualCasts = 0;
  private autoCasts = 0;
  private biggestHit: NightBiggestHit | null = null;
  private wallLow: number | null = null;
  private wallLowAtMs: number | null = null;
  private wallHalfNoted = false;
  private startedAtMs = 0;
  private endedAtMs: number | null = null;
  private buffs: Record<string, NightBuffTally> = {};
  private liveBuffSample = new Map<string, NightBuffSample>();
  private buffSampleAt: number | null = null;

  /** Start the night's clock; every other counter starts at zero too. */
  begin(nowMs: number): void {
    this.reset();
    this.startedAtMs = Math.max(0, nowMs);
    this.buffSampleAt = this.startedAtMs;
  }

  /** Stop the clock; a snapshot after this reports the run's length. */
  end(nowMs: number): void {
    this.endedAtMs = Math.max(this.startedAtMs, nowMs);
    if (this.buffSampleAt !== null) {
      this.accrueBuffs(this.endedAtMs);
      this.liveBuffSample.clear();
      this.buffSampleAt = null;
    }
  }

  /**
   * Record the buffs live this frame. The previous sample's interval is added
   * to every buff that was live in it, so lapses and re-applies never count
   * the time between samples.
   */
  sampleBuffs(nowMs: number, entries: readonly NightBuffSample[]): void {
    const now = clockMs(nowMs);
    this.accrueBuffs(now);
    this.liveBuffSample.clear();
    for (const entry of entries) {
      this.liveBuffSample.set(entry.id, entry);
      const tally = this.buffTally(entry.id, entry.label);
      tally.label = entry.label;
      if (entry.stacks !== undefined && entry.stacks > tally.peakStacks) {
        tally.peakStacks = entry.stacks;
      }
    }
  }

  private accrueBuffs(nowMs: number): void {
    if (this.buffSampleAt === null) {
      this.buffSampleAt = nowMs;
      return;
    }
    const delta = Math.max(0, nowMs - this.buffSampleAt);
    this.buffSampleAt = nowMs;
    if (!(delta > 0)) return;
    for (const [id, sample] of this.liveBuffSample) {
      const tally = this.buffTally(id, sample.label);
      tally.liveMs += delta;
      if (sample.stacks !== undefined) {
        tally.stackMs += sample.stacks * delta;
      }
    }
  }

  private buffTally(id: string, label: string): NightBuffTally {
    let tally = this.buffs[id];
    if (!tally) {
      tally = { id, label, liveMs: 0, stackMs: 0, peakStacks: 0 };
      this.buffs[id] = tally;
    }
    return tally;
  }

  /** The night's structures, so a hit's source uid can name its kind. */
  registerStructures(rows: readonly NightStructureRow[]): void {
    this.structureByUid.clear();
    for (const row of rows) {
      this.structureByUid.set(row.uid, row.id);
      this.structureTally(row.id, row.label);
    }
  }

  /** An enemy joined the field; `wave` is its spawn group, null with no plan. */
  recordSpawn(defId: string, name: string, wave: number | null = null): void {
    const tally = this.enemyTally(defId, name);
    tally.spawned += 1;
    if (wave !== null && wave >= 0) {
      const row = this.waves[wave] ?? { label: `Wave ${wave + 1}`, spawned: 0 };
      row.spawned += 1;
      this.waves[wave] = row;
    }
  }

  /** An enemy died; counted per kind. */
  recordEnemyKill(defId: string): void {
    const tally = this.enemies[defId];
    if (tally) tally.slain += 1;
  }

  /** A spell began its cast (windup, channel or instant). */
  recordCast(def: SpellDefinition, inputMode: "manual" | "auto"): void {
    const tally = this.spellTally(def.id, def.name, def.damageType);
    tally.casts += 1;
    if (tally.school === null && def.damageType !== undefined) {
      tally.school = presentationFamily(def.damageType);
    }
    this.spellsCast += 1;
    if (inputMode === "manual") this.manualCasts += 1;
    else this.autoCasts += 1;
  }

  /** A windup / channel was cut short before it resolved. */
  recordSpellInterrupt(): void {
    this.spellsInterrupted += 1;
  }

  /** Damage an enemy took, after mitigation. */
  recordDealt(
    hit: DamageHit,
    amount: number,
    crit = false,
    enemyName = "",
  ): void {
    if (!(amount > 0)) return;
    const key = dealtSourceOf(hit);
    this.dealt[key] = (this.dealt[key] ?? 0) + amount;
    // The school rows are the "spells" row split by damage type, so they
    // always add up to it.
    if (key === "spells") {
      const school = presentationFamily(hit.type);
      this.spellSchools[school] = (this.spellSchools[school] ?? 0) + amount;
      // Talents share the "spells" row but are not cast spells.
      if (hit.cause === "spell") this.tallySpellHit(hit, amount, crit, school);
    } else if (key === "structures") {
      this.tallyStructureHit(hit, amount);
    } else if (key === "allies") {
      this.allies.damage += amount;
    }
    if (amount > (this.biggestHit?.amount ?? 0)) {
      this.biggestHit = {
        amount,
        label:
          sourceLabel(hit, this.spells[hit.sourceId ?? ""]?.name) +
          (enemyName ? ` · ${enemyName}` : ""),
      };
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
    if (key === "allies") this.allies.kills += 1;
  }

  /** Damage an enemy hit that did not reach the hero (HP actually removed). */
  recordLanded(target: NightLandedTarget, amount: number): void {
    if (!(amount > 0)) return;
    this.landed[target] = (this.landed[target] ?? 0) + amount;
  }

  /** A hit that reached the hero, before and after its gear / talent mitigation. */
  recordMitigated(incoming: number, landed: number): void {
    if (!(incoming > 0)) return;
    this.mitigation.incoming += incoming;
    this.mitigation.landed += Math.max(0, Math.min(incoming, landed));
  }

  /** A talent made a hit miss the hero entirely. */
  recordDodge(): void {
    this.mitigation.dodged += 1;
  }

  /** HP the hero actually regained. */
  recordHealed(amount: number): void {
    if (!(amount > 0)) return;
    this.mitigation.healed += amount;
  }

  /** The lifesteal part of the hero's healing. */
  recordLifesteal(amount: number): void {
    if (!(amount > 0)) return;
    this.mitigation.lifesteal += amount;
  }

  /** Damage a structure took from a breach. */
  recordStructureTaken(id: string, amount: number): void {
    if (!(amount > 0)) return;
    const tally = this.structures[id];
    if (tally) tally.taken += amount;
  }

  /** A solid structure fell; the breach log keeps a dated line. */
  recordStructureLost(id: string, nowMs: number): void {
    const tally = this.structures[id];
    if (!tally) return;
    tally.lost += 1;
    this.pushMoment(nowMs, `${tally.label} fell`);
  }

  /**
   * The wall's HP after this frame. The first drop below half earns a breach
   * line; the night's floor is what "closest call" reads.
   */
  recordWall(hp: number, hpStart: number, nowMs: number): void {
    const value = Math.max(0, Math.floor(hp));
    if (this.wallLow === null || value < this.wallLow) {
      this.wallLow = value;
      this.wallLowAtMs = Math.max(0, nowMs);
    }
    if (!this.wallHalfNoted && hpStart > 0 && value < hpStart / 2) {
      this.wallHalfNoted = true;
      this.pushMoment(nowMs, `Wall bottomed at ${value} HP`);
    }
  }

  /** The Bone Choir raised one more ally. */
  recordAllyRaised(): void {
    this.allies.raised += 1;
  }

  /** An ally fell. */
  recordAllyLost(): void {
    this.allies.lost += 1;
  }

  /** A body the field edge would not hold took the nearest free spot. */
  recordBodyRescue(): void {
    this.allies.rescues = (this.allies.rescues ?? 0) + 1;
  }

  /** A player hit sent a wraith at an enemy. */
  recordWraithRetarget(): void {
    this.allies.retargets = (this.allies.retargets ?? 0) + 1;
  }

  /** Copy of the totals; the live tally keeps accumulating. */
  snapshot(): NightTelemetrySnapshot {
    const elapsedMs =
      this.endedAtMs === null
        ? 0
        : Math.max(0, Math.round(this.endedAtMs - this.startedAtMs));
    return {
      dealt: { ...this.dealt },
      taken: { ...this.taken },
      kills: { ...this.kills },
      spellSchools: { ...this.spellSchools },
      landed: { ...this.landed },
      mitigation: { ...this.mitigation },
      spells: { ...this.spells },
      enemies: { ...this.enemies },
      structures: { ...this.structures },
      waves: this.waves.map((w) => ({ ...w })),
      moments: this.moments.map((m) => ({ ...m })),
      allies: { ...this.allies },
      spellsCast: this.spellsCast,
      spellsInterrupted: this.spellsInterrupted,
      manualCasts: this.manualCasts,
      autoCasts: this.autoCasts,
      biggestHit: this.biggestHit,
      wallLow: this.wallLow,
      wallLowAtMs: this.wallLowAtMs,
      elapsedMs,
      buffs: Object.fromEntries(
        Object.entries(this.buffs).map(([id, tally]) => [id, { ...tally }]),
      ),
    };
  }

  reset(): void {
    this.dealt = {};
    this.taken = {};
    this.kills = {};
    this.spellSchools = {};
    this.landed = {};
    this.mitigation = {
      incoming: 0,
      landed: 0,
      dodged: 0,
      healed: 0,
      lifesteal: 0,
    };
    this.spells = {};
    this.enemies = {};
    this.structures = {};
    this.structureByUid.clear();
    this.waves = [];
    this.moments = [];
    this.allies = {
      raised: 0,
      lost: 0,
      kills: 0,
      damage: 0,
      rescues: 0,
      retargets: 0,
    };
    this.spellsCast = 0;
    this.spellsInterrupted = 0;
    this.manualCasts = 0;
    this.autoCasts = 0;
    this.biggestHit = null;
    this.wallLow = null;
    this.wallLowAtMs = null;
    this.wallHalfNoted = false;
    this.startedAtMs = 0;
    this.endedAtMs = null;
    this.buffs = {};
    this.liveBuffSample.clear();
    this.buffSampleAt = null;
  }

  private enemyTally(id: string, name: string): NightEnemyTally {
    let tally = this.enemies[id];
    if (!tally) {
      tally = { id, name, spawned: 0, slain: 0 };
      this.enemies[id] = tally;
    }
    return tally;
  }

  private spellTally(
    id: string,
    name: string,
    damageType: DamageHit["type"] | undefined,
  ): NightSpellTally {
    let tally = this.spells[id];
    if (!tally) {
      tally = {
        id,
        name,
        school:
          damageType === undefined ? null : presentationFamily(damageType),
        casts: 0,
        hits: 0,
        crits: 0,
        damage: 0,
      };
      this.spells[id] = tally;
    }
    return tally;
  }

  private structureTally(id: string, label: string): NightStructureTally {
    let tally = this.structures[id];
    if (!tally) {
      tally = { id, label, dealt: 0, taken: 0, lost: 0 };
      this.structures[id] = tally;
    }
    return tally;
  }

  private tallySpellHit(
    hit: DamageHit,
    amount: number,
    crit: boolean,
    school: PresentationFamily,
  ): void {
    const id = hit.sourceId ?? "unknown";
    const tally = this.spellTally(id, id, undefined);
    if (tally.school === null) tally.school = school;
    tally.hits += 1;
    tally.damage += amount;
    if (crit) tally.crits += 1;
  }

  private tallyStructureHit(hit: DamageHit, amount: number): void {
    const source = hit.sourceId;
    if (source === undefined) return;
    const id = this.structureByUid.get(source) ?? source;
    const tally = this.structures[id];
    // A hit whose source is neither a uid nor a known kind (a hazard's bolt)
    // stays in the "structures" dealt total without inventing a row.
    if (tally) tally.dealt += amount;
  }

  private pushMoment(atMs: number, text: string): void {
    this.moments.push({ atMs: clockMs(atMs), text });
    if (this.moments.length > MOMENT_CAP) this.moments.shift();
  }
}

/** Guard against a NaN clock reading from a paused scene timer. */
function clockMs(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/** A row label for the biggest hit: what landed it, never a bare id. */
function sourceLabel(hit: DamageHit, spellName?: string): string {
  if (hit.origin === "ally") return "Ally";
  if (hit.origin === "structure") return "Structure";
  if (hit.cause === "weapon") return "Weapon";
  if (hit.cause === "spell" || hit.cause === "talent") {
    return spellName ?? "Spell";
  }
  return "Other";
}
