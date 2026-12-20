import { beforeEach, describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import {
  openEndlessModeSetupScene,
  openFortifyScene,
  openWavePlannerSetupScene,
  pumpPausedTownPrefetch,
} from "./townSetupSceneLifecycle";
import {
  ensureEndlessModeSetupScene,
  ensureFortifyScene,
  ensureWavePlannerSetupScene,
} from "../loading/lazyScenes";
import { reportFatal } from "../../ui/panels/FatalErrorPanel";

vi.mock("../loading/lazyScenes", () => ({
  ensureFortifyScene: vi.fn(),
  ensureEndlessModeSetupScene: vi.fn(),
  ensureWavePlannerSetupScene: vi.fn(),
}));

vi.mock("../../ui/panels/FatalErrorPanel", () => ({ reportFatal: vi.fn() }));

/** A Town host whose chunk loads; `active` names a setup scene already up. */
function openHost(opts: { active?: string } = {}) {
  const launch = vi.fn();
  const host = {
    scene: {
      key: "Town",
      manager: {},
      isActive: () => true,
      isPaused: () => false,
      pause: vi.fn(),
      get: () => null,
      launch,
      bringToTop: vi.fn(),
    },
    game: {
      scene: {
        getScene: vi.fn((key: string) =>
          opts.active === key ? { scene: { isActive: () => true } } : null,
        ),
      },
    },
  };
  return { host: host as unknown as Phaser.Scene, launch };
}

function town({ paused, loading }: { paused: boolean; loading: boolean }) {
  const update = vi.fn();
  const scene = {
    scene: {
      key: "Town",
      isPaused: vi.fn((key: string) => paused && key === "Town"),
    },
    load: { isLoading: vi.fn(() => loading), update },
  } as unknown as Phaser.Scene;
  return { scene, update };
}

describe("pumpPausedTownPrefetch", () => {
  it("refills a paused Town's loader while the prefetch is still running", () => {
    const { scene, update } = town({ paused: true, loading: true });
    pumpPausedTownPrefetch(scene);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("leaves a running Town to its own loader update", () => {
    const { scene, update } = town({ paused: false, loading: true });
    pumpPausedTownPrefetch(scene);
    expect(update).not.toHaveBeenCalled();
  });

  it("does nothing once the prefetch has finished", () => {
    const { scene, update } = town({ paused: true, loading: false });
    pumpPausedTownPrefetch(scene);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("openFortifyScene", () => {
  beforeEach(() => {
    vi.mocked(ensureFortifyScene).mockReset();
    vi.mocked(reportFatal).mockReset();
  });

  const launchData = () => ({
    getSave: vi.fn(),
    onSaveChanged: vi.fn(),
    onClose: vi.fn(),
  });

  // The Yard's tap must not be a silent no-op when Fortify's chunk cannot load.
  it("reports a failed chunk fetch instead of dropping the tap", async () => {
    vi.mocked(ensureFortifyScene).mockRejectedValueOnce(new Error("chunk 404"));
    const host = {
      scene: { manager: {}, isActive: () => true },
    } as unknown as Phaser.Scene;

    openFortifyScene(host, launchData());

    await vi.waitFor(() => expect(reportFatal).toHaveBeenCalledOnce());
    // Retry re-fetches (the failed load is not memoised) and Close gets the
    // player out from under the modal, which covers every town touch area.
    expect(reportFatal).toHaveBeenCalledWith(
      host,
      expect.objectContaining({
        title: "Could not open the Yard",
        onRetry: expect.any(Function),
        onClose: expect.any(Function),
      }),
    );

    vi.mocked(ensureFortifyScene).mockRejectedValueOnce(
      new Error("chunk 404 again"),
    );
    const opts = vi.mocked(reportFatal).mock.calls[0]![1] as unknown as {
      onRetry: () => void;
    };
    opts.onRetry();
    await vi.waitFor(() => expect(reportFatal).toHaveBeenCalledTimes(2));
  });

  it("stays quiet when the Town is gone by the time the fetch fails", async () => {
    vi.mocked(ensureFortifyScene).mockRejectedValueOnce(new Error("chunk 404"));
    const host = {
      scene: { manager: null, isActive: () => false },
    } as unknown as Phaser.Scene;

    openFortifyScene(host, launchData());

    await vi.waitFor(() => expect(ensureFortifyScene).toHaveBeenCalledOnce());
    await new Promise((r) => setTimeout(r, 0));
    expect(reportFatal).not.toHaveBeenCalled();
  });

  it("launches the Yard once its chunk is ready", async () => {
    vi.mocked(ensureFortifyScene).mockResolvedValueOnce(undefined);
    const { host, launch } = openHost();

    openFortifyScene(host, launchData());

    await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
    expect(launch).toHaveBeenCalledWith("TownFortify", expect.anything());
  });

  // A stalled attempt can land after a retry already opened the Yard: the late
  // one must not restart the panel the player is looking at.
  it("keeps the Yard that is already open when a late attempt lands", async () => {
    vi.mocked(ensureFortifyScene).mockResolvedValueOnce(undefined);
    const { host, launch } = openHost({ active: "TownFortify" });

    openFortifyScene(host, launchData());

    await vi.waitFor(() => expect(ensureFortifyScene).toHaveBeenCalledOnce());
    await new Promise((r) => setTimeout(r, 0));
    expect(launch).not.toHaveBeenCalled();
  });
});

describe("the roster buildings' chunk", () => {
  beforeEach(() => {
    vi.mocked(ensureEndlessModeSetupScene).mockReset();
    vi.mocked(ensureWavePlannerSetupScene).mockReset();
    vi.mocked(reportFatal).mockReset();
  });

  // The well and the clinic open their rosters through a lazily imported scene
  // too, so a failed or stalled chunk used to leave their taps silent (and the
  // rejection unhandled).
  it("reports a failed endless chunk on the well's tap", async () => {
    vi.mocked(ensureEndlessModeSetupScene).mockRejectedValueOnce(
      new Error("chunk 404"),
    );
    const { host } = openHost();

    openEndlessModeSetupScene(host, { onStart: vi.fn() });

    await vi.waitFor(() => expect(reportFatal).toHaveBeenCalledOnce());
    expect(reportFatal).toHaveBeenCalledWith(
      host,
      expect.objectContaining({
        title: "Could not open the endless roster",
      }),
    );
  });

  it("reports a failed wave planner chunk on the clinic's tap", async () => {
    vi.mocked(ensureWavePlannerSetupScene).mockRejectedValueOnce(
      new Error("chunk 404"),
    );
    const { host } = openHost();

    openWavePlannerSetupScene(host, { onStart: vi.fn() });

    await vi.waitFor(() => expect(reportFatal).toHaveBeenCalledOnce());
    expect(reportFatal).toHaveBeenCalledWith(
      host,
      expect.objectContaining({ title: "Could not open the wave planner" }),
    );
  });

  it("launches the endless roster once its chunk is ready", async () => {
    vi.mocked(ensureEndlessModeSetupScene).mockResolvedValueOnce(undefined);
    const { host, launch } = openHost();

    openEndlessModeSetupScene(host, { onStart: vi.fn() });

    await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
    expect(launch).toHaveBeenCalledWith("TownEndlessSetup", expect.anything());
  });

  it("launches the wave planner once its chunk is ready", async () => {
    vi.mocked(ensureWavePlannerSetupScene).mockResolvedValueOnce(undefined);
    const { host, launch } = openHost();

    openWavePlannerSetupScene(host, { onStart: vi.fn() });

    await vi.waitFor(() => expect(launch).toHaveBeenCalledOnce());
    expect(launch).toHaveBeenCalledWith(
      "TownWavePlannerSetup",
      expect.anything(),
    );
  });
});
