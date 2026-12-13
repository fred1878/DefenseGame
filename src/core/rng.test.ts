import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRng,
  gameplayRandom,
  gameplaySeed,
  pickWeighted,
  randInt,
  seedGameplay,
} from "./rng";

afterEach(() => seedGameplay(null));

describe("pickWeighted", () => {
  it("returns the last positive item when the roll lands on the total", () => {
    const items = ["a", "b"] as const;
    const pick = pickWeighted(
      () => 1,
      items,
      () => 1,
    );
    expect(pick).toBe("b");
  });

  it("returns undefined when every weight is zero", () => {
    expect(pickWeighted(createRng(1), ["a"], () => 0)).toBeUndefined();
  });

  it("skips a zero-weight item in the middle of the list", () => {
    const items = [
      { id: "zero", w: 0 },
      { id: "light", w: 1 },
      { id: "heavy", w: 3 },
    ];
    expect(
      pickWeighted(
        () => 0,
        items,
        (i) => i.w,
      )?.id,
    ).toBe("light");
  });
});

describe("randInt", () => {
  it("treats reversed bounds as inclusive endpoints", () => {
    const rng = createRng(4);
    const n = randInt(rng, 5, 2);
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(5);
  });
});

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
