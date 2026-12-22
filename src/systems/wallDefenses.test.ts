import { describe, expect, it } from "vitest";
import { normalizeWallDefenses } from "../core/data/normalizeWallDefenses";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  activeWallDefensesAtLevel,
  combinedSlowSpeedMultiplier,
  wallDefenseChangesAtLevel,
  wallDefenseTierAt,
} from "./wallDefenses";
import type { WallDefensesConfig } from "../wallDefenses/wallDefenseTypes";

const cfg = normalizeWallDefenses(
  JSON.parse(
    readFileSync(
      path.join(process.cwd(), "public/data/wall_defenses.json"),
      "utf8",
    ),
  ),
) as WallDefensesConfig;

describe("wall defense ladder", () => {
  it("unlocks the first defense at wall L1 and upgrades it later", () => {
    expect(activeWallDefensesAtLevel(0, cfg)).toEqual([]);
    expect(wallDefenseTierAt("wall_sentry", 0, cfg)).toBeNull();
    expect(wallDefenseTierAt("wall_sentry", 1, cfg)?.name).toBe(
      "Twin Sentries",
    );
    expect(wallDefenseTierAt("wall_sentry", 4, cfg)?.name).toBe(
      "Hamstring Bolts",
    );
    expect(wallDefenseTierAt("wall_sentry", 8, cfg)?.name).toBe(
      "Scatter Bolts",
    );
  });

  it("lists every change at one wall level, including shared levels", () => {
    expect(
      wallDefenseChangesAtLevel(1, cfg).map((c) => [c.id, c.unlocked]),
    ).toEqual([["wall_sentry", true]]);
    const l5 = wallDefenseChangesAtLevel(5, cfg);
    expect(l5.map((c) => [c.id, c.unlocked])).toEqual([
      ["pitch_spouts", false],
      ["ward_stones", true],
    ]);
    expect(l5[0]!.previous?.name).toBe("Pitch Spouts");
    expect(l5[0]!.tier.name).toBe("Burning Spray");
    expect(l5[1]!.previous).toBeNull();
    const l8 = wallDefenseChangesAtLevel(8, cfg);
    expect(l8.map((c) => [c.id, c.unlocked])).toEqual([
      ["wall_sentry", false],
      ["scorched_ground", true],
    ]);
  });

  it("returns no changes at levels without one (L0, past max)", () => {
    expect(wallDefenseChangesAtLevel(0, cfg)).toEqual([]);
    expect(wallDefenseChangesAtLevel(11, cfg)).toEqual([]);
  });

  it("has all 8 active at max wall level", () => {
    const all = activeWallDefensesAtLevel(10, cfg);
    expect(all.map((d) => d.id)).toEqual([
      "wall_sentry",
      "pitch_spouts",
      "wall_scorpion",
      "ward_stones",
      "witchfire_braziers",
      "rallying_cry",
      "scorched_ground",
      "beacon_flare",
    ]);
    expect(all.find((d) => d.id === "wall_scorpion")?.tier.name).toBe(
      "Shatter Bolt",
    );
  });
});

describe("wall defense helpers", () => {
  it("stacks terrain slow additively with status slow and floors it", () => {
    expect(combinedSlowSpeedMultiplier(1, 20, 0.1)).toBeCloseTo(0.8);
    expect(combinedSlowSpeedMultiplier(0.6, 20, 0.1)).toBeCloseTo(0.4);
    expect(combinedSlowSpeedMultiplier(0.4, 90, 0.1)).toBeCloseTo(0.1);
    expect(combinedSlowSpeedMultiplier(0.6, 0, 0.1)).toBeCloseTo(0.6);
  });
});
