import { RARITY_IDS, type RarityId } from "../../gear/gearTypes";
import { createBaseItem } from "../../gear/itemGen";
import { offerPrice } from "../../gear/shops";
import type { SimData } from "./simData";
import {
  emptyRarityCounts,
  type NightRecord,
  type RarityCounts,
  type RunResult,
  type AnyStrategyId,
} from "./simulate";

export type Percentiles = { p10: number; p50: number; p90: number };

/** Nearest-rank percentile of a list (0 for an empty list). */
export function percentile(values: readonly number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1));
  return s[idx]!;
}

export function percentiles(values: readonly number[]): Percentiles {
  return {
    p10: percentile(values, 0.1),
    p50: percentile(values, 0.5),
    p90: percentile(values, 0.9),
  };
}

/** Per-night metrics pulled from the record that ended each night. */
export const NIGHT_METRICS = {
  goldEarned: (r: NightRecord) => r.goldEarned,
  salesGold: (r: NightRecord) => r.salesGold,
  spentWall: (r: NightRecord) => r.spentWall,
  spentStructures: (r: NightRecord) => r.spentStructures,
  yardLevel: (r: NightRecord) => r.yardLevel,
  structureCount: (r: NightRecord) => r.structureCount,
  structureKillPct: (r: NightRecord) => r.structureKillPct,
  spentGear: (r: NightRecord) => r.spentGear,
  spentConsumables: (r: NightRecord) => r.spentConsumables,
  spentShops: (r: NightRecord) => r.spentShops,
  spentRerolls: (r: NightRecord) => r.spentRerolls,
  requestGold: (r: NightRecord) => r.requestGold,
  traderLevel: (r: NightRecord) => r.traderLevel,
  blacksmithLevel: (r: NightRecord) => r.blacksmithLevel,
  goldBanked: (r: NightRecord) => r.goldBanked,
  wallLevel: (r: NightRecord) => r.wallLevel,
  avgItemLevel: (r: NightRecord) => r.avgItemLevel,
  equippedCount: (r: NightRecord) => r.equippedCount,
  weaponDps: (r: NightRecord) => r.powerAfter.weaponDps,
  offenceDps: (r: NightRecord) => r.powerAfter.offenceDps,
  ehp: (r: NightRecord) => r.powerAfter.ehp,
  spellPowerPct: (r: NightRecord) => r.powerAfter.spellPowerPct,
  attackSpeedPct: (r: NightRecord) => r.powerAfter.attackSpeedPct,
  armour: (r: NightRecord) => r.powerAfter.armour,
  powerRatio: (r: NightRecord) => r.pressure.powerRatio,
  offenceRatio: (r: NightRecord) => r.pressure.offenceRatio,
  defenceRatio: (r: NightRecord) => r.pressure.defenceRatio,
  wallRatio: (r: NightRecord) => r.pressure.wallRatio,
  winChance: (r: NightRecord) => r.pressure.winChance,
  bagCount: (r: NightRecord) => r.bagCount,
  shopAffordablePct: (r: NightRecord) =>
    r.shopItems ? (100 * r.shopAffordable) / r.shopItems : 0,
  traderMedianPrice: (r: NightRecord) => r.traderMedianPrice,
  traderStockWeaponsPct: (r: NightRecord) => r.traderStockWeaponsPct,
  traderStockArmourPct: (r: NightRecord) => r.traderStockArmourPct,
  traderStockJewelleryPct: (r: NightRecord) => r.traderStockJewelleryPct,
  equippedFromDrops: (r: NightRecord) => r.equippedFromDrops,
  equippedFromShop: (r: NightRecord) => r.equippedFromShop,
  equippedFromTrader: (r: NightRecord) => r.equippedFromTrader,
  stages: (r: NightRecord) => r.stages,
  stageWon: (r: NightRecord) => r.stageWon,
  /** Share of the night's spawn groups survived (0..1). */
  stageProgress: (r: NightRecord) => (r.stages > 0 ? r.stageWon / r.stages : 0),
  hpLeft: (r: NightRecord) => r.hpLeft,
  wallLeft: (r: NightRecord) => r.wallLeft,
  /** Gold on hand entering town ÷ median shop price (1 = a typical item). */
  purchasingPower: (r: NightRecord) => r.purchasingPower,
  shopMedianPrice: (r: NightRecord) => r.shopMedianPrice,
  /** Gold short of the next upgrade (0 outside a deficit night). */
  deficitGold: (r: NightRecord) => r.deficitGold,
  /** Score the strategy could not buy on a deficit night. */
  forgoneScore: (r: NightRecord) => r.forgoneScore,
} as const;
export type NightMetric = keyof typeof NIGHT_METRICS;

export type NightFlag = "too easy" | "too hard" | "";

export type NightAggregate = {
  night: number;
  /** Share of runs that reached (played) this night. */
  reachedPct: number;
  /** Average losses on this night per run that reached it. */
  lossesPerRun: number;
  /** Average auto-sold drops (full bag) on this night per run. */
  autoSoldPerRun: number;
  /** Average consumables used on this night per run. */
  consumablesPerRun: number;
  /** Average buy-request gold on this night per run (all attempts). */
  requestGoldPerRun: number;
  /** Share of runs reaching this night whose next upgrade was unaffordable, %. */
  deficitPct: number;
  metrics: Record<NightMetric, Percentiles>;
  /** Average equipped items of each rarity after this night. */
  equippedRarity: RarityCounts;
  flag: NightFlag;
  enemyHp: number;
  enemyDamage: number;
  rewardGold: number;
};

export type StrategySummary = {
  strategy: AnyStrategyId;
  runs: number;
  finishedPct: number;
  nightsPlayed: Percentiles;
  losses: Percentiles;
  totalEarned: Percentiles;
  totalSales: Percentiles;
  totalSpentWall: Percentiles;
  totalSpentStructures: Percentiles;
  totalSpentGear: Percentiles;
  totalSpentConsumables: Percentiles;
  totalSpentShops: Percentiles;
  totalSpentRerolls: Percentiles;
  rerolls: Percentiles;
  /** Trader buy requests over the run: gold paid and requests filled. */
  totalRequestGold: Percentiles;
  requestsFilled: Percentiles;
  /** Mean buy-request gold per run (the median is often 0). */
  requestGoldMean: number;
  /** Requests filled ÷ requests posted, %. */
  requestFillPct: number;
  /** Mean gold per filled request. */
  requestGoldPerFill: number;
  finalTraderLevel: Percentiles;
  finalBlacksmithLevel: Percentiles;
  /** Nights whose median power ratio is flagged too easy / too hard. */
  easyNights: number[];
  hardNights: number[];
  finalGold: Percentiles;
  finalAvgItemLevel: Percentiles;
  finalPowerRatio: Percentiles;
  autoSold: Percentiles;
  /** Share of town phases where the next upgrade cost more than the gold on hand, %. */
  deficitPct: number;
  /** Mean gold short of the next upgrade on deficit nights. */
  deficitGoldMean: number;
  /** Mean score forgone per deficit night (counterfactual purchase). */
  forgoneScoreMean: number;
  /** Share of losses that fell in the night's last spawn group, %. */
  lateLossPct: number;
  /** Gold ÷ median shop price on entering town (1 = a typical item). */
  purchasingPower: Percentiles;
  /** Share of equipped items at the end that came from drops (vs shops). */
  finalFromDropsPct: number;
  /** Share of equipped items at the end bought from the trader / blacksmith. */
  finalFromTraderPct: number;
  finalFromBlacksmithPct: number;
  dropRarity: RarityCounts;
  finalEquippedRarity: RarityCounts;
  nights: NightAggregate[];
};

export type FlagThresholds = { easy: number; hard: number };

export const DEFAULT_FLAGS: FlagThresholds = { easy: 2, hard: 1 };

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

function addCounts(into: RarityCounts, from: RarityCounts, scale = 1): void {
  for (const r of RARITY_IDS) into[r] += from[r] * scale;
}

/** Collapse many runs of one strategy into percentiles per night and per run. */
export function aggregateRuns(
  strategy: AnyStrategyId,
  runs: readonly RunResult[],
  data: SimData,
  flags: FlagThresholds = DEFAULT_FLAGS,
): StrategySummary {
  const n = Math.max(1, runs.length);
  const nights = aggregateNights(runs, data, flags, n);
  const per = (f: (run: RunResult) => number) => percentiles(runs.map(f));
  const total = (pick: (r: NightRecord) => number) => (run: RunResult) =>
    sum(run.records.map(pick));
  const last = (run: RunResult) => run.records[run.records.length - 1];
  const totals = aggregateRunTotals(runs, n);
  return {
    strategy,
    runs: runs.length,
    ...totals,
    finishedPct: (100 * runs.filter((r) => r.finished).length) / n,
    nightsPlayed: per((r) => r.records.length),
    losses: per((r) => r.records.filter((x) => !x.won).length),
    totalEarned: per(total((r) => r.goldEarned)),
    totalSales: per(total((r) => r.salesGold)),
    totalSpentWall: per(total((r) => r.spentWall)),
    totalSpentStructures: per(total((r) => r.spentStructures)),
    totalSpentGear: per(total((r) => r.spentGear)),
    totalSpentConsumables: per(total((r) => r.spentConsumables)),
    totalSpentShops: per(total((r) => r.spentShops)),
    totalSpentRerolls: per(total((r) => r.spentRerolls)),
    rerolls: per(total((r) => r.rerolls)),
    totalRequestGold: per(total((r) => r.requestGold)),
    requestsFilled: per(total((r) => r.requestsFilled)),
    finalTraderLevel: per((r) => last(r)?.traderLevel ?? 0),
    finalBlacksmithLevel: per((r) => last(r)?.blacksmithLevel ?? 0),
    easyNights: nights.filter((x) => x.flag === "too easy").map((x) => x.night),
    hardNights: nights.filter((x) => x.flag === "too hard").map((x) => x.night),
    finalGold: per((r) => last(r)?.goldBanked ?? 0),
    finalAvgItemLevel: per((r) => last(r)?.avgItemLevel ?? 0),
    finalPowerRatio: per((r) => last(r)?.pressure.powerRatio ?? 0),
    autoSold: per(total((r) => r.autoSold)),
    nights,
  };
}

/** Per-night percentiles for every difficulty the strategy played. */
function aggregateNights(
  runs: readonly RunResult[],
  data: SimData,
  flags: FlagThresholds,
  n: number,
): NightAggregate[] {
  const nights: NightAggregate[] = [];
  for (const diff of data.nights) {
    const t = tallyNight(runs, diff.night);
    const reached = Math.max(1, t.finals.length);
    const metrics = Object.fromEntries(
      Object.entries(NIGHT_METRICS).map(([k, f]) => [
        k,
        percentiles(t.finals.map(f)),
      ]),
    ) as Record<NightMetric, Percentiles>;
    const equippedRarity = emptyRarityCounts();
    for (const f of t.finals)
      addCounts(equippedRarity, f.equippedRarity, 1 / reached);
    nights.push({
      night: diff.night,
      reachedPct: (100 * t.finals.length) / n,
      lossesPerRun: t.losses / reached,
      autoSoldPerRun: t.autoSold / reached,
      consumablesPerRun: t.consumables / reached,
      requestGoldPerRun: t.requestGold / reached,
      deficitPct: (100 * t.deficit) / reached,
      metrics,
      equippedRarity,
      flag: nightFlag(t.finals, metrics.powerRatio.p50, flags),
      enemyHp: diff.totalHp,
      enemyDamage: diff.totalDamage,
      rewardGold: diff.rewardGold,
    });
  }
  return nights;
}

/** Too easy / too hard label from a night's median power ratio. */
function nightFlag(
  finals: readonly NightRecord[],
  ratio: number,
  flags: FlagThresholds,
): NightAggregate["flag"] {
  if (!finals.length) return "";
  if (ratio >= flags.easy) return "too easy";
  return ratio < flags.hard ? "too hard" : "";
}

type NightTally = {
  /** Last record of each run that reached the night. */
  finals: NightRecord[];
  losses: number;
  autoSold: number;
  consumables: number;
  requestGold: number;
  deficit: number;
};

/** Per-night totals across every run that reached it. */
function tallyNight(runs: readonly RunResult[], night: number): NightTally {
  const tally: NightTally = {
    finals: [],
    losses: 0,
    autoSold: 0,
    consumables: 0,
    requestGold: 0,
    deficit: 0,
  };
  for (const run of runs) {
    const recs = run.records.filter((r) => r.night === night);
    if (!recs.length) continue;
    const final = recs[recs.length - 1]!;
    tally.finals.push(final);
    if (final.deficit) tally.deficit += 1;
    tally.losses += recs.filter((r) => !r.won).length;
    tally.autoSold += sum(recs.map((r) => r.autoSold));
    tally.consumables += sum(recs.map((r) => r.consumablesUsed));
    tally.requestGold += sum(recs.map((r) => r.requestGold));
  }
  return tally;
}

type RunTally = {
  recordCount: number;
  deficitCount: number;
  deficitGoldSum: number;
  forgoneSum: number;
  lossCount: number;
  lateLosses: number;
  requestGoldAll: number;
  filledAll: number;
  postedAll: number;
  dropRarity: RarityCounts;
};

function emptyRunTally(): RunTally {
  return {
    recordCount: 0,
    deficitCount: 0,
    deficitGoldSum: 0,
    forgoneSum: 0,
    lossCount: 0,
    lateLosses: 0,
    requestGoldAll: 0,
    filledAll: 0,
    postedAll: 0,
    dropRarity: emptyRarityCounts(),
  };
}

/** One night record into the run-wide counters. */
function tallyRecord(r: NightRecord, acc: RunTally): void {
  acc.recordCount += 1;
  if (r.deficit) {
    acc.deficitCount += 1;
    acc.deficitGoldSum += r.deficitGold;
    acc.forgoneSum += r.forgoneScore;
  }
  if (!r.won) {
    acc.lossCount += 1;
    if (r.stages > 1 && r.failedStage === r.stages - 1) acc.lateLosses += 1;
  }
  acc.requestGoldAll += r.requestGold;
  acc.filledAll += r.requestsFilled;
  acc.postedAll += r.requestsPosted;
  addCounts(acc.dropRarity, r.dropRarity);
}

/** Where the final loadout came from, summed over every run. */
type GearSources = {
  fromDrops: number;
  fromTrader: number;
  fromShop: number;
  equippedTotal: number;
  finalEquippedRarity: RarityCounts;
};

function foldEquippedGear(runs: readonly RunResult[], n: number): GearSources {
  const gear: GearSources = {
    fromDrops: 0,
    fromTrader: 0,
    fromShop: 0,
    equippedTotal: 0,
    finalEquippedRarity: emptyRarityCounts(),
  };
  for (const run of runs) {
    const l = run.records[run.records.length - 1];
    if (!l) continue;
    addCounts(gear.finalEquippedRarity, l.equippedRarity, 1 / n);
    gear.fromDrops += l.equippedFromDrops;
    gear.fromTrader += l.equippedFromTrader;
    gear.fromShop += l.equippedFromShop;
    gear.equippedTotal += l.equippedCount;
  }
  return gear;
}

/** Run-wide counters and shares: deficits, requests, rarities, gear sources. */
function aggregateRunTotals(runs: readonly RunResult[], n: number) {
  const acc = emptyRunTally();
  for (const run of runs) {
    for (const r of run.records) tallyRecord(r, acc);
  }
  return runShares(acc, foldEquippedGear(runs, n), runs, n);
}

/** Percentages that depend on the tallied runs. */
function runShares(
  acc: RunTally,
  gear: GearSources,
  runs: readonly RunResult[],
  n: number,
) {
  const records = runs.flatMap((r) => r.records);
  return {
    deficitPct: acc.recordCount
      ? (100 * acc.deficitCount) / acc.recordCount
      : 0,
    deficitGoldMean: acc.deficitCount
      ? acc.deficitGoldSum / acc.deficitCount
      : 0,
    forgoneScoreMean: acc.deficitCount ? acc.forgoneSum / acc.deficitCount : 0,
    lateLossPct: acc.lossCount ? (100 * acc.lateLosses) / acc.lossCount : 0,
    purchasingPower: percentiles(records.map((x) => x.purchasingPower)),
    requestGoldMean: acc.requestGoldAll / n,
    requestFillPct: acc.postedAll ? (100 * acc.filledAll) / acc.postedAll : 0,
    requestGoldPerFill: acc.filledAll ? acc.requestGoldAll / acc.filledAll : 0,
    finalFromDropsPct: gear.equippedTotal
      ? (100 * gear.fromDrops) / gear.equippedTotal
      : 0,
    finalFromTraderPct: gear.equippedTotal
      ? (100 * gear.fromTrader) / gear.equippedTotal
      : 0,
    finalFromBlacksmithPct: gear.equippedTotal
      ? (100 * (gear.fromShop - gear.fromTrader)) / gear.equippedTotal
      : 0,
    dropRarity: acc.dropRarity,
    finalEquippedRarity: gear.finalEquippedRarity,
  };
}

export type PriceRow = {
  shop: "blacksmith";
  name: string;
  unlockNight: number;
  price: number;
  /** Median gold earned on the unlock night (one night's pay). */
  nightReward: number;
  /** Price ÷ that night's reward: nights of pay to buy it. */
  nightsOfPay: number;
};

/** Blacksmith catalogue prices vs the reward of the night they unlock. */
export function blacksmithPriceTable(data: SimData): PriceRow[] {
  const rows: PriceRow[] = [];
  const ctx = {
    catalog: data.catalog,
    consumables: data.consumables,
    shops: data.shops,
    loot: data.loot,
  };
  for (const entry of data.shops.blacksmith.items) {
    const base = data.catalog.bases[entry.baseId];
    if (!base) continue;
    const item = createBaseItem(data.catalog, entry.baseId, 1);
    const price = offerPrice(ctx, "blacksmith", {
      kind: "item",
      item,
      qty: null,
    })!;
    const reward =
      data.nights.find((d) => d.night === entry.unlockNight)?.rewardGold ?? 0;
    rows.push({
      shop: "blacksmith",
      name: base.name,
      unlockNight: entry.unlockNight,
      price,
      nightReward: reward,
      nightsOfPay: reward ? price / reward : Number.POSITIVE_INFINITY,
    });
  }
  return rows.sort(
    (a, b) => a.unlockNight - b.unlockNight || a.price - b.price,
  );
}

export function rarityShares(counts: RarityCounts): Record<RarityId, number> {
  const total = sum(RARITY_IDS.map((r) => counts[r]));
  return Object.fromEntries(
    RARITY_IDS.map((r) => [r, total ? (100 * counts[r]) / total : 0]),
  ) as Record<RarityId, number>;
}

/** Night ranges for trader stock category mix in economy sim reports. */
export const TRADER_STOCK_NIGHT_BANDS = [
  { label: "5–10", from: 5, to: 10 },
  { label: "11–20", from: 11, to: 20 },
  { label: "21–25", from: 21, to: 25 },
] as const;

export type TraderStockCategoryStats = {
  mean: number;
  min: number;
};

export type TraderStockBandAggregate = {
  label: string;
  /** Town visits with at least one trader gear row in stock. */
  samples: number;
  weapons: TraderStockCategoryStats;
  armour: TraderStockCategoryStats;
  jewellery: TraderStockCategoryStats;
};

const mean = (values: readonly number[]) =>
  values.length ? sum(values) / values.length : 0;
const minValue = (values: readonly number[]) =>
  values.length ? Math.min(...values) : 0;

function stats(values: readonly number[]): TraderStockCategoryStats {
  return { mean: mean(values), min: minValue(values) };
}

/** Pool every town visit in `runs` into fixed night bands. */
export function traderStockBandsForRuns(
  runs: readonly RunResult[],
): TraderStockBandAggregate[] {
  return TRADER_STOCK_NIGHT_BANDS.map((band) => {
    const weapons: number[] = [];
    const armour: number[] = [];
    const jewellery: number[] = [];
    for (const run of runs) {
      for (const r of run.records) {
        if (r.night < band.from || r.night > band.to) continue;
        const total =
          r.traderStockWeaponsPct +
          r.traderStockArmourPct +
          r.traderStockJewelleryPct;
        if (total < 1) continue;
        weapons.push(r.traderStockWeaponsPct);
        armour.push(r.traderStockArmourPct);
        jewellery.push(r.traderStockJewelleryPct);
      }
    }
    return {
      label: band.label,
      samples: weapons.length,
      weapons: stats(weapons),
      armour: stats(armour),
      jewellery: stats(jewellery),
    };
  });
}

/** Strategies compared by default when both ran (`balanced` vs shop upgrades first). */
export const TRADER_STOCK_BAND_STRATEGIES = [
  "balanced",
  "shop-investor",
] as const satisfies readonly AnyStrategyId[];

/** Pick strategies for the band report: prefer balanced + shop-investor when present. */
export function traderStockBandStrategies(
  runsByStrategy: ReadonlyMap<AnyStrategyId, readonly RunResult[]>,
): AnyStrategyId[] {
  const preferred = TRADER_STOCK_BAND_STRATEGIES.filter((id) =>
    runsByStrategy.has(id),
  );
  return preferred.length ? [...preferred] : [...runsByStrategy.keys()];
}

export function traderStockBandsByStrategy(
  runsByStrategy: ReadonlyMap<AnyStrategyId, readonly RunResult[]>,
): Array<{ strategy: AnyStrategyId; bands: TraderStockBandAggregate[] }> {
  return traderStockBandStrategies(runsByStrategy).map((strategy) => ({
    strategy,
    bands: traderStockBandsForRuns(runsByStrategy.get(strategy) ?? []),
  }));
}
