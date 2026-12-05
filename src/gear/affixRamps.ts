/**
 * Stat ramps: the live-stack half of a ramp effect.
 *
 * `itemStats` emits each ramp as data (source, rolled bands and the stat added
 * per stack); this module owns the stack counts and timers. Nothing here is
 * persisted on the item: stacks clear on death, zone change or a new loadout.
 */
import type { AffixRampState, RampSource, StatModifier } from "./gearTypes";

type RampStack = {
  ramp: AffixRampState;
  count: number;
  lastAt: number;
};

let ramps: readonly AffixRampState[] = [];
const stacks = new Map<string, RampStack>();

/** Install the equipped ramps and drop every old stack (loadout / zone change). */
export function configureRamps(next: readonly AffixRampState[]): void {
  ramps = next;
  stacks.clear();
}

/** Clear every stack without changing the equipped ramps (death / zone). */
export function resetRamps(): boolean {
  const changed = stacks.size > 0;
  stacks.clear();
  return changed;
}

/** One live ramp with the rolled definition its HUD row needs. */
export type LiveRamp = {
  key: string;
  source: RampSource;
  perStack: number;
  maxStacks: number;
  decayMs: number;
  stacks: number;
  lastAt: number;
  modifier: StatModifier;
};

/** Live stacks plus their rolled ramp definition, for HUD / tests. */
export function liveRamps(): ReadonlyArray<LiveRamp> {
  return ramps.flatMap((ramp) => {
    const stack = stacks.get(ramp.key);
    return stack
      ? [
          {
            key: ramp.key,
            source: ramp.source,
            perStack: ramp.perStack,
            maxStacks: ramp.maxStacks,
            decayMs: ramp.decayMs,
            stacks: stack.count,
            lastAt: stack.lastAt,
            modifier: ramp.modifier,
          },
        ]
      : [];
  });
}

/** Read-only view of the live stack counts, for tests and compact callers. */
export function rampStacks(): ReadonlyArray<{
  key: string;
  source: RampSource;
  stacks: number;
  maxStacks: number;
  decayMs: number;
  lastAt: number;
}> {
  return liveRamps().map(
    ({ key, source, stacks: count, maxStacks, decayMs, lastAt }) => ({
      key,
      source,
      stacks: count,
      maxStacks,
      decayMs,
      lastAt,
    }),
  );
}

/**
 * Feed one qualifying event. Every equipped ramp with that source gains a
 * stack (up to its cap) and refreshes its decay timer. Returns true when a
 * stack count actually changed, so callers can re-apply tuning.
 */
export function noteRampEvent(source: RampSource, now: number): boolean {
  let changed = false;
  for (const ramp of ramps) {
    if (ramp.source !== source) continue;
    const stack = stacks.get(ramp.key) ?? { ramp, count: 0, lastAt: now };
    stack.lastAt = now;
    if (stack.count < ramp.maxStacks) {
      stack.count += 1;
      changed = true;
    }
    stacks.set(ramp.key, stack);
  }
  return changed;
}

/** Drop every stack of one source (a weapon miss breaks the consecutive chain). */
export function clearRampSource(source: RampSource): boolean {
  let changed = false;
  for (const ramp of ramps) {
    if (ramp.source !== source) continue;
    if (stacks.delete(ramp.key)) changed = true;
  }
  return changed;
}

/** Expire whole stack sets whose decay window elapsed. Returns true on change. */
export function rampTick(now: number): boolean {
  let changed = false;
  for (const [key, stack] of stacks) {
    if (now - stack.lastAt >= stack.ramp.decayMs) {
      stacks.delete(key);
      changed = true;
    }
  }
  return changed;
}

/** The per-stack stats active right now, scaled by their current stack count. */
export function activeRampModifiers(): StatModifier[] {
  const out: StatModifier[] = [];
  for (const ramp of ramps) {
    const count = stacks.get(ramp.key)?.count ?? 0;
    if (count > 0) out.push(scaled(ramp.modifier, ramp.perStack * count));
  }
  return out;
}

/** The same stat at another value (per-stack modifier times the stack count). */
function scaled(base: StatModifier, value: number): StatModifier {
  if (base.stat === "elementDamagePct") {
    return { stat: base.stat, element: base.element, value };
  }
  if (base.stat === "classDamagePct") {
    return { stat: base.stat, class: base.class, value };
  }
  if (base.stat === "spellCooldownPct" && "school" in base) {
    return { stat: base.stat, school: base.school, value };
  }
  if (base.stat === "spellDamagePct" || base.stat === "spellCooldownPct") {
    return { stat: base.stat, spell: base.spell, value };
  }
  return { stat: base.stat, value };
}
