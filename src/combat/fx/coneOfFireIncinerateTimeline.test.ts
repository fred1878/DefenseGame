import { describe, expect, it } from "vitest";
import {
  buildConeOfFireTailCues,
  coneOfFireFrameIndexAtMs,
  coneOfFireIncinerateCancelPolicy,
  coneOfFireInterruptFrameIndex,
  coneOfFireIncinerateEndMs,
  coneOfFirePostTickExtensionEndMs,
  coneOfFireTailFrameIndexAtMs,
  CONE_FIRE_FINAL_TICK_MS,
  CONE_FIRE_TICK_MS,
} from "./coneOfFireIncinerateTimeline";

describe("coneOfFireIncinerateTimeline", () => {
  it("ends at the final tail cue", () => {
    const cues = buildConeOfFireTailCues();
    expect(cues[cues.length - 1]?.frame).toBe(17);
    expect(coneOfFireIncinerateEndMs(cues)).toBe(1187.5);
  });

  it("plays linear tail 5→17 after the final damage tick", () => {
    expect(coneOfFireTailFrameIndexAtMs(750)).toBe(4);
    expect(coneOfFireTailFrameIndexAtMs(781.25)).toBe(5);
    expect(coneOfFireTailFrameIndexAtMs(843.75)).toBe(7);
    expect(coneOfFireTailFrameIndexAtMs(875)).toBe(8);
    expect(coneOfFireTailFrameIndexAtMs(968.75)).toBe(11);
    expect(coneOfFireTailFrameIndexAtMs(1156.25)).toBe(17);
  });

  it("cuts immediately on frame 4 between pulse legs", () => {
    expect(coneOfFireIncinerateCancelPolicy(520, 4)).toBe("immediate");
  });

  it("cuts immediately during wind-up before any tick", () => {
    expect(coneOfFireIncinerateCancelPolicy(120)).toBe("immediate");
    expect(coneOfFirePostTickExtensionEndMs(120)).toBeNull();
  });

  it("reaches frame 4 at each damage tick", () => {
    expect(coneOfFireFrameIndexAtMs(0)).toBe(0);
    expect(coneOfFireFrameIndexAtMs(249)).toBe(3);
    expect(coneOfFireFrameIndexAtMs(CONE_FIRE_TICK_MS)).toBe(4);
    expect(coneOfFireFrameIndexAtMs(500)).toBe(4);
    expect(coneOfFireFrameIndexAtMs(CONE_FIRE_FINAL_TICK_MS)).toBe(4);
  });

  it("extends cancel through frame 7 when interrupted on frame 5 mid-pulse", () => {
    const elapsedMs = 531;
    expect(coneOfFireInterruptFrameIndex(elapsedMs)).toBe(5);
    expect(coneOfFireIncinerateCancelPolicy(elapsedMs)).toBe(
      "extendThroughFrame7",
    );
    expect(coneOfFirePostTickExtensionEndMs(elapsedMs)).toBe(625);
  });

  it("extends on the first post-tick pulse after 250 ms", () => {
    expect(coneOfFireIncinerateCancelPolicy(300)).toBe("extendThroughFrame7");
    expect(coneOfFirePostTickExtensionEndMs(300)).toBe(375);
  });

  it("cancels immediately in the pre-tick loop ramp (e.g. 650 ms)", () => {
    const elapsedMs = 650;
    expect(coneOfFireInterruptFrameIndex(elapsedMs)).toBeGreaterThanOrEqual(1);
    expect(coneOfFireInterruptFrameIndex(elapsedMs)).toBeLessThanOrEqual(3);
    expect(coneOfFireIncinerateCancelPolicy(elapsedMs)).toBe("immediate");
    expect(coneOfFirePostTickExtensionEndMs(elapsedMs)).toBeNull();
  });
});
