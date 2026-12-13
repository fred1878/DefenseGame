import { setSfxVolumePercent } from "../audio/sfxVolume";
import { commitLiveDebugSettings } from "./saveDebugSettings";
import { setDebugZeroSpellCooldown } from "./debugCombat";
import { setDebugInfiniteGold } from "./debugEconomy";

/** Stream / repro bundle: free shopping, spammable spells, full SFX. */
export function applySandboxNightCheats(
  registry: Phaser.Data.DataManager,
): void {
  setDebugInfiniteGold(registry, true);
  setDebugZeroSpellCooldown(registry, true);
  setSfxVolumePercent(100);
  commitLiveDebugSettings(registry);
}
