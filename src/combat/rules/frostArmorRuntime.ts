import { frostArmorShellActive, frostArmorBuffRemainingMs } from "./frostArmor";

export type FrostArmorRunSnapshot = {
  endsAt: number;
  chargesLeft: number;
  absorbPerCharge: number;
};

let snapshot: FrostArmorRunSnapshot = {
  endsAt: 0,
  chargesLeft: 0,
  absorbPerCharge: 0,
};
let shatterHandler: (() => void) | null = null;
let nowMs = 0;

export function resetFrostArmorRuntime(): void {
  snapshot = { endsAt: 0, chargesLeft: 0, absorbPerCharge: 0 };
  shatterHandler = null;
  nowMs = 0;
}

export function setFrostArmorShatterHandler(
  handler: (() => void) | null,
): void {
  shatterHandler = handler;
}

export function setFrostArmorClock(ms: number): void {
  nowMs = ms;
}

export function syncFrostArmorFromRun(state: FrostArmorRunSnapshot): void {
  snapshot = { ...state };
}

export function readFrostArmorSnapshot(): Readonly<FrostArmorRunSnapshot> {
  return snapshot;
}

export function pullFrostArmorRunFields(run: {
  frostArmorEndsAt: number;
  frostArmorChargesLeft: number;
  frostArmorAbsorbPerCharge: number;
}): void {
  run.frostArmorEndsAt = snapshot.endsAt;
  run.frostArmorChargesLeft = snapshot.chargesLeft;
  run.frostArmorAbsorbPerCharge = snapshot.absorbPerCharge;
}

/** Timer expiry: shell fades with no shatter. */
export function tickFrostArmorExpiry(now: number): boolean {
  nowMs = now;
  if (snapshot.endsAt <= 0 || snapshot.endsAt > now) return false;
  snapshot = { endsAt: 0, chargesLeft: 0, absorbPerCharge: 0 };
  return true;
}

/**
 * After aegis: absorb on melee while the shell has charges. Spends one charge per
 * mitigated swing; triggers shatter when the last charge is spent.
 */
export function frostArmorMitigateMelee(amount: number): number {
  if (
    amount <= 0 ||
    !frostArmorShellActive(snapshot.endsAt, snapshot.chargesLeft, nowMs)
  ) {
    return amount;
  }
  const absorbed = Math.min(amount, snapshot.absorbPerCharge);
  const remaining = amount - absorbed;
  snapshot.chargesLeft -= 1;
  if (snapshot.chargesLeft <= 0) {
    snapshot.endsAt = 0;
    shatterHandler?.();
  }
  return remaining;
}

export function frostArmorHudCharges(): number {
  if (snapshot.endsAt <= nowMs) return 0;
  return Math.max(0, snapshot.chargesLeft);
}

export function frostArmorHudRemainingMs(): number {
  return frostArmorBuffRemainingMs(snapshot.endsAt, nowMs);
}
