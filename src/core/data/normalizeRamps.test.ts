import { describe, expect, it } from "vitest";
import { createRng } from "../rng";
import { gearFixtureRaw } from "../../test/gearFixture";
import { resolveAffixParams } from "../../gear/itemGen";
import { ConfigLoadError } from "./configValidation";
import { normalizeItems } from "./normalizeItems";

// biome-ignore lint/suspicious/noExplicitAny: tests patch arbitrary JSON paths
type LooseJson = Record<string, any>;

function withAffix(effect: unknown): Record<string, unknown> {
  const raw = gearFixtureRaw() as LooseJson;
  raw.affixes.ramp_test = {
    label: "Ramp Test",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    tiers: [{ minItemLevel: 1, min: 5, max: 8 }],
    effect,
  };
  return raw;
}

const RAMP = {
  source: "consecutiveHit",
  perStack: { min: 2, max: 3 },
  maxStacks: { min: 4, max: 6 },
  decayMs: { min: 1500, max: 2000 },
};

describe("normalizeItems ramps", () => {
  it("accepts a ramp with banded stack and decay rolls", () => {
    const c = normalizeItems(withAffix({ stat: "attackSpeedPct", ramp: RAMP }));
    expect(c.affixes.ramp_test!.effect).toEqual({
      stat: "attackSpeedPct",
      ramp: RAMP,
    });
  });

  it("accepts plain-number ramp fields", () => {
    const c = normalizeItems(
      withAffix({
        stat: "damagePct",
        ramp: {
          source: "hitTaken",
          perStack: 4,
          maxStacks: 5,
          decayMs: 4000,
        },
      }),
    );
    expect(c.affixes.ramp_test!.effect).toEqual({
      stat: "damagePct",
      ramp: {
        source: "hitTaken",
        perStack: 4,
        maxStacks: 5,
        decayMs: 4000,
      },
    });
  });

  it("rejects an unknown ramp source", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "attackSpeedPct",
          ramp: { ...RAMP, source: "onSneeze" },
        }),
      ),
    ).toThrow(/expected one of/);
  });

  it("rejects a ramp on a proc effect", () => {
    expect(() =>
      normalizeItems(withAffix({ proc: "stun", chancePct: 20, ramp: RAMP })),
    ).toThrow(/only valid on stat effects/);
  });

  it("requires at least one stack and a positive decay", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "attackSpeedPct",
          ramp: { ...RAMP, maxStacks: 0 },
        }),
      ),
    ).toThrow(/maxStacks must be >= 1/);
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "attackSpeedPct",
          ramp: { ...RAMP, decayMs: 0 },
        }),
      ),
    ).toThrow(/decayMs must be >= 1/);
  });

  it("accepts fractional ends on the per-stack stat, and rolls inside them", () => {
    const perStack = { min: 2.5, max: 3.5 };
    const c = normalizeItems(
      withAffix({ stat: "attackSpeedPct", ramp: { ...RAMP, perStack } }),
    );
    const def = c.affixes.ramp_test!;
    expect(def.effect).toMatchObject({ ramp: { perStack } });
    for (let seed = 1; seed <= 8; seed++) {
      const params = resolveAffixParams(def, createRng(seed))!;
      expect(params["ramp.perStack"]).toBeGreaterThanOrEqual(2.5);
      expect(params["ramp.perStack"]).toBeLessThanOrEqual(3.5);
    }
  });

  it("rejects fractional ends on stack caps and ms windows, and inverted bands", () => {
    for (const ramp of [
      { ...RAMP, maxStacks: 3.5 },
      { ...RAMP, maxStacks: { min: 4, max: 6.5 } },
      { ...RAMP, decayMs: { min: 1500.5, max: 2000 } },
    ]) {
      expect(() =>
        normalizeItems(withAffix({ stat: "attackSpeedPct", ramp })),
      ).toThrow(/whole number/);
    }
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "attackSpeedPct",
          ramp: { ...RAMP, maxStacks: { min: 9, max: 3 } },
        }),
      ),
    ).toThrow(ConfigLoadError);
  });
});
