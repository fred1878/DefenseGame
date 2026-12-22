import { describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import {
  hasLivingEnemyWithinRange,
  pickNearestEnemyForAoEReach,
  spellAutoCastAoEEnemyReachMaxWu,
} from "./spellAutoCastReach";

function spell(
  partial: Partial<SpellDefinition> & Pick<SpellDefinition, "id">,
): SpellDefinition {
  return {
    name: partial.id,
    shortLabel: partial.id,
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: "x.png",
    ...partial,
  };
}

describe("spellAutoCastAoEEnemyReachMaxWu", () => {
  it("uses ground max range plus blast radius for ground AoE", () => {
    expect(
      spellAutoCastAoEEnemyReachMaxWu(
        spell({
          id: "meteor",
          targetMode: "ground",
          groundTargetMaxRangeWu: 240,
          blastRadiusWu: 80,
        }),
      ),
    ).toBe(320);
  });

  it("uses blast radius for caster-centered nova", () => {
    expect(
      spellAutoCastAoEEnemyReachMaxWu(
        spell({ id: "fire_nova", centerOnCaster: true, blastRadiusWu: 140 }),
      ),
    ).toBe(140);
  });

  it("returns null for bolts and heals", () => {
    expect(
      spellAutoCastAoEEnemyReachMaxWu(
        spell({ id: "fire_bolt", mechanicType: "projectile" }),
      ),
    ).toBeNull();
    expect(
      spellAutoCastAoEEnemyReachMaxWu(
        spell({ id: "heal", mechanicType: "heal" }),
      ),
    ).toBeNull();
  });
});

describe("hasLivingEnemyWithinRange", () => {
  const enemies = [
    { id: "near", x: 50, y: 0, radius: 10, alive: true },
    { id: "far", x: 400, y: 0, radius: 10, alive: true },
  ];

  it("ignores dead enemies", () => {
    expect(
      hasLivingEnemyWithinRange(
        0,
        0,
        [{ id: "dead", x: 10, y: 0, radius: 10, alive: false }],
        100,
      ),
    ).toBe(false);
  });

  it("respects base reach without enemy radius", () => {
    expect(hasLivingEnemyWithinRange(0, 0, enemies, 80)).toBe(true);
    expect(hasLivingEnemyWithinRange(0, 0, enemies, 35)).toBe(false);
  });

  it("extends reach by each enemy pick radius", () => {
    expect(hasLivingEnemyWithinRange(0, 0, enemies, 35)).toBe(false);
    expect(
      hasLivingEnemyWithinRange(
        0,
        0,
        [{ id: "n", x: 45, y: 0, radius: 10, alive: true }],
        35,
      ),
    ).toBe(true);
  });
});

describe("pickNearestEnemyForAoEReach", () => {
  it("prefers focus when inside effective nova reach", () => {
    const enemies = [
      { id: "a", x: 20, y: 0, radius: 5, alive: true },
      { id: "b", x: 48, y: 0, radius: 10, alive: true },
    ];
    const pick = pickNearestEnemyForAoEReach(0, 0, "b", enemies, 40);
    expect(pick?.id).toBe("b");
  });

  it("picks the nearest enemy when several are in reach", () => {
    const enemies = [
      { id: "near", x: 30, y: 0, radius: 5, alive: true },
      { id: "far", x: 50, y: 0, radius: 5, alive: true },
    ];
    expect(pickNearestEnemyForAoEReach(0, 0, null, enemies, 100)?.id).toBe(
      "near",
    );
  });
});
