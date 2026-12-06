/** Wind-up 0→4 by the first damage tick at 250 ms. */
export const CONE_FIRE_WINDUP_FRAME_MS = 62.5;
/** Inter-tick and tail steps (4→7, loop legs, 4→17). */
export const CONE_FIRE_PULSE_FRAME_MS = 31.25;
export const CONE_FIRE_TICK_MS = 250;
export const CONE_FIRE_FINAL_TICK_MS = 750;

export type ConeFireIncinerateCue = { atMs: number; frame: number };

const PULSE_AFTER_TICK: readonly number[] = [5, 6, 7, 1, 2, 3, 4];

function frameIndexAtMs(
  elapsedMs: number,
  cues: readonly ConeFireIncinerateCue[],
): number {
  let frame = 0;
  for (const cue of cues) {
    if (cue.atMs > elapsedMs) break;
    frame = cue.frame;
  }
  return frame;
}

function pushPostTickPulse(
  cues: ConeFireIncinerateCue[],
  tickMs: number,
): void {
  if (tickMs > CONE_FIRE_TICK_MS) {
    cues.push({ atMs: tickMs, frame: 4 });
  }
  PULSE_AFTER_TICK.forEach((frame, i) => {
    cues.push({
      atMs: tickMs + (i + 1) * CONE_FIRE_PULSE_FRAME_MS,
      frame,
    });
  });
}

/** Schedule for the 750 ms channel (no post–tick-3 pulse loop). */
export function buildConeOfFireChannelCues(): ConeFireIncinerateCue[] {
  const cues: ConeFireIncinerateCue[] = [];
  for (let f = 0; f <= 4; f++) {
    cues.push({ atMs: f * CONE_FIRE_WINDUP_FRAME_MS, frame: f });
  }
  pushPostTickPulse(cues, CONE_FIRE_TICK_MS);
  pushPostTickPulse(cues, 500);
  cues.push({ atMs: CONE_FIRE_FINAL_TICK_MS, frame: 4 });
  return cues;
}

/** After natural channel end: linear 5→17 (starts one pulse step after the final tick). */
export function buildConeOfFireTailCues(): ConeFireIncinerateCue[] {
  const cues: ConeFireIncinerateCue[] = [];
  let t = CONE_FIRE_FINAL_TICK_MS + CONE_FIRE_PULSE_FRAME_MS;
  for (let f = 5; f <= 17; f++) {
    cues.push({ atMs: t, frame: f });
    t += CONE_FIRE_PULSE_FRAME_MS;
  }
  return cues;
}

export const CONE_OF_FIRE_CHANNEL_CUES = buildConeOfFireChannelCues();
export const CONE_OF_FIRE_TAIL_CUES = buildConeOfFireTailCues();

export function coneOfFireIncinerateEndMs(
  tailCues: ConeFireIncinerateCue[] = CONE_OF_FIRE_TAIL_CUES,
): number {
  const last = tailCues[tailCues.length - 1]!;
  return last.atMs + CONE_FIRE_PULSE_FRAME_MS;
}

export function coneOfFireFrameIndexAtMs(
  elapsedMs: number,
  cues: readonly ConeFireIncinerateCue[] = CONE_OF_FIRE_CHANNEL_CUES,
): number {
  return frameIndexAtMs(elapsedMs, cues);
}

/** Frames after {@link onChannelComplete}: hold tick-3 pose at 750 ms, then tail 5→17. */
export function coneOfFireTailFrameIndexAtMs(elapsedMs: number): number {
  if (elapsedMs < CONE_FIRE_FINAL_TICK_MS) {
    return coneOfFireFrameIndexAtMs(elapsedMs);
  }
  if (elapsedMs < CONE_FIRE_FINAL_TICK_MS + CONE_FIRE_PULSE_FRAME_MS) {
    return 4;
  }
  return frameIndexAtMs(elapsedMs, CONE_OF_FIRE_TAIL_CUES);
}

export type ConeFireIncinerateCancelPolicy =
  | "immediate"
  | "extendThroughFrame7";

/** Sample halfway into the current cue step so mid-frame cancels match the visible frame. */
export function coneOfFireInterruptFrameIndex(elapsedMs: number): number {
  return coneOfFireFrameIndexAtMs(elapsedMs + CONE_FIRE_PULSE_FRAME_MS / 2);
}

/** After a damage tick: finish 5→7; in the pre-tick loop ramp (frames 1–3): cut immediately. */
export function coneOfFireIncinerateCancelPolicy(
  elapsedMs: number,
  frame: number = coneOfFireInterruptFrameIndex(elapsedMs),
): ConeFireIncinerateCancelPolicy {
  if (frame >= 5 && frame <= 7) {
    if (
      (elapsedMs > CONE_FIRE_TICK_MS && elapsedMs < 375) ||
      (elapsedMs > 500 && elapsedMs < 625)
    ) {
      return "extendThroughFrame7";
    }
  }
  if (frame >= 1 && frame <= 3) {
    if (
      (elapsedMs >= 375 && elapsedMs < 500) ||
      (elapsedMs >= 625 && elapsedMs < CONE_FIRE_FINAL_TICK_MS)
    ) {
      return "immediate";
    }
  }
  return "immediate";
}

/** Wall-clock time when the current post-tick 5→7 extension ends (loop to frame 1). */
export function coneOfFirePostTickExtensionEndMs(
  elapsedMs: number,
): number | null {
  if (elapsedMs > CONE_FIRE_TICK_MS && elapsedMs <= 375) return 375;
  if (elapsedMs > 500 && elapsedMs <= 625) return 625;
  return null;
}
