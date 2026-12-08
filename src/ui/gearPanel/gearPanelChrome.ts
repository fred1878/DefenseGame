/**
 * Shared pieces of the Blacksmith / Trader and Inventory overlays: the dim
 * modal root, card widgets, the detail + compare box and the action bar.
 *
 * The shop cards follow `mockups/shop-redesign.html`: one 246×118 slip with a
 * fixed six-row anatomy — name and price, rarity · slot, the stat facts over up
 * to two wrapped rows, flat tags, and a compare band along the foot. A shop
 * material (`../theme/shopTheme`) decides every colour, so the smith's blued
 * steel and the trader's oiled oak are the same card with a different face.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  INPUT_MODALITY,
  type InputModalityToken,
} from "../../input/inputModality";
import {
  openModalPanel,
  type ModalInputLease,
  type ModalPanel,
} from "../../input/modalBackdrop";
import { DG_THEME, hexToInt } from "../theme/dgTheme";
import { skinInk, type ShopSkin } from "../theme/shopTheme";
import { createCardLabel, type CardLabel } from "./cardLabelAtlas";
import {
  DgKit,
  type Box,
  type BoxStyle,
  type Button,
  layoutRuns,
  type Tap,
  type TileSkin,
} from "./dgPanelKit";
import type { StatPart } from "./gearPanelView";
import type {
  ActionView,
  CardBandChange,
  CardVerdict,
  ShopCardView,
} from "./shopPanelView";

export { createDetailBox, type DetailBox } from "./gearPanelDetail";

export type OverlayRoot = {
  root: Phaser.GameObjects.Container;
  kit: DgKit;
  lease: ModalInputLease;
  /** The modal shell: `suspend`/`resume` for a panel kept alive between opens. */
  modal: ModalPanel;
};

/**
 * Full-screen container (depth 500) over the modal backdrop, holding the modal
 * lease for `token` (the Town gear panel by default). A shop passes its
 * material, which paints the ground and every plate the kit draws.
 */
export function createOverlayRoot(
  scene: Phaser.Scene,
  token: InputModalityToken = INPUT_MODALITY.townGear,
  skin?: ShopSkin,
): OverlayRoot {
  const modal = openModalPanel(scene, {
    token,
    dimColor: 0x0c0a09,
    dimAlpha: 1,
    // The gradient below is opaque and full-screen.
    occludesWorld: true,
  });
  const root = modal.root;
  const lease = modal.lease;
  const grad = scene.add.graphics();
  if (skin) {
    // A material ground is flat: the mockup's pixel pass dropped the vignettes.
    grad.fillStyle(hexToInt(skin.ground), 1);
    grad.fillRect(0, 0, GAME.width, GAME.height);
  } else {
    // Mockup `.screen` background: warm near-black vertical gradient.
    grad.fillGradientStyle(0x1b1511, 0x1b1511, 0x0f0c0a, 0x0f0c0a, 1);
    grad.fillRect(0, 0, GAME.width, GAME.height * 0.45);
    grad.fillGradientStyle(0x0f0c0a, 0x0f0c0a, 0x0a0807, 0x0a0807, 1);
    grad.fillRect(0, GAME.height * 0.45, GAME.width, GAME.height * 0.55);
  }
  root.add(grad);
  return { root, kit: new DgKit(scene, root, skin), lease, modal };
}

export type Card = {
  /** Offer index / bag uid, or null while the slot shows nothing. */
  key: number | null;
  tap: Tap | null;
  show(view: ShopCardView | null): void;
};

/** Options of a card slot: the material it is drawn in, and what it stays under. */
type CardOpts = {
  skin: ShopSkin;
  /**
   * An object built before the card that the card must stay under: the item
   * sheet is built before the grid and grows up over it, so a slip built after
   * the sheet would otherwise cover its face.
   */
  under?: Phaser.GameObjects.GameObject;
};

export const CARD_W = 246;
export const CARD_H = 130;

/** Inner padding of a slip, and the tile it holds at its top-left. */
const PAD = 8;
const TILE = 54;
/** Left edge of the slip's text column (right of the tile) and its right edge. */
const TEXT_X = PAD + TILE + PAD;
const TEXT_R = CARD_W - 9;
/** Rows of the slip, top to bottom. */
const NAME_Y = 6;
const META_Y = 30;
const STAT_Y = 47;
const STAT_PITCH = 15;
const FLAG_Y = 80;
/**
 * A two-line name (the mockup's `.card.n2`): it sits a pixel higher in the
 * smaller face, and the rows under it tighten so the slip keeps its six rows
 * and the compare band stays at the foot.
 */
const NAME_TALL_Y = 4;
const META_TALL_Y = 35;
const STAT_TALL_Y = 51;
const FLAG_TALL_Y = 82;
/**
 * Face of the name on one line, and of a name that needs two. The slips were
 * set at 12/10 with 9–10 px for the meta, stat and band rows, which reads as
 * microprint on a phone; every face on the slip is a step larger now, and the
 * rows under it are spaced (and the slip taller) to hold it.
 */
const NAME_PX = 14;
const NAME_TALL_PX = 12;
const BAND_Y = 104;
const BAND_H = 24;
/** Middle of the compare band: its lead and its changes share this line. */
const BAND_MID = BAND_Y + BAND_H / 2;
/** Gap between two changes in the band. */
const BAND_GAP = 8;
/** Least room a lone, trimmed change is worth showing in the band. */
const BAND_LONE_MIN = 48;
/** Tag row: two lozenges, the count the mockup's slips carry. */
const TAGS = 2;
const FLAG_H = 13;
/** A stat line's separator run: a dim dot with the space around it. */
const SEPARATOR = /^[\s·]+$/;

/** Tag faces: the mockup's flat pixel lozenges, by what the tag says. */
const FLAG_TONE: Record<string, { face: string; ink: string }> = {
  gold: { face: "#8a6a2a", ink: "#fbe7b6" },
  violet: { face: "#553a78", ink: "#e8ddff" },
  rose: { face: "#8a2b23", ink: "#ffe3d9" },
  orange: { face: "#95501a", ink: "#ffe6c9" },
  blue: { face: "#2c5286", ink: "#e2efff" },
};

/** A stat row's labels, laid out by `layoutRuns` (one pool, up to `rows`). */
type StatRows = {
  hide(): void;
  /**
   * Place `parts` from (x, y) over at most `rows` rows (`pitch` apart),
   * wrapping at a separator when one runs out.
   */
  layout(
    parts: readonly StatPart[],
    x: number,
    y: number,
    right: number,
    base: string,
    rows?: number,
  ): void;
};

/**
 * Index of the first stat the first row could not show whole — the fact the
 * next row has to start with, or -1 when the whole line fits.
 */
function firstCut(
  runs: readonly CardLabel[],
  parts: readonly { text: string }[],
): number {
  for (let i = 0; i < runs.length; i++) {
    if (!runs[i]!.obj.visible) return i;
    if (runs[i]!.text !== parts[i]!.text) return i;
  }
  return -1;
}

/**
 * A card's stat facts across up to `rows` rows. The facts pack left to right
 * and a row breaks at a separator: a weapon's damage, timing and affixes share
 * one row, and a magic piece with four affixes spills the rest onto the next
 * instead of stacking every fact on a line of its own. A slip with no tag row
 * takes a third (the mockup's six rows left one spare).
 */
function statRows(
  kit: DgKit,
  size: number,
  pitch: number,
  after: Phaser.GameObjects.GameObject,
): StatRows {
  const runs: CardLabel[] = [];
  /** A run is built with the text and colour of the fact it lays out. */
  const grow = (part: StatPart, base: string): void => {
    const t = createCardLabel(kit, 0, 0, part.text, {
      size,
      color: part.color ?? base,
      ...(part.bold ? { bold: true } : {}),
    });
    const prev = runs[runs.length - 1]?.obj ?? after;
    kit.root.moveTo(t.obj, kit.root.getIndex(prev) + 1);
    runs.push(t);
  };
  return {
    hide: () => {
      for (const t of runs) t.setVisible(false);
    },
    layout: (parts, x, y, right, base, rows = 2) => {
      if (parts.length === 0) return;
      while (runs.length < parts.length) grow(parts[runs.length]!, base);
      let start = 0;
      for (let row = 0; row < rows; row++) {
        const left = parts.slice(start);
        layoutRuns(runs.slice(start), left, x, y + row * pitch, right, base);
        if (row === rows - 1 || left.length === 0) return;
        // The fact that overflowed this row starts the next one — never the
        // separator it broke on, which would open a row with a lone dot.
        let cut = firstCut(runs.slice(start), left);
        while (
          cut > 0 &&
          cut < left.length &&
          SEPARATOR.test(left[cut]!.text)
        ) {
          cut++;
        }
        if (cut <= 0 || cut >= left.length) return;
        // The row keeps only what it shows: its last run must not stay
        // trimmed now that the rest of the facts moved down.
        layoutRuns(
          runs.slice(start),
          left.slice(0, cut),
          x,
          y + row * pitch,
          right,
          base,
        );
        start += cut;
      }
    },
  };
}

/**
 * The band's changes, right to left from the band's edge, and the x the lead
 * may use. `leadEdge` is where the lead's reserved room ends, so the facts
 * fill only what is left: one that will not fit is dropped rather than
 * squeezing the lead beside it into "vs Emp…".
 */
/** How many of the band's changes, taken in order, fit whole in `room`. */
function changesThatFit(
  labels: readonly CardLabel[],
  changes: readonly CardBandChange[],
  room: number,
): number {
  let keep = 0;
  let used = 0;
  for (let i = 0; i < labels.length; i++) {
    if (!changes[i]) break;
    const w = labels[i]!.width() + (i ? BAND_GAP : 0);
    if (used + w > room) break;
    used += w;
    keep++;
  }
  return keep;
}

/** The ink of one band change: green when better, red when worse, flat when locked. */
function bandChangeInk(
  skin: ShopSkin,
  change: CardBandChange,
  locked: boolean,
): string {
  if (change.better) return skin.good;
  return locked ? skin.flat : skin.bad;
}

function paintBandChanges(
  skin: ShopSkin,
  labels: readonly CardLabel[],
  changes: readonly CardBandChange[],
  leadEdge: number,
  right: number,
  mid: number,
  locked: boolean,
): number {
  for (let i = 0; i < labels.length; i++) {
    const change = changes[i];
    labels[i]!.setText(change?.text ?? "").setVisible(!!change);
  }
  // Take changes in order while the row holds them whole.
  const room = right - leadEdge;
  const keep = changesThatFit(labels, changes, room);
  // One fact still speaks when none fits whole: it is trimmed into the room
  // the lead left, because a slip with a bare band decides nothing.
  const lone = keep === 0 && changes.length > 0 && room >= BAND_LONE_MIN;
  let px = right;
  for (let i = 0; i < labels.length; i++) {
    const change = changes[i];
    const label = labels[i]!;
    const trimmed = i >= keep && lone && i === 0;
    if (!change || (i >= keep && !trimmed)) {
      label.setVisible(false);
      continue;
    }
    label
      .setColor(bandChangeInk(skin, change, locked))
      .setVisible(true)
      .setPosition(px, mid);
    // A lone, trimmed fact is not followed by another: it keeps the gap for
    // the lead beside it instead of eating into the lead's own room.
    if (trimmed) label.fit(change.text, room);
    px -= label.width() + (trimmed ? 0 : BAND_GAP);
  }
  return px;
}

/**
 * The verdict: KEEP in the material's brass, SELL in its own green, then the
 * reason beside it in the band's quiet ink, fitted into what the word left.
 */
function paintVerdict(
  skin: ShopSkin,
  labels: { word: CardLabel; why: CardLabel },
  verdict: CardVerdict,
  left: number,
  right: number,
  mid: number,
): void {
  const keep = verdict.action === "keep";
  labels.word
    .setText(keep ? "KEEP" : "SELL")
    .setColor(keep ? skin.accentHi : skin.good)
    .setVisible(true)
    .setPosition(left, mid);
  const whyX = left + labels.word.width() + 6;
  labels.why
    .setText(verdict.reason)
    .setVisible(true)
    .setPosition(whyX, mid)
    .fit(verdict.reason, right - whyX);
}

/** The band's lead, split into the quiet "vs" and the name beside it. */
type BandLead = {
  /** True when the lead names something ("vs Equipped" rather than "Equipped"). */
  named: boolean;
  /** The name on its own, already set on the lead label. */
  name: string;
  /** The run both labels take together, so the facts can be given the rest. */
  width: number;
};

/**
 * Set the band's lead and measure it. The facts get what is left of the row,
 * so the lead's run is claimed before they are packed; the two labels are
 * shared with a bag slip's verdict, so both words are written here on every
 * paint rather than left from the card this one replaced.
 */
function setBandLead(
  labels: { vs: CardLabel; lead: CardLabel },
  bandLead: string,
): BandLead {
  const named = bandLead.startsWith("vs ");
  const name = named ? bandLead.slice(3) : bandLead;
  labels.vs.setText(named ? "vs" : "").setVisible(named);
  labels.lead.setText(name);
  return {
    named,
    name,
    width: (named ? labels.vs.width() + 4 : 0) + labels.lead.width(),
  };
}

/**
 * The band's lead painted into the room `setBandLead` reserved: the quiet "vs"
 * in the band's lead ink, then the name in the slip's brightest ink, fitted
 * only when that reserve had to be capped.
 */
function paintBandLead(
  skin: ShopSkin,
  labels: { vs: CardLabel; lead: CardLabel },
  bandLead: BandLead,
  locked: boolean,
  left: number,
  right: number,
  mid: number,
): void {
  const ink = locked ? skin.accentHi : skin.bandLead;
  labels.vs.setPosition(left, mid).setColor(ink);
  const nameX = left + (bandLead.named ? labels.vs.width() + 4 : 0);
  labels.lead
    .setColor(locked ? skin.accentHi : skin.bandName)
    .setVisible(true)
    .setPosition(nameX, mid);
  labels.lead.fit(bandLead.name, right - nameX - 4);
}

/**
 * One grid card. The frame, tile and tap are built up front — a slot needs them
 * whether or not the page fills it — while the item's labels, tags and band are
 * built by the first view that needs them, so an empty slot costs a frame and a
 * tile rather than a slip's worth of text.
 */
export function createCard(
  kit: DgKit,
  x: number,
  y: number,
  onTap: ((card: Card) => void) | null,
  opts: CardOpts,
): Card {
  /** First object of the card's own run, for placing it under an anchor. */
  const first = kit.root.list.length;
  const { skin } = opts;
  const paintFrame = (selected: boolean, muted: boolean): BoxStyle => ({
    fill: muted ? skin.cardMuted : skin.cardFace,
    stroke: skin.cardEdge,
    strokeWidth: 2,
    radius: 0,
    // The chosen slip swaps its inner rim for the material's selection gold.
    rim: selected ? skin.sel : skin.cardRim,
    rimInset: selected ? 3 : 2,
  });
  const box = kit.box(x, y, CARD_W, CARD_H, paintFrame(false, false));
  // The mockup's pixel pass squares every tile: a flat plate with a 2px rim,
  // the mark in the rarity ink and the level in a bordered corner tag.
  const tileSkin: TileSkin = {
    fill: skin.tileFace,
    rim: skin.tileRim,
    radius: 0,
    rarityMark: true,
    badgeFace: skin.lvFace,
    badgeInk: skin.lvInk,
    badgeEdge: skin.lvEdge,
  };
  const tile = kit.tile(x + PAD, y + PAD, TILE, null, { skin: tileSkin });
  const stats = statRows(kit, 12, STAT_PITCH, tile.ring);
  /** Where a lazily built part of the card goes back to: right after its frame. */
  const anchor: Phaser.GameObjects.GameObject = box.g;
  let name: CardLabel | null = null;
  let price: CardLabel | null = null;
  let coin: Phaser.GameObjects.Image | null = null;
  let rarity: CardLabel | null = null;
  let slot: CardLabel | null = null;
  const tagBoxes: Box[] = [];
  const tagLabels: CardLabel[] = [];
  /** True while the slip gives the name two lines (see `paintNamePrice`). */
  let tall = false;
  let bandBox: Box | null = null;
  let bandVs: CardLabel | null = null;
  let bandLead: CardLabel | null = null;
  let bandChanges: CardLabel[] = [];

  /** Price ink by what the price is saying (payable, short, unavailable). */
  const priceInk = (color: string): string => {
    const c = color.toLowerCase();
    if (c === DG_THEME.accentGoldBright.toLowerCase()) return skin.priceInk;
    if (c === DG_THEME.stateNegative.toLowerCase()) return skin.priceShort;
    return skin.priceMuted;
  };

  /**
   * The item's labels, built with the first view's text and colours. They are
   * bitmap labels from the shared atlas when the scene can bake one, which is
   * what keeps a trader open from uploading a texture per label.
   */
  const ensureLabels = (v: ShopCardView): void => {
    if (name) return;
    name = createCardLabel(kit, x + TEXT_X, y + NAME_Y, v.name, {
      size: NAME_PX,
      bold: true,
      color: skin.nameInk,
      ...(v.glow ? { glow: true } : {}),
    });
    price = createCardLabel(kit, x + TEXT_R, y + NAME_Y, v.price, {
      size: 14,
      title: true,
      color: priceInk(v.priceColor),
      originX: 1,
    });
    coin = kit.icon(x + TEXT_R - 4, y + NAME_Y + 8, "coins", 13, skin.priceInk);
    rarity = createCardLabel(kit, x + TEXT_X, y + META_Y, "", {
      size: 11,
      bold: true,
      color: v.tile.color,
    });
    slot = createCardLabel(kit, x + TEXT_X, y + META_Y, "", {
      size: 11,
      color: skin.inkSoft,
    });
  };

  /** The tag row, built the first time a card carries tags. */
  const ensureTags = (): void => {
    if (tagLabels.length > 0) return;
    for (let i = 0; i < TAGS; i++) {
      const tagBox = kit.box(x + TEXT_X, y + FLAG_Y, 10, FLAG_H, {
        fill: skin.band,
        radius: 0,
      });
      tagBoxes.push(tagBox);
      const tagLabel = kit.label(x + TEXT_X + 4, y + FLAG_Y + 3, "", {
        size: 9,
        bold: true,
        color: skin.ink,
      });
      tagLabels.push(tagLabel);
      // Built after the card's own parts: put them back at the card's z so the
      // detail card that grows up over the grid still draws above them.
      kit.root.moveTo(tagBox.g, kit.root.getIndex(anchor) + 1);
      kit.root.moveTo(tagLabel.obj, kit.root.getIndex(tagBox.g) + 1);
    }
  };

  /** The compare band, built the first time a card has one to show. */
  const ensureBand = (): void => {
    if (bandBox) return;
    bandBox = kit.box(x + PAD, y + BAND_Y, CARD_W - PAD - 9, BAND_H, {
      fill: skin.band,
      radius: 0,
      topRule: skin.bandRule,
    });
    // The lead is two inks in the mockup: a quiet "vs", then the item's name
    // in the slip's brightest ink, so the band names what it compares against.
    bandVs = kit.label(x + PAD + 7, y + BAND_MID, "vs", {
      size: 10,
      color: skin.bandLead,
      originY: 0.5,
    });
    bandLead = kit.label(x + PAD + 7, y + BAND_MID, "", {
      size: 10,
      bold: true,
      color: skin.bandName,
      originY: 0.5,
    });
    bandChanges = Array.from({ length: 2 }, () =>
      kit.label(x + TEXT_R, y + BAND_MID, "", {
        size: 10,
        bold: true,
        color: skin.good,
        originX: 1,
        originY: 0.5,
      }),
    );
    // The band is part of the slip, not an overlay: put it back under whatever
    // the panel built after the card (the detail card grows across the grid).
    kit.root.moveTo(bandBox.g, kit.root.getIndex(anchor) + 1);
    kit.root.moveTo(bandVs.obj, kit.root.getIndex(bandBox.g) + 1);
    kit.root.moveTo(bandLead.obj, kit.root.getIndex(bandVs.obj) + 1);
    for (const t of bandChanges) {
      kit.root.moveTo(t.obj, kit.root.getIndex(bandLead.obj) + 1);
    }
  };

  /** Name, price and coin: the name gives way to the price, never the reverse. */
  const paintNamePrice = (v: ShopCardView): number => {
    if (!name || !price || !coin) return 0;
    price.setText(v.price).setColor(priceInk(v.priceColor)).setVisible(true);
    const pw = price.width();
    coin
      .setVisible(true)
      .setPosition(x + TEXT_R - pw - 8, y + NAME_Y + 8)
      .setAlpha(v.locked ? 0.5 : 1);
    name
      .setColor(v.locked ? skin.inkFaint : skin.nameInk)
      .setVisible(true)
      .setGlow(skinInk(skin, v.tile.color), !!v.glow);
    const maxW = CARD_W - TEXT_X - pw - 22;
    // A rolled name wider than the row takes a second line on the smaller
    // face, as the mockup's tall slip does, instead of losing its suffix.
    name.setSize(NAME_PX);
    tall = !name.wrap(v.name, maxW, 1);
    if (tall) {
      name.setSize(NAME_TALL_PX);
      name.wrap(v.name, maxW, 2);
    }
    name.setPosition(x + TEXT_X, y + (tall ? NAME_TALL_Y : NAME_Y));
    return pw;
  };

  /** `RARE · Helm`: the rarity in capitals, then the slot, on one line. */
  const paintMeta = (v: ShopCardView): void => {
    if (!rarity || !slot) return;
    const word = v.metaRarity ?? "";
    const top = y + (tall ? META_TALL_Y : META_Y);
    rarity
      .setText(word)
      .setColor(v.locked ? skin.inkFaint : skinInk(skin, v.tile.color))
      .setVisible(!!word)
      .setPosition(x + TEXT_X, top);
    const tail = v.metaSlot ? `${word ? " · " : ""}${v.metaSlot}` : "";
    slot.setText(tail).setVisible(!!tail);
    const shift = word ? rarity.width() : 0;
    slot.setPosition(x + TEXT_X + shift, top);
    // The width left between the rarity word and the card's right edge.
    slot.fit(tail, TEXT_R - TEXT_X - shift);
  };

  const paintTags = (v: ShopCardView): void => {
    const flags = v.flags ?? [];
    if (flags.length === 0) return;
    ensureTags();
    const flagsY = y + (tall ? FLAG_TALL_Y : FLAG_Y);
    let px = x + TEXT_X;
    // `px` is card-absolute, so the fit check needs the card's own right edge:
    // TEXT_R alone is card-local and hid every tag on a second-column slip.
    const right = x + TEXT_R;
    tagLabels.forEach((label, i) => {
      const flag = flags[i];
      const on = !!flag;
      tagBoxes[i]?.g.setVisible(on);
      label.setVisible(on);
      if (!flag) return;
      const tone = FLAG_TONE[flag.tone] ?? FLAG_TONE.gold!;
      label.setText(flag.text).setColor(tone.ink);
      const w = label.width() + 8;
      if (px + w > right) {
        tagBoxes[i]?.g.setVisible(false);
        label.setVisible(false);
        return;
      }
      tagBoxes[i]?.move(px, flagsY, w, FLAG_H);
      // The mockup's tag is a lozenge with a hairline of its own ink around it.
      tagBoxes[i]?.paint({
        fill: tone.face,
        stroke: tone.ink,
        strokeWidth: 1,
        radius: 3,
      });
      label.setPosition(px + 4, flagsY + 3);
      px += w + 3;
    });
  };

  const paintBand = (v: ShopCardView): void => {
    const band = v.band;
    if (!band) return;
    ensureBand();
    bandBox?.g.setVisible(true);
    const left = x + PAD + 7;
    const right = x + TEXT_R - 2;
    const mid = y + BAND_MID;
    // A bag slip answers its own question in the band: keep the piece or let
    // it go, and why — a sale is decided here, not on a compare row.
    if (band.verdict) {
      if (bandVs && bandLead) {
        paintVerdict(
          skin,
          // The lead is the bold label, the quiet one the reason beside it.
          { word: bandLead, why: bandVs },
          band.verdict,
          left,
          right,
          mid,
        );
      }
      for (const t of bandChanges) t.setVisible(false);
      return;
    }
    if (bandVs && bandLead) {
      // The lead names what the slip is measured against, so it is set and
      // measured first and keeps its room; the facts fill what is left.
      const lead = setBandLead({ vs: bandVs, lead: bandLead }, band.lead);
      // The lead keeps its own run plus the gap that separates it from the
      // facts, so a change cannot creep into its last pixels and trim it.
      const reserve = Math.min(
        lead.width + BAND_GAP,
        Math.round((right - left) * 0.62),
      );
      const px = paintBandChanges(
        skin,
        bandChanges,
        band.changes,
        left + reserve,
        right,
        mid,
        v.locked,
      );
      paintBandLead(
        skin,
        { vs: bandVs, lead: bandLead },
        lead,
        v.locked,
        left,
        px,
        mid,
      );
    }
  };

  let shownKey = "";
  const card: Card = {
    key: null,
    tap: null,
    show: (v) => {
      const key = v ? cardShowKey(v) : "";
      if (key === shownKey) return;
      shownKey = key;
      const on = v !== null;
      card.key = v?.key ?? null;
      box.g.setVisible(on);
      tile.setVisible(on);
      card.tap?.setEnabled(on && !v?.locked);
      stats.hide();
      name?.setVisible(false);
      price?.setVisible(false);
      coin?.setVisible(false);
      rarity?.setVisible(false);
      slot?.setVisible(false);
      for (const t of tagLabels) t.setVisible(false);
      for (const b of tagBoxes) b.g.setVisible(false);
      bandBox?.g.setVisible(false);
      bandVs?.setVisible(false);
      bandLead?.setVisible(false);
      for (const t of bandChanges) t.setVisible(false);
      if (!v) return;
      ensureLabels(v);
      box.paint(paintFrame(v.selected, v.locked));
      tile.show(
        { ...v.tile, color: skinInk(skin, v.tile.color) },
        { dim: v.locked },
      );
      paintNamePrice(v);
      paintMeta(v);
      // The right edge is card-local like TEXT_X: >0 card x offset otherwise
      // puts it left of the line's start, and a second-column card lost every
      // stat it had.
      stats.layout(
        v.statParts ?? [{ text: v.stat }],
        x + TEXT_X,
        y + (tall ? STAT_TALL_Y : STAT_Y),
        x + TEXT_R,
        skin.statInk,
        // A slip with no tags gives their row to a third stat line, so an
        // item whose facts need three rows does not end in "…".
        v.flags?.length ? 2 : 3,
      );
      paintTags(v);
      paintBand(v);
    },
  };
  if (onTap) card.tap = kit.tap(x, y, CARD_W, CARD_H, () => onTap(card));
  // The sheet the slip draws under. Labels, tags and the band built later
  // anchor behind the slip's frame (`anchor`), so they follow it down.
  if (opts.under) {
    const at = kit.root.getIndex(opts.under);
    if (at >= 0) {
      kit.root.list.slice(first).forEach((obj, i) => {
        kit.root.moveTo(obj, at + i);
      });
    }
  }
  card.show(null);
  return card;
}

export type ActionBar = {
  buttons: Button[];
  /** Current action id per button (null = hidden). */
  ids: (ActionView["id"] | null)[];
  show(actions: ActionView[]): void;
};

/** Bar geometry: `n` buttons fill 16–524 with an 8 px gap (one spans it all). */
function actionSlots(n: number): { x: number; w: number }[] {
  const gap = 8;
  const w = Math.floor((508 - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ x: 16 + i * (w + gap), w }));
}

/** Bottom bar with up to `max` buttons; one action spans the full width. */
export function createActionBar(
  kit: DgKit,
  y: number,
  h: number,
  onAction: (id: ActionView["id"]) => void,
  max = 2,
): ActionBar {
  const slots = actionSlots(max);
  const bar: ActionBar = {
    buttons: [],
    ids: slots.map(() => null),
    show: (actions) => {
      // Re-space for the actions actually shown (1, 2 or 3 buttons).
      const shown = actionSlots(Math.max(1, Math.min(actions.length, max)));
      bar.buttons.forEach((b, i) => {
        const a = actions[i];
        bar.ids[i] = a?.id ?? null;
        if (!a) {
          b.set({ visible: false });
          return;
        }
        const slot = shown[i]!;
        b.set({
          visible: true,
          label: a.label,
          style: a.style,
          icon: a.icon,
          enabled: a.enabled,
          x: slot.x,
          w: slot.w,
        });
      });
    },
  };
  for (let i = 0; i < max; i++) {
    const slot = slots[i]!;
    bar.buttons.push(
      kit.button(slot.x, y, slot.w, h, "", "neutral", null, () => {
        const id = bar.ids[i];
        if (id) onAction(id);
      }),
    );
  }
  return bar;
}

/**
 * Everything `Card.show` paints. A reopen that builds the same slips skips the
 * redraw; the blacksmith's locked rows made that redraw most of a warm open.
 */
function cardShowKey(v: ShopCardView): string {
  const flags = (v.flags ?? []).map((flag) => `${flag.tone}:${flag.text}`);
  const changes = (v.band?.changes ?? []).map(
    (change) => `${change.better ? 1 : 0}:${change.text}`,
  );
  const parts = (v.statParts ?? []).map(
    (part) => `${part.color ?? ""}:${part.bold ? 1 : 0}:${part.text}`,
  );
  return [
    v.key,
    v.name,
    v.nameColor,
    v.glow ? 1 : 0,
    v.meta,
    v.metaColor,
    v.metaRarity ?? "",
    v.metaSlot ?? "",
    v.stat,
    v.price,
    v.priceColor,
    v.selected ? 1 : 0,
    v.locked ? 1 : 0,
    v.tile.icon,
    v.tile.color,
    v.tile.badge,
    v.tile.glow ? 1 : 0,
    flags.join(","),
    v.band?.lead ?? "",
    v.band?.verdict ? `${v.band.verdict.action}:${v.band.verdict.reason}` : "",
    changes.join(","),
    parts.join("|"),
  ].join("\u001f");
}
