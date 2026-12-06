import type Phaser from "phaser";
import { isE2EEnabled } from "./e2eMode";

export const E2E_MELEE_KNOCKBACK_KEY = "e2eMeleeKnockbackWu";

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
