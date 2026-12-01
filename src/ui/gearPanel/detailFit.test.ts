import { describe, expect, it } from "vitest";
import { fitCompareRows, fitDetailLines } from "./gearPanelDetail";

// Detail-box heights in the panels: the bag box is the tight one.
const BAG_AREA = 1108 - 14 - (836 + 68); // 190px for lines + compare
const SHOP_AREA = 1086 - 14 - (742 + 68); // 262px

describe("detail line fit", () => {
  it("keeps the roomy pitch for a short roll", () => {
    const fit = fitDetailLines(4, BAG_AREA);
    expect(fit.pitch).toBe(22);
    expect(fit.shown).toBe(4);
  });

  it("fits a five-affix epic with its three base rows in the bag box", () => {
    // plate_cuirass: armour, max HP, move speed, then five affixes.
    const fit = fitDetailLines(8, BAG_AREA);
    expect(fit.shown).toBe(8);
    expect(fit.pitch).toBeLessThanOrEqual(22);
    expect(fit.pitch).toBeGreaterThanOrEqual(16);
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
