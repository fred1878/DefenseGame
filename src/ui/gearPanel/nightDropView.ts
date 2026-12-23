/**
 * Pure view model for the campaign night-end panel: one row per kept drop with a
 * Better / Equal / Worse verdict against what is worn, and the loss-screen Tips
 * built only from real save + data state.
 *
 * The verdict is the drop's worth against the worn piece (see `gearValue`), not
 * a count of compare rows: a piece that wins overall reads Better even when one
 * stat falls, and Equal means the two sides came out level.
 */
import type { BuildingDef } from "../../core/data/DataStore";
import type { SaveGame } from "../../core/save/saveTypes";
import { displayItemLevel } from "../../gear/gearText";
import type {
  EquipSlot,
  GearCatalog,
  ItemInstance,
  SaveGear,
} from "../../gear/gearTypes";
import { swapValue } from "../../gear/gearValue";
import { equipSlotsForType } from "../../gear/itemGen";
import {
  equipItem,
  equippedSlotOf,
  equipTargetSlot,
} from "../../gear/inventory";
import { resolveItem } from "../../gear/itemStats";
import { relicSlotUnlocked } from "../../systems/permanents";
import type { UiIconName } from "../icons/uiIcons";
import {
  itemKeyStatParts,
  itemTile,
  itemTypeShort,
  ownedItemCompare,
  perfectAffixGlow,
  type CompareView,
  type StatPart,
  type TileView,
} from "./gearPanelView";

export type DropVerdict = "better" | "equal" | "worse";

export const VERDICT_LABEL: Record<DropVerdict, string> = {
  better: "Better",
  equal: "Equal",
  worse: "Worse",
};

/** `dg-v-*` sprite for each verdict (public/assets/ui/itch). */
export const VERDICT_PART = {
  better: "dg-v-up",
  equal: "dg-v-same",
  worse: "dg-v-down",
} as const;

/** Uids of drops added to the bag by the night (new uids since `before`). */
export function keptDropUids(before: SaveGear, after: SaveGear): number[] {
  return after.items
    .filter((i) => i.uid >= before.nextUid)
    .map((i) => i.uid)
    .sort((a, b) => a - b);
}

type DropValue = { verdict: DropVerdict };

const EQUAL: DropValue = { verdict: "equal" };

/** Verdict for equipping bag item `uid` over what the target slot holds now. */
function dropValue(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  armourNight = 1,
  preferred?: EquipSlot | null,
  relicUnlocked = false,
): DropValue {
  const item = gear.items.find((i) => i.uid === uid);
  if (!item) return EQUAL;
  const slot = equipTargetSlot(catalog, gear, item, preferred, relicUnlocked);
  if (slot && gear.equipped[slot] === undefined) {
    return { verdict: "better" };
  }
  const swap = swapValue(
    catalog,
    gear,
    equipItem(catalog, gear, uid, slot, relicUnlocked),
    undefined,
    armourNight,
  );
  return {
    verdict:
      swap.verdict === "better" || swap.verdict === "worse"
        ? swap.verdict
        : "equal",
  };
}

/** Verdict for equipping bag item `uid` over what the target slot holds now. */
export function dropVerdict(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  armourNight = 1,
  relicUnlocked = false,
): DropVerdict {
  return dropValue(catalog, gear, uid, armourNight, undefined, relicUnlocked)
    .verdict;
}

/** One ring / trinket slot's verdict on the drop row. */
export type DropSlotVerdict = { slot: EquipSlot; verdict: DropVerdict };

export type NightDropRow = {
  uid: number;
  name: string;
  color: string;
  /** "Magic legs · ilvl 5" (or "Equipped" once worn). */
  sub: string;
  /** Card-style stat runs: compact proc wording, rolls in band colours. */
  statParts: StatPart[];
  tile: TileView;
  /** Halo on the icon and name: two or more top-5% affixes. */
  glow: boolean;
  verdict: DropVerdict;
  /** One verdict per slot for a two-slot ring / trinket; omitted otherwise. */
  slotVerdicts?: DropSlotVerdict[];
  equipped: boolean;
};

export function nightDropRow(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  armourNight = 1,
  relicUnlocked = false,
): NightDropRow | null {
  const item = gear.items.find((i) => i.uid === uid);
  const r = item ? resolveItem(catalog, item) : null;
  if (!r) return null;
  const equipped = equippedSlotOf(gear, uid) !== undefined;
  const value = equipped
    ? EQUAL
    : dropValue(catalog, gear, uid, armourNight, undefined, relicUnlocked);
  const slots = equipSlotsForType(r.base.type);
  const slotVerdicts =
    slots.length > 1
      ? slots.map((slot) => ({
          slot,
          verdict: dropValue(
            catalog,
            gear,
            uid,
            armourNight,
            slot,
            relicUnlocked,
          ).verdict,
        }))
      : undefined;
  return {
    uid,
    name: r.name,
    color: r.rarity.color,
    sub: equipped
      ? "Equipped"
      : `${r.rarity.label} ${itemTypeShort(r.base.type).toLowerCase()} · ilvl ${displayItemLevel(r)}`,
    statParts: itemKeyStatParts(catalog, r),
    tile: itemTile(r),
    glow: perfectAffixGlow(r),
    verdict: value.verdict,
    ...(slotVerdicts ? { slotVerdicts } : {}),
    equipped,
  };
}

/** Rows for the kept drops, in drop order. */
export function nightDropRows(
  catalog: GearCatalog,
  gear: SaveGear,
  uids: readonly number[],
  armourNight = 1,
  relicUnlocked = false,
): NightDropRow[] {
  const out: NightDropRow[] = [];
  for (const uid of uids) {
    const row = nightDropRow(catalog, gear, uid, armourNight, relicUnlocked);
    if (row) out.push(row);
  }
  return out;
}

/** "i" tooltip content: the same compare the Inventory shows. */
export function nightDropCompare(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  armourNight = 1,
  compareSlot?: EquipSlot | null,
  relicUnlocked = false,
): CompareView {
  return ownedItemCompare(
    catalog,
    gear,
    uid,
    armourNight,
    compareSlot,
    relicUnlocked,
  );
}

/**
 * Equip a drop from the win panel. Always a swap (the worn item goes back to
 * the bag), so it never needs a free bag slot. `slot` picks the ring / trinket
 * slot the player compared against.
 */
export function equipNightDrop(
  catalog: GearCatalog,
  save: SaveGame,
  uid: number,
  slot?: EquipSlot,
): SaveGame {
  const gear = equipItem(
    catalog,
    save.gear,
    uid,
    slot,
    relicSlotUnlocked(save),
  );
  return gear === save.gear ? save : { ...save, gear };
}

export type NightTip = { icon: UiIconName; title: string; body: string };

export type NightTipsInput = {
  save: SaveGame;
  catalog: GearCatalog;
  buildings: Readonly<Record<string, BuildingDef>>;
  wallHpPerLevel: number;
  /** Town menu names (`town_buildings.json` labels), e.g. "Witchlight Beacon". */
  wallBuildingName: string;
  blacksmithName: string;
  traderName: string;
};

/** Lost-night coaching tips (intentionally empty — flavor stays on the headline). */
export function nightLossTips(_input: NightTipsInput): NightTip[] {
  return [];
}

/** The lost-night tip that names the Fragile pieces the hero's death destroyed. */
export function shatteredGearTips(
  catalog: GearCatalog,
  items: readonly ItemInstance[],
): NightTip[] {
  if (items.length === 0) return [];
  const names = items.map(
    (item) => resolveItem(catalog, item)?.name ?? item.baseId,
  );
  return [
    {
      icon: "hammer",
      title: "Fragile",
      body: `${names.join(", ")} shattered when you fell.`,
    },
  ];
}
