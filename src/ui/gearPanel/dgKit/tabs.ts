/**
 * The kit's segmented tab control: the belt, one face per tab, and the group
 * placement of a tab's mark, name and count.
 */
import type Phaser from "phaser";
import type { UiIconName } from "../../icons/uiIcons";
import { DG_THEME, hexToInt } from "../../theme/dgTheme";
import type { ShopSkin } from "../../theme/shopTheme";
import type { CardLabel } from "../cardLabelAtlas";
import type { Box, KitPaint, Tap } from "./kitTypes";

/** Tab contents: a 12px mark, 7px to the name, 6px before the count. */
const TAB_ICON = 12;
const TAB_GAP = 7;
const TAB_COUNT_GAP = 6;

/** One tab of the segmented control: its plate, mark, name and count. */
type TabPart = {
  x: number;
  box: Box;
  icon: Phaser.GameObjects.Image | null;
  label: CardLabel;
  count: CardLabel;
  tap: Tap;
};

/**
 * A tab's face: the chosen one on the lighter plate with the mockup's 3px brass
 * underline, the others on the belt itself. A material also gives each tab its
 * own 1px rule, so it reads as a plate set into the belt, not a patch of it.
 */
function paintTabFace(
  skin: ShopSkin | undefined,
  tab: Pick<TabPart, "x" | "box">,
  on: boolean,
  w: number,
): void {
  const face = on
    ? { fill: skin ? skin.tabOn : DG_THEME.accentGoldBright }
    : { fill: skin ? skin.belt : DG_THEME.bgSlot };
  tab.box.paint({
    ...face,
    fillAlpha: skin ? 1 : on ? 0.1 : 0,
    radius: 0,
    ...(skin ? { stroke: skin.tabEdge, strokeWidth: 1 } : {}),
  });
  if (!on) return;
  tab.box.g.fillStyle(
    hexToInt(skin ? skin.accent : DG_THEME.accentGoldBright),
    1,
  );
  tab.box.g.fillRect(tab.x + 1, tab.box.y + tab.box.h - 4, w - 2, 3);
}

/**
 * Centre a tab's mark, name and count as one group on the tab's own midline.
 * Run after the texts change: the group is measured from what it shows.
 */
function placeTabContents(tab: TabPart, w: number): void {
  const lw = tab.label.width();
  const cw = tab.count.width();
  const total = TAB_ICON + TAB_GAP + lw + (cw ? TAB_COUNT_GAP + cw : 0);
  const left = tab.x + w / 2 - total / 2;
  const mid = tab.box.y + tab.box.h / 2;
  tab.icon?.setPosition(left + TAB_ICON / 2, mid);
  tab.label.setPosition(left + TAB_ICON + TAB_GAP, mid);
  tab.count.setPosition(left + TAB_ICON + TAB_GAP + lw + TAB_COUNT_GAP, mid);
}

/** One tab of the segmented control: face, underline, label and count inks. */
function paintTab(
  skin: ShopSkin | undefined,
  tab: TabPart,
  on: boolean,
  w: number,
  count: string,
): void {
  paintTabFace(skin, tab, on, w);
  const ink = skin?.tabInk ?? DG_THEME.textSecondary;
  tab.label.setColor(on ? (skin?.tabOnInk ?? DG_THEME.accentGoldBright) : ink);
  // The count pill inverts with the tab: brass on the active face.
  tab.count.setColor(on && skin ? skin.tabCount : ink);
  tab.icon?.setAlpha(on ? 1 : 0.55);
  tab.count.setText(count);
  placeTabContents(tab, w);
}

/**
 * Two-tab segmented control (y 110–150): caps, count pill, underrule. The
 * shared DG panels set the 9 px macrotabs; the shop screens pass a larger
 * face to sit beside their bigger slips, and the count follows a pixel under.
 */
export function createTabs(
  kit: KitPaint,
  defs: { label: string; icon: UiIconName; onTap: () => void }[],
  facePx = 9,
): {
  set(active: number, counts: string[]): void;
  taps: Tap[];
} {
  const countPx = facePx - 1;
  const skin = kit.skin;
  kit.box(
    16,
    110,
    508,
    40,
    skin
      ? {
          fill: skin.belt,
          stroke: skin.plateEdge,
          strokeWidth: 2,
          radius: 0,
          rim: skin.beltRim,
        }
      : {
          fill: DG_THEME.bgSlot,
          stroke: DG_THEME.borderIron,
          strokeWidth: 1,
          radius: 12,
          frame: "btn",
        },
  );
  const w = (508 - 8 - 4 * (defs.length - 1)) / defs.length;
  const y = 114;
  const h = 32;
  const parts = defs.map((d, i) => {
    const x = 20 + i * (w + 4);
    const box = kit.box(x, y, w, h, {
      fill: skin?.belt ?? DG_THEME.bgSlot,
      radius: skin ? 0 : 9,
    });
    // The tab face's tooth, over the fill and under its own contents.
    if (skin) kit.grain(x, y, w, h);
    const icon = kit.icon(x, y + h / 2, d.icon, TAB_ICON);
    const label = kit.label(x, y + h / 2, d.label.toUpperCase(), {
      size: facePx,
      title: true,
      originY: 0.5,
      ...(skin ? { color: skin.tabInk } : {}),
    });
    const count = kit.label(x, y + h / 2, "", {
      size: countPx,
      color: skin?.tabInk ?? DG_THEME.textSecondary,
      originY: 0.5,
    });
    const tap = kit.tap(x, y, w, h, d.onTap);
    const part = { x, box, icon, label, count, tap };
    // Laid out once here with the count still empty, then on every `set`.
    placeTabContents(part, w);
    return part;
  });
  return {
    taps: parts.map((p) => p.tap),
    set: (active, counts) => {
      parts.forEach((p, i) => {
        paintTab(skin, p, i === active, w, counts[i] ?? "");
      });
    },
  };
}
