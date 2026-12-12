import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import {
  buffSeconds,
  type TalentBuffEntry,
  type TalentBuffIcon,
} from "./talentBuffBar";

/** Talent-strip art (same sheet talent buffs use), one per player debuff. */
const DEBUFF_ICONS = {
  grievous: { sheet: "talent", name: "bleeding-wound" },
  chilled: { sheet: "talent", name: "snowflake-2", tint: 0x9ed4ff },
  dazed: { sheet: "talent", name: "pendulum-swing", tint: 0xd4c4a8 },
  weakened: { sheet: "talent", name: "joint", tint: 0xb8b0a8 },
  silence: { sheet: "talent", name: "magic-swirl", tint: 0x7a6e8a },
} as const satisfies Record<string, TalentBuffIcon>;

/** Buff strip shows whole seconds only; bucket remaining time to match. */
function wholeSecondRemainingMs(ms: number): number {
  const seconds = buffSeconds(ms);
  return seconds !== undefined && seconds > 0 ? seconds * 1000 : 0;
}

function roundPct(pct: number): number {
  return Math.round(pct * 10) / 10;
}

/** Expanded tooltip copy (tap the buff plate), with live potencies. */
export function playerDebuffDetailText(
  kind: keyof typeof DEBUFF_ICONS,
  status: PlayerStatusMap,
): string {
  switch (kind) {
    case "grievous": {
      const pct = roundPct(status.grievousHealReceivedPct());
      return `Healing from every source restores ${pct}% less until the wound closes.`;
    }
    case "chilled": {
      const pct = roundPct(status.chilledSlowPct());
      return `Frost slows movement by ${pct}%. If you are also dazed, only the stronger slow applies.`;
    }
    case "dazed": {
      const pct = roundPct(status.dazedSlowPct());
      return `Disoriented: movement slowed by ${pct}%. If you are also chilled, only the stronger slow applies.`;
    }
    case "weakened": {
      const pct = roundPct(status.weakenedDamageDealtPct());
      return `Melee and ranged weapon hits deal ${pct}% less damage.`;
    }
    case "silence":
      return `Cannot start new spells. Silence applied while you are casting stops the cast in progress.`;
  }
}

export function playerDebuffBuffEntries(
  status: PlayerStatusMap,
): TalentBuffEntry[] {
  const out: TalentBuffEntry[] = [];
  if (status.grievousActive()) {
    out.push({
      id: "debuff_grievous",
      label: "Grievous",
      icon: DEBUFF_ICONS.grievous,
      remainingMs: wholeSecondRemainingMs(status.grievousRemaining()),
      detail: playerDebuffDetailText("grievous", status),
    });
  }
  if (status.chilledActive()) {
    out.push({
      id: "debuff_chilled",
      label: "Chilled",
      icon: DEBUFF_ICONS.chilled,
      remainingMs: wholeSecondRemainingMs(status.chilledRemaining()),
      detail: playerDebuffDetailText("chilled", status),
    });
  }
  if (status.dazedActive()) {
    out.push({
      id: "debuff_dazed",
      label: "Dazed",
      icon: DEBUFF_ICONS.dazed,
      remainingMs: wholeSecondRemainingMs(status.dazedRemaining()),
      detail: playerDebuffDetailText("dazed", status),
    });
  }
  if (status.weakenedActive()) {
    out.push({
      id: "debuff_weakened",
      label: "Weakened",
      icon: DEBUFF_ICONS.weakened,
      remainingMs: wholeSecondRemainingMs(status.weakenedRemaining()),
      detail: playerDebuffDetailText("weakened", status),
    });
  }
  if (status.isSilenced()) {
    out.push({
      id: "debuff_silence",
      label: "Silenced",
      icon: DEBUFF_ICONS.silence,
      remainingMs: wholeSecondRemainingMs(status.silenceRemaining()),
      detail: playerDebuffDetailText("silence", status),
    });
  }
  return out;
}
