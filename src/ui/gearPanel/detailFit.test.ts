import { describe, expect, it } from "vitest";
import { fitCompareRows, fitDetailLines } from "./gearPanelDetail";

// Detail-box heights in the panels: the bag box is the tight one. Lines start
// 90 px under the card's top when an item has a tile.
const BAG_AREA = 1108 - 14 - (836 + 90); // 168px for lines + compare
const SHOP_AREA = 1086 - 14 - (742 + 90); // 240px

describe("detail line fit", () => {
  it("keeps the roomy pitch for a short roll", () => {
    const fit = fitDetailLines(4, BAG_AREA);
    expect(fit.pitch).toBe(22);
    expect(fit.shown).toBe(4);
  });

  it("trims a wide roll in the bag box to keep a two-row table", () => {
    // plate_cuirass: armour, max HP, move speed, then five affixes. Nine lines
    // at 16 px leave 24 px, so the tail gives way: five lines, the "+N more"
    // note, then a table with two rows under it.
    for (const count of [7, 8, 9, 10]) {
      const fit = fitDetailLines(count, BAG_AREA);
      expect(fit.shown).toBe(5);
      expect(fit.pitch).toBeGreaterThanOrEqual(16);
      expect(BAG_AREA - fit.shown * fit.pitch).toBeGreaterThanOrEqual(88);
    }
  });

  it("fits ten lines in the taller shop box", () => {
    const fit = fitDetailLines(10, SHOP_AREA);
    expect(fit.shown).toBe(10);
    expect(fit.pitch).toBeGreaterThanOrEqual(16);
  });

  it("reports the lines it cannot draw instead of overrunning", () => {
    const fit = fitDetailLines(20, BAG_AREA);
    expect(fit.shown).toBeLessThan(20);
    expect(fit.shown * fit.pitch).toBeLessThanOrEqual(BAG_AREA);
  });

  it("is stable for an empty line list", () => {
    expect(fitDetailLines(0, BAG_AREA)).toEqual({ pitch: 22, shown: 0 });
  });

  it("leaves a nine-line shop roll room for a three-row table", () => {
    const fit = fitDetailLines(9, SHOP_AREA);
    expect(fit.shown).toBe(9);
    expect(SHOP_AREA - fit.shown * fit.pitch).toBeGreaterThanOrEqual(96);
  });

  it("gives a ten-line shop roll a two-row table rather than one row", () => {
    const fit = fitDetailLines(10, SHOP_AREA);
    expect(fit.shown).toBe(10);
    expect(SHOP_AREA - fit.shown * fit.pitch).toBeGreaterThanOrEqual(64);
  });
});

describe("compare row fit", () => {
  const row = (label: string, keep = false) => ({
    label,
    from: "0",
    to: "1",
    delta: "▲1",
    better: true,
    ...(keep ? { keep } : {}),
  });

  it("keeps the leading rows and the pinned gold row when trimming", () => {
    const rows = [
      row("A"),
      row("B"),
      row("C"),
      row("D"),
      row("Gold after sale", true),
    ];
    expect(fitCompareRows(rows, 3).map((r) => r.label)).toEqual([
      "A",
      "B",
      "Gold after sale",
    ]);
    expect(fitCompareRows(rows, 1).map((r) => r.label)).toEqual([
      "Gold after sale",
    ]);
  });

  it("returns every row untouched when they all fit", () => {
    const rows = [row("A"), row("B")];
    expect(fitCompareRows(rows, 8)).toBe(rows);
  });
});
