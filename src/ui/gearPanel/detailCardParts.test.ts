import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import type { CardLabel } from "./cardLabelAtlas";
import { type DetailParts, ensureName } from "./detailCardParts";
import type { ShopSkin } from "../theme/shopTheme";

/**
 * `ensureName` swaps the atlas label for a canvas Text the first time an item
 * needs the top-5% affix halo, because only a canvas shadow draws it. That
 * swap is the one thing the panel tests never reach: the fake scene has no
 * baked font, so its labels are canvas Texts and `bitmap` is always false.
 * These tests stand a bitmap label in its place.
 */
type Made = { x: number; y: number; style: Record<string, unknown> };

function fakeCard(bitmap: boolean) {
  const hidden: boolean[] = [];
  const made: Made[] = [];
  const obj = {
    x: 40,
    y: 12,
    setVisible(value: boolean) {
      hidden.push(value);
    },
  };
  const name = { obj, bitmap, text: "Cinder Blade" } as unknown as CardLabel;
  const kit = {
    text(x: number, y: number, _str: string, style: Record<string, unknown>) {
      made.push({ x, y, style });
      // A canvas Text: `textLabel` reads `text` back, so give it an object.
      return { text: "", x, y } as unknown as Phaser.GameObjects.Text;
    },
  };
  return { card: { kit, name } as unknown as DetailParts, hidden, made, name };
}

describe("ensureName", () => {
  it("draws the glowing name as a canvas Text in the atlas label's place", () => {
    const { card, hidden, made, name } = fakeCard(true);
    const label = ensureName(card, true, undefined);
    expect(name.obj.setVisible).toBeDefined();
    expect(hidden).toEqual([false]);
    expect(made).toHaveLength(1);
    expect(made[0]).toMatchObject({
      x: 40,
      y: 12,
      style: { size: 24, title: true },
    });
    expect(label.bitmap).toBe(false);
    expect(card.name).toBe(label);
  });

  it("sizes the glowing name from the material the card wears", () => {
    const { card, made } = fakeCard(true);
    ensureName(card, true, { name: "trader" } as unknown as ShopSkin);
    expect(made[0]?.style).toMatchObject({ size: 17, title: true });
  });

  it("keeps the atlas label for an item with no halo", () => {
    const { card, hidden, made, name } = fakeCard(true);
    expect(ensureName(card, false, undefined)).toBe(name);
    expect(hidden).toEqual([]);
    expect(made).toEqual([]);
  });

  it("does not replace a name that is already a canvas Text", () => {
    const { card, hidden, made, name } = fakeCard(false);
    expect(ensureName(card, true, undefined)).toBe(name);
    expect(hidden).toEqual([]);
    expect(made).toEqual([]);
  });
});
