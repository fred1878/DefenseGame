import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import {
  baselineWinsByFight,
  bootstrapInterval,
  brierInterval,
  brierScore,
  carriedBoost,
  clusterBootstrapInterval,
  enemyPowerMarkdown,
  type FightOutcome,
  FIT_GRID,
  fightPairKey,
  fightQuality,
  fightSample,
  fightSummaryMarkdown,
  type FitSample,
  findRegimeShift,
  fitCalibrationOffsets,
  fitDeltaMarkdown,
  fitPowerModel,
  fitPowerModelPerRegime,
  fitWallDefenseModel,
  invalidReason,
  leaveOneNightOutCalibration,
  logLoss,
  logLossInterval,
  logitCoefficients,
  modelLogLoss,
  nightFor,
  nightTrend,
  pairedDifferenceInterval,
  sampleWinChance,
  saveBarPower,
  saveInvestment,
  savePressure,
  summarizeFights,
  summarizePerturbations,
  sweepKnob,
  sweepPredictionSpread,
  validFights,
  variantPairs,
  variantWinsByFight,
  WALL_DEFENSE_FIT_GRID,
  type WallFitSample,
  wallFitDeltaMarkdown,
  wallFitLogLoss,
  WEIGHT_GRID,
} from "./fights";
import { createEmptyGear } from "../../gear/saveGear";
import { emptyAbilities } from "../../talents/talentAbilities";
import { DEFAULT_POWER_MODEL, nightPressure, playerPower } from "./power";
import { defaultRawData, loadSimData } from "./simData";
import { DEFAULT_WALL_DEFENSE_MODEL } from "./wallDefensePower";

const data = loadSimData(defaultRawData());

describe("fights", () => {
  it("counts carried potions and bombs", () => {
    const save = createNewSave();
    const heal = Object.entries(data.consumables.items).find(
      ([, d]) => d.kind === "heal",
    )![0];
    const bomb = Object.entries(data.consumables.items).find(
      ([, d]) => d.kind !== "heal",
    )![0];
    save.consumables = { [heal]: 2, [bomb]: 1, nope: 3, [`${heal}`]: 2 };
    const boost = carriedBoost(data, {
      ...save,
      consumables: { ...save.consumables, empty: 0 },
    });
    expect(boost.healHp).toBe(2 * (data.consumables.items[heal]!.healHp ?? 0));
    expect(boost.bombDamage).toBe(
      data.consumables.items[bomb]!.bomb?.damage ?? 0,
    );
    expect(boost.bombCount).toBe(1);
    expect(boost.bombKnockbackWu).toBe(
      data.consumables.items[bomb]!.bomb?.knockbackWu,
    );
    expect(carriedBoost(data, { ...save, consumables: { [heal]: 0 } })).toEqual(
      {
        healHp: 0,
        bombDamage: 0,
        bombCount: 0,
      },
    );
  });

  it("clamps nights and builds a pressure / sample for a save", () => {
    expect(nightFor(data, 0).night).toBe(1);
    expect(nightFor(data, 999).night).toBe(data.nights.length);
    const save = createNewSave();
    const p = savePressure(data, save, DEFAULT_POWER_MODEL);
    expect(p.winChance).toBeGreaterThan(0);
    const s = fightSample(data, save);
    expect(s.night.night).toBe(save.night);
    expect(s.wallHpMax).toBe(save.townWallHpMax);
    // The save's own bar: a different bar is a different DPS read.
    const bar = { ...save, spellBar: { ...save.spellBar, slots: [] } };
    expect(saveBarPower(data, bar).offenceDps).toBeLessThan(
      saveBarPower(data, save).offenceDps,
    );
  });

  it("applies noMelee to fight power but keeps Bone Choir ally damage", () => {
    const save = createNewSave();
    save.talents = {
      ...save.talents,
      ranks: { ...save.talents.ranks, grave_gift: 1, spirit_caller: 1 },
    };
    const normal = saveBarPower(data, save);
    const caster = saveBarPower(data, save, undefined, "spell-caster");
    expect(caster.weaponDps).toBe(0);
    expect(caster.meleeDps).toBe(0);
    expect(caster.rangedDps).toBe(0);
    expect(caster.procDps).toBe(0);
    expect(caster.meleeBest).toBe(false);
    expect(caster.allyDps).toBeCloseTo(normal.allyDps, 8);
    expect(caster.allyDps).toBeGreaterThan(0);
    expect(caster.offenceDps).toBeCloseTo(caster.spellDps + caster.allyDps, 8);
    // A bar/school suffix reads the base profile; unknown and non-caster
    // profiles keep their melee.
    const suffixed = saveBarPower(data, save, undefined, "spell-caster/frost");
    expect(suffixed.weaponDps).toBe(0);
    expect(suffixed.allyDps).toBeCloseTo(normal.allyDps, 8);
    expect(
      saveBarPower(data, save, undefined, "unknown").weaponDps,
    ).toBeCloseTo(normal.weaponDps, 8);
    expect(
      saveBarPower(data, save, undefined, "balanced").weaponDps,
    ).toBeCloseTo(normal.weaponDps, 8);
    const sample = fightSample(data, save, "spell-caster");
    expect(sample.power.weaponDps).toBe(0);
    expect(sample.power.allyDps).toBeGreaterThan(0);
    const pressure = savePressure(
      data,
      save,
      DEFAULT_POWER_MODEL,
      "spell-caster",
    );
    expect(pressure.winChance).toBeGreaterThan(0);
    expect(
      savePressure(data, save, DEFAULT_POWER_MODEL, "spell-caster").winChance,
    ).not.toBe(
      savePressure(data, save, DEFAULT_POWER_MODEL, "unknown").winChance,
    );
  });

  it("scores and summarises outcomes", () => {
    const rows: FightOutcome[] = [
      { night: 1, strategy: "a", tier: "p50", predicted: 0.9, won: true },
      { night: 1, strategy: "b", tier: "p50", predicted: 0.2, won: false },
      { night: 2, strategy: "a", tier: "p50", predicted: 0, won: true },
    ];
    expect(logLoss(rows)).toBeGreaterThan(0);
    expect(Number.isFinite(logLoss(rows))).toBe(true);
    expect(logLoss([])).toBe(0);
    expect(brierScore(rows)).toBeCloseTo((0.01 + 0.04 + 1) / 3);
    expect(brierScore([])).toBe(0);
    const s = summarizeFights(rows);
    expect(s.fights).toBe(3);
    expect(s.overall.wins).toBe(2);
    expect(s.byNight.map((c) => c.night)).toEqual([1, 2]);
    expect(s.byStrategy.map((c) => c.strategy)).toEqual(["a", "b"]);
    expect(s.byNightStrategy).toHaveLength(3);
    // Residuals are predicted minus real, so they read as a signed bias.
    expect(s.overall.real).toBeCloseTo(2 / 3);
    expect(s.overall.residual).toBeCloseTo((0.9 + 0.2 + 0) / 3 - 2 / 3);
    expect(s.byNight[0]!.real).toBeCloseTo(0.5);
    expect(s.byNight[0]!.residual).toBeCloseTo(0.55 - 0.5);
    expect(s.byNight[1]!.residual).toBeCloseTo(-1);
    const md = fightSummaryMarkdown(s);
    // 90% predicted where the fight was won: the model was 10 points shy.
    expect(md).toContain("| 1 | a | 1 | 90% | 100% | -10 pts |");
    expect(md).toContain("| Night | Fights | Predicted | Real | Residual |");
    expect(md).toContain("| Strategy | Fights | Predicted | Real | Residual |");
    expect(md).toContain("Residuals (predicted minus real):");
    expect(fightSummaryMarkdown(summarizeFights([]))).toContain("real –");
  });

  it("reads the step in what ends a fight", () => {
    const rows: FightOutcome[] = [];
    for (const night of [1, 2, 3, 4]) {
      const late = night >= 3;
      for (let i = 0; i < 20; i++) {
        // A tank holds both regimes; a glass build wins the first two and
        // then loses every night with its wall gone.
        rows.push({
          night,
          strategy: "tank",
          tier: "p50",
          predicted: 0.8,
          won: true,
        });
        rows.push({
          night,
          strategy: "glass",
          tier: "p50",
          predicted: 0.8,
          won: !late && i < 12,
          ...(late
            ? { endedOn: "wall" as const }
            : i >= 12
              ? { endedOn: "player" as const }
              : {}),
        });
      }
    }
    const s = summarizeFights(rows);
    // Nights 1-2 only ever lost to the player, nights 3-4 only to the wall.
    expect(s.regimeShift).toEqual({
      before: 2,
      after: 3,
      wallShareBefore: 0,
      wallShareAfter: 1,
      realBefore: 0.8,
      realAfter: 0.5,
    });
    expect(s.byRegime.map((r) => r.strategy)).toEqual(["glass", "tank"]);
    const [glass, tank] = s.byRegime;
    expect(glass!.before.real).toBeCloseTo(0.6);
    expect(glass!.after.real).toBe(0);
    expect(glass!.deltaReal).toBeCloseTo(-0.6);
    // Six fights' worth of noise would not reach |z| 2; this does.
    expect(glass!.z).toBeLessThan(-4);
    expect(tank!.deltaReal).toBe(0);
    expect(tank!.z).toBe(0);
    // A night with one loss is not a 100% wall share.
    const thin = rows.map((r) =>
      r.night === 3 && r.strategy === "glass" ? { ...r, won: true } : r,
    );
    expect(findRegimeShift(summarizeFights(thin).byNight)?.before).not.toBe(3);
    const md = fightSummaryMarkdown(s);
    expect(md).toContain("| Night | Losses | Wall fell | Player died |");
    expect(md).toContain("| 1 | 8 | 0 | 8 |");
    expect(md).toContain("| 3 | 20 | 20 | 0 |");
    expect(md).toContain("Regime shift at 2 → 3:");
    expect(md).toContain("| glass | 60% | 0% | -60 pts | -5.9 |");
    // No final frame in the rows: no cause table and no shift at all.
    const old: FightOutcome[] = rows.map((r) => ({
      night: r.night,
      strategy: r.strategy,
      tier: r.tier,
      predicted: r.predicted,
      won: r.won,
    }));
    const before = summarizeFights(old);
    expect(before.regimeShift).toBeNull();
    expect(before.byRegime).toEqual([]);
    expect(fightSummaryMarkdown(before)).not.toContain("Wall fell");
  });

  it("reads the ratio exponents as log-odds coefficients", () => {
    const c = logitCoefficients({ ...DEFAULT_POWER_MODEL, steepness: 2 });
    expect(c.offenceWeight).toBeCloseTo(2 * DEFAULT_POWER_MODEL.offenceWeight);
    expect(c.defenceWeight).toBeCloseTo(2 * DEFAULT_POWER_MODEL.defenceWeight);
    expect(c.wallWeight).toBeCloseTo(2 * DEFAULT_POWER_MODEL.wallWeight);
    // The fit can drop a ratio entirely (no 0.1 floor on the wall), and 0 is
    // the floor of the grid: the negative half did not improve held-out log
    // loss, so a fit at 0 is the edge of the search again.
    expect(WEIGHT_GRID).toContain(0);
    expect(Math.min(...WEIGHT_GRID)).toBe(0);
    // Steepness is a scale on all three weights, not a direction: the fit
    // keeps the start model's value and searches the coefficients instead.
    expect(FIT_GRID.steepness).toBeUndefined();
  });

  it("reads steepness as a scale on the coefficients", () => {
    const save = createNewSave();
    const sample = { ...fightSample(data, save), won: true };
    const samples = [sample, { ...sample, won: false }];
    const model = { ...DEFAULT_POWER_MODEL, steepness: 2 };
    const halved = {
      ...model,
      steepness: 1,
      offenceWeight: model.offenceWeight * 2,
      defenceWeight: model.defenceWeight * 2,
      wallWeight: model.wallWeight * 2,
    };
    expect(modelLogLoss(samples, halved)).toBeCloseTo(
      modelLogLoss(samples, model),
      9,
    );
    // Not a searched knob: the fit never moves it off the start model.
    expect(fitPowerModel(samples, model).model.steepness).toBe(2);
  });

  it("sweeps one knob with every other knob pinned", () => {
    const save = createNewSave();
    const base = fightSample(data, save);
    // A frost bar has real control uptime, so the crowd-control term moves
    // the prediction (the starting bar has none).
    // Control reaches the win chance only through the defence ratio, so the
    // sweep needs a model that weights it: the shipped default fits
    // `defenceWeight` at 0 (unidentified, not measured), where the whole
    // defence side is multiplied away and every value would read the same.
    const model = { ...DEFAULT_POWER_MODEL, defenceWeight: 0.5 };
    const power = playerPower(
      data.catalog,
      createEmptyGear(),
      model,
      undefined,
      emptyAbilities(),
      ["frost_nova", "deep_freeze", "cone_of_cold", "blizzard"],
    );
    const truth = { ...model, crowdControl: 0 };
    const samples: FitSample[] = [1, 5, 10, 15, 20].map((night) => {
      const def = nightFor(data, night);
      return {
        ...base,
        power,
        night: def,
        won: nightPressure(power, def, base.wallHpMax, truth).winChance > 0.5,
      };
    });
    const rows = sweepKnob(samples, model, "crowdControl", [0, 0.3, 1]);
    expect(rows.map((r) => r.value)).toEqual([0, 0.3, 1]);
    expect(rows[0]!.fights).toBe(5);
    // The first value is the baseline the deltas are measured from.
    expect(rows[0]!.deltaLogLoss).toBe(0);
    expect(rows[0]!.real).toBeCloseTo(
      samples.filter((s) => s.won).length / samples.length,
    );
    // Pricing control can only raise a build's defence ratio.
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i]!.predicted).toBeGreaterThan(rows[i - 1]!.predicted);
      expect(rows[i]!.fights).toBe(rows[0]!.fights);
    }
    // With `defenceWeight: 0` the same sweep cannot move a prediction at all:
    // the defence ratio is out of the power ratio, which is what made the
    // rangedThreat sweep read 0.573 at every value. The shipped default now
    // prices defence (0.2), so the check pins the weight, not the model.
    const inert = sweepKnob(
      samples,
      { ...DEFAULT_POWER_MODEL, defenceWeight: 0 },
      "crowdControl",
      [0, 0.3, 1],
    );
    expect(sweepPredictionSpread(inert)).toBeLessThan(1e-9);
    for (const r of inert) expect(r.logLoss).toBeCloseTo(inert[0]!.logLoss, 9);
  });

  it("fits the three ratios independently", () => {
    const save = createNewSave();
    const base = fightSample(data, save);
    // Outcomes follow the wall ratio alone, so the fit must raise the wall
    // coefficient instead of inheriting a hand-set weight.
    const truth = {
      ...DEFAULT_POWER_MODEL,
      offenceWeight: 0,
      defenceWeight: 0,
      wallWeight: 1,
      steepness: 1,
    };
    const samples: FitSample[] = [1, 3, 8, 15, 20].flatMap((night) =>
      [10, 60, 240, 900].map((wall) => {
        const s = { ...base, power: base.power, wallHpMax: wall };
        const nightDef = nightFor(data, night);
        return {
          ...s,
          night: nightDef,
          won: nightPressure(s.power, nightDef, wall, truth).winChance > 0.5,
        };
      }),
    );
    const fit = fitPowerModel(samples, DEFAULT_POWER_MODEL, {}, 3);
    expect(fit.logLoss).toBeLessThanOrEqual(fit.startLogLoss);
    expect(fit.model.wallWeight).toBeGreaterThan(
      DEFAULT_POWER_MODEL.wallWeight,
    );
    expect(fit.coefficients.wallWeight).toBeCloseTo(
      fit.model.wallWeight * fit.model.steepness,
    );
  });

  it("holds a pinned ratio weight instead of searching it", () => {
    const save = createNewSave();
    const base = fightSample(data, save);
    // Every fight in the sample is lost by a build whose offence ratio is well
    // above 1, so the only way to score better is to price that offence at
    // zero: the weight runs to the bottom of its grid. That is the degenerate
    // corner `fit` refuses to commit.
    const samples: FitSample[] = [7, 12, 16, 20].map((night) => ({
      ...base,
      power: { ...base.power, weaponDps: base.power.weaponDps * 1000 },
      night: nightFor(data, night),
      won: false,
    }));
    const free = fitPowerModel(samples, DEFAULT_POWER_MODEL, {}, 3);
    expect(free.model.offenceWeight).toBe(0);
    const held = fitPowerModel(samples, DEFAULT_POWER_MODEL, {}, 3, [
      "offenceWeight",
    ]);
    expect(held.model.offenceWeight).toBe(DEFAULT_POWER_MODEL.offenceWeight);
    // A pinned weight is a choice, not an edge the data failed to pull away
    // from, so it is not reported as at-bound.
    expect(held.atBound).not.toContain(
      `offenceWeight=${DEFAULT_POWER_MODEL.offenceWeight}`,
    );
  });

  it("fits each regime on its own nights", () => {
    const save = createNewSave();
    const base = fightSample(data, save);
    // Early nights are lost to the wall and late nights to the player, so the
    // fit must split at that step instead of averaging the two regimes.
    const samples = [7, 8, 9, 14, 15, 16].flatMap((night) =>
      [40, 90, 240, 640].map((wall, i) => {
        const def = nightFor(data, night);
        return {
          ...base,
          night: def,
          wallHpMax: wall,
          won: i < 1,
          endedOn: (night < 12 ? "wall" : "player") as "wall" | "player",
        };
      }),
    );
    const fit = fitPowerModelPerRegime(samples, DEFAULT_POWER_MODEL, {}, 2);
    expect(fit).not.toBeNull();
    expect(fit!.shift.before).toBe(9);
    expect(fit!.shift.after).toBe(14);
    for (const side of [fit!.before, fit!.after]) {
      expect(side).not.toBeNull();
      // Coordinate descent starts at the start model, so neither side can be
      // worse than it on its own nights.
      expect(side!.logLoss).toBeLessThanOrEqual(side!.startLogLoss);
    }
  });

  it("fits model knobs to reduce log loss", () => {
    const save = createNewSave();
    const easy = { ...fightSample(data, save), won: true };
    const hard = {
      ...fightSample(data, { ...save, night: data.nights.length }),
      won: false,
    };
    const samples = [easy, easy, hard, hard];
    const start = { ...DEFAULT_POWER_MODEL, steepness: 2 };
    const r = fitPowerModel(samples, start, { steepness: [2, 8] }, 3);
    expect(r.logLoss).toBeLessThanOrEqual(r.startLogLoss);
    expect(r.logLoss).toBeCloseTo(modelLogLoss(samples, r.model));
    // Nothing to improve: stops after the first pass.
    const again = fitPowerModel(samples, r.model, {}, 5);
    expect(again.logLoss).toBeCloseTo(r.logLoss);
    expect(fitPowerModel(samples, start).logLoss).toBeLessThanOrEqual(
      r.startLogLoss,
    );
  });

  it("reads the win-rate trend over nights", () => {
    const rows = [
      { night: 1, won: true },
      { night: 1, won: true },
      { night: 3, won: false },
      { night: 3, won: false },
    ];
    const t = nightTrend(rows);
    expect(t.firstNight).toBe(1);
    expect(t.lastNight).toBe(3);
    // 100% at night 1 and 0% at night 3: −50 win points a night.
    expect(t.slope).toBeCloseTo(-50);
    expect(t.se).not.toBeNull();
    expect(nightTrend([]).se).toBeNull();
    expect(nightTrend([{ night: 2, won: true }])).toMatchObject({
      slope: 0,
      se: null,
    });
  });

  it("summarises a one-covariate perturbation by night", () => {
    const rows: FightOutcome[] = [];
    for (const night of [1, 2, 3]) {
      // The baseline wins every fight; the wall hurts one more night of the
      // same save than the baseline does.
      rows.push({
        night,
        strategy: "balanced",
        tier: "p50",
        predicted: 0,
        won: true,
        variant: "baseline",
        source: `s${night}`,
      });
      rows.push({
        night,
        strategy: "balanced",
        tier: "p50",
        predicted: 0,
        won: night < 3,
        variant: "wall×1.5",
        source: `s${night}`,
      });
    }
    // The source run itself: a baseline that replays the same fight agrees.
    const source = rows.filter((r) => r.variant === "baseline");
    const s = summarizePerturbations(rows, "baseline", source);
    expect(s).not.toBeNull();
    expect(s!.reproduced).toEqual({ agree: 3, total: 3 });
    expect(s!.baseline.paired).toBeNull();
    expect(s!.baseline.real).toBe(1);
    expect(s!.baseline.trend.slope).toBe(0);
    expect(s!.variants.map((v) => v.variant)).toEqual(["wall×1.5"]);
    const v = s!.variants[0]!;
    expect(v.real).toBeCloseTo(2 / 3);
    expect(v.trend.slope).toBeCloseTo(-50);
    // Paired save by save: the variant lost two of the baseline's wins.
    expect(v.paired).not.toBeNull();
    expect(v.paired!.pairs).toBe(3);
    expect(v.paired!.won).toBe(0);
    expect(v.paired!.lost).toBe(1);
    expect(v.paired!.slope).toBeCloseTo(-50);
    expect(s!.baseline.trend.slope).toBeGreaterThan(v.paired!.slope);
    // Without the source run's result the pairs are not read at all.
    const unread = summarizePerturbations(rows)!;
    expect(unread.reproduced).toEqual({ agree: 0, total: 0 });
    expect(unread.variants[0]!.paired).toBeNull();
    // A source save the baseline replayed differently is a different fight,
    // so every paired slope is withheld rather than read as a clean pair.
    const flipped = source.map((r) =>
      r.night === 2 ? { ...r, won: !r.won } : r,
    );
    const partial = summarizePerturbations(rows, "baseline", flipped)!;
    expect(partial.reproduced).toEqual({ agree: 2, total: 3 });
    expect(partial.variants[0]!.paired).toBeNull();
    expect(summarizePerturbations([])).toBeNull();
    expect(summarizePerturbations([rows[1]!])).toBeNull();
  });

  it("pairs the source run with each build, not just its night and tier", () => {
    // Two builds share every night and tier, and in each cell one won the
    // fight the other lost. Keyed by night and tier alone the second row stood
    // for both, so half the saves "reproduced" only by being read against the
    // other build's outcome.
    const rows: FightOutcome[] = [];
    const source: FightOutcome[] = [];
    for (const night of [18, 19]) {
      for (const tier of ["p10", "p90"]) {
        for (const strategy of ["balanced", "tank"]) {
          const won = strategy === "balanced";
          source.push({ night, strategy, tier, predicted: 0, won });
          rows.push({
            night,
            strategy,
            tier,
            predicted: 0,
            won,
            variant: "baseline",
            source: `${strategy}/${tier}/${night}`,
          });
        }
      }
    }
    const s = summarizePerturbations(rows, "baseline", source)!;
    expect(s.reproduced).toEqual({ agree: 8, total: 8 });
    // One source fight flipped: exactly one save is reported as not repeated.
    const flipped = source.map((r) =>
      r.night === 19 && r.strategy === "tank" && r.tier === "p90"
        ? { ...r, won: !r.won }
        : r,
    );
    expect(
      summarizePerturbations(rows, "baseline", flipped)!.reproduced,
    ).toEqual({ agree: 7, total: 8 });
  });

  it("pairs repeated fights by save and repeat, not by the last row", () => {
    // One save played twice: the baseline wins repeat 1 and loses repeat 2;
    // the variant flips both. Keyed by source alone the last row overwrote
    // the first, so the two repeats would pair against the wrong fight.
    const row = (
      rep: number,
      won: boolean,
      variant = "baseline",
    ): FightOutcome => ({
      night: 10,
      strategy: "balanced",
      tier: "p50",
      predicted: 0.5,
      won,
      variant,
      source: "s1",
      rep,
    });
    const rows: FightOutcome[] = [
      row(1, true),
      row(2, false),
      row(1, false, "enemy grunt@10×2"),
      row(2, true, "enemy grunt@10×2"),
    ];
    expect(fightPairKey("s1", 1)).toBe("s1#1");
    expect(fightPairKey("s1", 2)).toBe("s1#2");
    expect(fightPairKey("s1")).toBe("s1#1");
    const baseline = baselineWinsByFight(rows);
    expect([...baseline.entries()].sort()).toEqual([
      ["s1#1", true],
      ["s1#2", false],
    ]);
    expect(variantPairs(rows, "enemy grunt@10×2", baseline)).toEqual([
      { base: true, variant: false, source: "s1" },
      { base: false, variant: true, source: "s1" },
    ]);
    const wins = variantWinsByFight(rows);
    expect(wins.get("enemy grunt@10×2")?.get("s1#1")).toBe(false);
    expect(wins.get("enemy grunt@10×2")?.get("s1#2")).toBe(true);
    // The summary pairs each repeat with its own baseline fight: one win and
    // one loss flipped, so the paired slope is 0. The source run has one
    // result per save, so only repeat 1 is checked as its reproduction.
    const source: FightOutcome[] = [
      {
        night: 10,
        strategy: "balanced",
        tier: "p50",
        predicted: 0.5,
        won: true,
      },
    ];
    const s = summarizePerturbations(rows, "baseline", source)!;
    expect(s.reproduced).toEqual({ agree: 1, total: 1 });
    expect(s.variants[0]!.paired).toMatchObject({
      pairs: 2,
      won: 1,
      lost: 1,
      slope: 0,
    });
  });

  it("resamples whole source saves so repeats do not narrow the interval", () => {
    // Cluster A has nine rows at 0, cluster B has one row at 1. Resampling
    // rows keeps the mean near 0.1; resampling the two clusters can draw B
    // twice, so the interval has to reach 1.
    type Row = { cluster: string; y: number };
    const rows: Row[] = [
      ...Array.from({ length: 9 }, () => ({ cluster: "a", y: 0 })),
      { cluster: "b", y: 1 },
    ];
    const mean = (sample: readonly Row[]) =>
      sample.reduce((sum, r) => sum + r.y, 0) / sample.length;
    const row = bootstrapInterval(rows, mean, { resamples: 2000, seed: 1 });
    const cluster = clusterBootstrapInterval(rows, (r) => r.cluster, mean, {
      resamples: 2000,
      seed: 1,
    });
    expect(row).not.toBeNull();
    expect(cluster).not.toBeNull();
    expect(row!.hi).toBeLessThan(0.5);
    expect(cluster!.hi).toBe(1);
    expect(clusterBootstrapInterval<Row>([], () => "a", mean)).toBeNull();
  });

  it("drops telemetry that says the fight did not happen", () => {
    const rows: FightOutcome[] = [
      { night: 7, strategy: "a", tier: "p50", predicted: 0.5, won: true },
      {
        night: 7,
        strategy: "a",
        tier: "p50",
        predicted: 0.5,
        won: false,
        timedOut: true,
      },
      {
        night: 7,
        strategy: "a",
        tier: "p50",
        predicted: 0.5,
        won: true,
        alive: 0,
      },
      {
        night: 7,
        strategy: "a",
        tier: "p50",
        predicted: 0.5,
        won: true,
        damage: 0,
      },
      {
        night: 7,
        strategy: "a",
        tier: "p50",
        predicted: 0.5,
        won: true,
        seconds: 0.8,
      },
      {
        night: 7,
        strategy: "a",
        tier: "p50",
        predicted: 0.5,
        won: false,
        damage: 0,
        seconds: 40,
      },
    ];
    expect(rows.map(invalidReason)).toEqual([
      null,
      "timeout",
      "no-enemies",
      "no-damage",
      "instant",
      null,
    ]);
    // A loss with nothing dealt and a long fight is still a fight.
    expect(validFights(rows)).toHaveLength(2);
    expect(fightQuality(rows)).toEqual({
      total: 6,
      kept: 2,
      dropped: { timeout: 1, "no-enemies": 1, "no-damage": 1, instant: 1 },
    });
    const s = summarizeFights(rows);
    expect(s.fights).toBe(2);
    expect(s.overall.wins).toBe(1);
    const md = fightSummaryMarkdown(s);
    expect(md).toContain("Dropped 4 of 6 recorded fights before scoring");
    expect(md).toContain("1 hit the time cap");
    // An older run without the telemetry is kept, not dropped.
    expect(
      fightSummaryMarkdown(
        summarizeFights([
          { night: 7, strategy: "a", tier: "p50", predicted: 0.5, won: true },
        ]),
      ),
    ).not.toContain("Dropped");
  });

  it("reads a log-loss difference against its own noise", () => {
    const rows: FightOutcome[] = [];
    for (let i = 0; i < 60; i++) {
      rows.push({
        night: 7 + (i % 14),
        strategy: "a",
        tier: "p50",
        predicted: i % 3 === 0 ? 0.8 : 0.5,
        won: i % 2 === 0,
      });
    }
    const ci = logLossInterval(rows, { resamples: 400 });
    expect(ci).not.toBeNull();
    expect(ci!.lo).toBeLessThanOrEqual(logLoss(rows));
    expect(ci!.hi).toBeGreaterThanOrEqual(logLoss(rows));
    expect(ci!.confidence).toBe(0.95);
    // Deterministic for a seed, so a committed report can be reproduced.
    expect(logLossInterval(rows, { resamples: 400 })).toEqual(ci);
    expect(logLossInterval([])).toBeNull();
    expect(
      bootstrapInterval(rows, (sample) => sample.length, {
        resamples: 50,
      }),
    ).toMatchObject({ lo: 60, hi: 60 });
    expect(brierInterval(rows, { resamples: 200 })).not.toBeNull();
    // Paired: the second model is better on every fight, so the change is
    // negative and its interval stays below zero.
    const better = rows.map((r) => ({
      ...r,
      predicted: r.won ? 0.9 : 0.1,
    }));
    const delta = pairedDifferenceInterval(rows, better, { resamples: 300 });
    expect(delta).not.toBeNull();
    expect(delta!.lo).toBeGreaterThan(0);
    expect(pairedDifferenceInterval([], [])).toBeNull();
    const fit = summarizeFights(rows, { resamples: 200 });
    expect(fit.logLossInterval).not.toBeNull();
    expect(fit.brierInterval).not.toBeNull();
    expect(fightSummaryMarkdown(fit)).toContain("Log loss 0.");
    expect(fightSummaryMarkdown(fit)).toContain("95% CI");
  });

  it("prints a refit's coefficient changes", () => {
    const start = { ...DEFAULT_POWER_MODEL, wallWeight: 0.1 };
    const fitted = { ...start, wallWeight: 0.5, offenceWeight: 1.2 };
    const md = fitDeltaMarkdown(start, fitted, ["wallWeight=0.5"]);
    expect(md).toContain("| Knob | Start | Fitted | Change | At edge |");
    expect(md).toContain("| wallWeight | 0.1 | 0.5 | +0.4 | yes |");
    expect(md).toContain("| offenceWeight |");
    // Every numeric knob is listed, changed or not.
    const knobs = md.split("\n").filter((l) => l.startsWith("| ")).length - 1;
    const numeric = Object.values(start).filter(
      (v) => typeof v === "number",
    ).length;
    expect(knobs).toBe(numeric);
  });

  it("fits a shrunk log-odds offset per night and strategy", () => {
    const base = fightSample(data, createNewSave());
    const model = {
      ...DEFAULT_POWER_MODEL,
      nightOffsets: {},
      strategyOffsets: {},
    };
    const samples: FitSample[] = [1, 3].flatMap((night) => {
      const def = { ...base.night, night };
      return [0, 1, 2].flatMap((reps) => [
        {
          ...base,
          night: def,
          strategy: "alpha",
          won: reps < 3,
        },
        {
          ...base,
          night: def,
          strategy: "beta",
          won: reps >= 3,
        },
      ]);
    });
    const fit = fitCalibrationOffsets(samples, model, {
      nightLambda: 4,
      strategyLambda: 2,
    });
    expect(fit.logLoss).toBeLessThan(fit.startLogLoss);
    expect(fit.strategies.alpha!).toBeGreaterThan(fit.strategies.beta!);
    // Night 2 was not played: it interpolates between nights 1 and 3.
    expect(fit.nights["2"]).toBeCloseTo(
      (fit.nights["1"]! + fit.nights["3"]!) / 2,
      10,
    );
    // A stronger ridge shrinks the same offsets toward zero.
    const shrunk = fitCalibrationOffsets(samples, model, {
      nightLambda: 400,
      strategyLambda: 400,
    });
    expect(Math.abs(shrunk.strategies.alpha!)).toBeLessThan(
      Math.abs(fit.strategies.alpha!),
    );
    // No samples: nothing to fit, no offsets.
    expect(fitCalibrationOffsets([], model)).toMatchObject({
      nights: {},
      strategies: {},
      logLoss: 0,
    });
  });

  it("applies strategy steepness when fitting calibration offsets", () => {
    const base = fightSample(data, createNewSave());
    const model = {
      ...DEFAULT_POWER_MODEL,
      nightOffsets: {},
      strategyOffsets: {},
      strategySteepness: { "frost-caster": 1.35 },
    };
    const samples: FitSample[] = [1, 3].flatMap((night) => {
      const def = { ...base.night, night };
      return [0, 1, 2].flatMap((reps) => [
        { ...base, night: def, strategy: "frost-caster", won: reps < 1 },
        { ...base, night: def, strategy: "spell-caster", won: reps >= 1 },
      ]);
    });
    const fit = fitCalibrationOffsets(samples, model, {
      nightLambda: 4,
      strategyLambda: 1,
    });
    expect(fit.logLoss).toBeLessThan(fit.startLogLoss);
    // The stored offsets are in the strategy's steepness-scaled log-odds, so
    // scoring the fitted model reproduces the fit's reported log loss.
    const fitted = {
      ...model,
      nightOffsets: fit.nights,
      strategyOffsets: fit.strategies,
    };
    expect(modelLogLoss(samples, fitted)).toBeCloseTo(fit.logLoss, 10);
  });

  it("checks the night ridge on held-out nights", () => {
    const base = fightSample(data, createNewSave());
    const model = {
      ...DEFAULT_POWER_MODEL,
      nightOffsets: {},
      strategyOffsets: {},
    };
    const samples: FitSample[] = [1, 2, 3].flatMap((night) => {
      const def = { ...base.night, night };
      return [0, 1, 2, 3].flatMap((reps) => [
        {
          ...base,
          night: def,
          strategy: "alpha",
          won: reps === 0,
        },
        {
          ...base,
          night: def,
          strategy: "beta",
          won: reps > 0,
        },
      ]);
    });
    const cv = leaveOneNightOutCalibration(samples, model, {
      nightLambdas: [null, 1, 4],
      strategyLambda: 2,
    });
    expect(cv.folds).toBe(3);
    expect(cv.rows).toHaveLength(3);
    expect(cv.rows[0]!.nightLambda).toBeNull();
    for (const row of cv.rows) {
      expect(row.nights).toHaveLength(3);
      expect(row.logLoss).toBeGreaterThanOrEqual(0);
      expect(row.baseLogLoss).toBeGreaterThan(0);
      expect(Number.isFinite(row.logLoss)).toBe(true);
    }
    expect(cv.rows.some((row) => row.nightLambda === cv.bestNightLambda)).toBe(
      true,
    );
    // A strategy-only fit leaves the night map empty.
    expect(
      fitCalibrationOffsets(samples, model, { skipNights: true }).nights,
    ).toEqual({});
  });

  it("scores one fight sample the way the report does", () => {
    const fit: FitSample = { ...fightSample(data, createNewSave()), won: true };
    const chance = sampleWinChance(fit, DEFAULT_POWER_MODEL);
    expect(chance).toBe(
      nightPressure(
        fit.power,
        fit.night,
        fit.wallHpMax,
        DEFAULT_POWER_MODEL,
        fit.boost,
      ).winChance,
    );
    expect(chance).toBeGreaterThan(0);
    expect(chance).toBeLessThan(1);
  });

  it("reads a sweep's prediction spread, which log loss hides", () => {
    const row = (value: number, predicted: number) => ({
      value,
      fights: 2,
      logLoss: 0.5,
      deltaLogLoss: 0,
      logLossInterval: { lo: 0.4, hi: 0.6, confidence: 0.95 },
      predicted,
      real: 0.5,
    });
    expect(sweepPredictionSpread([])).toBe(0);
    expect(sweepPredictionSpread([row(1, 0.4)])).toBe(0);
    expect(sweepPredictionSpread([row(1, 0.4), row(2, 0.4)])).toBe(0);
    // The rangedThreat sweep's own numbers: 19% more threat moved the
    // prediction 0.7 points and log loss 0.00004 — flat at three decimals,
    // not inert.
    expect(
      sweepPredictionSpread([row(1, 0.7659), row(2.5, 0.7585)]),
    ).toBeCloseTo(0.0074, 4);
  });

  it("ranks a save by what it carries, not by the model", () => {
    expect(saveInvestment(createNewSave())).toBe(0);
    const carried = {
      gear: { items: [{ itemLevel: 3 }, { itemLevel: 4 }] },
    } as unknown as Parameters<typeof saveInvestment>[0];
    expect(saveInvestment(carried)).toBe(7);
  });
});

describe("enemyPowerMarkdown", () => {
  const fight = (enemies?: FightOutcome["enemies"]): FightOutcome => ({
    night: 10,
    strategy: "balanced",
    tier: "p50",
    predicted: 0.8,
    won: true,
    ...(enemies ? { enemies } : {}),
  });

  it("sums each enemy's bodies, damage and time on the map", () => {
    const md = enemyPowerMarkdown([
      fight({
        grunt: {
          spawned: 2,
          hits: 3,
          playerDamage: 30,
          wallDamage: 10,
          aliveSec: 8,
        },
      }),
      fight({
        grunt: {
          spawned: 1,
          hits: 1,
          playerDamage: 12,
          wallDamage: 4,
          aliveSec: 4,
        },
        reaver: {
          spawned: 1,
          hits: 1,
          playerDamage: 20,
          wallDamage: 0,
          aliveSec: 2,
        },
      }),
    ]);
    const lines = md.split("\n");
    expect(lines[0]).toContain("Player dmg/body");
    // 4 hits / 42 player / 14 wall over 3 bodies, 12 s alive. Sorted by damage dealt.
    expect(lines[2]).toBe("| grunt | 2 | 3 | 1.3 | 14.0 | 4.7 | 4.0 | 4.7 |");
    expect(lines[3]).toBe("| reaver | 1 | 1 | 1.0 | 20.0 | 0.0 | 2.0 | 10.0 |");
  });

  it("is empty when no row carries the tally", () => {
    expect(enemyPowerMarkdown([])).toBe("");
    expect(enemyPowerMarkdown([fight()])).toBe("");
  });
});

describe("wall model fit", () => {
  it("fits wall knobs on real-fight samples, honours pins and reports bounds", () => {
    const base = fightSample(data, createNewSave());
    const samples: WallFitSample[] = [1, 5, 10, 20].flatMap((night) =>
      [1, 6, 10].map((wallLevel) => ({
        ...base,
        night: nightFor(data, night),
        won: wallLevel >= 6,
        wallLevel,
        ...(wallLevel === 10 ? { wallChoices: { wall_sentry: 1 } } : {}),
      })),
    );
    const start = { ...DEFAULT_WALL_DEFENSE_MODEL };
    expect(wallFitLogLoss(samples, data, start)).toBeGreaterThan(0);
    const fit = fitWallDefenseModel(
      samples,
      data,
      start,
      DEFAULT_POWER_MODEL,
      { reachShare: [0.5, 0.8, 0.95], maxKillShare: [0.45] },
      3,
    );
    expect(fit.logLoss).toBeLessThanOrEqual(fit.startLogLoss);
    expect(fit.logLoss).toBeCloseTo(
      wallFitLogLoss(samples, data, fit.model),
      12,
    );
    expect(fit.atBound).toContain("maxKillShare=0.45");
    const md = wallFitDeltaMarkdown(start, fit);
    expect(md).toContain("| reachShare | 0.8 |");
    expect(md).toContain("At search bound:");
    expect(wallFitDeltaMarkdown(start, { ...fit, atBound: [] })).toContain(
      "No knob at search bound.",
    );
    const pinned = fitWallDefenseModel(
      samples,
      data,
      start,
      DEFAULT_POWER_MODEL,
      WALL_DEFENSE_FIT_GRID,
      2,
      ["reachShare"],
    );
    expect(pinned.model.reachShare).toBe(start.reachShare);
    expect(pinned.atBound.some((k) => k.startsWith("reachShare"))).toBe(false);
  });
});
