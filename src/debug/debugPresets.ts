import { setSfxVolumePercent } from "../audio/sfxVolume";
import { commitLiveDebugSettings } from "./saveDebugSettings";
import {
  setDebugDisablePlayerAggro,
  setDebugInfiniteWallHp,
  setDebugZeroSpellCooldown,
} from "./debugCombat";
import { setDebugInfiniteGold } from "./debugEconomy";

/** Stream / repro bundle: shopping, combat cheats, full SFX. */
export function applySandboxNightCheats(
  registry: Phaser.Data.DataManager,
): void {
  setDebugInfiniteGold(registry, true);
  setDebugZeroSpellCooldown(registry, true);
  setDebugDisablePlayerAggro(registry, true);
  setDebugInfiniteWallHp(registry, true);
  setSfxVolumePercent(100);
  commitLiveDebugSettings(registry);
}
