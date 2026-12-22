import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { WallDefenseId } from "../../wallDefenses/wallDefenseTypes";

/** Name of the wall-band marker Graphics object, for scene inspection. */
export const WALL_DEFENSE_MARKERS_NAME = "wallDefenseMarkers";

export type WallDefenseMarkerKind =
  | "sentry"
  | "pitch"
  | "scorpion"
  | "ward"
  | "brazier"
  | "rally"
  | "beacon";

export type WallDefenseMarkerPlacement = {
  kind: WallDefenseMarkerKind;
  x: number;
  y: number;
};

export type WallDefenseMarkerLayout = {
  leftX: number;
  topY: number;
  width: number;
  tileSize: number;
  gateLeftX: number;
  gateRightX: number;
  gateCenterX: number;
};

export type WallDefenseMarkersInput = WallDefenseMarkerLayout & {
  scene: Phaser.Scene;
  active: ReadonlySet<WallDefenseId>;
  depth: number;
  /** Kinds drawn by their own sprites instead of a marker (e.g. sentry, pitch). */
  skipKinds?: ReadonlySet<WallDefenseMarkerKind>;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
};

/** Markers on a south wall go just above the wall band's front layer. */
export function wallDefenseMarkerDepth(southWall: boolean): number {
  return (southWall ? DEFENSE_RENDER_DEPTH.wallBandFront : 0) + 0.1;
}

const SIDE_SLOTS = 4;
const HIGH_Y = 0.28;
const MID_Y = 0.5;
const LOW_Y = 0.72;
const RALLY_Y = 0.3;
const BEACON_Y = 0.72;
/** Markers are authored for the 60 wu band and scale with the world scale. */
const AUTHORED_BAND_WU = 60;

type SideWing = {
  gateEdgeX: number;
  wing: number;
  direction: -1 | 1;
};

function addSideMarkers(
  out: WallDefenseMarkerPlacement[],
  side: SideWing,
  active: ReadonlySet<WallDefenseId>,
  tileSize: number,
  rows: { high: number; mid: number; low: number },
): void {
  const margin = Math.min(tileSize * 0.22, side.wing * 0.2);
  const usable = Math.max(0, side.wing - margin * 2);
  const xAt = (slot: number): number =>
    side.gateEdgeX +
    side.direction * (margin + usable * ((slot + 0.5) / SIDE_SLOTS));
  if (active.has("wall_sentry")) {
    out.push({ kind: "sentry", x: xAt(0), y: rows.high });
  }
  if (active.has("wall_scorpion")) {
    out.push({ kind: "scorpion", x: xAt(0), y: rows.low });
  }
  if (active.has("pitch_spouts")) {
    out.push({ kind: "pitch", x: xAt(1), y: rows.mid });
  }
  if (active.has("ward_stones")) {
    out.push({ kind: "ward", x: xAt(2), y: rows.mid });
  }
  if (active.has("witchfire_braziers")) {
    out.push({ kind: "brazier", x: xAt(3), y: rows.mid });
  }
}

/**
 * Marker anchors for the unlocked wall-mounted defenses. Scorched Ground is a
 * ground strip, so it has no wall-band marker. Twin sentries and scorpions sit
 * on both sides of the gate; the rally banner and beacon sit on the gate.
 */
export function wallDefenseMarkerPlacements(
  layout: WallDefenseMarkerLayout,
  active: ReadonlySet<WallDefenseId>,
): WallDefenseMarkerPlacement[] {
  const out: WallDefenseMarkerPlacement[] = [];
  const leftWing = layout.gateLeftX - layout.leftX;
  const rightWing = layout.leftX + layout.width - layout.gateRightX;
  const rows = {
    high: layout.topY + layout.tileSize * HIGH_Y,
    mid: layout.topY + layout.tileSize * MID_Y,
    low: layout.topY + layout.tileSize * LOW_Y,
  };
  addSideMarkers(
    out,
    { gateEdgeX: layout.gateLeftX, wing: leftWing, direction: -1 },
    active,
    layout.tileSize,
    rows,
  );
  addSideMarkers(
    out,
    { gateEdgeX: layout.gateRightX, wing: rightWing, direction: 1 },
    active,
    layout.tileSize,
    rows,
  );
  if (active.has("rallying_cry")) {
    out.push({
      kind: "rally",
      x: layout.gateCenterX,
      y: layout.topY + layout.tileSize * RALLY_Y,
    });
  }
  if (active.has("beacon_flare")) {
    out.push({
      kind: "beacon",
      x: layout.gateCenterX,
      y: layout.topY + layout.tileSize * BEACON_Y,
    });
  }
  return out;
}

function drawSentry(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  g.fillStyle(0x14100c, 0.8).fillCircle(x, y, 9 * s);
  g.lineStyle(2 * s, 0xd9b36c, 0.95).strokeCircle(x, y, 9 * s);
  g.lineStyle(2.2 * s, 0xc99752, 1);
  g.lineBetween(x - 6 * s, y, x + 5 * s, y);
  g.lineBetween(x - 5 * s, y - 5 * s, x, y);
  g.lineBetween(x - 5 * s, y + 5 * s, x, y);
  g.fillStyle(0xdfe8f2, 1).fillTriangle(
    x + 6 * s,
    y,
    x + 2.5 * s,
    y - 2 * s,
    x + 2.5 * s,
    y + 2 * s,
  );
}

function drawPitch(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  for (const dy of [-6 * s, 6 * s]) {
    g.fillStyle(0x0c0907, 0.92).fillCircle(x, y + dy, 3.4 * s);
    g.lineStyle(1.5 * s, 0xb57638, 0.95).strokeCircle(x, y + dy, 3.6 * s);
  }
  g.fillStyle(0xd9862e, 0.85).fillRect(x - 1 * s, y + 1 * s, 2 * s, 4 * s);
}

function drawScorpion(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  g.fillStyle(0x14100c, 0.8).fillCircle(x, y, 9 * s);
  g.lineStyle(2 * s, 0xcf6a3f, 0.95).strokeCircle(x, y, 9 * s);
  g.lineStyle(2.4 * s, 0xe0a05a, 1);
  g.lineBetween(x - 5 * s, y + 1 * s, x + 2 * s, y + 1 * s);
  g.fillStyle(0xf2c27a, 1).fillTriangle(
    x + 6 * s,
    y + 1 * s,
    x + 1.5 * s,
    y - 2.5 * s,
    x + 1.5 * s,
    y + 4.5 * s,
  );
  g.lineStyle(2 * s, 0xe06b3d, 1);
  g.lineBetween(x - 5 * s, y + 1 * s, x - 6 * s, y - 4 * s);
  g.lineBetween(x - 6 * s, y - 4 * s, x - 2 * s, y - 6 * s);
  g.fillStyle(0xe06b3d, 1).fillTriangle(
    x - 2 * s,
    y - 6 * s,
    x + 1 * s,
    y - 7 * s,
    x - 1 * s,
    y - 4 * s,
  );
}

function drawWard(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  g.fillStyle(0x39434c, 0.96).fillRoundedRect(
    x - 7 * s,
    y - 8 * s,
    14 * s,
    16 * s,
    3 * s,
  );
  g.lineStyle(1.4 * s, 0xa8dceb, 0.9).strokeRoundedRect(
    x - 7 * s,
    y - 8 * s,
    14 * s,
    16 * s,
    3 * s,
  );
  g.lineStyle(1.5 * s, 0xd3f4ff, 0.95);
  g.lineBetween(x - 3 * s, y + 4 * s, x, y - 4 * s);
  g.lineBetween(x, y - 4 * s, x + 3 * s, y + 1 * s);
  g.lineBetween(x + 3 * s, y + 1 * s, x, y + 4 * s);
}

function drawBrazier(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  g.fillStyle(0x6fe08a, 0.16).fillCircle(x, y - 1 * s, 10 * s);
  g.fillStyle(0x1b1511, 0.96);
  g.fillTriangle(
    x - 8 * s,
    y + 2 * s,
    x + 8 * s,
    y + 2 * s,
    x + 4 * s,
    y + 8 * s,
  );
  g.fillTriangle(
    x - 8 * s,
    y + 2 * s,
    x + 4 * s,
    y + 8 * s,
    x - 4 * s,
    y + 8 * s,
  );
  g.lineStyle(1.4 * s, 0xcdb27a, 0.9).lineBetween(
    x - 8 * s,
    y + 2 * s,
    x + 8 * s,
    y + 2 * s,
  );
  g.fillStyle(0x62e07b, 0.95).fillTriangle(
    x - 5 * s,
    y + 1 * s,
    x + 5 * s,
    y + 1 * s,
    x - 1 * s,
    y - 10 * s,
  );
  g.fillStyle(0xd8ff9a, 0.95).fillTriangle(
    x - 2 * s,
    y + 1 * s,
    x + 3 * s,
    y + 1 * s,
    x + 1 * s,
    y - 6 * s,
  );
}

function drawRally(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  g.lineStyle(2.2 * s, 0x2a1a12, 0.9).lineBetween(
    x - 6 * s,
    y - 9 * s,
    x - 6 * s,
    y + 9 * s,
  );
  g.lineStyle(1.2 * s, 0xd9b36c, 1).lineBetween(
    x - 5 * s,
    y - 9 * s,
    x - 5 * s,
    y + 8 * s,
  );
  g.fillStyle(0xb8322f, 0.96).fillTriangle(
    x - 5 * s,
    y - 8 * s,
    x + 8 * s,
    y - 5 * s,
    x - 5 * s,
    y + 1 * s,
  );
  g.lineStyle(1 * s, 0xf0c66a, 0.95);
  g.lineBetween(x - 5 * s, y - 8 * s, x + 8 * s, y - 5 * s);
  g.lineBetween(x - 5 * s, y - 8 * s, x - 5 * s, y + 1 * s);
}

function drawBeacon(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  s: number,
): void {
  g.fillStyle(0xffd45a, 0.18).fillCircle(x, y, 10 * s);
  g.fillStyle(0x211810, 0.96).fillRoundedRect(
    x - 5 * s,
    y - 8 * s,
    10 * s,
    16 * s,
    4 * s,
  );
  g.lineStyle(1.3 * s, 0xa77a3f, 0.95).strokeRoundedRect(
    x - 5 * s,
    y - 8 * s,
    10 * s,
    16 * s,
    4 * s,
  );
  g.fillStyle(0xffe27a, 1).fillCircle(x, y, 3.6 * s);
  g.lineStyle(1.4 * s, 0xffe27a, 0.95);
  g.lineBetween(x - 8 * s, y, x - 5 * s, y);
  g.lineBetween(x + 5 * s, y, x + 8 * s, y);
  g.lineBetween(x, y - 11 * s, x, y - 8 * s);
  g.lineBetween(x, y + 8 * s, x, y + 11 * s);
}

function drawMarker(
  g: Phaser.GameObjects.Graphics,
  marker: WallDefenseMarkerPlacement,
  s: number,
): void {
  switch (marker.kind) {
    case "sentry":
      drawSentry(g, marker.x, marker.y, s);
      return;
    case "pitch":
      drawPitch(g, marker.x, marker.y, s);
      return;
    case "scorpion":
      drawScorpion(g, marker.x, marker.y, s);
      return;
    case "ward":
      drawWard(g, marker.x, marker.y, s);
      return;
    case "brazier":
      drawBrazier(g, marker.x, marker.y, s);
      return;
    case "rally":
      drawRally(g, marker.x, marker.y, s);
      return;
    case "beacon":
      drawBeacon(g, marker.x, marker.y, s);
  }
}

/** Draw the wall-band markers for the unlocked defenses in one batch. */
export function drawWallDefenseMarkers(
  input: WallDefenseMarkersInput,
): Phaser.GameObjects.Graphics | null {
  const placements = wallDefenseMarkerPlacements(input, input.active).filter(
    (p) => !input.skipKinds?.has(p.kind),
  );
  if (placements.length === 0) return null;
  const g = input.scene.add.graphics();
  g.setDepth(input.depth);
  g.setName(WALL_DEFENSE_MARKERS_NAME);
  const scale = input.tileSize / AUTHORED_BAND_WU;
  for (const marker of placements) drawMarker(g, marker, scale);
  input.registerWorldDraw(g);
  return g;
}
