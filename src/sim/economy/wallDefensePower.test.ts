import { describe, expect, it } from "vitest";
import { defaultRawData, loadSimData, type NightDifficulty } from "./simData";
import {
  DEFAULT_WALL_DEFENSE_MODEL,
  NO_WALL_DEFENSE_POWER,
  wallDefensePower,
  type WallDefenseModel,
} from "./wallDefensePower";
import type { WallDefensesConfig } from "../../wallDefenses/wallDefenseTypes";

const data = loadSimData(defaultRawData());
const cfg = data.wallDefenses;
const night: NightDifficulty = data.nights.find((n) => n.night === 10) ?? {
  night: 10,
  rewardGold: 100,
  enemyCount: 30,
  totalHp: 3000,
  totalDamage: 300,
  totalWallDamage: 150,
  spawnSpanSec: 60,
};
// Late nights have HP pools large enough that every tier shows below the cap.
const lateNight: NightDifficulty = data.nights.at(-1) ?? night;

describe("wallDefensePower", () => {
  it("is zero with no unlocked wall defenses", () => {
    expect(wallDefensePower(cfg, 0, night, 500)).toEqual(NO_WALL_DEFENSE_POWER);
  });

  it("is zero for a night with no enemies or for a locked config", () => {
    const empty = { ...night, enemyCount: 0 };
    expect(wallDefensePower(cfg, 10, empty, 500)).toEqual(
      NO_WALL_DEFENSE_POWER,
    );
    const noTiers = {
      ...cfg,
      wall_sentry: { ...cfg.wall_sentry, tiers: [] },
    } as WallDefensesConfig;
    expect(wallDefensePower(noTiers, 10, lateNight, 500).damage).toBeLessThan(
      wallDefensePower(cfg, 10, lateNight, 500).damage,
    );
  });

  it("grows with the wall level and every tier adds power", () => {
    const at = (level: number) => wallDefensePower(cfg, level, lateNight, 600);
    const levels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (let i = 1; i < levels.length; i++) {
      expect(at(levels[i]!).damage).toBeGreaterThan(at(levels[i - 1]!).damage);
    }
    // Beacon Flare (L10) adds effective wall HP; control is capped.
    expect(at(10).wallHp).toBeCloseTo(600 * 0.25 * 0.5);
    expect(at(9).wallHp).toBe(0);
    for (const level of levels) {
      expect(at(level).control).toBeGreaterThanOrEqual(0);
      expect(at(level).control).toBeLessThanOrEqual(1);
      expect(at(level).wallDamageCut).toBeLessThanOrEqual(
        DEFAULT_WALL_DEFENSE_MODEL.controlMaxCut,
      );
    }
  });

  it("caps kill damage at maxKillShare of the night's HP", () => {
    const tiny = { ...night, totalHp: 10 };
    const p = wallDefensePower(cfg, 10, tiny, 500);
    expect(p.damage).toBeCloseTo(10 * DEFAULT_WALL_DEFENSE_MODEL.maxKillShare);
    expect(p.rawDamage).toBeGreaterThan(p.damage);
    // A late night is below the cap, so raw and capped damage agree.
    const late = wallDefensePower(cfg, 10, lateNight, 600);
    expect(late.rawDamage).toBeCloseTo(late.damage);
  });

  it("prices elite knockback and terrain slow from the night", () => {
    const plain = wallDefensePower(cfg, 6, night, 500);
    const elites = wallDefensePower(
      cfg,
      6,
      { ...night, eliteHpShare: 0.5 },
      500,
    );
    // Boss knockback is weaker, so an elite night is controlled less.
    expect(elites.control).toBeLessThan(plain.control);
    const slow: WallDefenseModel = {
      ...DEFAULT_WALL_DEFENSE_MODEL,
      controlMaxCut: 1,
      controlWallCut: 1,
    };
    const withSlow = wallDefensePower(cfg, 8, night, 500, slow);
    const noScorch = wallDefensePower(cfg, 8, night, 500, {
      ...slow,
      scorchedShare: 0,
    });
    expect(withSlow.control).toBeGreaterThan(noScorch.control);
    expect(withSlow.wallDamageCut).toBeCloseTo(withSlow.control);
  });

  it("rally speeds up cooldown defenses by its window", () => {
    const atSix = wallDefensePower(cfg, 6, lateNight, 600);
    // No other tier lands at L7: with a zero-length window its damage is the
    // same as L6, and the default window makes it higher.
    const closedWindow = wallDefensePower(cfg, 7, lateNight, 600, {
      ...DEFAULT_WALL_DEFENSE_MODEL,
      rallyUptime: 0,
    });
    expect(closedWindow.damage).toBeCloseTo(atSix.damage);
    expect(wallDefensePower(cfg, 7, lateNight, 600).damage).toBeGreaterThan(
      closedWindow.damage,
    );
  });

  it("honours a chosen lower tier (save.wallDefenseChoices)", () => {
    const chosen = wallDefensePower(cfg, 8, lateNight, 600, undefined, {
      wall_sentry: 1,
      wall_scorpion: 3,
    });
    expect(chosen.damage).toBeLessThan(
      wallDefensePower(cfg, 8, lateNight, 600).damage,
    );
    expect(chosen.damage).toBeGreaterThan(0);
  });

  it("treats missing tier keys as zero and counts burn ticks", () => {
    const sparse = {
      ...cfg,
      wall_sentry: {
        ...cfg.wall_sentry,
        tiers: [{ level: 1, name: "Sparse", values: {} }],
      },
      pitch_spouts: {
        ...cfg.pitch_spouts,
        tiers: [
          {
            level: 2,
            name: "Burn",
            values: {
              damage: 1,
              cooldownMs: 1000,
              burnTickDamage: 2,
              burnMs: 1000,
              burnIntervalMs: 500,
            },
          },
        ],
      },
    } as unknown as WallDefensesConfig;
    const p = wallDefensePower(sparse, 2, night, 500);
    expect(p.damage).toBeGreaterThan(0);
    expect(p.control).toBe(0);
  });

  it("clamps a negative or non-finite wall HP save to zero wall HP", () => {
    const p = wallDefensePower(cfg, 10, night, -100);
    expect(p.wallHp).toBe(0);
    expect(p.damage).toBeGreaterThan(0);
  });
});
