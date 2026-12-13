/** Two decimals, the panel's rounding for a rolled number. */
export const round2 = (v: number) => Math.round(v * 100) / 100;

/** A duration in seconds, at that same rounding. */
export const secs = (ms: number) => `${round2(ms / 1000)}s`;
