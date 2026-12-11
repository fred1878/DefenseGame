import { describe, expect, it } from "vitest";
import { ConfigLoadError } from "./configValidation";
import { parseOnHitPlayerDebuffs } from "./normalizeEnemyOnHitPlayer";

describe("parseOnHitPlayerDebuffs", () => {
  it("parses a mixed debuff list", () => {
    const out = parseOnHitPlayerDebuffs(
      [
        { kind: "grievous", ms: 1000, healReceivedPct: 40 },
        { kind: "chilled", ms: 800, slowPct: 25 },
        { kind: "dazed", ms: 700, slowPct: 30 },
        { kind: "weakened", ms: 600, damageDealtPct: 20 },
        { kind: "silence", ms: 500 },
      ],
      "test",
    );
    expect(out).toEqual([
      { kind: "grievous", ms: 1000, healReceivedPct: 40 },
      { kind: "chilled", ms: 800, slowPct: 25 },
      { kind: "dazed", ms: 700, slowPct: 30 },
      { kind: "weakened", ms: 600, damageDealtPct: 20 },
      { kind: "silence", ms: 500 },
    ]);
  });

  it("returns undefined for missing or empty lists", () => {
    expect(parseOnHitPlayerDebuffs(undefined, "test")).toBeUndefined();
    expect(parseOnHitPlayerDebuffs([], "test")).toBeUndefined();
  });

  it("rejects invalid shapes", () => {
    expect(() => parseOnHitPlayerDebuffs({}, "test")).toThrow(ConfigLoadError);
    expect(() =>
      parseOnHitPlayerDebuffs([{ kind: "unknown", ms: 1 }], "test"),
    ).toThrow(ConfigLoadError);
  });
});
