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

export type EnemySpellStatus = {
  rootRemainingMs: number;
  stunRemainingMs: number;
  slowPct: number;
  slowRemainingMs: number;
  dotDps: number;
  dotRemainingMs: number;
  dotDamageType: DamageType;
  dotCause: DamageCause;
  /** Who applied the strongest running DoT (see applyDot). */
  dotSource?: string | undefined;
  dotTickAccumMs: number;
  /**
   * Bleeds run on their own channel: a bleed must never replace or retype the
   * elemental DoT, which would delete the burn's damage and stop `isBurning`
   * (Fury of Flames rank 1, thermal shock). The strongest bleed owns it.
   */
  bleedDps: number;
  bleedRemainingMs: number;
  bleedSource?: string | undefined;
  bleedTickAccumMs: number;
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
        dotDps: 0,
        dotRemainingMs: 0,
        dotDamageType: "impact",
        dotCause: "spell",
        dotTickAccumMs: 0,
        bleedDps: 0,
        bleedRemainingMs: 0,
        bleedTickAccumMs: 0,
      };
      this.byEnemyId.set(enemyId, s);
    }
    return s;
  }

  applyRoot(enemyId: string, durationMs: number): void {
    const s = this.ensure(enemyId);
    s.rootRemainingMs = Math.max(
      controlDurationMs(durationMs, enemyId),
      s.rootRemainingMs,
    );
  }

  applyStun(enemyId: string, durationMs: number): void {
    const s = this.ensure(enemyId);
    const ms = controlDurationMs(talentStunDurationMs(durationMs), enemyId);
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
   * Apply one DoT. The strongest DoT owns the tick: its DPS, source, type and
   * cause move together, so a weaker proc or talent DoT landing later can only
   * extend the window, never retype the surviving ticks (which would flip
   * lifesteal to spell vamp) or take their attribution.
   */
  applyDot(
    enemyId: string,
    dotDps: number,
    durationMs: number,
    damageType: DamageType,
    source?: string,
    cause: DamageCause = "spell",
  ): void {
    const s = this.ensure(enemyId);
    if (dotDps >= s.dotDps) {
      s.dotSource = source;
      s.dotDamageType = damageType;
      s.dotCause = cause;
    }
    s.dotDps = Math.max(dotDps, s.dotDps);
    s.dotRemainingMs = Math.max(durationMs, s.dotRemainingMs);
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

  isRooted(enemyId: string): boolean {
    return (this.byEnemyId.get(enemyId)?.rootRemainingMs ?? 0) > 0;
  }

  isStunned(enemyId: string): boolean {
    return (this.byEnemyId.get(enemyId)?.stunRemainingMs ?? 0) > 0;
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

  /** Burning: a live fire damage-over-time tick (the fire-side reaction state). */
  isBurning(enemyId: string): boolean {
    const s = this.byEnemyId.get(enemyId);
    return (
      s !== undefined &&
      s.dotRemainingMs > 0 &&
      s.dotDps > 0 &&
      s.dotDamageType === "fire"
    );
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

      if (applyDotDamage) this.tickDots(id, status, deltaMs, applyDotDamage);

      if (
        status.rootRemainingMs <= 0 &&
        status.stunRemainingMs <= 0 &&
        status.slowRemainingMs <= 0 &&
        status.dotRemainingMs <= 0 &&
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
    const dot = advanceDot(
      enemyId,
      {
        dps: status.dotDps,
        remainingMs: status.dotRemainingMs,
        tickAccumMs: status.dotTickAccumMs,
        damageType: status.dotDamageType,
        cause: status.dotCause,
        source: status.dotSource,
      },
      deltaMs,
      applyDotDamage,
    );
    status.dotDps = dot.dps;
    status.dotRemainingMs = dot.remainingMs;
    status.dotTickAccumMs = dot.tickAccumMs;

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
    if (!s || s.dotDps <= 0) return;
    applyDamage(
      damageable,
      playerSpellHit(s.dotDps * (dotTickMs() / 1000), s.dotDamageType, "dot", {
        sourceId: s.dotSource,
      }),
    );
  }
}

/** One DoT tick as a player hit carrying the cause that applied it. */
export function dotDamageHit(
  amount: number,
  damageType: DamageType,
  source: string | undefined,
  cause: DamageCause,
): DamageHit {
  if (cause === "proc")
    return playerProcHit(amount, damageType, "dot", { sourceId: source });
  if (cause === "talent") {
    return playerTalentHit(amount, damageType, "dot", { sourceId: source });
  }
  return playerSpellHit(amount, damageType, "dot", { sourceId: source });
}
