import type Phaser from "phaser";
import { damageClass } from "../../combat/rules/damageTypes";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type { SpellDefinition } from "../../content/spells";
import { spellIconTextureKey } from "../../content/assets";
import { PARCHMENT_TEXTURE } from "../../content/parchment";
import type { GearCatalog, SaveGear, StatModifier } from "../../gear/gearTypes";
import { getGearCatalog } from "../../gear/gearCatalog";
import { modifierLabel } from "../../gear/gearText";
import { gearStatsFor, resolveItem } from "../../gear/itemStats";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { findTalent, talentEffectAt } from "../../talents/talentLogic";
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
};

export type SpellCardContext = {
  gear: SaveGear;
  talents: SaveTalents;
  gearCatalog?: GearCatalog;
  talentCatalog?: TalentCatalog;
};

/** Card chrome in the panel's 844-tall design units. */
export const SPELL_CARD_LAYOUT = {
  sideMargin: 8,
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
  dot: number;
  cooldown: number;
  spell: Readonly<Record<string, number>>;
  element: Readonly<Record<string, number>>;
  spellCooldown: Readonly<Record<string, number>>;
};

function percentsFrom(stats: ReturnType<typeof gearStatsFor>): SpellPercents {
  return {
    spellPower: stats.flat.spellPowerPct,
    blast: stats.flat.blastDamagePct,
    physical: stats.flat.damagePct,
    dot: stats.flat.dotDamagePct,
    cooldown: stats.flat.cooldownPct,
    spell: stats.spellDamagePct,
    element: stats.elementDamagePct,
    spellCooldown: stats.spellCooldownPct,
  };
}

/**
 * Damage multiplier the defense scene applies to one cast, from a percent set:
 * spell power × per-spell × blast × element (general physical for physical).
 */
function damageMultiplier(spell: SpellDefinition, p: SpellPercents): number {
  let mult = 1 + p.spellPower / 100;
  mult *= 1 + (p.spell[spell.id] ?? 0) / 100;
  if (spell.mechanicType === "blast") {
    mult *= 1 + p.blast / 100;
  }
  const type = spell.damageType;
  if (type) {
    let element = p.element[type] ?? 0;
    if (damageClass(type) === "physical") element += p.physical;
    mult *= 1 + element / 100;
  }
  return Math.max(0, mult);
}

function cooldownPercents(spell: SpellDefinition, p: SpellPercents): number {
  return (p.spellCooldown[spell.id] ?? 0) + p.cooldown;
}

function cooldownSeconds(
  spell: SpellDefinition,
  pct: number,
  cap: number,
): number {
  return (spell.cooldownMs / 1000) * (1 - Math.min(cap, pct) / 100);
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

function deltaSplit(
  base: number,
  gearAfter: number,
  totalAfter: number,
): Split {
  return {
    base,
    gear: gearAfter - base,
    talents: totalAfter - gearAfter,
    total: totalAfter,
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
  const gearPercents = percentsFrom(
    gearStatsFor(gearCatalog, ctx.gear, { modifiers: [], procs: [] }),
  );
  const totalPercents = percentsFrom(
    gearStatsFor(gearCatalog, ctx.gear, talentBonus),
  );
  // Talents alone: subtract the gear step back out of the combined sums.
  const talentsOnly = subtractPercents(totalPercents, gearPercents);

  const gear = column(
    "Gear",
    gearPercents,
    spell,
    gearContributors(spell, ctx.gear, gearCatalog),
    gearCatalog,
  );
  const talents = column(
    "Talents",
    talentsOnly,
    spell,
    talentContributors(spell, ctx.talents, talentCatalog),
    gearCatalog,
  );
  const rows = statRows(spell, gearPercents, totalPercents, gearCatalog);

  return {
    rows,
    gear,
    talents,
    description: describeSpell(spell, rows),
    tags: tagLabels(spell),
    untouched: gear.rows.length === 0 && talents.rows.length === 0,
  };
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
    if ((base ?? 0) > 0) rows.push(row(label, damageSplit(base ?? 0), ""));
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
    // DoT ticks read `dotDamagePct` (Kindling) when the status is applied.
    rows.push(
      row(
        "Damage over time",
        multiplicationSplit(dot, 1 + gear.dot / 100, 1 + total.dot / 100),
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
    const cap = catalog.statCaps.spellCooldownPct ?? 100;
    rows.push(
      row(
        "Cooldown",
        deltaSplit(
          spell.cooldownMs / 1000,
          cooldownSeconds(spell, cooldownPercents(spell, gear), cap),
          cooldownSeconds(spell, cooldownPercents(spell, total), cap),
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
  ) => {
    const out: Record<string, number> = {};
    for (const [key, value] of Object.entries(x)) {
      const left = value - (y[key] ?? 0);
      if (left !== 0) out[key] = left;
    }
    return out;
  };
  return {
    spellPower: total.spellPower - gear.spellPower,
    blast: total.blast - gear.blast,
    physical: total.physical - gear.physical,
    dot: total.dot - gear.dot,
    cooldown: total.cooldown - gear.cooldown,
    spell: sub(total.spell, gear.spell),
    element: sub(total.element, gear.element),
    spellCooldown: sub(total.spellCooldown, gear.spellCooldown),
  };
}

function column(
  title: string,
  percents: SpellPercents,
  spell: SpellDefinition,
  rows: SpellCardContributor[],
  catalog: GearCatalog,
): SpellCardColumn {
  return { title, totals: totalsLine(percents, spell, catalog), rows };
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
  push(p.spellPower, "Spell power");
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
  const cap = catalog.statCaps.spellCooldownPct ?? 100;
  const pct = Math.min(cap, cooldownPercents(spell, p));
  return pct ? [`Cooldown −${formatAmount(pct)}%`] : [];
}

/** Damage multiplier the defense scene applies to one cast of `spell`. */
export function spellHitMultiplier(
  spell: SpellDefinition,
  stats: ReturnType<typeof gearStatsFor>,
): number {
  return damageMultiplier(spell, percentsFrom(stats));
}

/** Cooldown multiplier for one spell, capped the way the gear runtime caps it. */
export function spellCooldownMultiplier(
  spell: SpellDefinition,
  stats: ReturnType<typeof gearStatsFor>,
  gearCatalog: GearCatalog,
): number {
  const cap = gearCatalog.statCaps.spellCooldownPct ?? 100;
  const pct = Math.min(cap, cooldownPercents(spell, percentsFrom(stats)));
  return Math.max(0, 1 - pct / 100);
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
      return damaging;
    case "blastDamagePct":
      return damaging && spell.mechanicType === "blast";
    case "elementDamagePct":
      return damaging && m.element === spell.damageType;
    case "spellDamagePct":
      return damaging && m.spell === spell.id;
    case "damagePct":
      return (
        damaging &&
        spell.damageType !== undefined &&
        damageClass(spell.damageType) === "physical"
      );
    case "dotDamagePct":
      return dotTotal(spell) > 0;
    case "cooldownPct":
      return spell.cooldownMs > 0;
    case "spellCooldownPct":
      return spell.cooldownMs > 0 && m.spell === spell.id;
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
  /** 1-based slot the card describes, for the empty state. */
  slotNumber: number;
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
 * `layer` at `top`, and returns how tall the two boxes are. Rebuilds are
 * `removeAll(true)`, like the page tabs: every object here is disposable.
 */
export function renderSpellCard(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  top: number,
  card: SpellCardRender,
): number {
  layer.removeAll(true);
  if (!card.spell || !card.model) {
    return renderEmptyCard(scene, layer, top, card.slotNumber);
  }
  const layout = SPELL_CARD_LAYOUT;
  const width = GAME.width - scaleUiX(layout.sideMargin) * 2;
  const left = GAME.width / 2 - width / 2;
  const draw = cardDraw(scene, layer, left, width);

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

  y = renderStatTable(draw, y, card.model.rows);
  y = renderTagRow(draw, y, card.model.tags);
  // Slack under the last line: a text box is tighter than its ink, and the
  // paper border eats a few pixels at the edge.
  const cardHeight = y + scaleUiY(layout.padY) + scaleUiY(12) - top;
  addBehind(layer, addPaperBox(scene, left, top, width, cardHeight));

  if (card.model.untouched) {
    const note = draw.label(
      draw.contentLeft,
      top + cardHeight + scaleUiY(4),
      "No gear or talent bonuses touch this spell.",
      layout.tagsFont,
      PARCHMENT_CSS.ink3,
      0,
      draw.tableW,
    );
    layer.add(note);
    return cardHeight + note.height + scaleUiY(6);
  }

  const buildTop = top + cardHeight + scaleUiY(layout.buildGap);
  const buildHeight = renderBuildBox(draw, buildTop, card.model);
  return cardHeight + scaleUiY(layout.buildGap) + buildHeight;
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

/** STAT | BASE | GEAR | TALENTS | TOTAL and one row per stat; returns the next y. */
function renderStatTable(
  draw: CardDraw,
  top: number,
  rows: readonly SpellCardRow[],
): number {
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

  for (const statRow of rows) {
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
  return y;
}

function stepColor(value: string, color: string): string {
  return value === "—" ? PARCHMENT_CSS.dash : color;
}

/** One wrapped line of short facts; returns the next y. */
function renderTagRow(
  draw: CardDraw,
  top: number,
  tags: readonly string[],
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
  draw.layer.add(text);
  return top + text.height + scaleUiY(6);
}

/** Gear | talents box: per-column totals and every contributing source. */
function renderBuildBox(
  draw: CardDraw,
  top: number,
  model: SpellCardModel,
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
  let bottom = top + padY;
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
      layer.add(
        scene.add
          .circle(x + scaleUiX(2), cy + scaleUiY(3.5), scaleUiX(1.6), accent, 1)
          .setOrigin(0.5),
      );
      const rowText = label(
        x + scaleUiX(7),
        cy,
        `${contributor.name} — ${contributor.text}`,
        layout.contributorFont,
        PARCHMENT_CSS.ink2,
        0,
        columnW - scaleUiX(7),
      );
      layer.add(rowText);
      cy += rowText.height + scaleUiY(2);
      layer.add(
        addPaperRule(scene, x, cy - scaleUiY(1), columnW - scaleUiX(2), 0.16),
      );
    }
    bottom = Math.max(bottom, cy);
  });

  const height = bottom + padY + scaleUiY(8) - top;
  addBehind(layer, addPaperBox(scene, draw.left, top, draw.width, height));
  return height;
}

/** Inserts paper parts at the back of the layer, backing under its art. */
function addBehind(
  layer: Phaser.GameObjects.Container,
  parts: Phaser.GameObjects.GameObject[],
): void {
  for (const part of [...parts].reverse()) layer.addAt(part, 0);
}

/** Empty slot: the card is a single parchment line telling you what to do. */
function renderEmptyCard(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  top: number,
  slotNumber: number,
): number {
  const layout = SPELL_CARD_LAYOUT;
  const width = GAME.width - scaleUiX(layout.sideMargin) * 2;
  const left = GAME.width / 2 - width / 2;
  const height = scaleUiY(layout.padY * 2 + layout.cellFont + 4);
  const text = scene.add
    .text(
      left + scaleUiX(layout.padX),
      top + scaleUiY(layout.padY),
      `Slot ${slotNumber} is empty — tap a known spell to fill it.`,
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(layout.cellFont)}px`,
        color: PARCHMENT_CSS.ink2,
        wordWrap: { width: width - scaleUiX(layout.padX) * 2 },
        lineSpacing: 1,
      }),
    )
    .setOrigin(0, 0);
  layer.add(text);
  addBehind(layer, addPaperBox(scene, left, top, width, height));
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
  const school = spell.damageType ?? "physical";
  const pills: Array<{ text: string; color: string }> = [
    { text: capitalize(school), color: schoolColor(school) },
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
    default:
      return PARCHMENT_CSS.physical;
  }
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
