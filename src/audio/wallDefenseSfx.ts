import type Phaser from "phaser";
import { sfxVolumes } from "../config/audio";
import { playSfx } from "./playSfx";

export type WallDefenseSfxId =
  | "wall_sentry"
  | "pitch_spouts"
  | "wall_scorpion"
  | "ward_stones"
  | "witchfire_braziers"
  | "rallying_cry"
  | "beacon_flare";

type WallDefenseCue = {
  key: string;
  volume: (volumes: ReturnType<typeof sfxVolumes>) => number;
};

const CUES: Record<WallDefenseSfxId, WallDefenseCue> = {
  wall_sentry: {
    key: "sfx_wall_sentry_shot_01",
    volume: (v) => v.wallSentryVolume,
  },
  pitch_spouts: {
    key: "sfx_pitch_spray_01",
    volume: (v) => v.pitchSpoutsVolume,
  },
  wall_scorpion: {
    key: "sfx_wall_scorpion_fire_01",
    volume: (v) => v.wallScorpionVolume,
  },
  ward_stones: {
    key: "sfx_ward_proc_01",
    volume: (v) => v.wardStonesVolume,
  },
  witchfire_braziers: {
    key: "sfx_brazier_burst_01",
    volume: (v) => v.witchfireBraziersVolume,
  },
  rallying_cry: {
    key: "sfx_rally_cry_01",
    volume: (v) => v.rallyingCryVolume,
  },
  beacon_flare: {
    key: "sfx_beacon_flare_01",
    volume: (v) => v.beaconFlareVolume,
  },
};

/** Play the one-shot cue for a wall-defense clip start (silent when not loaded). */
export function playWallDefenseSfx(
  scene: Phaser.Scene,
  id: WallDefenseSfxId,
): void {
  const cue = CUES[id];
  playSfx(scene, cue.key, cue.volume(sfxVolumes()));
}
