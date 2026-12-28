import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import { combatBuffEntries } from "../../ui/hud/combatBuffBar";
import type { TalentBuffEntry } from "../../ui/hud/talentBuffBar";

/** Live Adventure combat state the shared buff strip draws from. */
export type AdventureTalentBuffSource = {
  shadowformEndsAt: number;
  shadowformStartedAt: number;
  frostArmorEndsAt: number;
  frostArmorStartedAt: number;
  frostArmorChargesLeft: number;
  targeting: { focusEnemyId: string | null };
  findEnemyInstance: (
    id: string,
  ) => { damageable: { alive: boolean } } | undefined;
  enemySpellStatus: EnemySpellStatusMap;
  playerStatus: PlayerStatusMap;
};

/** Adventure adapter over the shared Defense/Adventure buff-entry list. */
export function adventureTalentBuffEntries(
  source: AdventureTalentBuffSource,
  now: number,
): TalentBuffEntry[] {
  const focusId = source.targeting.focusEnemyId;
  const focusAlive =
    focusId !== null &&
    source.findEnemyInstance(focusId)?.damageable.alive === true;
  return combatBuffEntries(
    {
      shadowformEndsAt: source.shadowformEndsAt,
      shadowformStartedAt: source.shadowformStartedAt,
      frostArmorEndsAt: source.frostArmorEndsAt,
      frostArmorStartedAt: source.frostArmorStartedAt,
      frostArmorChargesLeft: source.frostArmorChargesLeft,
      focusEnemyId: focusId,
      focusEnemyAlive: focusAlive,
      enemySpellStatus: source.enemySpellStatus,
      playerStatus: source.playerStatus,
    },
    now,
  );
}
