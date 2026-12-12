import { describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import {
  hasLivingEnemyWithinRange,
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

  it("respects max range", () => {
    expect(hasLivingEnemyWithinRange(0, 0, enemies, 80)).toBe(true);
    expect(hasLivingEnemyWithinRange(0, 0, enemies, 30)).toBe(false);
  });
});
