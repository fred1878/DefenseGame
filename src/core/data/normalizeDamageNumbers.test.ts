import { describe, expect, it } from "vitest";
import { DAMAGE_NUMBER_KINDS } from "../../config/damageNumbers";
import { normalizeDamageNumbers } from "./normalizeDamageNumbers";

const motion = {
  durationMs: 500,
  fadeStartT: 0.5,
  driftY: -10,
  driftX: 0,
  popScale: 1.2,
  popMs: 120,
  critPopScale: 1.5,
};

/** Inline `damage-numbers.json` covering every style kind (not shipped data). */
function damageNumbersFixture(): Record<string, unknown> {
  return {
    enabled: true,
    maxActive: 8,
    aggregateWindowMs: 100,
    offsetY: 4,
    anchorHeightFrac: 0.5,
    critFill: "#ff7a00",
    incomingFill: "#ff3b30",
    styles: Object.fromEntries(
      DAMAGE_NUMBER_KINDS.map((kind) => [
        kind,
        {
          fill: "#ffffff",
          stroke: "#000000",
          strokeThickness: 2,
          fontSize: 10,
          critFontSize: 12,
          motion: { ...motion },
        },
      ]),
    ),
  };
}

describe("normalizeDamageNumbers", () => {
  it("reads a complete fixture", () => {
    const raw = damageNumbersFixture() as {
      styles: Record<string, Record<string, unknown>>;
    };
    raw.styles.heal = { ...raw.styles.heal, prefix: "+" };
    const out = normalizeDamageNumbers(raw);
    expect(out.maxActive).toBe(8);
    expect(out.styles.heal.prefix).toBe("+");
    expect(out.styles.fire.motion.flickerHz).toBeUndefined();
  });

  it("names the missing field", () => {
    expect(() =>
      normalizeDamageNumbers({ ...damageNumbersFixture(), enabled: "yes" }),
    ).toThrow(/damage-numbers\.enabled/);
    const missingStyle = damageNumbersFixture() as {
      styles: Record<string, unknown>;
    };
    delete missingStyle.styles.arcane;
    expect(() => normalizeDamageNumbers(missingStyle)).toThrow(
      /damage-numbers\.styles\.arcane/,
    );
    const missingMotion = damageNumbersFixture() as {
      styles: Record<string, { motion: Record<string, unknown> }>;
    };
    delete missingMotion.styles.frost!.motion.popMs;
    expect(() => normalizeDamageNumbers(missingMotion)).toThrow(
      /styles\.frost\.motion\.popMs/,
    );
  });
});
