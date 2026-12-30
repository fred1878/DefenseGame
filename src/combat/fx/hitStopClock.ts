/** Real time removed from the Defense gameplay clock by hit-stop freezes. */
let offsetMs = 0;

export function hitStopClockOffsetMs(): number {
  return offsetMs;
}

export function setHitStopClockOffsetMs(value: number): void {
  offsetMs = Math.max(0, value);
}
