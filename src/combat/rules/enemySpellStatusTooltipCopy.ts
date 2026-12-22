import type { EnemySpellStatusMap } from "./enemySpellStatus";
import {
  type DebuffTooltipDetail,
  PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR,
} from "./playerDebuffTooltipCopy";

export type EnemyAfflictionTooltipKind =
  | "rooted"
  | "stunned"
  | "slowed"
  | "cursed"
  | "brittled"
  | "burning"
  | "bleeding";

function roundPct(pct: number): number {
  return Math.round(pct * 10) / 10;
}

function pctLabel(pct: number): string {
  const rounded = roundPct(pct);
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function dpsLabel(dps: number): string {
  const rounded = Math.round(dps * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

export function enemyAfflictionTooltipDetail(
  kind: EnemyAfflictionTooltipKind,
  enemyId: string,
  status: EnemySpellStatusMap,
): DebuffTooltipDetail {
  const valueColor = PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR;
  switch (kind) {
    case "rooted":
      return {
        valueColor,
        segments: [
          { text: "Rooted in place and cannot move until the ice breaks." },
        ],
      };
    case "stunned":
      return {
        valueColor,
        segments: [
          { text: "Stunned: cannot act until the breaker wears off." },
        ],
      };
    case "slowed": {
      const pct = pctLabel(status.slowFraction(enemyId) * 100);
      return {
        valueColor,
        segments: [
          { text: "Movement slowed by " },
          { text: `${pct}%`, value: true },
          { text: "." },
        ],
      };
    }
    case "cursed": {
      const pct = pctLabel(status.cursePct(enemyId));
      return {
        valueColor,
        segments: [
          { text: "Takes " },
          { text: `${pct}%`, value: true },
          { text: " more damage from every hit while cursed." },
        ],
      };
    }
    case "brittled": {
      const pct = pctLabel(status.brittlePct(enemyId));
      return {
        valueColor,
        segments: [
          { text: "Takes " },
          { text: `${pct}%`, value: true },
          { text: " more damage from non-frost hits while Brittle." },
        ],
      };
    }
    case "burning": {
      const burn = status.fireDotHud(enemyId);
      const dps = dpsLabel(burn?.dps ?? 0);
      return {
        valueColor,
        segments: [
          { text: "Burning for " },
          { text: `${dps}`, value: true },
          { text: " damage per second." },
        ],
      };
    }
    case "bleeding": {
      const dps = dpsLabel(status.bleedDps(enemyId));
      return {
        valueColor,
        segments: [
          { text: "Bleeding for " },
          { text: `${dps}`, value: true },
          { text: " physical damage per second." },
        ],
      };
    }
  }
}
