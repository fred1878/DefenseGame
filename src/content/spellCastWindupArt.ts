import { PVFX_ANIM, PVFX_TEXTURE } from "./combatPvfxAssets";
import {
  ICE_FX_ANIM,
  ICE_FX_CAST_START_ALPHA,
  ICE_FX_CAST_START_DISPLAY_PX,
  ICE_FX_TEXTURE,
} from "./iceFxAssets";
import { PLAYER_FEET_BELOW_CENTER_WU } from "./playerSpriteSheets";
import { spellPoolSchool, type SpellPoolSchool } from "./spellPoolSchools";
import type { SpellDefinition } from "./spells";

/** Art pack that must be loaded before the windup can play. */
type CastWindupPack = "ice" | "pvfx";

export type SpellCastWindupArt = {
  texture: string;
  anim: string;
  /** Display width in px at the 2× world baseline. */
  width: number;
  /** Display height in px at the 2× world baseline. */
  height: number;
  /** Vertical origin: the tall pillar stands on the caster, square flares centre. */
  originY: number;
  /** World units from the caster centre down to where this art is anchored. */
  footOffsetWu: number;
  /** Draw under the hero sprite, so the body covers the art's centre. */
  behindCaster: boolean;
  alpha: number;
  pack: CastWindupPack;
};

/** PVFX cast sheets draw at this size; the fire pillar is narrower and taller. */
const PVFX_CAST_DISPLAY_PX = 72;
const FIRE_PILLAR_DISPLAY_H = 140;
/** `fire/fire-pillar` is 64×112 with a 102/112 foot pivot. */
const FIRE_PILLAR_DISPLAY_W = FIRE_PILLAR_DISPLAY_H * (64 / 112);
const FIRE_PILLAR_ORIGIN_Y = 102 / 112;
/** Lift the base off the foot line so the boots stay clear of the flame. */
const FIRE_PILLAR_FOOT_LIFT_WU = 2;
/** Holy has more empty cell than the shadow sheet, so it reads at a larger size. */
const HOLY_CAST_DISPLAY_PX = 96;

const ART_BY_SCHOOL: Partial<Record<SpellPoolSchool, SpellCastWindupArt>> = {
  frost: {
    texture: ICE_FX_TEXTURE.castStart,
    anim: ICE_FX_ANIM.castStart,
    width: ICE_FX_CAST_START_DISPLAY_PX,
    height: ICE_FX_CAST_START_DISPLAY_PX,
    originY: 0.5,
    footOffsetWu: 0,
    behindCaster: false,
    alpha: ICE_FX_CAST_START_ALPHA,
    pack: "ice",
  },
  fire: {
    texture: PVFX_TEXTURE.firePillar,
    anim: PVFX_ANIM.firePillar,
    width: FIRE_PILLAR_DISPLAY_W,
    height: FIRE_PILLAR_DISPLAY_H,
    originY: FIRE_PILLAR_ORIGIN_Y,
    // A column on the ground: base 2 wu above the foot line, behind the hero.
    footOffsetWu: PLAYER_FEET_BELOW_CENTER_WU - FIRE_PILLAR_FOOT_LIFT_WU,
    behindCaster: true,
    alpha: 0.85,
    pack: "pvfx",
  },
  // No damage type on the heal rows, so the pool school names them `heal`.
  heal: {
    texture: PVFX_TEXTURE.holyCast,
    anim: PVFX_ANIM.holyCast,
    width: HOLY_CAST_DISPLAY_PX,
    height: HOLY_CAST_DISPLAY_PX,
    originY: 0.5,
    footOffsetWu: 0,
    behindCaster: false,
    alpha: 0.92,
    pack: "pvfx",
  },
  shadow: {
    texture: PVFX_TEXTURE.shadowCast,
    anim: PVFX_ANIM.shadowCast,
    width: PVFX_CAST_DISPLAY_PX,
    height: PVFX_CAST_DISPLAY_PX,
    originY: 0.5,
    footOffsetWu: 0,
    behindCaster: false,
    alpha: 0.92,
    pack: "pvfx",
  },
};

/**
 * Caster-side art for a spell's windup, or null when the spell has no windup
 * or its school has no art (lightning, physical, arcane). Frost keeps the ice
 * pack; fire, holy and shadow use PVFX sheets already in the pack.
 */
export function spellCastWindupArt(
  def: SpellDefinition,
): SpellCastWindupArt | null {
  if ((def.castMs ?? 0) <= 0) return null;
  return ART_BY_SCHOOL[spellPoolSchool(def)] ?? null;
}
