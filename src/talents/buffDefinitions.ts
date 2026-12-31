import type { ShadowformMechanics } from "../config/shadowformMechanics";
import type {
  StackBuffDef,
  StackBuffLook,
  StackTrigger,
} from "../combat/rules/stackBuffs";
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
 * ramps and stack buffs, gear mechanics, Shadowform, Frost Armor, player
 * debuffs and enemy afflictions. A definition owns the tile's art, its ending
 * pulse rule, its sort priority and its tooltip text; `buffTile` adds only the
 * live numbers. A new buff therefore looks and behaves like the rest without
 * touching the HUD.
 */

export type BuffIcon =
  | { sheet: "talent"; name: string; tint?: number }
  | { sheet: "spell"; key: string };

/** `ending` pulses in the last seconds; `never` keeps the tile still. */
export type BuffPulseRule = "never" | "ending";

/** What a tile means to the player, used for ordering and its edge mark. */
export type BuffCategory = "buff" | "debuff" | "affliction";

/** Category priority bands: harmful effects first, enemy afflictions last. */
export const BUFF_CATEGORY_PRIORITY: Record<BuffCategory, number> = {
  debuff: 30,
  buff: 20,
  affliction: 10,
};

export type BuffDefinition = {
  id: string;
  label: string;
  icon: BuffIcon;
  category: BuffCategory;
  /** Higher values sort first; equal values keep the urgency order. */
  priority: number;
  pulse: BuffPulseRule;
  tooltip: string;
};

/** Unit of a tile's count, used by the cap line in its tooltip. */
export type BuffCountUnit = "stack" | "hit" | "charge";

export type BuffTile = {
  id: string;
  label: string;
  icon: BuffIcon;
  category?: BuffCategory;
  pulse?: boolean;
  priority?: number;
  detail?: string;
  unit?: BuffCountUnit;
  stacks?: number;
  stacksMax?: number;
  remainingMs?: number;
  durationMs?: number;
  counter?: { current: number; max: number };
};

/** The live numbers a tile adds to its definition. */
type BuffLive = Partial<
  Omit<BuffTile, "id" | "category" | "icon" | "pulse" | "priority" | "detail">
>;

/** Build one live tile from its definition and its current numbers. */
export function buffTile(def: BuffDefinition, live: BuffLive): BuffTile {
  const tile: BuffTile = {
    ...live,
    id: def.id,
    label: live.label ?? def.label,
    icon: def.icon,
    category: def.category,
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
  /** Defaults to `buff`. */
  category?: BuffCategory;
  /** Higher values sort first; defaults to the category's priority. */
  priority?: number;
  /** `ending` pulses in the last seconds; defaults to `never`. */
  pulse?: BuffPulseRule;
};

/** Build one definition, filling the shared category, priority and pulse defaults. */
export function buffDef(
  id: string,
  spec: BuffSpec,
  tooltip: string,
): BuffDefinition {
  const category = spec.category ?? "buff";
  return {
    id,
    label: spec.label,
    icon: spec.icon,
    category,
    priority: spec.priority ?? BUFF_CATEGORY_PRIORITY[category],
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

/** Player debuffs: harmful effects on the hero, sorted first. */
export const PLAYER_DEBUFFS = {
  grievous: {
    label: "Grievous",
    icon: { sheet: "talent", name: "bleeding-wound" },
    category: "debuff",
  },
  chilled: {
    label: "Chilled",
    icon: { sheet: "talent", name: "snowflake-2", tint: 0x9ed4ff },
    category: "debuff",
  },
  dazed: {
    label: "Dazed",
    icon: { sheet: "talent", name: "pendulum-swing", tint: 0xd4c4a8 },
    category: "debuff",
  },
  weakened: {
    label: "Weakened",
    icon: { sheet: "talent", name: "joint", tint: 0xb8b0a8 },
    category: "debuff",
  },
  silence: {
    label: "Silenced",
    icon: { sheet: "talent", name: "magic-swirl", tint: 0x7a6e8a },
    category: "debuff",
  },
} as const satisfies Record<string, BuffSpec>;

export type PlayerDebuffKind = keyof typeof PLAYER_DEBUFFS;

/** One player debuff tile, with its live potency line as the tooltip. */
export function playerDebuffBuffDef(
  kind: PlayerDebuffKind,
  tooltip: string,
): BuffDefinition {
  return buffDef(`debuff_${kind}`, PLAYER_DEBUFFS[kind], tooltip);
}

/** Enemy afflictions shown for the focused target. */
export const ENEMY_AFFLICTIONS = {
  rooted: {
    label: "Rooted",
    icon: { sheet: "talent", name: "snowflake-2", tint: 0x9ed4ff },
    category: "affliction",
  },
  stunned: {
    label: "Stunned",
    icon: { sheet: "talent", name: "pendulum-swing", tint: 0xd4c4a8 },
    category: "affliction",
  },
  slowed: {
    label: "Slowed",
    icon: { sheet: "talent", name: "boot-prints", tint: 0xc8e0f0 },
    category: "affliction",
  },
  cursed: {
    label: "Cursed",
    icon: { sheet: "talent", name: "magic-swirl", tint: 0xb894ff },
    category: "affliction",
  },
  burning: {
    label: "Burning",
    icon: { sheet: "spell", key: "spell_icon_fire_bolt" },
    category: "affliction",
  },
  bleeding: {
    label: "Bleeding",
    icon: { sheet: "talent", name: "bleeding-wound" },
    category: "affliction",
  },
  brittled: {
    label: "Brittle",
    icon: { sheet: "talent", name: "snowflake-2", tint: 0x5eb0f0 },
    category: "affliction",
    pulse: "ending",
  },
} as const satisfies Record<string, BuffSpec>;

export type EnemyAfflictionKind = keyof typeof ENEMY_AFFLICTIONS;

/** One enemy-affliction tile, with its live detail line as the tooltip. */
export function enemyAfflictionBuffDef(
  kind: EnemyAfflictionKind,
  tooltip: string,
): BuffDefinition {
  return buffDef(`enemy_afflict_${kind}`, ENEMY_AFFLICTIONS[kind], tooltip);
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

function seconds(ms: number): string {
  return `${round2(ms / 1000)}s`;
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

/** How a stack buff gains a stack, in tooltip words. */
const STACK_GAIN: Record<StackTrigger, string> = {
  meleeHit: "Gain: on melee hit",
  rangedHit: "Gain: on ranged hit",
  kill: "Gain: on kill",
  use: "Gain: on use",
};

/** Current total, the next stack's value, what one stack adds and how to gain it. */
function stackBuffDetail(
  stacks: number,
  maxStacks: number,
  perStackPct: number,
  look: StackBuffLook,
  trigger: StackTrigger | undefined,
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
  if (trigger) parts.push(STACK_GAIN[trigger]);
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
    stackBuffDetail(
      live.stacks,
      live.maxStacks,
      live.perStackPct,
      look,
      def.trigger,
    ),
  );
}

/** Aegis charges, with one charge returning on its cooldown. */
export function aegisBuffDef(
  maxCharges: number,
  cooldownMs: number,
): BuffDefinition {
  const hits = maxCharges === 1 ? "hit" : "hits";
  return buffDef(
    "aegis",
    { label: "Aegis", icon: BUFF_ICON_WARD, pulse: "ending" },
    `Ignore ${maxCharges} ${hits} · one charge returns every ${seconds(cooldownMs)}`,
  );
}

/** Banked riposte counters: the next weapon hits carry the bonus. */
export function riposteBuffDef(bonusPct: number): BuffDefinition {
  return buffDef(
    "riposte",
    { label: "Riposte", icon: BUFF_ICON_RAMP, pulse: "ending" },
    `Next weapon hit +${round1(bonusPct)}% damage · banked when hit`,
  );
}

/** A timed thermal-shock damage window. */
export function thermalShockBuffDef(bonusPct: number): BuffDefinition {
  return buffDef(
    "thermal_shock",
    { label: "Thermal Shock", icon: BUFF_ICON_COMBUSTION, pulse: "ending" },
    `+${round1(bonusPct)}% damage during the reaction window`,
  );
}

const SHADOWFORM_ICON: BuffIcon = {
  sheet: "spell",
  key: "spell_icon_shadowform",
};

export function shadowformBuffDef(
  mechanics: ShadowformMechanics,
): BuffDefinition {
  return buffDef(
    "shadowform",
    {
      label: "Shadowform",
      icon: SHADOWFORM_ICON,
      pulse: "ending",
    },
    `Speed ×${round2(mechanics.moveSpeedMult)}, damage taken ×${round2(mechanics.damageTakenMult)}, aggro radius ×${round2(mechanics.aggroRadiusMult)}`,
  );
}

const FROST_ARMOR_ICON: BuffIcon = {
  sheet: "spell",
  key: "spell_icon_frost_armor",
};

export function frostArmorBuffDef(chargesLeft: number): BuffDefinition {
  return buffDef(
    "frost_armor",
    {
      label: "Flash Freeze Guard",
      icon: FROST_ARMOR_ICON,
      pulse: "ending",
    },
    `${chargesLeft} charge${chargesLeft === 1 ? "" : "s"} · absorbs frost shell hits`,
  );
}

/** One icon's identity, for deduplicating warm lists. */
export function buffIconKey(icon: BuffIcon): string {
  return icon.sheet === "talent"
    ? `t:${icon.name}:${icon.tint ?? ""}`
    : `s:${icon.key}`;
}

/** Every icon the strip can draw from these definitions, deduplicated. */
export function buffDefinitionWarmIcons(): BuffIcon[] {
  const icons = new Map<string, BuffIcon>();
  const add = (icon: BuffIcon): void => {
    icons.set(buffIconKey(icon), icon);
  };
  for (const spec of Object.values(TALENT_BUFFS)) add(spec.icon);
  for (const spec of Object.values(PLAYER_DEBUFFS)) add(spec.icon);
  for (const spec of Object.values(ENEMY_AFFLICTIONS)) add(spec.icon);
  // Icons the tables above do not carry: the ramp fallback, the ward/aegis
  // icon, Shadowform and Frost Armor.
  for (const icon of [
    BUFF_ICON_RAMP,
    BUFF_ICON_WARD,
    SHADOWFORM_ICON,
    FROST_ARMOR_ICON,
  ]) {
    add(icon);
  }
  return [...icons.values()];
}
