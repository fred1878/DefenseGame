import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { SHOP_SKINS } from "../theme/shopTheme";
import { DgKit } from "./dgPanelKit";
import { createDetailBox } from "./gearPanelDetail";
import { emptyDetail } from "./shopPanelView";

function makeDetail() {
  const scene = fakeScene();
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  const detail = createDetailBox(kit, 500, 700, () => undefined, 300);
  /** Created with this glyph as their text, oldest first. */
  const glyph = (ch: string) =>
    scene.made("text").filter((t) => t.args[2] === ch);
  return { scene, detail, glyph };
}

/** Enough stat lines and compare rows to grow the card over its base top. */
function longView() {
  const d = emptyDetail();
  d.name = "Longsword";
  d.lines = Array.from({ length: 10 }, (_, i) => ({
    text: `stat ${i}`,
    iconColor: "#ffffff",
    tag: "",
  }));
  d.compareTitle = "COMPARED WITH EQUIPPED";
  d.rows = Array.from({ length: 8 }, (_, i) => ({
    label: `row ${i}`,
    from: "1",
    to: "2",
    delta: "▲1",
    better: true,
  }));
  d.infoView = {
    title: "Longsword",
    subtitle: "",
    color: "#ffffff",
    sections: [],
  };
  return d;
}

describe("createDetailBox rarity ink", () => {
  it("tints the oak tile with jewel magic and leaves steel on the catalog colour", () => {
    const scene = fakeScene({ textures: ["ui_icons_24", "ui_icons_48"] });
    const root = (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0);
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      SHOP_SKINS.trader,
    );
    const detail = createDetailBox(kit, 500, 900, null, 500, SHOP_SKINS.trader);
    const d = emptyDetail();
    d.name = "Cinder Blade";
    d.nameColor = "#60a5fa";
    d.tile = { icon: "sword", color: "#60a5fa", badge: "2" };
    d.against = "Rusty Sword";
    d.againstColor = "#60a5fa";
    d.compareTitle = "COMPARED WITH EQUIPPED";
    d.rows = [
      { label: "Damage", from: "1", to: "2", delta: "▲1", better: true },
    ];
    detail.show(d, "");
    const jewel = scene
      .made("image")
      .find((img) => img.last("setTint")?.[0] === 0x1e40af);
    expect(jewel).toBeDefined();
  });
});

describe("createDetailBox corner buttons", () => {
  it("builds them for a growing item and keeps them on the card", () => {
    const { detail, glyph } = makeDetail();
    // An idle card draws neither button.
    detail.show(null, "");
    expect(glyph("i")).toHaveLength(0);
    expect(glyph("–")).toHaveLength(0);

    // A long item grows the card upward and earns both buttons.
    detail.show(longView(), "");
    const [info] = glyph("i");
    const [shrink] = glyph("–");
    expect(info).toBeDefined();
    expect(shrink).toBeDefined();
    const grownY = info!.y;
    expect(grownY).toBeLessThan(525);
    expect(shrink!.y).toBe(grownY);

    // The card shrinks back to its base top: the buttons must follow it.
    detail.show(emptyDetail(), "");
    expect(info!.y).toBe(525);
    expect(shrink!.y).toBe(525);
    // Neither view earns them now.
    expect(info!.visible).toBe(false);
    expect(shrink!.visible).toBe(false);
  });
});
