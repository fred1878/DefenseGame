import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { asScene, fakeScene } from "../../test/fakeScene";

const mocks = vi.hoisted(() => ({
  reportFatal: vi.fn(),
  applyDefenseMapById: vi.fn(),
  setReverseSiegeDefenseRun: vi.fn(),
  ensureNightReady: vi.fn(() => Promise.resolve()),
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
  ensureNightReady: mocks.ensureNightReady,
}));
vi.mock("./townSetupSceneLifecycle", () => ({
  dismissTownSetupScenes: mocks.dismissTownSetupScenes,
}));

import { launchReverseSiegeDefense } from "./defenseLaunch";

function townScene() {
  const scene = fakeScene();
  const save = createNewSave();
  save.day = {
    segment: "afternoon",
    spent: ["morning"],
    activeRun: { activityId: "reverse_siege" },
  };
  scene.registry.set("save", save);
  const start = vi.fn();
  (scene.scene as unknown as { start: typeof start }).start = start;
  return { scene, start };
}

describe("launchReverseSiegeDefense", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.ensureNightReady.mockResolvedValue(undefined);
  });

  it("shows the fatal panel when the night gate fails", async () => {
    const { scene, start } = townScene();
    mocks.ensureNightReady.mockRejectedValueOnce(new Error("offline"));
    scene.registry.set("dataStore", {});

    launchReverseSiegeDefense(asScene(scene), "reverse_siege");
    await vi.waitFor(() => {
      expect(mocks.reportFatal).toHaveBeenCalled();
    });
    expect(start).not.toHaveBeenCalledWith("Defense");
  });

  it("loads defense maps before resolving the outing, then starts Defense", async () => {
    const { scene, start } = townScene();
    const store: {
      defenseMaps?: { maps: Array<{ id: string }> };
      getDayDefenseEncounter: () => {
        id: string;
        wave: { rewardGold: number; groups: Array<{ enemyId: string }> };
      };
    } = {
      getDayDefenseEncounter: () => ({
        id: "reverse_siege_raid",
        wave: { rewardGold: 0, groups: [{ enemyId: "grunt" }] },
      }),
    };
    mocks.ensureNightReady.mockImplementation(async () => {
      store.defenseMaps = { maps: [{ id: "town-market-street" }] };
    });
    scene.registry.set("dataStore", store);

    launchReverseSiegeDefense(asScene(scene), "reverse_siege");
    await vi.waitFor(() => {
      expect(start).toHaveBeenCalledWith("Defense");
    });
    expect(mocks.ensureNightReady).toHaveBeenCalled();
    expect(mocks.applyDefenseMapById).toHaveBeenCalledWith(
      store.defenseMaps,
      "town-market-street",
    );
    expect(mocks.reportFatal).not.toHaveBeenCalled();
  });

  it("shows the fatal panel when the outing cannot be resolved", async () => {
    const { scene, start } = townScene();
    scene.registry.set("dataStore", {
      defenseMaps: { maps: [{ id: "town-market-street" }] },
      getDayDefenseEncounter: () => undefined,
    });

    launchReverseSiegeDefense(asScene(scene), "reverse_siege");
    await vi.waitFor(() => {
      expect(mocks.reportFatal).toHaveBeenCalled();
    });
    expect(start).not.toHaveBeenCalledWith("Defense");
    const opts = mocks.reportFatal.mock.calls[0]?.[1] as {
      onRetry: () => void;
      onClose: () => void;
    };
    opts.onClose();
    expect(start).toHaveBeenCalledWith("Town");
    opts.onRetry();
    await vi.waitFor(() => {
      expect(mocks.ensureNightReady).toHaveBeenCalledTimes(2);
    });
  });

  it("does not start Defense after Town has already left", async () => {
    const { scene, start } = townScene();
    scene.registry.set("dataStore", {
      defenseMaps: { maps: [{ id: "town-market-street" }] },
      getDayDefenseEncounter: () => ({
        id: "reverse_siege_raid",
        wave: { rewardGold: 0, groups: [{ enemyId: "grunt" }] },
      }),
    });
    (scene.sys as { isActive: () => boolean }).isActive = () => false;

    launchReverseSiegeDefense(asScene(scene), "reverse_siege");
    await vi.waitFor(() => {
      expect(mocks.ensureNightReady).toHaveBeenCalled();
    });
    expect(start).not.toHaveBeenCalledWith("Defense");
    expect(mocks.reportFatal).not.toHaveBeenCalled();
  });

  it("stays quiet when the night gate fails after Town has left", async () => {
    const { scene, start } = townScene();
    mocks.ensureNightReady.mockRejectedValueOnce(new Error("offline"));
    scene.registry.set("dataStore", {});
    (scene.sys as { isActive: () => boolean }).isActive = () => false;

    launchReverseSiegeDefense(asScene(scene));
    await vi.waitFor(() => {
      expect(mocks.ensureNightReady).toHaveBeenCalled();
    });
    expect(mocks.reportFatal).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalledWith("Defense");
  });
});
