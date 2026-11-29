import { afterEach, describe, expect, it } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { setTalentHooks } from "./talentHooks";
import { spellBlastRadiusWu, spellSlowsInArea } from "./spellRadius";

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
  it("keeps an ordinary blast at its authored radius", () => {
    expect(spellBlastRadiusWu(spell({ blastRadiusWu: 80 }))).toBe(80);
    expect(spellSlowsInArea(spell({ blastRadiusWu: 80 }))).toBe(false);
  });

  it("widens a slow blast by the talent multiplier", () => {
    setTalentHooks({ slowAoeRadiusMult: () => 1.3 });
    const slowBlast = spell({
      blastRadiusWu: 80,
      onHit: { slowPct: 0.5, slowMs: 2000 },
    });
    expect(spellSlowsInArea(slowBlast)).toBe(true);
    expect(spellBlastRadiusWu(slowBlast)).toBeCloseTo(104);
  });
});
