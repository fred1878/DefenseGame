import { describe, expect, it } from "vitest";
import { fitDetailLines } from "./gearPanelDetail";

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
});
