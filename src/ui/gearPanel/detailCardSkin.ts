import { DG_THEME } from "../theme/dgTheme";
import { type ShopSkin, skinInk } from "../theme/shopTheme";
import type { BoxStyle } from "./dgPanelKit";

export function skinInkOr(skin: ShopSkin | undefined, color: string): string {
  return skin ? skinInk(skin, color) : color;
}

/**
 * The card name's size: a shop's sheet names its item a step above the slips
 * beside it, the shared DG panels keep the 24px title. The glowing
 * (perfect-affix) name is a canvas Text drawn in place of the atlas label, so
 * it takes its size from here too and never jumps bigger than the plain name.
 */
export function nameSize(skin: ShopSkin | undefined): number {
  return skin ? 17 : 24;
}

/**
 * The item sheet's face. Without a material it stays the shared dark DG card;
 * with one it is that shop's plate, so opening a slip reads as the slip made
 * bigger (oak at the stall, blued steel at the forge).
 */
export function detailPlate(
  skin: ShopSkin | undefined,
  border?: string,
): BoxStyle {
  if (!skin) {
    return {
      fill: DG_THEME.bgPanel,
      stroke: border ?? DG_THEME.accentGold,
      strokeWidth: 1.5,
      radius: 14,
      frame: "dark",
    };
  }
  return {
    fill: skin.detailFace,
    stroke: skin.plateEdge,
    strokeWidth: 2,
    radius: 0,
    rim: border ?? skin.plateRim,
  };
}
