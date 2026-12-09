import type { Player } from "../../entities/Player";

/** Iced plate read on the LPC hero (gear frost tone, a touch brighter). */
export const FROST_ARMOR_PLAYER_TINT = 0xb0e8ff;
const FROST_ARMOR_PLAYER_ALPHA_MIN = 0.88;
const FROST_ARMOR_PLAYER_ALPHA_MAX = 0.96;
/** Soft shine pulse while charges remain (ms). */
const FROST_ARMOR_PLAYER_PULSE_MS = 900;

/**
 * Player-body treatment while Frost Armor shell is up. Caller should run
 * {@link syncShadowformRuntime} afterward so shadowform wins when both buffs
 * overlap.
 */
export function syncFrostArmorPlayerFx(
  player: Player | undefined,
  active: boolean,
  nowMs: number,
): void {
  const spr = player?.sprite;
  if (!spr) return;
  if (!active) {
    spr.clearTint();
    spr.setAlpha(1);
    return;
  }
  const phase =
    (nowMs % FROST_ARMOR_PLAYER_PULSE_MS) / FROST_ARMOR_PLAYER_PULSE_MS;
  const breathe = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
  const alpha =
    FROST_ARMOR_PLAYER_ALPHA_MIN +
    (FROST_ARMOR_PLAYER_ALPHA_MAX - FROST_ARMOR_PLAYER_ALPHA_MIN) * breathe;
  spr.setTint(FROST_ARMOR_PLAYER_TINT);
  spr.setAlpha(alpha);
}
