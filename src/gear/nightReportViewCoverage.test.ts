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
});
