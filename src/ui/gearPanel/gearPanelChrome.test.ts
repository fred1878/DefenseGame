import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import { SHOP_SKINS, type ShopSkin } from "../theme/shopTheme";
import { DgKit } from "./dgPanelKit";
import { FLAG_H, STAT_Y, STAT_TALL_Y } from "./cardGeometry";
import { CARD_H, createCard } from "./gearPanelChrome";
import type { ShopCardView } from "./shopPanelView";

const SKIN = SHOP_SKINS.blacksmith;

/**
 * Every printable glyph 16 px wide at 30 px: a 12 px character is 6.4 px, so
 * a name of 24 or more characters is too wide for the slip's title row. Only
 * the UI faces are registered, so the price stays a canvas Text (width 0).
 */
function registerWideFont(scene: ReturnType<typeof fakeScene>) {
  const chars: Record<number, { xAdvance: number }> = {};
  for (let code = 32; code < 127; code++) chars[code] = { xAdvance: 16 };
  const data = { size: 30, chars };
  (scene.cache as unknown as { bitmapFont: unknown }).bitmapFont = {
    exists: (key: string) => key.startsWith("dg-card-u-"),
    get: (key: string) => (key.startsWith("dg-card-u-") ? { data } : undefined),
    add: () => undefined,
  };
}

function makeCard(
  opts: {
    wideFont?: boolean;
    skin?: ShopSkin;
    x?: number;
    /** Build an item sheet first, so the card has one to stay under. */
    sheet?: boolean;
  } = {},
) {
  const skin = opts.skin ?? SKIN;
  // The coin icon needs its strip loaded, or `kit.icon` skips the image.
  const scene = fakeScene({
    textures: ["ui_icons_24", "ui_icons_48"],
    bitmapFont: !!opts.wideFont,
  });
  if (opts.wideFont) registerWideFont(scene);
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
    skin,
  );
  // The item sheet, when the test builds the card under one.
  const sheet = opts.sheet
    ? kit.box(0, 0, 100, 100, { fill: "#000000" })
    : null;
  const card = createCard(kit, opts.x ?? 20, 40, null, {
    skin,
    ...(sheet ? { under: sheet.g } : {}),
  });
  // Built after the card: anything the card builds later must stay below it.
  const marker = kit.box(0, 0, 1, 1, { fill: "#000000" });
  const texts = () => [...scene.made("text"), ...scene.made("bitmapText")];
  const images = () => scene.made("image");
  /** What a label shows: the last paint, else the text it was built with. */
  const shown = (t: FakeGameObject | undefined) =>
    (t?.last("setText")?.[0] as string | undefined) ??
    ((t?.args as unknown[])?.[t?.kind === "bitmapText" ? 3 : 2] as
      | string
      | undefined);
  /** A label by the text it shows now: most are created empty and painted. */
  const label = (text: string) => texts().find((t) => shown(t) === text);
  const style = (text: string) => {
    const found = label(text);
    if (!found) return {} as { color?: string; fontStyle?: string };
    return (found.args as unknown[])[3] as {
      color?: string;
      fontStyle?: string;
    };
  };
  /** The colour it was last painted, which is what is on screen. */
  const ink = (text: string): string | undefined => {
    const found = label(text);
    const writes = found?.callsTo("setColor") ?? [];
    const last = writes[writes.length - 1]?.[0] as string | undefined;
    return last ?? style(text).color;
  };
  return {
    card,
    root: kit.root,
    marker,
    sheet,
    texts,
    images,
    label,
    style,
    ink,
  };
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

describe("createCard", () => {
  it("steps catalog rarity and roll colours down on the trader sheet", () => {
    const { card, ink } = makeCard({ skin: SHOP_SKINS.trader });
    card.show(
      view({
        tile: { icon: "sword", color: "#fb923c", badge: "10" },
        metaRarity: "LEGENDARY",
        metaSlot: "Sword",
        statParts: [{ text: "+12 damage", color: "#FB923C" }],
      }),
    );
    expect(ink("LEGENDARY")).toBe("#a0491b");
    expect(ink("+12 damage")).toBe("#a0491b");
  });

  it("builds no item label until a view fills the card", () => {
    const { texts } = makeCard();
    expect(texts()).toHaveLength(0);
  });

  it("is the taller slip the larger faces need", () => {
    expect(CARD_H).toBe(130);
  });

  it("puts the price on the title row with the coin beside it", () => {
    const { card, label, images } = makeCard();
    card.show({ ...view(), price: "120g" });
    const price = label("120g")!;
    // One title row: the amount and its icon share a centre line.
    expect(price.y).toBe(40 + 6);
    const coin = images().find((i) => i.y === 40 + 6 + 8);
    expect(coin).toBeDefined();
    // Icon sits to the left of the amount, never above it.
    expect(coin!.x).toBeLessThan(price.x);
  });

  it("names the item in the material's ink, not its rarity colour", () => {
    const { card, label, style, ink } = makeCard();
    card.show(view({ nameColor: "#93c5fd" }));
    expect(label("Sword")).toBeDefined();
    // The rarity moved to the meta line, where it is a word.
    expect(ink("Sword")).toBe(SKIN.nameInk);
    expect(style("Sword").fontStyle).toBe("bold");
  });

  it("paints magic and epic in jewel ink on oak and keeps them on steel", () => {
    const oak = makeCard({ skin: SHOP_SKINS.trader });
    oak.card.show(
      view({
        tile: { icon: "sword", color: "#93c5fd", badge: "2" },
        metaRarity: "MAGIC",
      }),
    );
    expect(oak.ink("MAGIC")).toBe("#3b82f6");
    const magicMark = oak
      .images()
      .find((img) => img.last("setTint")?.[0] === 0x3b82f6);
    expect(magicMark).toBeDefined();
    oak.card.show(
      view({
        tile: { icon: "gloves", color: "#C084FC", badge: "8" },
        metaRarity: "EPIC",
      }),
    );
    expect(oak.ink("EPIC")).toBe("#6b21a8");

    const steel = makeCard();
    steel.card.show(
      view({
        tile: { icon: "sword", color: "#93c5fd", badge: "2" },
        metaRarity: "MAGIC",
      }),
    );
    expect(steel.ink("MAGIC")).toBe("#93c5fd");
    const steelMark = steel
      .images()
      .find((img) => img.last("setTint")?.[0] === 0x93c5fd);
    expect(steelMark).toBeDefined();
  });

  it("reads rarity · slot under the name", () => {
    const { card, label, ink } = makeCard();
    card.show(view({ metaRarity: "RARE", metaSlot: "Helm" }));
    const word = label("RARE")!;
    expect(ink("RARE")).toBe("#ff8800");
    expect(ink(" · Helm")).toBe(SKIN.inkSoft);
    // Hidden again with the next view that has neither.
    card.show(view());
    expect(word.visible).toBe(false);
  });

  it("prices in the material's own inks", () => {
    const { card, ink } = makeCard();
    card.show(view({ price: "90g", priceColor: "#fbbf24" }));
    expect(ink("90g")).toBe(SKIN.priceInk);
    card.show(view({ price: "90g", priceColor: "#f87171" }));
    expect(ink("90g")).toBe(SKIN.priceShort);
    card.show(view({ price: "—", priceColor: "#7a7064" }));
    expect(ink("—")).toBe(SKIN.priceMuted);
  });

  it("builds the compare band and the tags only for a card that has them", () => {
    const { card, label } = makeCard();
    card.show(view());
    expect(label("Iron Helm")).toBeUndefined();
    card.show(
      view({
        band: {
          lead: "vs Iron Helm",
          changes: [{ text: "▲8 armour", better: true }],
        },
        flags: [{ text: "Honed", tone: "gold" }],
      }),
    );
    // The lead splits its two inks: a quiet "vs", then the item's name.
    expect(label("vs")?.visible).toBe(true);
    expect(label("Iron Helm")?.visible).toBe(true);
    expect(label("▲8 armour")?.visible).toBe(true);
    expect(label("Honed")?.visible).toBe(true);
    // A different view repaints the band instead of stacking a second one.
    card.show(view({ band: { lead: "Sold out", changes: [] } }));
    expect(label("Sold out")?.visible).toBe(true);
    // The change labels are reused: the old fact's text is cleared, not kept.
    expect(label("▲8 armour")).toBeUndefined();
  });

  it("keeps lazily built stat runs under the objects created after the card", () => {
    const { card, root, marker, label } = makeCard();
    card.show(view({ stat: "12 damage" }));
    const run = label("12 damage")! as unknown as Phaser.GameObjects.GameObject;
    expect(root.getIndex(run)).toBeGreaterThanOrEqual(0);
    expect(root.getIndex(run)).toBeLessThan(root.getIndex(marker.g));
  });

  it("keeps a lazily built band under the objects created after the card", () => {
    const { card, label, root, marker } = makeCard();
    card.show(view({ band: { lead: "Sold out", changes: [] } }));
    const lead = label("Sold out")! as unknown as Phaser.GameObjects.GameObject;
    expect(root.getIndex(lead)).toBeGreaterThanOrEqual(0);
    expect(root.getIndex(lead)).toBeLessThan(root.getIndex(marker.g));
  });

  it("keeps a slip built after the item sheet under its face", () => {
    // The shop builds the item sheet before the grid, because the sheet grows
    // up over the grid it covers; a slip built later still has to go under it.
    const { card, label, root, sheet } = makeCard({ sheet: true });
    card.show(
      view({
        stat: "12 damage",
        flags: [{ text: "Honed", tone: "gold" }],
        band: { lead: "Sold out", changes: [] },
      }),
    );
    const sheetAt = root.getIndex(sheet!.g);
    for (const part of ["12 damage", "Honed", "Sold out"]) {
      const obj = label(part)! as unknown as Phaser.GameObjects.GameObject;
      expect(root.getIndex(obj)).toBeGreaterThanOrEqual(0);
      expect(root.getIndex(obj)).toBeLessThan(sheetAt);
    }
  });

  it("keeps a lazily built slip's ink under the item sheet", () => {
    // The name, price and meta labels are built on the first view, long after
    // the item sheet: a sheet that grows up over the grid must cover them too.
    const { card, label, root, sheet } = makeCard({ sheet: true });
    card.show(view({ metaRarity: "RARE", metaSlot: "Helm" }));
    const sheetAt = root.getIndex(sheet!.g);
    for (const text of ["Sword", "10", "RARE"]) {
      const obj = label(text)! as unknown as Phaser.GameObjects.GameObject;
      expect(root.getIndex(obj)).toBeLessThan(sheetAt);
    }
  });

  it("starts stat rows higher when the title stays on one line", () => {
    const { card, label } = makeCard();
    card.show(view({ name: "Sword", stat: "12 damage" }));
    expect(label("12 damage")!.y).toBe(40 + STAT_Y);
    card.show(
      view({
        name: "Sturdy Mithril Cuirass of Mastery",
        stat: "12 damage",
        metaRarity: "RARE",
        metaSlot: "Chest",
      }),
    );
    expect(label("12 damage")!.y).toBe(40 + STAT_Y);
    const tall = makeCard({ wideFont: true });
    tall.card.show(
      view({
        name: "Sturdy Mithril Cuirass of Mastery",
        stat: "12 damage",
        metaRarity: "RARE",
        metaSlot: "Chest",
      }),
    );
    expect(tall.label("12 damage")!.y).toBe(40 + STAT_TALL_Y);
  });

  it("gives a rolled-long name a second line and tightens the rows under it", () => {
    const { card, label, images } = makeCard({ wideFont: true });
    card.show(
      view({
        name: "Sturdy Mithril Cuirass of Mastery",
        metaRarity: "RARE",
        metaSlot: "Helm",
        stat: "12 damage",
        flags: [{ text: "Honed", tone: "gold" }],
      }),
    );
    const name = label("Sturdy Mithril Cuirass\nof Mastery")!;
    // The mockup's tall slip: two lines on the smaller face, a pixel higher.
    expect(name.kind).toBe("bitmapText");
    expect(name.y).toBe(40 + 4);
    expect(name.last("setFontSize")).toEqual([12]);
    // "of" keeps its noun, and the rows beneath tighten around the name.
    expect(label("RARE")!.y).toBe(40 + 35);
    expect(label("12 damage")!.y).toBe(40 + 51);
    // The tag is vertically centred in its lozenge.
    expect(label("Honed")!.y).toBe(40 + 82 + FLAG_H / 2);
    // The price and the level tag stay on the title row.
    expect(label("10")!.y).toBe(40 + 6);
    expect(images().length).toBeGreaterThan(0);
  });

  it("draws the tags of a slip in the grid's second column", () => {
    // The tag row's fit check measured the card-absolute pen against the
    // card-local right edge, so every slip right of the first column lost its
    // tags: two copies of one unique showed one chip, on the left card only.
    const { card, label } = makeCard({ x: 278 });
    card.show(view({ flags: [{ text: "Unique", tone: "violet" }] }));
    expect(label("Unique")?.visible).toBe(true);
  });

  it("gives a slip with no tag row a third stat line", () => {
    const { card, label } = makeCard({ wideFont: true });
    const parts = Array.from({ length: 6 }, (_, i) => ({
      text: `Fact ${i} is long`,
    }));
    card.show(view({ statParts: parts, stat: "" }));
    // One fact a line at this face: rows at 41, 56 and 71, where the tags
    // would sit.
    expect(label(parts[0]!.text)!.y).toBe(40 + 41);
    expect(label(parts[1]!.text)!.y).toBe(40 + 56);
    expect(label(parts[2]!.text)!.y).toBe(40 + 71);
    expect(label(parts[4]!.text)?.visible).toBe(false);
  });

  it("keeps two stat lines when the tags need their row", () => {
    const { card, label } = makeCard({ wideFont: true });
    const parts = Array.from({ length: 6 }, (_, i) => ({
      text: `Fact ${i} is long`,
    }));
    card.show(
      view({
        statParts: parts,
        stat: "",
        flags: [{ text: "Honed", tone: "gold" }],
      }),
    );
    // The rest of the facts are cut short on row two instead of a new row.
    expect(label(parts[0]!.text)!.y).toBe(40 + 41);
    expect(label(parts[1]!.text)!.y).toBe(40 + 56);
    expect(label(parts[2]!.text)).toBeUndefined();
    expect(label("Honed")!.y).toBe(40 + 80 + FLAG_H / 2);
  });
});
