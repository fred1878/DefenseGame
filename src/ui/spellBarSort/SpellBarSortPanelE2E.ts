import {
  interactiveObjectScreenRect,
  type createTouchButton,
} from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "../panels/panelE2E";
import type { PoolChip, SlotView } from "./SpellBarSortPanelBuild";

export type SpellSortSlotHitRect = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Slot / pool / Clear all centers in game coords (540×1200), keyed by test id. */
export function spellBarSortE2eTapTargets(
  slotViews: readonly SlotView[],
  poolChips: readonly PoolChip[],
  clearAllBtn: ReturnType<typeof createTouchButton> | null,
): E2eTapTargets {
  const out: E2eTapTargets = {};
  for (let i = 0; i < slotViews.length; i++) {
    addButtonTapTarget(out, `spell-sort-slot-${i}`, slotViews[i]!.frame);
  }
  for (const chip of poolChips) {
    if (!chip.poolSelectable) continue;
    addButtonTapTarget(out, `spell-sort-pool-${chip.spellId}`, chip.frame);
  }
  addButtonTapTarget(out, "spell-sort-clear-all", clearAllBtn?.container);
  return out;
}

export function spellBarSortE2eSlotHitRects(
  slotViews: readonly SlotView[],
): SpellSortSlotHitRect[] {
  const rects: SpellSortSlotHitRect[] = [];
  for (let i = 0; i < slotViews.length; i++) {
    const r = interactiveObjectScreenRect(slotViews[i]!.frame);
    if (!r) continue;
    rects.push({ index: i, ...r });
  }
  return rects;
}
