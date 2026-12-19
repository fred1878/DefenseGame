import { buffTile, talentBuffDef } from "./buffDefinitions";
import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";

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
  return buffTile(
    talentBuffDef("armourStacks", { kind: "armourStacks", ...armour }),
    {
      stacks,
      stacksMax: armour.maxStacks,
      remainingMs: s.armourRemainingMs,
      durationMs: armour.ms,
    },
  );
}

function gritBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const grit = s.abilities.gritStacks;
  if (!grit) return null;
  const newest = s.newestHitTakenAt;
  if (s.gritStacks <= 0 || newest === undefined) return null;
  return buffTile(talentBuffDef("grit", { kind: "gritStacks", ...grit }), {
    stacks: s.gritStacks,
    stacksMax: grit.maxStacks,
    remainingMs: Math.max(0, grit.holdMs - (s.clockMs - newest)),
    durationMs: grit.holdMs,
  });
}

function holdLineBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const line = s.abilities.holdTheLine;
  if (!line || s.holdSteps <= 0) return null;
  return buffTile(
    talentBuffDef("holdTheLine", { kind: "holdTheLine", ...line }),
    {
      stacks: s.holdSteps,
      stacksMax: line.maxSteps,
    },
  );
}

function staticChargeBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const still = s.abilities.stillness;
  if (!still || s.stillnessRamp <= 0) return null;
  return buffTile(
    talentBuffDef("staticCharge", { kind: "stillness", ...still }),
    {
      // The percents are the ramp itself: 0 at rest, 100 at full charge.
      stacks: Math.round(s.stillnessRamp * 100),
      stacksMax: 100,
    },
  );
}

function rebukeBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const rebuke = s.abilities.thunderousRebuke;
  if (!rebuke) return null;
  return buffTile(
    talentBuffDef("thunderousRebuke", {
      kind: "thunderousRebuke",
      ...rebuke,
    }),
    {
      counter: { current: s.rebukeHits, max: rebuke.hits },
    },
  );
}

function loadedDeckBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const deck = s.abilities.loadedDeck;
  if (!deck || s.loadedDeckStacks <= 0) return null;
  return buffTile(
    talentBuffDef("loadedDeck", { kind: "loadedDeck", ...deck }),
    {
      stacks: s.loadedDeckStacks,
      stacksMax: deck.maxStacks,
    },
  );
}

function combustionBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const comb = s.abilities.combustion;
  if (!comb || s.combustionStacks <= 0) return null;
  return buffTile(
    talentBuffDef("combustion", { kind: "combustion", ...comb }),
    {
      stacks: s.combustionStacks,
    },
  );
}

function wideArcBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const wide = s.abilities.wideArc;
  if (!wide || s.wideArcStacks <= 0) return null;
  return buffTile(
    talentBuffDef("wideArc", { kind: "wideArcStacks", ...wide }),
    {
      stacks: s.wideArcStacks,
      stacksMax: wide.maxStacks,
    },
  );
}

function sureCritBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const sure = s.abilities.sureCrit;
  if (!sure || !s.sureCritCounter) return null;
  return buffTile(talentBuffDef("twentyFirst", { kind: "sureCrit", ...sure }), {
    counter: s.sureCritCounter,
  });
}

function movingSpeedBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const speed = s.abilities.movingSpeed;
  if (!speed || s.movingSpeedPct <= 0) return null;
  return buffTile(
    talentBuffDef("sandsOfTime", { kind: "movingSpeed", ...speed }),
    {
      stacks: Math.round(s.movingSpeedPct),
      stacksMax: Math.round(speed.maxPct),
    },
  );
}

function spellCritKillBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const pct = s.abilities.spellCritDamagePct;
  const pctPerKill = s.abilities.spellCritDamagePerKillPct;
  if (pctPerKill <= 0 || s.spellCritKills <= 0) return null;
  return buffTile(
    talentBuffDef("recklessSpellweaving", {
      kind: "spellCritDamage",
      pct,
      pctPerKill,
    }),
    { stacks: s.spellCritKills },
  );
}

function boneGuardBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const guard = s.abilities.allyKillWeaponDamage;
  if (!guard || s.allyKillStacks <= 0) return null;
  return buffTile(
    talentBuffDef("boneGuard", { kind: "allyKillWeaponDamage", ...guard }),
    {
      stacks: s.allyKillStacks,
    },
  );
}

function bloodthirstBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const thirst = s.abilities.bloodthirst;
  if (!thirst || s.bloodthirstKills <= 0) return null;
  return buffTile(
    talentBuffDef("bloodthirsty", { kind: "bloodthirst", ...thirst }),
    {
      stacks: s.bloodthirstKills,
    },
  );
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
