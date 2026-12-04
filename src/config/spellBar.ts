import { scaleUiX, scaleUiY } from "./uiScale";

export const SPELL_BAR = {
  slotCount: 8,
  columnCount: 4,
  rowCount: 2,
  /** Gothic frame art is 64×64; size fits four columns before MEL on 540-wide. */
  slotSizePx: scaleUiX(34),
  slotGapPx: scaleUiX(2),
  rowGapPx: scaleUiY(3),
  tapPaddingPx: scaleUiX(3),
  /** Inset inside Gothic frame before icon edge (fraction of slot size). */
  iconInsetFrac: 0.07,
  cooldownRingWidthPx: scaleUiX(3),
  autoCastBorderWidthPx: scaleUiX(2),
  autoCastBorderColor: 0xfacc15,
  longPressMs: 520,
  fontSize: `${scaleUiX(11)}px`,
} as const;

const HUD_SPELL_BAR_2X_SCALE = 2;
const TOWN_SORT_BAR_SCALE = HUD_SPELL_BAR_2X_SCALE;

/**
 * Town spell-sort overlay chrome (legacy 844-tall design units — apply scaleUiY / scaleUiX).
 * Bar grid top is below the wrapped hint so 2× slots do not cover instruction copy.
 */
export const TOWN_SPELL_SORT_PANEL = {
  titleY: 45,
  /** Loadout page tabs under the title, close to the bar plate. */
  pageTabsY: 87,
  pageTabHeightPx: 42,
  /** Clears the page sheet's desk strip and torn edge, like the chips. */
  pageTabSideMarginPx: 15,
  pageTabGapPx: 5,
  barGridTopY: 182,
  /** Selected-slot card below the bar plate. */
  cardTopGapY: 12,
  /**
   * Floor for the selected slot's card band. The band itself is the height the
   * pool's rows leave free, so no card can be tall enough to move the chips or
   * the pool out from under the finger tapping them.
   */
  cardBandMinHeightPx: 120,
  /**
   * Reserved card band to the top edge of the school chips. Chips are drawn
   * centred, so the panel adds half their height.
   */
  cardToChipsGapY: 12,
  /** Chips to the "Known spells" line, and that line to the pool grid. */
  chipToPoolHeaderGapY: 20,
  poolHeaderToGridGapY: 14,
  doneBelowPoolGapY: 16,
  /** Side-by-side footer: Clear all + Done. */
  footerButtonWidthPx: 140,
  footerButtonGapPx: 12,
} as const;

/** Defense night HUD: 2× slot/tap metrics, 4×2 grid beside vertical AUTO/MEL/ATK on 540-wide. */
export const DEFENSE_SPELL_BAR = {
  columnCount: SPELL_BAR.columnCount,
  rowCount: SPELL_BAR.rowCount,
  slotCount: SPELL_BAR.slotCount,
  slotSizePx: SPELL_BAR.slotSizePx * HUD_SPELL_BAR_2X_SCALE,
  /** Column gap stays 1× so four 2× slots fit before the combat column on 540-wide. */
  slotGapPx: SPELL_BAR.slotGapPx,
  rowGapPx: SPELL_BAR.rowGapPx,
  tapPaddingPx: SPELL_BAR.tapPaddingPx * HUD_SPELL_BAR_2X_SCALE,
  iconInsetFrac: SPELL_BAR.iconInsetFrac,
  cooldownRingWidthPx: SPELL_BAR.cooldownRingWidthPx * HUD_SPELL_BAR_2X_SCALE,
  autoCastBorderWidthPx:
    SPELL_BAR.autoCastBorderWidthPx * HUD_SPELL_BAR_2X_SCALE,
  autoCastBorderColor: SPELL_BAR.autoCastBorderColor,
  longPressMs: SPELL_BAR.longPressMs,
  fontSize: `${scaleUiX(11 * HUD_SPELL_BAR_2X_SCALE)}px`,
} as const;

/** Town spell-sort overlay: 2× defense bar slots (icons + hit targets). */
export const TOWN_SPELL_SORT_BAR = {
  columnCount: SPELL_BAR.columnCount,
  rowCount: SPELL_BAR.rowCount,
  slotSizePx: SPELL_BAR.slotSizePx * TOWN_SORT_BAR_SCALE,
  slotGapPx: SPELL_BAR.slotGapPx * TOWN_SORT_BAR_SCALE,
  rowGapPx: SPELL_BAR.rowGapPx * TOWN_SORT_BAR_SCALE,
  autoCastBorderWidthPx: SPELL_BAR.autoCastBorderWidthPx * TOWN_SORT_BAR_SCALE,
  autoCastBorderColor: SPELL_BAR.autoCastBorderColor,
  longPressMs: SPELL_BAR.longPressMs,
  iconInsetFrac: SPELL_BAR.iconInsetFrac,
} as const;

/** On-screen spell icon size in the defense night HUD (2× base bar). */
export function defenseSpellBarIconDisplayPx(): number {
  const pad = Math.round(
    DEFENSE_SPELL_BAR.slotSizePx * DEFENSE_SPELL_BAR.iconInsetFrac,
  );
  return DEFENSE_SPELL_BAR.slotSizePx - pad;
}

/** On-screen spell icon size in the town sort overlay (2× defense). */
export function townSpellBarIconDisplayPx(): number {
  const pad = Math.round(
    TOWN_SPELL_SORT_BAR.slotSizePx * TOWN_SPELL_SORT_BAR.iconInsetFrac,
  );
  return TOWN_SPELL_SORT_BAR.slotSizePx - pad;
}

export type CastBarPhase = "windup" | "channeling";

export const CAST_BAR = {
  width: scaleUiX(48),
  height: scaleUiY(6),
  offsetY: scaleUiY(26),
  fillAlpha: 0.95,
  bgColor: 0x27272a,
  bgAlpha: 0.82,
  windup: {
    fillColor: 0xfbbf24,
    borderColor: 0xfde68a,
  },
  channeling: {
    fillColor: 0x38bdf8,
    borderColor: 0x7dd3fc,
  },
} as const;
