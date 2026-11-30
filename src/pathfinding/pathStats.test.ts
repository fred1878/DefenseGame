import { beforeEach, describe, expect, it } from "vitest";
import {
  notePathExhausted,
  notePathExpansion,
  notePathFind,
  readPathStats,
  resetPathStats,
} from "./pathStats";

beforeEach(() => resetPathStats());

describe("pathStats", () => {
  it("counts finds, expansions and exhausted searches", () => {
    notePathFind();
    notePathFind();
    notePathExpansion();
    notePathExpansion();
    notePathExpansion();
    notePathExhausted();
    expect(readPathStats()).toEqual({
      finds: 2,
      expansions: 3,
      exhausted: 1,
    });
  });

  it("resets to zero", () => {
    notePathFind();
    resetPathStats();
    expect(readPathStats()).toEqual({ finds: 0, expansions: 0, exhausted: 0 });
  });
});
