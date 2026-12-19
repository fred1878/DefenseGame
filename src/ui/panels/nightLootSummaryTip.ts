/** The compare tooltip of `NightLootSummaryPanel`: stat rows and buttons. */
import { GAME } from "../../config";
import type { EquipSlot } from "../../gear/gearTypes";
import {
  CMP_SLOT_GAP_X,
  CMP_SLOT_H,
  CMP_SLOT_W,
} from "../gearPanel/detailCardPlan";
import type {
  CompareSlotOption,
  CompareView,
} from "../gearPanel/gearPanelView";
import {
  type DgKit,
  fitText,
  setTextGlow,
  type Tap,
  type TapEvent,
} from "../gearPanel/dgPanelKit";
import type { NightDropRow } from "../gearPanel/nightDropView";
import { DG_THEME } from "../theme/dgTheme";
import type { DropRowView } from "./nightLootSummaryDraw";

/** What the tooltip's own taps report back to the panel. */
type CompareTipHooks = {
  /** Close the tooltip (a tap outside it, or its own dismiss button). */
  onClose(): void;
  /** Equip this drop from the tooltip's own Equip button. */
  onEquip(): void;
  /** Compare against the other ring / trinket slot. */
  onCompareSlot(slot: EquipSlot): void;
};

export type CompareTipResult = {
  buttons: { id: string; tap: Tap }[];
  /** The card's screen rectangle, so the panel knows what it covers. */
  box: { x: number; y: number; w: number; h: number };
};

/**
 * Draw the compare tooltip on `kit`'s layer, over `view`'s row. A pinned
 * tooltip takes the taps itself: a full-screen backdrop closes it, and its own
 * card body swallows a tap so nothing reaches the row buttons underneath.
 * Returns the pinned tooltip's buttons (none while hovering) and its box.
 */
export function paintCompareTip(
  kit: DgKit,
  opts: {
    view: DropRowView;
    row: NightDropRow;
    cmp: CompareView;
    pinned: boolean;
  },
  hooks: CompareTipHooks,
): CompareTipResult {
  const { view, row, cmp, pinned } = opts;
  const buttons: { id: string; tap: Tap }[] = [];
  if (pinned) {
    kit.tap(0, 0, GAME.width, GAME.height, (event?: TapEvent) => {
      event?.stopPropagation?.();
      hooks.onClose();
    });
  }
  const shown = cmp.rows.slice(0, 10);
  const slots = cmp.slots ?? [];
  const slotRow = slots.length > 0 ? 34 : 0;
  const w = 508;
  const x = 16;
  // Pinning adds the action buttons (70 px). Decide the side with that full
  // height even for a hover preview: a preview that fits below must not flip
  // above the row when the tap pins the taller panel.
  const bodyH = 124 + slotRow + Math.max(1, shown.length) * 24;
  const pinnedH = bodyH + 70;
  const h = pinned ? pinnedH : bodyH;
  const below = view.box.y + view.box.h + 8;
  const top =
    below + pinnedH <= GAME.height - 8
      ? below
      : Math.max(8, view.box.y - 8 - h);
  kit.box(x, top, w, h, {
    fill: DG_THEME.bgPanel,
    stroke: DG_THEME.accentGold,
    strokeWidth: 2,
    radius: 10,
    frame: "ornate",
  });
  // Swallow taps on the card body (and keep them off the row buttons under
  // it) so only outside taps close it.
  if (pinned) {
    kit.tap(x, top, w, h, (event?: TapEvent) => {
      event?.stopPropagation?.();
    });
  }
  const lx = x + 120;
  const rx = x + w - 120;
  kit.label(lx, top + 22, cmp.title.toUpperCase(), {
    size: 10,
    bold: true,
    color: DG_THEME.accentGold,
    originX: 0.5,
    letterSpacing: 1,
  });
  kit.label(rx, top + 22, row.equipped ? "WORN NOW" : "NEW DROP", {
    size: 10,
    bold: true,
    color: DG_THEME.accentGold,
    originX: 0.5,
    letterSpacing: 1,
  });
  const against = kit.label(lx, top + 42, cmp.against, {
    size: 14,
    title: true,
    color: cmp.againstColor,
    originX: 0.5,
  });
  against.fit(cmp.against, 200);
  const mine = kit.text(rx, top + 42, row.name, {
    size: 14,
    title: true,
    color: row.color,
    originX: 0.5,
  });
  setTextGlow(mine, row.color, row.glow);
  fitText(mine, row.name, 200);
  kit.label(x + w / 2, top + 44, "vs", {
    size: 12,
    color: DG_THEME.textMuted,
    originX: 0.5,
  });
  if (slots.length > 0) {
    paintSlotChips({
      kit,
      slots,
      x,
      y: top + 68,
      w,
      pinned,
      onCompareSlot: hooks.onCompareSlot,
      buttons,
    });
  }
  let y = top + 76 + slotRow;
  const col = {
    label: x + 24,
    now: x + 300,
    next: x + 380,
    change: x + w - 24,
  };
  for (const [text, cx, ox] of [
    ["STAT", col.label, 0],
    ["NOW", col.now, 1],
    ["NEW", col.next, 1],
    ["CHANGE", col.change, 1],
  ] as const) {
    kit.label(cx, y, text, {
      size: 10,
      bold: true,
      color: DG_THEME.accentGold,
      originX: ox,
    });
  }
  y += 22;
  if (shown.length === 0) y += 24;
  for (const r of shown) {
    const c = r.better ? DG_THEME.statePositive : DG_THEME.stateNegative;
    kit.label(col.label, y, r.label, {
      size: 13,
      color: DG_THEME.textPrimary,
    });
    kit.label(col.now, y, r.from, {
      size: 13,
      color: DG_THEME.textSecondary,
      originX: 1,
    });
    kit.label(col.next, y, r.to, { size: 13, color: c, originX: 1 });
    kit.label(col.change, y, r.delta, { size: 13, color: c, originX: 1 });
    y += 24;
  }
  const box = { x, y: top, w, h };
  if (!pinned) return { buttons, box };
  const by = top + h - 62;
  const bw = (w - 48 - 12) / 2;
  if (row.equipped) {
    const close = kit.button(
      x + 24,
      by,
      w - 48,
      44,
      "Close",
      "neutral",
      null,
      hooks.onClose,
      { size: 16 },
    );
    buttons.push({ id: "defense-drop-tip-dismiss", tap: close.tap });
  } else {
    const keep = kit.button(
      x + 24,
      by,
      bw,
      44,
      "Keep current",
      "neutral",
      null,
      hooks.onClose,
      { size: 16 },
    );
    buttons.push({ id: "defense-drop-tip-dismiss", tap: keep.tap });
    const equip = kit.button(
      x + 36 + bw,
      by,
      bw,
      44,
      "Equip",
      "equip",
      null,
      hooks.onEquip,
      { size: 16 },
    );
    buttons.push({ id: "defense-drop-tip-equip", tap: equip.tap });
  }
  return { buttons, box };
}

/** One chip per fitting ring / trinket slot; the pinned tip lets a tap switch. */
function paintSlotChips(opts: {
  kit: DgKit;
  slots: readonly CompareSlotOption[];
  x: number;
  y: number;
  w: number;
  pinned: boolean;
  onCompareSlot: (slot: EquipSlot) => void;
  buttons: { id: string; tap: Tap }[];
}): void {
  const { kit, slots, x, y, w, pinned, onCompareSlot, buttons } = opts;
  const total = slots.length * CMP_SLOT_W + (slots.length - 1) * CMP_SLOT_GAP_X;
  let sx = x + (w - total) / 2;
  for (const option of slots) {
    kit.box(sx, y, CMP_SLOT_W, CMP_SLOT_H, {
      fill: option.selected ? DG_THEME.bgSelected : DG_THEME.bgSlot,
      stroke: option.selected ? DG_THEME.accentGold : DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 4,
    });
    const text = option.label.toUpperCase();
    kit
      .label(sx + CMP_SLOT_W / 2, y + CMP_SLOT_H / 2, text, {
        size: 11,
        bold: true,
        color: option.selected
          ? DG_THEME.accentGoldBright
          : DG_THEME.textSecondary,
        originX: 0.5,
        originY: 0.5,
      })
      .fit(text, CMP_SLOT_W - 8);
    if (pinned) {
      const slot = option.slot;
      const tap = kit.tap(sx, y, CMP_SLOT_W, CMP_SLOT_H, (event?: TapEvent) => {
        event?.stopPropagation?.();
        onCompareSlot(slot);
      });
      buttons.push({ id: `defense-drop-tip-slot-${slot}`, tap });
    }
    sx += CMP_SLOT_W + CMP_SLOT_GAP_X;
  }
}
