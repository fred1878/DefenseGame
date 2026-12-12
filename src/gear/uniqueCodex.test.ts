import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { recordUniqueDiscovery } from "./uniqueCodex";

describe("recordUniqueDiscovery", () => {
  it("records a unique with the night it was found", () => {
    const save = createNewSave();
    const next = recordUniqueDiscovery(save, "spark_band", 4);
    expect(next.discoveredUniques).toEqual({ spark_band: 4 });
    expect(save.discoveredUniques).toEqual({});
  });

  it("keeps the first night and returns the same save", () => {
    const save = { ...createNewSave(), discoveredUniques: { spark_band: 2 } };
    expect(recordUniqueDiscovery(save, "spark_band", 9)).toBe(save);
    expect(save.discoveredUniques).toEqual({ spark_band: 2 });
  });

  it("keeps the other ids when it records one", () => {
    const save = { ...createNewSave(), discoveredUniques: { flamebrand: 1 } };
    expect(
      recordUniqueDiscovery(save, "spark_band", 3).discoveredUniques,
    ).toEqual({ flamebrand: 1, spark_band: 3 });
  });

  it("clamps a bad night to the first night", () => {
    const save = createNewSave();
    expect(recordUniqueDiscovery(save, "a", 0).discoveredUniques).toEqual({
      a: 1,
    });
    expect(recordUniqueDiscovery(save, "b", 2.9).discoveredUniques).toEqual({
      b: 2,
    });
    expect(
      recordUniqueDiscovery(save, "c", Number.NaN).discoveredUniques,
    ).toEqual({ c: 1 });
  });
});
