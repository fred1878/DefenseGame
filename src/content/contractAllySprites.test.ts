import { describe, expect, it } from "vitest";
import {
  contractAllyDisplaySize,
  contractAllyFacingTexture,
  contractAllyOctant,
  contractAllySpawnTexture,
  contractAllySpriteSheet,
  type ContractAllySpriteSheet,
} from "./contractAllySprites";

const SHEET: ContractAllySpriteSheet = {
  allyId: "militia-captain",
  textureKey: "ally_militia_captain",
  displaySize: 96,
};

describe("contractAllySprites", () => {
  it("falls back to the combat template until a sheet is registered", () => {
    expect(contractAllySpriteSheet("militia-captain")).toBeUndefined();
    expect(contractAllySpawnTexture("militia-captain", "enemy_bruiser")).toBe(
      "enemy_bruiser",
    );
    expect(contractAllyDisplaySize("militia-captain", 80)).toBe(80);
    expect(contractAllyFacingTexture("militia-captain", 0)).toBeUndefined();
  });

  it("reads a registered 8-dir sheet by ally id and facing", () => {
    expect(contractAllySpriteSheet("militia-captain", [SHEET])).toEqual(SHEET);
    expect(
      contractAllySpawnTexture("militia-captain", "enemy_bruiser", [SHEET]),
    ).toBe("ally_militia_captain_s");
    expect(contractAllyDisplaySize("militia-captain", 80, [SHEET])).toBe(96);
    expect(contractAllyFacingTexture("militia-captain", 0, [SHEET])).toBe(
      "ally_militia_captain_e",
    );
    expect(
      contractAllyFacingTexture("chapel-medic", 0, [SHEET]),
    ).toBeUndefined();
  });

  it("maps facing angles onto octants, including wrap", () => {
    expect(contractAllyOctant(0)).toBe("e");
    expect(contractAllyOctant(Math.PI / 2)).toBe("s");
    expect(contractAllyOctant(Math.PI)).toBe("w");
    expect(contractAllyOctant(-Math.PI / 2)).toBe("n");
    expect(contractAllyOctant(Math.PI * 2)).toBe("e");
  });
});
