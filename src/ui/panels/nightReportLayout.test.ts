import { describe, expect, it } from "vitest";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { buildNightReport } from "../../gear/nightReportView";
import {
  layoutNightReport,
  layoutNightReportBuffs,
  layoutNightReportDamage,
  layoutNightReportField,
  layoutNightReportSpells,
} from "./nightReportLayout";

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
  enemies: {
    grunt: { id: "grunt", name: "Grunt", spawned: 28, slain: 28 },
  },
  structures: {
    arrow_turret: {
      id: "arrow_turret",
      label: "Arrow turret",
      dealt: 2240,
      taken: 900,
      lost: 1,
    },
  },
  waves: [
    { label: "Wave 1", spawned: 4 },
    { label: "Wave 2", spawned: 9 },
  ],
  moments: [{ atMs: 192000, text: "Arrow turret fell" }],
  allies: { raised: 6, lost: 2, kills: 29, damage: 1610 },
  spellsCast: 81,
  spellsInterrupted: 2,
  manualCasts: 50,
  autoCasts: 29,
  biggestHit: { amount: 1180, label: "Meteor · Bruiser" },
  wallLow: 61,
  wallLowAtMs: 192000,
  elapsedMs: 278000,
};

describe("layoutNightReport", () => {
  it("stacks every section top to bottom inside a card that fits the screen", () => {
    const L = layoutNightReport(buildNightReport(summary(), counters));
    const ys = [
      L.kickerY,
      L.titleY,
      L.subY,
      L.verdict.y,
      L.kpis.y,
      L.ledger.y,
      L.noteY ?? 0,
      L.button.y,
      L.hintY,
    ];
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.verdict.y + L.verdict.h).toBeLessThan(L.kpis.y);
    expect(L.ledger.y + L.ledger.h).toBeLessThan(L.button.y);
    expect(L.centerX).toBe(270);
  });

  it("keeps a won night and an empty lost night inside the card", () => {
    const big = layoutNightReport(
      buildNightReport(
        summary({
          items: Array.from({ length: 5 }, (_, i) => ({
            name: `Drop ${i}`,
            rarityLabel: "Rare",
            color: "#facc15",
            sold: false,
          })),
        }),
        counters,
      ),
    );
    expect(big.cardTop + big.cardH).toBeLessThanOrEqual(1200);

    const empty = layoutNightReport(
      buildNightReport(
        summary({
          won: false,
          items: [],
          emptyLootText: "No loot this night.",
          vigilsEarned: 0,
        }),
        { slain: 0, spawned: 0, playerHp: 0, playerHpMax: 100 },
      ),
    );
    expect(empty.cardTop + empty.cardH).toBeLessThanOrEqual(1200);
  });

  it("keeps the six KPI plates on two rows of three", () => {
    const L = layoutNightReport(buildNightReport(summary(), counters));
    expect(L.kpis.w * 3 + L.kpis.gap * 2).toBeCloseTo(L.innerW, 5);
    expect(L.kpis.h).toBe(62 * 2 + L.kpis.gap);
  });

  it("makes room for the tabs when the Damage board exists", () => {
    const plain = layoutNightReport(buildNightReport(summary(), counters));
    const tabbed = layoutNightReport(
      buildNightReport(summary(), { ...counters, telemetry }),
    );
    expect(plain.tabs).toBeNull();
    expect(tabbed.tabs?.h).toBe(34);
    expect((tabbed.tabs?.w ?? 0) * 5 + (tabbed.tabs?.gap ?? 0) * 4).toBeCloseTo(
      tabbed.innerW,
      5,
    );
    // The tabs push the body down inside the card (absolute positions differ
    // too because the tabbed card is taller and centres higher on the canvas).
    expect(tabbed.kpis.y - tabbed.cardTop).toBeGreaterThan(
      plain.kpis.y - plain.cardTop,
    );
    expect(tabbed.tabs?.y).toBeLessThan(tabbed.kpis.y);
    expect(tabbed.cardTop + tabbed.cardH).toBeLessThanOrEqual(1200);
  });

  it("still fits a full won night with the tab row", () => {
    const L = layoutNightReport(
      buildNightReport(
        summary({
          items: Array.from({ length: 5 }, (_, i) => ({
            name: `Drop ${i}`,
            rarityLabel: "Rare",
            color: "#facc15",
            sold: false,
          })),
        }),
        { ...counters, telemetry },
      ),
    );
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.ledger.y + L.ledger.h).toBeLessThan(L.button.y);
  });

  it("stacks the Damage board's panels inside its card", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const L = layoutNightReportDamage(report);
    const overview = layoutNightReport(report);
    expect(L.tabs?.h).toBe(34);
    // Damage borrows the Overview card's top and height, so the header and
    // tabs stay where they were; only a taller Damage body grows the card
    // downwards and moves its own footer.
    expect(L.cardTop).toBe(overview.cardTop);
    expect(L.cardH).toBeGreaterThanOrEqual(overview.cardH);
    expect(L.tabs?.y).toBe(overview.tabs?.y);
    expect(L.button.y).toBeGreaterThanOrEqual(overview.button.y);
    // The Damage board uses its own tighter rows, gaps and cells.
    expect(L.dealt.rowH).toBe(22);
    expect(L.mitigation.cellH).toBe(52);
    expect(L.spells.y).toBe(L.dealt.y + L.dealt.h + 8);
    expect(L.kills.y + L.kills.h).toBeLessThan(L.button.y);
    expect(L.dealt.y).toBeLessThan(L.spells.y);
    expect(L.spells.y).toBeLessThan(L.taken.y);
    expect(L.taken.y).toBeLessThan(L.mitigation.y);
    expect(L.mitigation.y).toBeLessThan(L.kills.y);
    expect(L.mitigation.cellsY).toBeGreaterThan(L.mitigation.y);
    expect(L.mitigation.cellsY + L.mitigation.cellH).toBeLessThan(
      L.mitigation.y + L.mitigation.h,
    );
    expect(L.dealt.barY).toBeGreaterThan(L.dealt.y);
    expect(L.dealt.rowsY).toBeGreaterThan(L.dealt.barY);
    expect(L.dealt.barY).toBeLessThan(L.dealt.rowsY);
    expect(L.spells.barY).toBeGreaterThan(L.spells.y);
    expect(L.spells.rowsY).toBeGreaterThan(L.spells.barY);
    expect(L.kills.y + L.kills.h).toBeLessThan(L.button.y);
    expect(L.button.y + L.button.h).toBeLessThanOrEqual(L.hintY);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.centerX).toBe(270);
  });

  it("puts the significant moments between the KPIs and the ledger", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const L = layoutNightReport(report);
    expect(L.moments).not.toBeNull();
    expect(L.moments!.y).toBeGreaterThan(L.kpis.y + L.kpis.h);
    expect(L.moments!.y + L.moments!.h).toBeLessThan(L.ledger.y);
    expect(report.moments).toHaveLength(4);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
  });

  it("lays out a quiet night's empty boards without a spill-over foot", () => {
    const report = buildNightReport(summary(), {
      ...counters,
      telemetry: {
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
      },
    });
    const overview = layoutNightReport(report);
    expect(report.moments).toHaveLength(4);
    const spells = layoutNightReportSpells(report);
    expect(spells.allies).toBeNull();
    expect(report.spells?.moreNote).toBeNull();
    expect(spells.table.footY).toBeNull();
    const field = layoutNightReportField(report);
    expect(field.log.rowsY + field.log.rowH).toBeLessThan(
      field.log.y + field.log.h,
    );
    expect(overview.cardTop + overview.cardH).toBeLessThanOrEqual(1200);
    expect(spells.cardTop + spells.cardH).toBeLessThanOrEqual(1200);
    expect(field.cardTop + field.cardH).toBeLessThanOrEqual(1200);

    const plain = buildNightReport(summary(), counters);
    const noTabs = layoutNightReport(plain);
    expect(noTabs.moments).toBeNull();
    expect(noTabs.tabs).toBeNull();
    // The board layouts tolerate a report without that board's data.
    expect(layoutNightReportSpells(plain).table.footY).toBeNull();
    expect(layoutNightReportField(plain).log.h).toBeGreaterThan(0);
    expect(layoutNightReportBuffs(plain).uptime.footY).toBeNull();
  });

  it("drops the note row when the report has nothing to add", () => {
    const L = layoutNightReport(
      buildNightReport(summary({ progressNote: "" }), counters),
    );
    expect(L.noteY).toBeNull();
    expect(L.ledger.y + L.ledger.h).toBeLessThan(L.button.y);
  });

  it("stacks the Spells and Field boards inside the shared card", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const spells = layoutNightReportSpells(report);
    const field = layoutNightReportField(report);
    const overview = layoutNightReport(report);
    for (const L of [spells, field]) {
      expect(L.cardTop).toBe(overview.cardTop);
      expect(L.cardH).toBeGreaterThanOrEqual(overview.cardH);
      expect(L.tabs?.y).toBe(overview.tabs?.y);
      expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    }
    expect(spells.kpis.y).toBeGreaterThan(spells.tabs!.y + spells.tabs!.h);
    expect(spells.table.y).toBeGreaterThan(spells.kpis.y + spells.kpis.h);
    expect(spells.notable.y).toBeGreaterThan(spells.table.y + spells.table.h);
    expect(spells.allies!.y).toBeGreaterThan(
      spells.notable.y + spells.notable.h,
    );
    expect(spells.discipline.y).toBeGreaterThan(
      spells.allies!.y + spells.allies!.h,
    );
    expect(spells.upkeep.y).toBeGreaterThan(
      spells.discipline.y + spells.discipline.h,
    );
    expect(spells.upkeep.y + spells.upkeep.h).toBeLessThan(spells.button.y);

    expect(field.dealt.y).toBeGreaterThan(field.tabs!.y + field.tabs!.h);
    expect(field.taken.y).toBeGreaterThan(field.dealt.y + field.dealt.h);
    expect(field.slain.y).toBeGreaterThan(field.taken.y + field.taken.h);
    expect(field.wall.y).toBeGreaterThan(field.slain.y + field.slain.h);
    expect(field.log.y).toBeGreaterThan(field.wall.y + field.wall.h);
    expect(field.log.y + field.log.h).toBeLessThan(field.button.y);
    expect(report.field?.slain.text).toBe("28 / 28");
    expect(report.spells?.rows[0]?.name).toBe("Fire Bolt");
  });

  it("stacks the Buffs board inside the shared card, with and without a foot", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const overview = layoutNightReport(report);
    const quiet = layoutNightReportBuffs(report);
    expect(quiet.cardTop).toBe(overview.cardTop);
    expect(quiet.cardH).toBeGreaterThanOrEqual(overview.cardH);
    expect(quiet.tabs?.y).toBe(overview.tabs?.y);
    expect(quiet.kpis.y).toBeGreaterThan(quiet.tabs!.y + quiet.tabs!.h);
    expect(quiet.uptime.y).toBeGreaterThan(quiet.kpis.y + quiet.kpis.h);
    expect(quiet.uptime.headY).toBeLessThan(quiet.uptime.rowsY);
    expect(quiet.uptime.footY).toBeNull();
    expect(quiet.uptime.y + quiet.uptime.h).toBeLessThan(quiet.button.y);
    expect(quiet.cardTop + quiet.cardH).toBeLessThanOrEqual(1200);

    const buffs = Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `b${i}`,
        {
          id: `b${i}`,
          label: `Buff ${i}`,
          liveMs: 1000 + i,
          stackMs: 0,
          peakStacks: 0,
        },
      ]),
    );
    const crowded = layoutNightReportBuffs(
      buildNightReport(summary(), {
        ...counters,
        telemetry: { ...telemetry, elapsedMs: 100_000, buffs },
      }),
    );
    expect(crowded.uptime.footY).not.toBeNull();
    expect(crowded.uptime.footY!).toBeGreaterThan(
      crowded.uptime.rowsY + 10 * crowded.uptime.rowH,
    );
    expect(crowded.uptime.h).toBeGreaterThan(quiet.uptime.h);
    expect(crowded.cardTop + crowded.cardH).toBeLessThanOrEqual(1200);
    expect(crowded.uptime.y + crowded.uptime.h).toBeLessThan(crowded.button.y);
  });

  it("keeps an empty Damage board's panels on the screen too", () => {
    const L = layoutNightReportDamage(
      buildNightReport(summary(), {
        ...counters,
        telemetry: {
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
        },
      }),
    );
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.kills.y + L.kills.h).toBeLessThan(L.button.y);
  });

  it("fits a night whose spells hit every school", () => {
    const L = layoutNightReportDamage(
      buildNightReport(summary(), {
        ...counters,
        telemetry: {
          dealt: { weapon: 9, spells: 7, structures: 5, allies: 3 },
          taken: { melee: 6, ranged: 4, lingering: 2 },
          kills: { weapon: 4, spells: 3, structures: 2, allies: 1 },
          spellSchools: {
            physical: 1,
            fire: 1,
            frost: 1,
            lightning: 1,
            water: 1,
            shadow: 1,
            arcane: 1,
          },
          landed: { allies: 1 },
          mitigation: {
            incoming: 2,
            landed: 1,
            dodged: 0,
            healed: 1,
            lifesteal: 0,
          },
        },
      }),
    );
    expect(L.spells.h).toBeGreaterThan(L.taken.h);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
  });

  it("keeps the worst case on a 1,200 px screen", () => {
    const report = buildNightReport(
      summary({
        items: Array.from({ length: 5 }, (_, i) => ({
          name: `Drop ${i}`,
          rarityLabel: "Rare",
          color: "#facc15",
          sold: false,
        })),
      }),
      {
        ...counters,
        telemetry: {
          dealt: { weapon: 9, spells: 7, structures: 5, allies: 3 },
          taken: { melee: 6, ranged: 4, lingering: 2 },
          kills: { weapon: 4, spells: 3, structures: 2, allies: 1 },
          spellSchools: {
            physical: 1,
            fire: 1,
            frost: 1,
            lightning: 1,
            water: 1,
            shadow: 1,
            arcane: 1,
          },
          landed: { allies: 1, structures: 1, wall: 1 },
          mitigation: {
            incoming: 2,
            landed: 1,
            dodged: 0,
            healed: 1,
            lifesteal: 0,
          },
        },
      },
    );
    // Every row the two boards can draw: seven schools on the Damage board.
    expect(report.damage?.spells.rows).toHaveLength(7);

    const overview = layoutNightReport(report);
    const L = layoutNightReportDamage(report);
    expect(overview.cardTop + overview.cardH).toBeLessThanOrEqual(1200);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.kills.y + L.kills.h).toBeLessThan(L.button.y);
    expect(L.button.y + L.button.h).toBeLessThanOrEqual(L.hintY);
    expect(L.hintY).toBeLessThanOrEqual(1200);
    // The tightened rows, gaps and cells are what buy the room.
    expect(L.dealt.rowH).toBe(22);
    expect(L.mitigation.cellH).toBe(52);
  });
});
