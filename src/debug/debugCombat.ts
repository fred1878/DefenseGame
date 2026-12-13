export const DEBUG_ZERO_SPELL_COOLDOWN_KEY = "debugZeroSpellCooldown";
export const DEBUG_DISABLE_PLAYER_AGGRO_KEY = "debugDisablePlayerAggro";

/** Per save: player spell casts do not arm or respect cooldowns. */
export function debugZeroSpellCooldown(
  registry: Phaser.Data.DataManager,
): boolean {
  return registry.get(DEBUG_ZERO_SPELL_COOLDOWN_KEY) === true;
}

export function setDebugZeroSpellCooldown(
  registry: Phaser.Data.DataManager,
  value: boolean,
): void {
  registry.set(DEBUG_ZERO_SPELL_COOLDOWN_KEY, value);
}

/** Per save: enemies ignore the player for aggro, chase memory, and player swings. */
export function debugDisablePlayerAggro(
  registry?: Phaser.Data.DataManager,
): boolean {
  return registry?.get(DEBUG_DISABLE_PLAYER_AGGRO_KEY) === true;
}

export function setDebugDisablePlayerAggro(
  registry: Phaser.Data.DataManager,
  value: boolean,
): void {
  registry.set(DEBUG_DISABLE_PLAYER_AGGRO_KEY, value);
}
