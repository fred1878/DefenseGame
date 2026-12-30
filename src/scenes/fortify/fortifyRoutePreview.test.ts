import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import {
  applyDefenseMapLayout,
  defenseFieldTiles,
  defenseMapArt,
  defenseMapGameplay,
  defenseObstaclePlacements,
  type DefenseMapArt,
} from "../../config/defense";
import { createNewSave } from "../../core/save/GameState";
import { FortifyController } from "../../structures/fortifyController";
import { getStructuresConfig } from "../../structures/structuresConfig";
import type { PlacedStructure } from "../../structures/structureTypes";
import { useStructuresFixture } from "../../test/structuresFixture";
import {
  computeFortifyRoutePreview,
  formatRoutePreviewSummary,
  GHOST_BREACH_UID,
} from "./fortifyRoutePreview";
import { fortifyCardView } from "./fortifySceneView";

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

    const trapGhost = computeFortifyRoutePreview({
      cfg,
      structures,
      ghost: { typeId: "spike_trap", level: 1, tileX: 8, tileY: 10 },
    });
    expect(trapGhost.isGhostPreview).toBe(false);
  });

  it("excludes movingUid so dragging a blocking wall widens a 1-tile gap into a walkable 2-tile funnel", () => {
    const cfg = getStructuresConfig();
    const structures: PlacedStructure[] = [];
    for (let x = 0; x < 9; x++) {
      if (x === 4) continue;
      structures.push(palisade(`p${x}`, x, 10));
    }
    const before = computeFortifyRoutePreview({ cfg, structures });
    expect(before.breachCount).toBe(3);

    const moved = computeFortifyRoutePreview({
      cfg,
      structures,
      movingUid: "p5",
      ghost: { typeId: "palisade", level: 1, tileX: 0, tileY: 12 },
    });
    expect(moved.breachCount).toBe(0);
    expect(moved.detourPct).toBeGreaterThan(0);
  });

  it("formats clear route summary strings including partial breach counts", () => {
    const cfg = getStructuresConfig();
    const direct = computeFortifyRoutePreview({ cfg, structures: [] });
    expect(formatRoutePreviewSummary(direct, 0)).toBe("Route: direct path");

    const fullRow: PlacedStructure[] = [];
    for (let x = 0; x < 9; x++) fullRow.push(palisade(`p${x}`, x, 10));
    const blocked = computeFortifyRoutePreview({ cfg, structures: fullRow });
    expect(formatRoutePreviewSummary(blocked, 0)).toContain("will breach");

    expect(formatRoutePreviewSummary({ ...direct, breachCount: 1 }, 0)).toBe(
      "Route: 1 lane will breach wall",
    );
    expect(
      formatRoutePreviewSummary(
        { ...direct, breachCount: 2, isGhostPreview: true },
        0,
      ),
    ).toBe("Preview: 2 lanes will breach wall");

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
    const singleTrap = formatRoutePreviewSummary(
      {
        lanes: direct.lanes,
        detourPct: 10,
        breachCount: 0,
        isGhostPreview: false,
        trapsOnRoute: new Set(["t1"]),
      },
      0,
    );
    expect(singleTrap).toBe("Route: +10% detour · 1 trap on path");
  });

  it("computes road-entry spawn goals on sides and roads maps and ignores ruined/dead structures", () => {
    const cfg = getStructuresConfig();
    const savedField = defenseFieldTiles();
    const savedObs = defenseObstaclePlacements();
    const savedArt = defenseMapArt();
    const savedGameplay = defenseMapGameplay();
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
    const reg = { get: () => undefined } as unknown as Phaser.Data.DataManager;
    try {
      applyDefenseMapLayout({ cols: 13, rows: 26 }, [], crossroadsArt, {
        enemySpawn: "roads",
        playerStart: "gate",
        wallTarget: "gate",
        gateOnlyWallDamage: true,
        wallSide: "south",
      });
      const pRoads = computeFortifyRoutePreview({
        cfg,
        registry: reg,
        structures: [
          {
            uid: "r1",
            typeId: "palisade",
            tileX: 4,
            tileY: 10,
            level: 1,
            hp: 120,
            ruined: true,
          },
          {
            uid: "d1",
            typeId: "palisade",
            tileX: 5,
            tileY: 10,
            level: 1,
            hp: 0,
          },
          {
            uid: "tr1",
            typeId: "spike_trap",
            tileX: 6,
            tileY: 10,
            level: 1,
            hp: 0,
            charges: 12,
            ruined: true,
          },
        ],
      });
      expect(pRoads.lanes).toHaveLength(3);
      expect(pRoads.breachCount).toBe(0);

      applyDefenseMapLayout({ cols: 13, rows: 26 }, [], crossroadsArt, {
        enemySpawn: "sides",
        playerStart: "gate",
        wallTarget: "gate",
        gateOnlyWallDamage: true,
        wallSide: "south",
      });
      const pSides = computeFortifyRoutePreview({ cfg, structures: [] });
      expect(pSides.lanes).toHaveLength(2);
    } finally {
      applyDefenseMapLayout(
        savedField,
        [...savedObs],
        savedArt ?? undefined,
        savedGameplay,
      );
    }
  });

  it("shows choke bonus detail on fortifyCardView for a flanked spike trap", () => {
    const cfg = getStructuresConfig();
    const base = createNewSave();
    const save = {
      ...base,
      buildings: { ...base.buildings, yard: 2 },
      defense: {
        ...base.defense,
        structures: [
          {
            uid: "w1",
            typeId: "palisade" as const,
            tileX: 2,
            tileY: 8,
            level: 1,
            hp: 120,
          },
          {
            uid: "t1",
            typeId: "spike_trap" as const,
            tileX: 3,
            tileY: 8,
            level: 1,
            hp: 0,
            charges: 12,
          },
          {
            uid: "w2",
            typeId: "palisade" as const,
            tileX: 5,
            tileY: 8,
            level: 1,
            hp: 120,
          },
        ],
      },
    };
    const ctl = new FortifyController(cfg, save, () => {});
    const card = fortifyCardView(ctl, save.defense.structures[1]!, false);
    expect(card.detail).toContain("Choke (+25% dmg, 25% slow)");
  });
});
