/**
 * Shared pieces of the Blacksmith / Trader and Inventory overlays: the dim
 * modal root, card widgets, the detail + compare box and the action bar.
 *
 * The shop cards follow `mockups/shop-redesign.html`: one 246×118 slip with a
 * fixed six-row anatomy — name and price, rarity · slot, the stat facts over up
 * to two wrapped rows, flat tags, and a compare band along the foot. A shop
 * material (`../theme/shopTheme`) decides every colour, so the smith's blued
 * steel and the trader's oiled oak are the same card with a different face.
 */
export type { OverlayRoot } from "./chromeOverlayRoot";
export { createOverlayRoot } from "./chromeOverlayRoot";
export type { Card } from "./gearCard";
export { createCard } from "./gearCard";
export type { ActionBar } from "./chromeActionBar";
export { createActionBar } from "./chromeActionBar";
export { CARD_H, CARD_W } from "./cardGeometry";
export { createDetailBox, type DetailBox } from "./gearPanelDetail";
