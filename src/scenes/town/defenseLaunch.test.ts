import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { asScene, fakeScene } from "../../test/fakeScene";

const mocks = vi.hoisted(() => ({
  reportFatal: vi.fn(),
  applyDefenseMapById: vi.fn(),
  setReverseSiegeDefenseRun: vi.fn(),
  ensureTownFluffLoaded: vi.fn(() => Promise.resolve()),
  ensureDefenseAssetsLoaded: vi.fn(() => Promise.resolve()),
  dismissTownSetupScenes: vi.fn(),
}));

vi.mock("../../ui/panels/FatalErrorPanel", () => ({
  reportFatal: mocks.reportFatal,
}));
vi.mock("../../core/data/applyDefenseMaps", () => ({
  applyDefenseMapById: mocks.applyDefenseMapById,
}));
vi.mock("../../core/defenseRunMode", () => ({
  setReverseSiegeDefenseRun: mocks.setReverseSiegeDefenseRun,
}));
vi.mock("../loading/GameAssetLoader", () => ({
  ensureTownFluffLoaded: mocks.ensureTownFluffLoaded,
  ensureDefenseAssetsLoaded: mocks.ensureDefenseAssetsLoaded,
}));
vi.mock("./townSetupSceneLifecycle", () => ({
  dismissTownSetupScenes: mocks.dismissTownSetupScenes,
}));

import { launchReverseSiegeDefense } from "./defenseLaunch";

describe("launchReverseSiegeDefense", () => {
  it("shows the fatal panel when defense data fails to load", async () => {
    const scene = fakeScene();
    const save = createNewSave();
    save.day = {
      segment: "afternoon",
      spent: ["morning"],
      activeRun: { activityId: "reverse_siege" },
    };
    scene.registry.set("save", save);
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    scene.registry.set("dataStore", {
      defenseMaps: { maps: [{ id: "town-market-street" }] },
      getDayDefenseEncounter: () => ({
        id: "reverse_siege_raid",
        wave: { rewardGold: 0, groups: [{ enemyId: "grunt" }] },
      }),
      ensureDefenseDataLoaded: load,
    });
    const start = vi.fn();
    (scene.scene as unknown as { start: typeof start }).start = start;

    launchReverseSiegeDefense(asScene(scene), "reverse_siege");
    await vi.waitFor(() => {
      expect(mocks.reportFatal).toHaveBeenCalled();
    });
    expect(load).toHaveBeenCalled();
    expect(start).not.toHaveBeenCalledWith("Defense");
  });
});
