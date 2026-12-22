import {
  debuffTooltipDetailPlain,
  playerDebuffTooltipDetail,
} from "../../combat/rules/playerDebuffTooltipCopy";
import type { PlayerStatusMap } from "../../combat/rules/playerDebuffs";
import {
  buffTile,
  playerDebuffBuffDef,
  type PlayerDebuffKind,
} from "../../talents/buffDefinitions";
import { buffSeconds, type TalentBuffEntry } from "./talentBuffBar";
import type { BuffTooltipDetailSegment } from "./buffTooltipDetailLayout";

/** Buff strip shows whole seconds only; bucket remaining time to match. */
function wholeSecondRemainingMs(ms: number): number {
  return buffSeconds(ms)! * 1000;
}

function debuffDetail(kind: PlayerDebuffKind, status: PlayerStatusMap) {
  const line = playerDebuffTooltipDetail(kind, status);
  return {
    detail: debuffTooltipDetailPlain(line),
    detailSegments: line.segments as BuffTooltipDetailSegment[],
    detailValueColor: line.valueColor,
  };
}

function debuffEntry(
  kind: PlayerDebuffKind,
  status: PlayerStatusMap,
  remainingMs: number,
): TalentBuffEntry {
  const detail = debuffDetail(kind, status);
  return {
    ...buffTile(playerDebuffBuffDef(kind, detail.detail), {
      remainingMs: wholeSecondRemainingMs(remainingMs),
    }),
    ...detail,
  };
}

/** Expanded tooltip copy (tap the buff plate), with live potencies. */
export function playerDebuffDetailText(
  kind: PlayerDebuffKind,
  status: PlayerStatusMap,
): string {
  return debuffDetail(kind, status).detail;
}

export function playerDebuffBuffEntries(
  status: PlayerStatusMap,
): TalentBuffEntry[] {
  const out: TalentBuffEntry[] = [];
  if (status.grievousActive()) {
    out.push(debuffEntry("grievous", status, status.grievousRemaining()));
  }
  if (status.chilledActive()) {
    out.push(debuffEntry("chilled", status, status.chilledRemaining()));
  }
  if (status.dazedActive()) {
    out.push(debuffEntry("dazed", status, status.dazedRemaining()));
  }
  if (status.weakenedActive()) {
    out.push(debuffEntry("weakened", status, status.weakenedRemaining()));
  }
  if (status.isSilenced()) {
    out.push(debuffEntry("silence", status, status.silenceRemaining()));
  }
  return out;
}
