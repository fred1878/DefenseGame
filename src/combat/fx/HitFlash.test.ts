import { beforeAll, describe, expect, it, vi } from "vitest";
import Phaser from "phaser";
import { applyHitFlashConfig } from "../../config/hitFlash";
import { normalizeHitFlash } from "../../core/data/normalizeHitFlash";
import {
  flashSpriteTint,
  hitFlashDurationMs,
  hitFlashDurationMsFor,
  hitFlashTintAtStrength,
  hitFlashTintFor,
  reapplySpriteHitFlashIfActive,
} from "./HitFlash";

/** Inline `hit-flash.json` for these tests (not the shipped file). */
function hitFlashFixtureRaw(): Record<string, unknown> {
  return {
    durationMs: 200,
    families: {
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
        durationMs: 320,
      },
      frost: {
        tint: 0x99bef7,
        mode: "multiply",
        peakAlpha: 1,
        colorFade: true,
        alphaFade: true,
      },
      shadow: {
        tint: 0xa78bff,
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
      arcane: {
        tint: 0x9e56ff,
        mode: "fill",
        peakAlpha: 0.9,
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
  it("maps damage types to distinct fixture tints", () => {
    expect(hitFlashTintFor("fire")).toBe(0xff3302);
    expect(hitFlashTintFor("impact")).toBe(0xffffff);
    expect(hitFlashTintFor("frost")).toBe(0x99bef7);
    expect(hitFlashTintFor("water")).toBe(0x6eb3d0);
    expect(hitFlashTintFor("lightning")).toBe(0xffc266);
    expect(hitFlashTintFor("water")).toBeLessThan(hitFlashTintFor("frost"));
    expect(hitFlashTintFor("arcane")).toBe(0x9e56ff);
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

  it("uses a family's own flash duration when it overrides the root", () => {
    expect(hitFlashDurationMsFor("fire")).toBe(320);
    expect(hitFlashDurationMsFor("impact")).toBe(200);
  });

  it("applies tint fill and alpha fade for impact at peak strength", () => {
    const sprite = mockFlashSprite();
    const scene = mockFlashScene();
    flashSpriteTint(
      scene,
      sprite as unknown as Phaser.GameObjects.Sprite,
      "impact",
    );
    expect(sprite.setTint).toHaveBeenCalledWith(0xffffff);
    expect(sprite.setTintMode).toHaveBeenCalledWith(Phaser.TintModes.FILL);
    expect(sprite.setTintMode).not.toHaveBeenCalledWith(
      Phaser.TintModes.MULTIPLY,
    );
    expect(sprite.setAlpha).toHaveBeenCalledWith(1);
  });

  it("applies multiply tint, color lerp, and alpha at peak for elemental types", () => {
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
    sprite._data.set("hitFlashType", "fire");
    sprite._data.set("hitFlashStrength", 0.5);
    reapplySpriteHitFlashIfActive(
      sprite as unknown as Phaser.GameObjects.Sprite,
    );
    expect(sprite.setTint).toHaveBeenCalledWith(
      hitFlashTintAtStrength("fire", 0.5),
    );
    expect(sprite.setAlpha).toHaveBeenCalledWith(0.5);
  });

  it("reapplies nothing without a type and clears a zero-strength flash", () => {
    const blank = mockFlashSprite();
    reapplySpriteHitFlashIfActive(
      blank as unknown as Phaser.GameObjects.Sprite,
    );
    expect(blank.setTint).not.toHaveBeenCalled();

    const fading = mockFlashSprite();
    fading._data.set("hitFlashType", "fire");
    fading._data.set("hitFlashStrength", 0);
    reapplySpriteHitFlashIfActive(
      fading as unknown as Phaser.GameObjects.Sprite,
    );
    expect(fading.clearTint).toHaveBeenCalled();

    const full = mockFlashSprite();
    full._data.set("hitFlashType", "impact");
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
    expect(sprite.setData).toHaveBeenCalledWith("hitFlashType", undefined);
    expect(sprite.setData).toHaveBeenCalledWith("hitFlashStrength", undefined);
  });
});

describe("HitFlash leftover family flags", () => {
  it("skips alpha and color fades when those flags are off", () => {
    const cfg = normalizeHitFlash(hitFlashFixtureRaw());
    const previous = normalizeHitFlash(hitFlashFixtureRaw());
    cfg.families.fire = {
      ...cfg.families.fire!,
      tint: 0xff0000,
      mode: "multiply",
      peakAlpha: 0.5,
      alphaFade: false,
      colorFade: false,
    };
    try {
      applyHitFlashConfig(cfg);
      const sprite = mockFlashSprite();
      sprite._data.set("hitFlashType", "fire");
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
