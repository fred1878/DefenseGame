import { describe, expect, it } from "vitest";
import type { SaveGame } from "../../core/save/saveTypes";
import { talentBonus } from "../../talents/talentEffects";
import { canLearn } from "../../talents/talentLearning";
import { emptyAbilities } from "../../talents/talentAbilities";
import { pactRank } from "../../talents/talentRanks";
import { createEmptyGear } from "../../gear/saveGear";
import { DEFAULT_POWER_MODEL, nightPressure, playerPower } from "./power";
import {
  CORE_TREES,
  defaultSimOptions,
  emptyRarityCounts,
  nightStreams,
  profileBarSlots,
  simulateMany,
  simulateRun,
  PROFILES,
  STRATEGY_IDS,
  streamSeed,
  type SimOptions,
} from "./simulate";
import { applySetOverride, defaultRawData, loadSimData } from "./simData";

const data = loadSimData(defaultRawData());
const opts = (over: Partial<SimOptions> = {}): SimOptions => ({
  ...defaultSimOptions(data),
  ...over,
});

// Full campaigns: with the fitted model (29 Nov 2026) a run replays lost nights
// far more often (late nights win about a quarter of the time in real fights).
describe("simulate", { timeout: 60_000 }, () => {
  it("derives independent random streams from the seed", () => {
    expect(streamSeed(1, "win", 3, 1)).toBe(streamSeed(1, "win", 3, 1));
    expect(streamSeed(1, "win", 3, 1)).not.toBe(streamSeed(1, "shops", 3, 1));
    expect(streamSeed(1, "win", 3, 2)).not.toBe(streamSeed(1, "win", 4, 2));
    const a = nightStreams(5, 7, 1);
    const b = nightStreams(5, 7, 1);
    expect([a.win(), a.drops(), a.shops(), a.rerolls()]).toEqual([
      b.win(),
      b.drops(),
      b.shops(),
      b.rerolls(),
    ]);
  });

  it("gives every strategy the same night luck for a seed", () => {
    // Separate win / shop streams: shops cannot shift the night rolls, so a
    // paired seed compares strategies on the same nights.
    const a = simulateRun(
      data,
      opts({ strategy: "balanced", winModel: "fixed", winRate: 0.5 }),
      11,
    );
    const b = simulateRun(
      data,
      opts({ strategy: "no-spend", winModel: "fixed", winRate: 0.5 }),
      11,
    );
    expect(a.records.map((r) => [r.night, r.attempt, r.won])).toEqual(
      b.records.map((r) => [r.night, r.attempt, r.won]),
    );
  });

  it("the fortifier buys the Yard and structures; other strategies never do", () => {
    const fort = simulateRun(data, opts({ strategy: "fortifier" }), 3);
    const early = fort.records.filter(
      (r) => r.night < data.structures.yardUnlockNight - 1,
    );
    expect(
      early.every((r) => r.yardLevel === 0 && r.spentStructures === 0),
    ).toBe(true);
    const last = fort.records.at(-1)!;
    expect(last.yardLevel).toBeGreaterThanOrEqual(1);
    expect(last.structureCount).toBeGreaterThan(0);
    expect(fort.records.some((r) => r.structureKillPct > 0)).toBe(true);
    expect(fort.records.every((r) => r.structureKillPct <= 50 + 1e-9)).toBe(
      true,
    );
    const plain = simulateRun(data, opts({ strategy: "balanced" }), 3);
    expect(
      plain.records.every((r) => r.spentStructures === 0 && r.yardLevel === 0),
    ).toBe(true);
  });

  it("resolves nights in spawn-group stages and records where they broke", () => {
    const runs = simulateMany(data, opts({ maxAttempts: 40 }), 3, 3);
    const recs = runs.flatMap((r) => r.records);
    expect(recs.some((r) => r.stages > 1)).toBe(true);
    for (const r of recs) {
      expect(r.stages).toBeGreaterThanOrEqual(1);
      expect(r.stageWon).toBeLessThanOrEqual(r.stages);
      expect(r.hpLeft).toBeGreaterThanOrEqual(0);
      expect(r.wallLeft).toBeGreaterThanOrEqual(0);
      if (r.won) expect(r.failedStage).toBeNull();
      else expect(r.failedStage).not.toBeNull();
    }
    expect(recs.filter((r) => !r.won).some((r) => r.stages > 1)).toBe(true);
  });

  it("records trader stock category shares when restocking", () => {
    const run = simulateRun(
      data,
      opts({
        strategy: "shop-investor",
        nights: 26,
        winModel: "fixed",
        winRate: 1,
      }),
      42,
    );
    const late = run.records.filter((r) => r.night >= 15 && r.traderLevel >= 3);
    expect(late.length).toBeGreaterThan(0);
    for (const r of late) {
      const sum =
        r.traderStockWeaponsPct +
        r.traderStockArmourPct +
        r.traderStockJewelleryPct;
      expect(sum).toBeGreaterThan(90);
      expect(sum).toBeLessThanOrEqual(100.1);
      expect(r.traderStockArmourPct).toBeGreaterThan(30);
    }
    const avgJewellery =
      late.reduce((a, r) => a + r.traderStockJewelleryPct, 0) / late.length;
    expect(avgJewellery).toBeGreaterThan(5);
  });

  it("records purchasing power, deficit nights and the forgone purchase", () => {
    const runs = simulateMany(
      data,
      opts({ strategy: "walls-first", winModel: "fixed", winRate: 1 }),
      1,
      6,
    );
    const recs = runs.flatMap((r) => r.records);
    expect(recs.every((r) => r.purchasingPower >= 0)).toBe(true);
    expect(recs.some((r) => r.deficit)).toBe(true);
    for (const r of recs.filter((x) => x.deficit)) {
      expect(r.deficitGold).toBeGreaterThan(0);
      expect(r.forgoneScore).toBeGreaterThan(0);
    }
    for (const r of recs.filter((x) => !x.deficit)) {
      expect(r.deficitGold).toBe(0);
      expect(r.forgoneScore).toBe(0);
    }
  });

  it("is deterministic for a seed", () => {
    const a = simulateRun(data, opts(), 7);
    const b = simulateRun(data, opts(), 7);
    expect(a).toEqual(b);
    expect(a.records[0]!.night).toBe(1);
    expect(a.records[0]!.attempt).toBe(1);
  });

  it.each(STRATEGY_IDS)("plays a full campaign with %s", (strategy) => {
    const runs = simulateMany(data, opts({ strategy }), 1, 6);
    expect(runs).toHaveLength(6);
    expect(runs.map((r) => r.seed)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const run of runs) {
      expect(run.records.length).toBeGreaterThanOrEqual(data.nights.length);
      for (const r of run.records) {
        expect(r.goldBanked).toBeGreaterThanOrEqual(0);
        expect(r.equippedFromDrops + r.equippedFromShop).toBeLessThanOrEqual(
          r.equippedCount,
        );
      }
    }
    const spent = runs
      .flatMap((r) => r.records)
      .reduce(
        (a, r) => ({
          wall: a.wall + r.spentWall,
          gear: a.gear + r.spentGear,
          pots: a.pots + r.spentConsumables,
          used: a.used + r.consumablesUsed,
        }),
        { wall: 0, gear: 0, pots: 0, used: 0 },
      );
    if (strategy === "no-spend") {
      expect(spent).toEqual({ wall: 0, gear: 0, pots: 0, used: 0 });
    } else {
      expect(spent.gear + spent.wall + spent.pots).toBeGreaterThan(0);
    }
    if (strategy === "walls-first") expect(spent.wall).toBeGreaterThan(0);
    if (strategy === "gear-first") expect(spent.gear).toBeGreaterThan(0);
    if (strategy === "potion-hoarder") {
      expect(spent.pots).toBeGreaterThan(0);
      expect(spent.used).toBeGreaterThan(0);
    }
  });

  it("reports each night's starting save and pressure", () => {
    const seen: Array<{ night: number; chance: number }> = [];
    const r = simulateRun(
      data,
      opts({
        maxAttempts: 3,
        onNightStart: (save, pressure) =>
          seen.push({ night: save.night, chance: pressure.winChance }),
      }),
      5,
    );
    expect(seen.map((s) => s.night)).toEqual(r.records.map((x) => x.night));
    expect(seen.map((s) => s.chance)).toEqual(
      r.records.map((x) => x.pressure.winChance),
    );
  });

  it("writes each caster profile's bar, heals included, onto the save", () => {
    expect(profileBarSlots(undefined)).toBeUndefined();
    // Heals join the bar; one filler stays last.
    expect(
      profileBarSlots(["chain_lightning", "lightning_bolt", "fire_bolt"]),
    ).toEqual([
      "chain_lightning",
      "flash_heal",
      "lightning_bolt",
      "heal",
      "fire_bolt",
    ]);
    // Too many spells: the shortest cooldowns go, the filler stays.
    expect(
      profileBarSlots(
        ["fire_nova", "flamestrike", "combustion", "cone_of_fire", "fire_bolt"],
        4,
      ),
    ).toEqual(["fire_nova", "flamestrike", "combustion", "fire_bolt"]);
    const bars: Record<string, string[]> = {};
    for (const strategy of ["frost-caster", "balanced"] as const) {
      simulateRun(
        data,
        opts({
          strategy,
          nights: 1,
          onNightStart: (save) => {
            bars[strategy] = save.spellBar.slots.filter(Boolean);
            expect(save.spellBar.slots).toHaveLength(8);
          },
        }),
        1,
      );
    }
    expect(bars["frost-caster"]).toEqual([
      "deep_freeze",
      "frost_nova",
      "cone_of_cold",
      "flash_heal",
      "heal",
      "blizzard",
      "shadow_bolt",
    ]);
    expect(bars.balanced).not.toEqual(bars["frost-caster"]);
    simulateRun(
      data,
      opts({
        strategy: "kairos",
        nights: 1,
        onNightStart: (save) => {
          bars.kairos = save.spellBar.slots.filter(Boolean);
        },
      }),
      1,
    );
    expect(bars.kairos?.[0]).toBe("shadowform");
    expect(bars.kairos).not.toContain("ice_wall");
  });

  it("uses a fixed win rate when asked", () => {
    const always = simulateRun(
      data,
      opts({ winModel: "fixed", winRate: 1 }),
      3,
    );
    expect(always.finished).toBe(true);
    expect(always.records.every((r) => r.won)).toBe(true);
    expect(always.records).toHaveLength(data.nights.length);
    const never = simulateRun(
      data,
      opts({ winModel: "fixed", winRate: 0, maxAttempts: 5 }),
      3,
    );
    expect(never.finished).toBe(false);
    expect(never.records).toHaveLength(5);
    expect(never.records.every((r) => r.night === 1 && !r.won)).toBe(true);
    // A lost night pays loot.lostNightGoldPct of the reward.
    expect(never.records[0]!.goldEarned).toBe(
      Math.floor(
        (data.nights[0]!.rewardGold * data.loot.lostNightGoldPct) / 100,
      ),
    );
  });

  it("stops after the requested number of nights", () => {
    const run = simulateRun(
      data,
      opts({ winModel: "fixed", winRate: 1, nights: 3 }),
      1,
    );
    expect(run.finished).toBe(true);
    expect(run.records).toHaveLength(3);
  });

  it("keeps the bag and auto-sells drops on a full bag with --no-sell", () => {
    const raw = defaultRawData();
    applySetOverride(raw, "loot.inventoryCapacity=1");
    const small = loadSimData(raw);
    const run = simulateRun(
      small,
      {
        ...defaultSimOptions(small),
        strategy: "no-spend",
        sellSurplus: false,
        winModel: "fixed",
        winRate: 1,
      },
      2,
    );
    const autoSold = run.records.reduce((a, r) => a + r.autoSold, 0);
    expect(autoSold).toBeGreaterThan(0);
    expect(run.records.some((r) => r.bagCount === 1)).toBe(true);
    loadSimData(defaultRawData());
  });

  it("plays the last night again when nights exceed waves.json", () => {
    const run = simulateRun(
      data,
      opts({ winModel: "fixed", winRate: 1, nights: data.nights.length + 1 }),
      1,
    );
    expect(run.records).toHaveLength(data.nights.length + 1);
  });

  it("skips walls when buildings.json has no wall", () => {
    const raw = defaultRawData();
    raw.buildings = {};
    const noWall = loadSimData(raw);
    const run = simulateRun(
      noWall,
      { ...defaultSimOptions(noWall), strategy: "walls-first" },
      1,
    );
    expect(run.records.every((r) => r.spentWall === 0)).toBe(true);
    loadSimData(defaultRawData());
  });

  it("stops buying walls when costByLevel runs out", () => {
    const raw = defaultRawData();
    applySetOverride(raw, "buildings.wall.maxLevel=9");
    applySetOverride(raw, "buildings.wall.costByLevel=[1]");
    const d = loadSimData(raw);
    const run = simulateRun(
      d,
      {
        ...defaultSimOptions(d),
        strategy: "walls-first",
        winModel: "fixed",
        winRate: 1,
      },
      1,
    );
    expect(run.records.at(-1)!.wallLevel).toBe(1);
    loadSimData(defaultRawData());
  });

  it("cannot buy gear with no bag space, and keeps old gear with --no-sell", () => {
    const raw = defaultRawData();
    applySetOverride(raw, "loot.inventoryCapacity=0");
    const d = loadSimData(raw);
    const full = simulateRun(
      d,
      {
        ...defaultSimOptions(d),
        strategy: "gear-first",
        winModel: "fixed",
        winRate: 1,
      },
      1,
    );
    expect(full.records.every((r) => r.spentGear === 0)).toBe(true);
    loadSimData(defaultRawData());
    const keep = simulateRun(
      data,
      opts({
        strategy: "gear-first",
        sellSurplus: false,
        winModel: "fixed",
        winRate: 1,
      }),
      1,
    );
    expect(keep.records.some((r) => r.spentGear > 0)).toBe(true);
    expect(keep.records.at(-1)!.bagCount).toBeGreaterThan(0);
  });

  it("copes with empty shops", () => {
    const raw = defaultRawData();
    applySetOverride(raw, "shops.trader.itemCount=0");
    applySetOverride(raw, "shops.blacksmith.items=[]");
    const d = loadSimData(raw);
    const run = simulateRun(
      d,
      { ...defaultSimOptions(d), winModel: "fixed", winRate: 1 },
      1,
    );
    expect(run.records[0]!.shopItems).toBe(0);
    expect(run.records[0]!.traderMedianPrice).toBe(0);
    loadSimData(defaultRawData());
  });

  it("starts rarity counts at zero", () => {
    expect(Object.values(emptyRarityCounts()).every((v) => v === 0)).toBe(true);
  });

  it("buys shop upgrades and rerolls with the shop strategies", () => {
    const investor = simulateMany(
      data,
      opts({ strategy: "shop-investor" }),
      1,
      4,
    );
    const last = investor.map((r) => r.records.at(-1)!);
    expect(last.some((r) => r.traderLevel > 0 && r.blacksmithLevel > 0)).toBe(
      true,
    );
    expect(
      investor.flatMap((r) => r.records).some((r) => r.spentShops > 0),
    ).toBe(true);
    const reroller = simulateMany(data, opts({ strategy: "reroller" }), 1, 4);
    const recs = reroller.flatMap((r) => r.records);
    expect(recs.some((r) => r.rerolls > 0 && r.spentRerolls > 0)).toBe(true);
    expect(recs.every((r) => r.rerolls <= 3)).toBe(true);
  });

  it("tilts gear picks toward each profile's focus stat", () => {
    // 30 seeds: one lucky legendary chest inside a short sample can put the
    // caster ahead on EHP by drop luck alone, so average over enough runs that
    // the profile tilt decides the comparison instead of one jackpot. Every
    // night is won (fixed model) so each run is 20 nights: the tilt is about
    // gear picks, and lost-night replays only made the test slow. Two
    // strategies x 30 seeds x 20 nights is over a minute on a 2-vCPU agent
    // container, so the budget below is 90 s.
    const end = (strategy: SimOptions["strategy"]) =>
      simulateMany(
        data,
        opts({ strategy, winModel: "fixed", winRate: 1 }),
        1,
        30,
      ).map((r) => r.records.at(-1)!.powerAfter);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const tank = end("tank");
    const caster = end("spell-caster");
    expect(avg(tank.map((p) => p.ehp))).toBeGreaterThan(
      avg(caster.map((p) => p.ehp)),
    );
    expect(avg(caster.map((p) => p.spellPowerPct))).toBeGreaterThan(
      avg(tank.map((p) => p.spellPowerPct)),
    );
  }, 90_000);

  it("scores Survivor's flat mitigation, not only effective HP", () => {
    // Grit is flat reduction: it leaves `ehp` untouched, so scoring the
    // Survivor profile on ehp alone made every mitigation node a tie.
    const night = data.nights[9]!;
    const plain = playerPower(data.catalog, createEmptyGear());
    const gritty = playerPower(
      data.catalog,
      createEmptyGear(),
      DEFAULT_POWER_MODEL,
      undefined,
      {
        ...emptyAbilities(),
        gritStacks: { perStack: 2, maxStacks: 4, holdMs: 6000 },
      },
    );
    expect(gritty.ehp).toBeCloseTo(plain.ehp, 6);
    expect(gritty.flatDamageReduction).toBeGreaterThan(
      plain.flatDamageReduction,
    );
    const focus = PROFILES.survivor.focus!;
    const plainPressure = nightPressure(plain, night, 100);
    const gritPressure = nightPressure(gritty, night, 100);
    expect(focus(gritty, gritPressure)).toBeCloseTo(
      gritPressure.defenceRatio,
      10,
    );
    expect(focus(gritty, gritPressure)).toBeGreaterThan(
      focus(plain, plainPressure),
    );
  });

  it("buys no shop levels when buildings.json has none", () => {
    const raw = defaultRawData();
    applySetOverride(raw, "buildings.trader.maxLevel=0");
    applySetOverride(raw, "buildings.blacksmith.costByLevel=[]");
    // `rerollCost` is a trader-stock price, not an upgrade, and the served
    // shops price a reroll at level 0. A config with no shop levels has to drop
    // that price too, or the reroller buys stock it can never upgrade.
    applySetOverride(raw, "shops.trader.rerollCost=0");
    const noShops = loadSimData(raw);
    for (const strategy of ["shop-investor", "reroller"] as const) {
      const run = simulateRun(
        noShops,
        { ...defaultSimOptions(noShops), strategy },
        2,
      );
      expect(run.records.every((r) => r.spentShops === 0)).toBe(true);
      expect(run.records.every((r) => r.rerolls === 0)).toBe(true);
    }
    const raw2 = defaultRawData();
    delete (raw2.buildings as Record<string, unknown>).trader;
    const noTrader = loadSimData(raw2);
    const run = simulateRun(
      noTrader,
      { ...defaultSimOptions(noTrader), strategy: "shop-investor" },
      2,
    );
    expect(run.records.every((r) => r.traderLevel === 0)).toBe(true);
    loadSimData(defaultRawData());
  });

  it("has the bomb builds carry bombs, and prices them in talent picks", () => {
    const runs = (strategy: SimOptions["strategy"]) =>
      simulateMany(data, opts({ strategy }), 1, 3);
    const spent = (strategy: SimOptions["strategy"]) =>
      runs(strategy).reduce(
        (a, r) => a + r.records.reduce((b, x) => b + x.spentConsumables, 0),
        0,
      );
    expect(spent("destruction")).toBeGreaterThan(0);
    expect(spent("kairos")).toBeGreaterThan(0);
    // The same balanced plan without bombs buys none of them.
    expect(spent("blade")).toBe(0);
    // Fuse Cutter's knockback pays only on carried bombs, and carried bombs
    // are in the score, so the bomb build ranks it.
    const fuseCutter = runs("destruction").map(
      (r) => r.talents!.ranks.fuse_cutter ?? 0,
    );
    expect(fuseCutter.some((ranks) => ranks > 0)).toBe(true);
  }, 30_000);

  it("spends talent points along each profile's branch", () => {
    const picks = (strategy: SimOptions["strategy"]) =>
      simulateRun(data, opts({ strategy }), 3).talents!;
    const ranged = picks("ranged");
    expect(ranged.earned).toBeGreaterThan(1);
    expect(ranged.ranks.steady_aim).toBeGreaterThan(0);
    const caster = picks("spell-caster");
    expect(caster.ranks.grave_touch).toBeGreaterThan(0);
    const melee = picks("melee-dps");
    expect(melee.ranks.sharpened_edge).toBeGreaterThan(0);
    // The tree profiles spend in their own tree only.
    for (const [strategy, treeId] of [
      ["kairos", "kairos"],
      ["blade", "blade"],
      ["destruction", "destruction"],
      ["wager", "wager"],
      ["survivor", "survivor"],
    ] as const) {
      const ranks = picks(strategy).ranks;
      const nodes = new Set(
        data.talents.trees.find((t) => t.id === treeId)!.nodes.map((n) => n.id),
      );
      expect(Object.keys(ranks).length).toBeGreaterThan(0);
      expect(Object.keys(ranks).every((id) => nodes.has(id))).toBe(true);
    }
    // A generic profile spends until nothing is learnable in the trees it may
    // use. Row gates can leave a few points unspent (47 of 52 when the next row
    // is still locked), so the check is "no learnable node left" rather than
    // "every point spent": an allocator that stopped early would leave a node
    // it could buy.
    const leftover = picks("gear-first");
    const learnable = data.talents.trees
      .filter((tree) => (CORE_TREES as readonly string[]).includes(tree.id))
      .flatMap((tree) => tree.nodes)
      .filter((node) => canLearn(data.talents, leftover, node.id));
    expect(learnable.map((node) => node.id)).toEqual([]);
  });

  it("the wager-survivor profile turns on the All In pact", () => {
    const run = simulateRun(data, opts({ strategy: "wager-survivor" }), 1);
    const pact = data.talents.pacts.find((p) => p.id === "all_in")!;
    expect(pactRank(data.talents, run.talents!, pact)).toBe(3);
  });

  it("never learns talents with talents off, and loses more power", () => {
    const off = simulateRun(data, opts({ talents: false }), 4);
    expect(off.talents!.ranks).toEqual({});
    expect(off.talents!.earned).toBeGreaterThan(0);
    // With talents on, the learned ranks add power on top of the same gear.
    let last: SaveGame | null = null;
    const on = simulateRun(
      data,
      opts({ onNightStart: (save) => (last = structuredClone(save)) }),
      4,
    );
    expect(Object.keys(on.talents!.ranks).length).toBeGreaterThan(0);
    const save = last as unknown as SaveGame;
    const without = playerPower(data.catalog, save.gear);
    const withTalents = playerPower(
      data.catalog,
      save.gear,
      DEFAULT_POWER_MODEL,
      talentBonus(data.talents, save.talents),
    );
    expect(
      withTalents.weaponDps + withTalents.spellDps + withTalents.ehp,
    ).toBeGreaterThan(without.weaponDps + without.spellDps + without.ehp);
  });
});
