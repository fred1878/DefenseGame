import { liveRamps, type LiveRamp } from "../gear/affixRamps";
import { gearStackBuffDefs, liveGearStackBuffs } from "../gear/gearRuntime";
import { modifierLabel, rampLabel } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import type { StackBuffLook, StackBuffDef } from "../combat/rules/stackBuffs";
import {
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

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** The ramp's stat at a stack count (the same scaling the runtime applies). */
function rampAt(ramp: LiveRamp, stacks: number): StatModifier {
  return { ...ramp.modifier, value: ramp.perStack * stacks };
}

/** Current total bonus, the next stack's value, then the ramp rule. */
function rampBuffDetail(ramp: LiveRamp): string {
  const parts = [`Now ${modifierLabel(rampAt(ramp, ramp.stacks))}`];
  if (ramp.stacks < ramp.maxStacks) {
    parts.push(`Next stack ${modifierLabel(rampAt(ramp, ramp.stacks + 1))}`);
  } else {
    parts.push("at cap");
  }
  parts.push(rampLabel(ramp));
  return parts.join(" · ");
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
    detail: rampBuffDetail(ramp),
  };
}

/** Gear ramp stacks for the HUD strip, in the equipped ramp order. */
export function gearRampBuffViews(now: number): TalentBuffView[] {
  return liveRamps()
    .map((ramp) => rampBuffView(ramp, now))
    .filter((view): view is TalentBuffView => view !== null);
}

const FALLBACK_STACK_LOOK: StackBuffLook = {
  label: "Buff",
  iconName: "crossed-swords",
  effectLabel: "attack speed",
};

/** The look a stack-buff definition carries, or the generic fallback. */
function stackBuffLook(def: StackBuffDef | undefined): StackBuffLook {
  return def?.look ?? FALLBACK_STACK_LOOK;
}

/** Tile art for a stack-buff look: a talent-strip silhouette, tinted by data. */
function stackBuffIcon(look: StackBuffLook): TalentBuffIcon {
  return { sheet: "talent", name: look.iconName };
}

/** Current total, the next stack's value and what one stack adds. */
function stackBuffDetail(
  stacks: number,
  maxStacks: number,
  perStackPct: number,
  look: StackBuffLook,
): string {
  const effect = look.effectLabel;
  const parts = [`Now +${round1(stacks * perStackPct)}% ${effect}`];
  if (stacks < maxStacks) {
    parts.push(`Next stack +${round1((stacks + 1) * perStackPct)}% ${effect}`);
  } else {
    parts.push("at cap");
  }
  parts.push(`+${round1(perStackPct)}% ${effect} per stack`);
  parts.push(`up to ${maxStacks} ${maxStacks === 1 ? "stack" : "stacks"}`);
  return parts.join(" · ");
}

/** Live flurry, momentum and rally stacks for the HUD strip. */
export function gearStackBuffViews(now: number): TalentBuffView[] {
  const defs = new Map(gearStackBuffDefs().map((def) => [def.id, def]));
  return liveGearStackBuffs(now).map((buff) => {
    const def = defs.get(buff.id);
    const look = stackBuffLook(def);
    return {
      id: buff.id,
      label: look.label,
      icon: stackBuffIcon(look),
      stacks: buff.stacks,
      stacksMax: buff.maxStacks,
      remainingMs: buff.remainingMs,
      durationMs: buff.durationMs,
      detail: stackBuffDetail(
        buff.stacks,
        buff.maxStacks,
        buff.perStackPct,
        look,
      ),
      // Active abilities are cast by the player, so their buff pulses at the end.
      ...(def?.trigger === "use" ? { pulse: true } : {}),
    };
  });
}

/** Icons the configured gear/talent stack buffs need, deduplicated. */
export function gearStackBuffWarmIcons(): TalentBuffIcon[] {
  const icons: TalentBuffIcon[] = [];
  const seen = new Set<string>();
  for (const def of gearStackBuffDefs()) {
    const name = stackBuffLook(def).iconName;
    if (seen.has(name)) continue;
    seen.add(name);
    icons.push({ sheet: "talent", name });
  }
  return icons;
}
