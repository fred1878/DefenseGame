import { describe, expect, it } from "vitest";
import { defaultRawData, loadSimData } from "./simData";
import {
  breachRows,
  fullBuild,
  powerRows,
  structureReportText,
} from "./structureReport";

describe("structureReport", () => {
  const raw = defaultRawData();
  const data = loadSimData(raw);

  it("orders breach thresholds sapper < siege < grunt < reaver", () => {
    const t = Object.fromEntries(
      breachRows(raw, data.structures).map((r) => [r.id, r.threshold]),
    );
    expect(t.fast_sapper!).toBeLessThan(t.slow_siege!);
    expect(t.slow_siege!).toBeLessThan(t.grunt!);
    expect(t.grunt!).toBeLessThan(t.reaver!);
  });

  it("a full build respects the Yard cap and grows with the Yard", () => {
    const y1 = fullBuild(data.structures, 1);
    const y3 = fullBuild(data.structures, 3);
    expect(y1.items.length).toBe(data.structures.maxStructuresByYardLevel[0]);
    expect(y3.items.length).toBe(data.structures.maxStructuresByYardLevel[2]);
  });

  it("power rows start at the Yard unlock night and renders as text", () => {
    const rows = powerRows(data);
    expect(rows[0]?.night).toBe(data.structures.yardUnlockNight);
    expect(structureReportText(data, raw)).toContain(
      "Breach decision per enemy",
    );
  });
});
