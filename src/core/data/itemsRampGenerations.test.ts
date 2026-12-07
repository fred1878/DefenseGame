import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRng } from "../../core/rng";
import type {
  AffixDef,
  AffixRamp,
  GearCatalog,
  ItemInstance,
} from "../../gear/gearTypes";
import { rollItem } from "../../gear/itemGen";
import { resolveItem } from "../../gear/itemStats";
import { normalizeItems } from "./normalizeItems";

/**
 * Structural checks on the four ramp affixes and their eight generation rows
 * in `public/data/items.json`. These assert the generator contract (windows,
 * ladders, names, ramp bands), never the balance numbers.
 */
const raw = JSON.parse(
  readFileSync(path.join(process.cwd(), "public/data/items.json"), "utf8"),
) as Record<string, unknown>;
const catalog: GearCatalog = normalizeItems(raw);

const START: Record<string, number> = {
  of_haste: 1,
  of_mastery: 2,
  of_quickening: 2,
  of_reprisal: 3,
};

const RAMPS = {
  of_haste: {
    stat: "attackSpeedPct",
    source: "consecutiveHit",
    perStack: [2, 3],
    maxStacks: [
      [4, 6],
      [6, 8],
    ],
    decayMs: [
      [1500, 2000],
      [1200, 1600],
    ],
  },
  of_mastery: {
    stat: "spellDamagePct",
    source: "skillUsed",
    perStack: [3, 4],
    maxStacks: [
      [3, 5],
      [5, 7],
    ],
    decayMs: [
      [6000, 7000],
      [7000, 8000],
    ],
  },
  of_quickening: {
    stat: "spellCooldownPct",
    source: "skillUsed",
    perStack: [2, 3],
    maxStacks: [
      [4, 6],
      [6, 8],
    ],
    decayMs: [
      [4000, 4500],
      [4500, 5000],
    ],
  },
  of_reprisal: {
    stat: "damagePct",
    source: "hitTaken",
    perStack: [4, 6],
    maxStacks: [
      [3, 4],
      [5, 6],
    ],
    decayMs: [
      [4000, 4500],
      [4500, 5000],
    ],
  },
} as const;

const LAST_LEVEL = 23;

function startOf(base: string): number {
  const start = START[base];
  if (start === undefined) throw new Error(`missing start for ${base}`);
  return start;
}

function rows(base: string): string[] {
  return [base, `${base}_gen2`, `${base}_gen3`];
}

function affix(id: string): AffixDef {
  const def = catalog.affixes[id];
  expect(def, `missing affix ${id}`).toBeDefined();
  return def!;
}

function rampOf(def: AffixDef): AffixRamp | undefined {
  const effect = def.effect;
  if (!("ramp" in effect)) return undefined;
  return effect.ramp;
}

function tierAt(def: AffixDef, itemLevel: number) {
  let best: AffixDef["tiers"][number] | undefined;
  for (const tier of def.tiers) {
    if (tier.minItemLevel > itemLevel) continue;
    if (!best || tier.minItemLevel > best.minItemLevel) best = tier;
  }
  return best;
}

describe("ramp affix generations", () => {
  it("ships one flat row and eight ramp rows", () => {
    for (const base of Object.keys(RAMPS)) {
      for (const id of rows(base))
        expect(catalog.affixes[id], id).toBeDefined();
    }
    expect(Object.keys(RAMPS).flatMap(rows)).toHaveLength(12);
    expect(
      Object.keys(RAMPS).flatMap((base) => rows(base).slice(1)),
    ).toHaveLength(8);
  });

  it("spaces three tiers on a nine-level generation window", () => {
    for (const base of Object.keys(RAMPS)) {
      rows(base).forEach((id, gen) => {
        const start = startOf(base) + gen * 9;
        const def = affix(id);
        expect(def.tiers).toHaveLength(3);
        expect(def.tiers.map((tier) => tier.minItemLevel)).toEqual([
          start,
          start + 3,
          start + 6,
        ]);
        expect(def.maxItemLevel).toBe(start + 9);
      });
    }
  });

  it("names nine distinct tiers and labels each row with its first tier", () => {
    for (const base of Object.keys(RAMPS)) {
      const names = rows(base).flatMap((id) =>
        affix(id).tierBands!.map((band) => band.name),
      );
      expect(names, base).toHaveLength(9);
      expect(new Set(names).size, `${base} repeats a name`).toBe(9);
      for (const id of rows(base)) {
        const def = affix(id);
        expect(def.tierBands!.map((band) => band.from)).toEqual([1, 2, 3]);
        expect(def.label).toBe(def.tierBands![0]!.name);
      }
    }
  });

  it("keeps generation one flat and adds the sourced ramp from gen two", () => {
    for (const [base, cfg] of Object.entries(RAMPS)) {
      const baseDef = affix(base);
      expect(baseDef.effect).toMatchObject({ stat: cfg.stat });
      expect(rampOf(baseDef)).toBeUndefined();

      rows(base)
        .slice(1)
        .forEach((id, gen) => {
          const def = affix(id);
          expect(def.effect).toMatchObject({ stat: cfg.stat });
          const ramp = rampOf(def);
          expect(ramp, id).toBeDefined();
          expect(ramp!.source).toBe(cfg.source);
          expect(ramp!.perStack).toEqual({
            min: cfg.perStack[0],
            max: cfg.perStack[1],
          });
          expect(ramp!.maxStacks).toEqual({
            min: cfg.maxStacks[gen]![0],
            max: cfg.maxStacks[gen]![1],
          });
          expect(ramp!.decayMs).toEqual({
            min: cfg.decayMs[gen]![0],
            max: cfg.decayMs[gen]![1],
          });
        });
    }
  });

  it("keeps identity, pools and spell allowlists across the rows", () => {
    for (const base of Object.keys(RAMPS)) {
      const baseDef = affix(base);
      for (const id of rows(base)) {
        const def = affix(id);
        expect(def.position).toBe("suffix");
        expect(def.types).toEqual(baseDef.types);
        expect(def.weight).toBe(baseDef.weight);
        expect(def.pool).toBe("stat");
        expect(def.trigger).toBe("hit");
        if (base === "of_mastery") {
          expect(def.effect).toMatchObject({
            spells: (baseDef.effect as { spells: string[] }).spells,
          });
        }
        if (base === "of_quickening") {
          expect(def.effect).toMatchObject({
            schools: (baseDef.effect as { schools: string[] }).schools,
          });
        }
      }
    }
  });

  it("has exactly one live generation row per affix, slot and item level", () => {
    for (const base of Object.keys(RAMPS)) {
      for (const type of affix(base).types) {
        for (let ilvl = startOf(base); ilvl <= LAST_LEVEL; ilvl++) {
          const live = rows(base).filter((id) => {
            const def = affix(id);
            return (
              def.types.includes(type) &&
              tierAt(def, ilvl) !== undefined &&
              (def.maxItemLevel === undefined || ilvl < def.maxItemLevel)
            );
          });
          expect(live, `${base} on ${type} at ilvl ${ilvl}`).toHaveLength(1);
        }
      }
    }
  });

  it("climbs in value within a row and across generation rows", () => {
    for (const base of Object.keys(RAMPS)) {
      let previousMin = -Infinity;
      for (const id of rows(base)) {
        const tiers = affix(id).tiers;
        for (let i = 1; i < tiers.length; i++) {
          expect(tiers[i]!.min).toBeGreaterThanOrEqual(tiers[i - 1]!.min);
          expect(tiers[i]!.max).toBeGreaterThanOrEqual(tiers[i - 1]!.max);
        }
        expect(tiers[0]!.min).toBeGreaterThan(previousMin);
        previousMin = tiers[0]!.min;
      }
    }
  });

  it("actually rolls a persisted ramp onto a dropped ring", () => {
    const rampIds = new Set(
      Object.keys(RAMPS).flatMap((base) => rows(base).slice(1)),
    );
    const rng = createRng(20261204);
    let rolled: ItemInstance | undefined;
    for (let i = 0; i < 4000 && !rolled; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: 10 + (i % (LAST_LEVEL - 9)),
        rarity: "magic",
        types: ["ring"],
      });
      if (item?.affixes.some((entry) => rampIds.has(entry.id))) {
        rolled = { ...item, uid: 1 };
      }
    }
    expect(rolled, "no ramp affix rolled").toBeDefined();

    const resolved = resolveItem(catalog, rolled!)!;
    expect(resolved.ramps).toHaveLength(1);
    const ramp = resolved.ramps[0]!;
    // The per-stack bonus is a stat, so it rolls to 2 decimals like an affix
    // value; stack caps and ms windows stay whole.
    expect(Math.round(ramp.perStack * 100) / 100).toBe(ramp.perStack);
    expect(Number.isInteger(ramp.maxStacks)).toBe(true);
    expect(Number.isInteger(ramp.decayMs)).toBe(true);
    expect(ramp.perStack).toBeGreaterThan(0);
    expect(ramp.maxStacks).toBeGreaterThan(0);
    expect(ramp.decayMs).toBeGreaterThan(0);
  });
});
