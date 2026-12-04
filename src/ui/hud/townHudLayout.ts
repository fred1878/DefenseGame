import type Phaser from "phaser";
import { scaleUiY } from "../../config/uiScale";
import type { SafeInsets } from "../layout/screenLayoutCore";

/**
 * Town HUD layout (540-wide logical px): the gothic top bar holds the status
 * lines, the fullscreen icon, the gold purse and the night sigil, all inside the
 * bar's framed box; the bottom bar holds the town level, the growth bar and the
 * Debug / Talents / Gear buttons.
 */

/** Gothic top bar height; its framed box spans y 20–129 at this height. */
export const TOWN_TOP_BAR_H = 164;
/**
 * Gothic bottom bar height; its bottom edge rides above the safe-area inset. The
 * art is a 222 px nineslice drawn at this height (34 px top cap, 16 px bottom
 * cap). The inner silver rail of the button well sits 18 px above the bar's
 * bottom edge (y 1182 on a 1200 px canvas at rest).
 */
export const TOWN_BOTTOM_BAR_H = 148;
/**
 * Ornamental crowning of the town bottom bar's top cap: panel contents start
 * below it, not under the frame's outer edge.
 */
export const TOWN_BOTTOM_BAR_TOP_CAP = 34;
/** Inner padding from the top bar frame's right edge (x 515) to the purse. */
const HEADER_RIGHT_X = 505;
const TOWN_TITLE_Y = 44;
/** Left inset of the header's text column (the bar's inner frame edge). */
const TOWN_STATUS_X = 34;
/** Top of the status lines: the two-line block sits on the top row. */
const TOWN_STATUS_TOP_Y = 24;

/** Gold purse in the title row (right edge at x 505). */
export const TOWN_PURSE = { width: 110, height: 32 } as const;
/** Square iron icon button in the title row (fullscreen). */
export const TOWN_HEADER_ICON = 32;
const HEADER_ICON_GAP = 8;

/**
 * Night counter centred on the bar's framed box (x 23–515): the NIGHT label over
 * the night number on the left, a hairline rule, then the moon on the right. The
 * label column is measured (`townNightCounterLeft`), so the pair stays centred
 * when the pixel face replaces the fallback.
 */
export const TOWN_NIGHT_COUNTER = {
  /** Centre of the bar's framed box (x 23–515). */
  centerX: 269,
  labelSize: 13,
  numSize: 34,
  moonSize: 28,
  /** Label column to the rule, and rule to the moon. */
  gap: 6,
  ruleWidth: 1,
  labelY: 63,
  numY: 80,
  ruleY: 78,
  ruleH: 30,
  moonY: 79,
} as const;

/** Left edge for a measured label width: column, rule, moon — wrapped on centre. */
export function townNightCounterLeft(labelWidth: number): number {
  const C = TOWN_NIGHT_COUNTER;
  const width = labelWidth + C.gap + C.ruleWidth + C.gap + C.moonSize;
  return Math.round(C.centerX - width / 2);
}

/** Bottom-bar menu buttons: gold slot + label plate (Talents, Gear), iron Debug cog. */
export const TOWN_MENU_BUTTON = {
  /** Menu-button box; the art fills it, so its bottom edge is the row baseline. */
  height: 48,
  slot: 48,
  gearWidth: 116,
  talentsWidth: 136,
  gap: 12,
  // 4 px before the well's inner vertical trim (x 516–517); visual plate ends 1 px inside the hit box.
  rightInset: 28,
  debugSize: 40,
  // 4 px after the well's inner vertical trim (x 21–22).
  debugLeftInset: 27,
} as const;

/** Header top row centre Y (gold purse, fullscreen icon). */
export function townTitleY(): number {
  return TOWN_TITLE_Y;
}

/** Top of the status lines (origin 0, 0), in the header's left column. */
export function townStatusTextTopY(): number {
  return TOWN_STATUS_TOP_Y;
}

/** Status lines start at the header's left edge. */
export function townStatusTextX(): number {
  return TOWN_STATUS_X;
}

/**
 * Status word-wrap width: from the left column to just short of the fullscreen
 * icon on the top row.
 */
export function townStatusWrapWidth(): number {
  return (
    townFullscreenButtonPosition().x - TOWN_HEADER_ICON / 2 - 12 - TOWN_STATUS_X
  );
}

/** Gold purse top-left (title row, right-aligned to the header padding). */
export function townPursePosition(): { x: number; y: number } {
  return {
    x: HEADER_RIGHT_X - TOWN_PURSE.width,
    y: TOWN_TITLE_Y - TOWN_PURSE.height / 2,
  };
}

/** Fullscreen icon centre: title row, just left of the gold purse. */
export function townFullscreenButtonPosition(): { x: number; y: number } {
  return {
    x: townPursePosition().x - HEADER_ICON_GAP - TOWN_HEADER_ICON / 2,
    y: TOWN_TITLE_Y,
  };
}

/**
 * Bottom safe-area inset (home indicator) in canvas px: `readSafeInsets` reports
 * CSS px, and the town bar is laid out on the 540-wide canvas grid, so convert
 * with `scaleUiY`. The bar and its contents then move up as one unit instead of
 * the buttons lifting out of the bar.
 */
export function townBottomInset(safe: SafeInsets): number {
  return Math.max(0, scaleUiY(safe.bottom));
}

/** Top edge of the gothic bottom bar: its 148 px art rides above the safe-area inset. */
export function townBottomBarTop(
  sceneHeight: number,
  safe: SafeInsets,
): number {
  return sceneHeight - townBottomInset(safe) - TOWN_BOTTOM_BAR_H;
}

/**
 * Clearance a town name plate keeps above the bottom bar. At rest the lowest
 * plot (Gravewright's Yard, plate anchor y 1004) ends exactly this far above
 * the bar, so the limit below leaves the default layout untouched.
 */
const TOWN_PLATE_BAR_GAP = 4;

/**
 * Lowest y a town name plate (and its tap box) may reach: the top edge of the
 * bottom bar less its clearance. Without it a home-indicator inset lifts the
 * bar over the Yard's plate, which then draws and taps under the bar.
 */
export function townPlateBottomLimit(
  sceneHeight: number,
  safe: SafeInsets,
): number {
  return townBottomBarTop(sceneHeight, safe) - TOWN_PLATE_BAR_GAP;
}

/**
 * The bottom row's one anchor: the bottom edge of the Debug / Talents / Gear art,
 * 22 px above the bar's bottom edge (16 px art cap, 2 px silver rail, 4 px of
 * air). Nothing else feeds the row's Y: each button hangs off this baseline by
 * its own height, so a taller box grows upward instead of lifting the row, and
 * only a change to the bar art's well moves this number.
 */
const TOWN_MENU_ROW_BASELINE_ABOVE_BOTTOM = 22;

/** Bottom edge of the bottom row's button art (the row's single vertical input). */
export function townMenuRowBaseline(
  sceneHeight: number,
  safe: SafeInsets,
): number {
  return (
    sceneHeight - townBottomInset(safe) - TOWN_MENU_ROW_BASELINE_ABOVE_BOTTOM
  );
}

/** Centre of a button whose art bottom rests on the row baseline. */
function rowCenterY(
  sceneHeight: number,
  safe: SafeInsets,
  boxHeight: number,
): number {
  return townMenuRowBaseline(sceneHeight, safe) - boxHeight / 2;
}

/**
 * Horizontal content column of the bottom bar: the art's dark panel interior,
 * inside the silver side trim (x 21–22 / 514–517 on a 540 px bar). The town
 * level line and the growth bar share the menu row's insets, so the text starts
 * over the Debug cog and the bar ends over the Gear plate instead of running
 * across the frame's side ornaments.
 */
export function townBottomContentLeft(safe: SafeInsets): number {
  return safe.left + TOWN_MENU_BUTTON.debugLeftInset;
}

/** Right edge of that column, where the growth bar ends under the Gear plate. */
export function townBottomContentRight(
  sceneWidth: number,
  safe: SafeInsets,
): number {
  return sceneWidth - safe.right - TOWN_MENU_BUTTON.rightInset;
}

/**
 * Town level line centre: half the 27 px box an 18 px line draws puts its top
 * 1.5 px inside the bar's cap, so the text no longer runs over the ornament.
 */
export function townLevelRowY(sceneHeight: number, safe: SafeInsets): number {
  return townBottomBarTop(sceneHeight, safe) + TOWN_BOTTOM_BAR_TOP_CAP + 15;
}

/** Growth bar top: under that text box, leaving 2 px to the menu buttons. */
export function townGrowthBarY(sceneHeight: number, safe: SafeInsets): number {
  return townLevelRowY(sceneHeight, safe) + 15;
}

/**
 * Town: bottom-left Debug cog centre. The cog is 40 px; Talents / Gear are 48 px.
 * Share the menu row's bottom edge so the three buttons sit on one baseline.
 */
export function debugButtonPosition(
  scene: Phaser.Scene,
  safe: SafeInsets,
): { x: number; y: number } {
  return {
    x: townBottomContentLeft(safe) + TOWN_MENU_BUTTON.debugSize / 2,
    y: rowCenterY(scene.scale.height, safe, TOWN_MENU_BUTTON.debugSize),
  };
}

/** Town: bottom-right Gear button centre (slot + label plate). */
export function townGearButtonPosition(
  scene: Phaser.Scene,
  safe: SafeInsets,
): { x: number; y: number } {
  return {
    x:
      townBottomContentRight(scene.scale.width, safe) -
      TOWN_MENU_BUTTON.gearWidth / 2,
    y: rowCenterY(scene.scale.height, safe, TOWN_MENU_BUTTON.height),
  };
}

/** Talents button centre: just left of the Gear button. */
export function townTalentsButtonPosition(
  scene: Phaser.Scene,
  safe: SafeInsets,
): { x: number; y: number } {
  const gear = townGearButtonPosition(scene, safe);
  const gearLeft = gear.x - TOWN_MENU_BUTTON.gearWidth / 2;
  return {
    x: gearLeft - TOWN_MENU_BUTTON.gap - TOWN_MENU_BUTTON.talentsWidth / 2,
    y: rowCenterY(scene.scale.height, safe, TOWN_MENU_BUTTON.height),
  };
}
