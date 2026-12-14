import { describe, expect, it, vi } from "vitest";
import { UI_PART_ATLAS_KEY, uiPartKey } from "../../content/uiParts";
import { UI_PART_FRAME_LIST } from "../../content/uiPartsAtlas";
import { type UiPartCanvasFactory, sliceUiPartAtlas } from "./uiPartAtlas";

const ATLAS_IMAGE = { width: 462, height: 113 };

function fakeScene(options: { atlas?: boolean; existing?: string[] } = {}) {
  const created = new Map<string, { setFilter: ReturnType<typeof vi.fn> }>();
  for (const name of options.existing ?? []) {
    created.set(name, { setFilter: vi.fn() });
  }
  const hasAtlas = options.atlas ?? true;
  const scene = {
    textures: {
      exists: (key: string) =>
        (key === UI_PART_ATLAS_KEY && hasAtlas) || created.has(key),
      get: (key: string) =>
        key === UI_PART_ATLAS_KEY
          ? { getSourceImage: () => ATLAS_IMAGE }
          : created.get(key),
      addCanvas: vi.fn((key: string) => {
        created.set(key, { setFilter: vi.fn() });
      }),
    },
    game: { registry: { get: () => undefined } },
  };
  return { scene, created };
}

function fakeCanvas(rects: Array<[number, number]>, context = true) {
  const drawImage = vi.fn();
  const ctx = { imageSmoothingEnabled: true, drawImage };
  const make: UiPartCanvasFactory = (w, h) => {
    rects.push([w, h]);
    return {
      getContext: () => (context ? ctx : null),
    } as unknown as HTMLCanvasElement;
  };
  return { make, drawImage, ctx };
}

describe("sliceUiPartAtlas", () => {
  it("cuts every part out of the sheet at its own size", () => {
    const { scene, created } = fakeScene();
    const rects: Array<[number, number]> = [];
    const { make, drawImage, ctx } = fakeCanvas(rects);

    sliceUiPartAtlas(scene as never, make);

    expect(rects).toHaveLength(UI_PART_FRAME_LIST.length);
    expect(scene.textures.addCanvas).toHaveBeenCalledTimes(
      UI_PART_FRAME_LIST.length,
    );
    for (const [name, x, y, w, h] of UI_PART_FRAME_LIST) {
      expect(drawImage).toHaveBeenCalledWith(
        ATLAS_IMAGE,
        x,
        y,
        w,
        h,
        0,
        0,
        w,
        h,
      );
      expect(created.has(uiPartKey(name))).toBe(true);
      // Filtered as it lands, like every other pixel-art texture.
      expect(created.get(uiPartKey(name))?.setFilter).toHaveBeenCalled();
    }
    expect(ctx.imageSmoothingEnabled).toBe(false);
  });

  it("keeps a part that already has its texture", () => {
    const existing = uiPartKey("da-btn");
    const { scene } = fakeScene({ existing: [existing] });
    const rects: Array<[number, number]> = [];

    sliceUiPartAtlas(scene as never, fakeCanvas(rects).make);

    expect(scene.textures.addCanvas).toHaveBeenCalledTimes(
      UI_PART_FRAME_LIST.length - 1,
    );
    expect(scene.textures.addCanvas).not.toHaveBeenCalledWith(
      existing,
      expect.anything(),
    );
  });

  it("does nothing before the sheet has loaded", () => {
    const { scene } = fakeScene({ atlas: false });
    const rects: Array<[number, number]> = [];

    sliceUiPartAtlas(scene as never, fakeCanvas(rects).make);

    expect(scene.textures.addCanvas).not.toHaveBeenCalled();
    expect(rects).toHaveLength(0);
  });

  it("skips a part with no 2D context instead of throwing", () => {
    const { scene } = fakeScene();

    expect(() =>
      sliceUiPartAtlas(scene as never, fakeCanvas([], false).make),
    ).not.toThrow();
    expect(scene.textures.addCanvas).not.toHaveBeenCalled();
  });
});
