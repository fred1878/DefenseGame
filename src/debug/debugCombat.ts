export const DEBUG_ZERO_SPELL_COOLDOWN_KEY = "debugZeroSpellCooldown";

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
