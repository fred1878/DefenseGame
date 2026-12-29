/**
 * Shop interior stills from `tools/town-building-interiors/` (PixelLab or placeholders).
 */
import type { ShopId } from "../gear/shops";

export const TOWN_INTERIOR_ROOT = "assets/town/interiors";

export const TOWN_INTERIOR_TEXTURE: Record<ShopId, string> = {
  blacksmith: "town_interior_blacksmith",
  trader: "town_interior_trader",
};

/** Shop sheet starts here; the art band sits above it in {@link TownShopInteriorScene}. */
export const TOWN_INTERIOR_SHOP_BAND_TOP = 400;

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
