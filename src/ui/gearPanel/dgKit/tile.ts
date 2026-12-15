/**
 * The kit's item tile: its face and rings, the centred mark, the item-level
 * badge, the selection rings and an optional `i` badge.
 */
import type Phaser from "phaser";
import { PALETTE, PALETTE_CSS } from "../../theme/uiPalette";
import { DG_THEME, hexToInt } from "../../theme/dgTheme";
import type { CardLabel } from "../cardLabelAtlas";
import type { TileView } from "../gearPanelView";
import { bindHold } from "../holdToLock";
import type { Box, KitPaint, Tile, TileSkin } from "./kitTypes";

/**
 * A tile's face and the rings drawn on it: the panel slot (rarity border, wash
 * and glow) or a material's flat disc with the mark inked in the item colour.
 */
function paintTileFace(
  box: Box,
  ring: Phaser.GameObjects.Graphics,
  tileSkin: TileSkin | undefined,
  view: TileView | null,
  x: number,
  y: number,
  size: number,
): void {
  const empty = view === null;
  box.paint(
    tileSkin
      ? {
          fill: tileSkin.fill,
          stroke: tileSkin.rim,
          strokeWidth: 2,
          radius: tileSkin.radius ?? 8,
        }
      : {
          fill: DG_THEME.bgSlot,
          stroke: empty ? DG_THEME.borderIron : view.color,
          strokeWidth: 2,
          radius: 8,
          frame: "slot",
        },
  );
  ring.clear();
  if (!empty && (!tileSkin || tileSkin.ring)) {
    const c = hexToInt(view.color);
    ring.fillStyle(c, 0.06);
    ring.fillRect(x + 7, y + 7, size - 14, size - 14);
    ring.lineStyle(2, c, 1);
    ring.strokeRect(x + 7, y + 7, size - 14, size - 14);
  }
  if (view?.glow) {
    const glow = hexToInt(view.color);
    ring.lineStyle(4, glow, 0.16);
    ring.strokeRoundedRect(x - 4, y - 4, size + 8, size + 8, 12);
    ring.lineStyle(2, glow, 0.45);
    ring.strokeRoundedRect(x - 1, y - 1, size + 2, size + 2, 9);
  }
}

/**
 * Item tile: rarity border, centred icon, item-level badge, white double ring
 * when selected, and an optional `i` badge in the corner (`onInfo`).
 */
export function createTile(
  kit: KitPaint,
  x0: number,
  y0: number,
  size: number,
  onTap: (() => void) | null,
  opts: {
    onInfo?: (() => void) | null;
    /** Hold on the tile: the panel locks or unlocks the item. */
    onHold?: (() => void) | null;
    skin?: TileSkin;
  } = {},
): Tile {
  // Mutable so the tile can be moved (and repainted) with its card.
  let x = x0;
  let y = y0;
  // The material is a property of the tile, not of the view it shows.
  const tileSkin = opts.skin;
  const box = kit.box(
    x,
    y,
    size,
    size,
    tileSkin
      ? {
          fill: tileSkin.fill,
          stroke: tileSkin.rim,
          strokeWidth: 2,
          radius: tileSkin.radius ?? 8,
        }
      : {
          fill: DG_THEME.bgSlot,
          stroke: DG_THEME.borderIron,
          strokeWidth: 2,
          radius: 8,
          frame: "slot",
        },
  );
  // One Graphics for every ring the tile draws — the rarity wash, its glow
  // and the selection rings — instead of one per kind. It sits above the
  // slot's fill so the wash reads.
  const ring = kit.scene.add.graphics({ x: 0, y: 0 });
  kit.root.add(ring);
  const iconPx = Math.round(size * 0.56);
  const icon = kit.icon(x + size / 2, y + size / 2, "sparkles", iconPx);
  // A material's level tag is square-cornered and sized to its digits; the
  // shared slot keeps the wide wash that a bag cell's level sits in.
  const bw = Math.round(size * (tileSkin ? 0.34 : 0.42));
  const bh = Math.round(size * 0.26);
  // The badge's distance from the tile's corner, at build and after a move.
  const badgeInset = tileSkin ? 1 : 4;
  let visible = true;
  let hasBadge = false;
  let infoOn = false;
  // Most tiles never show a level badge or an info badge (empty bag cells,
  // and card tiles, which pass no `onInfo`). Built on first use: a hidden
  // Text still pays for its canvas texture and its glyph layout.
  let badgeBox: Box | null = null;
  let badge: CardLabel | null = null;
  // Where the badge belongs in draw order: with the tile's own parts, not on
  // top of whatever the panel added later (the detail card grows over the grid).
  const badgeAnchor = icon ?? ring;
  const ensureBadge = (): void => {
    if (!hasBadge || badge) return;
    // A material's tag is a flat, bordered tile in the corner, like the
    // mockup's `LV`; the shared panel keeps its black wash and round corners.
    badgeBox = kit.box(
      x + size - bw - badgeInset,
      y + size - bh - badgeInset,
      bw,
      bh,
      {
        fill: tileSkin?.badgeFace ?? PALETTE_CSS.black,
        fillAlpha: tileSkin ? 1 : 0.7,
        ...(tileSkin?.badgeEdge
          ? { stroke: tileSkin.badgeEdge, strokeWidth: 1 }
          : {}),
        radius: tileSkin ? 0 : 4,
      },
    );
    badge = kit.label(
      x + size - badgeInset - bw / 2,
      y + size - badgeInset - bh / 2,
      "",
      {
        size: Math.max(10, Math.round(size * 0.19)),
        bold: true,
        originX: 0.5,
        originY: 0.5,
        ...(tileSkin?.badgeInk ? { color: tileSkin.badgeInk } : {}),
      },
    );
    kit.root.moveTo(badgeBox.g, kit.root.getIndex(badgeAnchor) + 1);
    kit.root.moveTo(badge.obj, kit.root.getIndex(badgeBox.g) + 1);
  };
  // The info badge overlaps the tile's own tap area and input takes the first
  // hit zone on the list, so its zone is created before the tile's.
  const infoD = Math.max(17, Math.round(size * 0.3));
  const onInfo = opts.onInfo ?? null;
  const infoTap = onInfo
    ? kit.tap(x + size - infoD - 5, y + 1, infoD + 4, infoD + 4, (event) => {
        // Sits inside the tile's own tap: only one of them should act.
        event?.stopPropagation?.();
        onInfo();
      })
    : null;
  const onHold = opts.onHold ?? null;
  /** Answers true for the release that ends a hold, so it is not also a tap. */
  let takeHold: (() => boolean) | null = null;
  const tap =
    onTap || onHold
      ? kit.tap(x, y, size, size, () => {
          if (takeHold?.()) return;
          onTap?.();
        })
      : null;
  if (tap && onHold) takeHold = bindHold(kit.scene, tap.zone, onHold);
  // The `i` badge sits after the tile's own taps, as it did when eager.
  const infoAnchor: Phaser.GameObjects.GameObject = tap?.zone ?? badgeAnchor;
  let infoBox: Box | null = null;
  let infoGlyph: Phaser.GameObjects.Text | null = null;
  const ensureInfo = (): void => {
    if (infoGlyph) return;
    const infoX = x + size - infoD - 3;
    const infoY = y + 3;
    infoBox = kit.box(infoX, infoY, infoD, infoD, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 1.5,
      radius: infoD / 2,
    });
    // UI font (not the pixel title font): a small title glyph turns to mush.
    infoGlyph = kit.text(infoX + infoD / 2, infoY + infoD / 2, "i", {
      size: Math.max(11, Math.round(infoD * 0.62)),
      bold: true,
      color: DG_THEME.accentGoldBright,
      originX: 0.5,
      originY: 0.5,
    });
    kit.root.moveTo(infoBox.g, kit.root.getIndex(infoAnchor) + 1);
    kit.root.moveTo(infoGlyph, kit.root.getIndex(infoBox.g) + 1);
  };
  let lastView: TileView | null = null;
  let lastOpts: Parameters<Tile["show"]>[1] = {};
  // The lock mark: a small gold padlock in the corner, built on first use.
  let lockIcon: Phaser.GameObjects.Image | null = null;
  const paintLock = () => {
    const on = visible && !!lastView?.lock;
    if (on && !lockIcon) {
      lockIcon = kit.icon(
        x + 13,
        y + 13,
        "lock",
        18,
        DG_THEME.accentGoldBright,
      );
      /* v8 ignore next -- the icon strip may not be loaded yet, and no test
         paints a tile before its atlas lands */
      if (lockIcon) kit.root.moveTo(lockIcon, kit.root.getIndex(ring) + 1);
    }
    lockIcon?.setVisible(on);
  };
  const paintInfo = () => {
    const on = visible && infoOn;
    if (on) ensureInfo();
    infoBox?.g.setVisible(on);
    infoGlyph?.setVisible(on);
    infoTap?.setEnabled(on);
  };
  const tile: Tile = {
    box,
    ring,
    icon,
    // Live reads: both are built on the first view that needs them.
    get badgeBox() {
      return badgeBox;
    },
    get badge() {
      return badge;
    },
    tap,
    infoTap,
    show: (view, opts = {}) => {
      lastView = view;
      lastOpts = opts;
      const empty = view === null;
      paintTileFace(box, ring, tileSkin, view, x, y, size);
      paintLock();
      infoOn = !empty && !!opts.info;
      paintInfo();
      const iconName = view?.icon ?? opts.emptyIcon ?? "sparkles";
      kit.setIcon(icon, iconName, iconPx);
      // A material draws the mark in the item's own colour, not the panel ink.
      if (tileSkin?.rarityMark && view) {
        icon?.setTint(hexToInt(view.color));
      }
      icon?.setAlpha(empty ? 0.16 : opts.dim ? 0.3 : 1);
      hasBadge = !!view?.badge;
      ensureBadge();
      badge?.setText(view?.badge ?? "");
      badgeBox?.g.setVisible(visible && hasBadge);
      badge?.setVisible(visible && hasBadge);
      // A material shows the selection on the card itself, not on the tile.
      if (opts.selected && !tileSkin) {
        ring.lineStyle(2, PALETTE.white, 1);
        ring.strokeRoundedRect(x - 3, y - 3, size + 6, size + 6, 10);
        ring.lineStyle(1, PALETTE.white, 0.7);
        ring.strokeRoundedRect(x - 7, y - 7, size + 14, size + 14, 12);
      }
    },
    move: (nx, ny) => {
      x = nx;
      y = ny;
      box.move(x, y);
      icon?.setPosition(x + size / 2, y + size / 2);
      badgeBox?.move(x + size - bw - badgeInset, y + size - bh - badgeInset);
      badge?.setPosition(
        x + size - badgeInset - bw / 2,
        y + size - badgeInset - bh / 2,
      );
      lockIcon?.setPosition(x + 13, y + 13);
      const infoX = x + size - infoD - 3;
      const infoY = y + 3;
      infoBox?.move(infoX, infoY, infoD, infoD);
      infoGlyph?.setPosition(infoX + infoD / 2, infoY + infoD / 2);
      infoTap?.move(infoX - 2, infoY - 2, infoD + 4, infoD + 4);
      // The rarity wash and rings are drawn from `x`/`y`: repaint them.
      tile.show(lastView, lastOpts);
    },
    setVisible: (on) => {
      visible = on;
      box.g.setVisible(on);
      ring.setVisible(on);
      icon?.setVisible(on);
      if (hasBadge) {
        badgeBox?.g.setVisible(on);
        badge?.setVisible(on);
      }
      tap?.setEnabled(on);
      paintInfo();
      paintLock();
    },
  };
  tile.show(null);
  return tile;
}
