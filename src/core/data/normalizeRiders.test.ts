import { describe, expect, it } from "vitest";
import { gearFixtureRaw } from "../../test/gearFixture";
import { ConfigLoadError } from "./configValidation";
import { normalizeItems } from "./normalizeItems";

// biome-ignore lint/suspicious/noExplicitAny: tests patch arbitrary JSON paths
type LooseJson = Record<string, any>;

function withAffix(effect: unknown): Record<string, unknown> {
  const raw = gearFixtureRaw() as LooseJson;
  raw.affixes.rider_test = {
    label: "Rider Test",
    position: "prefix",
    types: ["helm"],
    weight: 1,
    tiers: [{ minItemLevel: 1, min: 5, max: 8 }],
    effect,
  };
  return raw;
}

const RIDER = {
  condition: "whileBelowHpPct",
  args: { pct: { min: 50, max: 60 } },
  value: { min: 8, max: 11 },
};

describe("normalizeItems riders", () => {
  it("accepts a rider with banded args and value", () => {
    const c = normalizeItems(withAffix({ stat: "armour", rider: RIDER }));
    expect(c.affixes.rider_test!.effect).toEqual({
      stat: "armour",
      rider: {
        condition: "whileBelowHpPct",
        args: { pct: { min: 50, max: 60 } },
        value: { min: 8, max: 11 },
      },
    });
  });

  it("accepts a rider with no args on an argument-free condition", () => {
    const c = normalizeItems(
      withAffix({
        stat: "armour",
        rider: { condition: "whileMoving", value: 4 },
      }),
    );
    const effect = c.affixes.rider_test!.effect as {
      rider: { args?: unknown };
    };
    expect(effect.rider.args).toBeUndefined();
  });

  it("rejects an unknown condition", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "armour",
          rider: { ...RIDER, condition: "whileSleeping" },
        }),
      ),
    ).toThrow(/expected one of/);
  });

  it("requires the condition's argument", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "armour",
          rider: { condition: "whileBelowHpPct", value: 8 },
        }),
      ),
    ).toThrow(/args\.pct is required/);
  });

  it("rejects an argument the condition does not take", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "armour",
          rider: { condition: "whileMoving", args: { ms: 100 }, value: 8 },
        }),
      ),
    ).toThrow(/not an argument of whileMoving/);
  });

  it("rejects a rider on a proc effect", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          proc: "stun",
          chancePct: 20,
          rider: RIDER,
        }),
      ),
    ).toThrow(/only valid on stat effects/);
  });

  it("rejects fractional band ends", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "armour",
          rider: { condition: "whileMoving", value: { min: 1.5, max: 3 } },
        }),
      ),
    ).toThrow(/whole numbers/);
  });

  it("rejects an inverted band", () => {
    expect(() =>
      normalizeItems(
        withAffix({
          stat: "armour",
          rider: { condition: "whileMoving", value: { min: 9, max: 3 } },
        }),
      ),
    ).toThrow(ConfigLoadError);
  });
});
