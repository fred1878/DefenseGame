import { describe, expect, it } from "vitest";
import type { EnemyDef } from "../../core/data/DataStore";
import type { EnemySplitCombat } from "../../core/enemyTuning";
import { splitChildren } from "./enemySplit";

// Default world scale (2×) → `worldUnit` is identity, so WU read as pixels here.
const registry = { get: () => undefined } as never;

const SPLIT: EnemySplitCombat = {
  count: 2,
  hpPct: 0.25,
  radiusWu: 26,
  maxDepth: 1,
};

function parentDef(overrides: Partial<EnemyDef> = {}): EnemyDef {
  return {
    hp: 246,
    speedWu: 40,
    damage: 10,
    damageType: "physical",
    weight: 1,
    challengeRating: 2,
    behavior: "meleeChaser",
    textureKey: "splitter_t4",
    displayName: "Splitter Elder",
    bodyRadiusWu: 4,
    elite: true,
    eliteModifier: "volatile",
    combat: { split: { ...SPLIT } },
    ...overrides,
  } as EnemyDef;
}

describe("splitChildren", () => {
  it("spawns on a ring around the death spot, not the parent spawn point", () => {
    const children = splitChildren(parentDef(), SPLIT, 500, 300, registry);

    expect(children).toHaveLength(2);
    for (const child of children) {
      const dist = Math.hypot(child.x - 500, child.y - 300);
      expect(dist).toBeCloseTo(26, 6);
    }
    expect(new Set(children.map((child) => child.x)).size).toBe(2);
  });

  it("gives each child hpPct of the parent HP", () => {
    const children = splitChildren(parentDef(), SPLIT, 0, 0, registry);

    for (const child of children) {
      expect(child.def.hp).toBe(62); // round(246 × 0.25)
    }
  });

  it("carries one less split depth so the chain ends", () => {
    const children = splitChildren(parentDef(), SPLIT, 0, 0, registry);

    for (const child of children) {
      expect(child.def.combat.split?.maxDepth).toBe(0);
    }
  });

  it("drops the elite modifier and the elite flag", () => {
    const children = splitChildren(parentDef(), SPLIT, 0, 0, registry);

    for (const child of children) {
      expect(child.def.eliteModifier).toBeUndefined();
      expect(child.def.elite).toBe(false);
    }
  });

  it("does not mutate the parent def", () => {
    const base = parentDef();
    splitChildren(base, SPLIT, 0, 0, registry);

    expect(base.hp).toBe(246);
    expect(base.eliteModifier).toBe("volatile");
    expect(base.combat.split?.maxDepth).toBe(1);
  });

  it("returns no children at depth 0", () => {
    expect(
      splitChildren(parentDef(), { ...SPLIT, maxDepth: 0 }, 0, 0, registry),
    ).toEqual([]);
  });
});
