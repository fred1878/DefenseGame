/**
 * Shared pieces of the Blacksmith / Trader and Inventory overlays: the dim
 * modal root, card widgets, the detail + compare box and the action bar.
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
} from "../../input/modalBackdrop";
import { DG_ICON_TINT, DG_THEME, hexToInt } from "../theme/dgTheme";
import {
  DgKit,
  fitText,
  setTextGlow,
  statLine,
  type Box,
  type Button,
  type StatLine,
  type Tap,
  type Tile,
} from "./dgPanelKit";
import type { ItemInfoView } from "../../gear/itemInfo";
import type { ActionView, DetailView, ShopCardView } from "./shopPanelView";

export type OverlayRoot = {
  root: Phaser.GameObjects.Container;
  kit: DgKit;
  lease: ModalInputLease;
};

/**
 * Full-screen container (depth 500) over the warm near-black mockup backdrop,
 * holding the modal lease for `token` (the Town gear panel by default).
 */
export function createOverlayRoot(
  scene: Phaser.Scene,
  token: InputModalityToken = INPUT_MODALITY.townGear,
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
  // Mockup `.screen` background: warm near-black vertical gradient.
  const grad = scene.add.graphics();
  grad.fillGradientStyle(0x1b1511, 0x1b1511, 0x0f0c0a, 0x0f0c0a, 1);
  grad.fillRect(0, 0, GAME.width, GAME.height * 0.45);
  grad.fillGradientStyle(0x0f0c0a, 0x0f0c0a, 0x0a0807, 0x0a0807, 1);
  grad.fillRect(0, GAME.height * 0.45, GAME.width, GAME.height * 0.55);
  root.add(grad);
  return { root, kit: new DgKit(scene, root), lease };
}

export type Card = {
  box: Box;
  tile: Tile;
  name: Phaser.GameObjects.Text;
  price: Phaser.GameObjects.Text;
  coin: Phaser.GameObjects.Image | null;
  meta: Phaser.GameObjects.Text;
  /** Stat line runs, created on demand and laid out left to right. */
  statLine: StatLine;
  lock: Phaser.GameObjects.Image | null;
  tap: Tap | null;
  /** Opens the expanded info card; null when the card has no item info. */
  infoTap: Tap | null;
  key: number | null;
  show(view: ShopCardView | null): void;
};

export const CARD_W = 246;
export const CARD_H = 70;

export function createCard(
  kit: DgKit,
  x: number,
  y: number,
  onTap: ((card: Card) => void) | null,
  onInfo: ((view: ShopCardView) => void) | null = null,
): Card {
  const box = kit.box(x, y, CARD_W, CARD_H, {
    fill: DG_THEME.bgRaised,
    stroke: DG_THEME.borderIron,
    radius: 10,
    frame: "dark",
  });
  const tile = kit.tile(x + 8, y + 8, 54, null);
  const lock = kit.icon(x + 35, y + 35, "lock", 30, DG_THEME.textMuted);
  const name = kit.text(x + 72, y + 9, "", { size: 15, bold: true });
  const price = kit.text(x + CARD_W - 10, y + 30, "", {
    size: 16,
    title: true,
    color: DG_THEME.accentGoldBright,
    originX: 1,
  });
  const coin = kit.icon(
    x + CARD_W - 60,
    y + 19,
    "coins",
    14,
    DG_THEME.accentGold,
  );
  const meta = kit.text(x + 72, y + 31, "", {
    size: 12,
    color: DG_THEME.textSecondary,
  });
  /** Stat line: runs grow to fit the item, so no stat is dropped by a pool. */
  const stats = statLine(kit);
  // Expanded-info button: bottom-right corner, above the card's own tap target.
  const infoBox = kit.box(x + CARD_W - 26, y + CARD_H - 26, 18, 18, {
    fill: DG_THEME.bgSlot,
    stroke: DG_THEME.borderSteel,
    strokeWidth: 1,
    radius: 9,
  });
  const infoGlyph = kit.text(x + CARD_W - 17, y + CARD_H - 16, "i", {
    size: 11,
    title: true,
    bold: true,
    color: DG_THEME.accentGold,
    originX: 0.5,
    originY: 0.5,
  });
  infoBox.g.setVisible(false);
  infoGlyph.setVisible(false);
  let current: ShopCardView | null = null;
  let infoTap: Tap | null = null;
  const card: Card = {
    box,
    tile,
    name,
    price,
    coin,
    meta,
    statLine: stats,
    lock,
    tap: null,
    infoTap: null,
    key: null,
    show: (v) => {
      const on = v !== null;
      current = v;
      card.key = v?.key ?? null;
      for (const go of [box.g, name, price, coin, meta]) go?.setVisible(on);
      stats.hide();
      tile.setVisible(on);
      lock?.setVisible(on && !!v?.locked);
      card.tap?.setEnabled(on && !v?.locked);
      const showInfo = on && !!v?.info && !!onInfo;
      infoBox.g.setVisible(showInfo);
      infoGlyph.setVisible(showInfo);
      infoTap?.setEnabled(showInfo);
      if (!v) return;
      box.paint(
        v.selected
          ? {
              fill: DG_THEME.bgSelected,
              stroke: DG_THEME.accentGoldBright,
              strokeWidth: 2,
              radius: 10,
              frame: "ornate",
            }
          : {
              fill: v.locked ? DG_THEME.bgSlot : DG_THEME.bgRaised,
              stroke: DG_THEME.borderIron,
              radius: 10,
              frame: "dark",
            },
      );
      tile.show(v.tile, { dim: v.locked });
      tile.icon?.setVisible(!v.locked);
      price.setText(v.price).setColor(v.priceColor);
      const pw = price.width || 0;
      coin
        ?.setPosition(x + CARD_W - 10 - pw - 10, y + 19)
        .setAlpha(v.locked ? 0.5 : 1);
      name.setColor(v.nameColor);
      setTextGlow(name, v.tile.color, !!v.glow);
      fitText(name, v.name, CARD_W - 72 - pw - 30);
      meta.setColor(v.metaColor);
      fitText(meta, v.meta, CARD_W - 82);
      // Stat line: every stat, measured left to right and trimmed once full.
      stats.layout(
        v.statParts ?? [{ text: v.stat }],
        x + 72,
        y + 48,
        x + CARD_W - (showInfo ? 32 : 10),
        DG_THEME.textSecondary,
      );
    },
  };
  if (onInfo) {
    infoTap = kit.tap(x + CARD_W - 28, y + CARD_H - 28, 22, 22, (event) => {
      // Sits inside the card's own tap: only one of them should act.
      event?.stopPropagation?.();
      if (current?.info) onInfo(current);
    });
    card.infoTap = infoTap;
  }
  if (onTap) card.tap = kit.tap(x, y, CARD_W, CARD_H, () => onTap(card));
  card.show(null);
  return card;
}

const DETAIL_LINES = 10;
const DETAIL_ROWS = 8;
const DETAIL_PILLS = 6;
/** Row pitch for the detail lines: roomy by default, tighter when a roll is wide. */
const LINE_PITCH = 22;
const LINE_MIN_PITCH = 16;
/** Room kept under the lines for the compare title and its first rows. */
const COMPARE_RESERVE = 46;

export type DetailLineFit = {
  /** Vertical step between lines, in px. */
  pitch: number;
  /** How many lines are drawn; below the request only for absurd roll counts. */
  shown: number;
};

/**
 * How many of an item's text lines fit above the compare block. A five-affix
 * epic (or a plate base plus five affixes) is eight lines, which needs the
 * tighter pitch; the compare rows give up their room first, never the item.
 */
export function fitDetailLines(count: number, area: number): DetailLineFit {
  const cap = Math.min(count, DETAIL_LINES);
  if (cap <= 0) return { pitch: LINE_PITCH, shown: 0 };
  // Six lines read better at the roomy pitch; anything wider earns its space.
  const reserve = cap <= 6 ? COMPARE_RESERVE : 0;
  const usable = Math.max(0, area - reserve);
  const pitch = Math.max(
    LINE_MIN_PITCH,
    Math.min(LINE_PITCH, Math.floor(usable / cap)),
  );
  return { pitch, shown: Math.min(cap, Math.floor(usable / pitch)) };
}

export type DetailBox = {
  show(d: DetailView | null, hint: string): void;
  /** Expanded-info button for the shown item; null when the panel has none. */
  readonly infoTap: Tap | null;
};

/**
 * Detail + compare box (`top`..`bottom`): tile, name, subline, stat lines,
 * then "COMPARED WITH EQUIPPED" rows; flows top-down and drops what doesn't fit.
 */
export function createDetailBox(
  kit: DgKit,
  top: number,
  bottom: number,
  onInfo: ((view: ItemInfoView) => void) | null = null,
): DetailBox {
  const panel = kit.box(16, top, 508, bottom - top, {
    fill: DG_THEME.bgPanel,
    stroke: DG_THEME.accentGold,
    strokeWidth: 1.5,
    radius: 14,
    frame: "dark",
  });
  const tile = kit.tile(32, top + 16, 60, null);
  const name = kit.text(106, top + 15, "", { size: 24, title: true });
  const subline = kit.text(106, top + 46, "", {
    size: 12,
    color: DG_THEME.textSecondary,
  });
  const lines = Array.from({ length: DETAIL_LINES }, () => ({
    icon: kit.icon(42, 0, "star", 16),
    /** Line runs: prefix, rolled value (band colour), suffix. */
    runs: Array.from({ length: 3 }, () =>
      kit.text(52, 0, "", { size: 14, originY: 0.5 }),
    ),
    tag: kit.text(508, 0, "", {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 1,
      originY: 0.5,
    }),
  }));
  const pillSlots = Array.from({ length: DETAIL_PILLS }, () => ({
    bg: kit.box(0, 0, 80, 24, {
      fill: DG_THEME.bgRaised,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 10,
      frame: "plate",
    }),
    icon: kit.icon(0, 0, "star", 14),
    text: kit.text(0, 0, "", { size: 12, bold: true, originY: 0.5 }),
  }));
  const info = kit.text(32, 0, "", {
    size: 13,
    color: DG_THEME.textSecondary,
    wrap: 476,
    lineSpacing: 4,
  });
  const divider = kit.box(32, 0, 476, 1, {
    fill: DG_THEME.borderIron,
    radius: 0,
  });
  // Expanded-info button in the top-right corner of the detail card.
  const infoBox = kit.box(508 - 34, top + 14, 22, 22, {
    fill: DG_THEME.bgSlot,
    stroke: DG_THEME.borderSteel,
    strokeWidth: 1,
    radius: 11,
  });
  const infoGlyph = kit.text(508 - 23, top + 25, "i", {
    size: 12,
    title: true,
    bold: true,
    color: DG_THEME.accentGold,
    originX: 0.5,
    originY: 0.5,
  });
  infoBox.g.setVisible(false);
  infoGlyph.setVisible(false);
  let currentInfo: ItemInfoView | null = null;
  const infoTap = onInfo
    ? kit.tap(508 - 36, top + 12, 26, 26, (event) => {
        event?.stopPropagation?.();
        if (currentInfo) onInfo(currentInfo);
      })
    : null;
  infoTap?.setEnabled(false);
  const cmpTitle = kit
    .text(32, 0, "", {
      size: 12,
      bold: true,
      color: DG_THEME.accentGold,
      originY: 0.5,
    })
    .setLetterSpacing(1.5);
  const against = kit.text(508, 0, "", {
    size: 12,
    originX: 1,
    originY: 0.5,
  });
  const rows = Array.from({ length: DETAIL_ROWS }, () => ({
    label: kit.text(32, 0, "", {
      size: 14,
      color: DG_THEME.textSecondary,
      originY: 0.5,
    }),
    from: kit.text(370, 0, "", {
      size: 14,
      color: DG_THEME.textMuted,
      originX: 1,
      originY: 0.5,
    }),
    to: kit.text(438, 0, "", {
      size: 14,
      bold: true,
      originX: 1,
      originY: 0.5,
    }),
    delta: kit.text(508, 0, "", {
      size: 13,
      bold: true,
      originX: 1,
      originY: 0.5,
    }),
  }));
  const hideAll = () => {
    for (const p of pillSlots) {
      p.bg.g.setVisible(false);
      p.icon?.setVisible(false);
      p.text.setVisible(false);
    }
    for (const l of lines) {
      l.icon?.setVisible(false);
      for (const t of l.runs) t.setVisible(false);
      l.tag.setVisible(false);
    }
    for (const r of rows) {
      for (const t of [r.label, r.from, r.to, r.delta]) t.setVisible(false);
    }
    divider.g.setVisible(false);
    cmpTitle.setVisible(false);
    against.setVisible(false);
    info.setVisible(false);
  };
  return {
    infoTap,
    show: (d, hint) => {
      hideAll();
      currentInfo = d?.infoView ?? null;
      const showInfo = !!currentInfo && !!onInfo;
      infoBox.g.setVisible(showInfo);
      infoGlyph.setVisible(showInfo);
      infoTap?.setEnabled(showInfo);
      tile.setVisible(!!d?.tile);
      if (d?.tile) tile.show(d.tile);
      const textX = d?.tile ? 106 : 32;
      name.setPosition(textX, top + 16);
      subline.setPosition(textX, top + 46);
      if (!d) {
        name.setText("");
        fitText(subline, hint, 476);
        return;
      }
      panel.paint({
        fill: DG_THEME.bgPanel,
        stroke: d.borderColor ?? DG_THEME.accentGold,
        strokeWidth: 1.5,
        radius: 14,
        frame: "dark",
      });
      name.setColor(d.nameColor);
      setTextGlow(name, d.nameColor, !!d.glow);
      fitText(name, d.name, 508 - textX - (showInfo ? 46 : 16));
      fitText(subline, d.subline, 508 - textX - (showInfo ? 46 : 16));
      let y = top + (d.tile ? 68 : 52);
      const limit = bottom - 14;
      const pills = d.pills ?? [];
      if (pills.length) {
        let px = textX;
        let pillRowY = y;
        for (let i = 0; i < Math.min(pills.length, DETAIL_PILLS); i++) {
          const pill = pills[i]!;
          const slot = pillSlots[i]!;
          const labelW = Math.min(132, Math.max(64, pill.text.length * 7 + 36));
          if (px + labelW > 508 && px > textX) {
            px = textX;
            pillRowY += 28;
          }
          if (pillRowY + 14 > limit) break;
          slot.bg.move(px, pillRowY - 12, labelW, 24);
          slot.bg.g.setVisible(true);
          slot.icon?.setPosition(px + 14, pillRowY).setVisible(true);
          kit.setIcon(slot.icon, pill.icon, 14);
          slot.icon?.setTint(hexToInt(DG_ICON_TINT));
          slot.text
            .setPosition(px + 26, pillRowY)
            .setText(pill.text)
            .setColor(DG_THEME.textPrimary)
            .setVisible(true);
          fitText(slot.text, pill.text, labelW - 30);
          px += labelW + 8;
        }
        y = pillRowY + 22;
      } else if (d.tile) {
        y = top + 90;
      } else {
        y = top + 74;
      }
      // The item's own lines win the space; the compare block takes what is left.
      const lineFit = fitDetailLines(d.lines.length, limit - y);
      d.lines.slice(0, lineFit.shown).forEach((line, i) => {
        if (y + 10 > limit) return;
        const l = lines[i]!;
        l.icon?.setPosition(32, y).setVisible(true);
        kit.setIcon(l.icon, line.icon, 16);
        l.icon?.setTint(hexToInt(line.iconColor));
        const right = 52 + (line.tag ? 290 : 380);
        const style = line.tag ? "bold" : "normal";
        const runs = line.segments ?? [{ text: line.text }];
        let px = 52;
        for (let ri = 0; ri < runs.length && ri < l.runs.length; ri++) {
          const seg = runs[ri]!;
          const t = l.runs[ri]!;
          if (px >= right) break;
          t.setPosition(px, y)
            .setColor(
              seg.value
                ? (line.valueColor ?? DG_THEME.textPrimary)
                : DG_THEME.textPrimary,
            )
            .setFontStyle(style)
            .setVisible(true);
          fitText(t, seg.text, right - px);
          px += t.width || 0;
          // A trimmed run ends in "…", so nothing after it can fit either.
          if (t.text !== seg.text) break;
        }
        l.tag.setPosition(508, y).setText(line.tag).setVisible(!!line.tag);
        y += lineFit.pitch;
      });
      // A roll too wide for the box says so instead of dropping lines silently.
      const hidden = d.lines.length - lineFit.shown;
      const notes =
        hidden > 0
          ? [...d.info, `+${hidden} more in the expanded card`]
          : d.info;
      if (notes.length) {
        info
          .setPosition(32, y - 6)
          .setText(notes.join("\n"))
          .setVisible(true);
        y += (info.height || notes.length * 20) + 4;
      }
      if (!d.compareTitle || y + 40 > limit) return;
      y += 4;
      divider.move(32, y, 476, 1);
      divider.g.setVisible(true);
      y += 16;
      cmpTitle
        .setPosition(32, y)
        .setText(d.compareTitle.toUpperCase())
        .setVisible(true);
      against.setPosition(508, y).setColor(d.againstColor).setVisible(true);
      fitText(against, d.against, 260);
      y += 22;
      if (d.rows.length === 0) {
        const r = rows[0]!;
        r.label.setPosition(32, y).setText("No stat change").setVisible(true);
        return;
      }
      // Keep the last row (gold after) when the list is trimmed.
      const fit = Math.max(
        1,
        Math.min(DETAIL_ROWS, Math.floor((limit - y + 12) / 20)),
      );
      const shown =
        d.rows.length > fit
          ? [...d.rows.slice(0, fit - 1), d.rows[d.rows.length - 1]!]
          : d.rows;
      shown.forEach((row, i) => {
        const r = rows[i]!;
        const color = row.better
          ? DG_THEME.statePositive
          : DG_THEME.stateNegative;
        r.label.setPosition(32, y).setText(row.label).setVisible(true);
        r.from.setPosition(372, y).setText(`${row.from} →`).setVisible(true);
        r.to
          .setPosition(440, y)
          .setText(row.to)
          .setColor(color)
          .setVisible(true);
        r.delta
          .setPosition(508, y)
          .setText(row.delta)
          .setColor(color)
          .setVisible(true);
        y += 22;
      });
    },
  };
}

export type ActionBar = {
  buttons: Button[];
  /** Current action id per button (null = hidden). */
  ids: (ActionView["id"] | null)[];
  show(actions: ActionView[]): void;
};

/** Bottom bar with up to two buttons; one action spans the full width. */
export function createActionBar(
  kit: DgKit,
  y: number,
  h: number,
  onAction: (id: ActionView["id"]) => void,
): ActionBar {
  const bar: ActionBar = {
    buttons: [],
    ids: [null, null],
    show: (actions) => {
      bar.buttons.forEach((b, i) => {
        const a = actions[i];
        bar.ids[i] = a?.id ?? null;
        if (!a) {
          b.set({ visible: false });
          return;
        }
        const single = actions.length === 1;
        b.set({
          visible: true,
          label: a.label,
          style: a.style,
          icon: a.icon,
          enabled: a.enabled,
          x: single ? 16 : 16 + i * 258,
          w: single ? 508 : 250,
        });
      });
    },
  };
  for (let i = 0; i < 2; i++) {
    bar.buttons.push(
      kit.button(16 + i * 258, y, 250, h, "", "neutral", null, () => {
        const id = bar.ids[i];
        if (id) onAction(id);
      }),
    );
  }
  return bar;
}
