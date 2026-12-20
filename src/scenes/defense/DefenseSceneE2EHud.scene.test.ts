import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import { defensePlayAreaLayout } from "../../ui/layout/screenLayout";
import { defenseSceneE2eSampleHudBandPixelsAsync } from "./DefenseSceneE2EHud";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

/**
 * The pixel probe reads a renderer snapshot. Here the renderer returns a
 * colour instead of an image, which is the browser path when the snapshot
 * fails; the sampler must still return the probe points and zero pixels.
 */
function snapshotScene(image: unknown): DefenseSceneE2eDelegate {
  const base = fakeScene({ width: 540, height: 1200 });
  return {
    ...base,
    game: {
      renderer: { snapshot: (cb: (value: unknown) => void) => cb(image) },
    },
    run: { safe: { top: 20, bottom: 10, left: 5, right: 5 } },
    minimapLayout: { x: 0, y: 0, w: 10, h: 10 },
  } as unknown as DefenseSceneE2eDelegate;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("defenseSceneE2eSampleHudBandPixelsAsync", () => {
  it("returns the probe points and zero pixels when the snapshot is not an image", async () => {
    const scene = snapshotScene({});
    const out = await defenseSceneE2eSampleHudBandPixelsAsync(scene);
    const playArea = defensePlayAreaLayout(scene, scene.run.safe);

    expect(out.points.topBand.x).toBe(119);
    expect(out.points.topBand.y).toBe(
      Math.max(8, Math.round(playArea.topBandBottom * 0.42)),
    );
    expect(out.points.bottomBand.x).toBe(151);
    expect(out.points.bottomBand.y).toBe(
      Math.round(
        playArea.bottomBandTop +
          (scene.scale.height - playArea.bottomBandTop) * 0.22,
      ),
    );
    expect(out.points.playArea).toEqual({
      x: 270,
      y: Math.round(playArea.y + playArea.height * 0.55),
    });
    const zero = { r: 0, g: 0, b: 0, a: 0, luminance: 0 };
    expect(out.topBand).toEqual(zero);
    expect(out.bottomBand).toEqual(zero);
    expect(out.playArea).toEqual(zero);
  });

  it("reads the pixel at each probe point from a snapshot", async () => {
    // The real snapshot is an HTMLImageElement; a canvas is drawable by the
    // same 2D context and lets the test fill known pixels without image decode.
    vi.stubGlobal("HTMLImageElement", HTMLCanvasElement);
    const canvas = document.createElement("canvas");
    canvas.width = 540;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ff0000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const out = await defenseSceneE2eSampleHudBandPixelsAsync(
      snapshotScene(canvas),
    );
    const red = { r: 255, g: 0, b: 0, a: 255, luminance: 85 };
    expect(out.topBand).toEqual(red);
    expect(out.bottomBand).toEqual(red);
    expect(out.playArea).toEqual(red);
  });

  it("returns zero pixels when the 2D context is unavailable", async () => {
    vi.stubGlobal("HTMLImageElement", HTMLCanvasElement);
    const canvas = document.createElement("canvas");
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const out = await defenseSceneE2eSampleHudBandPixelsAsync(
      snapshotScene(canvas),
    );
    const zero = { r: 0, g: 0, b: 0, a: 0, luminance: 0 };
    expect(out.topBand).toEqual(zero);
    expect(out.bottomBand).toEqual(zero);
    expect(out.playArea).toEqual(zero);
  });

  it("falls back to zeros for missing pixel bytes", async () => {
    vi.stubGlobal("HTMLImageElement", HTMLCanvasElement);
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({ data: [] }),
    } as unknown as CanvasRenderingContext2D);
    const out = await defenseSceneE2eSampleHudBandPixelsAsync(
      snapshotScene(canvas),
    );
    const zero = { r: 0, g: 0, b: 0, a: 0, luminance: 0 };
    expect(out.topBand).toEqual(zero);
    expect(out.bottomBand).toEqual(zero);
    expect(out.playArea).toEqual(zero);
  });
});
