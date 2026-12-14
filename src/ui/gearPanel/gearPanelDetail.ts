import type Phaser from "phaser";
import { DG_THEME } from "../theme/dgTheme";
import type { ShopSkin } from "../theme/shopTheme";
import {
  DETAIL_RIGHT,
  HEADER_PLAIN,
  HEADER_TILE,
  NAME_X,
  planCard,
  TEXT_X,
} from "./detailCardPlan";
import { type DetailParts, resetCard } from "./detailCardParts";
import { paintCard } from "./detailCardPaint";
import { detailPlate, nameSize } from "./detailCardSkin";
import type { DgKit, Tap } from "./dgPanelKit";
import type { ItemInfoView } from "../../gear/itemInfo";
import type { DetailView } from "./shopPanelView";

export type DetailBox = {
  show(d: DetailView | null, hint: string): void;
  /**
   * The card's tap blocker. A panel holds it off while another view (the
   * codex) owns the body, so the card's area does not swallow those taps.
   */
  readonly blockTap: Tap;
  /** Expanded-info button for the shown item; null when the panel has none. */
  readonly infoTap: Tap | null;
  /**
   * The card's own first object. A panel builds the sheet before the grid it
   * grows over, so slips built after it pass this to `createCard` and go under
   * the sheet's face instead of over it.
   */
  readonly under: Phaser.GameObjects.GameObject;
};

/**
 * Detail + compare box (`top`..`bottom`): tile, name, subline, stat lines,
 * then "COMPARED WITH EQUIPPED" rows. The card keeps its base top for a short
 * item and grows over the panel's own content for one with more to say. A
 * minimise button gives that content back. `skin` paints it in a shop's
 * material; without one it keeps the DG panel look.
 */
export function createDetailBox(
  kit: DgKit,
  top: number,
  bottom: number,
  onInfo: ((view: ItemInfoView) => void) | null = null,
  skin?: ShopSkin,
): DetailBox {
  const panel = kit.box(16, top, DETAIL_RIGHT, bottom - top, detailPlate(skin));
  // The card may grow over the panel's grid, so its own area swallows taps: a
  // press on the card must never select the item behind it. The scene hands
  // events to the newest zone first, so this is created before the corner
  // buttons — they still win over it, and stop propagation themselves.
  const blockTap = kit.tap(16, top, DETAIL_RIGHT, bottom - top, (event) => {
    event?.stopPropagation?.();
  });
  const tile = kit.tile(
    TEXT_X,
    top + 16,
    60,
    null,
    skin
      ? {
          skin: {
            fill: skin.tileFace,
            rim: skin.tileRim,
            radius: 30,
            rarityMark: true,
          },
        }
      : {},
  );
  // Bitmap labels from the shared atlas: the card no longer uploads a texture
  // per name/subline, and the empty card still paints them for nothing.
  const name = kit.label(NAME_X, top + 15, "", {
    size: nameSize(skin),
    title: true,
    ...(skin ? { color: skin.titleInk } : {}),
  });
  const subline = kit.label(NAME_X, top + 46, "", {
    size: 12,
    color: skin?.inkSoft ?? DG_THEME.textSecondary,
  });
  let currentInfo: ItemInfoView | null = null;
  const infoTap = onInfo
    ? kit.tap(DETAIL_RIGHT - 36, top + 12, 26, 26, (event) => {
        event?.stopPropagation?.();
        // The button is only armed once a view set `currentInfo`.
        /* v8 ignore next -- infoTap stays disabled while currentInfo is null */
        if (currentInfo) onInfo(currentInfo);
      })
    : null;
  infoTap?.setEnabled(false);
  let shrunk = false;
  let shown: DetailView | null = null;
  let shownHint = "";
  const card: DetailParts = {
    kit,
    top,
    baseTop: top,
    bottom,
    panel,
    blockTap,
    tile,
    name,
    subline,
    infoBox: null,
    infoGlyph: null,
    infoTap,
    shrinkBox: null,
    shrinkGlyph: null,
    shrinkTap: null,
    content: null,
  };
  // Expanded-info and minimise buttons in the card's top-right corner. Their
  // frames and glyphs are built when an item first earns them: an idle card
  // used to pay for a Text and two boxes that never reached a pixel. The taps
  // stay (they carry the e2e ids and the hit order) but disabled. Both live on
  // `card`, so `setCardTop` moves them with the rest of the card.
  const ensureInfoButton = (atTop: number): void => {
    if (card.infoGlyph) return;
    card.infoBox = kit.box(DETAIL_RIGHT - 34, atTop + 14, 22, 22, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 11,
    });
    card.infoGlyph = kit.label(DETAIL_RIGHT - 23, atTop + 25, "i", {
      size: 12,
      title: true,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    });
  };
  // Minimise button: the card may cover the panel's content to show a whole
  // table, and this is how a player gets at that content again.
  const ensureShrinkButton = (atTop: number): void => {
    if (card.shrinkGlyph) return;
    card.shrinkBox = kit.box(DETAIL_RIGHT - 64, atTop + 14, 22, 22, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 11,
    });
    card.shrinkGlyph = kit.label(DETAIL_RIGHT - 53, atTop + 25, "–", {
      size: 13,
      bold: true,
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
    });
  };
  /** The card's plan for this view; `atBaseTop` asks for the un-grown height. */
  const planFor = (d: DetailView | null, atBaseTop: boolean) =>
    d
      ? planCard({
          baseTop: card.baseTop,
          bottom: card.bottom,
          header: d.tile ? HEADER_TILE : HEADER_PLAIN,
          lineCount: d.lines.length,
          rowCount: d.rows.length,
          hasTable: !!d.compareTitle,
          grow: !atBaseTop,
        })
      : null;
  /** Corner buttons: built on first need, then kept in sync with the card. */
  const paintCorners = (
    atTop: number,
    showInfo: boolean,
    canShrink: boolean,
    /** Some shown line had to be cut with "…": the card has more to tell. */
    trimmed: boolean,
  ): void => {
    if (showInfo) ensureInfoButton(atTop);
    if (canShrink) ensureShrinkButton(atTop);
    card.infoBox?.g.setVisible(showInfo);
    // The button keeps its "i" while every line reads whole; an ellipsis means
    // a shown line was cut, and the tap opens the whole text.
    card.infoGlyph?.setText(trimmed ? "…" : "i").setVisible(showInfo);
    card.infoTap?.setEnabled(showInfo);
    card.shrinkBox?.g.setVisible(canShrink);
    card.shrinkGlyph?.setText(shrunk ? "+" : "–").setVisible(canShrink);
    card.shrinkTap?.setEnabled(canShrink);
  };
  const repaint = (): void => {
    const d = shown;
    currentInfo = d?.infoView ?? null;
    const showInfo = !!currentInfo && !!onInfo;
    const open = planFor(d, false);
    // The button only earns its place when growing actually shows more.
    const canShrink = !!open && open.top < card.baseTop;
    const plan = shrunk ? planFor(d, true) : open;
    setCardTop(card, plan?.top ?? card.baseTop);
    resetCard(card, d, shownHint, skin);
    // Painted before the corners so the info button knows whether a line was
    // cut; the buttons are built on top of the text either way.
    const trimmed =
      d && plan ? paintCard(card, d, showInfo, canShrink, plan, skin) : false;
    paintCorners(card.top, showInfo, canShrink, trimmed);
  };
  const shrinkTap = kit.tap(DETAIL_RIGHT - 66, top + 12, 26, 26, (event) => {
    event?.stopPropagation?.();
    shrunk = !shrunk;
    repaint();
  });
  shrinkTap.setEnabled(false);
  card.shrinkTap = shrinkTap;

  return {
    infoTap,
    blockTap,
    under: panel.g,
    show: (d, hint) => {
      shown = d;
      shownHint = hint;
      repaint();
    },
  };
}

function setCardTop(card: DetailParts, top: number): void {
  if (card.top === top) return;
  card.top = top;
  card.panel.move(16, top, DETAIL_RIGHT, card.bottom - top);
  card.blockTap.move(16, top, DETAIL_RIGHT, card.bottom - top);
  card.tile.move(TEXT_X, top + 16);
  card.infoBox?.move(DETAIL_RIGHT - 34, top + 14, 22, 22);
  card.infoGlyph?.setPosition(DETAIL_RIGHT - 23, top + 25);
  card.infoTap?.move(DETAIL_RIGHT - 36, top + 12, 26, 26);
  card.shrinkBox?.move(DETAIL_RIGHT - 64, top + 14, 22, 22);
  card.shrinkGlyph?.setPosition(DETAIL_RIGHT - 53, top + 25);
  card.shrinkTap?.move(DETAIL_RIGHT - 66, top + 12, 26, 26);
}

/** Build the card's slots once, the first time there is an item to show. */

export {
  compareColumns,
  detailTextRight,
  fitCompareRows,
  fitDetailLines,
  planCard,
} from "./detailCardPlan";
