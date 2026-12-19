import { describe, expect, it } from "vitest";
import type { NightTelemetrySnapshot } from "../combat/nightTelemetry";
import type { NightLootSummary } from "./nightLootSummary";
import { buildNightReport } from "./nightReportView";

function summary(patch: Partial<NightLootSummary> = {}): NightLootSummary {
  return {
    won: true,
    night: 18,
    headline: "Night 18 defended!",
    flavor: "Dawn breaks over the settlement.",
    progressNote: "",
    goldEarned: 180,
    goldTotal: 1240,
    goldEarnedText: "+180 gold",
    goldTotalText: "1240 gold",
    items: [],
    emptyLootText: null,
    soldCount: 0,
    soldGold: 0,
    soldNote: "",
    wallHp: 74,
    wallHpMax: 100,
    wallDamage: 26,
    wallText: "74 / 100 HP",
    wallRatio: 0.74,
    wallFill: 0x4ade80,
    structureNote: "",
    vigilsEarned: 1,
    ...patch,
  };
}

const counters = {
  slain: 68,
  spawned: 68,
  playerHp: 142,
  playerHpMax: 220,
};

const empty: NightTelemetrySnapshot = {
  dealt: {},
  taken: {},
  kills: {},
  spellSchools: {},
  landed: {},
  mitigation: {
    incoming: 0,
    landed: 0,
    dodged: 0,
    healed: 0,
    lifesteal: 0,
  },
};

describe("night report view edges", () => {
  it("marks a share under one percent", () => {
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: { ...empty, dealt: { weapon: 1000, spells: 1 } },
    });
    expect(report.damage?.dealt.rows.map((r) => r.pctText)).toEqual([
      "100%",
      "<1%",
    ]);
  });

  it("says the wall was untouched when it took no damage", () => {
    const report = buildNightReport(summary({ wallDamage: 0 }), counters);
    expect(report.kpis[2]?.sub).toBe("untouched");
  });

  it("shows the closest call with and without a clock", () => {
    const withClock = buildNightReport(summary(), {
      ...counters,
      telemetry: { ...empty, wallLow: 61, wallLowAtMs: 192000 },
    });
    expect(withClock.moments[1]?.value).toBe("61 HP");
    expect(withClock.moments[1]?.sub).toBe("Wall · 03:12");
    const noClock = buildNightReport(summary(), {
      ...counters,
      telemetry: { ...empty, wallLow: 61 },
    });
    expect(noClock.moments[1]?.sub).toBe("Wall");
  });

  it("breaks a spell damage tie on casts and keeps a quiet spell row", () => {
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        ...empty,
        spells: {
          a: {
            id: "a",
            name: "A",
            school: undefined as never,
            casts: 1,
            hits: 1,
            crits: 0,
            damage: 100,
          },
          b: {
            id: "b",
            name: "B",
            school: undefined as never,
            casts: 5,
            hits: 1,
            crits: 0,
            damage: 100,
          },
          c: {
            id: "c",
            name: "C",
            school: undefined as never,
            casts: 2,
            hits: 1,
            crits: 0,
            damage: 0,
          },
        },
      },
    });
    const rows = report.spells!.rows;
    expect(rows.map((r) => r.name)).toEqual(["B", "A", "C"]);
    expect(rows[2]?.school).toBe("—");
    expect(rows[2]?.damage).toBe("—");
  });

  it("notes one hidden spell and keeps a lost ally row plain", () => {
    const spells = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [
        `spell_${i}`,
        {
          id: `spell_${i}`,
          name: `Spell ${i}`,
          school: "fire" as const,
          casts: 2,
          hits: 1,
          crits: 0,
          damage: 100 - i,
        },
      ]),
    );
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        ...empty,
        spells,
        allies: { raised: 2, lost: 0, kills: 1, damage: 50 },
      },
    });
    expect(report.spells?.moreNote).toBe("1 more spell this night.");
    expect(report.spells?.allies?.lines[1]).toEqual({
      label: "Lost",
      value: "0",
    });
  });

  it("shows a quiet Buffs tab with no telemetry or no buffs", () => {
    expect(buildNightReport(summary(), counters).buffs).toBeNull();
    const quiet = buildNightReport(summary(), {
      ...counters,
      telemetry: { ...empty, elapsedMs: 0 },
    });
    expect(quiet.buffs).toMatchObject({
      title: "Buffs",
      sub: "Night 18 · 0 buffs tracked · 00:00 live",
      rows: [],
      moreNote: null,
    });
    expect(quiet.buffs?.kpis).toEqual([
      {
        key: "Top uptime",
        value: "—",
        sub: "no buffs recorded",
        tone: "gold",
      },
      {
        key: "Buff time",
        value: "00:00",
        sub: "sum across buffs",
        tone: "cold",
      },
      {
        key: "Buffs tracked",
        value: "0",
        sub: "live this night",
        tone: "plain",
      },
      { key: "Peak stacks", value: "—", sub: "no stack buffs", tone: "good" },
    ]);
  });

  it("ranks buffs by time, peak stacks and name, and folds extra rows", () => {
    const extra = Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [
        `filler_${i}`,
        {
          id: `filler_${i}`,
          label: `Filler ${i}`,
          liveMs: 900 - i * 100,
          stackMs: 0,
          peakStacks: 0,
        },
      ]),
    );
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        ...empty,
        elapsedMs: 10_000,
        buffs: {
          ...extra,
          idle: {
            id: "idle",
            label: "Idle",
            liveMs: 0,
            stackMs: 9000,
            peakStacks: 9,
          },
          gamma: {
            id: "gamma",
            label: "Gamma",
            liveMs: 5000,
            stackMs: 20_000,
            peakStacks: 2,
          },
          alpha: {
            id: "alpha",
            label: "Alpha",
            liveMs: 4000,
            stackMs: 0,
            peakStacks: 3,
          },
          beta: {
            id: "beta",
            label: "Beta",
            liveMs: 4000,
            stackMs: 4000,
            peakStacks: 3,
          },
        },
      },
    });
    const buffs = report.buffs!;
    expect(buffs.sub).toContain("12 buffs tracked");
    expect(buffs.rows).toHaveLength(10);
    expect(buffs.rows.slice(0, 3)).toEqual([
      { label: "Gamma", uptime: "50%", average: "4.0", pct: 0.5 },
      { label: "Alpha", uptime: "40%", average: "—", pct: 0.4 },
      { label: "Beta", uptime: "40%", average: "1.0", pct: 0.4 },
    ]);
    expect(buffs.moreNote).toBe("2 more buffs tracked this night.");
    expect(buffs.kpis[0]).toMatchObject({ value: "50%", sub: "Gamma" });
    expect(buffs.kpis[2]).toMatchObject({ value: "12" });
    expect(buffs.kpis[3]).toMatchObject({ value: "3", sub: "Alpha" });
  });

  it("uses singular wording and notes exactly one hidden buff", () => {
    const single = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        ...empty,
        elapsedMs: 20_000,
        buffs: {
          ward: {
            id: "ward",
            label: "Ward",
            liveMs: 5000,
            stackMs: 7500,
            peakStacks: 2,
          },
        },
      },
    });
    expect(single.buffs).toMatchObject({
      sub: "Night 18 · 1 buff tracked · 00:05 live",
      rows: [{ label: "Ward", uptime: "25%", average: "1.5", pct: 0.25 }],
      moreNote: null,
    });
    expect(single.buffs?.kpis[3]).toMatchObject({ value: "2", sub: "Ward" });

    const many = Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [
        `buff_${i}`,
        {
          id: `buff_${i}`,
          label: `Buff ${i}`,
          liveMs: 1000,
          stackMs: 0,
          peakStacks: 0,
        },
      ]),
    );
    const eleven = buildNightReport(summary(), {
      ...counters,
      telemetry: { ...empty, elapsedMs: 10_000, buffs: many },
    });
    expect(eleven.buffs?.moreNote).toBe("1 more buff tracked this night.");
    expect(eleven.buffs?.kpis[3]).toMatchObject({
      value: "—",
      sub: "no stack buffs",
    });
  });

  it("clamps a buff longer than the night and handles a missing clock", () => {
    const long = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        ...empty,
        elapsedMs: 1000,
        buffs: {
          fast: {
            id: "fast",
            label: "Fast",
            liveMs: 2000,
            stackMs: 0,
            peakStacks: 0,
          },
        },
      },
    });
    expect(long.buffs?.kpis[0]).toMatchObject({ value: "100%", sub: "Fast" });
    expect(long.buffs?.rows[0]).toEqual({
      label: "Fast",
      uptime: "100%",
      average: "—",
      pct: 1,
    });

    const noClock = buildNightReport(summary(), {
      ...counters,
      telemetry: {
        ...empty,
        buffs: {
          fast: {
            id: "fast",
            label: "Fast",
            liveMs: 2000,
            stackMs: 0,
            peakStacks: 0,
          },
        },
      },
    });
    expect(noClock.buffs?.rows[0]).toEqual({
      label: "Fast",
      uptime: "0%",
      average: "—",
      pct: 0,
    });
  });
});
