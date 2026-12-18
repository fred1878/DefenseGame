import type { ShadowformMechanics } from "../config/shadowformMechanics";
import type { StackBuffDef, StackBuffLook } from "../combat/rules/stackBuffs";
import type { LiveRamp } from "../gear/affixRamps";
import { modifierLabel, rampLabel, round2 } from "../gear/gearText";
import type { StatModifier } from "../gear/gearTypes";
import type { TalentAbilities } from "./talentAbilities";
import {
  BUFF_ICON_ARMOUR,
  BUFF_ICON_BLOODTHIRST,
  BUFF_ICON_BONE_GUARD,
  BUFF_ICON_CARD_SHARP,
  BUFF_ICON_COIN,
  BUFF_ICON_COMBUSTION,
  BUFF_ICON_GRAVE_PACT,
  BUFF_ICON_GRIT,
  BUFF_ICON_HASTE,
  BUFF_ICON_HOLD_LINE,
  BUFF_ICON_HOURGLASS,
  BUFF_ICON_LOADED_DECK,
  BUFF_ICON_MAGIC_SWIRL,
  BUFF_ICON_RAMP,
  BUFF_ICON_REBUKE,
  BUFF_ICON_REQUIEM,
  BUFF_ICON_SANDS_OF_TIME,
  BUFF_ICON_STATIC_CHARGE,
  BUFF_ICON_SWORD,
  BUFF_ICON_TWENTY_FIRST,
  BUFF_ICON_WARD,
  BUFF_ICON_WIDE_ARC,
} from "./talentCombatHudIcons";
import { abilityLine } from "./talentText";
import type { TalentAbility } from "./talentTypes";

/**
 * One shared definition for every buff tile: talent stacks and windows, gear
 * ramps and stack buffs, Shadowform and Frost Armor. A definition owns the
 * tile's art, its ending pulse rule, its sort priority and its tooltip text;
 * `buffTile` adds only the live numbers. A new buff therefore looks and
 * behaves like the rest without touching the HUD.
 */

export type BuffIcon =
  | { sheet: "talent"; name: string; tint?: number }
  | { sheet: "spell"; key: string };

/** `ending` pulses in the last seconds; `never` keeps the tile still. */
export type BuffPulseRule = "never" | "ending";

export type BuffDefinition = {
  id: string;
  label: string;
  icon: BuffIcon;
  /** Higher values sort first; equal values keep the urgency order. */
  priority: number;
  pulse: BuffPulseRule;
  tooltip: string;
};

export type BuffTile = {
  id: string;
  label: string;
  icon: BuffIcon;
  pulse?: boolean;
  priority?: number;
  detail?: string;
  stacks?: number;
  stacksMax?: number;
  remainingMs?: number;
  durationMs?: number;
  counter?: { current: number; max: number };
};

/** The live numbers a tile adds to its definition. */
type BuffLive = Partial<
  Omit<BuffTile, "id" | "icon" | "pulse" | "priority" | "detail">
>;

/** Build one live tile from its definition and its current numbers. */
export function buffTile(def: BuffDefinition, live: BuffLive): BuffTile {
  const tile: BuffTile = {
    ...live,
    id: def.id,
    label: live.label ?? def.label,
    icon: def.icon,
    priority: def.priority,
    detail: def.tooltip,
  };
  if (def.pulse === "ending") tile.pulse = true;
  return tile;
}

/** Fixed tile data; tooltip text is added when the definition is built. */
export type BuffSpec = {
  label: string;
  icon: BuffIcon;
  /** Higher values sort first; defaults to 0. */
  priority?: number;
  /** `ending` pulses in the last seconds; defaults to `never`. */
  pulse?: BuffPulseRule;
};

/** Build one definition, filling the shared priority and pulse defaults. */
export function buffDef(
  id: string,
  spec: BuffSpec,
  tooltip: string,
): BuffDefinition {
  return {
    id,
    label: spec.label,
    icon: spec.icon,
    priority: spec.priority ?? 0,
    pulse: spec.pulse ?? "never",
    tooltip,
  };
}

/** Fixed tile data for each talent buff; its ability words the tooltip. */
const TALENT_BUFFS = {
  armourStacks: { label: "Adaptive Armor", icon: BUFF_ICON_ARMOUR },
  grit: { label: "Grit", icon: BUFF_ICON_GRIT },
  holdTheLine: { label: "Hold the Line", icon: BUFF_ICON_HOLD_LINE },
  staticCharge: { label: "Static Charge", icon: BUFF_ICON_STATIC_CHARGE },
  thunderousRebuke: {
    label: "Thunderous Rebuke",
    icon: BUFF_ICON_REBUKE,
  },
  loadedDeck: { label: "Loaded Deck", icon: BUFF_ICON_LOADED_DECK },
  combustion: { label: "Combustion", icon: BUFF_ICON_COMBUSTION },
  wideArc: { label: "Wide Arc", icon: BUFF_ICON_WIDE_ARC },
  twentyFirst: { label: "The Twenty-First", icon: BUFF_ICON_TWENTY_FIRST },
  sandsOfTime: { label: "Sands of Time", icon: BUFF_ICON_SANDS_OF_TIME },
  recklessSpellweaving: {
    label: "Reckless Spellweaving",
    icon: BUFF_ICON_MAGIC_SWIRL,
  },
  boneGuard: { label: "Bone Guard", icon: BUFF_ICON_BONE_GUARD },
  bloodthirsty: { label: "Bloodthirsty", icon: BUFF_ICON_BLOODTHIRST },
  meleeHaste: { label: "Second Cut", icon: BUFF_ICON_HASTE },
  critDamageOnMeleeKill: {
    label: "Gambler's Edge",
    icon: BUFF_ICON_SWORD,
  },
  critHaste: {
    label: "Card Sharp",
    icon: BUFF_ICON_CARD_SHARP,
    pulse: "ending",
  },
  fatesClockMelee: {
    label: "Fate's Clock: melee",
    icon: BUFF_ICON_HOURGLASS,
    pulse: "ending",
  },
  fatesClockSpell: {
    label: "Fate's Clock: spell",
    icon: BUFF_ICON_HOURGLASS,
    pulse: "ending",
  },
  requiem: {
    label: "Requiem",
    icon: BUFF_ICON_REQUIEM,
    pulse: "ending",
  },
  gravePact: {
    label: "Grave Pact",
    icon: BUFF_ICON_GRAVE_PACT,
    pulse: "ending",
  },
  coin: {
    label: "Coin",
    icon: BUFF_ICON_COIN,
    pulse: "ending",
  },
} as const satisfies Record<string, BuffSpec>;

type TalentBuffId = keyof typeof TALENT_BUFFS;

type Ability<K extends keyof TalentAbilities> = NonNullable<TalentAbilities[K]>;

/** One talent buff tile: table data plus the card's own wording. */
export function talentBuffDef(
  id: TalentBuffId,
  ability: TalentAbility,
): BuffDefinition {
  return buffDef(id, TALENT_BUFFS[id], abilityLine(ability));
}

/**
 * The ward only exists because a refusal fired, so the source is there in
 * play; no source means no description rather than a stale sentence.
 */
export function wardBuffDef(source: TalentAbility | null): BuffDefinition {
  return buffDef(
    "ward",
    { label: "Ward", icon: BUFF_ICON_WARD, pulse: "ending" },
    source ? abilityLine(source) : "",
  );
}

/** Fate's Clock has a separate tile for its melee and spell windows. */
export function fatesClockBuffDef(
  kind: "melee" | "spell",
  speed: Ability<"critMoveSpeed">,
): BuffDefinition {
  return talentBuffDef(
    kind === "melee" ? "fatesClockMelee" : "fatesClockSpell",
    { kind: "critMoveSpeed", ...speed },
  );
}

/** A ramp's HUD title and icon, keyed by the stat it raises. */
function rampBuffLook(stat: StatModifier["stat"]): {
  label: string;
  icon: BuffIcon;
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

export function rampBuffDef(ramp: LiveRamp): BuffDefinition {
  return buffDef(
    ramp.key,
    rampBuffLook(ramp.modifier.stat),
    rampBuffDetail(ramp),
  );
}

const FALLBACK_STACK_LOOK: StackBuffLook = {
  label: "Buff",
  iconName: "crossed-swords",
  effectLabel: "attack speed",
};

function stackBuffLook(def: StackBuffDef | undefined): StackBuffLook {
  return def?.look ?? FALLBACK_STACK_LOOK;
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

type StackBuffLive = {
  stacks: number;
  maxStacks: number;
  perStackPct: number;
};

/** The icon a stack buff draws, so its warm list matches its tile. */
export function stackBuffIcon(def: StackBuffDef): BuffIcon {
  return { sheet: "talent", name: stackBuffLook(def).iconName };
}

export function stackBuffDef(
  def: StackBuffDef,
  live: StackBuffLive,
): BuffDefinition {
  const look = stackBuffLook(def);
  return buffDef(
    def.id,
    {
      label: look.label,
      icon: stackBuffIcon(def),
      pulse: def.trigger === "use" ? "ending" : "never",
    },
    stackBuffDetail(live.stacks, live.maxStacks, live.perStackPct, look),
  );
}

export function shadowformBuffDef(
  mechanics: ShadowformMechanics,
): BuffDefinition {
  return buffDef(
    "shadowform",
    {
      label: "Shadowform",
      icon: { sheet: "spell", key: "spell_icon_shadowform" },
      pulse: "ending",
    },
    `Speed ×${round2(mechanics.moveSpeedMult)}, damage taken ×${round2(mechanics.damageTakenMult)}, aggro radius ×${round2(mechanics.aggroRadiusMult)}`,
  );
}

export function frostArmorBuffDef(chargesLeft: number): BuffDefinition {
  return buffDef(
    "frost_armor",
    {
      label: "Flash Freeze Guard",
      icon: { sheet: "spell", key: "spell_icon_frost_armor" },
      pulse: "ending",
    },
    `${chargesLeft} charge${chargesLeft === 1 ? "" : "s"} · absorbs frost shell hits`,
  );
}
