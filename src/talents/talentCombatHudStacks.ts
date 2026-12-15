import {
  BUFF_ICON_ARMOUR,
  BUFF_ICON_GRIT,
  BUFF_ICON_HOLD_LINE,
  BUFF_ICON_REBUKE,
  BUFF_ICON_STATIC_CHARGE,
} from "./talentCombatHudIcons";
import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
import { abilityLine } from "./talentText";

/**
 * The tiles that report a count that climbs during the fight: Adaptive Armor's
 * stacks, Grit, the planted line's steps, Static Charge's ramp and Thunderous
 * Rebuke's hit counter. A tile whose count is zero or whose window lapsed
 * returns null, so the strip shows no zero-second entry.
 */

function armourBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const armour = s.abilities.armourStacks;
  if (!armour) return null;
  const stacks =
    armour.armourPerRank > 0 ? s.armourBonus / armour.armourPerRank : 0;
  if (stacks <= 0 || s.armourRemainingMs <= 0) return null;
  return {
    id: "armourStacks",
    label: "Adaptive Armor",
    icon: BUFF_ICON_ARMOUR,
    // Worded and numbered by the talent card's own helper: a rebalance cannot
    // leave the strip quoting the old numbers.
    detail: abilityLine({ kind: "armourStacks", ...armour }),
    stacks,
    stacksMax: armour.maxStacks,
    remainingMs: s.armourRemainingMs,
    durationMs: armour.ms,
  };
}

function gritBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const grit = s.abilities.gritStacks;
  if (!grit) return null;
  const newest = s.newestHitTakenAt;
  if (s.gritStacks <= 0 || newest === undefined) return null;
  return {
    id: "grit",
    label: "Grit",
    icon: BUFF_ICON_GRIT,
    detail: abilityLine({ kind: "gritStacks", ...grit }),
    stacks: s.gritStacks,
    stacksMax: grit.maxStacks,
    remainingMs: Math.max(0, grit.holdMs - (s.clockMs - newest)),
    durationMs: grit.holdMs,
  };
}

function holdLineBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const line = s.abilities.holdTheLine;
  if (!line || s.holdSteps <= 0) return null;
  return {
    id: "holdTheLine",
    label: "Hold the Line",
    icon: BUFF_ICON_HOLD_LINE,
    detail: abilityLine({ kind: "holdTheLine", ...line }),
    stacks: s.holdSteps,
    stacksMax: line.maxSteps,
  };
}

function staticChargeBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const still = s.abilities.stillness;
  if (!still || s.stillnessRamp <= 0) return null;
  return {
    id: "staticCharge",
    label: "Static Charge",
    icon: BUFF_ICON_STATIC_CHARGE,
    // The percents are the ramp itself: 0 at rest, 100 at full charge.
    stacks: Math.round(s.stillnessRamp * 100),
    stacksMax: 100,
    detail: abilityLine({ kind: "stillness", ...still }),
  };
}

function rebukeBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const rebuke = s.abilities.thunderousRebuke;
  if (!rebuke) return null;
  return {
    id: "thunderousRebuke",
    label: "Thunderous Rebuke",
    icon: BUFF_ICON_REBUKE,
    detail: abilityLine({ kind: "thunderousRebuke", ...rebuke }),
    counter: { current: s.rebukeHits, max: rebuke.hits },
  };
}

/** The climbing-count tiles, in the strip's order, without the lapsed ones. */
export function stackBuffViews(s: TalentBuffSnapshot): TalentBuffView[] {
  return [
    armourBuffView(s),
    gritBuffView(s),
    holdLineBuffView(s),
    staticChargeBuffView(s),
    rebukeBuffView(s),
  ].filter((view): view is TalentBuffView => view !== null);
}
