import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  type Damageable,
  setDamageDealtModifier,
  STRUCTURE_DAMAGE_SOURCE,
} from "./DamageSystem";

function enemy(): Damageable {
  return { id: "e", hp: 100, maxHp: 100, alive: true, team: "enemy" };
}

describe("structure damage source", () => {
  afterEach(() => {
    setDamageDealtModifier(null);
    vi.restoreAllMocks();
  });

  it("never crits, even at 100% crit chance", async () => {
    const { applyEffectivePlayerTuning, basePlayerTuning } = await import(
      "../../config/player"
    );
    applyEffectivePlayerTuning({ ...basePlayerTuning(), critChancePct: 100 });
    const crit = enemy();
    const plain = enemy();
    const onCrit = vi.fn();
    crit.onDamaged = onCrit;
    applyDamage(crit, 10, "physical", "melee");
    applyDamage(plain, 10, "physical", STRUCTURE_DAMAGE_SOURCE);
    expect(crit.hp).toBeLessThan(plain.hp);
    expect(plain.hp).toBe(90);
    applyEffectivePlayerTuning(basePlayerTuning());
  });
});
