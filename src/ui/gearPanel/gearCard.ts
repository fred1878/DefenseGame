/**
 * One grid card of the shop and bag grids: its frame, tile, labels, tags and
 * compare band.
 */
import type Phaser from "phaser";
import { DG_THEME } from "../theme/dgTheme";
import { createCardSelRim } from "./cardSelectionRim";
import { type ShopSkin, skinInk } from "../theme/shopTheme";
import { type CardLabel, createCardLabel } from "./cardLabelAtlas";
import {
  paintBandChanges,
  paintBandLead,
  paintVerdict,
  setBandLead,
} from "./cardBandPaint";
import {
  BAND_GAP,
  BAND_H,
  BAND_MID,
  BAND_Y,
  CARD_H,
  CARD_W,
  FLAG_FONT,
  FLAG_H,
  FLAG_PAD_X,
  FLAG_TALL_Y,
  FLAG_TONE,
  FLAG_Y,
  META_TALL_Y,
  META_Y,
  NAME_PX,
  NAME_TALL_PX,
  NAME_TALL_Y,
  NAME_Y,
  PAD,
  STAT_PITCH,
  STAT_TALL_Y,
  STAT_Y,
  TAGS,
  TEXT_R,
  TEXT_X,
  TILE,
} from "./cardGeometry";
import { statRows } from "./cardStatRows";
import type { Box, BoxStyle, DgKit, Tap, TileSkin } from "./dgPanelKit";
import { bindHold } from "./holdToLock";
import type { ShopCardView } from "./shopPanelView";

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
  /** Hold on the slip: the panel locks or unlocks the bag item. */
  onHold?: (card: Card) => void;
};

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
    ...(!selected ? { rim: skin.cardRim, rimInset: 2 } : {}),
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
  const selRim = createCardSelRim(kit, skin, x, y, anchor, () => ({
    bandBox,
    bandVs,
    bandLead,
    bandChanges,
    tagBoxes,
    tagLabels,
  }));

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
    // These are built on the first view, after the sheet the grid sits under:
    // move them back behind the frame, so the sheet covers the slip's ink too.
    let at = kit.root.getIndex(anchor) + 1;
    for (const obj of [name.obj, price.obj, coin, rarity.obj, slot.obj]) {
      if (obj) kit.root.moveTo(obj, at++);
    }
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
      const tagLabel = kit.label(
        x + TEXT_X + FLAG_PAD_X,
        y + FLAG_Y + FLAG_H / 2,
        "",
        {
          size: FLAG_FONT,
          bold: true,
          color: skin.ink,
          originY: 0.5,
        },
      );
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
    if (name.wrap(v.name, maxW, 1)) {
      tall = false;
    } else {
      name.setSize(NAME_TALL_PX);
      name.wrap(v.name, maxW, 2);
      // A name that only trims with "…" still draws on one line; reserve the
      // tall rows only when it actually wraps to two.
      tall = name.text.includes("\n");
    }
    name.setPosition(x + TEXT_X, y + (tall ? NAME_TALL_Y : NAME_Y));
    return pw;
  };

  /** `RARE · Helm`: the rarity in capitals, then the slot, on one line. */
  const paintMeta = (v: ShopCardView): void => {
    /* v8 ignore next -- ensureLabels always builds the rarity and slot labels */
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
      const w = label.width() + FLAG_PAD_X * 2;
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
      label.setPosition(px + FLAG_PAD_X, flagsY + FLAG_H / 2);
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
      /* v8 ignore next -- ensureBand builds the vs and lead labels together */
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
    /* v8 ignore next -- ensureBand builds the vs and lead labels together */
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
      selRim.paint(!!v?.selected, on);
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
      const statParts = (v.statParts ?? [{ text: v.stat }]).map((part) =>
        part.color ? { ...part, color: skinInk(skin, part.color) } : part,
      );
      stats.layout(
        statParts,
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
      selRim.paint(v.selected, true);
    },
  };
  if (onTap) {
    const onHold = opts.onHold;
    /** Answers true for the release that ends a hold, so it is not also a tap. */
    let takeHold: (() => boolean) | null = null;
    card.tap = kit.tap(x, y, CARD_W, CARD_H, () => {
      if (takeHold?.()) return;
      onTap(card);
    });
    if (onHold) {
      takeHold = bindHold(kit.scene, card.tap.zone, () => onHold(card));
    }
  }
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
    v.tile.lock ? 1 : 0,
    flags.join(","),
    v.band?.lead ?? "",
    v.band?.verdict ? `${v.band.verdict.action}:${v.band.verdict.reason}` : "",
    changes.join(","),
    parts.join("|"),
  ].join("\u001f");
}
