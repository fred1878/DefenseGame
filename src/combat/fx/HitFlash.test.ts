import { beforeAll, describe, expect, it, vi } from "vitest";
import Phaser from "phaser";
import { applyHitFlashConfig } from "../../config/hitFlash";
import { normalizeHitFlash } from "../../core/data/normalizeHitFlash";
import {
  flashSpriteTint,
  hitFlashDurationMs,
  hitFlashTintAtStrength,
  hitFlashTintFor,
  reapplySpriteHitFlashIfActive,
} from "./HitFlash";

/** Inline `hit-flash.json` for these tests (not the shipped file). */
function hitFlashFixtureRaw(): Record<string, unknown> {
  return {
    durationMs: 200,
    flavors: {
      physical: {
        tint: 0xffffff,
        mode: "fill",
        peakAlpha: 1,
        colorFade: false,
        alphaFade: true,
      },
      fire: {
        tint: 0xff3302,
        mode: "multiply",
        peakAlpha: 1,
        colorFade: true,
        alphaFade: true,
      },
      frost: {
        tint: 0x99bef7,
        mode: "multiply",
        peakAlpha: 1,
        colorFade: true,
        alphaFade: true,
      },
      water: {
        tint: 0x6eb3d0,
        mode: "multiply",
        peakAlpha: 1,
        colorFade: true,
        alphaFade: true,
      },
      lightning: {
        tint: 0xffc266,
        mode: "fill",
        peakAlpha: 1,
        colorFade: false,
        alphaFade: true,
      },
    },
  };
}

function mockFlashScene(): Phaser.Scene {
  return {
    tweens: { add: vi.fn(() => ({ stop: vi.fn() })) },
  } as unknown as Phaser.Scene;
}

function mockFlashSprite() {
  const data = new Map<string, unknown>();
  const sprite = {
    getData: vi.fn((key: string) => data.get(key)),
    setData: vi.fn((key: string, value: unknown) => {
      data.set(key, value);
    }),
    setTint: vi.fn(() => sprite),
    setTintMode: vi.fn(() => sprite),
    setAlpha: vi.fn(),
    clearTint: vi.fn(),
    _data: data,
  };
  return sprite;
}

beforeAll(() => {
  applyHitFlashConfig(normalizeHitFlash(hitFlashFixtureRaw()));
});

describe("HitFlash", () => {
  it("maps damage flavors to distinct fixture tints", () => {
    expect(hitFlashTintFor("fire")).toBe(0xff3302);
    expect(hitFlashTintFor("physical")).toBe(0xffffff);
    expect(hitFlashTintFor("frost")).toBe(0x99bef7);
    expect(hitFlashTintFor("water")).toBe(0x6eb3d0);
    expect(hitFlashTintFor("lightning")).toBe(0xffc266);
    expect(hitFlashTintFor("water")).toBeLessThan(hitFlashTintFor("frost"));
  });

  it("linearly eases multiply tints toward white as strength drops", () => {
    expect(hitFlashTintAtStrength("fire", 1)).toBe(0xff3302);
    expect(hitFlashTintAtStrength("fire", 0)).toBe(0xffffff);
    expect(hitFlashTintAtStrength("frost", 0.5)).toBe(0xccdffb);
    expect(hitFlashTintAtStrength("water", 1)).toBe(0x6eb3d0);
  });

  it("uses the authored flash duration from the fixture", () => {
    expect(hitFlashDurationMs()).toBe(200);
  });

  it("applies tint fill and alpha fade for physical at peak strength", () => {
    const sprite = mockFlashSprite();
    const scene = mockFlashScene();
    flashSpriteTint(
      scene,
      sprite as unknown as Phaser.GameObjects.Sprite,
      "physical",
    );
    expect(sprite.setTint).toHaveBeenCalledWith(0xffffff);
    expect(sprite.setTintMode).toHaveBeenCalledWith(Phaser.TintModes.FILL);
    expect(sprite.setTintMode).not.toHaveBeenCalledWith(
      Phaser.TintModes.MULTIPLY,
    );
    expect(sprite.setAlpha).toHaveBeenCalledWith(1);
  });

  it("applies multiply tint, color lerp, and alpha at peak for elemental flavors", () => {
    const sprite = mockFlashSprite();
    const scene = mockFlashScene();
    flashSpriteTint(
      scene,
      sprite as unknown as Phaser.GameObjects.Sprite,
      "water",
    );
    expect(sprite.setTint).toHaveBeenCalledWith(0x6eb3d0);
    expect(sprite.setTintMode).toHaveBeenCalledWith(Phaser.TintModes.MULTIPLY);
    expect(sprite.setTintMode).not.toHaveBeenCalledWith(Phaser.TintModes.FILL);
    expect(sprite.setAlpha).toHaveBeenCalledWith(1);
  });

  it("reapplies color lerp and alpha when flash is mid-tween", () => {
    const sprite = mockFlashSprite();
    sprite._data.set("hitFlashFlavor", "fire");
    sprite._data.set("hitFlashStrength", 0.5);
    reapplySpriteHitFlashIfActive(
      sprite as unknown as Phaser.GameObjects.Sprite,
    );
    expect(sprite.setTint).toHaveBeenCalledWith(
      hitFlashTintAtStrength("fire", 0.5),
    );
    expect(sprite.setAlpha).toHaveBeenCalledWith(0.5);
  });

  it("reapplies nothing without a flavor and clears a zero-strength flash", () => {
    const blank = mockFlashSprite();
    reapplySpriteHitFlashIfActive(
      blank as unknown as Phaser.GameObjects.Sprite,
    );
    expect(blank.setTint).not.toHaveBeenCalled();

    const fading = mockFlashSprite();
    fading._data.set("hitFlashFlavor", "fire");
    fading._data.set("hitFlashStrength", 0);
    reapplySpriteHitFlashIfActive(
      fading as unknown as Phaser.GameObjects.Sprite,
    );
    expect(fading.clearTint).toHaveBeenCalled();

    const full = mockFlashSprite();
    full._data.set("hitFlashFlavor", "physical");
    reapplySpriteHitFlashIfActive(full as unknown as Phaser.GameObjects.Sprite);
    expect(full.setTint).toHaveBeenCalled();
  });
});

describe("HitFlash tween callbacks", () => {
  it("updates strength mid-flash and clears tint when the tween ends", () => {
    const sprite = mockFlashSprite();
    let cfg:
      | {
          targets: { strength: number };
          onUpdate: () => void;
          onComplete: () => void;
        }
      | undefined;
    const scene = {
      tweens: {
        add: vi.fn((c: typeof cfg) => {
          cfg = c;
          return { stop: vi.fn() };
        }),
      },
    } as unknown as Phaser.Scene;
    flashSpriteTint(
      scene,
      sprite as unknown as Phaser.GameObjects.Sprite,
      "fire",
    );
    if (!cfg) throw new Error("expected a tween");
    cfg.targets.strength = 0.4;
    cfg.onUpdate();
    expect(sprite.setData).toHaveBeenCalledWith("hitFlashStrength", 0.4);
    cfg.onComplete();
    expect(sprite.clearTint).toHaveBeenCalled();
    expect(sprite.setAlpha).toHaveBeenCalledWith(1);
    expect(sprite.setData).toHaveBeenCalledWith("hitFlashTimer", undefined);
    expect(sprite.setData).toHaveBeenCalledWith("hitFlashFlavor", undefined);
    expect(sprite.setData).toHaveBeenCalledWith("hitFlashStrength", undefined);
  });
});

describe("HitFlash leftover flavor flags", () => {
  it("skips alpha and color fades when those flags are off", () => {
    const cfg = normalizeHitFlash(hitFlashFixtureRaw());
    const previous = normalizeHitFlash(hitFlashFixtureRaw());
    cfg.flavors.fire = {
      ...cfg.flavors.fire!,
      tint: 0xff0000,
      mode: "multiply",
      peakAlpha: 0.5,
      alphaFade: false,
      colorFade: false,
    };
    try {
      applyHitFlashConfig(cfg);
      const sprite = mockFlashSprite();
      sprite._data.set("hitFlashFlavor", "fire");
      sprite._data.set("hitFlashStrength", 0.5);
      reapplySpriteHitFlashIfActive(
        sprite as unknown as Phaser.GameObjects.Sprite,
      );
      expect(sprite.setAlpha).toHaveBeenCalledWith(1);
      expect(sprite.setTint).toHaveBeenCalledWith(0xff0000);
    } finally {
      applyHitFlashConfig(previous);
    }
  });
});
