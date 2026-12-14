import { damageClass } from "../../combat/rules/damageTypes";
import {
  isPhysicalSpell,
  spellHitMult,
  type SpellHitPercents,
} from "../../combat/rules/spellDamageMath";
import { spellPoolSchool } from "../../content/spellPoolSchools";
import type { SpellDefinition } from "../../content/spells";
import { getGearCatalog } from "../../gear/gearCatalog";
import { modifierLabel } from "../../gear/gearText";
import type { GearCatalog, SaveGear, StatModifier } from "../../gear/gearTypes";
import { gearStatsFor, resolveItem } from "../../gear/itemStats";
import {
  talentAbilities,
  type TalentAbilities,
} from "../../talents/talentAbilities";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { talentEffectAt } from "../../talents/talentEffects";
import { findTalent } from "../../talents/talentRanks";
import { modifierLine } from "../../talents/talentText";
import type { SaveTalents, TalentCatalog } from "../../talents/talentTypes";

/** One stat row: authored number, the gear and talent steps, and the sum. */
export type SpellCardRow = {
  label: string;
  base: string;
  gear: string;
  talents: string;
  total: string;
};

/** One name-plus-bonus contributor line (`Axe` → "+10% Frost damage"). */
export type SpellCardContributor = { name: string; text: string };

/** One side of the build box: the sources and what they add up to. */
export type SpellCardColumn = {
  title: string;
  /** "Spell power +10% · Fire +5% · Cooldown −8%", or "" with no sources. */
  totals: string;
  rows: SpellCardContributor[];
};

export type SpellCardModel = {
  rows: SpellCardRow[];
  gear: SpellCardColumn;
  talents: SpellCardColumn;
  /** One-sentence reading of the totals, like the mockup's description. */
  description: string;
  /** Short facts under the table: cast, radius, knockback, target mode. */
  tags: string[];
  /** True when no equipped item or learned rank touches the spell. */
  untouched: boolean;
  /** Live talent bonuses the card cannot price (stacks and buffs). */
  liveBonuses: string[];
};

export type SpellCardContext = {
  gear: SaveGear;
  talents: SaveTalents;
  gearCatalog?: GearCatalog;
  talentCatalog?: TalentCatalog;
};

/** Percentages both the damage and the cooldown formulas read. */
type SpellPercents = {
  spellPower: number;
  blast: number;
  physical: number;
  classPhysical: number;
  dot: number;
  cooldown: number;
  spell: Readonly<Record<string, number>>;
  element: Readonly<Record<string, number>>;
  spellCooldown: Readonly<Record<string, number>>;
  schoolCooldown: Readonly<Record<string, number>>;
};

function percentsFrom(stats: ReturnType<typeof gearStatsFor>): SpellPercents {
  return {
    spellPower: stats.flat.spellPowerPct,
    blast: stats.flat.blastDamagePct,
    physical: stats.flat.damagePct,
    classPhysical: stats.classDamagePct.physical ?? 0,
    dot: stats.flat.dotDamagePct,
    cooldown: stats.flat.cooldownPct,
    spell: stats.spellDamagePct,
    element: stats.elementDamagePct,
    spellCooldown: stats.spellCooldownPct,
    schoolCooldown: stats.spellSchoolCooldownPct,
  };
}

/**
 * Damage multiplier the defense scene applies to one cast, from a percent set:
 * spell power × per-spell × blast × element (general physical for physical).
 */
function damageMultiplier(spell: SpellDefinition, p: SpellPercents): number {
  return spellHitMult(spell, hitPercents(spell, p));
}

function hitPercents(
  spell: SpellDefinition,
  p: SpellPercents,
): SpellHitPercents {
  return {
    spellPower: p.spellPower,
    classPhysical: p.classPhysical,
    spell: p.spell[spell.id] ?? 0,
    blast: p.blast,
    element: spell.damageType ? (p.element[spell.damageType] ?? 0) : 0,
    physical: p.physical,
  };
}

function cooldownPercents(spell: SpellDefinition, p: SpellPercents): number {
  const school = spellPoolSchool(spell);
  return (
    (p.spellCooldown[spell.id] ?? 0) +
    (p.schoolCooldown[school] ?? 0) +
    p.cooldown
  );
}

/** Same fallback as the gear runtime, so the card cannot show a shorter cast. */
function cooldownCapPct(catalog: GearCatalog): number {
  return catalog.statCaps.spellCooldownPct ?? 99;
}

/**
 * The authored number plus its gear step and talent step. Gear comes first and
 * talents ride on top, so `base + gear + talents === total` exactly: both
 * sources land in the same per-stat sums in combat, so this is one multiplier
 * split into two steps rather than two multipliers added together.
 */
type Split = { base: number; gear: number; talents: number; total: number };

function multiplicationSplit(
  base: number,
  gearMult: number,
  totalMult: number,
): Split {
  const total = base * totalMult;
  return {
    base,
    gear: base * gearMult - base,
    talents: total - base * gearMult,
    total,
  };
}

/**
 * What the selected slot's spell does before and after the gear and talents the
 * save carries. Every number runs the same stat math combat uses (`gearStatsFor`
 * with and without the talent bonus), so the card cannot drift from a fight.
 */
export function spellCardModel(
  spell: SpellDefinition,
  ctx: SpellCardContext,
): SpellCardModel {
  const gearCatalog = ctx.gearCatalog ?? getGearCatalog();
  const talentCatalog = ctx.talentCatalog ?? getTalentCatalog();
  const talentBonus = talentBonusFor(talentCatalog, ctx.talents);
  const liveBonuses = liveBonusNotes(
    spell,
    talentAbilities(talentCatalog, ctx.talents),
  );
  const gearPercents = percentsFrom(
    gearStatsFor(gearCatalog, ctx.gear, { modifiers: [], procs: [] }),
  );
  const totalPercents = percentsFrom(
    gearStatsFor(gearCatalog, ctx.gear, talentBonus),
  );
  // Talents alone: subtract the gear step back out of the combined sums.
  const talentsOnly = subtractPercents(totalPercents, gearPercents);

  const gear: SpellCardColumn = {
    title: "Gear",
    totals: totalsLine(gearPercents, spell, gearCatalog),
    rows: gearContributors(spell, ctx.gear, gearCatalog),
  };
  const talents: SpellCardColumn = {
    title: "Talents",
    totals: totalsLine(talentsOnly, spell, gearCatalog),
    rows: talentContributors(spell, ctx.talents, talentCatalog),
  };
  const rows = statRows(spell, gearPercents, totalPercents, gearCatalog);

  return {
    rows,
    gear,
    talents,
    description: describeSpell(spell, rows),
    tags: tagLabels(spell),
    untouched:
      gear.rows.length === 0 &&
      talents.rows.length === 0 &&
      liveBonuses.length === 0,
    liveBonuses,
  };
}

/** Live talent bonuses the card cannot price: they depend on stacks or a buff. */
function liveBonusNotes(
  spell: SpellDefinition,
  abilities: TalentAbilities,
): string[] {
  const damaging = (spell.baseDamage ?? 0) > 0 || (spell.burstDamage ?? 0) > 0;
  if (!damaging) return [];
  const out: string[] = [];
  if (abilities.stillness) {
    out.push("Static Charge: spell damage rises while you stand still.");
  }
  if (abilities.deathlessShadowform) {
    out.push("Deathless: spell damage rises while Shadowform is up.");
  }
  return out;
}

/** Every stat the card shows, in the mockup's order. */
function statRows(
  spell: SpellDefinition,
  gear: SpellPercents,
  total: SpellPercents,
  catalog: GearCatalog,
): SpellCardRow[] {
  const rows: SpellCardRow[] = [];
  const damageSplit = (base: number) =>
    multiplicationSplit(
      base,
      damageMultiplier(spell, gear),
      damageMultiplier(spell, total),
    );
  const addDamage = (label: string, base: number | undefined) => {
    if (!base || base <= 0) return;
    rows.push(row(label, damageSplit(base), ""));
  };

  addDamage("Damage per hit", spell.baseDamage);
  const heal = spell.healAmount ?? 0;
  if (heal > 0) {
    // Channeled heals take the raw amount: spell power does not touch heals.
    rows.push(
      row("Healing", { base: heal, gear: 0, talents: 0, total: heal }, ""),
    );
  }
  const dot = dotTotal(spell);
  if (dot > 0) {
    // A burn bakes the cast multiplier and `dotDamagePct` (Kindling) when it is
    // applied; the element and class bonus still land at the sink, so the row
    // uses the same multiplier as a hit.
    const dotMult = (p: SpellPercents) =>
      damageMultiplier(spell, p) * (1 + p.dot / 100);
    rows.push(
      row(
        "Damage over time",
        multiplicationSplit(dot, dotMult(gear), dotMult(total)),
        "",
      ),
    );
  }
  addDamage("Burst damage", spell.burstDamage);
  const scale = spell.burstBlastDamageScale;
  if (typeof scale === "number") {
    const splash = (spell.burstDamage ?? 0) * scale;
    addDamage(`Splash burst (${formatAmount(scale * 100)}%)`, splash);
  }
  if (spell.cooldownMs > 0) {
    const cap = cooldownCapPct(catalog);
    const coolMult = (p: SpellPercents) =>
      1 - Math.min(cap, cooldownPercents(spell, p)) / 100;
    rows.push(
      row(
        "Cooldown",
        multiplicationSplit(
          spell.cooldownMs / 1000,
          coolMult(gear),
          coolMult(total),
        ),
        "s",
      ),
    );
  }
  return rows;
}

function subtractPercents(
  total: SpellPercents,
  gear: SpellPercents,
): SpellPercents {
  const sub = (
    x: Readonly<Record<string, number>>,
    y: Readonly<Record<string, number>>,
  ) =>
    Object.fromEntries(
      Object.entries(x).map(([key, value]) => [key, value - (y[key] ?? 0)]),
    );
  return {
    spellPower: total.spellPower - gear.spellPower,
    blast: total.blast - gear.blast,
    physical: total.physical - gear.physical,
    classPhysical: total.classPhysical - gear.classPhysical,
    dot: total.dot - gear.dot,
    cooldown: total.cooldown - gear.cooldown,
    spell: sub(total.spell, gear.spell),
    element: sub(total.element, gear.element),
    spellCooldown: sub(total.spellCooldown, gear.spellCooldown),
    schoolCooldown: sub(total.schoolCooldown, gear.schoolCooldown),
  };
}

/** Aggregate of a contributor column, limited to the stats this card shows. */
function totalsLine(
  p: SpellPercents,
  spell: SpellDefinition,
  catalog: GearCatalog,
): string {
  return [
    ...damageTotals(p, spell),
    ...dotTotals(p, spell),
    ...cooldownTotals(p, spell, catalog),
  ].join(" · ");
}

function damageTotals(p: SpellPercents, spell: SpellDefinition): string[] {
  const damaging = (spell.baseDamage ?? 0) > 0 || (spell.burstDamage ?? 0) > 0;
  if (!damaging) return [];
  const out: string[] = [];
  const push = (value: number, label: string) => {
    if (value) out.push(`${label} ${signed(value, 0)}%`);
  };
  if (isPhysicalSpell(spell)) push(p.classPhysical, "Physical damage");
  else push(p.spellPower, "Spell power");
  if (spell.mechanicType === "blast") push(p.blast, "Blast");
  const type = spell.damageType;
  if (type) push(p.element[type] ?? 0, capitalize(type));
  if (type && damageClass(type) === "physical") push(p.physical, "Damage");
  push(p.spell[spell.id] ?? 0, spell.name);
  return out;
}

function dotTotals(p: SpellPercents, spell: SpellDefinition): string[] {
  if (dotTotal(spell) <= 0 || !p.dot) return [];
  return [`Damage over time ${signed(p.dot, 0)}%`];
}

function cooldownTotals(
  p: SpellPercents,
  spell: SpellDefinition,
  catalog: GearCatalog,
): string[] {
  if (spell.cooldownMs <= 0) return [];
  const pct = Math.min(cooldownCapPct(catalog), cooldownPercents(spell, p));
  return pct ? [`Cooldown −${formatAmount(pct)}%`] : [];
}

function dotTotal(spell: SpellDefinition): number {
  const dps = spell.onHit?.dotDps ?? 0;
  const ms = spell.onHit?.dotMs ?? 0;
  return dps > 0 && ms > 0 ? (dps * ms) / 1000 : 0;
}

function talentBonusFor(catalog: TalentCatalog, talents: SaveTalents) {
  let modifiers: StatModifier[] = [];
  for (const [id, rank] of Object.entries(talents.ranks)) {
    const found = findTalent(catalog, id);
    if (!found || rank <= 0) continue;
    modifiers = modifiers.concat(talentEffectAt(found.node, rank).modifiers);
  }
  return { modifiers, procs: [] };
}

/** Equipped items whose modifiers change one of this spell's numbers. */
function gearContributors(
  spell: SpellDefinition,
  gear: SaveGear,
  catalog: GearCatalog,
): SpellCardContributor[] {
  const out: SpellCardContributor[] = [];
  for (const uid of Object.values(gear.equipped)) {
    if (uid === undefined) continue;
    // `equipped` maps slot → item uid, not an index into `items`.
    const item = gear.items.find((i) => i.uid === uid);
    if (!item) continue;
    const resolved = resolveItem(catalog, item);
    if (!resolved) continue;
    const lines = resolved.modifiers
      .filter((m) => modifierAppliesTo(m, spell))
      .map(modifierLabel);
    if (lines.length === 0) continue;
    out.push({ name: resolved.name, text: lines.join(" · ") });
  }
  return out;
}

/** Learned talent ranks whose modifiers change one of this spell's numbers. */
function talentContributors(
  spell: SpellDefinition,
  talents: SaveTalents,
  catalog: TalentCatalog,
): SpellCardContributor[] {
  const out: SpellCardContributor[] = [];
  for (const [id, rank] of Object.entries(talents.ranks)) {
    if (rank <= 0) continue;
    const found = findTalent(catalog, id);
    if (!found) continue;
    const lines = talentEffectAt(found.node, rank)
      .modifiers.filter((m) => modifierAppliesTo(m, spell))
      .map((m) => modifierLine(m));
    if (lines.length === 0) continue;
    out.push({ name: found.node.name, text: lines.join(" · ") });
  }
  return out;
}

/** Only the stats this card actually shows: cast damage, DoT and cooldown. */
function modifierAppliesTo(m: StatModifier, spell: SpellDefinition): boolean {
  const damaging = (spell.baseDamage ?? 0) > 0 || (spell.burstDamage ?? 0) > 0;
  switch (m.stat) {
    case "spellPowerPct":
      return damaging && !isPhysicalSpell(spell);
    case "classDamagePct":
      return damaging && isPhysicalSpell(spell) && m.class === "physical";
    case "blastDamagePct":
      return damaging && spell.mechanicType === "blast";
    case "elementDamagePct":
      return damaging && m.element === spell.damageType;
    case "spellDamagePct":
      return damaging && m.spell === spell.id;
    case "damagePct":
      return damaging && isPhysicalSpell(spell);
    case "dotDamagePct":
      return dotTotal(spell) > 0;
    case "cooldownPct":
      return spell.cooldownMs > 0;
    case "spellCooldownPct":
      return (
        spell.cooldownMs > 0 &&
        ("school" in m
          ? m.school === spellPoolSchool(spell)
          : m.spell === spell.id)
      );
    default:
      return false;
  }
}

function row(label: string, split: Split, unit: string): SpellCardRow {
  return {
    label,
    base: `${formatAmount(split.base)}${unit}`,
    gear: delta(split.gear, unit),
    talents: delta(split.talents, unit),
    total: `${formatAmount(split.total)}${unit}`,
  };
}

function delta(v: number, unit: string): string {
  const rounded = Math.round(v * 10) / 10;
  if (rounded === 0) return "—";
  return `${rounded > 0 ? "+" : "−"}${formatAmount(Math.abs(v))}${unit}`;
}

function formatAmount(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function signed(v: number, digits: number): string {
  const rounded = Number(v.toFixed(digits));
  /* v8 ignore next -- both callers skip a zero value before calling */
  if (rounded === 0) return "—";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}`;
}

export function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "Deals 62 fire damage in a 1.6 radius." — the mockup's detail sentence. */
function describeSpell(spell: SpellDefinition, rows: SpellCardRow[]): string {
  const type = spell.damageType ?? "physical";
  const damage = rows.find((r) => r.label === "Damage per hit")?.total;
  const heal = spell.healAmount ?? 0;
  const out: string[] = [];

  if (damage) out.push(`Deals ${damage} ${type} damage${scopeText(spell)}.`);
  else if (heal > 0) out.push(`Heals ${formatAmount(heal)}.`);

  const extras = effectPhrases(spell, type);
  if (extras.length) out.push(`${capitalize(extras.join(", "))}.`);
  if (spell.mechanicType === "blink") {
    out.push(`Blinks ${formatAmount(spell.blinkDistanceWu ?? 0)} paces.`);
  }
  return out.join(" ") || "Utility spell.";
}

/** " in a 45° cone" and friends, straight off the spell's shape fields. */
function scopeText(spell: SpellDefinition): string {
  const cone =
    spell.mechanicType === "cone" || spell.mechanicType === "channeled_cone";
  switch (spell.mechanicType) {
    case "blast":
      return ` in a ${formatAmount(spell.blastRadiusWu ?? 0)} radius`;
    case "channeled":
    case "channeled_cone":
      return cone
        ? ` in a ${formatAmount(spell.coneArcDeg ?? 0)}° cone, each tick`
        : " each tick";
    default:
      return cone ? ` in a ${formatAmount(spell.coneArcDeg ?? 0)}° cone` : "";
  }
}

function effectPhrases(spell: SpellDefinition, type: string): string[] {
  const out: string[] = [];
  const dot = dotTotal(spell);
  if (dot > 0) {
    const verb =
      { fire: "burns", frost: "chills", lightning: "arcs", water: "soaks" }[
        type
      ] ?? "bleeds";
    /* v8 ignore next -- `dotTotal` needs a positive `dotMs` to reach here */
    const seconds = ((spell.onHit?.dotMs ?? 0) / 1000).toFixed(1);
    out.push(`${verb} ${formatAmount(dot)} over ${seconds}s`);
  }
  if (spell.onHit?.slowPct) {
    out.push(`slows ${Math.round(spell.onHit.slowPct * 100)}%`);
  }
  /* v8 ignore next -- `span` is only called with a truthy root or stun time */
  const span = (ms: number | undefined) => `${((ms ?? 0) / 1000).toFixed(1)}s`;
  if (spell.onHit?.rootMs) out.push(`roots for ${span(spell.onHit.rootMs)}`);
  if (spell.onHit?.stunMs) out.push(`stuns for ${span(spell.onHit.stunMs)}`);
  if (spell.chainLightningHops) {
    out.push(`chains ${spell.chainLightningHops} more times`);
  }
  return out;
}

/** Short facts under the table, like the mockup's tag row. */
function tagLabels(spell: SpellDefinition): string[] {
  const tags: string[] = [];
  const add = (label: string, value: number | undefined, unit = "") => {
    if (!value) return;
    tags.push(`${label} ${formatAmount(value)}${unit}`);
  };
  add("cast", (spell.castMs ?? 0) / 1000, "s");
  add("channel", (spell.channelMs ?? 0) / 1000, "s");
  add("tick", (spell.channelTickMs ?? 0) / 1000, "s");
  add("linger", (spell.lingerMs ?? 0) / 1000, "s");
  add("radius", spell.blastRadiusWu);
  add("arc", spell.coneArcDeg, "°");
  add("reach", spell.swingRangeWu);
  add("range", spell.projectileMaxTravelWu ?? spell.groundTargetMaxRangeWu);
  add("knockback", spell.knockbackWu ?? spell.blastKnockbackWu);
  if (spell.requireEnemyTarget) tags.push("needs a target");
  if (spell.targetMode === "ground") tags.push("ground target");
  if (spell.centerOnCaster) tags.push("on the caster");
  return tags;
}
