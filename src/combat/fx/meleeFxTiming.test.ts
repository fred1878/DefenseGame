import { describe, expect, it } from "vitest";
import {
  finalizeEnemyMeleeFxTiming,
  meleeFxPlaybackTimeScale,
  meleeFxRetimedStartMs,
  meleeFxStrikeWallClockMs,
} from "./meleeFxTiming";
import { inlineEnemyMeleeCombat } from "../../test/fixtures/inlineCombat";

describe("meleeFxPlaybackTimeScale", () => {
  it("uses natural speed when target omitted", () => {
    expect(meleeFxPlaybackTimeScale(750, undefined)).toBe(1);
  });

  it("speeds up when target is shorter than natural", () => {
    expect(meleeFxPlaybackTimeScale(750, 375)).toBeCloseTo(2);
  });

  it("slows when target is longer than natural", () => {
    expect(meleeFxPlaybackTimeScale(600, 1200)).toBeCloseTo(0.5);
  });

  it("matches natural when target equals natural", () => {
    expect(meleeFxPlaybackTimeScale(750, 750)).toBeCloseTo(1);
  });

  it("falls back to 1 for invalid durations", () => {
    expect(meleeFxPlaybackTimeScale(0, 100)).toBe(1);
    expect(meleeFxPlaybackTimeScale(750, 0)).toBe(1);
  });
});

describe("meleeFxStrikeWallClockMs", () => {
  it("tracks strike frame as a fraction of authored swipe length", () => {
    expect(meleeFxStrikeWallClockMs(100, 500, 5, 2)).toBe(300);
  });
});

describe("meleeFxRetimedStartMs", () => {
  it("delays swipe spawn when playback is faster so strike wall-clock is unchanged", () => {
    const frames = 5;
    const strike = 2;
    const priorStart = 100;
    const priorDur = 500;
    const fasterDur = 250;
    const nextStart = meleeFxRetimedStartMs(
      priorStart,
      priorDur,
      fasterDur,
      frames,
      strike,
    );
    const before = meleeFxStrikeWallClockMs(
      priorStart,
      priorDur,
      frames,
      strike,
    );
    const after = meleeFxStrikeWallClockMs(
      nextStart,
      fasterDur,
      frames,
      strike,
    );
    expect(after).toBeCloseTo(before);
    expect(meleeFxPlaybackTimeScale(500, fasterDur)).toBeCloseTo(2);
  });
});

describe("finalizeEnemyMeleeFxTiming", () => {
  it("starts the grunt slash so its strike frame begins on the first active tick", () => {
    const melee = finalizeEnemyMeleeFxTiming(
      "grunt",
      inlineEnemyMeleeCombat({ windupMs: 160, fxDurationMs: 150 }),
    );
    expect(melee.fxStartMs).toBe(83);
    const strike = meleeFxStrikeWallClockMs(
      melee.fxStartMs,
      melee.fxDurationMs!,
      5,
      2,
    );
    // One step (1000/60 ms) early to cancel the scene-clock timer lag.
    expect(strike).toBeCloseTo(160 - 1000 / 60, 0);
  });

  it("anchors each grunt tier to its own windup", () => {
    const t2 = finalizeEnemyMeleeFxTiming(
      "grunt_t2",
      inlineEnemyMeleeCombat({ windupMs: 140, fxDurationMs: 150 }),
    );
    expect(t2.fxStartMs).toBe(63);
  });

  it("does not touch non-grunt kits", () => {
    const melee = inlineEnemyMeleeCombat({ fxStartMs: 99 });
    expect(finalizeEnemyMeleeFxTiming("skirmisher", melee).fxStartMs).toBe(99);
  });
});
