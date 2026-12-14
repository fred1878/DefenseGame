import {
  debuffTooltipDetailPlain,
  playerDebuffTooltipDetail,
  type PlayerDebuffTooltipKind,
} from "../../combat/rules/playerDebuffTooltipCopy";
import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import {
  buffSeconds,
  type TalentBuffEntry,
  type TalentBuffIcon,
} from "./talentBuffBar";
import type { BuffTooltipDetailSegment } from "./buffTooltipDetailLayout";

/** Talent-strip art (same sheet talent buffs use), one per player debuff. */
const DEBUFF_ICONS = {
  grievous: { sheet: "talent", name: "bleeding-wound" },
  chilled: { sheet: "talent", name: "snowflake-2", tint: 0x9ed4ff },
  dazed: { sheet: "talent", name: "pendulum-swing", tint: 0xd4c4a8 },
  weakened: { sheet: "talent", name: "joint", tint: 0xb8b0a8 },
  silence: { sheet: "talent", name: "magic-swirl", tint: 0x7a6e8a },
} as const satisfies Record<string, TalentBuffIcon>;

type DebuffKind = keyof typeof DEBUFF_ICONS;

/** Buff strip shows whole seconds only; bucket remaining time to match. */
function wholeSecondRemainingMs(ms: number): number {
  const seconds = buffSeconds(ms);
  // Rows are built only for debuffs with time left, so a zero second bucket
  // never reaches the strip.
  /* v8 ignore next -- rows only carry a positive remaining time */
  return seconds !== undefined && seconds > 0 ? seconds * 1000 : 0;
}

function debuffDetail(kind: DebuffKind, status: PlayerStatusMap) {
  const line = playerDebuffTooltipDetail(
    kind as PlayerDebuffTooltipKind,
    status,
  );
  return {
    detail: debuffTooltipDetailPlain(line),
    detailSegments: line.segments as BuffTooltipDetailSegment[],
    detailValueColor: line.valueColor,
  };
}

/** Expanded tooltip copy (tap the buff plate), with live potencies. */
export function playerDebuffDetailText(
  kind: DebuffKind,
  status: PlayerStatusMap,
): string {
  return debuffDetail(kind, status).detail;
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
      ...debuffDetail("grievous", status),
    });
  }
  if (status.chilledActive()) {
    out.push({
      id: "debuff_chilled",
      label: "Chilled",
      icon: DEBUFF_ICONS.chilled,
      remainingMs: wholeSecondRemainingMs(status.chilledRemaining()),
      ...debuffDetail("chilled", status),
    });
  }
  if (status.dazedActive()) {
    out.push({
      id: "debuff_dazed",
      label: "Dazed",
      icon: DEBUFF_ICONS.dazed,
      remainingMs: wholeSecondRemainingMs(status.dazedRemaining()),
      ...debuffDetail("dazed", status),
    });
  }
  if (status.weakenedActive()) {
    out.push({
      id: "debuff_weakened",
      label: "Weakened",
      icon: DEBUFF_ICONS.weakened,
      remainingMs: wholeSecondRemainingMs(status.weakenedRemaining()),
      ...debuffDetail("weakened", status),
    });
  }
  if (status.isSilenced()) {
    out.push({
      id: "debuff_silence",
      label: "Silenced",
      icon: DEBUFF_ICONS.silence,
      remainingMs: wholeSecondRemainingMs(status.silenceRemaining()),
      ...debuffDetail("silence", status),
    });
  }
  return out;
}
