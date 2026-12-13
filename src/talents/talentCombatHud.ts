import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import { rampLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import type { TalentAbilities } from "./talentAbilities";
import { abilityLine } from "./talentText";
import type { TalentAbility } from "./talentTypes";

/**
 * What the HUD strip draws from the talent combat state: buff tiles, icon
 * warm-up and the event callouts. Nothing here writes combat state — the
 * runtime hands over one `TalentBuffSnapshot` per frame — so the presentation
 * can be read (and tested) without the state machine behind it.
 */

/**
 * Notifications the HUD shows for a moment (wind callouts, the Nine Lives
 * save that arms the buffer, a turned crit, a rebuke wave). The runtime queues
 * them; the defense scene drains the queue once a frame and turns each into a
 * callout. Spending a charge is already visible as a pip going dark, so it is
 * not a second full-screen beat.
 */
export type TalentHudEvent =
  | { kind: "wind"; label: string; healPct: number }
  | { kind: "saved" }
  | { kind: "critTurned" }
  | { kind: "rebuke" }
  | { kind: "staticSurge" };

const hudEvents: TalentHudEvent[] = [];

/** Queue one callout for the next drain. */
export function queueTalentHudEvent(event: TalentHudEvent): void {
  hudEvents.push(event);
}

/** Take every event queued since the last call (empty when nothing happened). */
export function drainTalentHudEvents(): TalentHudEvent[] {
  if (hudEvents.length === 0) return [];
  const out = hudEvents.slice();
  hudEvents.length = 0;
  return out;
}

/** Drop any queued callout (the runtime resets between nights). */
export function clearTalentHudEvents(): void {
  hudEvents.length = 0;
}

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

function armourBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const armour = s.abilities.armourStacks;
  if (!armour) return null;
  const stacks =
    armour.armourPerRank > 0 ? s.armourBonus / armour.armourPerRank : 0;
  if (stacks <= 0 || s.armourRemainingMs <= 0) return null;
  return {
    id: "armourStacks",
    label: "Adaptive Armor",
    icon: { sheet: "talent", name: "armadillo" },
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
    icon: { sheet: "spell", key: "spell_icon_rend" },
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
    icon: { sheet: "talent", name: "spears" },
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
    icon: { sheet: "talent", name: "static" },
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
    icon: { sheet: "spell", key: "spell_icon_chain_lightning" },
    detail: abilityLine({ kind: "thunderousRebuke", ...rebuke }),
    counter: { current: s.rebukeHits, max: rebuke.hits },
  };
}

function wardBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  if (s.wardUntilMs <= s.clockMs) return null;
  return {
    id: "ward",
    label: "Ward",
    icon: { sheet: "talent", name: "templar-shield", tint: 0xf2c96b },
    // A ward only exists because a refusal fired, so the source is there in
    // play; no source means no description rather than a stale sentence.
    detail: s.wardSource ? abilityLine(s.wardSource) : "",
    remainingMs: s.wardUntilMs - s.clockMs,
  };
}

function meleeHasteBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const haste = s.abilities.meleeHaste;
  if (!haste || s.clockMs >= s.meleeHasteUntil) return null;
  return {
    id: "meleeHaste",
    label: "Second Cut",
    icon: { sheet: "talent", name: "windy-stripes" },
    detail: abilityLine({ kind: "meleeHasteOnHit", ...haste }),
    remainingMs: s.meleeHasteUntil - s.clockMs,
    durationMs: haste.ms,
  };
}

function meleeKillBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const stack = s.abilities.critDamageOnMeleeKill;
  if (!stack) return null;
  const newest = s.newestMeleeKillAt;
  if (s.meleeKillStacks <= 0 || newest === undefined) return null;
  return {
    id: "critDamageOnMeleeKill",
    label: "Gambler's Edge",
    icon: { sheet: "talent", name: "bloody-sword" },
    detail: abilityLine({ kind: "critDamageOnMeleeKill", ...stack }),
    stacks: s.meleeKillStacks,
    stacksMax: stack.maxStacks,
    remainingMs: Math.max(0, stack.ms - (s.clockMs - newest)),
    durationMs: stack.ms,
  };
}

function coinBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const coin = s.abilities.coin;
  if (!coin || s.coinRemainingMs <= 0) return null;
  return {
    id: "coin",
    label: s.coinHeads ? "Coin: heads" : "Coin: tails",
    icon: { sheet: "talent", name: "coinflip", tint: 0xe8c46a },
    detail: abilityLine({ kind: "coinFlip", ...coin }),
    remainingMs: s.coinRemainingMs,
    durationMs: s.coinHeads ? coin.payoutMs : coin.penaltyMs,
  };
}

/**
 * Every buff the HUD strip shows right now, in a stable order: armour stacks,
 * Grit, the planted line, the rebuke counter, the refusal ward and the coin.
 * Only live buffs are returned — a lapsed window drops out instead of showing
 * a zero-second entry.
 */
export function buffViewsFrom(s: TalentBuffSnapshot): TalentBuffView[] {
  return [
    armourBuffView(s),
    gritBuffView(s),
    holdLineBuffView(s),
    staticChargeBuffView(s),
    rebukeBuffView(s),
    wardBuffView(s),
    meleeHasteBuffView(s),
    meleeKillBuffView(s),
    coinBuffView(s),
  ].filter((view): view is TalentBuffView => view !== null);
}

/** Icons the HUD may need this night — baked during load, not on first hit. */
export function warmIconsFor(abilities: TalentAbilities): TalentBuffIcon[] {
  const icons: TalentBuffIcon[] = [];
  if (abilities.armourStacks) {
    icons.push({ sheet: "talent", name: "armadillo" });
  }
  if (abilities.gritStacks) {
    icons.push({ sheet: "spell", key: "spell_icon_rend" });
  }
  if (abilities.holdTheLine) {
    icons.push({ sheet: "talent", name: "spears" });
  }
  if (abilities.thunderousRebuke) {
    icons.push({ sheet: "spell", key: "spell_icon_chain_lightning" });
  }
  if (abilities.stillness) {
    icons.push({ sheet: "talent", name: "static" });
  }
  if (abilities.rewind || abilities.refuseDeath || abilities.fateRoll) {
    icons.push({ sheet: "talent", name: "templar-shield", tint: 0xf2c96b });
  }
  if (abilities.coin) {
    icons.push({ sheet: "talent", name: "coinflip", tint: 0xe8c46a });
  }
  if (abilities.meleeHaste) {
    icons.push({ sheet: "talent", name: "windy-stripes" });
  }
  if (abilities.critDamageOnMeleeKill) {
    icons.push({ sheet: "talent", name: "bloody-sword" });
  }
  return icons;
}

/** A ramp's HUD title and icon, keyed by the stat it raises. */
function rampBuffLook(stat: StatModifier["stat"]): {
  label: string;
  icon: TalentBuffIcon;
} {
  switch (stat) {
    case "attackSpeedPct":
      return {
        label: "Haste",
        icon: { sheet: "talent", name: "windy-stripes" },
      };
    case "spellDamagePct":
      return {
        label: "Mastery",
        icon: { sheet: "talent", name: "magic-swirl" },
      };
    case "spellCooldownPct":
      return {
        label: "Quickening",
        icon: { sheet: "talent", name: "hourglass" },
      };
    case "damagePct":
      return {
        label: "Reprisal",
        icon: { sheet: "talent", name: "bloody-sword" },
      };
    default:
      return {
        label: "Ramp",
        icon: { sheet: "talent", name: "crossed-swords" },
      };
  }
}

/** One HUD row per live gear ramp: current stacks and the decay clock. */
function rampBuffView(ramp: LiveRamp, now: number): TalentBuffView | null {
  const remainingMs = ramp.decayMs - Math.max(0, now - ramp.lastAt);
  if (remainingMs <= 0 || ramp.stacks <= 0) return null;
  const look = rampBuffLook(ramp.modifier.stat);
  return {
    id: ramp.key,
    label: look.label,
    icon: look.icon,
    stacks: ramp.stacks,
    remainingMs,
    durationMs: ramp.decayMs,
    detail: rampLabel(ramp),
  };
}

/** Gear ramp stacks for the HUD strip, in the equipped ramp order. */
export function gearRampBuffViews(now: number): TalentBuffView[] {
  return liveRamps()
    .map((ramp) => rampBuffView(ramp, now))
    .filter((view): view is TalentBuffView => view !== null);
}
