import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { AffixDef, GearCatalog, ItemInstance } from "../../gear/gearTypes";
import { createRng } from "../../core/rng";
import { rollItem } from "../../gear/itemGen";
import { resolveItem } from "../../gear/itemStats";
import {
  itemDetailLines,
  itemStatText,
  totalStatRows,
} from "../../ui/gearPanel/gearPanelView";
import { normalizeItems } from "./normalizeItems";

/**
 * Structural checks on the five conversion affixes in `public/data/items.json`.
 * Generation 1 is the shipped flat element; generations 2 and 3 convert a share
 * of physical damage. Assertions cover the generation contract (windows,
 * ladders, names, effect shape), never the balance numbers.
 */
const raw = JSON.parse(
  readFileSync(path.join(process.cwd(), "public/data/items.json"), "utf8"),
) as Record<string, unknown>;
const catalog: GearCatalog = normalizeItems(raw);

const WEAPON_TYPES = [
  "helm",
  "ring",
  "trinket",
  "meleeWeapon",
  "rangedWeapon",
] as const;
const JEWELLERY_TYPES = ["helm", "ring", "trinket"] as const;

const CONVERSIONS = {
  fiery: {
    element: "fire",
    start: 1,
    types: WEAPON_TYPES,
    family: "embers",
  },
  icy: {
    element: "frost",
    start: -1,
    types: WEAPON_TYPES,
    family: "frost",
  },
  shocking: {
    element: "lightning",
    start: 0,
    types: WEAPON_TYPES,
    family: "lightning",
  },
  tidal: {
    element: "water",
    start: -1,
    types: JEWELLERY_TYPES,
    family: undefined,
  },
  umbral: {
    element: "shadow",
    start: 0,
    types: WEAPON_TYPES,
    family: "shadow",
  },
} as const;

const FIRST_LEVEL = 1;
const LAST_LEVEL = 23;

function rows(base: string): string[] {
  return [base, `${base}_gen2`, `${base}_gen3`];
}

function affix(id: string): AffixDef {
  const def = catalog.affixes[id];
  expect(def, `missing affix ${id}`).toBeDefined();
  return def!;
}

function tierAt(def: AffixDef, itemLevel: number) {
  let best: AffixDef["tiers"][number] | undefined;
  for (const tier of def.tiers) {
    if (tier.minItemLevel > itemLevel) continue;
    if (!best || tier.minItemLevel > best.minItemLevel) best = tier;
  }
  return best;
}

describe("conversion affix generations", () => {
  it("ships three generation rows for each of the five conversion affixes", () => {
    for (const base of Object.keys(CONVERSIONS)) {
      for (const id of rows(base))
        expect(catalog.affixes[id], id).toBeDefined();
    }
    expect(Object.keys(CONVERSIONS).flatMap(rows)).toHaveLength(15);
  });

  it("spaces the three tiers and the window on the nine-level chain", () => {
    for (const [base, cfg] of Object.entries(CONVERSIONS)) {
      rows(base).forEach((id, gen) => {
        const def = affix(id);
        const start = cfg.start + gen * 9;
        expect(def.tiers.map((t) => t.minItemLevel)).toEqual([
          start,
          start + 3,
          start + 6,
        ]);
        expect(def.maxItemLevel).toBe(start + 9);
      });
    }
  });

  it("keeps the shipped gen-1 label and names nine tiers per affix", () => {
    for (const base of Object.keys(CONVERSIONS)) {
      const names = rows(base).flatMap((id) =>
        affix(id).tierBands!.map((band) => band.name),
      );
      expect(names, base).toHaveLength(9);
      expect(new Set(names).size, `${base} repeats a name`).toBe(9);
      expect(affix(base).label).toBe(names[0]);
      for (const id of rows(base)) {
        expect(affix(id).tierBands!.map((band) => band.from)).toEqual([
          1, 2, 3,
        ]);
        expect(affix(id).label).toBe(affix(id).tierBands![0]!.name);
      }
    }
  });

  it("adds a flat element in gen 1 and converts physical from gen 2 on", () => {
    for (const [base, cfg] of Object.entries(CONVERSIONS)) {
      rows(base).forEach((id, gen) => {
        const effect = affix(id).effect;
        if (gen === 0) {
          expect(effect, base).toEqual({
            stat: "elementDamagePct",
            element: cfg.element,
          });
          return;
        }
        expect(effect).toMatchObject({
          split: "convert",
          from: "physical",
          to: cfg.element,
        });
        expect(effect).not.toHaveProperty("scope");
        expect(effect).not.toHaveProperty("splashPct");
        expect(effect).not.toHaveProperty("rider");
      });
    }
  });

  it("keeps each affix's identity: position, types, family and a usable roll weight", () => {
    for (const [base, cfg] of Object.entries(CONVERSIONS)) {
      for (const id of rows(base)) {
        const def = affix(id);
        expect(def.position).toBe("prefix");
        expect(def.types).toEqual([...cfg.types]);
        // The weight is a balance knob: only require it can still be rolled.
        expect(def.weight).toBeGreaterThan(0);
        expect(def.family).toBe(cfg.family);
        expect(def.pool).toBe("stat");
      }
    }
  });

  it("has exactly one live generation row per affix, slot and item level", () => {
    for (const base of Object.keys(CONVERSIONS)) {
      for (const type of affix(base).types) {
        for (let ilvl = FIRST_LEVEL; ilvl <= LAST_LEVEL; ilvl++) {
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

  it("starts every tier on its affix's ladder, and covers every change ilvl", () => {
    const starts = new Set<number>();
    for (const [base, cfg] of Object.entries(CONVERSIONS)) {
      for (const id of rows(base)) {
        for (const tier of affix(id).tiers) {
          expect(
            (tier.minItemLevel - cfg.start) % 3,
            `${id} tier ${tier.minItemLevel} is off the ${cfg.start} ladder`,
          ).toBe(0);
          starts.add(tier.minItemLevel);
        }
      }
    }
    for (let ilvl = FIRST_LEVEL; ilvl <= LAST_LEVEL; ilvl++) {
      expect(
        starts.has(ilvl),
        `no conversion tier changes at ilvl ${ilvl}`,
      ).toBe(true);
    }
  });

  it("climbs in value within a row and across the two conversion rows", () => {
    for (const base of Object.keys(CONVERSIONS)) {
      for (const id of rows(base)) {
        const tiers = affix(id).tiers;
        for (let i = 1; i < tiers.length; i++) {
          expect(tiers[i]!.min).toBeGreaterThanOrEqual(tiers[i - 1]!.min);
          expect(tiers[i]!.max).toBeGreaterThanOrEqual(tiers[i - 1]!.max);
        }
        for (const tier of tiers) {
          expect(tier.min).toBeLessThanOrEqual(tier.max);
          expect(tier.max).toBeLessThanOrEqual(100);
        }
      }
      expect(affix(`${base}_gen2`).tiers[0]!.min).toBeLessThan(
        affix(`${base}_gen3`).tiers[0]!.min,
      );
    }
  });

  it("actually rolls on dropped rings", () => {
    const ids = new Set(Object.keys(CONVERSIONS).flatMap(rows));
    const rng = createRng(20261203);
    let found = 0;
    for (let i = 0; i < 3000; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: FIRST_LEVEL + (i % LAST_LEVEL),
        rarity: "magic",
        types: ["ring"],
      });
      if (item?.affixes.some((rolled) => ids.has(rolled.id))) found++;
    }
    expect(found).toBeGreaterThan(0);
  });

  it("reads as a conversion on the card, detail box and sheet", () => {
    const ids = new Set(
      Object.keys(CONVERSIONS).flatMap((base) => [
        `${base}_gen2`,
        `${base}_gen3`,
      ]),
    );
    const rng = createRng(5150);
    let rolled: ItemInstance | undefined;
    for (let i = 0; i < 4000 && !rolled; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: 10 + (i % (LAST_LEVEL - 10)),
        rarity: "magic",
        types: ["ring"],
      });
      if (item?.affixes.some((a) => ids.has(a.id))) {
        rolled = { ...item, uid: 1 };
      }
    }
    expect(rolled, "no conversion affix rolled").toBeDefined();
    const resolved = resolveItem(catalog, rolled!)!;
    // A second conversion affix (or a gain row) can roll on the same item, so
    // the contract is that a conversion row exists, not that it is the only one.
    expect(resolved.splits.some((split) => split.kind === "convert")).toBe(
      true,
    );

    expect(itemStatText(catalog, resolved)).toMatch(
      /Convert \d+(?:\.\d+)?% (Fire|Frost|Lightning|Water|Shadow)/,
    );
    const detail = itemDetailLines(catalog, resolved).filter((l) => l.tag);
    expect(
      detail.some((l) =>
        /% of physical damage becomes (fire|frost|lightning|water|shadow)/.test(
          l.text,
        ),
      ),
    ).toBe(true);
    const sheet = totalStatRows(catalog, {
      items: [rolled!],
      equipped: { ring1: rolled!.uid },
      nextUid: 99,
    });
    expect(
      sheet.some((row) =>
        /(Fire|Frost|Lightning|Water|Shadow) conversion/.test(row.label),
      ),
    ).toBe(true);
  });
});
