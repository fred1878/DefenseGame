import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveRunSeed, seedFromSearch } from "./runSeed";

afterEach(() => vi.unstubAllGlobals());

describe("seedFromSearch", () => {
  it("reads ?seed= as a whole number", () => {
    expect(seedFromSearch("?seed=42")).toBe(42);
    expect(seedFromSearch("?e2e=1&seed=7")).toBe(7);
    expect(seedFromSearch("?seed=3.9")).toBe(3);
    expect(seedFromSearch("?seed=-8")).toBe(8);
  });

  it("ignores missing or non-numeric seeds", () => {
    expect(seedFromSearch("")).toBeNull();
    expect(seedFromSearch("?seed=")).toBeNull();
    expect(seedFromSearch("?seed=abc")).toBeNull();
    expect(seedFromSearch("?seed=Infinity")).toBeNull();
  });
});

describe("resolveRunSeed", () => {
  it("prefers the URL seed", () => {
    vi.stubGlobal("location", { search: "?seed=12" });
    expect(resolveRunSeed(99)).toBe(12);
  });

  it("falls back to the save's seed, normalised", () => {
    vi.stubGlobal("location", { search: "" });
    expect(resolveRunSeed(99)).toBe(99);
    expect(resolveRunSeed(-4.6)).toBe(5);
  });

  it("works where there is no location", () => {
    vi.stubGlobal("location", undefined);
    expect(resolveRunSeed(5)).toBe(5);
  });
});
