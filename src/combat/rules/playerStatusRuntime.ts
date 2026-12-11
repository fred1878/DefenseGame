import type { PlayerStatusMap } from "./playerDebuffs";

let active: PlayerStatusMap | null = null;

export function setPlayerStatusMap(map: PlayerStatusMap | null): void {
  active = map;
}

export function playerStatusHealingMult(): number {
  return active?.healingMult() ?? 1;
}

export function playerStatusMoveSpeedMult(): number {
  return active?.moveSpeedMult() ?? 1;
}

export function playerStatusWeaponDamageMult(): number {
  return active?.weaponDamageMult() ?? 1;
}

export function playerStatusIsSilenced(): boolean {
  return active?.isSilenced() ?? false;
}

export function tickPlayerStatus(deltaMs: number): void {
  active?.tick(deltaMs);
}

export function playerStatusSnapshot(): PlayerStatusMap | null {
  return active;
}
