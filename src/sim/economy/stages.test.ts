import { describe, expect, it } from "vitest";
import { createRng } from "../../core/rng";
import { createEmptyGear } from "../../gear/saveGear";
import {
  calibrationOffset,
  DEFAULT_POWER_MODEL,
  nightPressure,
  playerPower,
  winChance,
} from "./power";
import { nightStages, resolveNightStages, stageDifficulty } from "./stages";
import { defaultRawData, loadSimData, type NightDifficulty } from "./simData";

const data = loadSimData(defaultRawData());
const power = playerPower(data.catalog, createEmptyGear());

const night: NightDifficulty = {
  night: 5,
  rewardGold: 30,
  enemyCount: 8,
  totalHp: 800,
  totalDamage: 80,
  totalWallDamage: 40,
  spawnSpanSec: 30,
  stages: [
    {
      enemyCount: 5,
      totalHp: 200,
      totalDamage: 20,
      totalWallDamage: 10,
      startSec: 0,
      spanSec: 10,
    },
    {
      enemyCount: 3,
      totalHp: 600,
      totalDamage: 60,
      totalWallDamage: 30,
      startSec: 20,
      spanSec: 10,
    },
  ],
};

const seq = (values: number[]) => {
  let i = 0;
  return () => values[Math.min(values.length - 1, i++)]!;
};

describe("staged night resolution", () => {
  it("falls back to one stage for a night without groups", () => {
    const plain = { ...night };
    delete plain.stages;
    expect(nightStages(plain)).toHaveLength(1);
    expect(stageDifficulty(plain, nightStages(plain)[0]!).totalHp).toBe(800);
    expect(nightStages(night)).toHaveLength(2);
  });

  it("splits the night's chance across stages and multiplies back", () => {
    const pressure = nightPressure(power, night, 100);
    const out = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 0,
      pressure,
    );
    expect(out.won).toBe(true);
    expect(out.stages).toHaveLength(2);
    expect(out.failedStage).toBeNull();
    const product = out.stages.reduce((a, s) => a * s.chance, 1);
    expect(product).toBeCloseTo(pressure.winChance, 10);
    expect(out.stages.every((s) => s.won)).toBe(true);
    expect(out.stages.at(-1)!.hpLeft).toBeLessThan(1);
  });

  it("keeps the night chance for a single-stage night", () => {
    const plain = { ...night };
    delete plain.stages;
    const pressure = nightPressure(power, plain, 100);
    const out = resolveNightStages(
      power,
      plain,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 0,
      pressure,
    );
    expect(out.stages[0]!.chance).toBeCloseTo(pressure.winChance, 12);
  });

  it("stops at the stage whose roll fails and names the weakest resource", () => {
    const pressure = nightPressure(power, night, 100);
    // Survive the first stage, fail the second.
    const out = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      seq([0, 0.999999]),
      pressure,
    );
    expect(out.won).toBe(false);
    expect(out.failedStage).toBe(1);
    expect(out.stages).toHaveLength(2);
    expect(out.failedOn).not.toBeNull();
    expect(["offence", "defence", "wall"]).toContain(out.failedOn);
  });

  it("can fail on the first group", () => {
    const pressure = nightPressure(power, night, 100);
    const out = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 1,
      pressure,
    );
    expect(out.won).toBe(false);
    expect(out.failedStage).toBe(0);
    expect(out.stages).toHaveLength(1);
  });

  it("weights failure toward the later, riskier group", () => {
    // A long fight: the defence budget is spent by the second group. Scale
    // the wave up so an empty-gear night 5 is a real fight under the tuned
    // model, where the unscaled wave is almost a certain win and never fails.
    const scale = 4;
    const tough: NightDifficulty = {
      ...night,
      totalHp: night.totalHp * scale,
      totalDamage: night.totalDamage * scale,
      totalWallDamage: night.totalWallDamage * scale,
      stages: night.stages!.map((s) => ({
        ...s,
        totalHp: s.totalHp * scale,
        totalDamage: s.totalDamage * scale,
        totalWallDamage: s.totalWallDamage * scale,
      })),
    };
    const pressure = nightPressure(power, tough, 100);
    expect(pressure.winChance).toBeLessThan(1);
    // The later group carries more risk, so its survival chance is lower.
    const stages = resolveNightStages(
      power,
      tough,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 0,
      pressure,
    ).stages;
    expect(stages).toHaveLength(2);
    expect(stages[1]!.chance).toBeLessThan(stages[0]!.chance);
    let late = 0;
    let early = 0;
    for (let i = 1; i <= 400; i++) {
      const rng = createRng(i);
      const out = resolveNightStages(
        power,
        tough,
        100,
        DEFAULT_POWER_MODEL,
        { healHp: 0, bombDamage: 0 },
        rng,
        pressure,
      );
      if (out.won) continue;
      if (out.failedStage === 1) late += 1;
      else early += 1;
    }
    expect(late + early).toBeGreaterThan(0);
    expect(late).toBeGreaterThan(0);
    // Failures concentrate on the later group, not the opening one.
    expect(late).toBeGreaterThan(early);
    // Chance is a property of the model, not the seed: the loss rate matches it.
    const wins = 400 - late - early;
    expect(wins / 400).toBeCloseTo(pressure.winChance, 0);
  });

  it("is deterministic for a seed", () => {
    const pressure = nightPressure(power, night, 100);
    const a = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      createRng(7),
      pressure,
    );
    const b = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      createRng(7),
      pressure,
    );
    expect(a).toEqual(b);
  });

  it("splits a certain win and a certain loss", () => {
    const sure: NightDifficulty = {
      ...night,
      totalHp: 0,
      totalDamage: 0,
      totalWallDamage: 0,
      stages: [
        {
          ...night.stages![0]!,
          totalHp: 0,
          totalDamage: 0,
          totalWallDamage: 0,
        },
      ],
    };
    const easy = nightPressure(power, sure, 1e9);
    expect(easy.winChance).toBeGreaterThan(0.99);
    const won = resolveNightStages(
      power,
      sure,
      1e9,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 0,
      easy,
    );
    expect(won.won).toBe(true);
    const doomed: NightDifficulty = {
      ...night,
      totalHp: 1e9,
      totalDamage: 1e9,
      totalWallDamage: 1e9,
    };
    const hard = nightPressure(power, doomed, 1);
    expect(hard.winChance).toBeLessThan(0.001);
    const lost = resolveNightStages(
      power,
      doomed,
      1,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 1,
      hard,
    );
    expect(lost.won).toBe(false);
    expect(
      winChance(
        hard.powerRatio,
        DEFAULT_POWER_MODEL.steepness,
        calibrationOffset(DEFAULT_POWER_MODEL, night.night),
      ),
    ).toBe(hard.winChance);
  });

  it("carries wall-defense power across stages by HP share", () => {
    const wallDefense = {
      damage: 300,
      wallHp: 50,
      wallDamageCut: 0.2,
      control: 0.4,
    };
    const plain = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      { healHp: 0, bombDamage: 0 },
      () => 0,
      nightPressure(power, night, 100),
    );
    const boost = { healHp: 0, bombDamage: 0, wallDefense };
    const defended = resolveNightStages(
      power,
      night,
      100,
      DEFAULT_POWER_MODEL,
      boost,
      () => 0,
      nightPressure(power, night, 100, DEFAULT_POWER_MODEL, boost),
    );
    expect(defended.stages[0]!.wallRatio).toBeGreaterThan(
      plain.stages[0]!.wallRatio,
    );
    expect(defended.stages[1]!.wallRatio).toBeGreaterThan(
      plain.stages[1]!.wallRatio,
    );
    expect(defended.stages[0]!.offenceRatio).toBeGreaterThan(
      plain.stages[0]!.offenceRatio,
    );
  });
});
