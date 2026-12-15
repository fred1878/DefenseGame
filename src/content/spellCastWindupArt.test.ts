import { describe, expect, it } from "vitest";
import { PVFX_ANIM, PVFX_TEXTURE } from "./combatPvfxAssets";
import {
  ICE_FX_ANIM,
  ICE_FX_CAST_START_ALPHA,
  ICE_FX_CAST_START_DISPLAY_PX,
  ICE_FX_TEXTURE,
} from "./iceFxAssets";
import { spellCastWindupArt } from "./spellCastWindupArt";
import { PLAYER_FEET_BELOW_CENTER_WU } from "./playerSpriteSheets";
import type { SpellDefinition } from "./spells";

const spell = (over: Partial<SpellDefinition>): SpellDefinition =>
  ({
    id: "test_spell",
    name: "Test",
    shortLabel: "T",
    mechanicType: "blast",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: "test.png",
    castMs: 400,
    ...over,
  }) as SpellDefinition;

describe("spellCastWindupArt", () => {
  it("keeps the ice cast sheet for frost spells", () => {
    const art = spellCastWindupArt(spell({ damageType: "frost" }));
    expect(art).toEqual({
      texture: ICE_FX_TEXTURE.castStart,
      anim: ICE_FX_ANIM.castStart,
      width: ICE_FX_CAST_START_DISPLAY_PX,
      height: ICE_FX_CAST_START_DISPLAY_PX,
      originY: 0.5,
      footOffsetWu: 0,
      behindCaster: false,
      alpha: ICE_FX_CAST_START_ALPHA,
      pack: "ice",
    });
  });

  it("stands the fire pillar on the caster for fire spells", () => {
    const art = spellCastWindupArt(spell({ damageType: "fire" }))!;
    expect(art).toMatchObject({
      texture: PVFX_TEXTURE.firePillar,
      anim: PVFX_ANIM.firePillar,
      pack: "pvfx",
    });
    // Tall sheet: a narrow column with its base at the caster, not a square flare.
    expect(art.height).toBe(140);
    expect(art.width).toBeLessThan(art.height);
    expect(art.originY).toBeCloseTo(102 / 112);
    // Base 2 wu above the foot line, drawn behind the hero.
    expect(art.footOffsetWu).toBe(PLAYER_FEET_BELOW_CENTER_WU - 2);
    expect(art.behindCaster).toBe(true);
  });

  it("uses the holy cast sheet, larger than shadow, for a spell with no damage type", () => {
    const art = spellCastWindupArt(spell({}))!;
    expect(art).toMatchObject({
      texture: PVFX_TEXTURE.holyCast,
      anim: PVFX_ANIM.holyCast,
      pack: "pvfx",
    });
    expect(art).toMatchObject({
      width: 96,
      height: 96,
      originY: 0.5,
      footOffsetWu: 0,
      behindCaster: false,
    });
    const shadow = spellCastWindupArt(spell({ damageType: "shadow" }))!;
    expect(art.width).toBeGreaterThan(shadow.width);
  });

  it("uses the shadow cast sheet for shadow spells", () => {
    const art = spellCastWindupArt(spell({ damageType: "shadow" }));
    expect(art).toMatchObject({
      texture: PVFX_TEXTURE.shadowCast,
      anim: PVFX_ANIM.shadowCast,
      width: 72,
      height: 72,
      originY: 0.5,
      footOffsetWu: 0,
      behindCaster: false,
      pack: "pvfx",
    });
  });

  it("has no art for schools without a cast sheet", () => {
    expect(spellCastWindupArt(spell({ damageType: "lightning" }))).toBeNull();
    expect(spellCastWindupArt(spell({ damageType: "impact" }))).toBeNull();
  });

  it("has no art without a windup", () => {
    expect(
      spellCastWindupArt(spell({ damageType: "fire", castMs: 0 })),
    ).toBeNull();
    const bare = { ...spell({ damageType: "fire" }) };
    delete bare.castMs;
    expect(spellCastWindupArt(bare)).toBeNull();
  });
});
