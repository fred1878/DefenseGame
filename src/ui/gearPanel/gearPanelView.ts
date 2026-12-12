/**
 * Pure view models shared by the Blacksmith / Trader and Inventory panels:
 * card and tile text, item detail lines and the compare block. Every value
 * comes from the live catalog, save and config (the Figma numbers were
 * placeholders).
 */

export {
  CONSUMABLE_COLOR,
  itemTypeShort,
  itemKeyStatParts,
  itemStatText,
} from "./gearStatParts";
export type { StatPart } from "./gearStatParts";
export {
  traitModifierStart,
  implicitDetailLine,
  itemEffectLines,
  itemRolledLines,
  setProgressDetailLines,
  inherentDetailLine,
  itemDetailLines,
  traitDetailLines,
  splitRollValue,
  itemSubline,
} from "./gearDetailLines";
export type { DetailSegment, DetailLine } from "./gearDetailLines";
export {
  ownedItemCompare,
  draftItemCompare,
  consumableTypeLabel,
  consumableLines,
  consumableSubline,
  perfectAffixGlow,
  itemTile,
  consumableTile,
} from "./gearItemViews";
export type { CompareView, TileView } from "./gearItemViews";
export { totalStatRows } from "./gearStatRows";
export type { StatRow } from "./gearStatRows";
export { round2, secs } from "./gearNumberText";
