/**
 * Pure view model for the campaign night-end panel: one row per kept drop with a
 * Better / Worse / Same / Mixed / New verdict against what is worn, and the
 * loss-screen Tips built only from real save + data state.
 *
 * The verdict is the drop's worth against the worn piece (see `gearValue`), not
 * a count of compare rows: a piece that wins overall reads Better even when one
 * stat falls, and Mixed means the two sides came out level.
 */
import type { BuildingDef } from "../../core/data/DataStore";
import type { SaveGame } from "../../core/save/saveTypes";
import type { SpellId } from "../../content/spells";
import { displayItemLevel, signedPercent } from "../../gear/gearText";
import type { GearCatalog, ItemInstance, SaveGear } from "../../gear/gearTypes";
import { swapValue } from "../../gear/gearValue";
import { equipItem, equippedSlotOf, targetSlotFor } from "../../gear/inventory";
import { resolveItem } from "../../gear/itemStats";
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

type DropValue = { verdict: DropVerdict; changePct: number; strict: boolean };

const SAME: DropValue = { verdict: "same", changePct: 0, strict: false };

/**
 * Verdict and overall worth change (%) for equipping bag item `uid` over what
 * the target slot holds now. `spells` is the player's bar: it prices the spell
 * and element stats against what the player casts.
 */
function dropValue(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  spells: readonly SpellId[] = [],
): DropValue {
  const item = gear.items.find((i) => i.uid === uid);
  if (!item) return SAME;
  const slot = targetSlotFor(catalog, gear, item);
  if (slot && gear.equipped[slot] === undefined) {
    return { verdict: "new", changePct: 0, strict: false };
  }
  const swap = swapValue(
    catalog,
    gear,
    equipItem(catalog, gear, uid),
    undefined,
    spells,
  );
  return {
    verdict: swap.verdict,
    changePct: swap.changePct,
    strict: swap.strict,
  };
}

/** Verdict for equipping bag item `uid` over what the target slot holds now. */
export function dropVerdict(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  spells: readonly SpellId[] = [],
): DropVerdict {
  return dropValue(catalog, gear, uid, spells).verdict;
}

/**
 * The tooltip's verdict line: the verdict, the overall worth change and why it
 * earns that word, so a falling stat on a Better piece reads as a trade and not
 * as a contradiction.
 */
export function verdictSentence(
  verdict: DropVerdict,
  changePct: number,
  strict = false,
): string {
  const pct = signedPercent(changePct);
  switch (verdict) {
    case "better":
      return strict
        ? `${pct} overall. Better on every stat.`
        : `${pct} overall. One lower stat does not sink it.`;
    case "worse":
      return strict
        ? `${pct} overall. Worse on every stat.`
        : `${pct} overall. The gains do not cover the losses.`;
    case "mixed":
      return `${pct} overall: a sidegrade, so keep the stats you use.`;
    case "same":
      return "No stat changes.";
    case "new":
      return "Fills an empty slot.";
  }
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
  /** Overall worth change against the worn piece, % (0 for New and Same). */
  verdictPct: number;
  /** Every compare row moves the verdict's way: no stat trade-off. */
  strict: boolean;
  equipped: boolean;
};

export function nightDropRow(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  spells: readonly SpellId[] = [],
): NightDropRow | null {
  const item = gear.items.find((i) => i.uid === uid);
  const r = item ? resolveItem(catalog, item) : null;
  if (!r) return null;
  const equipped = equippedSlotOf(gear, uid) !== undefined;
  const value = equipped ? SAME : dropValue(catalog, gear, uid, spells);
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
    verdictPct: value.changePct,
    strict: value.strict,
    equipped,
  };
}

/** Rows for the kept drops, in drop order. */
export function nightDropRows(
  catalog: GearCatalog,
  gear: SaveGear,
  uids: readonly number[],
  spells: readonly SpellId[] = [],
): NightDropRow[] {
  const out: NightDropRow[] = [];
  for (const uid of uids) {
    const row = nightDropRow(catalog, gear, uid, spells);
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
