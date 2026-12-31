import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
  applyDefenseMapLayout,
  defenseGateSpan,
  defenseWallBandLayout,
} from "../../config/defense";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { applyDefenseMaps } from "../../core/data/applyDefenseMaps";
import {
  normalizeDefenseMaps,
  type DefenseMapsFileInput,
} from "../../core/data/normalizeDefenseMaps";
import { activeWallDefensesAtLevel } from "../../systems/wallDefenses";
import {
  wallDefenseSlotDepth,
  wallDefenseSlotPlacements,
  type WallDefenseSlotKind,
} from "./WallDefenseSlots";

const mapsFile = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "public/data/defense-maps.json"),
    "utf8",
  ),
) as DefenseMapsFileInput;
const maps = normalizeDefenseMaps(mapsFile);
const allActive = new Set(activeWallDefensesAtLevel(10).map((d) => d.id));
const WALL_KINDS: WallDefenseSlotKind[] = [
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

afterEach(() => applyDefenseMaps(mapsFile));
afterAll(() => applyDefenseMaps(mapsFile));

function assertSlotLayout(
  map: (typeof maps.maps)[number],
  wallSide: "north" | "south",
): void {
  applyDefenseMapLayout(map.field, map.obstacles, map.art, {
    ...map.gameplay,
    wallSide,
  });
  const band = defenseWallBandLayout();
  const gate = defenseGateSpan();
  const placements = wallDefenseSlotPlacements(layoutInput(), allActive);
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

describe("wall defense slots", () => {
  it("places every sprite slot inside the wall band on every map and wall side", () => {
    for (const map of maps.maps) {
      for (const wallSide of ["north", "south"] as const) {
        assertSlotLayout(map, wallSide);
      }
    }
  });

  it("returns only the slots unlocked at the wall level", () => {
    applyDefenseMaps(mapsFile, "night-road");
    const layout = layoutInput();
    const at = (level: number) =>
      wallDefenseSlotPlacements(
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
    // Scorched Ground is a ground strip, not a wall-band slot.
    expect(level8.has("scorched_ground" as WallDefenseSlotKind)).toBe(false);
    const level10 = at(10);
    expect(level10).toHaveLength(12);
    expect(level10.filter((p) => p.kind === "rally")).toHaveLength(1);
    expect(level10.filter((p) => p.kind === "beacon")).toHaveLength(1);
  });

  it("puts south-wall sprites above the wall band front layer", () => {
    expect(wallDefenseSlotDepth(false)).toBe(0.1);
    expect(wallDefenseSlotDepth(true)).toBe(
      DEFENSE_RENDER_DEPTH.wallBandFront + 0.1,
    );
    expect(wallDefenseSlotDepth(true)).toBeGreaterThan(
      wallDefenseSlotDepth(false),
    );
  });
});
