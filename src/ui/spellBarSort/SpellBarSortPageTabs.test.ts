import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";
import {
  PARCHMENT_GRAIN,
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
} from "../../content/parchment";

import { fakeGameObject as fakeObject } from "../../test/fakeScene";
import { PARCHMENT } from "./spellBarParchment";
import {
  renderSpellBarPageTabs,
  type SpellBarPageTabRow,
} from "./SpellBarSortPageTabs";

const tabs = [
  { numeral: "I", name: "Ember" },
  { numeral: "II", name: "" },
  { numeral: "III", name: "Storm" },
];

function row(overrides: Partial<SpellBarPageTabRow> = {}): SpellBarPageTabRow {
  return {
    tabs,
    active: 0,
    y: 136,
    onTap: vi.fn(),
    ...overrides,
  };
}

function render(overrides: Partial<SpellBarPageTabRow> = {}) {
  const scene = fakeScene();
  const layer = fakeGameObject("container");
  const views = renderSpellBarPageTabs(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    row(overrides),
  );
  const kids = layer.list as FakeGameObject[];
  return {
    scene,
    layer,
    views,
    texts: kids.filter((k) => k.kind === "text").map((k) => k.args[2]),
    frames: kids.filter((k) => k.kind === "rectangle"),
  };
}

describe("renderSpellBarPageTabs", () => {
  it("draws a numeral per page and the name only when it has one", () => {
    const { texts } = render();
    expect(texts).toEqual(["I", "Ember", "II", "III", "Storm"]);
  });

  it("darkens only the active tab", () => {
    const { frames } = render();
    const active = frames.filter((frame) => frame.args[4] === PARCHMENT.paper2);
    expect(active).toHaveLength(1);
    expect(frames.indexOf(active[0]!)).toBe(0);
    const light = frames.filter(
      (frame) => frame.args[4] === PARCHMENT.paperPanel,
    );
    expect(light).toHaveLength(tabs.length - 1);
  });

  it("keeps the row inside the game width", () => {
    for (const frame of render().frames) {
      const [x, , width] = frame.args as [number, number, number];
      expect(x - width / 2).toBeGreaterThanOrEqual(0);
      expect(x + width / 2).toBeLessThanOrEqual(GAME.width);
    }
  });

  it("reports every tab press, including the active one", () => {
    const onTap = vi.fn();
    const { frames } = render({ onTap });
    frames[1]!.emit("pointerdown");
    expect(onTap).toHaveBeenLastCalledWith(1);
    frames[0]!.emit("pointerdown");
    expect(onTap).toHaveBeenLastCalledWith(0);
    expect(onTap).toHaveBeenCalledTimes(2);
  });

  it("lays a torn paper sheet under each tab face", () => {
    const scene = fakeScene({ textures: [PARCHMENT_TEXTURE.paper] });
    (scene.add as unknown as Record<string, unknown>).nineslice = () =>
      fakeObject("nineslice");
    const layer = fakeGameObject("container");
    renderSpellBarPageTabs(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      row(),
    );
    const art = (layer.list as FakeGameObject[]).filter(
      (k) => k.kind === "nineslice",
    );
    expect(art).toHaveLength(tabs.length);
    expect(art[0]!.args[2]).toBe(PARCHMENT_TEXTURE.paper);
  });

  it("grains every tab face when the paper tile is loaded", () => {
    const scene = fakeScene({
      textures: [PARCHMENT_TEXTURE.paper, PARCHMENT_GRAIN.tab.key],
    });
    (scene.add as unknown as Record<string, unknown>).nineslice = () =>
      fakeObject("nineslice");
    stubGrainBake(scene);
    const layer = fakeGameObject("container");
    renderSpellBarPageTabs(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      row(),
    );
    const grains = (layer.list as FakeGameObject[]).filter(
      (k) =>
        k.kind === "image" && String(k.args[2]).startsWith("ui_parch_grain_"),
    );
    expect(grains).toHaveLength(tabs.length);
  });

  it("draws no outline inside the sheet's torn edge", () => {
    for (const frame of render().frames) {
      expect(frame.last("setStrokeStyle")).toBeUndefined();
    }
  });

  it("sizes the face to the sheet's torn border, on whole pixels", () => {
    const border =
      PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper].inset *
      PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper].scale;
    const { frames } = render();
    // Tabs share one width, so the face width plus both borders is the sheet.
    const sheet = (frames[0]!.args[2] as number) + border * 2;
    for (const frame of frames) {
      const x = frame.args[0] as number;
      const width = frame.args[2] as number;
      const height = frame.args[3] as number;
      expect(width).toBe(sheet - border * 2);
      expect(width % 2).toBe(0);
      expect(height % 2).toBe(0);
      // Face and sheet edges land on whole pixels, so no hairline can show.
      expect(Number.isInteger(x - sheet / 2)).toBe(true);
      expect(Number.isInteger(x - sheet / 2 + border)).toBe(true);
      expect(Number.isInteger(x + sheet / 2)).toBe(true);
    }
  });

  it("ages every tab's torn edge, the selected one darker", () => {
    const scene = fakeScene({
      textures: [PARCHMENT_TEXTURE.paper, PARCHMENT_GRAIN.tab.key],
    });
    (scene.add as unknown as Record<string, unknown>).nineslice = () =>
      fakeObject("nineslice");
    stubGrainBake(scene);
    const layer = fakeGameObject("container");
    renderSpellBarPageTabs(
      asScene(scene),
      layer as unknown as Phaser.GameObjects.Container,
      row(),
    );
    const sheets = (layer.list as FakeGameObject[]).filter(
      (k) => k.kind === "nineslice",
    );
    expect(sheets).toHaveLength(tabs.length);
    const selected = sheets[0]!.last("setTint")?.[0];
    const plain = sheets[1]!.last("setTint")?.[0];
    expect(typeof selected).toBe("number");
    expect(typeof plain).toBe("number");
    expect(selected).not.toBe(plain);
    // The grain over the selected face is tinted to match the darkened sheet.
    const grains = (layer.list as FakeGameObject[]).filter(
      (k) =>
        k.kind === "image" && String(k.args[2]).startsWith("ui_parch_grain_"),
    );
    expect(typeof grains[0]!.last("setTint")?.[0]).toBe("number");
    expect(grains[1]!.last("setTint")).toBeUndefined();
  });

  it("destroys the previous row when rebuilt", () => {
    const scene = fakeScene();
    const layer = fakeGameObject("container");
    renderInto(scene, layer);
    renderInto(scene, layer);
    expect(layer.last("removeAll")).toEqual([true]);
  });
});

/** Canvas bake the grain image needs; the fake texture manager has no canvas. */
function stubGrainBake(scene: ReturnType<typeof fakeScene>) {
  Object.assign(scene.textures, {
    get: () => ({
      setFilter: () => undefined,
      getSourceImage: () => ({ width: 128, height: 128 }),
    }),
    createCanvas: () => ({
      getContext: () => ({ drawImage: () => undefined }),
      refresh: () => undefined,
    }),
  });
}

function renderInto(
  scene: ReturnType<typeof fakeScene>,
  layer: FakeGameObject,
) {
  renderSpellBarPageTabs(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    row(),
  );
}
