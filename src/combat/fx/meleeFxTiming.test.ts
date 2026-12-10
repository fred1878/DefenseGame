import { describe, expect, it } from "vitest";
import {
  finalizeEnemyMeleeFxTiming,
  gruntSlashHitDelayMs,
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
  it("realigns grunt fxStart when fxDuration is retimed", () => {
    const melee = finalizeEnemyMeleeFxTiming(
      "grunt",
      inlineEnemyMeleeCombat({ fxDurationMs: 300 }),
    );
    const strikeWallAfter = meleeFxStrikeWallClockMs(
      melee.fxStartMs,
      melee.fxDurationMs!,
      5,
      2,
    );
    const strikeWallBefore = meleeFxStrikeWallClockMs(160, 417, 5, 2);
    expect(strikeWallAfter).toBeCloseTo(strikeWallBefore, 0);
    expect(melee.fxStartMs).toBeGreaterThan(160);
  });

  it("does not touch non-grunt kits", () => {
    const melee = inlineEnemyMeleeCombat({ fxStartMs: 99 });
    expect(finalizeEnemyMeleeFxTiming("skirmisher", melee).fxStartMs).toBe(99);
  });
});

describe("gruntSlashHitDelayMs", () => {
  it("is the gap from the first active tick to the slash's strike frame", () => {
    // Strike frame 2 of 5 at 300 ms from fx start 160 -> 280 ms; windup ends at 160.
    expect(
      gruntSlashHitDelayMs({
        windupMs: 160,
        fxStartMs: 160,
        fxDurationMs: 300,
      }),
    ).toBe(120);
  });

  it("never goes negative and is 0 without an fx duration", () => {
    expect(
      gruntSlashHitDelayMs({ windupMs: 900, fxStartMs: 0, fxDurationMs: 100 }),
    ).toBe(0);
    expect(
      gruntSlashHitDelayMs({
        windupMs: 160,
        fxStartMs: 160,
        fxDurationMs: undefined,
      }),
    ).toBe(0);
  });
});
