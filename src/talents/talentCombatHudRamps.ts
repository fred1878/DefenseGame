import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import { rampLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import {
  BUFF_ICON_HASTE,
  BUFF_ICON_MASTERY,
  BUFF_ICON_QUICKENING,
  BUFF_ICON_RAMP,
  BUFF_ICON_SWORD,
} from "./talentCombatHudIcons";
import type { TalentBuffIcon, TalentBuffView } from "./talentCombatHudTypes";

/**
 * The gear ramp rows of the HUD strip. A ramp is gear state, not talent state,
 * so these rows read `liveRamps` directly and share only the tile shape.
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
      return { label: "Mastery", icon: BUFF_ICON_MASTERY };
    case "spellCooldownPct":
      return { label: "Quickening", icon: BUFF_ICON_QUICKENING };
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
