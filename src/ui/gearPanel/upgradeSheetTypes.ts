/**
 * Shared view shapes for the upgrade confirmation sheet (trader, blacksmith,
 * wall): the benefit rows, a bought level, and what the sheet shows.
 */

/** One benefit line of the upgrade sheet: its value today and at the next level. */
export type UpgradeRow = { label: string; now: string; next: string };

/** A level bought, as the sheet reports it back: what it changed, and for how much. */
export type UpgradeBought = {
  level: number;
  /** Gold that level cost. */
  gold: number;
  /** What the level changed, the level before against the one bought. */
  rows: UpgradeRow[];
  roast: string;
};

/**
 * What the upgrade sheet shows: the building's rank, what the next level costs
 * and whether the purse reaches it, one row per benefit the level changes and
 * the keeper's own line. At the top level every benefit is listed with the value
 * it is in force at, and `next` is empty.
 */
export type UpgradeSheetView = {
  title: string;
  level: number;
  maxLevel: number;
  /** Gold for the next level, or null at the cap. */
  cost: number | null;
  maxed: boolean;
  /** The gold in hand covers that cost, under the building's own policy. */
  affordable: boolean;
  rows: UpgradeRow[];
  /** The keeper's line for this visit. */
  roast: string;
  /** Set while the sheet is reporting a level the player just paid for. */
  bought?: UpgradeBought;
};
