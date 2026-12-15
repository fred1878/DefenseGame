/**
 * Card edges: a glowing name, an unknown tag tone, a tag that cannot fit, and
 * a slip whose owner offers no hold.
 */
import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import { SHOP_SKINS } from "../theme/shopTheme";
import { FLAG_TONE } from "./cardGeometry";
import { DgKit } from "./dgPanelKit";
import { createCard } from "./gearPanelChrome";
import type { ShopCardView } from "./shopPanelView";

const SKIN = SHOP_SKINS.blacksmith;

/** Every glyph 16 px wide at 30 px, so a 12 px name is 6.4 px a character. */
function registerWideFont(scene: ReturnType<typeof fakeScene>) {
  const chars: Record<number, { xAdvance: number }> = {};
  for (let code = 32; code < 127; code++) chars[code] = { xAdvance: 16 };
  (scene.cache as unknown as { bitmapFont: unknown }).bitmapFont = {
    exists: (key: string) => key.startsWith("dg-card-u-"),
    get: (key: string) =>
      key.startsWith("dg-card-u-") ? { data: { size: 30, chars } } : undefined,
    add: () => undefined,
  };
}

function makeCard(opts: { wideFont?: boolean; onTap?: boolean } = {}) {
  const scene = fakeScene({
    textures: ["ui_icons_24", "ui_icons_48"],
    bitmapFont: !!opts.wideFont,
  });
  if (opts.wideFont) registerWideFont(scene);
  const root = (
    scene.add as unknown as { container: (...a: unknown[]) => unknown }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
    SKIN,
  );
  const onTap = opts.onTap ? vi.fn() : null;
  const card = createCard(kit, 20, 40, onTap, { skin: SKIN });
  const texts = () => [...scene.made("text"), ...scene.made("bitmapText")];
  const shown = (t: FakeGameObject | undefined) =>
    (t?.last("setText")?.[0] as string | undefined) ??
    ((t?.args as unknown[])?.[t?.kind === "bitmapText" ? 3 : 2] as
      | string
      | undefined);
  const label = (text: string) => texts().find((t) => shown(t) === text);
  return { card, label, onTap, scene };
}

const view = (patch: Partial<ShopCardView> = {}): ShopCardView => ({
  key: 0,
  tile: { icon: "sword", color: "#ff8800", badge: "5" },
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

describe("createCard edges", () => {
  it("builds a glowing name and a glowing tile", () => {
    const { card, label } = makeCard();
    card.show(
      view({
        glow: true,
        tile: { icon: "sword", color: "#ff8800", badge: "5", glow: true },
      }),
    );
    const name = label("Sword")!;
    expect(name.visible).toBe(true);
    // The halo is a shadow with a blur: blur 10 is the glow, 0 is plain ink.
    expect(name.last("setShadow")?.[3]).toBe(10);
  });

  it("draws an unknown tag tone in the gold ink", () => {
    const { card, label } = makeCard();
    card.show(view({ flags: [{ text: "Odd", tone: "nope" as never }] }));
    const tag = label("Odd")!;
    expect(tag.visible).toBe(true);
    expect(tag.last("setColor")).toEqual([FLAG_TONE.gold!.ink]);
  });

  it("drops a tag that cannot fit beside the others", () => {
    const { card, label } = makeCard({ wideFont: true });
    card.show(
      view({
        flags: [
          { text: "Honed", tone: "gold" },
          { text: "Masterworked beyond reason", tone: "gold" },
        ],
      }),
    );
    expect(label("Honed")?.visible).toBe(true);
    expect(label("Masterworked beyond reason")?.visible).not.toBe(true);
  });

  it("taps a slip whose owner offers no hold", () => {
    const { card, onTap } = makeCard({ onTap: true });
    card.show(view());
    const zone = card.tap!.zone as unknown as FakeGameObject;
    zone.emit("pointerup");
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});
