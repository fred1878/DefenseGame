import { describe, expect, it } from "vitest";
import {
  facingFrame,
  STRUCTURE_IMAGE_ASSETS,
  STRUCTURE_SHEET_ASSETS,
  structureArtScale,
  structureBodyTexture,
  structureMirrorToFire,
  structureRowFrames,
  structureTurnsToFire,
  turretFacingRow,
  wallConnectTexture,
} from "./structureAssets";
import { getStructuresConfig } from "../structures/structuresConfig";

describe("turretFacingRow", () => {
  it("maps the four compass facings to sheet rows S/E/N/W", () => {
    expect(turretFacingRow(Math.PI / 2)).toBe(0); // +y is south
    expect(turretFacingRow(0)).toBe(1);
    expect(turretFacingRow(-Math.PI / 2)).toBe(2);
    expect(turretFacingRow(Math.PI)).toBe(3);
    expect(turretFacingRow(-Math.PI)).toBe(3);
  });

  it("snaps in-between angles to the nearest facing", () => {
    expect(turretFacingRow(0.4)).toBe(1);
    expect(turretFacingRow(Math.PI / 2 - 0.4)).toBe(0);
    expect(turretFacingRow((3 * Math.PI) / 2 + 0.3)).toBe(2);
  });
});

describe("facingFrame", () => {
  it("indexes a still sheet by its facing row", () => {
    expect(structureRowFrames("structure_ballista")).toBe(1);
    for (const row of [0, 1, 2, 3]) {
      expect(facingFrame("structure_ballista", row)).toBe(row);
    }
  });

  it("walks the frames of the catapult attack row", () => {
    expect(structureRowFrames("structure_catapult")).toBe(6);
    expect(facingFrame("structure_catapult", 0, 0)).toBe(0);
    expect(facingFrame("structure_catapult", 2, 5)).toBe(17);
    expect(facingFrame("structure_catapult", 3, 3)).toBe(21);
  });

  it("walks the frames of the trebuchet attack row", () => {
    expect(structureRowFrames("structure_catapult_l2")).toBe(5);
    expect(facingFrame("structure_catapult_l2", 0, 0)).toBe(0);
    expect(facingFrame("structure_catapult_l2", 2, 4)).toBe(14);
    expect(facingFrame("structure_catapult_l2", 3, 2)).toBe(17);
  });

  it("keeps the heavier ballista still", () => {
    expect(structureRowFrames("structure_ballista_l2")).toBe(1);
    expect(facingFrame("structure_ballista_l2", 2, 0)).toBe(2);
  });
});

describe("structureMirrorToFire", () => {
  it("mirrors the drawn-west art for an eastward shot and leaves it as drawn west", () => {
    expect(structureMirrorToFire(Math.PI)).toBe(false); // west: as drawn
    expect(structureMirrorToFire(0)).toBe(true); // east
    expect(structureMirrorToFire(-Math.PI / 2)).toBe(false); // north
    expect(structureMirrorToFire(Math.PI / 2)).toBe(false); // south
    expect(structureMirrorToFire(-0.4)).toBe(true);
    expect(structureMirrorToFire(Number.NaN)).toBe(false);
  });
});

describe("structureTurnsToFire", () => {
  it("turns the catapult and its trebuchet tier, not the ballista", () => {
    expect(structureTurnsToFire("catapult")).toBe(true);
    expect(structureTurnsToFire("ballista")).toBe(false);
    expect(structureTurnsToFire("arrow_turret")).toBe(false);
  });
});

describe("structureArtScale", () => {
  it("draws the trebuchet at the catapult's pixel scale", () => {
    expect(structureArtScale("structure_catapult_l2")).toBe(80 / 64);
    expect(structureArtScale("structure_catapult")).toBe(1);
    expect(structureArtScale("structure_ballista")).toBe(1);
    expect(structureArtScale("structure_ballista_l2")).toBe(1);
  });
});

describe("structureBodyTexture", () => {
  const types = [
    "palisade",
    "wall",
    "spike_trap",
    "tar_pit",
    "powder_keg",
    "arrow_turret",
    "ballista",
    "catapult",
  ] as const;
  const loaded = new Set<string>([
    ...STRUCTURE_IMAGE_ASSETS.map((a) => a.key),
    ...STRUCTURE_SHEET_ASSETS.map((a) => a.key),
  ]);

  it("names a loaded sprite for every type and tier", () => {
    const cfg = getStructuresConfig();
    for (const t of types) {
      const tiers = cfg.types[t].levels.length;
      const keys = Array.from({ length: tiers }, (_, i) =>
        structureBodyTexture(t, i + 1),
      );
      expect(new Set(keys).size).toBe(tiers);
      for (const key of keys) expect(loaded.has(key)).toBe(true);
    }
  });

  it("clamps a junk level to the tiers it has", () => {
    expect(structureBodyTexture("tar_pit", Number.NaN)).toBe(
      structureBodyTexture("tar_pit", 1),
    );
    expect(structureBodyTexture("tar_pit", 9)).toBe(
      structureBodyTexture("tar_pit", 3),
    );
  });

  it("draws a linked palisade from its connection variant", () => {
    expect(structureBodyTexture("palisade", 2, 0b0101)).toBe(
      "structure_palisade_l2_c5",
    );
    // Two art tiers now: a higher level clamps to the top sprite.
    expect(structureBodyTexture("palisade", 3, 0b1111)).toBe(
      "structure_palisade_l2_c15",
    );
    expect(structureBodyTexture("palisade", 2, 0)).toBe(
      "structure_palisade_l2",
    );
  });

  it("draws a linked wall from its connection variant", () => {
    expect(structureBodyTexture("wall", 1, 0b0101)).toBe("structure_wall_c5");
    expect(structureBodyTexture("wall", 1, 0)).toBe("structure_wall");
  });
});

describe("wallConnectTexture", () => {
  it("names a palisade variant per tier and link mask", () => {
    expect(wallConnectTexture("palisade", 2, 0b0010)).toBe(
      "structure_palisade_l2_c2",
    );
    expect(wallConnectTexture("palisade", 3, 0b1000)).toBe(
      "structure_palisade_l2_c8",
    );
    expect(wallConnectTexture("palisade", 9, 0b0001)).toBe(
      "structure_palisade_l2_c1",
    );
  });

  it("names one variant per link mask for the wall, which has one tier", () => {
    expect(wallConnectTexture("wall", 1, 0b0010)).toBe("structure_wall_c2");
    expect(wallConnectTexture("wall", 1, 0b1111)).toBe("structure_wall_c15");
  });

  it("has no variant for level 1, an isolated tile or a type that is not a wall", () => {
    expect(wallConnectTexture("palisade", 1, 0b1111)).toBeNull();
    expect(wallConnectTexture("palisade", 2, 0)).toBeNull();
    expect(wallConnectTexture("palisade", Number.NaN, 0b0011)).toBeNull();
    expect(wallConnectTexture("wall", 1, 0)).toBeNull();
    expect(wallConnectTexture("arrow_turret", 2, 0b1111)).toBeNull();
  });
});
