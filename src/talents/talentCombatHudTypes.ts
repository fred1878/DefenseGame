import type { BuffTile } from "./buffDefinitions";
import type { TalentAbilities } from "./talentAbilities";
import type { TalentAbility } from "./talentTypes";

/**
 * The shapes the HUD strip draws: one tile, its art, and the snapshot of live
 * talent state the tiles read. Plain data only, so the strip reads the runtime
 * without holding on to it.
 */

export type { BuffIcon as TalentBuffIcon } from "./buffDefinitions";

/** One live buff the HUD strip shows: stacks and/or the seconds left. */
export type TalentBuffView = BuffTile;

/**
 * Everything the buff tiles read, gathered once per frame by the runtime: the
 * learned abilities plus the live windows, stacks and counters.
 */
export type TalentBuffSnapshot = {
  abilities: TalentAbilities;
  /** The scene clock the windows are measured against. */
  clockMs: number;
  /** Live armour from Adaptive Armor stacks. */
  armourBonus: number;
  armourRemainingMs: number;
  gritStacks: number;
  newestHitTakenAt: number | undefined;
  holdSteps: number;
  stillnessRamp: number;
  rebukeHits: number;
  wardUntilMs: number;
  /** The refusal that paid the live ward (null when no ward is up). */
  wardSource: TalentAbility | null;
  meleeHasteUntil: number;
  meleeKillStacks: number;
  newestMeleeKillAt: number | undefined;
  coinRemainingMs: number;
  coinHeads: boolean;
  /** Loaded Deck: cards loaded this night. */
  loadedDeckStacks: number;
  /** Combustion: failed spell crits banked since the last spell crit. */
  combustionStacks: number;
  /** Wide Arc: melee stacks banked by enemy hits. */
  wideArcStacks: number;
  /** The Twenty-First: hits counted toward the next certain crit. */
  sureCritCounter: { current: number; max: number } | null;
  /** Sands of Time: live move-speed percent. */
  movingSpeedPct: number;
  /** Card Sharp: when its crit-haste window ends. */
  critHasteUntil: number;
  /** Fate's Clock: when its melee- and spell-crit windows end. */
  meleeCritSpeedUntil: number;
  spellCritSpeedUntil: number;
  /** Requiem: live ally windows and the longest one left (null = none). */
  requiem: { stacks: number; remainingMs: number } | null;
  /** Grave Pact: window left after an ally's death. */
  gravePactRemainingMs: number;
  /** Bone Guard: ally kills banked this fight. */
  allyKillStacks: number;
  /** Reckless Spellweaving: kills banked this night. */
  spellCritKills: number;
  /** Bloodthirsty: kills that added max HP this fight. */
  bloodthirstKills: number;
};
