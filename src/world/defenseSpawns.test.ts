import { afterEach, describe, expect, it } from "vitest";
import { seedGameplay } from "../core/rng";
import {
  applyDefenseMapLayout,
  defenseFieldTiles,
  defenseObstaclePlacements,
  type DefenseMapArt,
} from "../config/defense";
import { defensePlayerStart, pickWaveSpawnPoint } from "./defenseSpawns";
import { heroWallStopY } from "../entities/entityPhysics";
import { fakeScene } from "../test/fakeScene";

const plazaField = { cols: 15, rows: 18 };

/** The crossroads: a vertical road and a crossing one, wall along the bottom. */
const crossroadsField = { cols: 13, rows: 26 };

const crossroadsArt: DefenseMapArt = {
  layers: [
    {
      kind: "strip",
      axis: "v",
      x: 4,
      y: 0,
      lengthTiles: 26,
      widthTiles: 5,
      textureKeys: ["ground_night_road"],
    },
    {
      kind: "strip",
      axis: "h",
      x: 0,
      y: 11,
      lengthTiles: 13,
      widthTiles: 4,
      textureKeys: ["ground_night_road"],
    },
  ],
  gate: { textureKey: "wall_gate_night", tilesWide: 4 },
};

const plazaArt: DefenseMapArt = {
  layers: [
    {
      kind: "strip",
      axis: "h",
      x: 0,
      y: 8,
      lengthTiles: 15,
      widthTiles: 6,
      textureKeys: ["ground_night_road"],
    },
  ],
  gate: { textureKey: "wall_gate_night", tilesWide: 4 },
};

const originalField = { ...defenseFieldTiles() };
const originalObstacles = defenseObstaclePlacements().map((p) => ({ ...p }));

function applyPlazaGameplay(): void {
  applyDefenseMapLayout(plazaField, [], plazaArt, {
    enemySpawn: "sides",
    playerStart: "gate",
    wallTarget: "gate",
    gateOnlyWallDamage: true,
  });
}

function applyCrossroadsGameplay(): void {
  applyDefenseMapLayout(crossroadsField, [], crossroadsArt, {
    enemySpawn: "roads",
    playerStart: "gate",
    wallTarget: "gate",
    gateOnlyWallDamage: true,
    wallSide: "south",
  });
}

describe("defenseSpawns", () => {
  afterEach(() => {
    seedGameplay(null);
    applyDefenseMapLayout(originalField, originalObstacles);
  });

  it("pins spawn Y in e2e mode", () => {
    const point = pickWaveSpawnPoint(true);
    expect(point.x).toBe(0);
    expect(point.y).toBeGreaterThan(0);
  });

  it("jitters spawn within the south band in production", () => {
    seedGameplay(3);
    const { registry } = fakeScene();
    const point = pickWaveSpawnPoint(false, registry as never);
    expect(Math.abs(point.x)).toBeLessThan(500);
    expect(point.y).toBeGreaterThan(0);
  });

  it("draws the jitter from the seeded gameplay stream", () => {
    const { registry } = fakeScene();
    seedGameplay(42);
    const first = pickWaveSpawnPoint(false, registry as never);
    seedGameplay(42);
    expect(pickWaveSpawnPoint(false, registry as never)).toEqual(first);
    seedGameplay(43);
    expect(pickWaveSpawnPoint(false, registry as never)).not.toEqual(first);
  });

  it("returns player origin for defense start", () => {
    expect(defensePlayerStart()).toEqual({ x: 0, y: 0 });
  });

  it("spawns side waves past the field edges on the road band", () => {
    applyPlazaGameplay();
    seedGameplay(7);
    const point = pickWaveSpawnPoint(false);
    // 15 tiles wide = 480 px half-width; the camera stops at that edge.
    expect(Math.abs(point.x)).toBeGreaterThan(480);
    // Road band rows 8-14 of an 18-row field: centre row 11.
    expect(point.y).toBeGreaterThan(0);
    expect(point.y).toBeLessThan(576);
  });

  it("starts the crossroads hero north of the south gate", () => {
    applyCrossroadsGameplay();
    const { registry } = fakeScene();
    const start = defensePlayerStart(registry as never);
    // Gate centred on a band of whole segments: 14 segments, gate at 5…8.
    expect(start.x).toBe(4);
    // 26-row field: the band's foot is 64 + 60 short of the south edge.
    expect(start.y).toBe(684);
    // The wall is at the bottom, so the field, and the start, lie north of the
    // stop line: a smaller gap would snap the hero south into the masonry.
    expect(start.y).toBeLessThanOrEqual(heroWallStopY(registry as never));
  });

  it("spawns crossroads waves off the side and top roads", () => {
    applyCrossroadsGameplay();
    seedGameplay(11);
    const halfW = 416;
    const halfH = 832;
    const points = Array.from({ length: 60 }, () => pickWaveSpawnPoint(false));
    for (const point of points) {
      const offSide = Math.abs(point.x) > halfW;
      const offTop = point.y < -halfH;
      expect(offSide || offTop).toBe(true);
    }
    // Both kinds of road are used: the crowd comes from above and beside.
    expect(points.some((p) => p.y < -halfH)).toBe(true);
    expect(points.some((p) => Math.abs(p.x) > halfW)).toBe(true);
  });

  it("pins the crossroads e2e wave to the top road", () => {
    applyCrossroadsGameplay();
    expect(pickWaveSpawnPoint(true)).toEqual({ x: 0, y: -880 });
  });

  it("starts the hero beside the gate", () => {
    applyPlazaGameplay();
    const { registry } = fakeScene();
    const start = defensePlayerStart(registry as never);
    expect(start.x).toBe(0);
    // South of the hero wall stop on the 18-row field (-576 + 64 + 60 + 24).
    expect(start.y).toBe(-428);
    // The start gap must clear the stop line: a smaller gap would snap the
    // hero south on the first frame.
    expect(start.y).toBeGreaterThanOrEqual(heroWallStopY(registry as never));
  });
});
