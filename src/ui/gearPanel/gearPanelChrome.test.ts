import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { DgKit } from "./dgPanelKit";
import { createCard } from "./gearPanelChrome";
import type { ShopCardView } from "./shopPanelView";

function makeCard() {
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
  const card = createCard(kit, 20, 40, null);
  // Built after the card: the badge must stay below it in draw order.
  const marker = kit.box(0, 0, 1, 1, { fill: "#000000" });
  const texts = () => scene.made("text");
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
  return { card, root: kit.root, marker, texts, label, style };
}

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

  it("keeps lazily built stat runs under the objects created after the card", () => {
    const { card, root, marker, label } = makeCard();
    card.show(view({ stat: "12 damage" }));
    const run = label("12 damage")!;
    expect(root.getIndex(run)).toBeGreaterThanOrEqual(0);
    expect(root.getIndex(run)).toBeLessThan(root.getIndex(marker.g));
  });
});
