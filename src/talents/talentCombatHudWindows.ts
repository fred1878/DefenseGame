import {
  BUFF_ICON_COIN,
  BUFF_ICON_HASTE,
  BUFF_ICON_SWORD,
  BUFF_ICON_WARD,
} from "./talentCombatHudIcons";
import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
import { abilityLine } from "./talentText";

/**
 * The tiles that report a countdown: the refusal ward, Second Cut's haste,
 * Gambler's Edge's kill stacks and the wager coin. Each reads its own clock
 * against the snapshot's, so a lapsed window drops out instead of showing zero
 * seconds.
 */

function wardBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  if (s.wardUntilMs <= s.clockMs) return null;
  return {
    id: "ward",
    label: "Ward",
    icon: BUFF_ICON_WARD,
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
    icon: BUFF_ICON_HASTE,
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
    icon: BUFF_ICON_SWORD,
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
    icon: BUFF_ICON_COIN,
    detail: abilityLine({ kind: "coinFlip", ...coin }),
    remainingMs: s.coinRemainingMs,
    durationMs: s.coinHeads ? coin.payoutMs : coin.penaltyMs,
  };
}

/** The countdown tiles, in the strip's order, without the lapsed ones. */
export function windowBuffViews(s: TalentBuffSnapshot): TalentBuffView[] {
  return [
    wardBuffView(s),
    meleeHasteBuffView(s),
    meleeKillBuffView(s),
    coinBuffView(s),
  ].filter((view): view is TalentBuffView => view !== null);
}
