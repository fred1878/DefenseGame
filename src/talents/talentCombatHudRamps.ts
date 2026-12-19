import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import {
  gearStackBuffDefs,
  liveGearHudWindows,
  liveGearStackBuffs,
} from "../gear/gearRuntime";
import {
  aegisBuffDef,
  buffIconKey,
  buffTile,
  rampBuffDef,
  riposteBuffDef,
  stackBuffDef,
  stackBuffIcon,
  thermalShockBuffDef,
} from "./buffDefinitions";
import type { TalentBuffIcon, TalentBuffView } from "./talentCombatHudTypes";

/**
 * The gear rows of the HUD strip: live affix ramps, the shared stack buffs
 * (flurry, momentum, rally) and the gear mechanic windows (aegis, riposte,
 * thermal shock). All read the gear runtime directly and share the definitions
 * every other buff tile uses.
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

/** Live aegis, riposte and thermal-shock rows for the HUD strip. */
export function gearMechanicBuffViews(now: number): TalentBuffView[] {
  const windows = liveGearHudWindows(now);
  const out: TalentBuffView[] = [];
  const aegis = windows.aegis;
  if (aegis) {
    out.push(
      buffTile(aegisBuffDef(aegis.maxCharges, aegis.cooldownMs), {
        stacks: aegis.charges,
        stacksMax: aegis.maxCharges,
        unit: "charge",
        ...(aegis.rechargeMs > 0
          ? { remainingMs: aegis.rechargeMs, durationMs: aegis.cooldownMs }
          : {}),
      }),
    );
  }
  const riposte = windows.riposte;
  if (riposte) {
    out.push(
      buffTile(riposteBuffDef(riposte.bonusPct), {
        stacks: riposte.charges,
        stacksMax: riposte.maxCharges,
        unit: "charge",
        remainingMs: riposte.remainingMs,
        durationMs: riposte.durationMs,
      }),
    );
  }
  const thermal = windows.thermalShock;
  if (thermal) {
    out.push(
      buffTile(thermalShockBuffDef(thermal.bonusPct), {
        remainingMs: thermal.remainingMs,
        durationMs: thermal.durationMs,
      }),
    );
  }
  return out;
}

/** Icons the configured gear/talent stack buffs need, deduplicated. */
export function gearStackBuffWarmIcons(): TalentBuffIcon[] {
  const icons: TalentBuffIcon[] = [];
  const seen = new Set<string>();
  for (const def of gearStackBuffDefs()) {
    const icon = stackBuffIcon(def);
    const key = buffIconKey(icon);
    if (seen.has(key)) continue;
    seen.add(key);
    icons.push(icon);
  }
  return icons;
}
