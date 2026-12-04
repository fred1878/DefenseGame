import {
  interactiveObjectScreenRect,
  type createTouchButton,
} from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "../panels/panelE2E";
import type { PoolChip, SlotView } from "./SpellBarSortPanelBuild";
import type { PageTabView } from "./SpellBarSortPageTabs";

export type SpellSortSlotHitRect = {
  index: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Slot / page tab / pool / Clear all centers in game coords, keyed by test id. */
export function spellBarSortE2eTapTargets(
  slotViews: readonly SlotView[],
  poolChips: readonly PoolChip[],
  pageTabs: readonly PageTabView[],
  clearAllBtn: ReturnType<typeof createTouchButton> | null,
  doneBtn: ReturnType<typeof createTouchButton> | null = null,
): E2eTapTargets {
  const out: E2eTapTargets = {};
  for (let i = 0; i < slotViews.length; i++) {
    addButtonTapTarget(out, `spell-sort-slot-${i}`, slotViews[i]!.frame);
  }
  for (const tab of pageTabs) {
    addButtonTapTarget(out, `spell-sort-page-${tab.index}`, tab.frame);
  }
  for (const chip of poolChips) {
    if (!chip.poolSelectable) continue;
    addButtonTapTarget(out, `spell-sort-pool-${chip.spellId}`, chip.frame);
  }
  addButtonTapTarget(out, "spell-sort-clear-all", clearAllBtn?.container);
  addButtonTapTarget(out, "spell-sort-done", doneBtn?.container);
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
