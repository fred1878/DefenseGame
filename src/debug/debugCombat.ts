export const DEBUG_ZERO_SPELL_COOLDOWN_KEY = "debugZeroSpellCooldown";
export const DEBUG_INFINITE_WALL_HP_KEY = "debugInfiniteWallHp";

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

/** Per save: the night wall does not lose HP from enemy hits. */
export function debugInfiniteWallHp(
  registry?: Phaser.Data.DataManager,
): boolean {
  return registry?.get(DEBUG_INFINITE_WALL_HP_KEY) === true;
}

export function setDebugInfiniteWallHp(
  registry: Phaser.Data.DataManager,
  value: boolean,
): void {
  registry.set(DEBUG_INFINITE_WALL_HP_KEY, value);
}
