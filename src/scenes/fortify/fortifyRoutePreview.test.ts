import { describe, expect, it } from "vitest";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import { useStructuresFixture } from "../../test/structuresFixture";
import {
  computeFortifyRoutePreview,
  formatRoutePreviewSummary,
  GHOST_BREACH_UID,
} from "./fortifyRoutePreview";

useStructuresFixture();

function palisade(uid: string, tileX: number, tileY: number): PlacedStructure {
  return { uid, typeId: "palisade", tileX, tileY, level: 1, hp: 120 };
}

function spike(uid: string, tileX: number, tileY: number): PlacedStructure {
  return {
    uid,
    typeId: "spike_trap",
    tileX,
    tileY,
    level: 1,
    hp: 0,
    charges: 12,
  };
}

describe("fortifyRoutePreview", () => {
  it("computes direct baseline paths on an empty field", () => {
    const cfg = getStructuresConfig();
    const preview = computeFortifyRoutePreview({ cfg, structures: [] });
    expect(preview.lanes).toHaveLength(3);
    expect(preview.detourPct).toBe(0);
    expect(preview.breachCount).toBe(0);
    expect(preview.isGhostPreview).toBe(false);
    expect(preview.trapsOnRoute.size).toBe(0);
  });

  it("shows a detour and detects a spike trap placed in the funnel gap", () => {
    const cfg = getStructuresConfig();
    // Barricade across cols 0..5 on row 10, leaving a gap at cols 6..8 with a spike at col 6.
    const structures: PlacedStructure[] = [
      palisade("p0", 0, 10),
      palisade("p1", 1, 10),
      palisade("p2", 2, 10),
      palisade("p3", 3, 10),
      palisade("p4", 4, 10),
      palisade("p5", 5, 10),
      spike("t1", 6, 10),
    ];
    const preview = computeFortifyRoutePreview({ cfg, structures });
    expect(preview.breachCount).toBe(0);
    expect(preview.detourPct).toBeGreaterThan(0);
    expect(preview.trapsOnRoute.has("t1")).toBe(true);
  });

  it("detects a breach when a full row is sealed", () => {
    const cfg = getStructuresConfig();
    const structures: PlacedStructure[] = [];
    for (let x = 0; x < 9; x++) {
      structures.push(palisade(`p${x}`, x, 10));
    }
    const preview = computeFortifyRoutePreview({ cfg, structures });
    expect(preview.breachCount).toBe(3);
    for (const lane of preview.lanes) {
      expect(lane.breach).not.toBeNull();
      expect(lane.breach!.tileY).toBe(10);
    }
  });

  it("previews a hypothetical solid ghost without mutating structures", () => {
    const cfg = getStructuresConfig();
    // 8 palisades leaving only col 8 open; hovering a palisade at col 8 seals the row.
    const structures: PlacedStructure[] = [];
    for (let x = 0; x < 8; x++) {
      structures.push(palisade(`p${x}`, x, 10));
    }
    const ghostPreview = computeFortifyRoutePreview({
      cfg,
      structures,
      ghost: { typeId: "palisade", level: 1, tileX: 8, tileY: 10 },
    });
    expect(ghostPreview.isGhostPreview).toBe(true);
    expect(ghostPreview.breachCount).toBe(3);
    expect(
      ghostPreview.lanes.some(
        (l) => l.breach?.uid === GHOST_BREACH_UID || l.breach !== null,
      ),
    ).toBe(true);

    // Non-solid ghost (spike_trap) does not mark isGhostPreview.
    const trapGhost = computeFortifyRoutePreview({
      cfg,
      structures,
      ghost: { typeId: "spike_trap", level: 1, tileX: 8, tileY: 10 },
    });
    expect(trapGhost.isGhostPreview).toBe(false);
  });

  it("excludes movingUid so dragging a blocking wall widens a 1-tile gap into a walkable 2-tile funnel", () => {
    const cfg = getStructuresConfig();
    // Cols 0..3 and 5..8 blocked (1-tile gap at col 4 is too narrow for nav clearance).
    const structures: PlacedStructure[] = [];
    for (let x = 0; x < 9; x++) {
      if (x === 4) continue;
      structures.push(palisade(`p${x}`, x, 10));
    }
    const before = computeFortifyRoutePreview({ cfg, structures });
    expect(before.breachCount).toBe(3);

    // Dragging p5 away opens a 2-tile funnel (cols 4..5), so enemies detour instead of breaching.
    const moved = computeFortifyRoutePreview({
      cfg,
      structures,
      movingUid: "p5",
      ghost: { typeId: "palisade", level: 1, tileX: 0, tileY: 12 },
    });
    expect(moved.breachCount).toBe(0);
    expect(moved.detourPct).toBeGreaterThan(0);
  });

  it("formats clear route summary strings", () => {
    const cfg = getStructuresConfig();
    const direct = computeFortifyRoutePreview({ cfg, structures: [] });
    expect(formatRoutePreviewSummary(direct, 0)).toBe("Route: direct path");

    const fullRow: PlacedStructure[] = [];
    for (let x = 0; x < 9; x++) fullRow.push(palisade(`p${x}`, x, 10));
    const blocked = computeFortifyRoutePreview({ cfg, structures: fullRow });
    expect(formatRoutePreviewSummary(blocked, 0)).toContain("will breach");

    const summaryWithDetour = formatRoutePreviewSummary(
      {
        lanes: direct.lanes,
        detourPct: 24,
        breachCount: 0,
        isGhostPreview: true,
        trapsOnRoute: new Set(["t1", "t2"]),
      },
      1,
    );
    expect(summaryWithDetour).toBe(
      "Preview: +24% detour · 2 traps on path · 1 choke",
    );
  });
});
