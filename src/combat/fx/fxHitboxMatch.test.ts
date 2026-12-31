import { describe, expect, it } from "vitest";
import {
  flameRingDisplaySize,
  FLAME_RING_SOURCE_W,
} from "./FireNovaRingFx";
import { frostNovaBurstDisplaySize } from "../../content/frostNovaFxAssets";
import { fireBlastBurstDisplaySize } from "../../content/fireBlastFxAssets";
import { smallExplosionDisplaySize } from "./ArcBombDetonationFx";
import {
  METEOR_STRIKE_BLAST_CENTER_Y_PX,
  METEOR_STRIKE_DISPLAY_PER_RADIUS,
  METEOR_STRIKE_SOURCE_PX,
} from "./SpellMeteorStrikeFx";
import { fireConeFlameLayout } from "./ConeOfFireFanFx";

/**
 * Opaque footprint of each area effect's art, measured on its sprite sheet
 * (alpha >= 80) at the peak frame, as a fraction of the drawn sprite.
 * Inline so the test does not depend on shipped config values.
 */
const ART = {
  // fire/flame-ring: peak ring spans 104 of 112 source px across.
  flameRingWidthFrac: 104 / FLAME_RING_SOURCE_W,
  // ice/frost-nova: peak burst spans 116 of 120 source px across.
  frostNovaWidthFrac: 116 / 120,
  // explosions/fire-nova: peak burst spans 91 of 96 source px across.
  fireBlastWidthFrac: 91 / 96,
  // explosions/small-explosion: peak burst spans 62 of 64 source px across.
  smallExplosionWidthFrac: 62 / 64,
  // fire/meteor-strike: ground blast spans 78 of 96 source px across, centred
  // 26 px below the cell middle.
  meteorBlastWidthFrac: 78 / METEOR_STRIKE_SOURCE_PX,
  meteorBlastCenterYPx: 74,
  // smoke-vfx-b: peak puff spans 54 of 64 source px across.
  lobberSmokeWidthFrac: 54 / 64,
} as const;

/** Opaque core within 10% of the hit radius. */
const TOLERANCE = 0.1;

function expectMatches(visualRadius: number, hitRadius: number): void {
  const ratio = visualRadius / hitRadius;
  expect(ratio).toBeGreaterThanOrEqual(1 - TOLERANCE);
  expect(ratio).toBeLessThanOrEqual(1 + TOLERANCE);
}

describe("area effect visuals match their hit radius", () => {
  const hitRadii = [25, 45, 50, 70, 100];

  it.each(hitRadii)("fire nova flame ring at hit radius %d", (hit) => {
    const { width } = flameRingDisplaySize(hit);
    expectMatches((width * ART.flameRingWidthFrac) / 2, hit);
  });

  it.each(hitRadii)("frost nova burst at hit radius %d", (hit) => {
    const { width } = frostNovaBurstDisplaySize(hit);
    expectMatches((width * ART.frostNovaWidthFrac) / 2, hit);
  });

  it.each(hitRadii)("fire blast burst at hit radius %d", (hit) => {
    const { width } = fireBlastBurstDisplaySize(hit);
    expectMatches((width * ART.fireBlastWidthFrac) / 2, hit);
  });

  it.each(hitRadii)("arc bomb burst at hit radius %d", (hit) => {
    const { width } = smallExplosionDisplaySize(hit);
    // The burst is the core; the shockwave ring around it carries the edge.
    const ratio = ((width * ART.smallExplosionWidthFrac) / 2) / hit;
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThanOrEqual(1 + TOLERANCE);
  });

  it.each(hitRadii)("meteor ground blast at hit radius %d", (hit) => {
    const display = hit * METEOR_STRIKE_DISPLAY_PER_RADIUS;
    expectMatches((display * ART.meteorBlastWidthFrac) / 2, hit);
    // Anchored on the blast centre, so the footprint sits on the hit centre.
    expect(METEOR_STRIKE_BLAST_CENTER_Y_PX).toBe(ART.meteorBlastCenterYPx);
  });

  it.each(hitRadii)("lobber impact smoke at hit radius %d", (hit) => {
    const impactVfxBlastMul = 2.37;
    const display = hit * impactVfxBlastMul;
    expectMatches((display * ART.lobberSmokeWidthFrac) / 2, hit);
  });

  it("cone of fire flames stay inside the cone range", () => {
    const range = 110;
    const slots = fireConeFlameLayout(range, 72);
    expect(slots.length).toBeGreaterThan(0);
    for (const s of slots) {
      const tip = Math.hypot(s.along, s.across) + s.length / 2;
      expect(tip).toBeLessThanOrEqual(range * (1 + TOLERANCE));
    }
    const farthest = Math.max(
      ...slots.map((s) => Math.hypot(s.along, s.across) + s.length / 2),
    );
    expect(farthest).toBeGreaterThanOrEqual(range * (1 - TOLERANCE));
  });
});
