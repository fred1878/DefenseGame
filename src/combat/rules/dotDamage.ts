/**
 * Damage-over-time multiplier from gear (Kindling). It lives in the combat
 * layer so DoT application and ticking paths can read it without importing
 * `gear/`; the gear runtime sets it whenever the loadout changes.
 */
let mult = 1;

export function setDotDamageMult(next: number): void {
  mult = Number.isFinite(next) && next > 0 ? next : 1;
}

/** Multiplier applied once, when a DoT is applied (not on every tick). */
export function dotDamageMult(): number {
  return mult;
}
