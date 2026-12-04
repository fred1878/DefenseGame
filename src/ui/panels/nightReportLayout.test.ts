import { describe, expect, it } from "vitest";
import type { NightLootSummary } from "../../gear/nightLootSummary";
import { buildNightReport } from "../../gear/nightReportView";
import {
  layoutNightReport,
  layoutNightReportDamage,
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
      { name: "Ring", rarityLabel: "Magic", color: "#60a5fa", sold: false },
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
      L.wall.y,
      L.spoils.y,
      L.noteY ?? 0,
      L.button.y,
      L.hintY,
    ];
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.verdict.y + L.verdict.h).toBeLessThan(L.kpis.y);
    expect(L.spoils.y + L.spoils.h).toBeLessThan(L.button.y);
    expect(L.centerX).toBe(270);
  });

  it("keeps a five-spoil won night and an empty lost night inside the card", () => {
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
    // The empty spoils panel still holds one row for its message.
    expect(empty.spoils.h).toBeGreaterThan(big.spoils.h - 5 * 44);
  });

  it("keeps the six KPI plates on two rows of three", () => {
    const L = layoutNightReport(buildNightReport(summary(), counters));
    expect(L.kpis.w * 3 + L.kpis.gap * 2).toBeCloseTo(L.innerW, 5);
    expect(L.kpis.h).toBe(72 * 2 + L.kpis.gap);
  });

  it("makes room for the tabs when the Damage board exists", () => {
    const plain = layoutNightReport(buildNightReport(summary(), counters));
    const tabbed = layoutNightReport(
      buildNightReport(summary(), { ...counters, telemetry }),
    );
    expect(plain.tabs).toBeNull();
    expect(tabbed.tabs?.h).toBe(38);
    expect((tabbed.tabs?.w ?? 0) * 2 + (tabbed.tabs?.gap ?? 0)).toBeCloseTo(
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

  it("still fits a five-spoil won night with the tab row", () => {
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
    expect(L.spoils.y + L.spoils.h).toBeLessThan(L.button.y);
  });

  it("stacks the Damage board's panels inside its card", () => {
    const report = buildNightReport(summary(), { ...counters, telemetry });
    const L = layoutNightReportDamage(report);
    const overview = layoutNightReport(report);
    expect(L.tabs?.h).toBe(38);
    // Damage borrows the Overview card's top and height, so the header and
    // tabs stay where they were; only a taller Damage body grows the card
    // downwards and moves its own footer.
    expect(L.cardTop).toBe(overview.cardTop);
    expect(L.cardH).toBeGreaterThanOrEqual(overview.cardH);
    expect(L.tabs?.y).toBe(overview.tabs?.y);
    expect(L.button.y).toBeGreaterThanOrEqual(overview.button.y);
    // The Damage board uses its own tighter rows, gaps and cells.
    expect(L.dealt.rowH).toBe(22);
    expect(L.mitigation.cellH).toBe(30);
    expect(L.spells.y).toBe(L.dealt.y + L.dealt.h + 8);
    expect(L.kills.y + L.kills.h).toBeLessThan(L.button.y);
    expect(L.dealt.y).toBeLessThan(L.spells.y);
    expect(L.spells.y).toBeLessThan(L.taken.y);
    expect(L.taken.y).toBeLessThan(L.landed.y);
    expect(L.landed.y).toBeLessThan(L.mitigation.y);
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
    expect(L.button.y + L.button.h).toBeLessThan(L.hintY);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.centerX).toBe(270);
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
    // Every row the two boards can draw: seven schools, the hero plus all
    // three targets a hit can land on, and a five-item spoil list.
    expect(report.damage?.spells.rows).toHaveLength(7);
    expect(report.damage?.landed.rows).toHaveLength(4);
    expect(report.spoils).toHaveLength(5);

    const overview = layoutNightReport(report);
    const L = layoutNightReportDamage(report);
    expect(overview.cardTop + overview.cardH).toBeLessThanOrEqual(1200);
    expect(L.cardTop).toBeGreaterThanOrEqual(28);
    expect(L.cardTop + L.cardH).toBeLessThanOrEqual(1200);
    expect(L.kills.y + L.kills.h).toBeLessThan(L.button.y);
    expect(L.button.y + L.button.h).toBeLessThan(L.hintY);
    expect(L.hintY).toBeLessThanOrEqual(1200);
    // The tightened rows, gaps and cells are what buy the room.
    expect(L.dealt.rowH).toBe(22);
    expect(L.mitigation.cellH).toBe(30);
  });
});
