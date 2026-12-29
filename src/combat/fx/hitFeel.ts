import type { DamageHit } from "../rules/DamageSystem";

/** Presentation-only combat feedback. Nothing here changes damage or movement. */
export const HIT_FEEL = {
  /** A direct hit taking this share of the target's max HP is a big hit. */
  bigHitFrac: 0.6,
  bigHitStopMs: 45,
  critHitStopMs: 55,
  bigCritHitStopMs: 65,
  /** Minimum time between the starts of two hit-stops. */
  hitStopCooldownMs: 700,
  shakeMs: 140,
  shakeCooldownMs: 450,
  shakeX: 3,
  shakeY: 2,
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
  hitStopMs: number;
  shake: boolean;
};

const NONE: Impact = {
  flinch: false,
  strong: false,
  hitStopMs: 0,
  shake: false,
};

/** What visual feedback one landed hit on an enemy deserves. */
export function classifyImpact(
  amount: number,
  maxHp: number,
  hit: Pick<DamageHit, "delivery" | "origin">,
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
  // Only the hero's own hits jolt the whole view; allies and turrets still
  // make the enemy flinch.
  const own = hit.origin === "player";
  let hitStopMs = 0;
  if (own && crit && big) hitStopMs = HIT_FEEL.bigCritHitStopMs;
  else if (own && crit) hitStopMs = HIT_FEEL.critHitStopMs;
  else if (own && big) hitStopMs = HIT_FEEL.bigHitStopMs;
  return {
    flinch: true,
    strong: crit || big,
    hitStopMs,
    shake: own && crit,
  };
}

/** Allows one start per cooldown; rejected requests are dropped, never queued. */
export class Cooldown {
  private last: number | null = null;

  constructor(private readonly ms: number) {}

  take(now: number): boolean {
    if (this.last !== null && now - this.last < this.ms) return false;
    this.last = now;
    return true;
  }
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

const ZERO: Readonly<Vec> = { x: 0, y: 0 };

/** Deterministic damped shake in whole screen pixels; no RNG is consumed. */
export function shakeOffset(elapsed: number): Readonly<Vec> {
  if (elapsed < 0 || elapsed >= HIT_FEEL.shakeMs) return ZERO;
  const t = elapsed / HIT_FEEL.shakeMs;
  const decay = 1 - t;
  const phase = t * Math.PI * 3;
  return {
    x: Math.round(Math.cos(phase) * HIT_FEEL.shakeX * decay),
    y: Math.round(-Math.cos(phase) * HIT_FEEL.shakeY * decay),
  };
}
