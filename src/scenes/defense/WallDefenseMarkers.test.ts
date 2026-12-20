import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDefenseMapLayout,
  defenseGateSpan,
  defenseWallBandLayout,
} from "../../config/defense";
import { applyDefenseMaps } from "../../core/data/applyDefenseMaps";
import {
  normalizeDefenseMaps,
  type DefenseMapsFileInput,
} from "../../core/data/normalizeDefenseMaps";
import { activeWallDefensesAtLevel } from "../../systems/wallDefenses";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import { DefenseWallDefenses } from "./DefenseWallDefenses";
import {
  WALL_DEFENSE_MARKERS_NAME,
  drawWallDefenseMarkers,
  wallDefenseMarkerDepth,
  wallDefenseMarkerPlacements,
  type WallDefenseMarkerKind,
} from "./WallDefenseMarkers";

const mapsFile = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "public/data/defense-maps.json"),
    "utf8",
  ),
) as DefenseMapsFileInput;
const maps = normalizeDefenseMaps(mapsFile);
const allActive = new Set(activeWallDefensesAtLevel(10).map((d) => d.id));
const WALL_KINDS: WallDefenseMarkerKind[] = [
  "sentry",
  "pitch",
  "scorpion",
  "ward",
  "brazier",
  "rally",
  "beacon",
];

function layoutInput() {
  const band = defenseWallBandLayout();
  const gate = defenseGateSpan();
  return {
    leftX: band.leftX,
    topY: band.topY,
    width: band.width,
    tileSize: band.tileSize,
    gateLeftX: gate.leftX,
    gateRightX: gate.rightX,
    gateCenterX: gate.centerX,
  };
}

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

function addPoint(b: Bounds, x: number, y: number): void {
  b.minX = Math.min(b.minX, x);
  b.minY = Math.min(b.minY, y);
  b.maxX = Math.max(b.maxX, x);
  b.maxY = Math.max(b.maxY, y);
}

function addCircleBounds(b: Bounds, a: number[]): void {
  addPoint(b, a[0]! - a[2]!, a[1]! - a[2]!);
  addPoint(b, a[0]! + a[2]!, a[1]! + a[2]!);
}

function addLineBounds(b: Bounds, a: number[]): void {
  addPoint(b, a[0]!, a[1]!);
  addPoint(b, a[2]!, a[3]!);
}

function addTriangleBounds(b: Bounds, a: number[]): void {
  addPoint(b, a[0]!, a[1]!);
  addPoint(b, a[2]!, a[3]!);
  addPoint(b, a[4]!, a[5]!);
}

function addRectBounds(b: Bounds, a: number[]): void {
  addPoint(b, a[0]!, a[1]!);
  addPoint(b, a[0]! + a[2]!, a[1]! + a[3]!);
}

const SHAPE_BOUNDS: Record<string, (b: Bounds, a: number[]) => void> = {
  fillCircle: addCircleBounds,
  strokeCircle: addCircleBounds,
  lineBetween: addLineBounds,
  fillTriangle: addTriangleBounds,
  fillRect: addRectBounds,
  fillRoundedRect: addRectBounds,
  strokeRoundedRect: addRectBounds,
};

function drawnBounds(g: FakeGameObject): Bounds {
  const b: Bounds = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  };
  for (const [method, rawArgs] of g.calls) {
    const add = SHAPE_BOUNDS[method];
    if (add) add(b, rawArgs as number[]);
  }
  return b;
}

afterEach(() => applyDefenseMaps(mapsFile));
afterAll(() => applyDefenseMaps(mapsFile));

function assertMarkerLayout(
  map: (typeof maps.maps)[number],
  wallSide: "north" | "south",
): void {
  applyDefenseMapLayout(map.field, map.obstacles, map.art, {
    ...map.gameplay,
    wallSide,
  });
  const band = defenseWallBandLayout();
  const gate = defenseGateSpan();
  const placements = wallDefenseMarkerPlacements(layoutInput(), allActive);
  expect(new Set(placements.map((p) => p.kind))).toEqual(new Set(WALL_KINDS));
  for (const kind of ["sentry", "scorpion"] as const) {
    const xs = placements.filter((p) => p.kind === kind).map((p) => p.x);
    expect(xs).toHaveLength(2);
    expect(xs.some((x) => x < gate.leftX)).toBe(true);
    expect(xs.some((x) => x > gate.rightX)).toBe(true);
  }
  for (const p of placements) {
    expect(p.x).toBeGreaterThanOrEqual(band.leftX);
    expect(p.x).toBeLessThanOrEqual(band.leftX + band.width);
    expect(p.y).toBeGreaterThanOrEqual(band.topY);
    expect(p.y).toBeLessThanOrEqual(band.topY + band.tileSize);
    if (p.kind === "rally" || p.kind === "beacon") {
      expect(p.x).toBeCloseTo(gate.centerX);
    } else {
      expect(p.x < gate.leftX || p.x > gate.rightX).toBe(true);
    }
  }
}

describe("wall defense markers", () => {
  it("places every marker inside the wall band on every map and wall side", () => {
    for (const map of maps.maps) {
      for (const wallSide of ["north", "south"] as const) {
        assertMarkerLayout(map, wallSide);
      }
    }
  });

  it("draws marker pixels inside the band on every map and wall side", () => {
    for (const map of maps.maps) {
      for (const wallSide of ["north", "south"] as const) {
        applyDefenseMapLayout(map.field, map.obstacles, map.art, {
          ...map.gameplay,
          wallSide,
        });
        const band = defenseWallBandLayout();
        const scene = fakeScene();
        const register = vi.fn();
        const depth = wallDefenseMarkerDepth(wallSide === "south");
        const g = drawWallDefenseMarkers({
          ...layoutInput(),
          scene: asScene(scene),
          active: allActive,
          depth,
          registerWorldDraw: register,
        });
        expect(g).not.toBeNull();
        expect(register).toHaveBeenCalledWith(g);
        const fake = g as unknown as FakeGameObject;
        expect(fake.last("setDepth")).toEqual([depth]);
        expect(fake.last("setName")).toEqual([WALL_DEFENSE_MARKERS_NAME]);
        const bounds = drawnBounds(fake);
        expect(bounds.minX).toBeGreaterThanOrEqual(band.leftX - 0.01);
        expect(bounds.maxX).toBeLessThanOrEqual(band.leftX + band.width + 0.01);
        expect(bounds.minY).toBeGreaterThanOrEqual(band.topY - 0.01);
        expect(bounds.maxY).toBeLessThanOrEqual(
          band.topY + band.tileSize + 0.01,
        );
      }
    }
  });

  it("shows only the markers unlocked at the wall level", () => {
    applyDefenseMaps(mapsFile, "night-road");
    const layout = layoutInput();
    const at = (level: number) =>
      wallDefenseMarkerPlacements(
        layout,
        new Set(activeWallDefensesAtLevel(level).map((d) => d.id)),
      );

    expect(at(0)).toEqual([]);
    expect(at(1).map((p) => p.kind)).toEqual(["sentry", "sentry"]);
    const level5 = new Set(at(5).map((p) => p.kind));
    expect(level5).toEqual(new Set(["sentry", "pitch", "scorpion", "ward"]));
    const level8 = new Set(at(8).map((p) => p.kind));
    expect(level8.has("beacon")).toBe(false);
    expect(level8.has("rally")).toBe(true);
    expect(level8.has("brazier")).toBe(true);
    // Scorched Ground is a ground strip, not a wall-band marker.
    expect(level8.has("scorched_ground" as WallDefenseMarkerKind)).toBe(false);
    const level10 = at(10);
    expect(level10).toHaveLength(12);
    expect(level10.filter((p) => p.kind === "rally")).toHaveLength(1);
    expect(level10.filter((p) => p.kind === "beacon")).toHaveLength(1);
  });

  it("creates no marker graphics when no wall defense is unlocked", () => {
    applyDefenseMaps(mapsFile, "night-road");
    const scene = fakeScene();
    const register = vi.fn();
    const g = drawWallDefenseMarkers({
      ...layoutInput(),
      scene: asScene(scene),
      active: new Set(),
      depth: wallDefenseMarkerDepth(false),
      registerWorldDraw: register,
    });
    expect(g).toBeNull();
    expect(register).not.toHaveBeenCalled();
    expect(scene.made("graphics")).toHaveLength(0);
  });

  it("DefenseWallDefenses draws markers at the band depth for a south wall", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const scene = fakeScene();
    const register = vi.fn();
    new DefenseWallDefenses({
      scene: asScene(scene),
      registry: scene.registry as unknown as Phaser.Data.DataManager,
      enemies: () => [],
      enemySpellStatus: new EnemySpellStatusMap(),
      wallLevel: 10,
      wallHp: () => 100,
      wallHpStart: 100,
      wu: (n) => n,
      registerWorldDraw: register,
    });
    const marker = scene
      .made("graphics")
      .find((g) =>
        g
          .callsTo("setName")
          .some((args) => args[0] === WALL_DEFENSE_MARKERS_NAME),
      );
    expect(marker).toBeDefined();
    expect(marker!.last("setDepth")).toEqual([wallDefenseMarkerDepth(true)]);
    expect(register).toHaveBeenCalledWith(marker);
  });
});
