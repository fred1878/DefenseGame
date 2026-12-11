/**
 * Shipped trader typeWeights: Monte Carlo category mix by campaign night.
 */
import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng";
import { getGearCatalog } from "./gearCatalog";
import { gearShopCategoryForType } from "./itemCategories";
import {
  defaultShopContext,
  rollTraderStock,
  traderAt,
  traderGearCategoryShares,
} from "./shops";
import { mkdirSync, writeFileSync } from "node:fs";

const NIGHTS = [5, 10, 15, 20, 25] as const;
const TRIALS = 12_000;
const TRADER_LEVEL = 4;

function monteCarloNight(night: number): {
  weapons: number;
  armour: number;
  jewellery: number;
  avgRows: number;
} {
  const catalog = getGearCatalog();
  const ctx = defaultShopContext(catalog);
  const sums = { weapons: 0, armour: 0, jewellery: 0 };
  let rows = 0;
  for (let seed = 0; seed < TRIALS; seed++) {
    const stock = rollTraderStock(ctx, night, createRng(seed), TRADER_LEVEL);
    const shares = traderGearCategoryShares(catalog, stock);
    sums.weapons += shares.weapons;
    sums.armour += shares.armour;
    sums.jewellery += shares.jewellery;
    rows += stock.filter((o) => o.kind === "item").length;
  }
  return {
    weapons: sums.weapons / TRIALS,
    armour: sums.armour / TRIALS,
    jewellery: sums.jewellery / TRIALS,
    avgRows: rows / TRIALS,
  };
}

describe("trader stock category spread (shipped config)", () => {
  it("matches typeWeights and keeps jewellery at late nights", {
    timeout: 120_000,
  }, () => {
    const catalog = getGearCatalog();
    const ctx = defaultShopContext(catalog);
    const itemCount = traderAt(ctx, TRADER_LEVEL).itemCount;
    const lines: string[] = [
      `Trader L${TRADER_LEVEL} (${itemCount} gear slots), ${TRIALS} trials/night`,
      "",
    ];

    for (const night of NIGHTS) {
      const stats = monteCarloNight(night);
      lines.push(`Night ${night} (avg ${stats.avgRows.toFixed(2)} gear rows)`);
      lines.push(
        `  weapons ${stats.weapons.toFixed(1)}% | armour ${stats.armour.toFixed(1)}% | jewellery ${stats.jewellery.toFixed(1)}%`,
      );
      lines.push("");

      expect(stats.weapons).toBeGreaterThan(12);
      expect(stats.weapons).toBeLessThan(38);
      expect(stats.armour).toBeGreaterThan(45);
      expect(stats.armour).toBeLessThan(75);
      expect(stats.jewellery).toBeGreaterThan(5);
      expect(stats.jewellery).toBeLessThan(28);
      if (night >= 20) {
        expect(stats.jewellery).toBeGreaterThan(10);
      }
    }

    const sample = rollTraderStock(ctx, 22, createRng(99), TRADER_LEVEL);
    for (const o of sample) {
      if (o.kind !== "item") continue;
      const base = catalog.bases[o.item.baseId];
      expect(base).toBeDefined();
      expect(gearShopCategoryForType(base!.type)).toBeDefined();
    }

    // Best-effort report for local review; skipped where /opt/cursor is absent.
    try {
      mkdirSync("/opt/cursor/artifacts", { recursive: true });
      writeFileSync(
        "/opt/cursor/artifacts/trader-spread-sim-after-merge.txt",
        `${lines.join("\n")}\n`,
      );
    } catch {
      // Not writable on this machine; the assertions above already ran.
    }
  });
});
