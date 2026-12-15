/**
 * Pure view model for the campaign night-end panel: one row per kept drop with a
 * Better / Worse / Same / Mixed / New verdict against what is worn, and the
 * loss-screen Tips built only from real save + data state.
 */
import type { BuildingDef } from "../../core/data/DataStore";
import type { SaveGame } from "../../core/save/saveTypes";
import { compareGear } from "../../gear/gearCompare";
import type { GearCatalog, ItemInstance, SaveGear } from "../../gear/gearTypes";
import { equipItem, equippedSlotOf, targetSlotFor } from "../../gear/inventory";
import { resolveItem } from "../../gear/itemStats";
import { displayItemLevel } from "../../gear/gearText";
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

export type DropVerdict = "better" | "worse" | "same" | "mixed" | "new";

export const VERDICT_LABEL: Record<DropVerdict, string> = {
  better: "Better",
  worse: "Worse",
  same: "Same",
  mixed: "Mixed",
  new: "New",
};

/** `dg-v-*` sprite for each verdict (public/assets/ui/itch). */
export const VERDICT_PART = {
  better: "dg-v-up",
  worse: "dg-v-down",
  same: "dg-v-same",
  mixed: "dg-v-mixed",
  new: "dg-v-new",
} as const;

/** Uids of drops added to the bag by the night (new uids since `before`). */
export function keptDropUids(before: SaveGear, after: SaveGear): number[] {
  return after.items
    .filter((i) => i.uid >= before.nextUid)
    .map((i) => i.uid)
    .sort((a, b) => a - b);
}

/** Verdict for equipping bag item `uid` over what the target slot holds now. */
export function dropVerdict(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
): DropVerdict {
  const item = gear.items.find((i) => i.uid === uid);
  if (!item) return "same";
  const slot = targetSlotFor(catalog, gear, item);
  if (slot && gear.equipped[slot] === undefined) return "new";
  const rows = compareGear(catalog, gear, equipItem(catalog, gear, uid));
  if (rows.length === 0) return "same";
  const better = rows.filter((r) => r.better).length;
  if (better === rows.length) return "better";
  if (better === 0) return "worse";
  return "mixed";
}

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
  equipped: boolean;
};

export function nightDropRow(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
): NightDropRow | null {
  const item = gear.items.find((i) => i.uid === uid);
  const r = item ? resolveItem(catalog, item) : null;
  if (!r) return null;
  const equipped = equippedSlotOf(gear, uid) !== undefined;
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
    verdict: equipped ? "same" : dropVerdict(catalog, gear, uid),
    equipped,
  };
}

/** Rows for the kept drops, in drop order. */
export function nightDropRows(
  catalog: GearCatalog,
  gear: SaveGear,
  uids: readonly number[],
): NightDropRow[] {
  const out: NightDropRow[] = [];
  for (const uid of uids) {
    const row = nightDropRow(catalog, gear, uid);
    if (row) out.push(row);
  }
  return out;
}

/** "i" tooltip content: the same compare the Inventory shows. */
export function nightDropCompare(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
): CompareView {
  return ownedItemCompare(catalog, gear, uid);
}

/**
 * Equip a drop from the win panel. Always a swap (the worn item goes back to
 * the bag), so it never needs a free bag slot.
 */
export function equipNightDrop(
  catalog: GearCatalog,
  save: SaveGame,
  uid: number,
): SaveGame {
  const gear = equipItem(catalog, save.gear, uid);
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
