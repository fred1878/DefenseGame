import type Phaser from "phaser";
import { damageClass } from "../../combat/rules/damageTypes";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type { SpellDefinition } from "../../content/spells";
import type { GearCatalog, SaveGear, StatModifier } from "../../gear/gearTypes";
import { getGearCatalog } from "../../gear/gearCatalog";
import { modifierLabel } from "../../gear/gearText";
import { gearStatsFor, resolveItem } from "../../gear/itemStats";
import { getTalentCatalog } from "../../talents/talentCatalog";
import { findTalent, talentEffectAt } from "../../talents/talentLogic";
import { modifierLine } from "../../talents/talentText";
import type { SaveTalents, TalentCatalog } from "../../talents/talentTypes";
import { PALETTE, PALETTE_CSS } from "../theme/uiPalette";
import { uiTextStyle } from "../layout/uiTextStyle";
import { createTouchButton } from "../touch/touchButton";

/** One stat row: the authored number and what gear + talents make of it. */
export type SpellCardRow = { label: string; base: string; total: string };

/** One name-plus-bonus contributor line (`Axe` → "+10% Frost damage"). */
export type SpellCardContributor = { name: string; text: string };

export type SpellCardModel = {
  rows: SpellCardRow[];
  gear: SpellCardContributor[];
  talents: SpellCardContributor[];
};

export type SpellCardContext = {
  gear: SaveGear;
  talents: SaveTalents;
  gearCatalog?: GearCatalog;
  talentCatalog?: TalentCatalog;
};

/** Card chrome in the panel's 844-tall design units. */
export const SPELL_CARD_LAYOUT = {
  height: 130,
  sideMargin: 18,
  padX: 10,
  padY: 12,
  nameFont: 14,
  subFont: 9,
  tableFont: 10,
  headerFont: 7,
  sourceFont: 8,
  rowStep: 18,
  tableTop: 44,
  sourcesTop: 96,
  clearWidth: 70,
  clearHeight: 24,
} as const;

/** Rows stay inside the fixed card height: two fit, the rest are dropped. */
const ROW_LIMIT = 2;
const CONTRIBUTOR_LIMIT = 1;

/**
 * What the selected slot's spell does before and after the gear and talents the
 * save carries. The base column is the authored number; the total column runs
 * the same stat math the defense scene does (`gearStatsFor` → per-spell,
 * per-element and cooldown percentages), so the card cannot drift from combat.
 */
export function spellCardModel(
  spell: SpellDefinition,
  ctx: SpellCardContext,
): SpellCardModel {
  const gearCatalog = ctx.gearCatalog ?? getGearCatalog();
  const talentCatalog = ctx.talentCatalog ?? getTalentCatalog();
  const stats = gearStatsFor(
    gearCatalog,
    ctx.gear,
    talentBonusFor(talentCatalog, ctx.talents),
  );
  const hitMult = spellHitMultiplier(spell, stats);
  const cooldownMult = spellCooldownMultiplier(spell, stats, gearCatalog);
  const rows: SpellCardRow[] = [];
  const damaging = (spell.baseDamage ?? 0) > 0;

  if (damaging) {
    rows.push({
      label: "Damage per hit",
      base: formatAmount(spell.baseDamage ?? 0),
      total: formatAmount((spell.baseDamage ?? 0) * hitMult),
    });
  }
  // Cooldown is the row players compare most, so it takes the second slot.
  if (spell.cooldownMs > 0) {
    rows.push({
      label: "Cooldown",
      base: seconds(spell.cooldownMs),
      total: seconds(spell.cooldownMs * cooldownMult),
    });
  }
  if ((spell.burstDamage ?? 0) > 0) {
    rows.push({
      label: "Burst damage",
      base: formatAmount(spell.burstDamage ?? 0),
      total: formatAmount((spell.burstDamage ?? 0) * hitMult),
    });
  }
  if ((spell.healAmount ?? 0) > 0) {
    // Channeled heals take the raw amount: spell power does not touch heals.
    rows.push({
      label: "Healing",
      base: formatAmount(spell.healAmount ?? 0),
      total: formatAmount(spell.healAmount ?? 0),
    });
  }

  return {
    rows: rows.slice(0, ROW_LIMIT),
    gear: gearContributors(spell, ctx.gear, gearCatalog),
    talents: talentContributors(spell, ctx.talents, talentCatalog),
  };
}

/** Damage multiplier the defense scene applies to one cast of `spell`. */
export function spellHitMultiplier(
  spell: SpellDefinition,
  stats: ReturnType<typeof gearStatsFor>,
): number {
  let mult = 1 + stats.flat.spellPowerPct / 100;
  mult *= 1 + (stats.spellDamagePct[spell.id] ?? 0) / 100;
  if (spell.mechanicType === "blast") {
    mult *= 1 + stats.flat.blastDamagePct / 100;
  }
  const type = spell.damageType;
  if (type) {
    const element =
      (stats.elementDamagePct[type] ?? 0) +
      (damageClass(type) === "physical" ? stats.flat.damagePct : 0);
    mult *= 1 + element / 100;
  }
  return Math.max(0, mult);
}

/** Cooldown multiplier for one spell, capped the way the gear runtime caps it. */
export function spellCooldownMultiplier(
  spell: SpellDefinition,
  stats: ReturnType<typeof gearStatsFor>,
  gearCatalog: GearCatalog,
): number {
  const cap = gearCatalog.statCaps.spellCooldownPct ?? 100;
  const pct = Math.min(
    cap,
    (stats.spellCooldownPct[spell.id] ?? 0) + stats.flat.cooldownPct,
  );
  return Math.max(0, 1 - pct / 100);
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
  for (const index of Object.values(gear.equipped)) {
    if (index === undefined) continue;
    const item = gear.items[index];
    if (!item) continue;
    const resolved = resolveItem(catalog, item);
    if (!resolved) continue;
    const lines = resolved.modifiers
      .filter((m) => modifierAppliesTo(m, spell))
      .map(modifierLabel);
    if (lines.length === 0) continue;
    out.push({ name: resolved.name, text: lines.join(" · ") });
    if (out.length >= CONTRIBUTOR_LIMIT) break;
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
    if (out.length >= CONTRIBUTOR_LIMIT) break;
  }
  return out;
}

/** Only the stats this card actually shows: cast damage and cooldown. */
function modifierAppliesTo(m: StatModifier, spell: SpellDefinition): boolean {
  const damaging = (spell.baseDamage ?? 0) > 0;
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
    case "cooldownPct":
      return spell.cooldownMs > 0;
    case "spellCooldownPct":
      return spell.cooldownMs > 0 && m.spell === spell.id;
    default:
      return false;
  }
}

function formatAmount(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1);
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

export type SpellCardRender = {
  /** 1-based slot the card describes, for the empty state. */
  slotNumber: number;
  spell: SpellDefinition | null;
  autoCast: boolean;
  model: SpellCardModel | null;
  onClear(): void;
};

/**
 * Draws the selected slot's card into `layer` at `top` (game coords). Rebuilds
 * are `removeAll(true)`, like the page tabs: every object here is disposable.
 */
export function renderSpellCard(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  top: number,
  card: SpellCardRender,
): void {
  layer.removeAll(true);
  const layout = SPELL_CARD_LAYOUT;
  const width = GAME.width - scaleUiX(layout.sideMargin) * 2;
  const height = scaleUiY(layout.height);
  const left = GAME.width / 2 - width / 2 + scaleUiX(layout.padX);
  const right = GAME.width / 2 + width / 2 - scaleUiX(layout.padX);
  const centerX = GAME.width / 2;
  const bodyTop = top + scaleUiY(layout.padY);

  layer.add(
    scene.add
      .rectangle(
        centerX,
        top + height / 2,
        width,
        height,
        PALETTE.indigo950,
        0.55,
      )
      .setStrokeStyle(1, PALETTE.indigo500),
  );

  const label = (
    x: number,
    y: number,
    text: string,
    size: number,
    color: string,
    originX: number,
    wordWrapWidth?: number,
  ) =>
    scene.add
      .text(
        x,
        y,
        text,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(size)}px`,
          color,
          ...(wordWrapWidth
            ? { wordWrap: { width: wordWrapWidth }, lineSpacing: 1 }
            : {}),
        }),
      )
      .setOrigin(originX, 0);

  if (!card.spell) {
    layer.add(
      label(
        left,
        bodyTop + scaleUiY(6),
        `Slot ${card.slotNumber} is empty — tap a pool spell to fill it.`,
        layout.tableFont,
        PALETTE_CSS.zinc400,
        0,
        width - scaleUiX(layout.padX) * 2,
      ),
    );
    return;
  }

  const subtitle = spellSubtitle(card.spell, card.autoCast);
  layer.add([
    label(
      left,
      bodyTop,
      card.spell.name,
      layout.nameFont,
      PALETTE_CSS.zinc100,
      0,
    ),
    label(
      left,
      bodyTop + scaleUiY(19),
      subtitle,
      layout.subFont,
      PALETTE_CSS.zinc400,
      0,
      width - scaleUiX(layout.padX) * 2 - scaleUiX(layout.clearWidth),
    ),
  ]);

  const clear = createTouchButton(
    scene,
    right - scaleUiX(layout.clearWidth) / 2,
    bodyTop + scaleUiY(layout.clearHeight) / 2,
    "Clear",
    card.onClear,
    {
      width: scaleUiX(layout.clearWidth),
      height: scaleUiY(layout.clearHeight),
      fontSize: `${scaleUiX(11)}px`,
      fillColor: PALETTE.zinc600,
      strokeColor: PALETTE.zinc400,
    },
  );
  layer.add(clear.container);

  const baseX = centerX + scaleUiX(34);
  const tableTop = top + scaleUiY(layout.tableTop);
  layer.add([
    label(left, tableTop, "STAT", layout.headerFont, PALETTE_CSS.zinc500, 0),
    label(baseX, tableTop, "BASE", layout.headerFont, PALETTE_CSS.zinc500, 1),
    label(right, tableTop, "TOTAL", layout.headerFont, PALETTE_CSS.zinc500, 1),
  ]);

  const model = card.model;
  if (model) {
    model.rows.forEach((row, index) => {
      const y = tableTop + scaleUiY(layout.rowStep) * (index + 1);
      const improved = row.base !== row.total;
      layer.add([
        label(left, y, row.label, layout.tableFont, PALETTE_CSS.zinc300, 0),
        label(baseX, y, row.base, layout.tableFont, PALETTE_CSS.zinc400, 1),
        label(
          right,
          y,
          row.total,
          layout.tableFont,
          improved ? PALETTE_CSS.zinc100 : PALETTE_CSS.zinc400,
          1,
        ),
      ]);
    });
  }

  const sourcesTop = top + scaleUiY(layout.sourcesTop);
  const columnWidth = width / 2 - scaleUiX(layout.padX);
  const sources = model
    ? [
        { title: "Gear", rows: model.gear },
        { title: "Talents", rows: model.talents },
      ]
    : [];
  const anySource = sources.some((column) => column.rows.length > 0);
  if (!anySource) {
    layer.add(
      label(
        left,
        sourcesTop,
        "No gear or talent bonuses touch this spell.",
        layout.sourceFont,
        PALETTE_CSS.zinc500,
        0,
        width - scaleUiX(layout.padX) * 2,
      ),
    );
    return;
  }
  sources.forEach((column, index) => {
    if (column.rows.length === 0) return;
    const x = index === 0 ? left : centerX + scaleUiX(layout.padX);
    layer.add(
      label(
        x,
        sourcesTop,
        column.title,
        layout.headerFont,
        PALETTE_CSS.zinc500,
        0,
      ),
    );
    layer.add(
      label(
        x,
        sourcesTop + scaleUiY(12),
        column.rows.map((row) => `${row.name} ${row.text}`).join("\n"),
        layout.sourceFont,
        PALETTE_CSS.zinc300,
        0,
        columnWidth,
      ),
    );
  });
}

/** "Frost · Blast · Auto-cast" — the spell's school, mechanic and cast mode. */
function spellSubtitle(spell: SpellDefinition, autoCast: boolean): string {
  const school = spell.damageType ? capitalize(spell.damageType) : "Physical";
  const mechanic = spell.mechanicType
    .split("_")
    .map((word) => (word === "aoe" ? "AoE" : capitalize(word)))
    .join(" ");
  return [school, mechanic, autoCast ? "Auto-cast" : null]
    .filter(Boolean)
    .join(" · ");
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
