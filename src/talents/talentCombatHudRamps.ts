import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import { gearStackBuffDefs, liveGearStackBuffs } from "../gear/gearRuntime";
import {
  buffTile,
  rampBuffDef,
  stackBuffDef,
  stackBuffIcon,
} from "./buffDefinitions";
import type { TalentBuffIcon, TalentBuffView } from "./talentCombatHudTypes";

/**
 * The gear rows of the HUD strip: live affix ramps and the shared stack buffs
 * (flurry, momentum, rally). Both read the gear runtime directly and share the
 * definitions every other buff tile uses.
 */

/** One HUD row per live gear ramp: current stacks and the decay clock. */
function rampBuffView(ramp: LiveRamp, now: number): TalentBuffView | null {
  const remainingMs = ramp.decayMs - Math.max(0, now - ramp.lastAt);
  if (remainingMs <= 0 || ramp.stacks <= 0) return null;
  return buffTile(rampBuffDef(ramp), {
    stacks: ramp.stacks,
    remainingMs,
    durationMs: ramp.decayMs,
  });
}

/** Gear ramp stacks for the HUD strip, in the equipped ramp order. */
export function gearRampBuffViews(now: number): TalentBuffView[] {
  return liveRamps()
    .map((ramp) => rampBuffView(ramp, now))
    .filter((view): view is TalentBuffView => view !== null);
}

/** Live flurry, momentum and rally stacks for the HUD strip. */
export function gearStackBuffViews(now: number): TalentBuffView[] {
  const live = new Map(liveGearStackBuffs(now).map((buff) => [buff.id, buff]));
  return gearStackBuffDefs().flatMap((def) => {
    const buff = live.get(def.id);
    if (!buff) return [];
    return [
      buffTile(stackBuffDef(def, buff), {
        stacks: buff.stacks,
        stacksMax: buff.maxStacks,
        remainingMs: buff.remainingMs,
        durationMs: buff.durationMs,
      }),
    ];
  });
}

/** Icons the configured gear/talent stack buffs need, deduplicated. */
export function gearStackBuffWarmIcons(): TalentBuffIcon[] {
  const icons: TalentBuffIcon[] = [];
  const seen = new Set<string>();
  for (const def of gearStackBuffDefs()) {
    const icon = stackBuffIcon(def);
    const key = JSON.stringify(icon);
    if (seen.has(key)) continue;
    seen.add(key);
    icons.push(icon);
  }
  return icons;
}
