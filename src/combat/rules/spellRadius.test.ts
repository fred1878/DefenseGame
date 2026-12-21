import { afterEach, describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { setTalentHooks } from "./talentHooks";
import { spellBlastRadiusWu, spellConeRangeWu } from "./spellRadius";

function spell(patch: Partial<SpellDefinition>): SpellDefinition {
  return {
    id: "test_spell",
    name: "Test",
    shortLabel: "Test",
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 0,
    cooldownMs: 1000,
    channelMs: 0,
    ...patch,
  } as SpellDefinition;
}

afterEach(() => {
  setTalentHooks(null);
});

describe("spell blast radius", () => {
  it("keeps an ordinary blast at its authored radius without talents", () => {
    expect(spellBlastRadiusWu(spell({ blastRadiusWu: 80 }))).toBe(80);
  });

  it("widens frost blasts only, not other elements", () => {
    setTalentHooks({ aoeRadiusMult: () => 1.3 });
    expect(spellBlastRadiusWu(spell({ blastRadiusWu: 80 }))).toBe(80);
    expect(
      spellBlastRadiusWu(
        spell({
          blastRadiusWu: 80,
          damageType: "fire",
          onHit: { slowMs: 2000 },
        }),
      ),
    ).toBe(80);
    expect(
      spellBlastRadiusWu(spell({ blastRadiusWu: 100, damageType: "frost" })),
    ).toBeCloseTo(130);
  });

  it("widens a frost cone's reach (Cone of Cold), not other cones", () => {
    setTalentHooks({ aoeRadiusMult: () => 1.3 });
    const fireCone = spell({
      coneRangeWu: 190,
      coneArcDeg: 60,
      damageType: "fire",
    });
    expect(spellConeRangeWu(fireCone)).toBe(190);
    const frostCone = spell({
      coneRangeWu: 190,
      coneArcDeg: 60,
      damageType: "frost",
    });
    expect(spellConeRangeWu(frostCone)).toBeCloseTo(247);
  });
});
