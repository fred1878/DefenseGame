import type Phaser from "phaser";
import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import {
  buffDefinitionWarmIcons,
  buffIconKey,
  gearMechanicBuffViews,
  gearRampBuffViews,
  gearStackBuffViews,
  gearStackBuffWarmIcons,
  talentBuffViews,
  talentBuffWarmIcons,
} from "../../talents/talentCombat";
import { enemySpellStatusBuffEntries } from "./enemySpellStatusHud";
import { frostArmorBuffEntry } from "./frostArmorBuffHud";
import { playerDebuffBuffEntries } from "./playerDebuffHud";
import { shadowformBuffEntry } from "./shadowformBuffHud";
import {
  prewarmTalentBuffIcons,
  type TalentBuffEntry,
  type TalentBuffIcon,
} from "./talentBuffBar";

/** Live combat state the shared Defense/Adventure buff strip draws from. */
export type CombatBuffSource = {
  shadowformEndsAt: number;
  shadowformStartedAt: number;
  frostArmorEndsAt: number;
  frostArmorStartedAt: number;
  frostArmorChargesLeft: number;
  focusEnemyId: string | null;
  focusEnemyAlive: boolean;
  enemySpellStatus: EnemySpellStatusMap;
  playerStatus: PlayerStatusMap;
};

/** Every active talent, gear, shadowform, frost armor and status buff. */
export function combatBuffEntries(
  source: CombatBuffSource,
  now: number,
): TalentBuffEntry[] {
  const shadowformBuff = shadowformBuffEntry(
    source.shadowformEndsAt,
    source.shadowformStartedAt,
    now,
  );
  const frostArmorBuff = frostArmorBuffEntry(
    source.frostArmorEndsAt,
    source.frostArmorStartedAt,
    source.frostArmorChargesLeft,
    now,
  );
  const focusAfflictions =
    source.focusEnemyId !== null && source.focusEnemyAlive
      ? enemySpellStatusBuffEntries(
          source.focusEnemyId,
          source.enemySpellStatus,
        )
      : [];
  return [
    ...playerDebuffBuffEntries(source.playerStatus),
    ...focusAfflictions,
    ...talentBuffViews(),
    ...gearStackBuffViews(now),
    ...(shadowformBuff ? [shadowformBuff] : []),
    ...(frostArmorBuff ? [frostArmorBuff] : []),
    ...gearMechanicBuffViews(now),
    ...gearRampBuffViews(now),
  ];
}

/** Bake every possible buff icon once, shared by Defense and Adventure HUDs. */
export function prewarmCombatBuffIcons(scene: Phaser.Scene): void {
  const warmBuffIcons = new Map<string, TalentBuffIcon>();
  for (const icon of [
    ...talentBuffWarmIcons(),
    ...gearStackBuffWarmIcons(),
    ...buffDefinitionWarmIcons(),
  ]) {
    warmBuffIcons.set(buffIconKey(icon), icon);
  }
  prewarmTalentBuffIcons(scene, [...warmBuffIcons.values()]);
}
