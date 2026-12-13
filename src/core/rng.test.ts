import { afterEach, describe, expect, it, vi } from "vitest";
import {
  gameplayRandom,
  gameplaySeed,
  pickWeighted,
  seedGameplay,
} from "./rng";

afterEach(() => seedGameplay(null));

describe("gameplay stream", () => {
  it("replays the same rolls from the same seed", () => {
    seedGameplay(7);
    const first = [gameplayRandom(), gameplayRandom(), gameplayRandom()];
    seedGameplay(7);
    expect([gameplayRandom(), gameplayRandom(), gameplayRandom()]).toEqual(
      first,
    );
    expect(gameplaySeed()).toBe(7);
  });

  it("uses Math.random until a seed is applied, and again after clearing", () => {
    const spy = vi.spyOn(Math, "random").mockReturnValue(0.25);
    expect(gameplayRandom()).toBe(0.25);
    seedGameplay(3);
    expect(gameplayRandom()).not.toBe(0.25);
    seedGameplay(null);
    expect(gameplaySeed()).toBe(0);
    expect(gameplayRandom()).toBe(0.25);
    spy.mockRestore();
  });
});

describe("pickWeighted", () => {
  const items = [
    { id: "zero", w: 0 },
    { id: "light", w: 1 },
    { id: "heavy", w: 3 },
  ];

  it("skips zero-weight items and returns undefined when none weigh", () => {
    expect(
      pickWeighted(
        () => 0,
        items,
        (i) => i.w,
      )?.id,
    ).toBe("light");
    expect(
      pickWeighted(
        () => 0.5,
        items,
        () => 0,
      ),
    ).toBeUndefined();
  });

  it("falls back to the last positive item when the roll reaches the total", () => {
    // The fallback walks every item, so it must skip the zero-weight ones too.
    expect(
      pickWeighted(
        () => 1,
        items,
        (i) => i.w,
      )?.id,
    ).toBe("heavy");
  });
});
