import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  E2E_FLAME_RING_VERTICAL_STRETCH_KEY,
  fireNovaRingDurationMs,
  FLAME_RING_PEAK_OUTER_RADIUS_PX,
  FLAME_RING_VERTICAL_DISPLAY_STRETCH,
  flameRingDisplaySize,
  flameRingVerticalStretch,
  showFireNovaRingFx,
} from "./FireNovaRingFx";

function instantNova(partial: Partial<SpellDefinition> = {}): SpellDefinition {
  return {
    id: "fire_nova",
    name: "Fire Nova",
    shortLabel: "Nova",
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 18000,
    channelMs: 0,
    baseDamage: 42,
    blastRadiusWu: 100,
    iconFile: "fire_nova.png",
    damageType: "fire",
    centerOnCaster: true,
    blastKnockbackWu: 0,
    ...partial,
  };
}

describe("fireNovaRingDurationMs", () => {
  it("uses cast + channel when authored", () => {
    expect(
      fireNovaRingDurationMs(instantNova({ castMs: 400, channelMs: 200 }), 200),
    ).toBe(600);
  });

  it("derives duration from radius for instant novas", () => {
    const d = fireNovaRingDurationMs(instantNova(), 120);
    expect(d).toBeGreaterThanOrEqual(360);
    expect(d).toBeLessThanOrEqual(520);
  });
});

describe("flameRingVerticalStretch", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("takes a positive number from the registry in an e2e build", () => {
    vi.stubEnv("VITE_E2E", "true");
    const scene = fakeScene();
    scene.registry.set(E2E_FLAME_RING_VERTICAL_STRETCH_KEY, 2.5);
    expect(flameRingVerticalStretch(asScene(scene))).toBe(2.5);

    // Zero, a string and NaN are all values the guard turns down.
    for (const bad of [0, "2", Number.NaN]) {
      scene.registry.set(E2E_FLAME_RING_VERTICAL_STRETCH_KEY, bad);
      expect(flameRingVerticalStretch(asScene(scene))).toBe(
        FLAME_RING_VERTICAL_DISPLAY_STRETCH,
      );
    }
  });

  it("keeps the display stretch outside an e2e build", () => {
    vi.stubEnv("VITE_E2E", "false");
    const scene = fakeScene();
    scene.registry.set(E2E_FLAME_RING_VERTICAL_STRETCH_KEY, 2.5);
    expect(flameRingVerticalStretch(asScene(scene))).toBe(
      FLAME_RING_VERTICAL_DISPLAY_STRETCH,
    );
  });
});

describe("flameRingDisplaySize", () => {
  it("scales so peak art radius matches blastRadiusPx", () => {
    const blastRadiusPx = 104;
    const { width, height } = flameRingDisplaySize(blastRadiusPx);
    const scale = blastRadiusPx / FLAME_RING_PEAK_OUTER_RADIUS_PX;
    expect(width / 112).toBeCloseTo(scale, 5);
    expect(height / 80).toBeCloseTo(
      scale * FLAME_RING_VERTICAL_DISPLAY_STRETCH,
      5,
    );
  });
});

describe("showFireNovaRingFx", () => {
  it("plays PVFX flame-ring sized to blast radius", () => {
    const allKeys = PVFX_FX_ASSETS.map((a) => a.key);
    const scene = fakeScene({
      textures: allKeys,
      anims: Object.values(PVFX_ANIM),
    });
    const register = vi.fn();
    const blastRadiusPx = 80;

    showFireNovaRingFx(asScene(scene), 50, 60, blastRadiusPx, register);

    expect(register).toHaveBeenCalledOnce();
    const sprite = scene.made("sprite")[0]!;
    expect(sprite.args[2]).toBe(PVFX_TEXTURE.flameRing);
    const { width, height } = flameRingDisplaySize(blastRadiusPx);
    expect(sprite.last("setDisplaySize")).toEqual([width, height]);
  });

  it("throws when flame-ring assets are missing", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key).filter(
        (k) => k !== PVFX_TEXTURE.flameRing,
      ),
    });
    expect(() => showFireNovaRingFx(asScene(scene), 0, 0, 60)).toThrow(
      /PVFX texture missing.*fire_nova/,
    );
  });
});
