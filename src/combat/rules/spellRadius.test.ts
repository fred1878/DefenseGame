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

  it("widens every area, whether or not it applies a slow", () => {
    setTalentHooks({ aoeRadiusMult: () => 1.3 });
    expect(spellBlastRadiusWu(spell({ blastRadiusWu: 80 }))).toBeCloseTo(104);
    const slowBlast = spell({
      blastRadiusWu: 100,
      onHit: { slowPct: 0.7, slowMs: 2000 },
    });
    expect(spellBlastRadiusWu(slowBlast)).toBeCloseTo(130);
  });

  it("widens a cone's reach too, so Cone of Cold is covered", () => {
    setTalentHooks({ aoeRadiusMult: () => 1.3 });
    const cone = spell({ coneRangeWu: 190, coneArcDeg: 60 });
    expect(spellConeRangeWu(cone)).toBeCloseTo(247);
  });
});
