import type Phaser from "phaser";
import { isE2EEnabled } from "./e2eMode";

export const E2E_MELEE_KNOCKBACK_KEY = "e2eMeleeKnockbackWu";
const E2E_MELEE_KNOCKBACK_STATS_KEY = "e2eMeleeKnockbackStats";

export type E2EMeleeKnockbackHitStats = {
  hitCount: number;
  maxStrengthPx: number;
  lastStrengthPx: number;
};

/** World-unit melee knockback for E2E harness sweeps; null clears the override. */
export function setE2EMeleeKnockbackWu(
  registry: Phaser.Data.DataManager,
  wu: number | null,
): void {
  if (wu === null) registry.remove(E2E_MELEE_KNOCKBACK_KEY);
  else registry.set(E2E_MELEE_KNOCKBACK_KEY, wu);
}

/** Gear-effective knockback unless an E2E override is set. */
export function meleeKnockbackWuForFrame(
  registry: Phaser.Data.DataManager,
  tunedWu: number,
): number {
  if (!isE2EEnabled()) return tunedWu;
  const o = registry.get(E2E_MELEE_KNOCKBACK_KEY);
  if (typeof o === "number" && Number.isFinite(o)) return o;
  return tunedWu;
}

export function resetE2EMeleeKnockbackHitStats(
  registry: Phaser.Data.DataManager,
): void {
  registry.set(E2E_MELEE_KNOCKBACK_STATS_KEY, {
    hitCount: 0,
    maxStrengthPx: 0,
    lastStrengthPx: 0,
  } satisfies E2EMeleeKnockbackHitStats);
}

/** Record one melee swing that applied knockback at this pixel strength. */
export function recordE2EMeleeKnockbackHit(
  registry: Phaser.Data.DataManager,
  strengthPx: number,
): void {
  if (!isE2EEnabled()) return;
  const prev = (registry.get(E2E_MELEE_KNOCKBACK_STATS_KEY) ??
    {}) as Partial<E2EMeleeKnockbackHitStats>;
  const hitCount = (prev.hitCount ?? 0) + 1;
  const maxStrengthPx = Math.max(prev.maxStrengthPx ?? 0, strengthPx);
  registry.set(E2E_MELEE_KNOCKBACK_STATS_KEY, {
    hitCount,
    maxStrengthPx,
    lastStrengthPx: strengthPx,
  } satisfies E2EMeleeKnockbackHitStats);
}

export function getE2EMeleeKnockbackHitStats(
  registry: Phaser.Data.DataManager,
): E2EMeleeKnockbackHitStats {
  const raw = registry.get(E2E_MELEE_KNOCKBACK_STATS_KEY);
  if (!raw || typeof raw !== "object") {
    return { hitCount: 0, maxStrengthPx: 0, lastStrengthPx: 0 };
  }
  const s = raw as Partial<E2EMeleeKnockbackHitStats>;
  return {
    hitCount: s.hitCount ?? 0,
    maxStrengthPx: s.maxStrengthPx ?? 0,
    lastStrengthPx: s.lastStrengthPx ?? 0,
  };
}
