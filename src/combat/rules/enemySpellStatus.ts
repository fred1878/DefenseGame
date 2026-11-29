import { tuning } from "../../tuning/gameTuning";
import {
  applyDamage,
  type Damageable,
  type DamageFlavor,
} from "./DamageSystem";
import { talentSlowStrengthMult, talentStunDurationMs } from "./talentHooks";

export type EnemySpellStatus = {
  rootRemainingMs: number;
  stunRemainingMs: number;
  slowPct: number;
  slowRemainingMs: number;
  dotDps: number;
  dotRemainingMs: number;
  dotFlavor: DamageFlavor;
  /** Who applied the strongest running DoT (see applyDot). */
  dotSource?: string | undefined;
  dotTickAccumMs: number;
};

/** DoT damage interval (`gameplay.json` combat). */
function dotTickMs(): number {
  return tuning("gameplay").combat.dotTickMs;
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
        dotFlavor: "physical",
        dotTickAccumMs: 0,
      };
      this.byEnemyId.set(enemyId, s);
    }
    return s;
  }

  applyRoot(enemyId: string, durationMs: number): void {
    const s = this.ensure(enemyId);
    s.rootRemainingMs = Math.max(durationMs, s.rootRemainingMs);
  }

  applyStun(enemyId: string, durationMs: number): void {
    const s = this.ensure(enemyId);
    const ms = talentStunDurationMs(durationMs);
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
    s.slowPct = Math.max(pct, s.slowPct);
    s.slowRemainingMs = Math.max(durationMs, s.slowRemainingMs);
  }

  applyDot(
    enemyId: string,
    dotDps: number,
    durationMs: number,
    flavor: DamageFlavor,
    source?: string,
  ): void {
    const s = this.ensure(enemyId);
    if (dotDps >= s.dotDps) s.dotSource = source;
    s.dotDps = Math.max(dotDps, s.dotDps);
    s.dotRemainingMs = Math.max(durationMs, s.dotRemainingMs);
    s.dotFlavor = flavor;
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
      flavor: DamageFlavor,
      source?: string,
    ) => void,
  ): void {
    for (const [id, status] of this.byEnemyId) {
      status.rootRemainingMs = Math.max(0, status.rootRemainingMs - deltaMs);
      status.stunRemainingMs = Math.max(0, status.stunRemainingMs - deltaMs);
      status.slowRemainingMs = Math.max(0, status.slowRemainingMs - deltaMs);
      if (status.slowRemainingMs <= 0) status.slowPct = 0;

      if (status.dotRemainingMs > 0 && status.dotDps > 0 && applyDotDamage) {
        status.dotRemainingMs = Math.max(0, status.dotRemainingMs - deltaMs);
        status.dotTickAccumMs += deltaMs;
        const tickMs = dotTickMs();
        while (status.dotTickAccumMs >= tickMs) {
          status.dotTickAccumMs -= tickMs;
          const amt = status.dotDps * (tickMs / 1000);
          applyDotDamage(id, amt, status.dotFlavor, status.dotSource);
        }
        if (status.dotRemainingMs <= 0) {
          status.dotDps = 0;
          status.dotTickAccumMs = 0;
        }
      }

      if (
        status.rootRemainingMs <= 0 &&
        status.stunRemainingMs <= 0 &&
        status.slowRemainingMs <= 0 &&
        status.dotRemainingMs <= 0
      ) {
        this.byEnemyId.delete(id);
      }
    }
  }

  /** Direct tick helper for unit tests. */
  applyDotTickToDamageable(enemyId: string, damageable: Damageable): void {
    const s = this.byEnemyId.get(enemyId);
    if (!s || s.dotDps <= 0) return;
    applyDamage(
      damageable,
      s.dotDps * (dotTickMs() / 1000),
      s.dotFlavor,
      s.dotSource,
    );
  }
}
