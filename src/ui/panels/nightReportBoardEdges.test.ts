import { describe, expect, it, vi } from "vitest";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { buildNightReport, type NightReport } from "../../gear/nightReportView";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { paintDamage } from "./nightReportDamage";
import {
  layoutNightReportDamage,
  layoutNightReportSpells,
} from "./nightReportLayout";
import { NightReportPanel } from "./NightReportPanel";
import { paintOverview } from "./nightReportOverview";
import { paintSpells } from "./nightReportSpells";

function summary(patch: Partial<NightLootSummary> = {}): NightLootSummary {
  return {
    won: true,
    night: 18,
    headline: "Night 18 defended!",
    flavor: "Dawn breaks over the settlement.",
    progressNote: "Campaign advances — next defense is night 19.",
    goldEarned: 180,
    goldTotal: 1240,
    goldEarnedText: "+180 gold",
    goldTotalText: "1240 gold",
    items: [
      { name: "Blade", rarityLabel: "Rare", color: "#facc15", sold: false },
      { name: "Ring", rarityLabel: "Magic", color: "#93c5fd", sold: false },
    ],
    emptyLootText: null,
    soldCount: 0,
    soldGold: 0,
    soldNote: null,
    wallHp: 74,
    wallHpMax: 100,
    wallDamage: 26,
    wallText: "74 / 100 HP",
    wallRatio: 0.74,
    wallFill: 0x4ade80,
    structureNote: null,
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

const telemetry = {
  dealt: { weapon: 9840, spells: 7610, structures: 5120, allies: 1610 },
  taken: { melee: 620, ranged: 410, lingering: 310 },
  kills: { weapon: 32, spells: 21, structures: 12, allies: 3 },
  spellSchools: { fire: 7000, lightning: 610 },
  landed: { allies: 620, structures: 3980, wall: 26 },
  mitigation: {
    incoming: 2000,
    landed: 1340,
    dodged: 4,
    healed: 340,
    lifesteal: 186,
  },
  spells: {
    fire_bolt: {
      id: "fire_bolt",
      name: "Fire Bolt",
      school: "fire" as const,
      casts: 34,
      hits: 33,
      crits: 6,
      damage: 3180,
    },
  },
};

const ctx = () => ({ close: vi.fn(), showTab: vi.fn() });

function textsOf(scene: ReturnType<typeof fakeScene>): string[] {
  const out: string[] = [];
  for (const go of scene.made("text")) {
    const initial = go.args[2];
    if (typeof initial === "string" && initial) out.push(initial);
    for (const call of go.callsTo("setText")) {
      if (typeof call[0] === "string") out.push(call[0]);
    }
  }
  return out;
}

function tapZone(
  scene: ReturnType<typeof fakeScene>,
  testid: string,
): FakeGameObject | undefined {
  return (scene.made("rectangle") as FakeGameObject[]).find((go) =>
    go
      .callsTo("setData")
      .some((call) => call[0] === "testid" && call[1] === testid),
  );
}

describe("night report boards", () => {
  it("paints a lost night's seal, medal and verdict in the lost ink", () => {
    const scene = fakeScene();
    const report = buildNightReport(summary({ won: false }), {
      ...counters,
      telemetry,
    });
    expect(report.seal.lost).toBe(true);
    paintOverview(asScene(scene), report, ctx());

    const labels = textsOf(scene);
    expect(labels).toContain("LOST");
    expect(labels).toContain(report.verdict.title);
    expect(report.verdict.lost).toBe(true);
  });

  it("ignores the tab of the board already on screen", () => {
    const scene = fakeScene();
    const paint = ctx();
    paintOverview(
      asScene(scene),
      buildNightReport(summary(), { ...counters, telemetry }),
      paint,
    );
    const active = tapZone(scene, "defense-report-tab-overview");
    expect(active).toBeDefined();
    active!.emit("pointerup");
    expect(paint.showTab).not.toHaveBeenCalled();

    // A different board's tab still switches.
    const other = tapZone(scene, "defense-report-tab-damage");
    other!.emit("pointerup");
    expect(paint.showTab).toHaveBeenCalledWith("damage");
  });

  it("leaves the moments panel out when the report has none", () => {
    const scene = fakeScene();
    const report = {
      ...buildNightReport(summary(), { ...counters, telemetry }),
      moments: [],
    } as NightReport;
    paintOverview(asScene(scene), report, ctx());
    expect(textsOf(scene)).not.toContain("SIGNIFICANT MOMENTS");
    expect(textsOf(scene)).toContain("NIGHT LEDGER");
  });

  it("lays out a Damage board for a report with no damage data", () => {
    const plain = {
      ...buildNightReport(summary(), counters),
      damage: undefined,
    } as unknown as NightReport;
    expect(plain.damage).toBeUndefined();
    const L = layoutNightReportDamage(plain);
    expect(L.dealt.rowsY).toBeGreaterThan(L.dealt.barY);
    expect(L.kills.y).toBeGreaterThan(L.mitigation.y);
    expect(L.kills.y + L.kills.h).toBeGreaterThan(L.dealt.y);
  });

  it("draws a spell row with no school and an empty KPI strip", () => {
    const scene = fakeScene();
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const first = report.spells!.rows[0]!;
    const spells = {
      ...report.spells!,
      kpis: [],
      rows: [{ ...first, family: undefined }],
    };
    const patched = { ...report, spells } as unknown as NightReport;
    paintSpells(asScene(scene), patched, spells as never, ctx());
    expect(textsOf(scene)).toContain(first.name);
    // The empty strip draws no cells: the board still lays out below it.
    expect(textsOf(scene)).toContain("CAST DISCIPLINE");
  });

  it("skips a zero-width segment in the Damage board's share bar", () => {
    const scene = fakeScene();
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const dealt = report.damage!.dealt;
    const damage = {
      ...report.damage!,
      dealt: {
        ...dealt,
        rows: dealt.rows.map((row) => ({ ...row, pct: 0 })),
      },
    };
    paintDamage(
      asScene(scene),
      { ...report, damage } as NightReport,
      damage,
      ctx(),
    );
    // The labelled rows still draw even when their share is zero.
    for (const row of dealt.rows) expect(textsOf(scene)).toContain(row.label);
  });

  it("builds a board once when the player comes back to it", () => {
    const scene = fakeScene();
    const panel = new NightReportPanel(
      asScene(scene),
      buildNightReport(summary(), { ...counters, telemetry }),
      vi.fn(),
    );
    tapZone(scene, "defense-report-tab-spells")!.emit("pointerup");
    const built = scene.created.length;
    tapZone(scene, "defense-report-tab-overview")!.emit("pointerup");
    tapZone(scene, "defense-report-tab-spells")!.emit("pointerup");
    expect(panel.board()).toBe("spells");
    expect(scene.created.length).toBe(built);
  });

  it("keeps a spells board without allies inside the card", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const spells = { ...report.spells!, allies: null };
    const L = layoutNightReportSpells({ ...report, spells } as NightReport);
    expect(L.allies).toBeNull();
    expect(L.discipline.y).toBeGreaterThan(L.notable.y);
  });
});
