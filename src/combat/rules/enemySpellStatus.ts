import { tuning } from "../../tuning/gameTuning";
import {
  applyDamage,
  playerProcHit,
  playerSpellHit,
  playerTalentHit,
  type DamageCause,
  type DamageHit,
  type Damageable,
  type DamageType,
} from "./DamageSystem";
import {
  talentControlCritMult,
  talentControlDurationMult,
  talentSlowStrengthMult,
  talentStunDurationMs,
} from "./talentHooks";

/** One source's running elemental DoT. */
export type DotInstance = {
  dps: number;
  remainingMs: number;
  tickAccumMs: number;
  damageType: DamageType;
  cause: DamageCause;
  source?: string | undefined;
};

/**
 * Instances are keyed by source so every spell (and every proc or talent) owns
 * its own tick: Fire Bolt cannot stack with itself, but it does stack with
 * Flamestrike, Rend, Meteor and anything else that burns the same enemy. An
 * unattributed DoT shares a channel per cause and damage type, which keeps
 * unrelated anonymous burns apart.
 */
function dotKey(
  source: string | undefined,
  cause: DamageCause,
  damageType: DamageType,
): string {
  return source ?? `${cause}:${damageType}`;
}

export type EnemySpellStatus = {
  rootRemainingMs: number;
  stunRemainingMs: number;
  slowPct: number;
  slowRemainingMs: number;
  /** Elemental DoTs, one instance per source (see `applyDot`). */
  dots: Map<string, DotInstance>;
  /**
   * Bleeds run on their own channel: a bleed must never replace or retype the
   * elemental DoT, which would delete the burn's damage and stop `isBurning`
   * (Fury of Flames rank 1, thermal shock). The strongest bleed owns it.
   */
  bleedDps: number;
  bleedRemainingMs: number;
  bleedSource?: string | undefined;
  bleedTickAccumMs: number;
  /** Curse: extra damage taken, as a percent, while it lasts. */
  cursePct: number;
  curseRemainingMs: number;
  /** Brittle: extra damage from non-frost hits, as a percent, while it lasts. */
  brittlePct: number;
  brittleRemainingMs: number;
};

/** DoT damage interval (`gameplay.json` combat). */
function dotTickMs(): number {
  return tuning("gameplay").combat.dotTickMs;
}

type DotTickHandler = (
  enemyId: string,
  amount: number,
  damageType: DamageType,
  source?: string,
  cause?: DamageCause,
) => void;

type DotChannel = {
  dps: number;
  remainingMs: number;
  tickAccumMs: number;
  damageType: DamageType;
  cause: DamageCause;
  source?: string | undefined;
};

/** Advance one DoT channel one frame and return its counters. */
function advanceDot(
  enemyId: string,
  channel: DotChannel,
  deltaMs: number,
  applyDotDamage: DotTickHandler,
): { dps: number; remainingMs: number; tickAccumMs: number } {
  if (channel.remainingMs <= 0 || channel.dps <= 0) {
    return {
      dps: channel.dps,
      remainingMs: channel.remainingMs,
      tickAccumMs: channel.tickAccumMs,
    };
  }
  const remainingMs = Math.max(0, channel.remainingMs - deltaMs);
  let tickAccumMs = channel.tickAccumMs + deltaMs;
  const tickMs = dotTickMs();
  while (tickAccumMs >= tickMs) {
    tickAccumMs -= tickMs;
    applyDotDamage(
      enemyId,
      channel.dps * (tickMs / 1000),
      channel.damageType,
      channel.source,
      channel.cause,
    );
  }
  if (remainingMs <= 0) {
    return { dps: 0, remainingMs: 0, tickAccumMs: 0 };
  }
  return { dps: channel.dps, remainingMs, tickAccumMs };
}

/** A control's written duration, stretched by the talents that extend it. */
function controlDurationMs(ms: number, enemyId: string): number {
  return ms * talentControlDurationMult() * talentControlCritMult(enemyId);
}

export class EnemySpellStatusMap {
  private readonly byEnemyId = new Map<string, EnemySpellStatus>();

  private ensure(enemyId: string): EnemySpellStatus {
    let s = this.byEnemyId.get(enemyId);
    if (!s) {
      s = {
        rootRemainingMs: 0,
        stunRemainingMs: 0,
        slowPct: 0,
        slowRemainingMs: 0,
        dots: new Map(),
        bleedDps: 0,
        bleedRemainingMs: 0,
        bleedTickAccumMs: 0,
        cursePct: 0,
        curseRemainingMs: 0,
        brittlePct: 0,
        brittleRemainingMs: 0,
      };
      this.byEnemyId.set(enemyId, s);
    }
    return s;
  }

  applyRoot(
    enemyId: string,
    durationMs: number,
    opts?: { raw?: boolean },
  ): void {
    const s = this.ensure(enemyId);
    const ms = opts?.raw ? durationMs : controlDurationMs(durationMs, enemyId);
    s.rootRemainingMs = Math.max(ms, s.rootRemainingMs);
  }

  applyStun(
    enemyId: string,
    durationMs: number,
    opts?: { raw?: boolean },
  ): void {
    const s = this.ensure(enemyId);
    const ms = opts?.raw
      ? durationMs
      : controlDurationMs(talentStunDurationMs(durationMs), enemyId);
    s.stunRemainingMs = Math.max(ms, s.stunRemainingMs);
  }

  /**
   * `slowPct` is a fraction of movement removed (0.2 = 20% slower). Hero
   * slows are scaled by the slow-strength talents; `raw` (structures such as
   * the tar pit) skips that, since structures never scale with hero stats.
   */
  applySlow(
    enemyId: string,
    slowPct: number,
    durationMs: number,
    opts?: { raw?: boolean },
  ): void {
    const s = this.ensure(enemyId);
    const mult = opts?.raw ? 1 : talentSlowStrengthMult();
    const pct = Math.min(1, slowPct * mult);
    const ms = opts?.raw ? durationMs : controlDurationMs(durationMs, enemyId);
    s.slowPct = Math.max(pct, s.slowPct);
    s.slowRemainingMs = Math.max(ms, s.slowRemainingMs);
  }

  /**
   * Apply one DoT. Each source keeps its own instance: a recast of the same
   * spell refreshes that spell's ticks (never stacking with itself), while a
   * different spell or proc adds a separate instance that ticks beside it with
   * its own type, cause and attribution.
   */
  applyDot(
    enemyId: string,
    dotDps: number,
    durationMs: number,
    damageType: DamageType,
    source?: string,
    cause: DamageCause = "spell",
  ): void {
    if (dotDps <= 0 || durationMs <= 0) return;
    const s = this.ensure(enemyId);
    const key = dotKey(source, cause, damageType);
    const running = s.dots.get(key);
    if (!running) {
      s.dots.set(key, {
        dps: dotDps,
        remainingMs: durationMs,
        tickAccumMs: 0,
        damageType,
        cause,
        source,
      });
      return;
    }
    if (dotDps >= running.dps) {
      running.damageType = damageType;
      running.cause = cause;
      running.source = source;
    }
    running.dps = Math.max(dotDps, running.dps);
    running.remainingMs = Math.max(durationMs, running.remainingMs);
  }

  /**
   * Apply a bleed: a physical talent DoT that ticks on its own channel rather
   * than through `applyDot`. Sharing the elemental slot would let a strong
   * bleed take the tick from a fire DoT — the enemy silently stops burning,
   * losing the burn's damage and Fury of Flames rank 1 with it. The strongest
   * bleed owns this channel, on the same terms as `applyDot`.
   */
  applyBleed(
    enemyId: string,
    dotDps: number,
    durationMs: number,
    source?: string,
  ): void {
    if (dotDps <= 0 || durationMs <= 0) return;
    const s = this.ensure(enemyId);
    if (dotDps >= s.bleedDps) s.bleedSource = source;
    s.bleedDps = Math.max(dotDps, s.bleedDps);
    s.bleedRemainingMs = Math.max(durationMs, s.bleedRemainingMs);
  }

  /**
   * Curse: the enemy takes `pct` percent more damage from every source. The
   * strongest curse holds while its timer runs; a weaker one only refreshes
   * the timer.
   */
  applyCurse(enemyId: string, pct: number, durationMs: number): void {
    if (pct <= 0 || durationMs <= 0) return;
    const s = this.ensure(enemyId);
    s.cursePct = Math.max(pct, s.curseRemainingMs > 0 ? s.cursePct : 0);
    s.curseRemainingMs = Math.max(durationMs, s.curseRemainingMs);
  }

  /** Damage-taken multiplier from the curse (1 when there is no curse). */
  curseDamageTakenMult(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.curseRemainingMs <= 0 || s.cursePct <= 0) return 1;
    return 1 + s.cursePct / 100;
  }

  /**
   * Brittle: non-frost hits take `pct` percent more damage. Strongest brittle
   * holds while its timer runs; a weaker one only refreshes the timer.
   */
  applyBrittle(enemyId: string, pct: number, durationMs: number): void {
    if (pct <= 0 || durationMs <= 0) return;
    const s = this.ensure(enemyId);
    s.brittlePct = Math.max(pct, s.brittleRemainingMs > 0 ? s.brittlePct : 0);
    s.brittleRemainingMs = Math.max(durationMs, s.brittleRemainingMs);
  }

  brittleRemainingMs(enemyId: string): number {
    return Math.max(0, this.byEnemyId.get(enemyId)?.brittleRemainingMs ?? 0);
  }

  brittlePct(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.brittleRemainingMs <= 0) return 0;
    return s.brittlePct;
  }

  isBrittle(enemyId: string): boolean {
    const s = this.byEnemyId.get(enemyId);
    return s !== undefined && s.brittleRemainingMs > 0 && s.brittlePct > 0;
  }

  /**
   * Damage-taken multiplier from brittle for one hit type (1 when inactive or
   * the hit is frost).
   */
  brittleDamageTakenMult(enemyId: string, type: DamageType): number {
    if (type === "frost") return 1;
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.brittleRemainingMs <= 0 || s.brittlePct <= 0) return 1;
    return 1 + s.brittlePct / 100;
  }

  isRooted(enemyId: string): boolean {
    return (this.byEnemyId.get(enemyId)?.rootRemainingMs ?? 0) > 0;
  }

  isStunned(enemyId: string): boolean {
    return this.stunRemainingMs(enemyId) > 0;
  }

  /** Stun time left for an enemy, in ms (0 when it is not stunned). */
  stunRemainingMs(enemyId: string): number {
    return Math.max(0, this.byEnemyId.get(enemyId)?.stunRemainingMs ?? 0);
  }

  /** Root time left for an enemy, in ms (0 when it is not rooted). */
  rootRemainingMs(enemyId: string): number {
    return Math.max(0, this.byEnemyId.get(enemyId)?.rootRemainingMs ?? 0);
  }

  /** Slow time left for an enemy, in ms (0 when it is not slowed). */
  slowRemainingMs(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.slowRemainingMs <= 0 || s.slowPct <= 0) return 0;
    return s.slowRemainingMs;
  }

  /** Movement removed as a fraction (0.2 = 20% slower), while slowed. */
  slowFraction(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.slowRemainingMs <= 0) return 0;
    return s.slowPct;
  }

  curseRemainingMs(enemyId: string): number {
    return Math.max(0, this.byEnemyId.get(enemyId)?.curseRemainingMs ?? 0);
  }

  cursePct(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.curseRemainingMs <= 0) return 0;
    return s.cursePct;
  }

  bleedRemainingMs(enemyId: string): number {
    return Math.max(0, this.byEnemyId.get(enemyId)?.bleedRemainingMs ?? 0);
  }

  bleedDps(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.bleedRemainingMs <= 0) return 0;
    return s.bleedDps;
  }

  /** Strongest live fire DoT on the enemy (for HUD burn icon copy). */
  fireDotHud(enemyId: string): { dps: number; remainingMs: number } | null {
    const s = this.byEnemyId.get(enemyId);
    if (!s) return null;
    let dps = 0;
    let remainingMs = 0;
    for (const dot of s.dots.values()) {
      if (dot.damageType !== "fire" || dot.remainingMs <= 0 || dot.dps <= 0) {
        continue;
      }
      if (dot.dps >= dps) dps = dot.dps;
      remainingMs = Math.max(remainingMs, dot.remainingMs);
    }
    return dps > 0 && remainingMs > 0 ? { dps, remainingMs } : null;
  }

  /** Running statuses, read by the nameplate; undefined when there are none. */
  get(enemyId: string): Readonly<EnemySpellStatus> | undefined {
    return this.byEnemyId.get(enemyId);
  }

  /** Drop every status for an enemy that left play (pooled or dead). */
  clear(enemyId: string): void {
    this.byEnemyId.delete(enemyId);
  }

  isSlowed(enemyId: string): boolean {
    const s = this.byEnemyId.get(enemyId);
    return s !== undefined && s.slowRemainingMs > 0 && s.slowPct > 0;
  }

  /** Chilled: slowed or rooted (the frost-side state thermal shock reads). */
  isChilled(enemyId: string): boolean {
    const s = this.byEnemyId.get(enemyId);
    return (
      s !== undefined &&
      (s.rootRemainingMs > 0 || (s.slowRemainingMs > 0 && s.slowPct > 0))
    );
  }

  /** Cursed: taking amplified damage until the curse timer runs out. */
  isCursed(enemyId: string): boolean {
    const s = this.byEnemyId.get(enemyId);
    return s !== undefined && s.curseRemainingMs > 0 && s.cursePct > 0;
  }

  /** Burning: a live fire damage-over-time tick (the fire-side reaction state). */
  isBurning(enemyId: string): boolean {
    const s = this.byEnemyId.get(enemyId);
    if (!s) return false;
    for (const dot of s.dots.values()) {
      if (dot.remainingMs > 0 && dot.dps > 0 && dot.damageType === "fire") {
        return true;
      }
    }
    return false;
  }

  moveSpeedMultiplier(enemyId: string): number {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.slowRemainingMs <= 0) return 1;
    return Math.max(tuning("gameplay").combat.minSlowSpeedMul, 1 - s.slowPct);
  }

  tick(
    deltaMs: number,
    applyDotDamage?: (
      enemyId: string,
      amount: number,
      damageType: DamageType,
      source?: string,
      cause?: DamageCause,
    ) => void,
  ): void {
    for (const [id, status] of this.byEnemyId) {
      status.rootRemainingMs = Math.max(0, status.rootRemainingMs - deltaMs);
      status.stunRemainingMs = Math.max(0, status.stunRemainingMs - deltaMs);
      status.slowRemainingMs = Math.max(0, status.slowRemainingMs - deltaMs);
      if (status.slowRemainingMs <= 0) status.slowPct = 0;
      status.curseRemainingMs = Math.max(0, status.curseRemainingMs - deltaMs);
      if (status.curseRemainingMs <= 0) status.cursePct = 0;
      status.brittleRemainingMs = Math.max(
        0,
        status.brittleRemainingMs - deltaMs,
      );
      if (status.brittleRemainingMs <= 0) status.brittlePct = 0;

      if (applyDotDamage) this.tickDots(id, status, deltaMs, applyDotDamage);

      if (
        status.rootRemainingMs <= 0 &&
        status.stunRemainingMs <= 0 &&
        status.slowRemainingMs <= 0 &&
        status.curseRemainingMs <= 0 &&
        status.brittleRemainingMs <= 0 &&
        status.dots.size === 0 &&
        status.bleedRemainingMs <= 0
      ) {
        this.byEnemyId.delete(id);
      }
    }
  }

  /** Advance the elemental DoT and the bleed channel, one frame each. */
  private tickDots(
    enemyId: string,
    status: EnemySpellStatus,
    deltaMs: number,
    applyDotDamage: DotTickHandler,
  ): void {
    for (const [key, instance] of status.dots) {
      const dot = advanceDot(enemyId, instance, deltaMs, applyDotDamage);
      instance.dps = dot.dps;
      instance.remainingMs = dot.remainingMs;
      instance.tickAccumMs = dot.tickAccumMs;
      if (dot.remainingMs <= 0) status.dots.delete(key);
    }

    const bleed = advanceDot(
      enemyId,
      {
        dps: status.bleedDps,
        remainingMs: status.bleedRemainingMs,
        tickAccumMs: status.bleedTickAccumMs,
        damageType: "slashing",
        cause: "talent",
        source: status.bleedSource,
      },
      deltaMs,
      applyDotDamage,
    );
    status.bleedDps = bleed.dps;
    status.bleedRemainingMs = bleed.remainingMs;
    status.bleedTickAccumMs = bleed.tickAccumMs;
  }

  /** Direct tick helper for unit tests. */
  applyDotTickToDamageable(enemyId: string, damageable: Damageable): void {
    const s = this.byEnemyId.get(enemyId);
    if (!s) return;
    for (const dot of s.dots.values()) {
      // applyDot rejects a zero dps or timer, and the tick drops lapsed dots.
      applyDamage(
        damageable,
        dotDamageHit(
          dot.dps * (dotTickMs() / 1000),
          dot.damageType,
          dot.source,
          dot.cause,
        ),
      );
    }
  }
}

/** One DoT tick as a player hit carrying the cause that applied it. */
export function dotDamageHit(
  amount: number,
  damageType: DamageType,
  source: string | undefined,
  cause: DamageCause,
): DamageHit {
  // A proc's `source` is its internal DoT channel (one per item roll or
  // talent proc), so the hit keeps the coarse cause: the E2E tally and the
  // logs stay grouped under `proc` instead of one key per channel.
  if (cause === "proc")
    return playerProcHit(amount, damageType, "dot", { sourceId: "proc" });
  if (cause === "talent") {
    return playerTalentHit(amount, damageType, "dot", { sourceId: source });
  }
  return playerSpellHit(amount, damageType, "dot", { sourceId: source });
}
