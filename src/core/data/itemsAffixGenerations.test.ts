import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createRng } from "../../core/rng";
import type { AffixDef, GearCatalog, ItemInstance } from "../../gear/gearTypes";
import { rollItem } from "../../gear/itemGen";
import { resolveItem } from "../../gear/itemStats";
import { equipDiff } from "../../gear/gearText";
import {
  itemDetailLines,
  itemStatText,
  totalStatRows,
} from "../../ui/gearPanel/gearPanelView";
import { normalizeItems } from "./normalizeItems";

/**
 * Structural checks on the shipped gain class in `public/data/items.json`.
 * These assert the generation contract (windows, ladders, names, scope), never
 * the balance numbers, so retuning a tier range does not touch this file.
 */
const raw = JSON.parse(
  readFileSync(path.join(process.cwd(), "public/data/items.json"), "utf8"),
) as Record<string, unknown>;
const catalog: GearCatalog = normalizeItems(raw);

/** Base id, element and the ladder start of each generation chain. */
const GAINS = {
  of_kindling: { element: "fire", start: 1 },
  of_rime: { element: "frost", start: -1 },
  of_static: { element: "lightning", start: 0 },
  of_tides: { element: "water", start: -1 },
} as const;

const FIRST_LEVEL = 1;
const LAST_LEVEL = 23;

/** The three generation row ids of one affix, gen 1 first. */
function rows(base: string): string[] {
  return [base, `${base}_gen2`, `${base}_gen3`];
}

function affix(id: string): AffixDef {
  const def = catalog.affixes[id];
  expect(def, `missing affix ${id}`).toBeDefined();
  return def!;
}

/** Highest tier unlocked at `itemLevel`, or undefined when none is. */
function tierAt(def: AffixDef, itemLevel: number) {
  let best: AffixDef["tiers"][number] | undefined;
  for (const tier of def.tiers) {
    if (tier.minItemLevel > itemLevel) continue;
    if (!best || tier.minItemLevel > best.minItemLevel) best = tier;
  }
  return best;
}

describe("gain affix generations", () => {
  it("ships three generation rows for each of the four gain affixes", () => {
    for (const base of Object.keys(GAINS)) {
      for (const id of rows(base))
        expect(catalog.affixes[id], id).toBeDefined();
    }
    expect(Object.keys(GAINS).flatMap(rows)).toHaveLength(12);
  });

  it("spaces the three tiers and the window on the nine-level chain", () => {
    for (const [base, cfg] of Object.entries(GAINS)) {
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

  it("names each tier, with nine distinct names per affix", () => {
    for (const base of Object.keys(GAINS)) {
      const names = rows(base).flatMap((id) =>
        affix(id).tierBands!.map((band) => band.name),
      );
      expect(names, base).toHaveLength(9);
      expect(new Set(names).size, `${base} repeats a name`).toBe(9);
      for (const id of rows(base)) {
        expect(affix(id).tierBands!.map((band) => band.from)).toEqual([
          1, 2, 3,
        ]);
      }
    }
  });

  it("keeps every generation a gain, with the scope and splash it promises", () => {
    for (const [base, cfg] of Object.entries(GAINS)) {
      rows(base).forEach((id, gen) => {
        const effect = affix(id).effect;
        expect(effect).toMatchObject({
          split: "gain",
          from: "physical",
          to: cfg.element,
        });
        if (!("split" in effect) || effect.split !== "gain") return;
        expect(effect.scope).toBe(gen === 0 ? "weapon" : "any");
        if (gen === 2) {
          expect(effect.splashPct).toBeGreaterThan(0);
          expect(effect.radiusWu).toBeGreaterThan(0);
        } else {
          expect(effect.splashPct).toBeUndefined();
          expect(effect.radiusWu).toBeUndefined();
        }
      });
    }
  });

  it("rolls the same types on all four affixes, from the mechanic pool", () => {
    const types = affix("of_kindling").types;
    for (const base of Object.keys(GAINS)) {
      for (const id of rows(base)) {
        const def = affix(id);
        expect(def.types).toEqual(types);
        expect(def.position).toBe("suffix");
        expect(def.pool).toBe("mechanic");
        expect(def.weight).toBeGreaterThan(0);
      }
    }
    expect(types).toEqual(
      expect.arrayContaining([
        "meleeWeapon",
        "rangedWeapon",
        "hands",
        "ring",
        "trinket",
      ]),
    );
  });

  it("has exactly one live generation row per affix, slot and item level", () => {
    for (const base of Object.keys(GAINS)) {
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
    for (const [base, cfg] of Object.entries(GAINS)) {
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
      expect(starts.has(ilvl), `no gain tier changes at ilvl ${ilvl}`).toBe(
        true,
      );
    }
  });

  it("derives the inner tiers by shifting the start range by its own width", () => {
    for (const id of Object.keys(GAINS).flatMap(rows)) {
      const [first, middle, last] = affix(id).tiers;
      const width = first!.max - first!.min;
      // Tier 1 is the authored generation-start range; tier 3 is that range
      // shifted one width. Tier 2 splits the shift into two whole-number steps,
      // in either rounding order, so the three tiers always climb in step.
      expect(last!.min - first!.min, `${id} min shift`).toBe(width);
      expect(last!.max - first!.max, `${id} max shift`).toBe(width);
      const minSteps = [middle!.min - first!.min, last!.min - middle!.min];
      const maxSteps = [middle!.max - first!.max, last!.max - middle!.max];
      expect(Math.min(...minSteps)).toBeGreaterThan(0);
      expect(Math.min(...maxSteps)).toBeGreaterThan(0);
      expect(minSteps[0]! + minSteps[1]!, `${id} min steps`).toBe(width);
      expect(maxSteps[0]! + maxSteps[1]!, `${id} max steps`).toBe(width);
    }
  });

  it("keeps a single gain affix per item while all four elements stay live", () => {
    const gainIds = new Set(Object.keys(GAINS).flatMap(rows));
    // Four affixes, three legal ladders (1, 0, −1) and every chain has to touch
    // ilvl 1, so the class is intentionally live together: rime and tides share
    // the start −1 phase. A ring sees all four at ilvl 1, one generation each.
    const liveAtOne = Object.keys(GAINS).filter((base) =>
      rows(base).some((id) => {
        const def = affix(id);
        return (
          def.types.includes("ring") &&
          tierAt(def, FIRST_LEVEL) !== undefined &&
          (def.maxItemLevel === undefined || FIRST_LEVEL < def.maxItemLevel)
        );
      }),
    );
    expect(liveAtOne).toHaveLength(4);

    // The real no-two-on-one-slot guard is the item, not the level: the
    // mechanic pool caps at one affix per item at every rarity, so a drop can
    // never carry two gains even where all four are rollable.
    for (const rarity of ["magic", "rare", "epic"] as const) {
      expect(
        catalog.generation.pools.mechanic?.maxPerItemByRarity?.[rarity],
        rarity,
      ).toBe(1);
      const rng = createRng(9000 + Object.keys(GAINS).length);
      for (let i = 0; i < 1000; i++) {
        const item = rollItem(catalog, rng, {
          itemLevel: FIRST_LEVEL + (i % 27),
          rarity,
          types: ["ring"],
        });
        const gains = item?.affixes.filter((a) => gainIds.has(a.id)) ?? [];
        expect(
          gains.length,
          `${rarity} item carried ${gains.length} gains`,
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  it("actually rolls on dropped weapons", () => {
    const gainIds = new Set(Object.keys(GAINS).flatMap(rows));
    const rng = createRng(20261202);
    let found = 0;
    for (let i = 0; i < 3000; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: FIRST_LEVEL + (i % LAST_LEVEL),
        rarity: "magic",
        types: ["meleeWeapon"],
      });
      if (item?.affixes.some((rolled) => gainIds.has(rolled.id))) found++;
    }
    expect(found).toBeGreaterThan(0);
  });

  it("reads on the card, the detail box, the sheet and the compare tooltip", () => {
    const gainIds = new Set(Object.keys(GAINS).flatMap(rows));
    const rng = createRng(424242);
    let rolled: ItemInstance | undefined;
    for (let i = 0; i < 3000 && !rolled; i++) {
      const item = rollItem(catalog, rng, {
        itemLevel: FIRST_LEVEL + (i % LAST_LEVEL),
        rarity: "magic",
        types: ["meleeWeapon"],
      });
      if (item?.affixes.some((a) => gainIds.has(a.id))) {
        rolled = { ...item, uid: 1 };
      }
    }
    expect(rolled, "no gain affix rolled").toBeDefined();
    const resolved = resolveItem(catalog, rolled!)!;
    expect(resolved.splits.length).toBeGreaterThan(0);

    expect(itemStatText(catalog, resolved)).toMatch(
      /(Gain|Convert) \d+(?:\.\d+)?% (Fire|Frost|Lightning|Water)/,
    );
    const detail = itemDetailLines(catalog, resolved).filter((l) => l.tag);
    expect(
      detail.some((l) =>
        /% of physical damage (added as|becomes)/.test(l.text),
      ),
    ).toBe(true);
    // The in-game hero sheet caps at eight rows; a gain row must survive it.
    const sheet = totalStatRows(catalog, {
      items: [rolled!],
      equipped: { meleeWeapon: rolled!.uid },
      nextUid: 99,
    });
    expect(
      sheet.some((row) => /(Fire|Frost|Lightning|Water) gain/.test(row.label)),
    ).toBe(true);
    const diff = equipDiff(
      catalog,
      { items: [rolled!], equipped: {}, nextUid: 99 },
      rolled!.uid,
    );
    expect(
      diff.some((d) => /(Fire|Frost|Lightning|Water) gain/.test(d.label)),
    ).toBe(true);
  });

  it("climbs in value within a row and across generations", () => {
    for (const base of Object.keys(GAINS)) {
      let previousMin = -Infinity;
      for (const id of rows(base)) {
        const tiers = affix(id).tiers;
        for (let i = 1; i < tiers.length; i++) {
          expect(tiers[i]!.min).toBeGreaterThanOrEqual(tiers[i - 1]!.min);
          expect(tiers[i]!.max).toBeGreaterThanOrEqual(tiers[i - 1]!.max);
        }
        expect(
          tiers[0]!.min,
          `${id} starts below the previous generation`,
        ).toBeGreaterThan(previousMin);
        previousMin = tiers[0]!.min;
      }
    }
  });
});
