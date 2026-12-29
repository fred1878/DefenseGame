import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import { waveIntelLine } from "./waveIntel";

const wave = {
  rewardGold: 0,
  groups: [
    { atMs: 0, enemyId: "grunt", count: 4, intervalMs: 100 },
    { atMs: 200, enemyId: "fast_sapper", count: 2, intervalMs: 100 },
    { atMs: 400, enemyId: "grunt", count: 1, intervalMs: 100 },
  ],
};

describe("waveIntelLine", () => {
  it("stays empty without the permanent or a wave", () => {
    const save = createNewSave();
    expect(waveIntelLine(save, wave)).toBe("");
    expect(
      waveIntelLine({ ...save, permanents: ["wave_intel"] }, undefined),
    ).toBe("");
    expect(
      waveIntelLine(
        { ...save, permanents: ["wave_intel"] },
        { rewardGold: 0, groups: [] },
      ),
    ).toBe("");
  });

  it("names tonight's groups from enemy labels or ids", () => {
    const save = { ...createNewSave(), permanents: ["wave_intel"] };
    expect(
      waveIntelLine(save, wave, {
        grunt: { displayName: "Grunt" },
      }),
    ).toBe("Tonight: 5 Grunt, 2 Fast sapper");
  });
});
