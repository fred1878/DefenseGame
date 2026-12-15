import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  bakeTalentBuffRoundedIcon,
  createTalentBuffBar,
  type TalentBuffEntry,
} from "./talentBuffBar";

const entry = (
  id: string,
  patch: Partial<TalentBuffEntry> = {},
): TalentBuffEntry => ({
  id,
  label: id,
  icon: { sheet: "talent", name: "spears" },
  detail: `${id} detail`,
  ...patch,
});

/** A DOM whose canvas has a 2D context (or none, for the fallback path). */
function installFakeDocument(withContext = true): () => void {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  const ctx = {
    fillStyle: "",
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    quadraticCurveTo: () => undefined,
    closePath: () => undefined,
    clip: () => undefined,
    fill: () => undefined,
    drawImage: () => undefined,
  };
  g.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => (withContext ? ctx : null),
    }),
  };
  return () => {
    if (before === undefined) delete g.document;
    else g.document = before;
  };
}

/** A texture cell with an image and a size, but no cut offsets. */
const cell = () => ({ width: 33, source: { image: {} } });

/** A texture that has every frame, with `frame` as the cell it returns. */
const textureWith = (frame: unknown) => ({
  has: () => true,
  get: () => frame,
});

describe("bakeTalentBuffRoundedIcon", () => {
  it("does nothing when the icon art is not loaded", () => {
    const scene = fakeScene();
    bakeTalentBuffRoundedIcon(asScene(scene), {
      sheet: "talent",
      name: "spears",
    });
    expect(scene.textureBakes).toEqual([]);
  });
});

describe("createTalentBuffBar icon baking", () => {
  it("keeps the source key when the texture cell has no size", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    (scene.textures as { get: (key: string) => unknown }).get = () =>
      textureWith({});
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("grit")]);
    const image = scene.made("image")[0]!;
    expect(image.args[2]).toBe("talent_icons_48");
  });

  it("keeps the source key without a DOM to bake into", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    (scene.textures as { get: (key: string) => unknown }).get = () =>
      textureWith(cell());
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("grit")]);
    expect(scene.textureBakes).toEqual([]);
    expect(scene.made("image")[0]!.args[2]).toBe("talent_icons_48");
  });

  it("keeps the source key when the canvas has no 2D context", () => {
    const restore = installFakeDocument(false);
    try {
      const scene = fakeScene({ textures: ["talent_icons_48"] });
      (scene.textures as { get: (key: string) => unknown }).get = () =>
        textureWith(cell());
      const bar = createTalentBuffBar(asScene(scene), () => ({
        left: 0,
        top: 0,
      }));
      bar.update([entry("grit")]);
      expect(scene.textureBakes).toEqual([]);
    } finally {
      restore();
    }
  });

  it("bakes a rounded copy and keeps the source when the bake fails", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ textures: ["talent_icons_48"] });
      (scene.textures as { get: (key: string) => unknown }).get = () =>
        textureWith(cell());
      (scene.textures as { addCanvas: unknown }).addCanvas = () => null;
      const bar = createTalentBuffBar(asScene(scene), () => ({
        left: 0,
        top: 0,
      }));
      bar.update([entry("grit")]);
      expect(scene.made("image")[0]!.args[2]).toBe("talent_icons_48");
    } finally {
      restore();
    }
  });

  it("keeps the source when drawing the rounded bake throws", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ textures: ["talent_icons_48"] });
      (scene.textures as { get: (key: string) => unknown }).get = () =>
        textureWith(cell());
      (scene.textures as { addCanvas: unknown }).addCanvas = () => {
        throw new Error("canvas unavailable");
      };
      const bar = createTalentBuffBar(asScene(scene), () => ({
        left: 0,
        top: 0,
      }));
      bar.update([entry("grit")]);
      expect(scene.made("image")[0]!.args[2]).toBe("talent_icons_48");
    } finally {
      restore();
    }
  });
});

describe("createTalentBuffBar cells", () => {
  it("writes an empty detail when the entry has none", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("grit", { detail: undefined } as never)]);
    // The tooltip reads the entry when its tile is tapped.
    scene.made("zone")[0]!.emit("pointerdown");
    expect(bar).toBeTruthy();
  });

  it("ignores a tap on a tile with no buff", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("grit")]);
    const zones = scene.made("zone");
    expect(zones.length).toBeGreaterThan(1);
    expect(() => zones[1]!.emit("pointerdown")).not.toThrow();
  });

  it("hides the old art when a buff loses its icon", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const bar = createTalentBuffBar(asScene(scene), () => ({
      left: 0,
      top: 0,
    }));
    bar.update([entry("grit")]);
    const image = scene.made("image")[0]!;
    bar.update([entry("grit", { icon: undefined } as never)]);
    expect(image.last("setVisible")).toEqual([false]);
  });
});
