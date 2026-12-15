import type { SaveGame } from "../../core/save/saveTypes";
import { consumableCount, consumableEffectLine } from "../../gear/consumables";
import type { ConsumableDef } from "../../gear/consumableTypes";
import { compareGear, type CompareRow } from "../../gear/gearCompare";
import { displayItemLevel } from "../../gear/gearText";
import {
  addItem,
  equipItem,
  equippedSlotOf,
  targetSlotFor,
  unequipSlot,
} from "../../gear/inventory";
import { resolveItem, type ResolvedItem } from "../../gear/itemStats";
import type { EquipSlot, GearCatalog, SaveGear } from "../../gear/gearTypes";
import {
  iconForConsumable,
  iconForItemType,
  type UiIconName,
} from "../icons/uiIcons";
import { DG_THEME } from "../theme/dgTheme";
import type { DetailLine } from "./gearDetailLines";
import { CONSUMABLE_COLOR } from "./gearStatParts";
import { secs } from "./gearNumberText";

/** Compare block: what the item replaces and the stat rows. */
export type CompareView = {
  title: string;
  /** Replaced item ("Padded Vest (Common)") or "Empty slot". */
  against: string;
  againstColor: string;
  rows: CompareRow[];
};

function replacedLabel(
  catalog: GearCatalog,
  gear: SaveGear,
  slot: EquipSlot | null,
): { against: string; againstColor: string } {
  const uid = slot ? gear.equipped[slot] : undefined;
  const item = gear.items.find((i) => i.uid === uid);
  const r = item ? resolveItem(catalog, item) : null;
  return r
    ? { against: `${r.name} (${r.rarity.label})`, againstColor: r.rarity.color }
    : { against: "Empty slot", againstColor: DG_THEME.textSecondary };
}

/** Compare for equipping an owned item (or removing it, when it is equipped). */
export function ownedItemCompare(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  armourNight = 1,
): CompareView {
  const slot = equippedSlotOf(gear, uid);
  if (slot) {
    return {
      title: "If unequipped",
      against: "Empty slot",
      againstColor: DG_THEME.textSecondary,
      rows: compareGear(
        catalog,
        gear,
        unequipSlot(gear, slot),
        undefined,
        armourNight,
      ),
    };
  }
  const item = gear.items.find((i) => i.uid === uid);
  const target = item ? targetSlotFor(catalog, gear, item) : null;
  return {
    title: "Compared with equipped",
    ...replacedLabel(catalog, gear, target ?? null),
    rows: compareGear(
      catalog,
      gear,
      equipItem(catalog, gear, uid),
      undefined,
      armourNight,
    ),
  };
}

/** Compare for an item that is not owned yet (shop offer). */
export function draftItemCompare(
  catalog: GearCatalog,
  gear: SaveGear,
  r: ResolvedItem,
  armourNight = 1,
): CompareView {
  const { uid: _uid, ...rest } = r.item;
  const added = addItem(gear, rest);
  const target = targetSlotFor(catalog, added.gear, {
    ...rest,
    uid: added.uid,
  });
  return {
    title: "Compared with equipped",
    ...replacedLabel(catalog, gear, target ?? null),
    rows: compareGear(
      catalog,
      gear,
      equipItem(catalog, added.gear, added.uid),
      undefined,
      armourNight,
    ),
  };
}

export function consumableTypeLabel(def: ConsumableDef): string {
  return def.kind === "heal" ? "Potion" : "Bomb";
}

/** Owned-consumable detail lines (no compare). */
export function consumableLines(
  save: SaveGame,
  def: ConsumableDef,
): DetailLine[] {
  const icon = iconForConsumable(def);
  return [
    {
      icon,
      text: consumableEffectLine(def),
      iconColor: DG_THEME.textPrimary,
      tag: "",
    },
    {
      icon,
      text: `Carrying ${consumableCount(save, def.id)}/${def.maxStack}`,
      iconColor: DG_THEME.textSecondary,
      tag: "",
    },
    {
      icon: "wind",
      text: `${secs(def.cooldownMs)} cooldown`,
      iconColor: DG_THEME.textSecondary,
      tag: "",
    },
  ];
}

export function consumableSubline(def: ConsumableDef): string {
  return def.kind === "heal" ? "Potion" : "Bomb";
}

/** Tile look for an item: icon, rarity border colour, item-level badge. */
export type TileView = {
  icon: UiIconName;
  color: string;
  badge: string;
  /** Glow: the item rolled at least two top-5% affixes. */
  glow?: boolean;
  /** The player locked it: a small lock in the tile's corner. */
  lock?: boolean;
};

/** True when two or more rolled affixes are in the perfect top-5% band. */
export function perfectAffixGlow(r: ResolvedItem): boolean {
  return r.perfectAffixRolls >= 2;
}

export function itemTile(
  r: ResolvedItem,
  opts: { locked?: boolean } = {},
): TileView {
  return {
    icon: iconForItemType(r.base.type),
    color: r.rarity.color,
    badge: String(displayItemLevel(r)),
    ...(perfectAffixGlow(r) ? { glow: true } : {}),
    ...(opts.locked ? { lock: true } : {}),
  };
}

export function consumableTile(def: ConsumableDef, count: number): TileView {
  return {
    icon: iconForConsumable(def),
    color: CONSUMABLE_COLOR,
    badge: count > 0 ? `×${count}` : "",
  };
}
