import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { WallDefenseId } from "../../wallDefenses/wallDefenseTypes";

export type WallDefenseSlotKind =
  | "sentry"
  | "pitch"
  | "scorpion"
  | "ward"
  | "brazier"
  | "rally"
  | "beacon";

export type WallDefenseSlotPlacement = {
  kind: WallDefenseSlotKind;
  x: number;
  y: number;
};

export type WallDefenseSlotLayout = {
  leftX: number;
  topY: number;
  width: number;
  tileSize: number;
  gateLeftX: number;
  gateRightX: number;
  gateCenterX: number;
};

/** Wall-defense sprites on a south wall go just above the wall band's front layer. */
export function wallDefenseSlotDepth(southWall: boolean): number {
  return (southWall ? DEFENSE_RENDER_DEPTH.wallBandFront : 0) + 0.1;
}

const SIDE_SLOTS = 4;
const HIGH_Y = 0.28;
const MID_Y = 0.5;
const LOW_Y = 0.72;
const RALLY_Y = 0.3;
const BEACON_Y = 0.72;

type SideWing = {
  gateEdgeX: number;
  wing: number;
  direction: -1 | 1;
};

function addSideSlots(
  out: WallDefenseSlotPlacement[],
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
 * Sprite anchors for the unlocked wall-mounted defenses. Scorched Ground is a
 * ground strip, so it has no wall-band slot. Twin sentries and scorpions sit
 * on both sides of the gate; the rally banner and beacon sit on the gate.
 */
export function wallDefenseSlotPlacements(
  layout: WallDefenseSlotLayout,
  active: ReadonlySet<WallDefenseId>,
): WallDefenseSlotPlacement[] {
  const out: WallDefenseSlotPlacement[] = [];
  const leftWing = layout.gateLeftX - layout.leftX;
  const rightWing = layout.leftX + layout.width - layout.gateRightX;
  const rows = {
    high: layout.topY + layout.tileSize * HIGH_Y,
    mid: layout.topY + layout.tileSize * MID_Y,
    low: layout.topY + layout.tileSize * LOW_Y,
  };
  addSideSlots(
    out,
    { gateEdgeX: layout.gateLeftX, wing: leftWing, direction: -1 },
    active,
    layout.tileSize,
    rows,
  );
  addSideSlots(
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
