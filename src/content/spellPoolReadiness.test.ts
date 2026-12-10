import { describe, expect, it } from "vitest";
import {
  isSpellPoolSelectable,
  poolSpellIconAlpha,
  SHIPPED_DEFENSE_SPELL_PHASE,
} from "./spellPoolReadiness";
import type { SpellDefinition } from "./spells";

/**
 * Inline spell rows pin the rule (castable and phase <= shipped phase).
 * They carry the Ice Wall and Shadowform ids, because the town pool once
 * greyed rows out after their defense mechanics had already shipped.
 */
const spell = (castableInDefense: boolean, implementationPhase: number) =>
  ({ castableInDefense, implementationPhase }) as SpellDefinition;

describe("spellPoolReadiness", () => {
  it("is pool-ready when castable in defense and within the shipped phase", () => {
    expect(isSpellPoolSelectable(spell(true, 1))).toBe(true);
    expect(
      isSpellPoolSelectable(spell(true, SHIPPED_DEFENSE_SPELL_PHASE)),
    ).toBe(true);
  });

  it("is not pool-ready past the shipped phase or when not castable", () => {
    expect(
      isSpellPoolSelectable(spell(true, SHIPPED_DEFENSE_SPELL_PHASE + 1)),
    ).toBe(false);
    expect(isSpellPoolSelectable(spell(false, 1))).toBe(false);
  });

  it("lets Ice Wall and Shadowform be dragged onto the bar", () => {
    const ready = (id: string) =>
      ({ ...spell(true, 1), id }) as SpellDefinition;
    expect(isSpellPoolSelectable(ready("ice_wall"))).toBe(true);
    expect(isSpellPoolSelectable(ready("shadowform"))).toBe(true);
    expect(isSpellPoolSelectable(ready("frost_armor"))).toBe(true);
  });

  it("shows a pool-ready spell bright when it is off the bar", () => {
    expect(poolSpellIconAlpha("meteor", ["fire_bolt", "heal"], true)).toBe(1);
    expect(poolSpellIconAlpha("blink", [], true)).toBe(1);
  });

  it("dims pool icons that are already on the bar", () => {
    expect(poolSpellIconAlpha("meteor", ["meteor", ""], true)).toBe(0.5);
  });

  it("dims spells that are not pool-ready yet", () => {
    expect(poolSpellIconAlpha("meteor", [], false)).toBe(0.48);
  });
});
