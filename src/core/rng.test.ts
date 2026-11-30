import { afterEach, describe, expect, it, vi } from "vitest";
import { gameplayRandom, gameplaySeed, seedGameplay } from "./rng";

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
