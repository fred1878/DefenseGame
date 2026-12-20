import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeWallDefenses } from "./normalizeWallDefenses";

const raw = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "public/data/wall_defenses.json"),
    "utf8",
  ),
) as Record<string, unknown>;

function withTier(
  id: string,
  index: number,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const copy = structuredClone(raw);
  const def = copy[id] as { tiers: Record<string, unknown>[] };
  def.tiers[index] = { ...def.tiers[index], ...patch };
  return copy;
}

describe("normalizeWallDefenses", () => {
  it("loads all 8 defenses and their tiers", () => {
    const cfg = normalizeWallDefenses(raw);
    expect(Object.keys(cfg).sort()).toEqual([
      "beacon_flare",
      "pitch_spouts",
      "rallying_cry",
      "scorched_ground",
      "wall_scorpion",
      "wall_sentry",
      "ward_stones",
      "witchfire_braziers",
    ]);
    expect(cfg.wall_sentry.count).toBe(2);
    expect(cfg.wall_sentry.tiers.map((t) => t.level)).toEqual([1, 4, 8]);
    expect(cfg.wall_scorpion.tiers.map((t) => t.level)).toEqual([3, 6, 10]);
    expect(cfg.scorched_ground.tiers[0]!.values).toEqual({
      rows: 4,
      slowPct: 20,
    });
  });

  it("rejects unknown defenses and missing defenses", () => {
    expect(() => normalizeWallDefenses({ ...raw, nope: {} })).toThrow(
      /Unknown wall defense/,
    );
    const missing = { ...raw };
    delete missing.wall_sentry;
    expect(() => normalizeWallDefenses(missing)).toThrow(/wall_sentry/);
  });

  it("rejects missing, negative, whole-number and percent errors", () => {
    expect(() =>
      normalizeWallDefenses(withTier("wall_sentry", 0, { damage: "5" })),
    ).toThrow(/Missing or invalid number/);
    expect(() =>
      normalizeWallDefenses(withTier("wall_sentry", 0, { damage: -1 })),
    ).toThrow(/>= 0/);
    expect(() =>
      normalizeWallDefenses(withTier("pitch_spouts", 0, { slowPct: 120 })),
    ).toThrow(/percent 0..100/);
    expect(() =>
      normalizeWallDefenses(withTier("wall_scorpion", 0, { pierce: 1.5 })),
    ).toThrow(/whole number/i);
    const unknown = withTier("wall_sentry", 0, { bogus: 1 });
    expect(() => normalizeWallDefenses(unknown)).toThrow(/Unknown field/);
  });

  it("rejects a tier that omits one of its numbers", () => {
    const missing = structuredClone(raw);
    const def = missing.wall_sentry as { tiers: Record<string, unknown>[] };
    delete def.tiers[0]!.damage;
    expect(() => normalizeWallDefenses(missing)).toThrow(
      /Missing number at wall_defenses\.wall_sentry\.tiers\[0\]\.damage/,
    );
  });

  it("defaults count to 1 when a defense omits it", () => {
    const noCount = structuredClone(raw);
    delete (noCount.ward_stones as Record<string, unknown>).count;
    expect(normalizeWallDefenses(noCount).ward_stones.count).toBe(1);
  });

  it("rejects empty tiers and non-increasing levels", () => {
    const empty = structuredClone(raw);
    (empty.wall_sentry as { tiers: unknown[] }).tiers = [];
    expect(() => normalizeWallDefenses(empty)).toThrow(/at least 1 tier/);
    expect(() =>
      normalizeWallDefenses(withTier("wall_sentry", 1, { level: 1 })),
    ).toThrow(/strictly increasing/);
    expect(() =>
      normalizeWallDefenses(withTier("wall_sentry", 0, { level: 0 })),
    ).toThrow(/whole number >= 1/);
  });
});
