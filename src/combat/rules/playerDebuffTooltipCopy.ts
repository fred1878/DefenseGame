import type { PlayerStatusMap } from "./playerDebuffs";

/** Segmented buff tooltip line (values carry `value: true` for highlight ink). */
export type DebuffTooltipSegment = { text: string; value?: boolean };

export type DebuffTooltipDetail = {
  readonly segments: readonly DebuffTooltipSegment[];
  /** Ink for segments marked `value` (matches the plate's live status numbers). */
  readonly valueColor: string;
};

/** Same gold as `talentBuffTooltip` status row (`#f2c96b`). */
export const PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR = "#f2c96b";

export type PlayerDebuffTooltipKind =
  | "grievous"
  | "chilled"
  | "dazed"
  | "weakened"
  | "silence";

function roundPct(pct: number): number {
  return Math.round(pct * 10) / 10;
}

function pctLabel(pct: number): string {
  const rounded = roundPct(pct);
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

/** Plain detail string (tooltip sync key and tests). */
export function debuffTooltipDetailPlain(detail: DebuffTooltipDetail): string {
  return detail.segments.map((s) => s.text).join("");
}

/**
 * Expanded debuff tooltip copy: prose is fixed per kind; potencies are read
 * from the live `PlayerStatusMap` (same numbers combat uses).
 */
export function playerDebuffTooltipDetail(
  kind: PlayerDebuffTooltipKind,
  status: PlayerStatusMap,
): DebuffTooltipDetail {
  const valueColor = PLAYER_DEBUFF_TOOLTIP_VALUE_COLOR;
  switch (kind) {
    case "grievous": {
      const pct = pctLabel(status.grievousHealReceivedPct());
      return {
        valueColor,
        segments: [
          { text: "Healing from every source restores " },
          { text: `${pct}%`, value: true },
          { text: " less until the wound closes." },
        ],
      };
    }
    case "chilled": {
      const pct = pctLabel(status.chilledSlowPct());
      return {
        valueColor,
        segments: [
          { text: "Frost slows movement by " },
          { text: `${pct}%`, value: true },
          {
            text: ". If you are also dazed, only the stronger slow applies.",
          },
        ],
      };
    }
    case "dazed": {
      const pct = pctLabel(status.dazedSlowPct());
      return {
        valueColor,
        segments: [
          { text: "Disoriented: movement slowed by " },
          { text: `${pct}%`, value: true },
          {
            text: ". If you are also chilled, only the stronger slow applies.",
          },
        ],
      };
    }
    case "weakened": {
      const pct = pctLabel(status.weakenedDamageDealtPct());
      return {
        valueColor,
        segments: [
          { text: "Melee and ranged weapon hits deal " },
          { text: `${pct}%`, value: true },
          { text: " less damage." },
        ],
      };
    }
    case "silence":
      return {
        valueColor,
        segments: [
          {
            text: "Cannot start new spells. Silence applied while you are casting stops the cast in progress.",
          },
        ],
      };
  }
}
