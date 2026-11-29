import { describe, expect, it } from "vitest";
import {
  applyEndStates,
  settleStructuresAtNightEnd,
  structureSummaryText,
  summarizeStructureNight,
  wearForWonNight,
} from "./structureNightEnd";
import { getStructuresConfig } from "./structuresConfig";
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

const trap = (uid: string, charges: number): PlacedStructure => ({
  uid,
  typeId: "spike_trap",
  tileX: 2,
  tileY: 6,
  level: 1,
  hp: 0,
  charges,
});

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
    const wear = Math.ceil((120 * cfg().structureWinWearPct) / 100);
    const worn = wearForWonNight(cfg(), [
      palisade("full", 120),
      palisade("low", 5),
      palisade("ruin", 0, { ruined: true }),
      trap("t", 3),
    ]);
    expect(worn[0]?.hp).toBe(120 - wear);
    expect(worn[1]?.hp).toBe(1);
    expect(worn[2]?.hp).toBe(0);
    expect(worn[3]?.charges).toBe(3); // traps wear through use, not time
  });

  it("wear can be switched off", () => {
    const off = { ...cfg(), structureWinWearPct: 0 };
    expect(wearForWonNight(off, [palisade("a", 100)])[0]?.hp).toBe(100);
  });

  it("a won night wears; a lost night keeps the end state with no extra wear", () => {
    const before = [palisade("a", 120), palisade("b", 120)];
    const ends = [
      { uid: "a", hp: 120, alive: true },
      { uid: "b", hp: 0, alive: false },
    ];
    const won = settleStructuresAtNightEnd(cfg(), before, ends, true);
    const lost = settleStructuresAtNightEnd(cfg(), before, ends, false);
    expect(won.structures[0]?.hp).toBeLessThan(120);
    expect(lost.structures[0]?.hp).toBe(120);
    expect(won.structures[1]?.ruined).toBe(true);
    expect(lost.structures[1]?.ruined).toBe(true);
  });

  it("summarises what was lost and what repair costs (old ruins are not 'lost')", () => {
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
    expect(summary.repairGold).toBe(Math.ceil(60 * cfg().repairGoldPerHp));
    expect(structures[2]?.ruined).toBe(true);
    expect(structureSummaryText(cfg(), summary)).toBe(
      `Lost 1 palisade · repair ${summary.repairGold}g`,
    );
  });

  it("reports nothing for an untouched layout", () => {
    const layout = [palisade("a", 120)];
    const summary = summarizeStructureNight(cfg(), layout, layout);
    expect(structureSummaryText(cfg(), summary)).toBeNull();
  });
});
