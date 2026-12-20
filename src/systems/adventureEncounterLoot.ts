import type { EncounterLoot } from "../core/data/normalizeAdventureEncounters";
import type { Rng } from "../core/rng";
import type { GearCatalog } from "../gear/gearTypes";
import type { ItemDraft } from "../gear/itemGen";
import { rollLoot, type LootConfig } from "../gear/loot";

export type EncounterLootRollOptions = {
  catalog: GearCatalog;
  loot: LootConfig;
  rng: Rng;
  claimedUniques?: ReadonlySet<string>;
};

export type EncounterLootRollResult = {
  drops: ItemDraft[];
  claimedUniques: Set<string>;
};

/**
 * Roll one authored encounter loot line (`rolls` passes of its table) at the
 * line's fixed level. A missing table is skipped until WP10 adds content.
 */
export function rollEncounterLootLine(
  lootLine: EncounterLoot,
  opts: EncounterLootRollOptions,
): EncounterLootRollResult {
  const table = opts.loot.tables[lootLine.tableId];
  const claimed = new Set(opts.claimedUniques ?? []);
  const drops: ItemDraft[] = [];
  if (!table) return { drops, claimedUniques: claimed };
  for (let i = 0; i < lootLine.rolls; i++) {
    const rolled = rollLoot(
      opts.catalog,
      table,
      lootLine.level,
      opts.rng,
      claimed,
    );
    for (const item of rolled) {
      if (item.uniqueId) claimed.add(item.uniqueId);
      drops.push(item);
    }
  }
  return { drops, claimedUniques: claimed };
}
