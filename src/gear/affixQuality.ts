/**
 * Random-affix roll quality: where a rolled value sits inside its tier range,
 * the colour band shown next to item stats, and the top-5% rounding applied
 * when the value is generated.
 *
 * Bands mirror the item rarity colours: the bottom 20% of the tier is common
 * grey, then magic blue (20–40), rare yellow (40–60), epic purple (60–80) and
 * legendary orange (80–100). The top 5% is still the "perfect" band for
 * rounding; an item full of perfect rolls glows in its own rarity colour,
 * which the UI passes in from the item's rarity.
 */

export type AffixRollBand = "common" | "magic" | "rare" | "epic" | "legendary";

/** Colour of each band: the item rarity ramp, common grey to legendary orange. */
export const AFFIX_ROLL_COLORS: Record<AffixRollBand, string> = {
  common: "#D4D4D8",
  magic: "#60A5FA",
  rare: "#FACC15",
  epic: "#C084FC",
  legendary: "#FB923C",
};

/** Upper percentile bound of each band (checked in order). */
const BAND_BOUNDS: readonly { band: AffixRollBand; belowPct: number }[] = [
  { band: "common", belowPct: 20 },
  { band: "magic", belowPct: 40 },
  { band: "rare", belowPct: 60 },
  { band: "epic", belowPct: 80 },
  { band: "legendary", belowPct: 100 },
];

/** Rolls at or above this percentile count as the perfect top 5% band. */
export const PERFECT_ROLL_PCT = 95;

/** Rolled value as a 0–100 percentile inside `[min, max]`, clamped. */
export function affixRollPercent(
  value: number,
  min: number,
  max: number,
): number {
  if (!(max > min)) return 100;
  const pct = ((value - min) / (max - min)) * 100;
  return Math.max(0, Math.min(100, pct));
}

/** Band of a rolled value: common (bottom 20%) … legendary (top 20%). */
export function affixRollBand(
  value: number,
  min: number,
  max: number,
): AffixRollBand {
  const pct = affixRollPercent(value, min, max);
  for (const row of BAND_BOUNDS) {
    if (pct < row.belowPct) return row.band;
  }
  return "legendary";
}

/** True for the top 5% (perfect) rolls that round up and drive the glow. */
export function isPerfectAffixRoll(
  value: number,
  min: number,
  max: number,
): boolean {
  return affixRollPercent(value, min, max) >= PERFECT_ROLL_PCT;
}

/** Colour of a rolled value's band. */
export function affixRollColor(
  value: number,
  min: number,
  max: number,
): string {
  return AFFIX_ROLL_COLORS[affixRollBand(value, min, max)];
}

/**
 * Top-5% rolls round up to the tier maximum; every other roll keeps its own
 * value at 2 decimal places (a roll never collapses to a whole percent).
 */
export function roundAffixRoll(
  value: number,
  min: number,
  max: number,
): number {
  return isPerfectAffixRoll(value, min, max)
    ? max
    : Math.round(value * 100) / 100;
}
