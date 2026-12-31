/** Built-in wall defenses (`public/data/wall_defenses.json`). */

export const WALL_DEFENSE_IDS = [
  "wall_sentry",
  "pitch_spouts",
  "wall_scorpion",
  "ward_stones",
  "witchfire_braziers",
  "rallying_cry",
  "scorched_ground",
  "beacon_flare",
] as const;

export type WallDefenseId = (typeof WALL_DEFENSE_IDS)[number];

/** One tier of a wall defense: the wall level that grants it and its numbers. */
export type WallDefenseTier = {
  level: number;
  name: string;
  values: Record<string, number>;
};

export type WallDefenseDef = {
  id: WallDefenseId;
  label: string;
  /** Emitters at fixed wall points (2 = one each side of the gate). */
  count: number;
  tiers: WallDefenseTier[];
};

export type WallDefensesConfig = Record<WallDefenseId, WallDefenseDef>;
