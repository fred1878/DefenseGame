import { DAMAGE_NUMBER_FONT_FAMILY } from "../../config/damageNumbers";
import { DG_THEME, themeInt } from "../theme/dgTheme";

/** Theme values shared by every talent-screen module. */
export const DG = {
  abyss: themeInt("bgAbyss"),
  panel: themeInt("bgPanel"),
  raised: themeInt("bgRaised"),
  slot: themeInt("bgSlot"),
  selected: themeInt("bgSelected"),
  iron: themeInt("borderIron"),
  steel: themeInt("borderSteel"),
  gold: themeInt("accentGold"),
  goldBright: themeInt("accentGoldBright"),
  arcane: themeInt("schoolArcane"),
  buy: themeInt("buttonBuy"),
  neutral: themeInt("buttonNeutral"),
  text: DG_THEME.textPrimary,
  textSecondary: DG_THEME.textSecondary,
  /** Parchment secondary as a Phaser int (requirement links). */
  textSecondaryInt: themeInt("textSecondary"),
  textMuted: DG_THEME.textMuted,
  goldText: DG_THEME.accentGold,
  goldBrightText: DG_THEME.accentGoldBright,
  positive: DG_THEME.statePositive,
  /** Parchment primary as a Phaser int (marks, ticks). */
  textBright: themeInt("textPrimary"),
} as const;

export const PIXEL_FONT = DAMAGE_NUMBER_FONT_FAMILY;

/** Theme colours are ints; text styles want CSS. */
export function cssColor(c: string | number): string {
  return typeof c === "number" ? `#${c.toString(16).padStart(6, "0")}` : c;
}
