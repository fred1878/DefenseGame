import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { spellIconTextureKey } from "../../content/assets";
import { PARCHMENT_TEXTURE } from "../../content/parchment";
import type { SpellDefinition } from "../../content/spells";
import {
  SPELL_POOL_SCHOOL_LABEL,
  spellPoolSchool,
} from "../../content/spellPoolSchools";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  PARCHMENT,
  PARCHMENT_CSS,
  addPaperBox,
  addPaperRule,
} from "./spellBarParchment";
import {
  capitalize,
  type SpellCardModel,
  type SpellCardRow,
} from "./spellCardModel";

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
    /* v8 ignore next -- `row % 4` is always a valid index */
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
