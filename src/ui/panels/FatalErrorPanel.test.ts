import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeEventData, fakePointer } from "../../test/fakeInput";
import {
  asScene,
  fakeScene,
  type FakeGameObject,
  UI_AUDIO_KEYS,
} from "../../test/fakeScene";
import { clearPlayedUiSfx, playedUiSfx } from "../../test/uiSound";
import { AssetLoadError } from "../../core/loading/loadFailure";
import { FatalErrorPanel, reportFatal } from "./FatalErrorPanel";

type Internals = { buttons: Array<{ container: FakeGameObject }> };

function tap(scene: ReturnType<typeof fakeScene>, c: FakeGameObject) {
  c.emit("pointerdown", fakePointer(0, 0, 1), 0, 0, fakeEventData());
  scene.input.hitTestPointer.mockReturnValueOnce([c]);
  scene.input.emit("pointerup", fakePointer(0, 0, 1));
}

describe("FatalErrorPanel", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("shows title, message, Retry and Copy report by default", () => {
    const scene = fakeScene();
    const onRetry = vi.fn();
    const panel = new FatalErrorPanel(asScene(scene), {
      title: "Failed to load data",
      message: "Try again.",
      onRetry,
    });
    const texts = scene.made("text").map((t) => t.args[2]);
    expect(texts).toContain("Failed to load data");
    expect(texts).toContain("Try again.");
    expect((panel as unknown as Internals).buttons).toHaveLength(2);
    expect(panel.isOpen).toBe(true);
  });

  it("plays open on show, close on Retry, and stays quiet on teardown", () => {
    const scene = fakeScene({ audio: UI_AUDIO_KEYS });
    const panel = new FatalErrorPanel(asScene(scene), {
      title: "x",
      onRetry: vi.fn(),
    });
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_open"]);
    clearPlayedUiSfx(scene);
    scene.time.now += 200;

    const retry = (panel as unknown as Internals).buttons[0]!;
    tap(scene, retry.container);
    expect(playedUiSfx(scene)).toEqual(["sfx_ui_panel_close"]);
    clearPlayedUiSfx(scene);
    panel.destroy();
    expect(playedUiSfx(scene)).toEqual([]);

    // Scene shutdown of an open fatal panel is silent.
    const tornScene = fakeScene({ audio: UI_AUDIO_KEYS });
    const torn = new FatalErrorPanel(asScene(tornScene), {
      title: "x",
      onRetry: vi.fn(),
    });
    clearPlayedUiSfx(tornScene);
    tornScene.time.now += 200;
    tornScene.events.emit("shutdown");
    expect(torn.isOpen).toBe(false);
    expect(playedUiSfx(tornScene)).toEqual([]);
  });

  it("Retry closes the panel and then retries once", () => {
    const scene = fakeScene();
    const onRetry = vi.fn();
    const panel = new FatalErrorPanel(asScene(scene), {
      title: "x",
      onRetry,
    });
    const retry = (panel as unknown as Internals).buttons[0]!;
    tap(scene, retry.container);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(panel.isOpen).toBe(false);
    tap(scene, retry.container);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("Close runs onClose instead of retrying", () => {
    const scene = fakeScene();
    const onRetry = vi.fn();
    const onClose = vi.fn();
    const panel = new FatalErrorPanel(asScene(scene), {
      title: "x",
      onRetry,
      onClose,
      closeLabel: "Back",
    });
    const buttons = (panel as unknown as Internals).buttons;
    expect(buttons).toHaveLength(3);
    tap(scene, buttons[2]!.container);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    expect(panel.isOpen).toBe(false);
  });

  it("reportFatal logs the error and opens the panel", () => {
    const scene = fakeScene();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Error("boom");
    const panel = reportFatal(asScene(scene), {
      title: "Oops",
      error: err,
      onRetry: () => {},
    });
    expect(log).toHaveBeenCalledWith("Oops", err);
    expect(log).toHaveBeenLastCalledWith("Load failure", {
      title: "Oops",
      assetKey: null,
      scene: "FakeScene",
      reason: "boom",
      message: "boom",
      optional: false,
    });
    expect(panel.isOpen).toBe(true);
    panel.destroy();
    panel.destroy();
    expect(panel.isOpen).toBe(false);
  });

  it("logs the asset key, scene and reason for a load failure", () => {
    const scene = fakeScene();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const panel = reportFatal(asScene(scene), {
      title: "Could not load defense",
      error: new AssetLoadError(
        "Failed to load asset: enemy_grunt",
        "enemy_grunt",
        "Town",
        "load-error",
      ),
      onRetry: () => {},
    });
    expect(log).toHaveBeenLastCalledWith("Load failure", {
      title: "Could not load defense",
      assetKey: "enemy_grunt",
      scene: "Town",
      reason: "load-error",
      message: "Failed to load asset: enemy_grunt",
      optional: false,
    });
    panel.destroy();
  });

  it("replaces an open panel on the same scene instead of stacking two", () => {
    const scene = fakeScene();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const first = reportFatal(asScene(scene), {
      title: "Could not load town assets",
      onRetry: () => {},
    });
    const second = reportFatal(asScene(scene), {
      title: "Could not load defense",
      onRetry: () => {},
    });

    const rootOf = (panel: FatalErrorPanel): FakeGameObject =>
      (panel as unknown as { modal: { root: FakeGameObject } }).modal.root;
    expect(first.isOpen).toBe(false);
    expect(second.isOpen).toBe(true);
    // Only the newer panel's root is still alive.
    expect(rootOf(first).destroyed).toBe(true);
    expect(rootOf(second).destroyed).toBe(false);
    second.destroy();
  });

  it("copies a report with the build id, seed and failure details", async () => {
    vi.stubEnv("VITE_BUILD_ID", "abc123");
    const writeText = vi.fn(async (_text: string) => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const scene = fakeScene();
    scene.registry.set("save", { runSeed: 4242 });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const panel = reportFatal(asScene(scene), {
      title: "Could not load defense",
      message: "Try again.",
      error: new AssetLoadError(
        "Failed to load asset: fx_a",
        "fx_a",
        "Defense",
        "load-error",
        true,
      ),
      onRetry: () => {},
    });

    const buttons = (panel as unknown as Internals).buttons;
    const feedback = scene.made("text").find((t) => t.args[2] === "")!;
    tap(scene, buttons[1]!.container);
    await Promise.resolve();
    await Promise.resolve();

    const report = writeText.mock.calls[0]?.[0] ?? "";
    expect(report).toContain("Title: Could not load defense");
    expect(report).toContain("Message: Try again.");
    expect(report).toContain("Scene: Defense");
    expect(report).toContain("Asset key: fx_a");
    expect(report).toContain("Optional asset: yes");
    expect(report).toContain("Build: abc123");
    expect(report).toContain("Seed: 4242");
    expect(report).toContain("Failed optional assets: none");
    expect(feedback.last("setText")).toEqual(["Report copied."]);
    expect(feedback.callsTo("setVisible").at(-1)).toEqual([true]);
    expect(panel.isOpen).toBe(true);
    panel.destroy();
  });

  it("says when the browser refused the copy", async () => {
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: vi.fn(async () => {
          throw new Error("denied");
        }),
      },
    });
    const scene = fakeScene();
    const panel = new FatalErrorPanel(asScene(scene), {
      title: "x",
      onRetry: () => {},
    });
    const feedback = scene.made("text").find((t) => t.args[2] === "")!;
    tap(scene, (panel as unknown as Internals).buttons[1]!.container);
    await Promise.resolve();
    await Promise.resolve();
    expect(feedback.last("setText")).toEqual(["Could not copy the report."]);
    panel.destroy();
  });

  it("does not touch the panel after it closed while copying", async () => {
    let finishCopy!: () => void;
    const writeText = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishCopy = resolve;
        }),
    );
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const scene = fakeScene();
    const panel = new FatalErrorPanel(asScene(scene), {
      title: "x",
      onRetry: () => {},
    });
    const feedback = scene.made("text").find((t) => t.args[2] === "")!;
    tap(scene, (panel as unknown as Internals).buttons[1]!.container);
    panel.destroy();
    finishCopy();
    await Promise.resolve();
    await Promise.resolve();
    expect(feedback.callsTo("setText")).toEqual([]);
  });
});
