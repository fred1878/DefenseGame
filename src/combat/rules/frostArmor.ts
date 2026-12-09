/** Frost Armor (Flash Freeze Guard) shell timing helpers. */

export function frostArmorShellActive(
  endsAt: number,
  chargesLeft: number,
  nowMs: number,
): boolean {
  return endsAt > nowMs && chargesLeft > 0;
}

export function frostArmorBuffRemainingMs(
  endsAt: number,
  nowMs: number,
): number {
  if (endsAt <= nowMs) return 0;
  return endsAt - nowMs;
}
