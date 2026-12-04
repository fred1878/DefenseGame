import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import { normalizeHitFlash } from "./normalizeHitFlash";

const familyDefaults = {
  colorFade: true,
  alphaFade: true,
};

const completeFixture = {
  durationMs: 190,
  families: {
    physical: {
      tint: 16777215,
      mode: "fill",
      peakAlpha: 1,
      colorFade: false,
      alphaFade: true,
    },
    fire: {
      tint: 16724738,
      mode: "multiply",
      peakAlpha: 1,
      ...familyDefaults,
    },
    frost: {
      tint: 10075895,
      mode: "multiply",
      peakAlpha: 1,
      ...familyDefaults,
    },
    shadow: {
      tint: 10976637,
      mode: "multiply",
      peakAlpha: 1,
      ...familyDefaults,
    },
    water: {
      tint: 7254992,
      mode: "multiply",
      peakAlpha: 1,
      ...familyDefaults,
    },
    lightning: {
      tint: 16761446,
      mode: "fill",
      peakAlpha: 1,
      colorFade: false,
      alphaFade: true,
    },
    arcane: {
      tint: 10376959,
      mode: "fill",
      peakAlpha: 0.9,
      colorFade: false,
      alphaFade: true,
    },
  },
};

describe("normalizeHitFlash", () => {
  it("requires duration and every presentation family", () => {
    expect(() => normalizeHitFlash({})).toThrow(ConfigLoadError);
    expect(() =>
      normalizeHitFlash({
        durationMs: 100,
        families: { physical: completeFixture.families.physical },
      }),
    ).toThrow(ConfigLoadError);
  });

  it("rejects invalid tint, mode, peakAlpha, or fade flags", () => {
    expect(() =>
      normalizeHitFlash({
        ...completeFixture,
        families: {
          ...completeFixture.families,
          fire: {
            tint: 1.5,
            mode: "multiply",
            peakAlpha: 1,
            ...familyDefaults,
          },
        },
      }),
    ).toThrow(ConfigLoadError);
    expect(() =>
      normalizeHitFlash({
        ...completeFixture,
        families: {
          ...completeFixture.families,
          fire: {
            tint: 16711680,
            mode: "blend",
            peakAlpha: 1,
            ...familyDefaults,
          },
        },
      }),
    ).toThrow(ConfigLoadError);
    expect(() =>
      normalizeHitFlash({
        ...completeFixture,
        families: {
          ...completeFixture.families,
          fire: {
            tint: 16724738,
            mode: "multiply",
            peakAlpha: 1,
            colorFade: "yes",
            alphaFade: true,
          } as unknown as (typeof completeFixture.families)["fire"],
        },
      }),
    ).toThrow(ConfigLoadError);
  });

  it("returns parsed config from a complete fixture", () => {
    const out = normalizeHitFlash(completeFixture);
    expect(out.durationMs).toBe(190);
    expect(out.families.fire.mode).toBe("multiply");
    expect(out.families.fire.colorFade).toBe(true);
    expect(out.families.physical.mode).toBe("fill");
    expect(out.families.physical.colorFade).toBe(false);
    expect(out.families.water.tint).toBe(7254992);
  });

  it("lets a family override the root flash duration", () => {
    const out = normalizeHitFlash({
      ...completeFixture,
      families: {
        ...completeFixture.families,
        fire: { ...completeFixture.families.fire, durationMs: 320 },
      },
    });
    expect(out.families.fire.durationMs).toBe(320);
    expect(out.families.frost.durationMs).toBe(190);
  });

  it("rejects a non-numeric family flash duration", () => {
    expect(() =>
      normalizeHitFlash({
        ...completeFixture,
        families: {
          ...completeFixture.families,
          fire: {
            ...completeFixture.families.fire,
            durationMs: "fast",
          } as unknown as (typeof completeFixture.families)["fire"],
        },
      }),
    ).toThrow(ConfigLoadError);
  });
});
