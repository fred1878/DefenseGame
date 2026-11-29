import { describe, expect, it } from "vitest";
import {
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
