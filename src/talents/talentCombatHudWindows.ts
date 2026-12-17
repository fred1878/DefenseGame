import {
  BUFF_ICON_CARD_SHARP,
  BUFF_ICON_COIN,
  BUFF_ICON_GRAVE_PACT,
  BUFF_ICON_HASTE,
  BUFF_ICON_HOURGLASS,
  BUFF_ICON_REQUIEM,
  BUFF_ICON_SWORD,
  BUFF_ICON_WARD,
} from "./talentCombatHudIcons";
import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";
import { abilityLine } from "./talentText";

/**
 * The tiles that report a countdown: the refusal ward, timed talent windows
 * and the wager coin. Each reads its own clock against the snapshot's, so a
 * lapsed window drops out instead of showing zero seconds.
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
    pulse: true,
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

function critHasteBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const haste = s.abilities.critHaste;
  if (!haste || s.clockMs >= s.critHasteUntil) return null;
  return {
    id: "critHaste",
    label: "Card Sharp",
    icon: BUFF_ICON_CARD_SHARP,
    detail: abilityLine({ kind: "critHaste", ...haste }),
    remainingMs: s.critHasteUntil - s.clockMs,
    durationMs: haste.ms,
    pulse: true,
  };
}

function fatesClockBuffView(
  s: TalentBuffSnapshot,
  kind: "melee" | "spell",
): TalentBuffView | null {
  const speed = s.abilities.critMoveSpeed;
  if (!speed) return null;
  const until =
    kind === "melee" ? s.meleeCritSpeedUntil : s.spellCritSpeedUntil;
  if (s.clockMs >= until) return null;
  return {
    id: kind === "melee" ? "fatesClockMelee" : "fatesClockSpell",
    label: `Fate's Clock: ${kind}`,
    icon: BUFF_ICON_HOURGLASS,
    detail: abilityLine({ kind: "critMoveSpeed", ...speed }),
    remainingMs: until - s.clockMs,
    durationMs: speed.ms,
    pulse: true,
  };
}

function requiemBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const vamp = s.abilities.allySpellVamp;
  const live = s.requiem;
  if (!vamp || !live) return null;
  return {
    id: "requiem",
    label: "Requiem",
    icon: BUFF_ICON_REQUIEM,
    detail: abilityLine({ kind: "spellVampOnAllyHit", ...vamp }),
    stacks: live.stacks,
    remainingMs: live.remainingMs,
    durationMs: vamp.ms,
    pulse: true,
  };
}

function gravePactBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const pact = s.abilities.gravePact;
  if (!pact || s.gravePactRemainingMs <= 0) return null;
  return {
    id: "gravePact",
    label: "Grave Pact",
    icon: BUFF_ICON_GRAVE_PACT,
    detail: abilityLine({ kind: "gravePact", ...pact }),
    remainingMs: s.gravePactRemainingMs,
    durationMs: pact.ms,
    pulse: true,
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
    pulse: true,
  };
}

/** The countdown tiles, in the strip's order, without the lapsed ones. */
export function windowBuffViews(s: TalentBuffSnapshot): TalentBuffView[] {
  return [
    wardBuffView(s),
    meleeHasteBuffView(s),
    critHasteBuffView(s),
    fatesClockBuffView(s, "melee"),
    fatesClockBuffView(s, "spell"),
    meleeKillBuffView(s),
    requiemBuffView(s),
    gravePactBuffView(s),
    coinBuffView(s),
  ].filter((view): view is TalentBuffView => view !== null);
}
