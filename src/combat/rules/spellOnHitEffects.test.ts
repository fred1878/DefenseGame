import { describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "./enemySpellStatus";
import { applySpellOnHitEffects } from "./spellOnHitEffects";
import { setDotDamageMult } from "./dotDamage";

describe("applySpellOnHitEffects", () => {
  it("applies stunMs from spell on-hit data", () => {
    const status = new EnemySpellStatusMap();
    applySpellOnHitEffects(status, "e1", { stunMs: 600 }, "impact");
    expect(status.isStunned("e1")).toBe(true);
  });

  it("scales a burn by the cast multiplier and Kindling", () => {
    const status = new EnemySpellStatusMap();
    const dot = vi.spyOn(status, "applyDot");
    setDotDamageMult(1.5);
    try {
      applySpellOnHitEffects(
        status,
        "e1",
        { dotDps: 10, dotMs: 1000 },
        "fire",
        "rend",
        2,
      );
    } finally {
      setDotDamageMult(1);
    }
    // 10 dps × 2 spell power × 1.5 Kindling.
    expect(dot).toHaveBeenCalledWith("e1", 30, 1000, "fire", "rend");
  });
});
