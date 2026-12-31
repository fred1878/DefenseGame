import type Phaser from "phaser";
import { createFrameAnim } from "./frameAnimations";

/** PVFX Foundry (CC0) combat sheets under `public/assets/combat/fx/pvfx/`. */

export const PVFX_FX_ROOT = "assets/combat/fx/pvfx";

/** Right-facing flight sprites use travel angle only (IMPORTING.md). */
export const PVFX_RIGHT_FACING_ROT_OFFSET = 0;

/** PVFX `shadow/shadow-bolt` lit grid — manifest gameplay pivot in 112×56 cells. */
export const PVFX_SHADOW_BOLT_SOURCE_W = 112;
export const PVFX_SHADOW_BOLT_SOURCE_H = 56;
export const PVFX_SHADOW_BOLT_ORIGIN_X = 86 / PVFX_SHADOW_BOLT_SOURCE_W;
export const PVFX_SHADOW_BOLT_ORIGIN_Y = 30 / PVFX_SHADOW_BOLT_SOURCE_H;
/** First flight frame of the looped steady state (frames 6-7: full-length tail). */
export const SHADOW_BOLT_FLIGHT_LOOP_START = 6;

/** Ice shatter sheet is 100×64 source px. */
export const PVFX_ICE_SHATTER_ASPECT = 64 / 100;

export const PVFX_FX_ASSETS = [
  {
    key: "fx_pvfx_meteor_strike",
    file: "fire-meteor-strike.png",
    frameWidth: 96,
    frameHeight: 96,
    frameCount: 26,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_ice_shatter",
    file: "ice-ice-shatter.png",
    frameWidth: 100,
    frameHeight: 64,
    frameCount: 23,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_frost_nova",
    file: "ice-frost-nova.png",
    frameWidth: 120,
    frameHeight: 76,
    frameCount: 18,
    frameRate: 1000 / 80,
  },
  {
    key: "fx_pvfx_frost_armor",
    file: "ice-frost-armor.png",
    frameWidth: 60,
    frameHeight: 64,
    frameCount: 16,
    frameRate: 1000 / 75,
  },
  {
    key: "fx_pvfx_arrow_flight",
    file: "projectiles-arrow-flight.png",
    frameWidth: 51,
    frameHeight: 15,
    frameCount: 8,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_fireball_flight",
    file: "projectiles-fireball-flight.png",
    frameWidth: 72,
    frameHeight: 32,
    frameCount: 6,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_lightning_flight",
    file: "projectiles-lightning-bolt-flight.png",
    frameWidth: 72,
    frameHeight: 32,
    frameCount: 10,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_lightning_impact",
    file: "projectiles-lightning-bolt-impact.png",
    frameWidth: 64,
    frameHeight: 64,
    frameCount: 10,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_shadow_bolt_flight",
    file: "projectiles-shadow-bolt-flight.png",
    frameWidth: 112,
    frameHeight: 56,
    frameCount: 8,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_shadow_bolt_impact",
    file: "projectiles-shadow-bolt-impact.png",
    frameWidth: 112,
    frameHeight: 56,
    frameCount: 10,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_fireball_impact",
    file: "projectiles-fireball-impact.png",
    frameWidth: 64,
    frameHeight: 56,
    frameCount: 11,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_crit_hit",
    file: "impacts-crit-hit.png",
    frameWidth: 96,
    frameHeight: 80,
    frameCount: 10,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_holy_cast",
    file: "holy-holy-cast.png",
    frameWidth: 64,
    frameHeight: 64,
    frameCount: 15,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_shadow_cast",
    file: "shadow-shadow-cast.png",
    frameWidth: 64,
    frameHeight: 64,
    frameCount: 12,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_flame_ring",
    file: "fire-flame-ring.png",
    frameWidth: 112,
    frameHeight: 80,
    frameCount: 16,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_incinerate",
    file: "fire-incinerate.png",
    frameWidth: 64,
    frameHeight: 64,
    frameCount: 18,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_fire_pillar",
    file: "fire-fire-pillar.png",
    frameWidth: 64,
    frameHeight: 112,
    frameCount: 24,
    frameRate: 1000 / 70,
  },
  {
    key: "fx_pvfx_ground_flames",
    file: "fire-ground-flames.png",
    frameWidth: 64,
    frameHeight: 40,
    frameCount: 16,
    frameRate: 1000 / 75,
  },
  {
    key: "fx_pvfx_regen_aura",
    file: "holy-regen-aura.png",
    frameWidth: 48,
    frameHeight: 64,
    frameCount: 16,
    frameRate: 1000 / 80,
  },
  {
    key: "fx_pvfx_blink_out",
    file: "arcane-blink-out.png",
    frameWidth: 64,
    frameHeight: 80,
    frameCount: 19,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_blink_dash",
    file: "arcane-blink-dash.png",
    frameWidth: 128,
    frameHeight: 48,
    frameCount: 22,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_small_explosion",
    file: "explosions-small-explosion.png",
    frameWidth: 64,
    frameHeight: 64,
    frameCount: 14,
    frameRate: 1000 / 60,
  },
  {
    key: "fx_pvfx_explosions_fire_nova",
    file: "explosions-fire-nova.png",
    frameWidth: 96,
    frameHeight: 64,
    frameCount: 19,
    frameRate: 1000 / 60,
  },
] as const;

export const PVFX_TEXTURE = {
  meteorStrike: "fx_pvfx_meteor_strike",
  iceShatter: "fx_pvfx_ice_shatter",
  frostNova: "fx_pvfx_frost_nova",
  frostArmor: "fx_pvfx_frost_armor",
  arrowFlight: "fx_pvfx_arrow_flight",
  fireballFlight: "fx_pvfx_fireball_flight",
  fireballImpact: "fx_pvfx_fireball_impact",
  lightningFlight: "fx_pvfx_lightning_flight",
  lightningImpact: "fx_pvfx_lightning_impact",
  shadowBoltFlight: "fx_pvfx_shadow_bolt_flight",
  shadowBoltImpact: "fx_pvfx_shadow_bolt_impact",
  critHit: "fx_pvfx_crit_hit",
  holyCast: "fx_pvfx_holy_cast",
  shadowCast: "fx_pvfx_shadow_cast",
  flameRing: "fx_pvfx_flame_ring",
  incinerate: "fx_pvfx_incinerate",
  firePillar: "fx_pvfx_fire_pillar",
  groundFlames: "fx_pvfx_ground_flames",
  regenAura: "fx_pvfx_regen_aura",
  blinkOut: "fx_pvfx_blink_out",
  blinkDash: "fx_pvfx_blink_dash",
  smallExplosion: "fx_pvfx_small_explosion",
  fireNovaExplosion: "fx_pvfx_explosions_fire_nova",
} as const;

export const PVFX_ANIM = {
  meteorStrike: "pvfx_meteor_strike",
  iceShatterStunLoop: "pvfx_ice_shatter_stun_loop",
  iceShatterRelease: "pvfx_ice_shatter_release",
  frostNovaBurst: "pvfx_frost_nova_burst",
  frostArmorLoop: "pvfx_frost_armor_loop",
  arrowFlight: "pvfx_arrow_flight",
  fireballFlight: "pvfx_fireball_flight",
  fireballImpact: "pvfx_fireball_impact",
  lightningFlight: "pvfx_lightning_flight",
  lightningImpact: "pvfx_lightning_impact",
  shadowBoltFlight: "pvfx_shadow_bolt_flight",
  /** Steady-state tail of the shadow bolt flight (last two frames, looped). */
  shadowBoltFlightLoop: "pvfx_shadow_bolt_flight_loop",
  shadowBoltImpact: "pvfx_shadow_bolt_impact",
  critHit: "pvfx_crit_hit",
  holyCast: "pvfx_holy_cast",
  shadowCast: "pvfx_shadow_cast",
  shadowCastLoop: "pvfx_shadow_cast_loop",
  shadowBoltImpactLoop: "pvfx_shadow_bolt_impact_loop",
  flameRing: "pvfx_flame_ring",
  incinerate: "pvfx_incinerate",
  firePillar: "pvfx_fire_pillar",
  groundFlamesLoop: "pvfx_ground_flames_loop",
  regenAuraLoop: "pvfx_regen_aura_loop",
  blinkOut: "pvfx_blink_out",
  blinkDash: "pvfx_blink_dash",
  smallExplosion: "pvfx_small_explosion",
  fireNovaExplosion: "pvfx_explosions_fire_nova",
} as const;

export const PVFX_ICE_SHATTER_STUN_LOOP_FRAMES = 3;

/** PVFX `ice/frost-armor` lit loop (manifest pivot is feet; shell follows player centre). */
export const PVFX_FROST_ARMOR_SOURCE_W = 60;
export const PVFX_FROST_ARMOR_SOURCE_H = 64;
export const PVFX_FROST_ARMOR_ORIGIN_X = 0.5;
/** Matches `player.sprite` origin 0.5 — manifest foot pivot (60) sits too high on the hero. */
export const PVFX_FROST_ARMOR_ORIGIN_Y = 0.5;
/** Authored loop width before gameplay cocoon scale (hero idle reads at about 96 px baseline). */
export const PVFX_FROST_ARMOR_SHELL_DISPLAY_PX = 56;
/**
 * Cocoon scale vs {@link PVFX_FROST_ARMOR_SHELL_DISPLAY_PX} baseline (~1.65 → ring
 * outside LPC hitbox on all sides, not a torso overlay).
 */
export const PVFX_FROST_ARMOR_SHELL_DISPLAY_SCALE = 1.65;
/** Semi-transparent overlay — hero silhouette should read through the loop. */
export const PVFX_FROST_ARMOR_SHELL_ALPHA = 0.42;
/** Vertical shell anchor vs player sprite centre (WU at 2× baseline). */
export const PVFX_FROST_ARMOR_SHELL_ANCHOR_OFFSET_WU = 0;

/** PVFX `holy/regen-aura` lit cell + gameplay pivot (manifest `pivot`). */
export const PVFX_REGEN_AURA_SOURCE_W = 48;
export const PVFX_REGEN_AURA_SOURCE_H = 64;
export const PVFX_REGEN_AURA_ORIGIN_X = 24 / PVFX_REGEN_AURA_SOURCE_W;
export const PVFX_REGEN_AURA_ORIGIN_Y = 57 / PVFX_REGEN_AURA_SOURCE_H;
/** Sprite display width = beacon radius × this (height keeps 48:64 aspect). */
export const PVFX_REGEN_AURA_CHANNEL_SPRITE_SCALE = 1.65;
export const PVFX_REGEN_AURA_CHANNEL_ALPHA = 0.42;

const PVFX_RIGHT_FACING_TEXTURES = new Set<string>([
  PVFX_TEXTURE.arrowFlight,
  PVFX_TEXTURE.fireballFlight,
  PVFX_TEXTURE.lightningFlight,
  PVFX_TEXTURE.shadowBoltFlight,
]);

const SPELL_PVFX_PROJECTILE_TEXTURE: Partial<Record<string, string>> = {
  fire_bolt: PVFX_TEXTURE.fireballFlight,
  lightning_bolt: PVFX_TEXTURE.lightningFlight,
  chain_lightning: PVFX_TEXTURE.lightningFlight,
  shadow_bolt: PVFX_TEXTURE.shadowBoltFlight,
};

const ENEMY_PVFX_PROJECTILE_TEXTURE: Partial<Record<string, string>> = {
  sentry_archer: PVFX_TEXTURE.arrowFlight,
};

export function pvfxPackLoaded(scene: Phaser.Scene): boolean {
  if (!scene?.textures?.exists) return false;
  return PVFX_FX_ASSETS.every((a) => scene.textures.exists(a.key));
}

/** Require texture + registered anim — no MobileRPG fallback. */
export function assertPvfxClipReady(
  scene: Phaser.Scene,
  textureKey: string,
  animKey: string,
  context: string,
): void {
  if (!scene.textures.exists(textureKey)) {
    throw new Error(`PVFX texture missing (${context}): ${textureKey}`);
  }
  registerCombatPvfxAnimations(scene);
  if (!(scene.anims?.exists(animKey) ?? false)) {
    throw new Error(`PVFX animation missing (${context}): ${animKey}`);
  }
}

export function projectileTextureRotationOffset(
  textureKey: string,
): number | undefined {
  if (PVFX_RIGHT_FACING_TEXTURES.has(textureKey))
    return PVFX_RIGHT_FACING_ROT_OFFSET;
  return undefined;
}

export function spellProjectileTextureKey(
  scene: Phaser.Scene,
  spellId: string,
  fallbackTextureKey: string,
): string {
  if (!pvfxPackLoaded(scene)) return fallbackTextureKey;
  const prefer = SPELL_PVFX_PROJECTILE_TEXTURE[spellId];
  if (prefer && scene.textures.exists(prefer)) return prefer;
  return fallbackTextureKey;
}

export function enemyProjectileTextureKey(
  scene: Phaser.Scene,
  enemyDefId: string,
  fallbackTextureKey: string,
): string {
  if (!pvfxPackLoaded(scene)) return fallbackTextureKey;
  const prefer = ENEMY_PVFX_PROJECTILE_TEXTURE[enemyDefId];
  if (prefer && scene.textures.exists(prefer)) return prefer;
  return fallbackTextureKey;
}

export function registerCombatPvfxAnimations(scene: Phaser.Scene): void {
  const meteor = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.meteorStrike,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.meteorStrike,
    PVFX_TEXTURE.meteorStrike,
    0,
    meteor.frameCount - 1,
    meteor.frameRate,
    0,
  );

  const shatter = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.iceShatter,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.iceShatterStunLoop,
    PVFX_TEXTURE.iceShatter,
    0,
    PVFX_ICE_SHATTER_STUN_LOOP_FRAMES - 1,
    shatter.frameRate,
    -1,
  );
  createFrameAnim(
    scene,
    PVFX_ANIM.iceShatterRelease,
    PVFX_TEXTURE.iceShatter,
    PVFX_ICE_SHATTER_STUN_LOOP_FRAMES,
    shatter.frameCount - 1,
    shatter.frameRate,
    0,
  );

  const regenAura = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.regenAura,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.regenAuraLoop,
    PVFX_TEXTURE.regenAura,
    0,
    regenAura.frameCount - 1,
    regenAura.frameRate,
    -1,
  );

  const shadowCast = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.shadowCast,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.shadowCastLoop,
    PVFX_TEXTURE.shadowCast,
    0,
    shadowCast.frameCount - 1,
    shadowCast.frameRate,
    -1,
  );

  const shadowImpact = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.shadowBoltImpact,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.shadowBoltImpactLoop,
    PVFX_TEXTURE.shadowBoltImpact,
    0,
    shadowImpact.frameCount - 1,
    shadowImpact.frameRate,
    -1,
  );

  const frostArmor = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.frostArmor,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.frostArmorLoop,
    PVFX_TEXTURE.frostArmor,
    0,
    frostArmor.frameCount - 1,
    frostArmor.frameRate,
    -1,
  );

  const FLIGHT_ANIM_BY_TEXTURE: Record<string, string> = {
    [PVFX_TEXTURE.arrowFlight]: PVFX_ANIM.arrowFlight,
    [PVFX_TEXTURE.fireballFlight]: PVFX_ANIM.fireballFlight,
    [PVFX_TEXTURE.lightningFlight]: PVFX_ANIM.lightningFlight,
    [PVFX_TEXTURE.shadowBoltFlight]: PVFX_ANIM.shadowBoltFlight,
  };
  for (const flightKey of Object.keys(FLIGHT_ANIM_BY_TEXTURE) as Array<
    keyof typeof FLIGHT_ANIM_BY_TEXTURE
  >) {
    const entry = PVFX_FX_ASSETS.find((a) => a.key === flightKey)!;
    const animKey = FLIGHT_ANIM_BY_TEXTURE[flightKey]!;
    // The shadow bolt clip is a launch, not an in-place loop: the comet's head
    // streaks across the cell and its tail grows over the 8 frames. Play it
    // once, then hold the steady tail (see `SHADOW_BOLT_FLIGHT_LOOP_START`).
    const shadowBolt = flightKey === PVFX_TEXTURE.shadowBoltFlight;
    createFrameAnim(
      scene,
      animKey,
      flightKey,
      0,
      entry.frameCount - 1,
      entry.frameRate,
      shadowBolt ? 0 : -1,
    );
    if (shadowBolt) {
      createFrameAnim(
        scene,
        PVFX_ANIM.shadowBoltFlightLoop,
        flightKey,
        SHADOW_BOLT_FLIGHT_LOOP_START,
        entry.frameCount - 1,
        entry.frameRate,
        -1,
      );
    }
  }

  for (const oneShot of [
    {
      anim: PVFX_ANIM.critHit,
      texture: PVFX_TEXTURE.critHit,
      key: PVFX_TEXTURE.critHit,
    },
    {
      anim: PVFX_ANIM.holyCast,
      texture: PVFX_TEXTURE.holyCast,
      key: PVFX_TEXTURE.holyCast,
    },
    {
      anim: PVFX_ANIM.shadowCast,
      texture: PVFX_TEXTURE.shadowCast,
      key: PVFX_TEXTURE.shadowCast,
    },
    {
      anim: PVFX_ANIM.blinkOut,
      texture: PVFX_TEXTURE.blinkOut,
      key: PVFX_TEXTURE.blinkOut,
    },
    {
      anim: PVFX_ANIM.blinkDash,
      texture: PVFX_TEXTURE.blinkDash,
      key: PVFX_TEXTURE.blinkDash,
    },
    {
      anim: PVFX_ANIM.smallExplosion,
      texture: PVFX_TEXTURE.smallExplosion,
      key: PVFX_TEXTURE.smallExplosion,
    },
    {
      anim: PVFX_ANIM.flameRing,
      texture: PVFX_TEXTURE.flameRing,
      key: PVFX_TEXTURE.flameRing,
    },
    {
      anim: PVFX_ANIM.incinerate,
      texture: PVFX_TEXTURE.incinerate,
      key: PVFX_TEXTURE.incinerate,
    },
    {
      anim: PVFX_ANIM.firePillar,
      texture: PVFX_TEXTURE.firePillar,
      key: PVFX_TEXTURE.firePillar,
    },
    {
      anim: PVFX_ANIM.lightningImpact,
      texture: PVFX_TEXTURE.lightningImpact,
      key: PVFX_TEXTURE.lightningImpact,
    },
    {
      anim: PVFX_ANIM.fireballImpact,
      texture: PVFX_TEXTURE.fireballImpact,
      key: PVFX_TEXTURE.fireballImpact,
    },
    {
      anim: PVFX_ANIM.shadowBoltImpact,
      texture: PVFX_TEXTURE.shadowBoltImpact,
      key: PVFX_TEXTURE.shadowBoltImpact,
    },
  ] as const) {
    const entry = PVFX_FX_ASSETS.find((a) => a.key === oneShot.key)!;
    createFrameAnim(
      scene,
      oneShot.anim,
      oneShot.texture,
      0,
      entry.frameCount - 1,
      entry.frameRate,
      0,
    );
  }

  const groundFlames = PVFX_FX_ASSETS.find(
    (a) => a.key === PVFX_TEXTURE.groundFlames,
  )!;
  createFrameAnim(
    scene,
    PVFX_ANIM.groundFlamesLoop,
    PVFX_TEXTURE.groundFlames,
    0,
    groundFlames.frameCount - 1,
    groundFlames.frameRate,
    -1,
  );
}
