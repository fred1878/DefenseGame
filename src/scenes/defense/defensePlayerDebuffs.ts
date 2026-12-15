import type { EnemyOnHitPlayerDebuff } from "../../combat/rules/playerDebuffs";
import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import type { SpellCastController } from "../../combat/rules/SpellCastController";

export function applyPlayerDebuffsFromList(
  status: PlayerStatusMap,
  debuffs: readonly EnemyOnHitPlayerDebuff[] | undefined,
  spellCaster?: SpellCastController,
): void {
  if (!debuffs?.length) return;
  const hadSilence = status.isSilenced();
  status.applyDebuffs(debuffs);
  if (!hadSilence && status.isSilenced()) {
    spellCaster?.cancelForSilence();
  }
}
