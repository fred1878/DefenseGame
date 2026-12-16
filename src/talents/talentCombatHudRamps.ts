import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import { gearStackBuffIds, liveGearStackBuffs } from "../gear/gearRuntime";
import { rampLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import {
  BUFF_ICON_FLURRY,
  BUFF_ICON_HASTE,
  BUFF_ICON_HOURGLASS,
  BUFF_ICON_MAGIC_SWIRL,
  BUFF_ICON_RAMP,
  BUFF_ICON_SWORD,
} from "./talentCombatHudIcons";
import type { TalentBuffIcon, TalentBuffView } from "./talentCombatHudTypes";

/**
 * The gear rows of the HUD strip: live affix ramps and the shared stack buffs
 * (flurry, momentum, rally). Both read the gear runtime directly and share only
 * the tile shape.
 */

/** A ramp's HUD title and icon, keyed by the stat it raises. */
function rampBuffLook(stat: StatModifier["stat"]): {
  label: string;
  icon: TalentBuffIcon;
} {
  switch (stat) {
    case "attackSpeedPct":
      return { label: "Haste", icon: BUFF_ICON_HASTE };
    case "spellDamagePct":
      return { label: "Mastery", icon: BUFF_ICON_MAGIC_SWIRL };
    case "spellCooldownPct":
      return { label: "Quickening", icon: BUFF_ICON_HOURGLASS };
    case "damagePct":
      return { label: "Reprisal", icon: BUFF_ICON_SWORD };
    default:
      return { label: "Ramp", icon: BUFF_ICON_RAMP };
  }
}

/** One HUD row per live gear ramp: current stacks and the decay clock. */
function rampBuffView(ramp: LiveRamp, now: number): TalentBuffView | null {
  const remainingMs = ramp.decayMs - Math.max(0, now - ramp.lastAt);
  if (remainingMs <= 0 || ramp.stacks <= 0) return null;
  const look = rampBuffLook(ramp.modifier.stat);
  return {
    id: ramp.key,
    label: look.label,
    icon: look.icon,
    stacks: ramp.stacks,
    remainingMs,
    durationMs: ramp.decayMs,
    detail: rampLabel(ramp),
  };
}

/** Gear ramp stacks for the HUD strip, in the equipped ramp order. */
export function gearRampBuffViews(now: number): TalentBuffView[] {
  return liveRamps()
    .map((ramp) => rampBuffView(ramp, now))
    .filter((view): view is TalentBuffView => view !== null);
}

/** Title and icon of one shared stack buff, keyed by its source-scoped id. */
function stackBuffLook(id: string): { label: string; icon: TalentBuffIcon } {
  if (id.startsWith("flurry")) {
    return { label: "Flurry", icon: BUFF_ICON_FLURRY };
  }
  if (id.startsWith("momentum")) {
    return { label: "Momentum", icon: BUFF_ICON_SWORD };
  }
  if (id.startsWith("rally")) {
    return { label: "Rally", icon: BUFF_ICON_HASTE };
  }
  return { label: "Buff", icon: BUFF_ICON_RAMP };
}

/** Live flurry, momentum and rally stacks for the HUD strip. */
export function gearStackBuffViews(now: number): TalentBuffView[] {
  return liveGearStackBuffs(now).map((buff) => {
    const look = stackBuffLook(buff.id);
    const perStack = Math.round(buff.perStackPct * 10) / 10;
    const stackWord = buff.maxStacks === 1 ? "stack" : "stacks";
    return {
      id: buff.id,
      label: look.label,
      icon: look.icon,
      stacks: buff.stacks,
      stacksMax: buff.maxStacks,
      remainingMs: buff.remainingMs,
      durationMs: buff.durationMs,
      detail: `+${perStack}% attack speed per stack · up to ${buff.maxStacks} ${stackWord}`,
    };
  });
}

/** Icons the configured gear/talent stack buffs need, deduplicated. */
export function gearStackBuffWarmIcons(): TalentBuffIcon[] {
  const icons = gearStackBuffIds().map((id) => stackBuffLook(id).icon);
  return [...new Set(icons)];
}
