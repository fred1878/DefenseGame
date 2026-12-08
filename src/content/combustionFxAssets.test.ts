import { describe, expect, it } from "vitest";
import {
  COMBUSTION_INCINERATE_SOURCE_SIZE,
  COMBUSTION_SPLASH_SOURCE_RADIUS_PX,
  combustionSplashDisplaySize,
  combustionTargetDisplaySize,
} from "./combustionFxAssets";
import { asScene, fakeScene } from "../test/fakeScene";

describe("combustionFxAssets sizing", () => {
  it("scales splash to blast radius and target to gameplay wu", () => {
    const splash = combustionSplashDisplaySize(64);
    expect(splash.width).toBe(COMBUSTION_INCINERATE_SOURCE_SIZE * 2);
    const scene = asScene(fakeScene({ registry: { worldScale: 1 } }));
    const target = combustionTargetDisplaySize(scene);
    expect(target.width).toBeGreaterThanOrEqual(
      COMBUSTION_INCINERATE_SOURCE_SIZE * 0.7,
    );
    expect(COMBUSTION_SPLASH_SOURCE_RADIUS_PX).toBe(32);
  });
});
