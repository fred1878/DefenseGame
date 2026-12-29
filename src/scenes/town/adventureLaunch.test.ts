import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import type {
  AdventureBootstrapOk,
  AdventureBootstrapResult,
} from "../../systems/adventureBootstrap";
import {
  launchAdventureScene,
  type AdventureLaunchDeps,
} from "./adventureLaunch";

const loader = vi.hoisted(() => ({
  ensureTownFluffLoaded: vi.fn<(scene: Phaser.Scene) => Promise<void>>(
    async () => undefined,
  ),
  ensureDefenseAssetsLoaded: vi.fn<(scene: Phaser.Scene) => Promise<void>>(
    async () => undefined,
  ),
  ensureDefenseFxLoaded: vi.fn<(scene: Phaser.Scene) => Promise<void>>(
    async () => undefined,
  ),
  ensureTownSfxLoaded: vi.fn<(scene: Phaser.Scene) => Promise<void>>(
    async () => undefined,
  ),
}));

vi.mock("../loading/GameAssetLoader", () => loader);

const BOOT: AdventureBootstrapOk = {
  ok: true,
  activityId: "hunt",
  activity: {
    id: "hunt",
    kind: "adventure",
    label: "Mist Hunt",
    segments: ["morning"],
    exclusive: true,
    durationSegments: 1,
    nightMin: 1,
    mapSize: "small",
    adventureMapId: "adv-a",
    rewards: [],
  },
  map: { id: "adv-a", locationLabel: "Map A", spawnZones: [] },
  encounter: undefined,
  playerHp: 20,
  playerHpMax: 20,
};

function fakeScene(active = true) {
  const start = vi.fn();
  return {
    start,
    scene: {
      sys: { isActive: () => active },
      scene: { start },
      game: {
        registry: { get: () => true },
      } as unknown as Phaser.Game,
      registry: {},
    } as unknown as Phaser.Scene,
  };
}

type ReportFn = AdventureLaunchDeps["report"];
type ReportCalls = { mock: { calls: Array<Parameters<ReportFn>> } };

function fakeReport(): ReportFn & ReportCalls {
  return vi.fn() as unknown as ReportFn & ReportCalls;
}

function opts(over: Partial<AdventureLaunchDeps> = {}): AdventureLaunchDeps {
  return {
    ensure: vi.fn(async () => undefined),
    ensureAssets: vi.fn(async () => undefined),
    report: fakeReport(),
    resolve: () => BOOT,
    ...over,
  };
}

describe("launchAdventureScene", () => {
  it("starts Adventure with the bootstrap payload once the chunk is ready", async () => {
    const { scene, start } = fakeScene(true);
    const deps = opts();
    launchAdventureScene(scene, deps);
    await Promise.resolve();
    await Promise.resolve();
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
    expect(deps.report).not.toHaveBeenCalled();
  });

  it("waits for the Town icon batch and Defense boot art, not the deferred FX/SFX", async () => {
    const { scene, start } = fakeScene(true);
    let releaseFluff!: () => void;
    loader.ensureTownFluffLoaded.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          releaseFluff = resolve;
        }),
    );
    launchAdventureScene(scene, {
      ensure: vi.fn(async () => undefined),
      report: fakeReport(),
      resolve: () => BOOT,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(loader.ensureTownFluffLoaded).toHaveBeenCalledWith(scene);
    expect(loader.ensureDefenseAssetsLoaded).toHaveBeenCalledWith(scene);
    expect(loader.ensureDefenseFxLoaded).not.toHaveBeenCalled();
    expect(loader.ensureTownSfxLoaded).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    releaseFluff();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
  });

  it("does not start when Town is no longer active after the chunk loads", async () => {
    const { scene, start } = fakeScene(false);
    launchAdventureScene(scene, opts());
    await Promise.resolve();
    expect(start).not.toHaveBeenCalled();
  });

  it("reports a resolve failure with retry and a close that returns to Town", async () => {
    const { scene, start } = fakeScene(true);
    const resolve = vi
      .fn<() => AdventureBootstrapResult>()
      .mockReturnValueOnce({ ok: false, reason: "No committed outing." })
      .mockReturnValueOnce(BOOT);
    const report = fakeReport();
    const deps = opts({ resolve, report });
    launchAdventureScene(scene, deps);
    expect(report).toHaveBeenCalledTimes(1);
    const [reportedScene, first] = report.mock.calls[0]!;
    expect(reportedScene).toBe(scene);
    expect(first.title).toBe("Could not start outing");
    expect(first.message).toBe("No committed outing.");
    expect((first.error as Error).message).toBe("No committed outing.");
    first.onRetry();
    await Promise.resolve();
    await Promise.resolve();
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
    (first.onClose as () => void)();
    expect(start).toHaveBeenCalledWith("Town");
  });

  it("reports a chunk failure while Town is active and stays quiet when it is gone", async () => {
    const error = new Error("chunk failed");
    const active = fakeScene(true);
    const activeReport = fakeReport();
    const activeDeps = opts({
      ensure: vi.fn(async () => {
        throw error;
      }),
      report: activeReport,
    });
    launchAdventureScene(active.scene, activeDeps);
    await Promise.resolve();
    await Promise.resolve();
    expect(activeReport).toHaveBeenCalledTimes(1);
    const [, first] = activeReport.mock.calls[0]!;
    expect(first.message).toBe("Check your connection and try again.");
    expect(first.error).toBe(error);
    expect(active.start).not.toHaveBeenCalled();

    const gone = fakeScene(false);
    const goneReport = fakeReport();
    const goneDeps = opts({
      ensure: vi.fn(async () => {
        throw error;
      }),
      report: goneReport,
    });
    launchAdventureScene(gone.scene, goneDeps);
    await Promise.resolve();
    await Promise.resolve();
    expect(goneReport).not.toHaveBeenCalled();
  });
});
