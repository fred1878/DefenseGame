const KEY = "hitStopClockOffsetMs";

type RegistryLike = {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
};

/** Real time removed from this scene's gameplay clock by hit-stop freezes. */
export function hitStopClockOffsetMs(
  registry: RegistryLike | undefined,
): number {
  const value = registry?.get(KEY);
  return typeof value === "number" ? value : 0;
}

export function setHitStopClockOffsetMs(
  registry: RegistryLike | undefined,
  value: number,
): void {
  registry?.set(KEY, Math.max(0, value));
}
