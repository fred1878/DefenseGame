import { describe, expect, it } from "vitest";
import {
  palisadeConnectTexture,
  structureBodyTexture,
  structureTierTint,
  turretFacingRow,
} from "./structureAssets";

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

describe("structureBodyTexture", () => {
  it("has a body for every shipped type", () => {
    for (const t of [
      "palisade",
      "spike_trap",
      "tar_pit",
      "powder_keg",
      "arrow_turret",
      "ballista",
    ] as const) {
      expect(structureBodyTexture(t, 1)).toBeTruthy();
    }
  });

  it("draws a linked palisade from its connection variant", () => {
    expect(structureBodyTexture("palisade", 2, 0b0101)).toBe(
      "structure_palisade_l2_c5",
    );
    expect(structureBodyTexture("palisade", 3, 0b1111)).toBe(
      "structure_palisade_l3_c15",
    );
    expect(structureBodyTexture("palisade", 2, 0)).toBe(
      "structure_palisade_l2",
    );
  });
});

describe("palisadeConnectTexture", () => {
  it("names a variant per tier and link mask", () => {
    expect(palisadeConnectTexture(2, 0b0010)).toBe("structure_palisade_l2_c2");
    expect(palisadeConnectTexture(3, 0b1000)).toBe("structure_palisade_l3_c8");
    expect(palisadeConnectTexture(9, 0b0001)).toBe("structure_palisade_l3_c1");
  });

  it("has no variant for level 1, an isolated tile or junk input", () => {
    expect(palisadeConnectTexture(1, 0b1111)).toBeNull();
    expect(palisadeConnectTexture(2, 0)).toBeNull();
    expect(palisadeConnectTexture(Number.NaN, 0b0011)).toBeNull();
  });
});

describe("structureTierTint", () => {
  it("recolours upgraded traps, turrets and the keg, never palisades or L1", () => {
    expect(structureTierTint("arrow_turret", 1)).toBeNull();
    expect(structureTierTint("palisade", 3)).toBeNull();
    const l2 = structureTierTint("ballista", 2);
    const l3 = structureTierTint("powder_keg", 3);
    expect(l2).not.toBeNull();
    expect(l3).not.toBeNull();
    expect(l2).not.toBe(l3);
  });
});
