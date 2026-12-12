import type Phaser from "phaser";
import { damageClass } from "../../combat/rules/damageTypes";
import {
  isPhysicalSpell,
  spellHitMult,
  type SpellHitPercents,
} from "../../combat/rules/spellDamageMath";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import {
  SPELL_POOL_SCHOOL_LABEL,
  spellPoolSchool,
} from "../../content/spellPoolSchools";
import type { SpellDefinition } from "../../content/spells";
import { spellIconTextureKey } from "../../content/assets";
import { PARCHMENT_TEXTURE } from "../../content/parchment";
import type { GearCatalog, SaveGear, StatModifier } from "../../gear/gearTypes";
import { getGearCatalog } from "../../gear/gearCatalog";
import { modifierLabel } from "../../gear/gearText";
import { gearStatsFor, resolveItem } from "../../gear/itemStats";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { talentEffectAt } from "../../talents/talentEffects";
import {
  talentAbilities,
  type TalentAbilities,
} from "../../talents/talentAbilities";
import { findTalent } from "../../talents/talentRanks";
import { modifierLine } from "../../talents/talentText";
import type { SaveTalents, TalentCatalog } from "../../talents/talentTypes";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  PARCHMENT,
  PARCHMENT_CSS,
  addPaperBox,
  addPaperRule,
} from "./spellBarParchment";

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

/** Card chrome in the panel's 844-tall design units. */
const SPELL_CARD_LAYOUT = {
  /** Clears the page sheet's desk strip and torn edge, like the chips. */
  sideMargin: 15,
  padX: 9,
  padY: 10,
  iconSize: 28,
  nameFont: 12,
  pillFont: 6,
  pillHeight: 11,
  clearWidth: 52,
  clearHeight: 19,
  gap: 5,
  /** Card bottom to the gear | talents box. */
  buildGap: 9,
  descFont: 8.5,
  headerFont: 6,
  cellFont: 8.5,
  rowStep: 12,
  tagsFont: 6.5,
  buildPadX: 8,
  buildPadY: 7,
  columnTitleFont: 6,
  columnTotalFont: 7,
  contributorFont: 7.5,
} as const;

/** Right edges of the five table columns, as a fraction of the table width. */
const COLUMN_EDGE = {
  base: 0.42,
  gear: 0.59,
  talents: 0.76,
  total: 1,
} as const;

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
  if (rounded === 0) return "—";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}`;
}

function capitalize(word: string): string {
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
    const seconds = ((spell.onHit?.dotMs ?? 0) / 1000).toFixed(1);
    out.push(`${verb} ${formatAmount(dot)} over ${seconds}s`);
  }
  if (spell.onHit?.slowPct) {
    out.push(`slows ${Math.round(spell.onHit.slowPct * 100)}%`);
  }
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

export type SpellCardRender = {
  spell: SpellDefinition | null;
  autoCast: boolean;
  model: SpellCardModel | null;
  onClear(): void;
};

/** Shared drawing helper for the card's parts. */
type CardLabel = (
  x: number,
  y: number,
  text: string,
  size: number,
  color: string,
  originX: number,
  wrapWidth?: number,
) => Phaser.GameObjects.Text;

type CardDraw = {
  scene: Phaser.Scene;
  layer: Phaser.GameObjects.Container;
  left: number;
  width: number;
  contentLeft: number;
  contentRight: number;
  tableW: number;
  label: CardLabel;
};

function cardDraw(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  left: number,
  width: number,
): CardDraw {
  const padX = scaleUiX(SPELL_CARD_LAYOUT.padX);
  /** Keep a right-aligned cell off the paper border, which eats its edge. */
  const edgeInset = scaleUiX(6);
  const label: CardLabel = (x, y, text, size, color, originX, wrapWidth) =>
    scene.add
      .text(
        x,
        y,
        text,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(size)}px`,
          color,
          ...(wrapWidth
            ? { wordWrap: { width: wrapWidth }, lineSpacing: 1 }
            : {}),
        }),
      )
      .setOrigin(originX, 0);
  return {
    scene,
    layer,
    left,
    width,
    contentLeft: left + padX,
    contentRight: left + width - padX - edgeInset,
    tableW: width - padX * 2 - edgeInset,
    label,
  };
}

/**
 * Draws the selected slot's card (and the gear | talents box under it) into
 * `layer` at `top`, and returns how tall the two boxes are. `maxHeight` is the
 * band the panel reserves and nothing draws past it: stat and source rows that
 * do not fit are counted into a "+N more" line, so a rich card cannot push the
 * pool down. Rebuilds are `removeAll(true)`, like the page tabs: every object
 * here is disposable.
 */
export function renderSpellCard(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  top: number,
  card: SpellCardRender,
  maxHeight: number = Number.POSITIVE_INFINITY,
): number {
  layer.removeAll(true);
  if (!card.spell || !card.model) {
    return renderEmptyCard(scene, layer, top, maxHeight);
  }
  const layout = SPELL_CARD_LAYOUT;
  const width = GAME.width - scaleUiX(layout.sideMargin) * 2;
  const left = GAME.width / 2 - width / 2;
  const draw = cardDraw(scene, layer, left, width);

  /** Nothing may draw past this, however the description wraps. */
  const cardBottom = top + maxHeight;

  let y = renderCardHead(draw, top, card, card.spell);
  const desc = draw.label(
    draw.contentLeft,
    y,
    card.model.description,
    layout.descFont,
    PARCHMENT_CSS.ink2,
    0,
    draw.tableW,
  );
  layer.add(desc);
  y += desc.height + scaleUiY(layout.gap);

  const table = renderStatTable(draw, y, card.model.rows, cardBottom);
  y =
    table.dropped > 0
      ? renderMoreLine(draw, table.y, table.dropped, cardBottom)
      : renderTagRow(draw, table.y, card.model.tags, cardBottom);
  y = renderLiveNotes(draw, y, card.model.liveBonuses, cardBottom);
  // Slack under the last line: a text box is tighter than its ink, and the
  // paper border eats a few pixels at the edge. The paper is clamped to the
  // band too, so a card that outgrows it ends on the band's edge rather than
  // drawing over the chips below.
  const cardHeight = Math.min(
    y + scaleUiY(layout.padY) + scaleUiY(12) - top,
    maxHeight,
  );
  addBehind(
    layer,
    // The spell details sit on the lighter sheet, like the bar plate above.
    addPaperBox(
      scene,
      left,
      top,
      width,
      cardHeight,
      PARCHMENT_TEXTURE.paperLight,
      {
        variant: "light",
        offsetX: 23,
        offsetY: 7,
      },
    ),
  );

  if (card.model.untouched) {
    const noteY = top + cardHeight + scaleUiY(4);
    const note = draw.label(
      draw.contentLeft,
      noteY,
      "No gear or talent bonuses touch this spell.",
      layout.tagsFont,
      PARCHMENT_CSS.ink3,
      0,
      draw.tableW,
    );
    if (noteY + note.height > cardBottom) {
      note.destroy();
      return cardHeight;
    }
    layer.add(note);
    return noteY + note.height - top;
  }

  // The build box gets whatever the band leaves under the card, and trims its
  // own source rows to that; no room at all drops the box whole.
  const buildGap = Math.min(scaleUiY(layout.buildGap), maxHeight - cardHeight);
  const buildHeight = renderBuildBox(
    draw,
    top + cardHeight + buildGap,
    card.model,
    maxHeight - cardHeight - buildGap,
  );
  return cardHeight + buildGap + buildHeight;
}

/** Icon, name, school/mechanic pills and the Clear button; returns the next y. */
function renderCardHead(
  draw: CardDraw,
  top: number,
  card: SpellCardRender,
  spell: SpellDefinition,
): number {
  const { scene, layer, label } = draw;
  const layout = SPELL_CARD_LAYOUT;
  let y = top + scaleUiY(layout.padY);
  const iconSize = scaleUiX(layout.iconSize);
  layer.add(
    addPaperBox(
      scene,
      draw.contentLeft,
      y,
      iconSize,
      iconSize,
      PARCHMENT_TEXTURE.slotSelected,
      { offsetX: 31, offsetY: 19 },
    ),
  );
  const iconKey = spellIconTextureKey(spell.id);
  if (scene.textures?.exists?.(iconKey)) {
    layer.add(
      scene.add
        .image(draw.contentLeft + iconSize / 2, y + iconSize / 2, iconKey)
        .setDisplaySize(iconSize - scaleUiX(4), iconSize - scaleUiX(4)),
    );
  }

  const titleX = draw.contentLeft + iconSize + scaleUiX(layout.gap) * 2;
  const nameText = label(
    titleX,
    y - scaleUiY(1),
    spell.name,
    layout.nameFont,
    PARCHMENT_CSS.ink,
    0,
    draw.contentRight - titleX - scaleUiX(layout.clearWidth) - scaleUiX(6),
  );
  layer.add(nameText);
  drawPills(
    scene,
    layer,
    card,
    spell,
    titleX,
    y + nameText.height + scaleUiY(3),
    layout.pillFont,
  );
  paperButton(
    scene,
    layer,
    {
      x: draw.contentRight - scaleUiX(layout.clearWidth),
      y,
      w: scaleUiX(layout.clearWidth),
      h: scaleUiY(layout.clearHeight),
    },
    {
      label: "Clear",
      fontSize: layout.pillFont * 1.5,
      name: "spell-card-clear",
      onPress: card.onClear,
    },
  );

  y +=
    Math.max(iconSize, nameText.height + scaleUiY(layout.pillHeight + 5)) +
    scaleUiY(layout.gap);
  return y;
}

/**
 * STAT | BASE | GEAR | TALENTS | TOTAL and one row per stat. Rows that would
 * cross `bottom` are counted into `dropped` and left for the caller's "+N more".
 */
function renderStatTable(
  draw: CardDraw,
  top: number,
  rows: readonly SpellCardRow[],
  bottom: number = Number.POSITIVE_INFINITY,
): { y: number; dropped: number } {
  const { scene, layer, label, contentLeft, contentRight, tableW } = draw;
  const layout = SPELL_CARD_LAYOUT;
  const colX = {
    base: contentLeft + tableW * COLUMN_EDGE.base,
    gear: contentLeft + tableW * COLUMN_EDGE.gear,
    talents: contentLeft + tableW * COLUMN_EDGE.talents,
    total: contentRight,
  };
  let y = top;
  layer.add([
    label(contentLeft, y, "STAT", layout.headerFont, PARCHMENT_CSS.ink3, 0),
    label(colX.base, y, "BASE", layout.headerFont, PARCHMENT_CSS.ink3, 1),
    label(colX.gear, y, "GEAR", layout.headerFont, PARCHMENT_CSS.frost, 1),
    label(
      colX.talents,
      y,
      "TALENTS",
      layout.headerFont,
      PARCHMENT_CSS.arcane,
      1,
    ),
    label(colX.total, y, "TOTAL", layout.headerFont, PARCHMENT_CSS.gold, 1),
  ]);
  y += scaleUiY(layout.rowStep);
  layer.add(addPaperRule(scene, contentLeft, y, tableW, 0.5));
  y += scaleUiY(2);

  let dropped = 0;
  for (const statRow of rows) {
    if (y + scaleUiY(layout.rowStep) > bottom) {
      dropped++;
      continue;
    }
    layer.add([
      label(
        contentLeft,
        y,
        statRow.label,
        layout.cellFont,
        PARCHMENT_CSS.ink2,
        0,
      ),
      label(colX.base, y, statRow.base, layout.cellFont, PARCHMENT_CSS.ink, 1),
      label(
        colX.gear,
        y,
        statRow.gear,
        layout.cellFont,
        stepColor(statRow.gear, PARCHMENT_CSS.frost),
        1,
      ),
      label(
        colX.talents,
        y,
        statRow.talents,
        layout.cellFont,
        stepColor(statRow.talents, PARCHMENT_CSS.arcane),
        1,
      ),
      label(
        colX.total,
        y,
        statRow.total,
        layout.cellFont,
        PARCHMENT_CSS.wax,
        1,
      ),
    ]);
    y += scaleUiY(layout.rowStep);
    layer.add(addPaperRule(scene, contentLeft, y - scaleUiY(2), tableW, 0.18));
  }
  return { y, dropped };
}

function stepColor(value: string, color: string): string {
  return value === "—" ? PARCHMENT_CSS.dash : color;
}

/** One wrapped line of short facts; returns the next y, or skips if it overflows. */
function renderTagRow(
  draw: CardDraw,
  top: number,
  tags: readonly string[],
  bottom: number = Number.POSITIVE_INFINITY,
): number {
  const layout = SPELL_CARD_LAYOUT;
  if (tags.length === 0) return top + scaleUiY(2);
  const text = draw.label(
    draw.contentLeft,
    top + scaleUiY(4),
    tags.join("  ·  "),
    layout.tagsFont,
    PARCHMENT_CSS.ink3,
    0,
    draw.tableW,
  );
  if (top + scaleUiY(4) + text.height > bottom) {
    text.destroy();
    return top + scaleUiY(2);
  }
  draw.layer.add(text);
  return top + text.height + scaleUiY(6);
}

/** Muted note for live bonuses the card cannot price; skipped if it overflows. */
function renderLiveNotes(
  draw: CardDraw,
  top: number,
  notes: readonly string[],
  bottom: number = Number.POSITIVE_INFINITY,
): number {
  if (notes.length === 0) return top;
  const text = draw.label(
    draw.contentLeft,
    top + scaleUiY(2),
    notes.join(" "),
    SPELL_CARD_LAYOUT.tagsFont,
    PARCHMENT_CSS.ink3,
    0,
    draw.tableW,
  );
  if (top + scaleUiY(2) + text.height > bottom) {
    text.destroy();
    return top;
  }
  draw.layer.add(text);
  return top + text.height + scaleUiY(4);
}

/**
 * Muted "+N more" for rows that did not fit the band. Skipped when even that
 * line would cross `bottom`, so the count never draws over the chips.
 */
function renderMoreLine(
  draw: CardDraw,
  top: number,
  count: number,
  bottom: number,
): number {
  const more = draw.label(
    draw.contentLeft,
    top,
    `+${count} more`,
    SPELL_CARD_LAYOUT.contributorFont,
    PARCHMENT_CSS.ink3,
    0,
  );
  if (top + more.height > bottom) {
    more.destroy();
    return top;
  }
  draw.layer.add(more);
  return top + more.height;
}

/**
 * Gear | talents box: per-column totals and every contributing source. Rows
 * past `room` are dropped and counted into a "+N more" line, so the box stays
 * inside the card's reserved band; no room for a heading drops it whole.
 */
function renderBuildBox(
  draw: CardDraw,
  top: number,
  model: SpellCardModel,
  room: number = Number.POSITIVE_INFINITY,
): number {
  const { scene, layer, label } = draw;
  const layout = SPELL_CARD_LAYOUT;
  const columns = [model.gear, model.talents].filter(
    (column) => column.rows.length > 0,
  );
  const padY = scaleUiY(layout.buildPadY);
  const columnGap = scaleUiX(6);
  const columnW =
    (draw.tableW - columnGap * (columns.length - 1)) / columns.length;
  /** Last y a source row may reach, keeping the box's own bottom pad. */
  const rowLimit = top + room - padY - scaleUiY(8);
  // No room even for a column heading: drop the box whole rather than draw
  // half a heading at the card's cut edge.
  if (top + padY + scaleUiY(9) > rowLimit) return 0;
  let bottom = top + padY;
  let dropped = 0;
  columns.forEach((column, index) => {
    const x = draw.contentLeft + index * (columnW + columnGap);
    const accent = index === 0 ? PARCHMENT.frost : PARCHMENT.arcane;
    let cy = top + padY;
    layer.add(
      label(
        x,
        cy,
        column.title.toUpperCase(),
        layout.columnTitleFont,
        PARCHMENT_CSS.ink3,
        0,
      ),
    );
    cy += scaleUiY(9);
    if (column.totals) {
      const totals = label(
        x,
        cy,
        column.totals,
        layout.columnTotalFont,
        index === 0 ? PARCHMENT_CSS.gold : PARCHMENT_CSS.arcane,
        0,
        columnW,
      );
      layer.add(totals);
      cy += totals.height + scaleUiY(2);
    }
    for (const contributor of column.rows) {
      const rowText = label(
        x + scaleUiX(7),
        cy,
        `${contributor.name} — ${contributor.text}`,
        layout.contributorFont,
        PARCHMENT_CSS.ink2,
        0,
        columnW - scaleUiX(7),
      );
      if (cy + rowText.height > rowLimit) {
        rowText.destroy();
        dropped++;
        continue;
      }
      layer.add(
        scene.add
          .circle(x + scaleUiX(2), cy + scaleUiY(3.5), scaleUiX(1.6), accent, 1)
          .setOrigin(0.5),
      );
      layer.add(rowText);
      cy += rowText.height + scaleUiY(2);
      layer.add(
        addPaperRule(scene, x, cy - scaleUiY(1), columnW - scaleUiX(2), 0.16),
      );
    }
    bottom = Math.max(bottom, cy);
  });

  if (dropped > 0) {
    const moreY = Math.min(bottom, rowLimit);
    const nextY = renderMoreLine(draw, moreY, dropped, top + room - padY);
    bottom = Math.max(bottom, nextY);
  }

  const height = Math.min(bottom + padY + scaleUiY(8) - top, room);
  addBehind(
    layer,
    addPaperBox(scene, draw.left, top, draw.width, height, undefined, {
      offsetX: 47,
      offsetY: 11,
    }),
  );
  return height;
}

/** Inserts paper parts at the back of the layer, backing under its art. */
function addBehind(
  layer: Phaser.GameObjects.Container,
  parts: Phaser.GameObjects.GameObject[],
): void {
  for (const part of [...parts].reverse()) layer.addAt(part, 0);
}

/**
 * Placeholder bars: the sheet keeps the card's silhouette while the slot is
 * empty, so dropping a spell into it swaps ink for ink instead of replacing a
 * caption with a layout. Nothing here is text or interactive.
 */
const SKELETON_TEXT_ALPHA = 0.3;
const SKELETON_CONTROL_ALPHA = 0.45;

/**
 * Empty slot: a grey skeleton of the card. It takes the whole reserved band
 * when it is given one (the stat table grows rows to fill it), so replacing it
 * with a spell's card cannot move the pool under it.
 */
function renderEmptyCard(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  top: number,
  maxHeight: number = Number.POSITIVE_INFINITY,
): number {
  const layout = SPELL_CARD_LAYOUT;
  const width = GAME.width - scaleUiX(layout.sideMargin) * 2;
  const left = GAME.width / 2 - width / 2;
  const padX = scaleUiX(layout.padX);
  const contentLeft = left + padX;
  const contentRight = left + width - padX - scaleUiX(6);
  const tableW = contentRight - contentLeft;
  const bottom = top + maxHeight;
  /** Bar height for a line of text at `font` design units. */
  const textBarH = (font: number): number => Math.max(2, scaleUiY(font + 1));
  /** One placeholder block, clipped so nothing crosses the band's edge. */
  const bar = (
    x: number,
    y: number,
    w: number,
    h: number,
    tone: number = PARCHMENT.paper3,
    alpha: number = SKELETON_TEXT_ALPHA,
  ): void => {
    const height = Math.min(h, bottom - y);
    if (w <= 0 || height <= 0) return;
    layer.add(
      scene.add.rectangle(x, y, w, height, tone, alpha).setOrigin(0, 0),
    );
  };

  // Head: icon, name, school/mechanic pills and the Clear button's outline.
  let y = top + scaleUiY(layout.padY);
  const iconSize = scaleUiX(layout.iconSize);
  bar(
    contentLeft,
    y,
    iconSize,
    iconSize,
    PARCHMENT.paper2,
    SKELETON_CONTROL_ALPHA,
  );
  const titleX = contentLeft + iconSize + scaleUiX(layout.gap) * 2;
  const clearX = contentRight - scaleUiX(layout.clearWidth);
  const titleW = Math.max(0, clearX - titleX - scaleUiX(6));
  const nameH = textBarH(layout.nameFont);
  bar(titleX, y, titleW * 0.58, nameH);
  const pillY = y + nameH + scaleUiY(3);
  const pillH = scaleUiY(layout.pillHeight * 0.5);
  bar(titleX, pillY, tableW * 0.13, pillH);
  bar(titleX + tableW * 0.15, pillY, tableW * 0.17, pillH);
  bar(
    clearX,
    y,
    scaleUiX(layout.clearWidth),
    scaleUiY(layout.clearHeight),
    PARCHMENT.paper2,
    SKELETON_CONTROL_ALPHA,
  );
  y += iconSize + scaleUiY(layout.gap);

  // Two description lines, the second short like wrapped prose.
  const descH = textBarH(layout.descFont);
  bar(contentLeft, y, tableW, descH);
  bar(contentLeft, y + descH + scaleUiY(3), tableW * 0.64, descH);
  y += descH * 2 + scaleUiY(3) + scaleUiY(layout.gap);

  // STAT | BASE | GEAR | TALENTS | TOTAL, then as many rows as fit.
  const colX = [
    contentLeft + tableW * COLUMN_EDGE.base,
    contentLeft + tableW * COLUMN_EDGE.gear,
    contentLeft + tableW * COLUMN_EDGE.talents,
    contentRight,
  ];
  const numW = tableW * 0.055;
  const headH = textBarH(layout.headerFont);
  bar(contentLeft, y, tableW * 0.16, headH);
  for (const x of colX) bar(x - numW, y, numW, headH);
  y += scaleUiY(layout.rowStep);
  layer.add(addPaperRule(scene, contentLeft, y, tableW, 0.5));
  y += scaleUiY(2);

  const tagsH = textBarH(layout.tagsFont);
  const rowStep = scaleUiY(layout.rowStep);
  const tail =
    scaleUiY(layout.gap) + tagsH + scaleUiY(layout.padY) + scaleUiY(12);
  const rows = Number.isFinite(maxHeight)
    ? Math.max(3, Math.min(6, Math.floor((bottom - y - tail) / rowStep)))
    : 4;
  const labelWidths = [0.24, 0.18, 0.27, 0.2];
  const cellH = textBarH(layout.cellFont);
  for (let row = 0; row < rows; row++) {
    const labelShare = labelWidths[row % labelWidths.length] ?? 0.24;
    bar(contentLeft, y, tableW * labelShare, cellH);
    for (const x of colX) bar(x - numW, y, numW, cellH);
    y += rowStep;
  }

  // Tag row under the table: cast, radius, knockback and friends.
  y += scaleUiY(layout.gap);
  let tagX = contentLeft;
  for (const share of [0.1, 0.14, 0.08]) {
    const tagW = tableW * share;
    bar(tagX, y, tagW, tagsH);
    tagX += tagW + scaleUiX(4);
  }

  const natural = Math.min(
    y + tagsH + scaleUiY(layout.padY + 12) - top,
    maxHeight,
  );
  const height = Number.isFinite(maxHeight) ? maxHeight : natural;
  addBehind(
    layer,
    addPaperBox(scene, left, top, width, height, PARCHMENT_TEXTURE.paperLight, {
      variant: "light",
      offsetX: 5,
      offsetY: 41,
    }),
  );
  return height;
}

/** School, mechanic and auto-cast beside the spell name. */
function drawPills(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  card: SpellCardRender,
  spell: SpellDefinition,
  x: number,
  y: number,
  font: number,
): void {
  const school = spellPoolSchool(spell);
  const pills: Array<{ text: string; color: string }> = [
    { text: SPELL_POOL_SCHOOL_LABEL[school], color: schoolColor(school) },
    { text: mechanicLabel(spell.mechanicType), color: PARCHMENT_CSS.ink2 },
  ];
  if (card.autoCast) {
    pills.push({ text: "Auto-cast", color: PARCHMENT_CSS.gold });
  }
  let px = x;
  for (const pill of pills) {
    const text = scene.add
      .text(
        px + scaleUiX(3.5),
        y,
        pill.text,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(font)}px`,
          color: pill.color,
        }),
      )
      .setOrigin(0, 0);
    const w = text.width + scaleUiX(7);
    const h = scaleUiY(8);
    layer.add([
      scene.add
        .rectangle(px, y - scaleUiY(0.5), w, h, PARCHMENT.paper2, 0.55)
        .setOrigin(0, 0)
        .setStrokeStyle(1, PARCHMENT.paper3),
      text,
    ]);
    px += w + scaleUiX(3);
  }
}

function schoolColor(school: string): string {
  switch (school) {
    case "fire":
      return PARCHMENT_CSS.fire;
    case "frost":
      return PARCHMENT_CSS.frost;
    case "lightning":
      return PARCHMENT_CSS.lightning;
    case "water":
      return PARCHMENT_CSS.water;
    case "shadow":
      return PARCHMENT_CSS.arcane;
    case "arcane":
      return PARCHMENT_CSS.arcane;
    case "heal":
      return PARCHMENT_CSS.positive;
    default:
      return PARCHMENT_CSS.physical;
  }
}

/** School chip on the spell card (pool school when authored, else damage family). */
export function spellCardSchoolLabel(spell: SpellDefinition): string {
  return SPELL_POOL_SCHOOL_LABEL[spellPoolSchool(spell)];
}

const MECHANIC_LABEL: Record<string, string> = {
  projectile: "Projectile",
  tracking_projectile: "Homing",
  projectile_aoe: "Lobbed blast",
  blast: "Blast",
  heal: "Heal",
  swing: "Melee arc",
  tracking_swing: "Melee arc",
  cone: "Cone",
  channeled_cone: "Channel · cone",
  channeled: "Channel",
  ice_wall: "Wall",
  totem: "Totem",
  buff: "Buff",
  instant_targeted: "Targeted",
  blink: "Movement",
};

export function mechanicLabel(mechanic: string): string {
  return (
    MECHANIC_LABEL[mechanic] ??
    mechanic
      .split("_")
      .map((word) => (word === "aoe" ? "AoE" : capitalize(word)))
      .join(" ")
  );
}

/** Parchment button: flat fill, rule border and an ink label. */
export function paperButton(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  box: { x: number; y: number; w: number; h: number },
  options: {
    label: string;
    fontSize: number;
    fill?: number;
    stroke?: number;
    color?: string;
    /** Object name, so tests and e2e can find the button again. */
    name?: string;
    onPress(): void;
  },
): Phaser.GameObjects.Rectangle {
  const bg = scene.add
    .rectangle(box.x, box.y, box.w, box.h, options.fill ?? PARCHMENT.paper2, 1)
    .setOrigin(0, 0)
    .setStrokeStyle(1, options.stroke ?? PARCHMENT.wax);
  if (options.name) bg.setName(options.name);
  const text = scene.add
    .text(
      box.x + box.w / 2,
      box.y + box.h / 2,
      options.label,
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(options.fontSize)}px`,
        color: options.color ?? PARCHMENT_CSS.ink,
      }),
    )
    .setOrigin(0.5);
  bg.setInteractive({ useHandCursor: true });
  bg.on("pointerdown", () => options.onPress());
  layer.add([bg, text]);
  return bg;
}
