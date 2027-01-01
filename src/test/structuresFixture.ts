/**
 * Inline `structures.json` for the structure tests. Nothing here reads
 * `public/data`: the numbers belong to the tests, so a designer tuning the
 * shipped structures (wear, HP, prices, build rows) cannot break them.
 *
 * - `structuresFixtureRaw(overrides)`: the raw JSON shape, deep-merged with
 *   `overrides` (objects merge, arrays and scalars replace).
 * - `structuresFixture(overrides)`: the same, normalized (validated).
 * - `useStructuresFixture(overrides)`: installs it as the live structures
 *   config around every test in the calling file and restores the previous one
 *   afterwards, for code that reads `getStructuresConfig()` internally.
 *
 * A test about one knob sets that knob explicitly
 * (`structuresFixture({ structureWinWearPct: 10 })`) instead of assuming the
 * shipped value; a test that only needs "some valid config" takes the default.
 */
import { afterEach, beforeEach } from "vitest";
import { normalizeStructures } from "../core/data/normalizeStructures";
import {
  getStructuresConfig,
  setStructuresConfig,
} from "../structures/structuresConfig";
import type { StructuresConfig } from "../structures/structureTypes";

export type StructuresOverrides = Record<string, unknown>;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function deepMerge(
  base: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    const cur = out[k];
    out[k] = isPlainObject(cur) && isPlainObject(v) ? deepMerge(cur, v) : v;
  }
  return out;
}

/** Fixture defaults: round numbers, wear ON (10%). */
function baseRaw(): Record<string, unknown> {
  return {
    buildRowMin: 2,
    buildRowMax: 17,
    buildRowMinYard3: 1,
    buildRowMaxYard3: 18,
    heroClearingColMin: 3,
    heroClearingColMax: 5,
    heroClearingRowMin: 10,
    heroClearingRowMax: 11,
    refundPct: 70,
    ruinRebuildPct: 50,
    repairHpPct: 50,
    repairChargePct: 30,
    structureWinWearPct: 10,
    wearVisuals: {
      scuffedBelowPct: 80,
      crackedBelowPct: 55,
      crumblingBelowPct: 30,
    },
    yardUnlockNight: 3,
    maxStructuresByYardLevel: [8, 14, 20],
    tierByYardLevel: [1, 2, 3],
    maxSavedLayouts: 8,
    layoutNameMaxLen: 24,
    sandboxMaxStructures: 20,
    turretBoltSpeedWu: 420,
    breach: {
      defaultDetourCells: 30,
      detourScale: 1,
      hysteresis: 0.75,
      committedDiscount: 0.5,
      maxDetourCells: 200,
      structureDmgMul: 2,
      stallBreachMs: 1500,
      sapperTurretPathMarginCells: 4,
    },
    types: {
      palisade: {
        label: "Palisade",
        w: 1,
        h: 1,
        solid: true,
        yardLevel: 1,
        maxPerLayout: 0,
        levels: [{ hp: 120, cost: 8 }],
      },
      wall: {
        label: "Wall",
        w: 1,
        h: 1,
        solid: true,
        yardLevel: 2,
        maxPerLayout: 0,
        levels: [
          { hp: 220, cost: 13 },
          { hp: 360, cost: 33 },
        ],
      },
      spike_trap: {
        label: "Spike Trap",
        w: 1,
        h: 1,
        solid: false,
        yardLevel: 1,
        maxPerLayout: 0,
        levels: [
          { hp: 0, cost: 10, damage: 20, cooldownMs: 700, charges: 12 },
          { hp: 0, cost: 15, damage: 32, cooldownMs: 700, charges: 16 },
          { hp: 0, cost: 23, damage: 48, cooldownMs: 700, charges: 20 },
        ],
      },
      tar_pit: {
        label: "Tar Pit",
        w: 1,
        h: 1,
        solid: false,
        yardLevel: 2,
        maxPerLayout: 0,
        levels: [
          {
            hp: 0,
            cost: 13,
            slowPct: 45,
            slowMs: 1500,
            cooldownMs: 500,
            charges: 60,
          },
          {
            hp: 0,
            cost: 18,
            slowPct: 55,
            slowMs: 1500,
            cooldownMs: 500,
            charges: 90,
          },
          {
            hp: 0,
            cost: 25,
            slowPct: 65,
            slowMs: 1500,
            cooldownMs: 500,
            charges: 120,
          },
        ],
      },
      powder_keg: {
        label: "Powder Keg",
        w: 1,
        h: 1,
        solid: true,
        yardLevel: 2,
        maxPerLayout: 4,
        heroDetonateMul: 1.5,
        rebuyPct: 50,
        wearMaterial: "barrel",
        levels: [
          {
            hp: 40,
            cost: 18,
            damage: 90,
            radiusWu: 80,
            triggerWu: 40,
            charges: 1,
          },
          {
            hp: 60,
            cost: 23,
            damage: 140,
            radiusWu: 80,
            triggerWu: 40,
            charges: 1,
          },
          {
            hp: 80,
            cost: 33,
            damage: 200,
            radiusWu: 80,
            triggerWu: 40,
            charges: 1,
          },
        ],
      },
      arrow_turret: {
        label: "Arrow Turret",
        w: 1,
        h: 1,
        solid: true,
        yardLevel: 1,
        maxPerLayout: 0,
        levels: [
          { hp: 90, cost: 23, damage: 8, cooldownMs: 700, rangeWu: 260 },
          { hp: 140, cost: 30, damage: 11, cooldownMs: 700, rangeWu: 260 },
          { hp: 200, cost: 45, damage: 15, cooldownMs: 700, rangeWu: 260 },
        ],
      },
      ballista: {
        label: "Ballista",
        w: 2,
        h: 2,
        solid: true,
        yardLevel: 2,
        maxPerLayout: 0,
        levels: [
          {
            hp: 160,
            cost: 55,
            damage: 45,
            cooldownMs: 2200,
            rangeWu: 420,
            minRangeWu: 100,
            pierce: 3,
          },
          {
            hp: 240,
            cost: 60,
            yardLevel: 3,
            damage: 65,
            cooldownMs: 2200,
            rangeWu: 420,
            minRangeWu: 100,
            pierce: 3,
          },
        ],
      },
      catapult: {
        label: "Catapult",
        w: 2,
        h: 2,
        solid: true,
        yardLevel: 2,
        maxPerLayout: 0,
        levels: [
          {
            hp: 240,
            cost: 60,
            damage: 55,
            cooldownMs: 2400,
            rangeWu: 420,
            minRangeWu: 100,
            radiusWu: 55,
          },
          {
            hp: 340,
            cost: 80,
            yardLevel: 3,
            damage: 75,
            cooldownMs: 2400,
            rangeWu: 440,
            minRangeWu: 100,
            radiusWu: 70,
          },
        ],
      },
    },
  };
}

/**
 * Level-1 palisade max HP of the config in use (the live one unless a config
 * is passed). For scene tests that boot the real game from `public/data`:
 * they cannot inject a fixture, so they build their saves from whatever the
 * shipped value is instead of a literal.
 */
export function palisadeMaxHp(
  cfg: StructuresConfig = getStructuresConfig(),
): number {
  return cfg.types.palisade.levels[0]!.hp;
}

export function structuresFixtureRaw(
  overrides: StructuresOverrides = {},
): Record<string, unknown> {
  return deepMerge(baseRaw(), overrides);
}

export function structuresFixture(
  overrides: StructuresOverrides = {},
): StructuresConfig {
  return normalizeStructures(structuresFixtureRaw(overrides));
}

/** Install the fixture as the live structures config for each test in the file. */
export function useStructuresFixture(
  overrides: StructuresOverrides = {},
): void {
  let previous: StructuresConfig | null = null;
  beforeEach(() => {
    previous = getStructuresConfig();
    setStructuresConfig(structuresFixture(overrides));
  });
  afterEach(() => {
    if (previous) setStructuresConfig(previous);
  });
}
