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
    ensureDeferred: vi.fn(async () => undefined),
    report: fakeReport(),
    resolve: () => BOOT,
    ...over,
  };
}

describe("launchAdventureScene", () => {
  it("starts Adventure with the bootstrap payload once the chunk is ready", async () => {
    const { scene, start } = fakeScene(true);
    const deps = opts({ ensure: vi.fn(async () => undefined) });
    launchAdventureScene(scene, deps);
    await Promise.resolve();
    await Promise.resolve();
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
    expect(deps.report).not.toHaveBeenCalled();
  });

  it("waits for the Town icon batch and Defense assets before starting", async () => {
    const { scene, start } = fakeScene(true);
    let release!: () => void;
    const ensureAssets = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    launchAdventureScene(scene, opts({ ensureAssets }));
    await Promise.resolve();
    await Promise.resolve();
    expect(ensureAssets).toHaveBeenCalledWith(scene);
    expect(start).not.toHaveBeenCalled();
    release();
    await Promise.resolve();
    await Promise.resolve();
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
  });

  it("does not wait for deferred FX sheets or SFX before starting", async () => {
    const { scene, start } = fakeScene(true);
    const ensureDeferred = vi.fn(
      () =>
        new Promise<void>(() => {
          // never resolves: deferred work must not gate the launch
        }),
    );
    const ensureAssets = vi.fn(async () => undefined);
    launchAdventureScene(scene, opts({ ensureAssets, ensureDeferred }));
    await Promise.resolve();
    await Promise.resolve();
    expect(ensureDeferred).toHaveBeenCalledWith(scene);
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
  });

  it("ignores a failed deferred asset queue instead of opening an error panel", async () => {
    const { scene, start } = fakeScene(true);
    const error = new Error("deferred failed");
    const ensureDeferred = vi.fn(async () => {
      throw error;
    });
    const deps = opts({ ensureDeferred });
    launchAdventureScene(scene, deps);
    await Promise.resolve();
    await Promise.resolve();
    expect(ensureDeferred).toHaveBeenCalledWith(scene);
    expect(start).toHaveBeenCalledWith("Adventure", BOOT);
    expect(deps.report).not.toHaveBeenCalled();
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
