/**
 * The foot the gear overlays share, in 540×1200 canvas pixels: where the detail
 * card ends, where the Equip / Sell bar sits and where the footnote below it
 * goes. The inventory and the shop stack these three the same way, so one set
 * of numbers keeps them from drifting apart.
 */
export const ACTION_BAND = {
  /** Bottom of the detail card: the bar starts just under it. */
  detailBottom: 1124,
  /** Top of the action bar. */
  actionY: 1136,
  /** Bar height: the bar's foot is 1184, inside the canvas. */
  actionH: 48,
  /** Centre of the footnote under the bar: 6 px of air under its foot. */
  footnoteY: 1192,
} as const;
