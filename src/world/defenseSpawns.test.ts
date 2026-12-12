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
