import { describe, expect, it } from "vitest";
import {
  applyEndStates,
  settleStructuresAtNightEnd,
  structureSummaryText,
  summarizeStructureNight,
  wearForWonNight,
  wonNightWearCost,
} from "./structureNightEnd";
import { getStructuresConfig } from "./structuresConfig";
import {
  structuresFixture,
  useStructuresFixture,
} from "../test/structuresFixture";
import {
  repairAllFullCost,
  structureInvestedGold,
  structureRebuildCost,
} from "./structureEconomy";
import type { PlacedStructure } from "./structureTypes";

const cfg = () => getStructuresConfig();

function palisade(
  uid: string,
  hp: number,
  extra: Partial<PlacedStructure> = {},
) {
  return {
    uid,
    typeId: "palisade" as const,
    tileX: 0,
    tileY: 6,
    level: 1,
    hp,
    ...extra,
  };
}

const tarPit = (uid: string, charges: number): PlacedStructure => ({
  uid,
  typeId: "tar_pit",
  tileX: 4,
  tileY: 6,
  level: 1,
  hp: 0,
  charges,
});

const trap = (uid: string, charges: number): PlacedStructure => ({
  uid,
  typeId: "spike_trap",
  tileX: 2,
  tileY: 6,
  level: 1,
  hp: 0,
  charges,
});

useStructuresFixture();

describe("structureNightEnd", () => {
  it("applies the night's hp, charges and ruins to the saved layout", () => {
    const before = [palisade("a", 120), palisade("b", 120), trap("t", 12)];
    const after = applyEndStates(before, [
      { uid: "a", hp: 50, alive: true },
      { uid: "b", hp: 0, alive: false },
      { uid: "t", hp: 0, charges: 7, alive: true },
    ]);
    expect(after[0]).toMatchObject({ hp: 50 });
    expect(after[1]).toMatchObject({ hp: 0, ruined: true });
    expect(after[2]).toMatchObject({ charges: 7 });
    expect(after[2]?.ruined).toBeUndefined();
  });

  it("keeps ruins as ruins and ignores unknown uids", () => {
    const before = [palisade("a", 0, { ruined: true })];
    const after = applyEndStates(before, [
      { uid: "a", hp: 120, alive: true },
      { uid: "zzz", hp: 1, alive: true },
    ]);
    expect(after).toEqual(before);
  });

  it("wears standing solids by structureWinWearPct of max hp, never below 1", () => {
    // The knob under test is pinned here, not read from the shipped config.
    const worn = wearForWonNight(
      structuresFixture({ structureWinWearPct: 10 }),
      [
        palisade("full", 120),
        palisade("low", 5),
        palisade("ruin", 0, { ruined: true }),
        trap("t", 3),
      ],
    );
    expect(worn[0]?.hp).toBe(120 - 12); // ceil(10% of the L1 max hp of 120)
    expect(worn[1]?.hp).toBe(1);
    expect(worn[2]?.hp).toBe(0);
    expect(worn[3]?.charges).toBe(3); // traps wear through use, not time
  });

  it("wear scales with the configured percentage, off at 0", () => {
    const structures = [palisade("a", 120)];
    const hpAt = (structureWinWearPct: number) =>
      wearForWonNight(structuresFixture({ structureWinWearPct }), structures)[0]
        ?.hp;
    expect(hpAt(0)).toBe(120);
    expect(hpAt(10)).toBe(108);
    expect(hpAt(50)).toBe(60);
    expect(hpAt(100)).toBe(1); // never wears a standing wall to a ruin
  });

  it("wear can be switched off", () => {
    const off = structuresFixture({ structureWinWearPct: 0 });
    expect(wearForWonNight(off, [palisade("a", 100)])[0]?.hp).toBe(100);
  });

  it("a won night uses up the tar pit's charges, so it pays upkeep", () => {
    const pit = tarPit("pit", 60);
    const worn = structuresFixture({
      types: { tar_pit: { wonNightChargeWearPct: 25 } },
    });
    // 25% of 60 charges per won night, so a quiet night still costs repair.
    expect(wearForWonNight(worn, [pit])[0]?.charges).toBe(45);
    // Refilling those 15 of 60 charges costs 1g, and the quote says so.
    expect(wonNightWearCost(worn, [pit])).toBe(1);
    // No field (traps, kegs, older data): charges only drop through use.
    expect(wearForWonNight(cfg(), [pit])[0]?.charges).toBe(60);
  });

  it("a won night wears; a lost night keeps the end state with no extra wear", () => {
    const before = [palisade("a", 120), palisade("b", 120)];
    const ends = [
      { uid: "a", hp: 120, alive: true },
      { uid: "b", hp: 0, alive: false },
    ];
    const worn = structuresFixture({ structureWinWearPct: 10 });
    const won = settleStructuresAtNightEnd(worn, before, ends, true);
    const lost = settleStructuresAtNightEnd(worn, before, ends, false);
    expect(won.structures[0]?.hp).toBeLessThan(120);
    expect(lost.structures[0]?.hp).toBe(120);
    expect(won.structures[1]?.ruined).toBe(true);
    expect(lost.structures[1]?.ruined).toBe(true);
  });

  it("with wear off, a won night settles exactly like a lost one", () => {
    const before = [palisade("a", 120), palisade("b", 120)];
    const ends = [
      { uid: "a", hp: 120, alive: true },
      { uid: "b", hp: 0, alive: false },
    ];
    const off = structuresFixture({ structureWinWearPct: 0 });
    const won = settleStructuresAtNightEnd(off, before, ends, true);
    const lost = settleStructuresAtNightEnd(off, before, ends, false);
    expect(won.structures).toEqual(lost.structures);
    expect(won.summary).toEqual(lost.summary);
  });

  it("summarises what was lost and the full Repair all bill (old ruins are not 'lost')", () => {
    const before = [
      palisade("a", 120),
      palisade("b", 120),
      palisade("old", 0, { ruined: true }),
    ];
    const { structures, summary } = settleStructuresAtNightEnd(
      cfg(),
      before,
      [
        { uid: "a", hp: 60, alive: true },
        { uid: "b", hp: 0, alive: false },
      ],
      false,
    );
    expect(summary.lost).toEqual({ palisade: 1 });
    expect(summary.lostCount).toBe(1);
    expect(summary.damagedCount).toBe(1);
    // The bill also covers the rebuild of the lost palisade and the old ruin.
    const damaged = before[0]!;
    const invested = structureInvestedGold(cfg(), damaged);
    const hpRepair = Math.ceil(
      ((120 - 60) / 120) * ((invested * cfg().repairHpPct) / 100),
    );
    expect(summary.repairGold).toBe(
      hpRepair +
        structureRebuildCost(cfg(), before[1]!) +
        structureRebuildCost(cfg(), before[2]!),
    );
    expect(structures[2]?.ruined).toBe(true);
    expect(structureSummaryText(cfg(), summary)).toBe(
      `Lost 1 palisade · repair ${summary.repairGold}g`,
    );
  });

  it("names the wear's own share of the repair bill", () => {
    const worn = structuresFixture({ structureWinWearPct: 10 });
    const { summary } = settleStructuresAtNightEnd(
      worn,
      [palisade("a", 120)],
      [{ uid: "a", hp: 60, alive: true }],
      true,
    );
    // Night damage dominates; wear can add a little when the ceil steps up.
    expect(summary.repairGold).toBe(3);
    expect(summary.wearGold).toBe(1);
    expect(structureSummaryText(worn, summary)).toBe(
      "repair 3g (won-night wear 1g)",
    );
  });

  it("does not blame the wear for damage the night did", () => {
    const worn = structuresFixture({ structureWinWearPct: 10 });
    const { summary } = settleStructuresAtNightEnd(
      worn,
      [palisade("a", 120)],
      [{ uid: "a", hp: 120, alive: true }],
      true,
    );
    // Wear is the whole bill, so no gold is repeated in the note.
    expect(summary.repairGold).toBe(1);
    expect(summary.wearGold).toBe(1);
    expect(structureSummaryText(worn, summary)).toBe(
      "repair 1g (won-night wear)",
    );
  });

  it("prices the summary bill and wear share with the night repair discount", () => {
    const worn = structuresFixture({ structureWinWearPct: 10 });
    const before = [palisade("a", 120)];
    const ends = [{ uid: "a", hp: 1, alive: true }];
    const full = settleStructuresAtNightEnd(worn, before, ends, true);
    const cut = settleStructuresAtNightEnd(worn, before, ends, true, 25);
    expect(full.summary.repairGold).toBe(
      repairAllFullCost(worn, full.structures),
    );
    expect(cut.summary.repairGold).toBe(
      repairAllFullCost(worn, cut.structures, 25),
    );
    expect(cut.summary.repairGold).toBeLessThan(full.summary.repairGold);
    expect(structureSummaryText(worn, cut.summary)).toContain(
      `repair ${cut.summary.repairGold}g`,
    );
    expect(wonNightWearCost(worn, before, 25)).toBeLessThanOrEqual(
      wonNightWearCost(worn, before),
    );
  });

  it("quotes the next win's wear before the night", () => {
    const worn = structuresFixture({ structureWinWearPct: 10 });
    // A full wall: 12 HP of wear, 1g of repair, and the note agrees.
    expect(wonNightWearCost(worn, [palisade("a", 120)])).toBe(1);
    const { summary } = settleStructuresAtNightEnd(
      worn,
      [palisade("a", 120)],
      [{ uid: "a", hp: 120, alive: true }],
      true,
    );
    expect(wonNightWearCost(worn, [palisade("a", 120)])).toBe(summary.wearGold);
    expect(wonNightWearCost(worn, [palisade("a", 100)])).toBe(1);
  });

  it("quotes no wear when there is nothing solid or wear is off", () => {
    expect(wonNightWearCost(cfg(), [])).toBe(0);
    expect(wonNightWearCost(cfg(), [trap("t", 12)])).toBe(0);
    const off = structuresFixture({ structureWinWearPct: 0 });
    expect(wonNightWearCost(off, [palisade("a", 120)])).toBe(0);
    // A wall already worn flat cannot wear further.
    expect(wonNightWearCost(cfg(), [palisade("a", 1)])).toBe(0);
  });

  it("reports nothing for an untouched layout", () => {
    const layout = [palisade("a", 120)];
    const summary = summarizeStructureNight(cfg(), layout, layout);
    expect(structureSummaryText(cfg(), summary)).toBeNull();
  });
});
