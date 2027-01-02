import type Phaser from "phaser";
import { sfxVolumeScale } from "./sfxVolume";
import { fxAudioGuard } from "../content/fxGuard";
import type { StructureSoundFamily } from "../structures/structureTypes";

export type StructureSoundEvent = "hit" | "stage" | "destroy";

/** Clip per sound family and event (synthesized, see CREDITS.md). */
export const STRUCTURE_MATERIAL_SFX_KEYS: Record<
  StructureSoundFamily,
  Record<StructureSoundEvent, string>
> = {
  stone: {
    hit: "sfx_structure_stone_hit",
    stage: "sfx_structure_stone_stage",
    destroy: "sfx_structure_stone_destroy",
  },
  wood: {
    hit: "sfx_structure_wood_hit",
    stage: "sfx_structure_wood_stage",
    destroy: "sfx_structure_wood_destroy",
  },
  metal: {
    hit: "sfx_structure_metal_hit",
    stage: "sfx_structure_metal_stage",
    destroy: "sfx_structure_metal_destroy",
  },
};

/** Base volumes before the SFX volume setting; a stage drop is heavier. */
const VOLUME: Record<StructureSoundEvent, number> = {
  hit: 0.38,
  stage: 0.62,
  destroy: 0.7,
};

/** One structure repeats its hit sound at most this often. */
export const STRUCTURE_HIT_SFX_COOLDOWN_MS = 150;
/** Hit and stage-drop sounds playing at once, across all structures. */
export const STRUCTURE_HIT_SFX_MAX_VOICES = 3;
/** Destruction sounds playing at once, across all structures. */
export const STRUCTURE_DESTROY_SFX_MAX_VOICES = 2;
/** Clip lengths used for the voice caps (ms), a little over the files. */
const CLIP_MS: Record<StructureSoundEvent, number> = {
  hit: 300,
  stage: 480,
  destroy: 850,
};

type Voice = { until: number; destroy: boolean };

/**
 * Material hit, stage-drop and destruction sounds with throttling: a
 * per-structure cooldown on plain hits, and caps on simultaneous voices so a
 * swarm bashing several structures does not pile up sound. Stage drops skip
 * the per-structure cooldown so the heavier cue is heard.
 */
export class StructureMaterialSfx {
  private readonly lastHit = new Map<string, number>();
  private voices: Voice[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly clock: () => number = () => performance.now(),
  ) {}

  /**
   * Play the cue; returns the key when it played (or would play: a missing
   * clip still counts as chosen), or null when throttled or muted.
   */
  play(
    uid: string,
    family: StructureSoundFamily,
    event: StructureSoundEvent,
  ): string | null {
    const now = this.clock();
    this.voices = this.voices.filter((v) => v.until > now);
    const destroy = event === "destroy";
    const active = this.voices.filter((v) => v.destroy === destroy).length;
    const cap = destroy
      ? STRUCTURE_DESTROY_SFX_MAX_VOICES
      : STRUCTURE_HIT_SFX_MAX_VOICES;
    if (active >= cap) return null;
    if (event === "hit") {
      const last = this.lastHit.get(uid);
      if (last !== undefined && now - last < STRUCTURE_HIT_SFX_COOLDOWN_MS) {
        return null;
      }
    }
    if (event !== "destroy") this.lastHit.set(uid, now);
    this.voices.push({ until: now + CLIP_MS[event], destroy });
    const key = STRUCTURE_MATERIAL_SFX_KEYS[family][event];
    const scaled = VOLUME[event] * sfxVolumeScale();
    if (scaled > 0 && fxAudioGuard(this.scene, [key], "structureMaterialSfx")) {
      this.scene.sound.play(key, { volume: scaled });
    }
    return key;
  }

  /** Forget a removed structure's cooldown. */
  forget(uid: string): void {
    this.lastHit.delete(uid);
  }
}
