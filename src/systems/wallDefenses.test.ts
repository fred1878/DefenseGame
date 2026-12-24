import { describe, expect, it } from "vitest";
import { normalizeWallDefenses } from "../core/data/normalizeWallDefenses";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  activeWallDefenseTierNames,
  activeWallDefensesAtLevel,
  combinedSlowSpeedMultiplier,
  normalizeWallDefenseChoices,
  wallDefenseChoiceOptions,
  wallDefenseChangesAtLevel,
  wallDefenseTierAt,
  withWallDefenseChoice,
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

describe("wall defense tier choices", () => {
  it("keeps the highest unlocked tier when no choice is set", () => {
    expect(wallDefenseTierAt("wall_sentry", 8, cfg)?.level).toBe(8);
    expect(wallDefenseTierAt("wall_sentry", 8, cfg, {})?.level).toBe(8);
    expect(
      wallDefenseTierAt("wall_sentry", 8, cfg, { wall_sentry: 1 })?.name,
    ).toBe("Twin Sentries");
  });

  it("falls back to the highest unlocked tier for a locked or unknown choice", () => {
    // Tier 8 is still locked at wall level 4.
    expect(
      wallDefenseTierAt("wall_sentry", 4, cfg, { wall_sentry: 8 })?.level,
    ).toBe(4);
    // A level no tier uses falls back too.
    expect(
      wallDefenseTierAt("wall_sentry", 8, cfg, { wall_sentry: 5 })?.level,
    ).toBe(8);
    // A locked defense stays null even with a choice.
    expect(
      wallDefenseTierAt("pitch_spouts", 0, cfg, { pitch_spouts: 2 }),
    ).toBeNull();
  });

  it("uses the chosen tier in the active list, per defense", () => {
    const choices = { wall_sentry: 1, wall_scorpion: 6 };
    const active = activeWallDefensesAtLevel(10, cfg, choices);
    expect(active.find((d) => d.id === "wall_sentry")?.tier.level).toBe(1);
    expect(active.find((d) => d.id === "wall_scorpion")?.tier.level).toBe(6);
    expect(active.find((d) => d.id === "pitch_spouts")?.tier.level).toBe(9);
    expect(active.find((d) => d.id === "ward_stones")?.tier.level).toBe(5);
  });

  it("lists unlocked choice options with Auto and the selected one marked", () => {
    expect(wallDefenseChoiceOptions("wall_sentry", 0, cfg)).toEqual([]);
    expect(wallDefenseChoiceOptions("wall_sentry", 4, cfg)).toEqual([
      { level: null, name: "Auto (newest)", selected: true },
      { level: 1, name: "Twin Sentries", selected: false },
      { level: 4, name: "Hamstring Bolts", selected: false },
    ]);
    expect(
      wallDefenseChoiceOptions("wall_sentry", 10, cfg, { wall_sentry: 1 }),
    ).toEqual([
      { level: null, name: "Auto (newest)", selected: false },
      { level: 1, name: "Twin Sentries", selected: true },
      { level: 4, name: "Hamstring Bolts", selected: false },
      { level: 8, name: "Scatter Bolts", selected: false },
    ]);
    // A legacy pin on the newest tier is the same as Auto.
    expect(
      wallDefenseChoiceOptions("wall_sentry", 10, cfg, { wall_sentry: 8 })[0]
        ?.selected,
    ).toBe(true);
  });

  it("names the active tiers of the multi-tier defenses", () => {
    expect(activeWallDefenseTierNames(0, cfg)).toBe("");
    expect(activeWallDefenseTierNames(undefined, cfg)).toBe("");
    expect(activeWallDefenseTierNames(1, cfg)).toBe("Twin Sentries");
    expect(activeWallDefenseTierNames(10, cfg)).toBe(
      "Scatter Bolts · Boiling Pitch · Shatter Bolt",
    );
    expect(
      activeWallDefenseTierNames(10, cfg, {
        wall_sentry: 1,
        wall_scorpion: 6,
      }),
    ).toBe("Twin Sentries · Boiling Pitch · Stake Bolt");
  });

  it("normalizes choices: known multi-tier ids and unlocked tier levels only", () => {
    expect(
      normalizeWallDefenseChoices(
        {
          wall_sentry: 1,
          pitch_spouts: 5,
          wall_scorpion: 10,
          ward_stones: 5,
          beacon_flare: 10,
          nope: 3,
        },
        6,
        cfg,
      ),
    ).toEqual({ wall_sentry: 1, pitch_spouts: 5 });
    // A tier above the wall level is dropped, as are junk values.
    expect(
      normalizeWallDefenseChoices(
        { wall_sentry: 1.5, pitch_spouts: "5", wall_scorpion: 10 },
        6,
        cfg,
      ),
    ).toBeUndefined();
    expect(
      normalizeWallDefenseChoices({ wall_sentry: 2 }, 8, cfg),
    ).toBeUndefined();
    expect(normalizeWallDefenseChoices([], 8, cfg)).toBeUndefined();
    expect(normalizeWallDefenseChoices("x", 8, cfg)).toBeUndefined();
    expect(normalizeWallDefenseChoices(null, 8, cfg)).toBeUndefined();
    expect(normalizeWallDefenseChoices({}, 8, cfg)).toBeUndefined();
  });

  it("pins an unlocked tier and keeps the other defenses' choices", () => {
    const base = { pitch_spouts: 5 };
    expect(withWallDefenseChoice(base, "wall_sentry", 1, 10, cfg)).toEqual({
      pitch_spouts: 5,
      wall_sentry: 1,
    });
    expect(withWallDefenseChoice(undefined, "wall_sentry", 4, 10, cfg)).toEqual(
      { wall_sentry: 4 },
    );
  });

  it("clears the pin for Auto or the newest unlocked tier", () => {
    const both = { wall_sentry: 1, pitch_spouts: 5 };
    expect(withWallDefenseChoice(both, "wall_sentry", null, 10, cfg)).toEqual({
      pitch_spouts: 5,
    });
    expect(withWallDefenseChoice(both, "wall_sentry", 8, 10, cfg)).toEqual({
      pitch_spouts: 5,
    });
    // The only pin cleared returns undefined, so the save drops the map.
    expect(
      withWallDefenseChoice({ wall_sentry: 1 }, "wall_sentry", null, 10, cfg),
    ).toBeUndefined();
    expect(
      withWallDefenseChoice(undefined, "wall_sentry", null, 10, cfg),
    ).toBeUndefined();
  });

  it("leaves the choices unchanged for one-tier defenses, locked tiers and the active tier", () => {
    const choices = { wall_sentry: 1 };
    // One-tier defense.
    expect(withWallDefenseChoice(choices, "ward_stones", 5, 10, cfg)).toBe(
      choices,
    );
    // A level no tier uses.
    expect(withWallDefenseChoice(choices, "wall_sentry", 5, 10, cfg)).toBe(
      choices,
    );
    // A tier still locked at this wall level.
    expect(withWallDefenseChoice(choices, "wall_sentry", 8, 4, cfg)).toBe(
      choices,
    );
    // A locked defense has no unlocked tier to pick.
    expect(withWallDefenseChoice(choices, "wall_sentry", 1, 0, cfg)).toBe(
      choices,
    );
    // Picking the pinned tier again.
    expect(withWallDefenseChoice(choices, "wall_sentry", 1, 10, cfg)).toBe(
      choices,
    );
    // Picking the newest unlocked tier when it is already active.
    expect(
      withWallDefenseChoice(undefined, "wall_sentry", 8, 10, cfg),
    ).toBeUndefined();
  });
});
