import {
  buffTile,
  fatesClockBuffDef,
  talentBuffDef,
  wardBuffDef,
} from "./buffDefinitions";
import type {
  TalentBuffSnapshot,
  TalentBuffView,
} from "./talentCombatHudTypes";

/**
 * The tiles that report a countdown: the refusal ward, timed talent windows
 * and the wager coin. Each reads its own clock against the snapshot's, so a
 * lapsed window drops out instead of showing zero seconds.
 */

function wardBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  if (s.wardUntilMs <= s.clockMs) return null;
  return buffTile(wardBuffDef(s.wardSource), {
    remainingMs: s.wardUntilMs - s.clockMs,
  });
}

function meleeHasteBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const haste = s.abilities.meleeHaste;
  if (!haste || s.clockMs >= s.meleeHasteUntil) return null;
  return buffTile(
    talentBuffDef("meleeHaste", { kind: "meleeHasteOnHit", ...haste }),
    {
      remainingMs: s.meleeHasteUntil - s.clockMs,
      durationMs: haste.ms,
    },
  );
}

function meleeKillBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const stack = s.abilities.critDamageOnMeleeKill;
  if (!stack) return null;
  const newest = s.newestMeleeKillAt;
  if (s.meleeKillStacks <= 0 || newest === undefined) return null;
  return buffTile(
    talentBuffDef("critDamageOnMeleeKill", {
      kind: "critDamageOnMeleeKill",
      ...stack,
    }),
    {
      stacks: s.meleeKillStacks,
      stacksMax: stack.maxStacks,
      remainingMs: Math.max(0, stack.ms - (s.clockMs - newest)),
      durationMs: stack.ms,
    },
  );
}

function critHasteBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const haste = s.abilities.critHaste;
  if (!haste || s.clockMs >= s.critHasteUntil) return null;
  return buffTile(talentBuffDef("critHaste", { kind: "critHaste", ...haste }), {
    remainingMs: s.critHasteUntil - s.clockMs,
    durationMs: haste.ms,
  });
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
  return buffTile(fatesClockBuffDef(kind, speed), {
    remainingMs: until - s.clockMs,
    durationMs: speed.ms,
  });
}

function requiemBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const vamp = s.abilities.allySpellVamp;
  const live = s.requiem;
  if (!vamp || !live) return null;
  return buffTile(
    talentBuffDef("requiem", { kind: "spellVampOnAllyHit", ...vamp }),
    {
      stacks: live.stacks,
      remainingMs: live.remainingMs,
      durationMs: vamp.ms,
    },
  );
}

function gravePactBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const pact = s.abilities.gravePact;
  if (!pact || s.gravePactRemainingMs <= 0) return null;
  return buffTile(talentBuffDef("gravePact", { kind: "gravePact", ...pact }), {
    remainingMs: s.gravePactRemainingMs,
    durationMs: pact.ms,
  });
}

function coinBuffView(s: TalentBuffSnapshot): TalentBuffView | null {
  const coin = s.abilities.coin;
  if (!coin || s.coinRemainingMs <= 0) return null;
  return buffTile(talentBuffDef("coin", { kind: "coinFlip", ...coin }), {
    label: s.coinHeads ? "Coin: heads" : "Coin: tails",
    remainingMs: s.coinRemainingMs,
    durationMs: s.coinHeads ? coin.payoutMs : coin.penaltyMs,
  });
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
