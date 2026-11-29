/**
 * Affix conditions: the state a conditional row reads before it applies.
 * Pure and framework-free (no Phaser, no scene), so the combat hook, the
 * item text and the economy sim all read the same rules.
 */
import type { AffixCondition } from "./gearTypes";

/** What the combat hook knows when it evaluates a condition. */
export type ConditionContext = {
  /** Player HP as a percent of max, or undefined when no player is resolvable. */
  playerHpPct?: number | undefined;
  /** Target HP as a percent of max. */
  targetHpPct?: number | undefined;
  /** Inside the wallband radius (the scene sets this each frame). */
  nearWall?: boolean | undefined;
};

/** Stable identity of a condition, so identical rows can be folded. */
export function conditionKey(condition: AffixCondition): string {
  switch (condition.kind) {
    case "belowHpPct":
      return `belowHpPct:${condition.pct}`;
    case "aboveHpPct":
      return `aboveHpPct:${condition.pct}`;
    case "targetBelowHpPct":
      return `targetBelowHpPct:${condition.pct}`;
    case "nearWall":
      return "nearWall";
    case "awayFromWall":
      return "awayFromWall";
  }
}

/**
 * Whether a condition holds right now. An unknown value never matches: a
 * conditional row must see the state it asks for before it pays out, so a
 * missing player lookup cannot turn gear into free damage.
 */
export function matchesCondition(
  condition: AffixCondition,
  ctx: ConditionContext,
): boolean {
  switch (condition.kind) {
    case "belowHpPct":
      return ctx.playerHpPct !== undefined && ctx.playerHpPct <= condition.pct;
    case "aboveHpPct":
      return ctx.playerHpPct !== undefined && ctx.playerHpPct >= condition.pct;
    case "targetBelowHpPct":
      return ctx.targetHpPct !== undefined && ctx.targetHpPct <= condition.pct;
    case "nearWall":
      return ctx.nearWall === true;
    case "awayFromWall":
      return ctx.nearWall === false;
  }
}

/**
 * Expected share of a fight each condition holds, used to price a conditional
 * row as `magnitude × uptime` instead of free power (`sim:economy`). The
 * numbers are the plan's measured bands, not per-row guesses.
 */
export const CONDITION_UPTIME: Record<AffixCondition["kind"], number> = {
  belowHpPct: 0.15,
  aboveHpPct: 0.55,
  targetBelowHpPct: 0.2,
  nearWall: 0.45,
  awayFromWall: 0.5,
};

export function conditionUptime(condition: AffixCondition): number {
  return CONDITION_UPTIME[condition.kind];
}
