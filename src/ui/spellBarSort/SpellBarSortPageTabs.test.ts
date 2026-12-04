import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import {
  asScene,
  fakeGameObject,
  fakeScene,
  type FakeGameObject,
} from "../../test/fakeScene";
import { scaleUiX } from "../../config/uiScale";
import { PARCHMENT_TEXTURE } from "../../content/parchment";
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

  it("highlights only the active tab", () => {
    const { frames } = render();
    const active = frames.filter(
      (frame) => frame.args[4] === PARCHMENT.paperPanel,
    );
    expect(active).toHaveLength(1);
    expect(frames.indexOf(active[0]!)).toBe(0);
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

  it("rings the active tab in wax and leaves the others plain", () => {
    const { frames } = render();
    expect(frames[0]!.last("setStrokeStyle")).toEqual([
      scaleUiX(2),
      PARCHMENT.wax,
      0.5,
    ]);
    expect(frames[1]!.last("setStrokeStyle")).toEqual([1, PARCHMENT.paper3, 1]);
  });

  it("destroys the previous row when rebuilt", () => {
    const scene = fakeScene();
    const layer = fakeGameObject("container");
    renderInto(scene, layer);
    renderInto(scene, layer);
    expect(layer.last("removeAll")).toEqual([true]);
  });
});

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
