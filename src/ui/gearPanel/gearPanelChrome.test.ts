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
  const card = createCard(kit, 20, 40, null, onInfo ? () => undefined : null);
  // Built after the card: the badge must stay below it in draw order.
  const marker = kit.box(0, 0, 1, 1, { fill: "#000000" });
  const glyphs = () => scene.made("text").filter((t) => t.args[2] === "i");
  return { card, glyphs, root: kit.root, marker };
}

const view = (info: boolean): ShopCardView => ({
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
  info: info
    ? { title: "Sword", subtitle: "", color: "#ffffff", sections: [] }
    : null,
});

describe("createCard", () => {
  it("centres the price on the coin and keeps the coin beside it", () => {
    const { card } = makeCard();
    card.show({ ...view(true), price: "120g" });
    const coin = card.coin;
    expect(coin).not.toBeNull();
    // One title row: the amount and its icon share a centre line.
    expect(card.price.y).toBe(coin!.y);
    expect(card.price.y).toBe(40 + 19);
    // Icon sits one gap left of the amount, never above it.
    expect(coin!.x).toBe(card.price.x - (card.price.width || 0) - 10);
  });

  it("builds the corner `i` badge only for an item that has info", () => {
    const { card, glyphs } = makeCard();
    // Sold-out and consumable cards draw no badge and build none.
    card.show(null);
    card.show(view(false));
    expect(glyphs()).toHaveLength(0);
    // An item with an info view earns it.
    card.show(view(true));
    expect(glyphs()).toHaveLength(1);
    expect(glyphs()[0]!.visible).toBe(true);
    // Built once, then hidden with the item.
    card.show(null);
    expect(glyphs()).toHaveLength(1);
    expect(glyphs()[0]!.visible).toBe(false);
  });

  it("never builds the badge on a card without an info handler", () => {
    const { card, glyphs } = makeCard(false);
    card.show(view(true));
    expect(glyphs()).toHaveLength(0);
  });

  it("keeps lazily built stat runs under the objects created after the card", () => {
    const { card, root, marker } = makeCard();
    card.show({ ...view(true), stat: "12 damage" });
    const run = card.statLine.runs[0]!;
    expect(root.getIndex(run)).toBeLessThan(root.getIndex(marker.g));
  });

  it("keeps a lazily built badge under the objects created after the card", () => {
    const { card, glyphs, root, marker } = makeCard();
    card.show(view(true));
    const at = root.getIndex(
      glyphs()[0]! as unknown as Phaser.GameObjects.GameObject,
    );
    expect(at).toBeGreaterThanOrEqual(0);
    expect(at).toBeLessThan(root.getIndex(marker.g));
  });
});
