import { beforeEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { ensureFortifyScene } from "../loading/lazyScenes";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";
import {
  closeTownSetupScene,
  dismissTownSetupScenes,
  openFortifyScene,
  pauseTownForSetup,
  sleepTownSetupScene,
} from "./townSetupSceneLifecycle";

vi.mock("../loading/lazyScenes", () => ({
  ensureFortifyScene: vi.fn(),
  ensureEndlessModeSetupScene: vi.fn(),
  ensureWavePlannerSetupScene: vi.fn(),
}));

vi.mock("../../ui/panels/FatalErrorPanel", () => ({ reportFatal: vi.fn() }));

const launchData = () => ({
  getSave: vi.fn(),
  onSaveChanged: vi.fn(),
  onClose: vi.fn(),
});

describe("G2 town setup lifecycle branches", () => {
  beforeEach(() => {
    vi.mocked(ensureFortifyScene).mockReset();
    vi.mocked(reportFatal).mockReset();
  });

  it("does not pause Town twice", () => {
    const pause = vi.fn();
    const town = {
      scene: { key: "Town", isPaused: () => true, pause },
    } as unknown as Phaser.Scene;

    pauseTownForSetup(town);

    expect(pause).not.toHaveBeenCalled();
  });

  it("stops an active setup scene before relaunching it", async () => {
    vi.mocked(ensureFortifyScene).mockResolvedValueOnce(undefined);
    const stop = vi.fn();
    const launch = vi.fn();
    const bringToTop = vi.fn();
    const host = {
      scene: {
        key: "Town",
        manager: {},
        isActive: () => true,
        isPaused: () => false,
        pause: vi.fn(),
        get: () => ({ scene: { isActive: () => true } }),
        stop,
        launch,
        bringToTop,
      },
      game: { scene: { getScene: () => null } },
    } as unknown as Phaser.Scene;

    openFortifyScene(host, launchData());

    await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
    expect(stop).toHaveBeenCalledWith("TownFortify");
    expect(bringToTop).toHaveBeenCalledWith("TownFortify");
  });

  it("sleeps an active setup scene and resumes its paused Town", () => {
    const sleep = vi.fn();
    const resume = vi.fn();
    const town = {
      scene: { key: "Town", isPaused: () => true, resume },
    };
    const setup = {
      sys: { isActive: () => true },
      scene: {
        key: "TownFortify",
        sleep,
        get: (key: string) => (key === "Town" ? town : null),
      },
    } as unknown as Phaser.Scene;

    sleepTownSetupScene(setup);

    expect(sleep).toHaveBeenCalledWith("TownFortify");
    expect(resume).toHaveBeenCalled();
  });

  it("handles a setup scene with no Town and an inactive setup", () => {
    const sleep = vi.fn();
    const setup = {
      sys: { isActive: () => false },
      scene: { key: "TownFortify", sleep, get: () => null },
    } as unknown as Phaser.Scene;

    expect(() => sleepTownSetupScene(setup)).not.toThrow();
    expect(sleep).not.toHaveBeenCalled();
  });

  it("dismisses setup scenes when Town is already gone", () => {
    const stop = vi.fn();
    const game = {
      scene: { getScene: () => null, stop },
    } as unknown as Phaser.Game;

    expect(() => dismissTownSetupScenes(game)).not.toThrow();
    expect(stop).not.toHaveBeenCalled();
  });

  it("closes a setup scene without a Town to resume", () => {
    const stop = vi.fn();
    const setup = {
      scene: { key: "TownFortify", stop, get: () => null },
    } as unknown as Phaser.Scene;

    expect(() => closeTownSetupScene(setup)).not.toThrow();
    expect(stop).toHaveBeenCalledWith("TownFortify");
  });
});
