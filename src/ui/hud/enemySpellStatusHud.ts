import type { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import {
  enemyAfflictionTooltipDetail,
  type EnemyAfflictionTooltipKind,
} from "../../combat/rules/enemySpellStatusTooltipCopy";
import { debuffTooltipDetailPlain } from "../../combat/rules/playerDebuffTooltipCopy";
import {
  buffSeconds,
  type TalentBuffEntry,
  type TalentBuffIcon,
} from "./talentBuffBar";
import type { BuffTooltipDetailSegment } from "./buffTooltipDetailLayout";

const AFFLICTION_ICONS = {
  rooted: { sheet: "talent", name: "snowflake-2", tint: 0x9ed4ff },
  stunned: { sheet: "talent", name: "pendulum-swing", tint: 0xd4c4a8 },
  slowed: { sheet: "talent", name: "boot-prints", tint: 0xc8e0f0 },
  cursed: { sheet: "talent", name: "magic-swirl", tint: 0xb894ff },
  burning: { sheet: "spell", key: "spell_icon_fire_bolt" },
  bleeding: { sheet: "talent", name: "bleeding-wound" },
} as const satisfies Record<EnemyAfflictionTooltipKind, TalentBuffIcon>;

function wholeSecondRemainingMs(ms: number): number {
  const seconds = buffSeconds(ms);
  // Rows are built only for afflictions with time left, so a zero second
  // bucket never reaches the strip.
  /* v8 ignore next -- rows only carry a positive remaining time */
  return seconds !== undefined && seconds > 0 ? seconds * 1000 : 0;
}

function afflictionDetail(
  kind: EnemyAfflictionTooltipKind,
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
  kind: EnemyAfflictionTooltipKind;
  label: string;
  remainingMs: number;
};

function afflictionRows(
  enemyId: string,
  status: EnemySpellStatusMap,
): AfflictionRow[] {
  const rows: AfflictionRow[] = [];
  const stunMs = status.stunRemainingMs(enemyId);
  if (stunMs > 0) {
    rows.push({ kind: "stunned", label: "Stunned", remainingMs: stunMs });
  }
  const rootMs = status.rootRemainingMs(enemyId);
  if (rootMs > 0) {
    rows.push({ kind: "rooted", label: "Rooted", remainingMs: rootMs });
  }
  const slowMs = status.slowRemainingMs(enemyId);
  if (slowMs > 0) {
    rows.push({ kind: "slowed", label: "Slowed", remainingMs: slowMs });
  }
  const curseMs = status.curseRemainingMs(enemyId);
  if (curseMs > 0 && status.cursePct(enemyId) > 0) {
    rows.push({ kind: "cursed", label: "Cursed", remainingMs: curseMs });
  }
  const burn = status.fireDotHud(enemyId);
  if (burn) {
    rows.push({
      kind: "burning",
      label: "Burning",
      remainingMs: burn.remainingMs,
    });
  }
  const bleedMs = status.bleedRemainingMs(enemyId);
  if (bleedMs > 0 && status.bleedDps(enemyId) > 0) {
    rows.push({ kind: "bleeding", label: "Bleeding", remainingMs: bleedMs });
  }
  return rows;
}

/** Focus-target spell afflictions for the talent buff strip (icons + live tooltips). */
export function enemySpellStatusBuffEntries(
  enemyId: string,
  status: EnemySpellStatusMap,
): TalentBuffEntry[] {
  return afflictionRows(enemyId, status).map((row) => ({
    id: `enemy_afflict_${row.kind}`,
    label: row.label,
    icon: AFFLICTION_ICONS[row.kind],
    remainingMs: wholeSecondRemainingMs(row.remainingMs),
    ...afflictionDetail(row.kind, enemyId, status),
  }));
}
