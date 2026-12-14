import type { TalentAbilities } from "./talentAbilities";
import type { TalentAbility } from "./talentTypes";

/**
 * The shapes the HUD strip draws: one tile, its art, and the snapshot of live
 * talent state the tiles read. Plain data only, so the strip reads the runtime
 * without holding on to it.
 */

/**
 * The art a HUD buff tile draws: a talent-strip silhouette (tinted) or a
 * coloured spell icon. Plain names/keys only, so the talent layer stays out of
 * the UI's icon modules.
 */
export type TalentBuffIcon =
  | { sheet: "talent"; name: string; tint?: number }
  | { sheet: "spell"; key: string };

/** One live buff the HUD strip shows: stacks and/or the seconds left. */
export type TalentBuffView = {
  id: string;
  label: string;
  icon: TalentBuffIcon;
  stacks?: number;
  stacksMax?: number;
  remainingMs?: number;
  durationMs?: number;
  /** A hit counter rather than stacks (Thunderous Rebuke). */
  counter?: { current: number; max: number };
  /** One-line explanation for the HUD tooltip. */
  detail?: string;
};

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
};
