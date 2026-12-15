import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataStore } from "../../core/data/DataStore";
import { getDataStore, REGISTRY_DATA_STORE_KEY } from "../../core/registryKeys";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../../test/scene/townBoot";
import { startNightFromTown } from "../../test/scene/sceneFlow";
import type { AllyReviveButton } from "../../ui/hud/AllyReviveButton";
import { containerScreenRect } from "../../ui/touch/touchButtonGeometry";
import type { DefenseScene } from "../DefenseScene";
import { DEFENSE_ASSETS_READY_KEY } from "../loading/GameAssetLoader";
import { createDefenseSceneE2eHost } from "./DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defenseSceneE2eHook";

/** The fatal panel's title for a failed night load, recorded per call. */
const fatal = vi.hoisted(() => ({ calls: [] as unknown[][] }));

vi.mock("../../ui/panels/FatalErrorPanel", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("../../ui/panels/FatalErrorPanel")>();
  return {
    ...real,
    reportFatal: (...args: Parameters<typeof real.reportFatal>) => {
      fatal.calls.push(args);
      return real.reportFatal(...args);
    },
  };
});

/** The Gravecall charge button the night's HUD built. */
const reviveButton = (defense: DefenseScene): AllyReviveButton =>
  (defense as unknown as { reviveBtn: AllyReviveButton }).reviveBtn;

describe("DefenseSceneSetup guards (real Phaser)", { timeout: 60_000 }, () => {
  let boot: TownBoot;
  let defense: DefenseScene;

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(17);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
  });

  afterAll(async () => {
    await boot?.teardown();
  });

  it("drops a revive tap once the night has ended", () => {
    const button = reviveButton(defense).btn.container;
    const raise = vi.spyOn(defense.run.allies, "raiseZombie");
    // Shown so the real tap reaches it; the charge itself is not needed.
    button.setVisible(true);
    const at = () => {
      const r = containerScreenRect(button);
      boot.h.tap(r.x + r.width / 2, r.y + r.height / 2);
    };

    at();
    expect(raise).toHaveBeenCalledTimes(1);

    // A tapped revive after the night's last beat must not raise a corpse.
    defense.run.nightEnded = true;
    at();
    expect(raise).toHaveBeenCalledTimes(1);

    defense.run.nightEnded = false;
    button.setVisible(false);
  });

  it("reports a failed night load, but stays quiet once the scene is gone", async () => {
    const store = getDataStore(defense.registry) as DataStore;
    /** One settle per night load the gate waits on. */
    const loads: Array<(error: unknown) => void> = [];
    // A night that starts before its data is ready waits on this load. Each
    // one is failed by hand below, before or after the scene is stopped.
    store.defenseDataReady = false;
    store.ensureDefenseDataLoaded = () =>
      new Promise<void>((_, reject) => {
        loads.push(reject);
      });
    defense.registry.set(REGISTRY_DATA_STORE_KEY, store);
    defense.game.registry.set(DEFENSE_ASSETS_READY_KEY, false);
    /** Let the rejected load reach its handler, then run a few frames. */
    const settle = async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      boot.h.step(4);
    };

    defense.scene.restart();
    boot.h.step(4);
    expect(loads).toHaveLength(1);
    fatal.calls.length = 0;
    loads[0]!(new Error("Failed to load data/defense.json"));
    await settle();
    // The night is up, so the player is told and offered the retry plate.
    expect(fatal.calls).toHaveLength(1);
    expect(fatal.calls[0]?.[1]).toMatchObject({
      title: "Could not load defense",
    });
    const opts = fatal.calls[0]?.[1] as {
      onRetry: () => void;
      onClose: () => void;
    };
    const restartSpy = vi.spyOn(defense.scene, "restart") as unknown as {
      mockImplementation: (fn: () => void) => unknown;
    } & ReturnType<typeof vi.spyOn>;
    const startSpy = vi.spyOn(defense.scene, "start") as unknown as {
      mockImplementation: (fn: () => void) => unknown;
    } & ReturnType<typeof vi.spyOn>;
    restartSpy.mockImplementation(() => undefined);
    startSpy.mockImplementation(() => undefined);
    opts.onRetry();
    opts.onClose();
    expect(restartSpy).toHaveBeenCalledTimes(1);
    expect(startSpy).toHaveBeenCalledWith("Town");
    restartSpy.mockRestore();
    startSpy.mockRestore();

    defense.scene.restart();
    boot.h.step(4);
    expect(loads).toHaveLength(2);
    defense.scene.stop();
    boot.h.step(2);
    expect(defense.scene.isActive()).toBe(false);
    fatal.calls.length = 0;
    loads[1]!(new Error("Failed to load data/defense.json"));
    await settle();
    // The retry plate would hang over a scene that no longer exists.
    expect(fatal.calls).toEqual([]);
  });
});
