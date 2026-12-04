/**
 * Inline night-field map for tests that depend on field geometry (a 9 x 22
 * tile field with a handful of rocks). The shipped `defense-maps.json` is
 * level-design data; resizing the field or moving a rock must not break tests
 * that only need "a field of roughly this shape".
 *
 * `useDefenseMap()` installs it for every test in the calling file (including
 * collection time) and puts the previously loaded layout back afterwards. Pass `field` / `obstacles` to
 * pin a different shape for one suite.
 */
import { afterAll, beforeEach } from "vitest";
import {
  applyDefenseMapLayout,
  defenseFieldTiles,
  defenseObstaclePlacements,
} from "../config/defense";
import { applyDefenseMaps } from "../core/data/applyDefenseMaps";

export type DefenseMapFixture = {
  field?: { cols: number; rows: number };
  obstacles?: Array<{ tileX: number; tileY: number; textureKey: string }>;
};

export const FIXTURE_FIELD = { cols: 9, rows: 22 } as const;

export const FIXTURE_OBSTACLES = [
  { tileX: 1, tileY: 3, textureKey: "obstacle_wide_slab" },
  { tileX: 7, tileY: 4, textureKey: "obstacle_tall_rock" },
  { tileX: 1, tileY: 15, textureKey: "obstacle_rubble_low" },
  { tileX: 7, tileY: 16, textureKey: "obstacle_boulder_sm" },
  { tileX: 4, tileY: 2, textureKey: "obstacle_boulder_med" },
  { tileX: 6, tileY: 11, textureKey: "obstacle_boulder_sm" },
  { tileX: 3, tileY: 10, textureKey: "obstacle_boulder_med" },
  { tileX: 4, tileY: 8, textureKey: "obstacle_rubble_low" },
];

export function applyDefenseMapFixture(map: DefenseMapFixture = {}): void {
  applyDefenseMaps({
    defaultMapId: "fixture",
    maps: [
      {
        id: "fixture",
        field: map.field ?? FIXTURE_FIELD,
        obstacles: map.obstacles ?? FIXTURE_OBSTACLES,
      },
    ],
  });
}

export function useDefenseMap(map: DefenseMapFixture = {}): void {
  const field = { ...defenseFieldTiles() };
  const obstacles = defenseObstaclePlacements().map((p) => ({ ...p }));
  // Applied now as well as per test: suites often read the field size while
  // collecting (describe bodies, module constants), before any hook runs.
  applyDefenseMapFixture(map);
  beforeEach(() => applyDefenseMapFixture(map));
  afterAll(() => applyDefenseMapLayout(field, obstacles));
}
