/**
 * Shop interior stills from `tools/town-building-interiors/` (PixelLab or placeholders).
 */
import type { ShopId } from "../gear/shops";

export const TOWN_INTERIOR_ROOT = "assets/town/interiors";

export const TOWN_INTERIOR_TEXTURE: Record<ShopId, string> = {
  blacksmith: "town_interior_blacksmith",
  trader: "town_interior_trader",
};

/**
 * Shop counter starts here. The interior still fills the whole 540×1200 canvas;
 * the Buy / Sell sheet sits on the lower counter so the room stays visible.
 */
export const TOWN_INTERIOR_SHOP_BAND_TOP = 500;

export const TOWN_INTERIOR_IMAGE_ASSETS = [
  {
    key: TOWN_INTERIOR_TEXTURE.blacksmith,
    path: `${TOWN_INTERIOR_ROOT}/blacksmith.webp`,
  },
  {
    key: TOWN_INTERIOR_TEXTURE.trader,
    path: `${TOWN_INTERIOR_ROOT}/trader.webp`,
  },
] as const;
