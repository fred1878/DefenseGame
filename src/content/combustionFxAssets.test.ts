import { describe, expect, it } from "vitest";
import {
  COMBUSTION_INCINERATE_SOURCE_SIZE,
  combustionTargetDisplaySize,
} from "./combustionFxAssets";
import { asScene, fakeScene } from "../test/fakeScene";

describe("combustionFxAssets sizing", () => {
  it("sizes the hit sprite to gameplay wu", () => {
    const target = combustionTargetDisplaySize(asScene(fakeScene()));
    expect(target.width).toBeGreaterThanOrEqual(
      COMBUSTION_INCINERATE_SOURCE_SIZE * 0.7,
    );
    expect(target.width).toBe(target.height);
  });
});
