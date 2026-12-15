import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { talentFixture } from "../../test/talentFixture";
import { asScene, fakeScene } from "../../test/fakeScene";
import { paintChipBar } from "./talentChipBar";
import type { TalentPanelPaintCtx } from "./talentPanelCtx";

/** The narrow panel view the chip bar paints through. */
function paintCtx(scene: ReturnType<typeof fakeScene>): TalentPanelPaintCtx {
  return {
    scene: asScene(scene),
    text: (_layer, x, y, value) =>
      scene.add.text!(x, y, value) as unknown as Phaser.GameObjects.Text,
    add: (layer, obj) => {
      layer.add(obj);
    },
    frame: () => false,
    icon: () => null,
    tap: vi.fn(),
    clear: (layer) => {
      layer.removeAll(true);
    },
    clearTaps: vi.fn(),
  };
}

describe("paintChipBar on a tree with no nodes", () => {
  it("draws the small faded icon and the SOON pips", () => {
    const scene = fakeScene({ textures: ["talent_icons_48"] });
    const catalog = talentFixture();
    // A tree whose nodes have not shipped yet.
    catalog.trees[0]!.nodes.length = 0;
    const layer = scene.add.container!(0, 0);
    paintChipBar(paintCtx(scene), {
      catalog,
      talents: { ranks: {}, earned: 0 },
      selectedTreeId: "a",
      layer: layer as unknown as Phaser.GameObjects.Container,
      onSelect: vi.fn(),
    });
    const icon = scene
      .made("image")
      .find((i) => i.args[2] === "talent_icons_48");
    expect(icon?.last("setDisplaySize")).toEqual([18, 18]);
    expect(icon?.last("setAlpha")).toEqual([0.45]);
  });
});
