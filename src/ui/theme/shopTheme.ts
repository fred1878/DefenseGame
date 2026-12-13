/**
 * The shop screens' two materials, taken from `mockups/shop-redesign.html`.
 *
 * The mockup gives the Blacksmith blued steel and the Trader oiled oak: one
 * geometry, one set of rows, and a material per shop. Every surface of a shop
 * panel — ground, plates, tabs, chips, cards, tiles, compare bands, buttons —
 * asks this module for its colours, so the two shops can never drift into a
 * third look by accident and a colour is changed in one place.
 *
 * Values are the mockup's *pixel-skin* values (the last section of its
 * stylesheet), not the photographic ones it started from: flat fills, a 2px
 * dark edge and a 1px inner rim. `DG_THEME` stays the shared panel palette for
 * the screens that have not moved onto a material yet.
 */

/** A shop whose stock has its own material. */
export type ShopMaterialId = "blacksmith" | "trader";

/**
 * One shop's material. Keys are named for what they paint, not for a colour:
 * `cardFace` is the slip a stock card is drawn on, `bandRule` the rule over its
 * compare band, and so on.
 */
export type ShopSkin = {
  /** Full-screen ground behind the panel. */
  ground: string;
  /** Header and upgrade-sheet plate. */
  plate: string;
  /** 2px hard border around a plate or card. */
  plateEdge: string;
  /** 1px rim inset inside the border. */
  plateRim: string;
  /** The item sheet's own face (the trader makes it a card, not a plate). */
  detailFace: string;
  /** Level belt / tab trough. */
  belt: string;
  beltRim: string;
  /** Tabs and chips. */
  tabInk: string;
  /** 1px rule around a tab, so it reads as a plate set into the belt. */
  tabEdge: string;
  tabOn: string;
  tabOnInk: string;
  tabCount: string;
  chipFace: string;
  chipEdge: string;
  chipInk: string;
  chipOn: string;
  chipOnInk: string;
  /** Body ink and its two quieter steps. */
  ink: string;
  inkSoft: string;
  inkFaint: string;
  /** A slip's stat facts — a step brighter than its meta line. */
  statInk: string;
  /** Brass: `accent` for rules and section labels, `accentHi` for a highlight. */
  accent: string;
  accentHi: string;
  /** Section heading ink (`FORGE STOCK`) — brighter than the body ink. */
  sectInk: string;
  good: string;
  bad: string;
  flat: string;
  /** Header / item title ink, for the two materials' light and dark plates. */
  titleInk: string;
  /** Card name ink: near-white on steel, near-black on oak. */
  nameInk: string;
  /** Price ink: what you can pay, what you cannot, and what is not for sale. */
  priceInk: string;
  priceShort: string;
  priceMuted: string;
  /** Current-gold purse. */
  purseFace: string;
  purseEdge: string;
  purseInk: string;
  /** A stock slip. */
  cardFace: string;
  cardEdge: string;
  cardRim: string;
  /** A sold-out or still-locked slip. */
  cardMuted: string;
  /** Selection ring on the chosen slip. */
  sel: string;
  /** The compare band at the foot of a slip. */
  band: string;
  bandRule: string;
  bandInk: string;
  bandLead: string;
  /** The item named in the band's lead ("vs **Iron Helm**"). */
  bandName: string;
  /** The item tile: a flat plate with a rim, the mark inked in the rarity colour. */
  tileFace: string;
  tileRim: string;
  /** The item-level tag in the tile's corner. */
  lvFace: string;
  lvInk: string;
  lvEdge: string;
  /**
   * The level belt's controls (rank chip, upgrade, reroll): the mockup's lit
   * plate — a brighter step across the top `step` of the face, held in a 1px
   * brass rim with a dark ring inside it.
   */
  levelPlate: {
    top: string;
    face: string;
    edge: string;
    inner: string;
    ink: string;
    step: number;
  };
  /** Action buttons, filled flat with a 2px edge. */
  btnBuy: string;
  btnBuyEdge: string;
  btnBuyInk: string;
  btnEquip: string;
  btnEquipEdge: string;
  btnEquipInk: string;
  btnSell: string;
  btnSellEdge: string;
  btnSellInk: string;
  btnNeutral: string;
  btnNeutralEdge: string;
  btnNeutralInk: string;
};

/**
 * Blued steel: cool grey-blue plates edged in near-black, brass for the rules,
 * the rarity inked on the tile rather than glowed.
 */
const STEEL: ShopSkin = {
  ground: "#131a1f",
  plate: "#28323a",
  plateEdge: "#060a0d",
  plateRim: "#5f6f7a",
  detailFace: "#28323a",
  belt: "#1b252b",
  beltRim: "#4e5d68",
  tabInk: "#a3b3bd",
  tabEdge: "#5a431f",
  tabOn: "#3a4852",
  tabOnInk: "#f2f8fb",
  tabCount: "#f0d897",
  chipFace: "#1b252b",
  chipEdge: "#060a0d",
  chipInk: "#a3b3bd",
  chipOn: "#3a4852",
  chipOnInk: "#f2f8fb",
  ink: "#e8eff4",
  inkSoft: "#9cafba",
  inkFaint: "#8a99a3",
  statInk: "#dbe7ee",
  accent: "#d4a64a",
  accentHi: "#f0d897",
  sectInk: "#d4a64a",
  good: "#a6dcae",
  bad: "#f79a77",
  flat: "#9fb2bd",
  titleInk: "#eef5f9",
  nameInk: "#eef5f9",
  priceInk: "#f6d795",
  priceShort: "#ffa184",
  priceMuted: "#a2947c",
  purseFace: "#1b252b",
  purseEdge: "#a8863f",
  purseInk: "#f0d897",
  cardFace: "#2a343c",
  cardEdge: "#05090c",
  cardRim: "#5a6a75",
  cardMuted: "#1e272d",
  sel: "#f0c96a",
  band: "#223037",
  bandRule: "#7f939f",
  bandInk: "#dbe7ee",
  bandLead: "#a3b3bd",
  bandName: "#eef5f9",
  tileFace: "#0d1216",
  tileRim: "#44535d",
  lvFace: "#101619",
  lvInk: "#f0d897",
  lvEdge: "#5c6e7a",
  levelPlate: {
    top: "#46525c",
    face: "#2b343c",
    edge: "#c9a24a",
    inner: "#0c1114",
    ink: "#f0d897",
    step: 0.34,
  },
  btnBuy: "#5a3c12",
  btnBuyEdge: "#7d5412",
  btnBuyInk: "#ffe9a8",
  btnEquip: "#1d6537",
  btnEquipEdge: "#143a1e",
  btnEquipInk: "#f2fff5",
  btnSell: "#9f1d2b",
  btnSellEdge: "#6d1c17",
  btnSellInk: "#ffe6d6",
  btnNeutral: "#3a4852",
  btnNeutralEdge: "#060a0d",
  btnNeutralInk: "#dbe7ee",
};

/**
 * Oiled oak: a warm mid-value face with brown inks, so a light plate never
 * glares next to the town behind it.
 */
const OAK: ShopSkin = {
  ground: "#6f512f",
  plate: "#a88250",
  plateEdge: "#2a1a0c",
  plateRim: "#6d4a24",
  detailFace: "#bd9a68",
  belt: "#7f5d36",
  beltRim: "#a88250",
  tabInk: "#efdbb8",
  tabEdge: "#5a431f",
  tabOn: "#c9a571",
  tabOnInk: "#2b1c0d",
  tabCount: "#4a3118",
  chipFace: "#7f5d36",
  chipEdge: "#2a1a0c",
  chipInk: "#efdbb8",
  chipOn: "#c9a571",
  chipOnInk: "#2b1c0d",
  ink: "#2b1c0d",
  inkSoft: "#452c12",
  inkFaint: "#5a4529",
  statInk: "#2b1c0d",
  accent: "#5c3b0d",
  accentHi: "#f4d79a",
  sectInk: "#f4d79a",
  good: "#1d5a30",
  bad: "#7a1f19",
  flat: "#452c12",
  titleInk: "#2a1a08",
  nameInk: "#2a1a08",
  priceInk: "#4a3208",
  priceShort: "#7d1f19",
  priceMuted: "#452c12",
  purseFace: "#3a2610",
  purseEdge: "#7a5220",
  purseInk: "#2a1a08",
  cardFace: "#bd9a68",
  cardEdge: "#2a1a0c",
  cardRim: "#8a6438",
  cardMuted: "#a2835a",
  sel: "#e8c877",
  band: "#a88250",
  bandRule: "#5c3f1f",
  bandInk: "#2b1c0d",
  bandLead: "#4a3118",
  bandName: "#2b1c0d",
  tileFace: "#d8bc8c",
  tileRim: "#6d4a24",
  lvFace: "#3a2610",
  lvInk: "#f4dca4",
  lvEdge: "#6d4a24",
  levelPlate: {
    top: "#4b453c",
    face: "#2a2620",
    edge: "#e0be78",
    inner: "#12100b",
    ink: "#f8e7bd",
    step: 0.4,
  },
  btnBuy: "#5a3c12",
  btnBuyEdge: "#7d5412",
  btnBuyInk: "#ffe9a8",
  btnEquip: "#1d6537",
  btnEquipEdge: "#143a1e",
  btnEquipInk: "#f2fff5",
  btnSell: "#9f1d2b",
  btnSellEdge: "#6d1c17",
  btnSellInk: "#ffe6d6",
  btnNeutral: "#7f5d36",
  btnNeutralEdge: "#2a1a0c",
  btnNeutralInk: "#efdbb8",
};

export const SHOP_SKINS: Readonly<Record<ShopMaterialId, ShopSkin>> = {
  blacksmith: STEEL,
  trader: OAK,
};

/**
 * The material of a shop. Anything that is not the smith reads as the stall:
 * a new shop is a stall until it earns a material of its own.
 */
export function shopSkin(id: string): ShopSkin {
  return id === "blacksmith" ? SHOP_SKINS.blacksmith : SHOP_SKINS.trader;
}

/**
 * `DG_THEME` colours the view models still hand to the panels, read on a shop's
 * material. The models pick their inks by role (body, secondary, muted, gold,
 * good, bad) from the shared palette, which is tuned for the dark Figma panels;
 * on a light oak sheet those inks vanish. Mapping them by role keeps one view
 * model for every panel while each material keeps its own contrast.
 *
 * Magic (`#93c5fd`), epic (`#c084fc`) and legendary (`#fb923c`) are catalog
 * colours tuned for the dark panels. On the oak card the stall paints a jewel
 * of the same hue, stepped darker as the face gets lighter: magic is stepped
 * once so it stays clearly blue next to epic purple, and legendary drops to a
 * burnt orange, because a light orange on the tan slip washes out entirely.
 * The map is keyed by that catalog hex, so one view model serves every panel
 * and steel keeps the catalog colour.
 */
const OAK_RARITY_JEWEL: ReadonlyMap<string, string> = new Map([
  ["#93c5fd", "#3b82f6"],
  ["#c084fc", "#6b21a8"],
  ["#facc15", "#8a6412"],
  ["#fb923c", "#a0491b"],
]);

type InkRole =
  | "ink"
  | "inkSoft"
  | "inkFaint"
  | "accent"
  | "accentHi"
  | "good"
  | "bad";

const INK_ROLES: ReadonlyMap<string, InkRole> = new Map<string, InkRole>([
  ["#f4ede1", "ink"],
  ["#b5aa9a", "inkSoft"],
  ["#7a7064", "inkFaint"],
  ["#d4a64a", "accent"],
  ["#fbbf24", "accentHi"],
  ["#4ade80", "good"],
  ["#f87171", "bad"],
]);

/** A view-model colour as this material paints it (unknown colours pass through). */
export function skinInk(skin: ShopSkin, color: string): string {
  const key = color.toLowerCase();
  const role = INK_ROLES.get(key);
  if (role) return skin[role];
  if (skin === SHOP_SKINS.trader) return OAK_RARITY_JEWEL.get(key) ?? color;
  return color;
}
