import {
  BUFF_ICON_ARMOUR,
  BUFF_ICON_BLOODTHIRST,
  BUFF_ICON_BONE_GUARD,
  BUFF_ICON_COMBUSTION,
  BUFF_ICON_GRIT,
  BUFF_ICON_HOLD_LINE,
  BUFF_ICON_LOADED_DECK,
  BUFF_ICON_MAGIC_SWIRL,
  BUFF_ICON_REBUKE,
  BUFF_ICON_SANDS_OF_TIME,
  BUFF_ICON_STATIC_CHARGE,
  BUFF_ICON_TWENTY_FIRST,
  BUFF_ICON_WIDE_ARC,
} from "./talentCombatHudIcons";
import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
import { abilityLine } from "./talentText";

/**
 * The tiles that report a live talent count or ramp: Adaptive Armor, Grit,
 * Hold the Line, Static Charge, the hit counters and the stacking talents.
 * A stacking tile returns null at zero or after its window lapses, so the
 * strip shows only live state; the hit counters always track progress.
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

function loadedDeckBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const deck = s.abilities.loadedDeck;
  if (!deck || s.loadedDeckStacks <= 0) return null;
  return {
    id: "loadedDeck",
    label: "Loaded Deck",
    icon: BUFF_ICON_LOADED_DECK,
    detail: abilityLine({ kind: "loadedDeck", ...deck }),
    stacks: s.loadedDeckStacks,
    stacksMax: deck.maxStacks,
  };
}

function combustionBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const comb = s.abilities.combustion;
  if (!comb || s.combustionStacks <= 0) return null;
  return {
    id: "combustion",
    label: "Combustion",
    icon: BUFF_ICON_COMBUSTION,
    detail: abilityLine({ kind: "combustion", ...comb }),
    stacks: s.combustionStacks,
  };
}

function wideArcBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const wide = s.abilities.wideArc;
  if (!wide || s.wideArcStacks <= 0) return null;
  return {
    id: "wideArc",
    label: "Wide Arc",
    icon: BUFF_ICON_WIDE_ARC,
    detail: abilityLine({ kind: "wideArcStacks", ...wide }),
    stacks: s.wideArcStacks,
    stacksMax: wide.maxStacks,
  };
}

function sureCritBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const sure = s.abilities.sureCrit;
  if (!sure || !s.sureCritCounter) return null;
  return {
    id: "twentyFirst",
    label: "The Twenty-First",
    icon: BUFF_ICON_TWENTY_FIRST,
    detail: abilityLine({ kind: "sureCrit", ...sure }),
    counter: s.sureCritCounter,
  };
}

function movingSpeedBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const speed = s.abilities.movingSpeed;
  if (!speed || s.movingSpeedPct <= 0) return null;
  return {
    id: "sandsOfTime",
    label: "Sands of Time",
    icon: BUFF_ICON_SANDS_OF_TIME,
    detail: abilityLine({ kind: "movingSpeed", ...speed }),
    stacks: Math.round(s.movingSpeedPct),
    stacksMax: Math.round(speed.maxPct),
  };
}

function spellCritKillBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  if (s.abilities.spellCritDamagePerKillPct <= 0 || s.spellCritKills <= 0) {
    return null;
  }
  return {
    id: "recklessSpellweaving",
    label: "Reckless Spellweaving",
    icon: BUFF_ICON_MAGIC_SWIRL,
    detail: abilityLine({
      kind: "spellCritDamage",
      pct: s.abilities.spellCritDamagePct,
      pctPerKill: s.abilities.spellCritDamagePerKillPct,
    }),
    stacks: s.spellCritKills,
  };
}

function boneGuardBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const guard = s.abilities.allyKillWeaponDamage;
  if (!guard || s.allyKillStacks <= 0) return null;
  return {
    id: "boneGuard",
    label: "Bone Guard",
    icon: BUFF_ICON_BONE_GUARD,
    detail: abilityLine({ kind: "allyKillWeaponDamage", ...guard }),
    stacks: s.allyKillStacks,
  };
}

function bloodthirstBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const thirst = s.abilities.bloodthirst;
  if (!thirst || s.bloodthirstKills <= 0) return null;
  return {
    id: "bloodthirsty",
    label: "Bloodthirsty",
    icon: BUFF_ICON_BLOODTHIRST,
    detail: abilityLine({ kind: "bloodthirst", ...thirst }),
    stacks: s.bloodthirstKills,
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
    loadedDeckBuffView(s),
    combustionBuffView(s),
    wideArcBuffView(s),
    sureCritBuffView(s),
    movingSpeedBuffView(s),
    spellCritKillBuffView(s),
    boneGuardBuffView(s),
    bloodthirstBuffView(s),
  ].filter((view): view is TalentBuffView => view !== null);
}
