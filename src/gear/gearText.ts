import { damageTypeLabel } from "../combat/rules/damageTypes";
import { basePlayerTuning } from "../config/player";
import type { PlayerTuning } from "../config/player";
import { SPELL_POOL_SCHOOL_LABEL } from "../content/spellPoolSchools";
import { spellById } from "../content/spells";
import { equipItem } from "./inventory";
import type { ItemDraft } from "./itemGen";
import {
  armourReduction,
  effectivePlayerTuning,
  gearStatsFor,
  resolveItem,
  weaponHitDamage,
  type GearStats,
  type ResolvedItem,
} from "./itemStats";
import type {
  ActiveAbilityDef,
  AffixCondition,
  AffixDamageSplit,
  AffixRampState,
  AffixRiderState,
  EquipSlot,
  FlatStatId,
  GearCatalog,
  GearMechanic,
  ItemTraitDef,
  ItemType,
  OnHitProc,
  RiderCondition,
  SaveGear,
  StatModifier,
} from "./gearTypes";

/**
 * Display label + unit for each flat stat; shared by gear and talent text.
 * A flat damage roll says "base": the compare card's total includes percents.
 */
export const FLAT_STAT_LABELS: Record<
  FlatStatId,
  { label: string; pct: boolean }
> = {
  meleeDamage: { label: "base Melee damage", pct: false },
  rangedDamage: { label: "base Ranged damage", pct: false },
  damagePct: { label: "Physical damage bonus", pct: true },
  attackSpeedPct: { label: "Attack speed", pct: true },
  critChancePct: { label: "Crit chance", pct: true },
  critDamagePct: { label: "Crit damage", pct: true },
  maxHp: { label: "Max HP", pct: false },
  maxHpPct: { label: "Max HP", pct: true },
  armour: { label: "Armour", pct: false },
  moveSpeedPct: { label: "Move speed", pct: true },
  spellPowerPct: { label: "Spell power", pct: true },
  lifestealPct: { label: "Lifesteal", pct: true },
  meleeArcPct: { label: "Melee arc", pct: true },
  rangedRangePct: { label: "Ranged range", pct: true },
  meleeRangePct: { label: "Melee range", pct: true },
  flatDamageReduction: { label: "Damage reduction", pct: false },
  cooldownPct: { label: "Spell cooldowns", pct: true },
  bombDamagePct: { label: "Bomb damage", pct: true },
  bombRangePct: { label: "Bomb range", pct: true },
  bombRadiusPct: { label: "Bomb radius", pct: true },
  bombKnockbackPct: { label: "Bomb knockback", pct: true },
  blastDamagePct: { label: "Blast damage", pct: true },
  dotDamagePct: { label: "Damage over time", pct: true },
  windupPct: { label: "Weapon windup", pct: true },
  recoveryPct: { label: "Weapon recovery", pct: true },
  knockbackPct: { label: "Knockback", pct: true },
  projectileSpeedPct: { label: "Projectile speed", pct: true },
  armourPct: { label: "Armour", pct: true },
  spellVampPct: { label: "Spell vamp", pct: true },
  allyArmour: { label: "Ally armour", pct: false },
  allyArmourPct: { label: "Ally armour", pct: true },
  allyMaxHpPct: { label: "Ally max HP", pct: true },
  allyFlatReduction: { label: "Ally damage reduction", pct: false },
  allyLifeStealPct: { label: "Ally lifesteal", pct: true },
  allyDamagePct: { label: "Ally damage", pct: true },
  allyAttackSpeedPct: { label: "Ally attack speed", pct: true },
  allyFrostRiderPct: { label: "Ally frost damage", pct: true },
};

/**
 * Stats where a positive roll is a good thing but reads as a smaller number.
 * The sign follows the number on screen (9% sooner cooldown reads "−9%
 * cooldown") and the arrow / colour say whether it helps; the compare table and
 * the tooltip apply the same rule through `reduced`. A stat whose value simply
 * grows (armour damage reduction) prints as it is.
 */
const REDUCED_STATS: ReadonlySet<FlatStatId> = new Set([
  "cooldownPct",
  "windupPct",
  "recoveryPct",
]);

const TYPE_LABELS: Record<ItemType, string> = {
  meleeWeapon: "Melee weapon",
  rangedWeapon: "Ranged weapon",
  helm: "Helm",
  chest: "Chest",
  hands: "Gloves",
  legs: "Legs",
  boots: "Boots",
  ring: "Ring",
  trinket: "Trinket",
};

export const SLOT_LABELS: Record<EquipSlot, string> = {
  meleeWeapon: "Melee",
  rangedWeapon: "Ranged",
  helm: "Helm",
  chest: "Chest",
  hands: "Gloves",
  legs: "Legs",
  boots: "Boots",
  ring1: "Ring",
  ring2: "Ring",
  trinket1: "Trinket",
  trinket2: "Trinket",
  relic: "Relic",
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Display name for a spell id (catalog name when loaded, else the id prettified). */
export function spellLabel(id: string): string {
  return (
    spellById(id)?.name ??
    id
      .split("_")
      .map((w) => capitalize(w))
      .join(" ")
  );
}

/** Rounded to 2 decimal places: the precision gear numbers use. */
export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Typographic minus: the one sign glyph every panel number uses. */
export const MINUS = "−";

const signed = (v: number) => `${v >= 0 ? "+" : MINUS}${Math.abs(round2(v))}`;

/** What a modifier adds, without repeating its stat name. */
export function modifierValue(m: StatModifier): string {
  if (m.stat === "elementDamagePct" || m.stat === "classDamagePct") {
    return `${signed(m.value)}%`;
  }
  if (m.stat === "spellDamagePct") return `${signed(m.value)}%`;
  if (m.stat === "spellCooldownPct") return `${signed(-m.value)}%`;
  const meta = FLAT_STAT_LABELS[m.stat];
  const shown = REDUCED_STATS.has(m.stat) ? -m.value : m.value;
  return `${signed(shown)}${meta.pct ? "%" : ""}`;
}

/** The stat a modifier names, for row labels and rider text. */
export function modifierStatLabel(m: StatModifier): string {
  if (m.stat === "elementDamagePct") {
    return `${capitalize(m.element)} damage`;
  }
  if (m.stat === "classDamagePct") {
    return `${capitalize(m.class)} damage`;
  }
  if (m.stat === "spellDamagePct") return `${spellLabel(m.spell)} damage`;
  if (m.stat === "spellCooldownPct" && "school" in m) {
    return `${SPELL_POOL_SCHOOL_LABEL[m.school]} cooldown`;
  }
  if (m.stat === "spellCooldownPct") return `${spellLabel(m.spell)} cooldown`;
  return FLAT_STAT_LABELS[m.stat].label;
}

export function modifierLabel(m: StatModifier): string {
  return `${modifierValue(m)} ${modifierStatLabel(m)}`;
}

/**
 * Readable wording for a rider condition, e.g. "while below 50% HP" or
 * "within 3s of taking a hit". Shared by the card, detail box and sheet.
 */
export function riderConditionLabel(
  condition: RiderCondition,
  args: AffixRiderState["args"],
): string {
  switch (condition) {
    case "whileBelowHpPct":
      return `while below ${round2(args.pct ?? 0)}% HP`;
    case "whileAboveHpPct":
      return `while above ${round2(args.pct ?? 0)}% HP`;
    case "vsBelowHpPct":
      return `vs targets below ${round2(args.pct ?? 0)}% HP`;
    case "vsAboveHpPct":
      return `vs targets above ${round2(args.pct ?? 0)}% HP`;
    case "whileStationaryMs":
      return `while stationary ${seconds(args.ms ?? 0)}`;
    case "whileMoving":
      return "while moving";
    case "afterMissMs":
      return `within ${seconds(args.ms ?? 0)} of a miss`;
    case "afterHitTakenMs":
      return `within ${seconds(args.ms ?? 0)} of taking a hit`;
    case "afterDodgeMs":
      return `within ${seconds(args.ms ?? 0)} of a dodge`;
    case "afterKillMs":
      return `within ${seconds(args.ms ?? 0)} of a kill`;
    case "noDamageTakenMs":
      return `after ${seconds(args.ms ?? 0)} without damage`;
    case "outOfCombatMs":
      return `out of combat ${seconds(args.ms ?? 0)}`;
    case "atRangeMin":
      return `at ${round2(args.wu ?? 0)}+ wu`;
    case "nearbyEnemiesMin":
      return `with ${round2(args.n ?? 0)}+ nearby enemies`;
    case "vsArmourAbove":
      return `vs armour > ${round2(args.value ?? 0)}`;
    case "vsShielded":
      return "vs shielded";
    case "atFullResource":
      return "at full resource";
  }
}

/** One rider as a tooltip line: `+12% Armour while stationary 1s`. */
export function riderLabel(rider: AffixRiderState): string {
  return `${modifierLabel(rider.modifier)} ${riderConditionLabel(rider.condition, rider.args)}`;
}

/** What builds a ramp's stacks, in card wording. */
export function rampSourceLabel(source: AffixRampState["source"]): string {
  switch (source) {
    case "consecutiveHit":
      return "consecutive hit";
    case "skillUsed":
      return "skill cast";
    case "hitTaken":
      return "hit taken";
  }
}

/** The event an expired ramp is waiting for. */
function rampExpiryLabel(source: AffixRampState["source"]): string {
  switch (source) {
    case "consecutiveHit":
      return "a hit";
    case "skillUsed":
      return "a cast";
    case "hitTaken":
      return "taking a hit";
  }
}

/**
 * One ramp as a tooltip line: `+2% Attack speed per consecutive hit (up to 4
 * stacks; all expire after 1.5s without a hit)`.
 */
export function rampLabel(ramp: AffixRampState): string {
  const stacks = ramp.maxStacks === 1 ? "stack" : "stacks";
  return `${modifierLabel(ramp.modifier)} per ${rampSourceLabel(ramp.source)} (up to ${ramp.maxStacks} ${stacks}; all expire after ${seconds(ramp.decayMs)} without ${rampExpiryLabel(ramp.source)})`;
}

const seconds = (ms: number) => `${round2(ms / 1000)}s`;

/**
 * A proc line split around the rolled number, so the number can take its roll
 * quality colour while the rest of the line stays plain.
 */
function procHitScopePrefix(p: OnHitProc): string {
  return p.hitScope === "weaponAndSpellDirect" ? "weapon or spell hit" : "hit";
}

export function procLabelParts(p: OnHitProc): {
  before: string;
  value: string;
  after: string;
} {
  const on = procHitScopePrefix(p);
  if (p.kind === "dot") {
    const verb =
      p.damageType === "fire" ? "Burn" : `${damageTypeLabel(p.damageType)} DoT`;
    return {
      before: `${p.chancePct}% on ${on}: ${verb} `,
      value: `${round2(p.dps)}`,
      after: `/s for ${seconds(p.ms)}`,
    };
  }
  if (p.kind === "slow") {
    return {
      before: `${p.chancePct}% on ${on}: Slow `,
      value: `${round2(p.slowPct)}%`,
      after: ` for ${seconds(p.ms)}`,
    };
  }
  return {
    before: `${p.chancePct}% on ${on}: Stun `,
    value: seconds(p.ms),
    after: "",
  };
}

export function procLabel(p: OnHitProc): string {
  const s = procLabelParts(p);
  return `${s.before}${s.value}${s.after}`;
}

/** Short stat name for a split row: `Fire gain`, `Water conversion`. */
export function splitStatLabel(
  kind: AffixDamageSplit["kind"],
  element: string,
): string {
  return `${capitalize(element)} ${kind === "gain" ? "gain" : "conversion"}`;
}

/** Card wording for a conversion / gain row, split around its rolled share. */
export function splitCardParts(s: AffixDamageSplit): {
  before: string;
  value: string;
  after: string;
} {
  return {
    before: s.kind === "gain" ? "Gain " : "Convert ",
    value: `${round2(s.pct)}%`,
    after: ` ${capitalize(s.to)}`,
  };
}

/**
 * Detail wording split around the rolled share, so the box can colour it:
 * the share of a physical hit copied (gain) or moved (convert), plus the
 * generation-1 weapon scope and the gen-3 splash.
 */
export function splitDetailParts(s: AffixDamageSplit): {
  value: string;
  rest: string;
} {
  const value = `${round2(s.pct)}%`;
  if (s.kind === "convert") {
    return { value, rest: `of physical damage becomes ${s.to}` };
  }
  const scope = s.scope === "weapon" ? " on weapon hits" : "";
  const splash =
    s.splashPct !== undefined && s.radiusWu !== undefined
      ? ` · splash ${round2(s.splashPct)}% within ${s.radiusWu} wu`
      : "";
  return {
    value,
    rest: `of physical damage added as ${s.to}${scope}${splash}`,
  };
}

export function splitDetailLabel(s: AffixDamageSplit): string {
  const p = splitDetailParts(s);
  return `${p.value} ${p.rest}`;
}

/**
 * Compact proc wording for shop cards, keeping the rolled number near the
 * front so its roll colour survives the narrow stat line.
 */
export function procCardParts(p: OnHitProc): {
  before: string;
  value: string;
  after: string;
} {
  if (p.kind === "dot") {
    const verb =
      p.damageType === "fire" ? "Burn" : `${damageTypeLabel(p.damageType)} DoT`;
    return { before: `${verb} `, value: `${round2(p.dps)}`, after: "/s" };
  }
  if (p.kind === "slow") {
    return {
      before: "Slow ",
      value: `${round2(p.slowPct)}%`,
      after: ` for ${seconds(p.ms)}`,
    };
  }
  return { before: "Stun ", value: seconds(p.ms), after: "" };
}

/** Weapon profile summary (damage, timing, reach). */
export function weaponLine(r: ResolvedItem): string | null {
  const m = r.base.melee;
  if (m) {
    const swing = m.windupMs + m.activeMs + m.recoveryMs;
    return `${capitalize(m.style)} · ${m.damage} dmg · ${seconds(swing)} swing · reach ${m.rangeWu} · ${m.arcDeg}° arc`;
  }
  const g = r.base.ranged;
  if (g) {
    const shot = g.windupMs + g.activeMs + g.recoveryMs;
    return `${capitalize(g.style)} · ${g.damage} dmg · ${seconds(shot)} shot · range ${g.rangeWu}`;
  }
  return null;
}

export function itemTypeLabel(type: ItemType): string {
  return TYPE_LABELS[type];
}

/**
 * What an item reads as: the weapon subtype alone ("Sword"), the subtype plus
 * the armour slot ("Leather Helm") so armour keeps its body part, and the plain
 * type for jewellery.
 */
export function baseTypeLabel(r: ResolvedItem): string {
  if (!r.subtypeLabel) return itemTypeLabel(r.base.type);
  const type = r.base.type;
  if (type === "meleeWeapon" || type === "rangedWeapon") return r.subtypeLabel;
  if (type === "ring" || type === "trinket") return itemTypeLabel(type);
  return `${r.subtypeLabel} ${itemTypeLabel(type)}`;
}

/** One gear-mechanic line (thorns, aegis, flurry, …). */
export function mechanicLabel(m: GearMechanic): string {
  switch (m.kind) {
    case "thorns":
      return `${round2(m.flat)} damage back to melee attackers`;
    case "aegis": {
      const charges = m.charges ?? 1;
      const every = seconds(m.cooldownMs);
      return charges === 1
        ? `First hit taken ignored · back after ${every}`
        : `First ${charges} hits taken ignored · one back every ${every}`;
    }
    case "spellEcho":
      return `${round2(m.chancePct)}% of casts repeat at ${round2(m.powerPct)}% power`;
    case "execute":
      return `${signed(m.bonusPct)}% damage below ${round2(m.belowPct)}% enemy HP`;
    case "momentum":
      return `On kill: ${signed(m.perStackPct)}% attack speed, ${m.maxStacks} stacks, ${seconds(m.durationMs)}`;
    case "wallbond":
      return `Near the wall (${round2(m.rangeWu)} wu): ${signed(m.damagePct)}% damage`;
    case "flurry":
      return `On ${m.weapon} hit: ${signed(m.perStackPct)}% attack speed, ${m.maxStacks} stacks, ${seconds(m.durationMs)}`;
    case "killHeal":
      return `On kill: heal ${round2(m.healPct)}% HP`;
    case "killRefund":
      return `On kill: ${seconds(m.ms)} off active cooldowns`;
    case "conditionDamage":
      return `${signed(m.damagePct)}% damage ${conditionLabel(m.condition)}`;
    case "thermalShock": {
      const reaction = `${capitalize(m.damageType)} hit on a ${m.damageType === "fire" ? "chilled" : "burning"} enemy`;
      const bonus =
        m.buffMs === undefined
          ? `${signed(m.bonusPct)}% damage`
          : `${signed(m.bonusPct)}% damage for ${seconds(m.buffMs)}`;
      return `${reaction}: ${bonus}, ${seconds(m.stunMs)} stun (once per ${seconds(m.cooldownMs)} per enemy)`;
    }
    case "stormchain":
      return `Every ${m.everyHits} hits: ${round2(m.damage)} ${damageTypeLabel(m.damageType)} to ${m.jumps} enemies within ${round2(m.rangeWu)} wu`;
    case "riposte":
      return `When hit: bank a counter (max ${m.charges}) · next weapon hit ${signed(m.bonusPct)}% damage, ${seconds(m.durationMs)}`;
    case "soulflare":
      return `On kill: ${round2(m.damagePctMaxHp)}% of its max HP as ${damageTypeLabel(m.damageType)} within ${round2(m.radiusWu)} wu, once per ${seconds(m.cooldownMs)}`;
    case "arcAura":
      return `Every ${seconds(m.intervalMs)}: ${round2(m.damage)} ${damageTypeLabel(m.damageType)} to enemies within ${round2(m.radiusWu)} wu`;
  }
}

/**
 * A trait's effects as one ·-separated line: its stat modifiers, mechanics and
 * the generation rules that only show in the data. Shared by the item detail
 * rows and the info card, so the two can never word a trait differently.
 * Returns "" for a trait with no effects; the caller picks its fallback.
 */
export function traitEffectSummary(trait: ItemTraitDef): string {
  const e = trait.effects;
  return [
    ...(e.modifiers ?? []).map(modifierLabel),
    ...(e.mechanics ?? []).map(mechanicLabel),
    ...(e.affixCountBonus
      ? [
          `+${e.affixCountBonus} ${e.affixCountBonus === 1 ? "affix" : "affixes"}`,
        ]
      : []),
    ...(e.affixValueMulPct ? [`affix values +${e.affixValueMulPct}%`] : []),
    ...(e.banStats?.length
      ? [
          `no ${[
            ...new Set(
              e.banStats.map((stat) =>
                FLAT_STAT_LABELS[stat].label.toLowerCase(),
              ),
            ),
          ].join(" / ")}`,
        ]
      : []),
    ...(e.onDeath ? ["shatters on death"] : []),
    ...(e.cannotUnequip ? ["cannot be unequipped"] : []),
  ].join(" · ");
}

export function itemUnequipBlockedMessage(
  itemName: string,
  traitLabel: string,
): string {
  return `${itemName} is ${traitLabel} — cannot be unequipped`;
}

export function slotEquipBlockedMessage(
  pieceName: string,
  traitLabel: string,
): string {
  return `${pieceName} is ${traitLabel} — slot locked`;
}

export function buyEquipSlotBlockedSuffix(traitLabel: string): string {
  return `${traitLabel} piece blocks that slot`;
}

/** How a condition reads on an item line ("while below 30% HP"). */
export function conditionLabel(c: AffixCondition): string {
  switch (c.kind) {
    case "belowHpPct":
      return `while below ${round2(c.pct)}% HP`;
    case "aboveHpPct":
      return `while above ${round2(c.pct)}% HP`;
    case "targetBelowHpPct":
      return `against enemies below ${round2(c.pct)}% HP`;
    case "nearWall":
      return "while near the wall";
    case "awayFromWall":
      return "away from the wall";
  }
}

/** Compact mechanic wording for shop cards and stat lines. */
export function mechanicCardLabel(m: GearMechanic): string {
  switch (m.kind) {
    case "thorns":
      return `${round2(m.flat)} dmg back`;
    case "aegis":
      return `Ignore ${m.charges ?? 1} hit${(m.charges ?? 1) === 1 ? "" : "s"}`;
    case "spellEcho":
      return `${round2(m.chancePct)}% casts repeat`;
    case "execute":
      return `${signed(m.bonusPct)}% below ${round2(m.belowPct)}% HP`;
    case "momentum":
      return `${signed(m.perStackPct)}% atk speed on kill`;
    case "wallbond":
      return `${signed(m.damagePct)}% near the wall`;
    case "flurry":
      return `${signed(m.perStackPct)}% atk speed on ${m.weapon} hit`;
    case "killHeal":
      return `${round2(m.healPct)}% HP on kill`;
    case "killRefund":
      return `${seconds(m.ms)} off cooldowns on kill`;
    case "conditionDamage":
      return `${signed(m.damagePct)}% damage ${conditionLabel(m.condition)}`;
    case "thermalShock": {
      const target = m.damageType === "fire" ? "chilled" : "burning";
      return m.buffMs === undefined
        ? `${signed(m.bonusPct)}% vs ${target}`
        : `${signed(m.bonusPct)}% for ${seconds(m.buffMs)} vs ${target}`;
    }
    case "stormchain":
      return `Every ${m.everyHits} hits: chain ${round2(m.damage)}`;
    case "riposte":
      return `Counter ${signed(m.bonusPct)}% after a hit`;
    case "soulflare":
      return `${round2(m.damagePctMaxHp)}% max HP blast on kill`;
    case "arcAura":
      return `${round2(m.damage)} aura / ${seconds(m.intervalMs)}`;
  }
}

/** One active-ability line (tap-to-use). */
export function activeAbilityLabel(a: ActiveAbilityDef): string {
  return `${a.name} (tap): +${round2(a.effect.healPct)}% HP, ${signed(a.effect.attackSpeedPct)}% attack speed for ${seconds(a.effect.durationMs)} · ${seconds(a.cooldownMs)} cooldown`;
}

/**
 * Item level to show: uniques keep their authored gate for life, so they show
 * that instead of the level they happened to roll at (which never changes
 * their stats or price).
 */
export function displayItemLevel(r: ResolvedItem): number {
  return r.unique?.itemLevel ?? r.item.itemLevel;
}

/** Short summary of current gear totals (Gear panel header). */
export function gearSummaryLines(
  catalog: GearCatalog,
  stats: GearStats,
  tuning: PlayerTuning,
  armourNight = 1,
): string[] {
  const f = stats.flat;
  const reduction = round2(
    armourReduction(catalog, f.armour, armourNight) * 100,
  );
  const lines = [
    `HP ${Math.round(tuning.maxHp)} · Armour ${f.armour} (−${reduction}% dmg) · Speed ${signed(f.moveSpeedPct)}%`,
    `Melee ${round2(tuning.meleeDamage)} · Ranged ${round2(tuning.rangedDamage)} · Atk speed ${signed(f.attackSpeedPct)}%`,
  ];
  const extras: string[] = [];
  if (f.critChancePct || f.critDamagePct) {
    extras.push(
      `Crit ${round2(tuning.critChancePct)}% · ×${round2(1 + tuning.critDamagePct / 100)} damage`,
    );
  }
  if (f.spellPowerPct) extras.push(`Spell power ${signed(f.spellPowerPct)}%`);
  if (f.lifestealPct) extras.push(`Lifesteal ${round2(f.lifestealPct)}%`);
  if (stats.procs.length) extras.push(`${stats.procs.length} on-hit effects`);
  if (stats.mechanics.length) {
    extras.push(`${stats.mechanics.length} gear effects`);
  }
  if (stats.actives.length) {
    extras.push(`${stats.actives.map((a) => a.name).join(" / ")} ready`);
  }
  if (extras.length) lines.push(extras.join(" · "));
  return lines;
}

export type StatDiff = {
  label: string;
  delta: number;
  text: string;
  better: boolean;
};

type Measure = {
  label: string;
  value: (s: GearStats, t: PlayerTuning) => number;
  pct?: boolean;
  /** Lower is better (e.g. swing time). */
  lowerIsBetter?: boolean;
  format?: (d: number) => string;
  /** Smallest change worth listing (default 0.05). */
  epsilon?: number;
};

const MEASURES: Measure[] = [
  {
    label: "Melee damage",
    value: (s, t) => weaponHitDamage(t.meleeDamage, s),
  },
  {
    label: "Ranged damage",
    value: (s, t) => weaponHitDamage(t.rangedDamage, s),
  },
  {
    label: "Swing time",
    value: (_s, t) => t.meleeWindupMs + t.meleeActiveMs + t.meleeRecoveryMs,
    lowerIsBetter: true,
    epsilon: 50,
    format: (d) => `${d >= 0 ? "+" : "−"}${round2(Math.abs(d) / 1000)}s`,
  },
  {
    label: "Shot time",
    value: (_s, t) => t.rangedWindupMs + t.rangedActiveMs + t.rangedRecoveryMs,
    lowerIsBetter: true,
    epsilon: 50,
    format: (d) => `${d >= 0 ? "+" : "−"}${round2(Math.abs(d) / 1000)}s`,
  },
  { label: "Melee reach", value: (_s, t) => t.meleeStrikeRangeWu },
  {
    label: "Melee arc",
    value: (_s, t) => t.meleeArcDeg,
    format: (d) => `${d >= 0 ? "+" : MINUS}${round2(Math.abs(d))}°`,
  },
  { label: "Ranged range", value: (_s, t) => t.rangedMaxRangeWu },
  { label: "Projectile speed", value: (_s, t) => t.projectileSpeedWu },
  { label: "Knockback", value: (s) => s.flat.knockbackPct, pct: true },
  { label: "Max HP", value: (_s, t) => t.maxHp },
  { label: "Armour", value: (s) => s.flat.armour },
  { label: "Attack speed", value: (s) => s.flat.attackSpeedPct, pct: true },
  {
    label: "Physical damage bonus",
    value: (s) => s.flat.damagePct,
    pct: true,
  },
  { label: "Crit chance", value: (_s, t) => t.critChancePct, pct: true },
  { label: "Crit damage", value: (_s, t) => t.critDamagePct, pct: true },
  { label: "Move speed", value: (s) => s.flat.moveSpeedPct, pct: true },
  { label: "Spell power", value: (s) => s.flat.spellPowerPct, pct: true },
  // Flat cooldown gear shortens cooldowns: it reads negated, and a drop helps.
  {
    label: "Spell cooldowns",
    value: (s) => -s.flat.cooldownPct,
    pct: true,
    lowerIsBetter: true,
  },
  { label: "Lifesteal", value: (s) => s.flat.lifestealPct, pct: true },
  { label: "On-hit effects", value: (s) => s.procs.length },
];

/**
 * Diffs for the per-element / per-spell stat maps. `reduced` marks a stat stored
 * as a reduction (cooldown): it reads negated and lower is better, so the
 * tooltip says −9% cooldown for a drop that helps, like the item line and the
 * compare table.
 */
function keyedDiffs(
  before: Record<string, number>,
  after: Record<string, number>,
  label: (key: string) => string,
  reduced = false,
): StatDiff[] {
  const sign = reduced ? -1 : 1;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out: StatDiff[] = [];
  for (const k of [...keys].sort()) {
    const change = ((after[k] ?? 0) - (before[k] ?? 0)) * sign;
    if (Math.abs(change) < 0.05) continue;
    out.push({
      label: label(k),
      delta: change,
      text: `${signed(change)}% ${label(k)}`,
      better: reduced ? change < 0 : change > 0,
    });
  }
  return out;
}

/** Per-element changes to the converted / gained shares, for the compare tooltip. */
function splitDiffs(
  before: readonly AffixDamageSplit[],
  after: readonly AffixDamageSplit[],
): StatDiff[] {
  const totals = (rows: readonly AffixDamageSplit[]) => {
    const out = new Map<string, number>();
    for (const row of rows) {
      const key = `${row.kind}:${row.to}`;
      out.set(key, (out.get(key) ?? 0) + row.pct);
    }
    return out;
  };
  const b = totals(before);
  const a = totals(after);
  const out: StatDiff[] = [];
  for (const key of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const delta = (a.get(key) ?? 0) - (b.get(key) ?? 0);
    if (Math.abs(delta) < 0.05) continue;
    const [kind = "gain", element = ""] = key.split(":") as [
      AffixDamageSplit["kind"],
      string,
    ];
    const label = splitStatLabel(kind, element);
    out.push({
      label,
      delta,
      text: `${signed(delta)}% ${label}`,
      better: delta > 0,
    });
  }
  return out;
}

/** Stat changes from going `before` → `after` gear (what the compare tooltip lists). */
export function diffGear(
  catalog: GearCatalog,
  before: SaveGear,
  after: SaveGear,
  base: PlayerTuning = basePlayerTuning(),
): StatDiff[] {
  const sb = gearStatsFor(catalog, before);
  const sa = gearStatsFor(catalog, after);
  const tb = effectivePlayerTuning(base, sb);
  const ta = effectivePlayerTuning(base, sa);
  const out: StatDiff[] = [];
  for (const m of MEASURES) {
    const delta = m.value(sa, ta) - m.value(sb, tb);
    if (Math.abs(delta) < (m.epsilon ?? 0.05)) continue;
    const text = m.format
      ? `${m.format(delta)} ${m.label}`
      : `${signed(delta)}${m.pct ? "%" : ""} ${m.label}`;
    out.push({
      label: m.label,
      delta,
      text,
      better: m.lowerIsBetter ? delta < 0 : delta > 0,
    });
  }
  out.push(
    ...keyedDiffs(
      sb.elementDamagePct,
      sa.elementDamagePct,
      (k) => `${capitalize(k)} damage`,
    ),
    ...keyedDiffs(
      sb.classDamagePct,
      sa.classDamagePct,
      (k) => `${capitalize(k)} damage`,
    ),
    ...keyedDiffs(
      sb.spellDamagePct,
      sa.spellDamagePct,
      (k) => `${spellLabel(k)} damage`,
    ),
    // A positive cooldown roll is 9% shorter: it reads −9% and a drop helps.
    ...keyedDiffs(
      sb.spellCooldownPct,
      sa.spellCooldownPct,
      (k) => `${spellLabel(k)} cooldown`,
      true,
    ),
    ...keyedDiffs(
      sb.spellSchoolCooldownPct,
      sa.spellSchoolCooldownPct,
      (k) =>
        `${SPELL_POOL_SCHOOL_LABEL[k as keyof typeof SPELL_POOL_SCHOOL_LABEL]} cooldown`,
      true,
    ),
    ...splitDiffs(sb.splits, sa.splits),
  );
  return out;
}

/** Diff for equipping `uid` (owned) into its target slot. */
export function equipDiff(
  catalog: GearCatalog,
  gear: SaveGear,
  uid: number,
  relicUnlocked = false,
): StatDiff[] {
  return diffGear(
    catalog,
    gear,
    equipItem(catalog, gear, uid, undefined, relicUnlocked),
  );
}

/** Lines appended to the night-end summary for gear drops. */
export function nightDropLines(
  catalog: GearCatalog,
  drops: readonly ItemDraft[],
  soldGold: number,
  maxShown = 4,
): string[] {
  if (drops.length === 0) return [];
  const names = drops
    .map((d) => resolveItem(catalog, { ...d, uid: 0 }))
    .filter((r): r is ResolvedItem => r !== null)
    .map((r) => `• ${r.name} (${r.rarity.label})`);
  const lines = ["Loot found:", ...names.slice(0, maxShown)];
  if (names.length > maxShown)
    lines.push(`…and ${names.length - maxShown} more`);
  if (soldGold > 0) lines.push(`Bag full — extra loot sold for ${soldGold}g`);
  return lines;
}
