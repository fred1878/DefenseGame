import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DgKit } from "./dgPanelKit";
import { createCard } from "./gearPanelChrome";
import type { ShopCardView } from "./shopPanelView";

function makeCard(onInfo = true) {
  // The coin icon needs its strip loaded, or `kit.icon` skips the image.
  const scene = fakeScene({ textures: ["ui_icons_24"] });
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  const card = createCard(
    kit,
    20,
    40,
    null,
    onInfo ? { onInfo: () => undefined } : {},
  );
  // Built after the card: the badge must stay below it in draw order.
  const marker = kit.box(0, 0, 1, 1, { fill: "#000000" });
  const texts = () => scene.made("text");
  const images = () => scene.made("image");
  const label = (text: string) =>
    texts().find((t) => (t.args as unknown[])[2] === text);
  const style = (text: string) => {
    const found = label(text);
    if (!found) return {} as { color?: string; fontStyle?: string };
    return (found.args as unknown[])[3] as {
      color?: string;
      fontStyle?: string;
    };
  };
  // The badge glyph is a canvas Text here (the fake scene cannot bake a bitmap
  // font), so it is the one label reading "i".
  const glyphs = () => texts().filter((t) => (t.args as unknown[])[2] === "i");
  return { card, root: kit.root, marker, texts, images, label, style, glyphs };
}

const info = () => ({
  title: "Sword",
  subtitle: "",
  color: "#ffffff",
  sections: [],
});

const view = (patch: Partial<ShopCardView> = {}): ShopCardView => ({
  key: 0,
  tile: { icon: "sword", color: "#ff8800", badge: "" },
  name: "Sword",
  nameColor: "#ffffff",
  meta: "",
  metaColor: "#ffffff",
  stat: "",
  price: "10",
  priceColor: "#ffffff",
  selected: false,
  locked: false,
  ...patch,
});

describe("createCard", () => {
  it("builds no item label until a view fills the card", () => {
    const { texts } = makeCard();
    expect(texts()).toHaveLength(0);
  });

  it("puts the price on the title row with the coin beside it", () => {
    const { card, label, images } = makeCard();
    card.show({ ...view(), price: "120g" });
    const price = label("120g")!;
    // One title row: the amount and its icon share a centre line.
    expect(price.y).toBe(40 + 19);
    const coin = images().find((i) => i.y === 40 + 19);
    expect(coin).toBeDefined();
    // Icon sits to the left of the amount, never above it.
    expect(coin!.x).toBeLessThan(price.x);
  });

  it("creates each label with the text, colour and weight it shows", () => {
    const { card, label, style } = makeCard();
    card.show(view({ nameColor: "#60a5fa", priceColor: "#facc15" }));
    expect(label("Sword")).toBeDefined();
    expect(style("Sword").color).toBe("#60a5fa");
    expect(style("Sword").fontStyle).toBe("bold");
    expect(label("10")).toBeDefined();
    expect(style("10").color).toBe("#facc15");
  });

  it("draws the meta line only when the view carries one", () => {
    const { card, label } = makeCard();
    card.show(view());
    expect(label("Unlocks night 5")).toBeUndefined();
    // Stock cards carry type and stock left; "Coming soon" cards the unlock.
    card.show(view({ meta: "Unlocks night 5" }));
    expect(label("Unlocks night 5")?.visible).toBe(true);
    // The label is built once, then hidden with the item.
    card.show(view());
    expect(label("Unlocks night 5")?.visible).toBe(false);
  });

  it("builds the corner `i` badge only for an item that has info", () => {
    const { card, glyphs } = makeCard();
    // Sold-out and consumable cards draw no badge and build none.
    card.show(null);
    card.show(view());
    expect(glyphs()).toHaveLength(0);
    // An item with an info view earns it.
    card.show(view({ info: info() }));
    expect(glyphs()).toHaveLength(1);
    expect(glyphs()[0]!.visible).toBe(true);
    // Built once, then hidden with the item.
    card.show(null);
    expect(glyphs()).toHaveLength(1);
    expect(glyphs()[0]!.visible).toBe(false);
  });

  it("never builds the badge on a card without an info handler", () => {
    const { card, glyphs } = makeCard(false);
    card.show(view({ info: info() }));
    expect(glyphs()).toHaveLength(0);
  });

  it("keeps lazily built stat runs under the objects created after the card", () => {
    const { card, root, marker, label } = makeCard();
    card.show(view({ stat: "12 damage" }));
    const run = label("12 damage")! as unknown as Phaser.GameObjects.GameObject;
    expect(root.getIndex(run)).toBeGreaterThanOrEqual(0);
    expect(root.getIndex(run)).toBeLessThan(root.getIndex(marker.g));
  });

  it("keeps a lazily built badge under the objects created after the card", () => {
    const { card, glyphs, root, marker } = makeCard();
    card.show(view({ info: info() }));
    const at = root.getIndex(
      glyphs()[0]! as unknown as Phaser.GameObjects.GameObject,
    );
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(root.getIndex(marker.g));
  });
});
