import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { enemyAfflictionTooltipDetail } from "../../combat/rules/enemySpellStatusTooltipCopy";
import { debuffTooltipDetailPlain } from "../../combat/rules/playerDebuffTooltipCopy";
import {
  buffTile,
  enemyAfflictionBuffDef,
  type EnemyAfflictionKind,
} from "../../talents/buffDefinitions";
import { buffSeconds, type TalentBuffEntry } from "./talentBuffBar";
import type { BuffTooltipDetailSegment } from "./buffTooltipDetailLayout";

function wholeSecondRemainingMs(ms: number): number {
  return buffSeconds(ms)! * 1000;
}

function afflictionDetail(
  kind: EnemyAfflictionKind,
  enemyId: string,
  status: EnemySpellStatusMap,
) {
  const line = enemyAfflictionTooltipDetail(kind, enemyId, status);
  return {
    detail: debuffTooltipDetailPlain(line),
    detailSegments: line.segments as BuffTooltipDetailSegment[],
    detailValueColor: line.valueColor,
  };
}

type AfflictionRow = {
  kind: EnemyAfflictionKind;
  remainingMs: number;
};

function afflictionRows(
  enemyId: string,
  status: EnemySpellStatusMap,
): AfflictionRow[] {
  const rows: AfflictionRow[] = [];
  const stunMs = status.stunRemainingMs(enemyId);
  if (stunMs > 0) rows.push({ kind: "stunned", remainingMs: stunMs });
  const rootMs = status.rootRemainingMs(enemyId);
  if (rootMs > 0) rows.push({ kind: "rooted", remainingMs: rootMs });
  const slowMs = status.slowRemainingMs(enemyId);
  if (slowMs > 0) rows.push({ kind: "slowed", remainingMs: slowMs });
  const curseMs = status.curseRemainingMs(enemyId);
  if (curseMs > 0 && status.cursePct(enemyId) > 0) {
    rows.push({ kind: "cursed", remainingMs: curseMs });
  }
  const brittleMs = status.brittleRemainingMs(enemyId);
  if (brittleMs > 0 && status.brittlePct(enemyId) > 0) {
    rows.push({ kind: "brittled", remainingMs: brittleMs });
  }
  const burn = status.fireDotHud(enemyId);
  if (burn) rows.push({ kind: "burning", remainingMs: burn.remainingMs });
  const bleedMs = status.bleedRemainingMs(enemyId);
  if (bleedMs > 0 && status.bleedDps(enemyId) > 0) {
    rows.push({ kind: "bleeding", remainingMs: bleedMs });
  }
  return rows;
}

/** Focus-target spell afflictions for the talent buff strip (icons + live tooltips). */
export function enemySpellStatusBuffEntries(
  enemyId: string,
  status: EnemySpellStatusMap,
): TalentBuffEntry[] {
  return afflictionRows(enemyId, status).map((row) => {
    const detail = afflictionDetail(row.kind, enemyId, status);
    return {
      ...buffTile(enemyAfflictionBuffDef(row.kind, detail.detail), {
        remainingMs: wholeSecondRemainingMs(row.remainingMs),
      }),
      ...detail,
    };
  });
}
