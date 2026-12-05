/**
 * Isometric town growth: town level, growth stage and which art tier each building shows.
 *
 * PLACEHOLDER VALUES — NOT GAME NUMBERS. The game has no real "town level" yet. These
 * thresholds only decide how the town LOOKS (ruined camp → market town → walled town) and
 * the "Town Lv" read-out in the town HUD. They are not economy or balance numbers and nothing
 * in combat, shops or saves depends on them. Replace them when a real town-level design lands.
 *
 * Town level is derived from the existing building upgrade levels in the save
 * (`save.buildings`: wall + trader + blacksmith + yard from `buildings.json`); nothing new is saved.
 *
 * The yard (max level 3) was added to the score after the curve [0, 2, 5, 8, 11, 14].
 * Each minimum below is that old score plus round(3 × old / 14): the yard levels that
 * score was already a share of the old cap. A town that used to sit on the cap (14)
 * still reads as Town Lv 6 only once the yard is maxed (17).
 */
export const TOWN_GROWTH_PLACEHOLDER = {
  /** `buildings.json` ids whose levels add up to the town growth score. */
  scoreBuildingIds: ["wall", "trader", "blacksmith", "yard"],
  /** Minimum growth score for Town Lv 1, 2, 3… (index + 1 = level). PLACEHOLDER. */
  townLevelMinScore: [0, 2, 6, 10, 13, 17],
  /** Minimum town level for growth stage 1, 2 and 3. PLACEHOLDER. */
  stageMinTownLevel: [1, 3, 5],
  /**
   * Art tier (0..2) per building level, for buildings with an upgrade or shop level:
   * entry i = minimum level for tier i. Other buildings follow the town stage. PLACEHOLDER.
   */
  artTierMinLevel: {
    wall: [0, 3, 6],
    trader: [0, 2, 3],
    blacksmith: [0, 2, 3],
    yard: [0, 2, 3],
  },
} as const;

/** Display names for the growth stages (HUD subtitle). */
export const TOWN_STAGE_NAMES = [
  "Ruined Camp",
  "Market Town",
  "Walled Town",
] as const;
