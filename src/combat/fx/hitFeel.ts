import type { DamageHit } from "../rules/DamageSystem";

/** Presentation-only combat feedback. Nothing here changes damage or movement. */
export const HIT_FEEL = {
  /** A direct hit taking this share of the target's max HP causes a stronger flinch. */
  bigHitFrac: 0.6,
  hitStopMs: 60,
  flinchMs: 150,
  flinchCooldownMs: 120,
  flinchPx: 5,
  strongFlinchPx: 8,
} as const;

export type Vec = { x: number; y: number };

/** Direct impacts, as opposed to burns, lingering ticks and channels. */
export function isDirectDamage(hit: Pick<DamageHit, "delivery">): boolean {
  switch (hit.delivery) {
    case "dot":
    case "lingerTick":
    case "channelTick":
    case "channelAoeTick":
      return false;
    default:
      return true;
  }
}

export type Impact = {
  flinch: boolean;
  strong: boolean;
  hitStop: boolean;
};

const NONE: Impact = { flinch: false, strong: false, hitStop: false };

/** What visual feedback one landed hit on an enemy deserves. */
export function classifyImpact(
  amount: number,
  maxHp: number,
  hit: Pick<DamageHit, "delivery" | "origin" | "cause" | "gain">,
  crit: boolean,
): Impact {
  if (amount <= 0 || !isDirectDamage(hit)) return NONE;
  if (
    hit.origin !== "player" &&
    hit.origin !== "ally" &&
    hit.origin !== "structure"
  )
    return NONE;
  const big = maxHp > 0 && amount >= maxHp * HIT_FEEL.bigHitFrac;
  return {
    flinch: true,
    strong: crit || big,
    // Only the hero's own melee weapon crits; not spells, procs or split damage.
    hitStop:
      crit &&
      hit.origin === "player" &&
      hit.cause === "weapon" &&
      hit.delivery === "melee" &&
      hit.gain !== true,
  };
}

/** Unit vector pointing away from the attacker. */
export function flinchDirection(from: Vec, to: Vec): Vec {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return { x: 0, y: -1 };
  return { x: dx / len, y: dy / len };
}

/** Remaining share of a flinch: starts at full offset and eases back to 0. */
export function flinchWeight(elapsed: number): number {
  if (elapsed >= HIT_FEEL.flinchMs) return 0;
  const t = Math.max(0, elapsed) / HIT_FEEL.flinchMs;
  return (1 - t) * (1 - t);
}
