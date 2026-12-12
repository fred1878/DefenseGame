/**
 * The spell pool under the card: its header, page arrows, school
 * chips, the grid of spells and the quiet button beside them.
 */
import Phaser from "phaser";
import { GAME } from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import { isSpellPoolSelectable } from "../../content/spellPoolReadiness";
import {
  SPELL_POOL_SCHOOL_LABEL,
  spellPoolFilterOptions,
  type SpellPoolFilter,
} from "../../content/spellPoolSchools";
import {
  getSpellCatalog,
  type SpellDefinition,
  type SpellId,
} from "../../content/spells";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { createTouchButton } from "../touch/touchButton";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PARCHMENT, PARCHMENT_CSS, addPaperGrain } from "./spellBarParchment";
import { spellSheetLabel, type SpellSheetLabel } from "./spellBarLabels";

export type PoolChip = {
  spellId: SpellId;
  poolSelectable: boolean;
  frame: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image | null;
  nameLabel: SpellSheetLabel;
};

/** Where the pool grid starts and how it steps, so a filter change can re-lay it out. */
export type SpellPoolGrid = {
  columns: number;
  cell: number;
  gap: number;
  rowStride: number;
  left: number;
};

// Eight columns keep the pool three rows tall now the card sits above it.

export type SpellBarSortPanelHandlers = {
  onSlotTap(slotIndex: number): void;
  onSlotLongPress(slotIndex: number): void;
  /** Press on a bar slot; a drag from it swaps slots on release. */
  onSlotPointerDown(slotIndex: number, pointer: Phaser.Input.Pointer): void;
  onPoolPointerDown(spellId: SpellId, pointer: Phaser.Input.Pointer): void;
  onSchoolFilter(filter: SpellPoolFilter): void;
  onPageTap(index: number): void;
  /** Pool pagination: +1 / -1 page; the panel owns which page is showing. */
  onPoolPage(delta: number): void;
  onClearAll(): void;
  onDone(): void;
};

const POOL_NAME_FONT_PX = 7;

/** School chips sit between the card and the pool header. */
export const CHIP_HEIGHT_PX = 22;

const CHIP_GAP_PX = 3;

/** Chip grain: the school pills get their own finer tile, over the page. */
const CHIP_GRAIN_ALPHA = 0.55;

/** Pool-cell grain: coarser tile, so 44 px cells still read as paper. */
const POOL_GRAIN_ALPHA = 0.6;

/**
 * Content margin, in 844-tall design units: wide enough to clear the sheet's
 * desk strip and torn edge (`PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX`), so
 * no chip, tab or card sits on the page border.
 */
export const PANEL_SIDE_MARGIN_PX = 15;

/** Room for the pool header's page arrows on the right of the sheet. */
const CARD_SIDE_MARGIN_PX = 15;

type PoolHeaderRow = {
  count: number;
  page: number;
  pages: number;
  onPage(delta: number): void;
};

/** "Known spells (23) · 1/2", with page arrows when the pool runs long. */
export function renderPoolHeader(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  row: PoolHeaderRow,
): void {
  layer.removeAll(true);
  const label =
    row.pages > 1
      ? `Known spells (${row.count}) · ${row.page + 1}/${row.pages}`
      : `Known spells (${row.count})`;
  const caption = spellSheetLabel(scene, layer, GAME.width / 2, 0, label, {
    size: scaleUiX(13),
    color: PARCHMENT_CSS.ink3,
    originX: 0.5,
    originY: 0.5,
  });
  layer.add(caption.obj);
  if (row.pages <= 1) return;
  const arrowW = scaleUiX(26);
  const arrowH = scaleUiY(18);
  const right = GAME.width - scaleUiX(CARD_SIDE_MARGIN_PX) - scaleUiX(6);
  pageArrow(
    scene,
    layer,
    right - arrowW * 2 - scaleUiX(4),
    0,
    arrowW,
    arrowH,
    "‹",
    () => row.onPage(-1),
  );
  pageArrow(scene, layer, right - arrowW, 0, arrowW, arrowH, "›", () =>
    row.onPage(1),
  );
}

function pageArrow(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  w: number,
  h: number,
  glyph: string,
  onPress: () => void,
): void {
  const bg = scene.add
    .rectangle(x, y, w, h, PARCHMENT.paper2, 1)
    .setStrokeStyle(1, PARCHMENT.paper3);
  const text = scene.add
    .text(
      x,
      y,
      glyph,
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(13)}px`,
        color: PARCHMENT_CSS.ink,
      }),
    )
    .setOrigin(0.5);
  bg.setInteractive({ useHandCursor: true });
  bg.on("pointerdown", onPress);
  layer.add([bg, text]);
}

/** Parchment footer button: dark wax (Done) or light paper (Clear all). */
export function parchmentButton(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onPress: () => void,
  fill: number,
): ReturnType<typeof createTouchButton> {
  const button = createTouchButton(scene, x, y, "", onPress, {
    width: w,
    height: h,
    depth: 510,
    fontSize: `${scaleUiX(14)}px`,
    fillColor: fill,
    strokeColor: PARCHMENT.paperPanel,
  });
  // The factory's label is parchment-light for dark vector fills; on paper the
  // contrast runs the other way, so the ink label is drawn here instead.
  button.setLabel("");
  button.container.add(
    spellSheetLabel(scene, button.container, 0, 0, label, {
      size: scaleUiX(13),
      color:
        fill === PARCHMENT.wax ? PARCHMENT_CSS.paperPanel : PARCHMENT_CSS.ink,
      originX: 0.5,
      originY: 0.5,
    }).obj,
  );
  root.add(button.container);
  return button;
}

/** Chips above the pool; the active one is wax-outlined. */
export type SpellPoolChipRow = {
  catalog: readonly SpellDefinition[];
  filter: SpellPoolFilter;
  /** Chip row centre, in layer coords. */
  y: number;
  onSelect(filter: SpellPoolFilter): void;
};

export function renderSpellPoolSchoolChips(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  row: SpellPoolChipRow,
): void {
  layer.removeAll(true);
  const { catalog, filter, y } = row;
  const options = spellPoolFilterOptions(catalog);
  const gap = scaleUiX(CHIP_GAP_PX);
  const height = scaleUiY(CHIP_HEIGHT_PX);
  // Share the row evenly so the chips always stay inside the 540-wide panel,
  // however many schools the catalog ships.
  const width = Math.floor(
    (GAME.width -
      scaleUiX(PANEL_SIDE_MARGIN_PX) * 2 -
      (options.length - 1) * gap) /
      options.length,
  );
  const total = options.length * width + (options.length - 1) * gap;
  const left = GAME.width / 2 - total / 2 + width / 2;
  options.forEach((option, index) => {
    const selected = option === filter;
    const label = option === "all" ? "All" : SPELL_POOL_SCHOOL_LABEL[option];
    const x = left + index * (width + gap);
    // Plain shapes, not createTouchButton: the chips are rebuilt on every tap,
    // and bindPress only detaches its scene listeners on scene shutdown.
    const pill = scene.add
      .rectangle(
        x,
        y,
        width,
        height,
        selected ? PARCHMENT.paperPanel : PARCHMENT.paper2,
        selected ? 1 : 0.6,
      )
      .setStrokeStyle(1, selected ? PARCHMENT.wax : PARCHMENT.paper3);
    const text = spellSheetLabel(scene, layer, x, y, label, {
      size: scaleUiX(9),
      color: selected ? PARCHMENT_CSS.wax : PARCHMENT_CSS.ink2,
      originX: 0.5,
      originY: 0.5,
    });
    pill.setInteractive({ useHandCursor: true });
    pill.on("pointerdown", () => row.onSelect(option));
    layer.add(pill);
    const grain = addPaperGrain(
      scene,
      x - width / 2,
      y - height / 2,
      width,
      height,
      {
        variant: "chip",
        alpha: CHIP_GRAIN_ALPHA,
        offsetX: 12,
        offsetY: 4,
      },
    );
    if (grain) layer.add(grain);
    layer.add(text.obj);
  });
}

/** Fills `layer` with the given spells, in `grid` order. */
export function renderSpellPoolGrid(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  spells: readonly SpellDefinition[],
  onPoolPointerDown: SpellBarSortPanelHandlers["onPoolPointerDown"],
  grid: SpellPoolGrid,
): PoolChip[] {
  layer.removeAll(true);
  const chips: PoolChip[] = [];
  spells.forEach((def, index) => {
    const x = grid.left + (index % grid.columns) * (grid.cell + grid.gap);
    const y = grid.cell / 2 + Math.floor(index / grid.columns) * grid.rowStride;
    const poolSelectable = isSpellPoolSelectable(def);
    const frame = scene.add
      .rectangle(
        x,
        y,
        grid.cell,
        grid.cell,
        poolSelectable ? PARCHMENT.paperPanel : PARCHMENT.paper2,
        poolSelectable ? 1 : 0.5,
      )
      .setStrokeStyle(1, poolSelectable ? PARCHMENT.paper3 : PARCHMENT.paper3);
    const icon = tryAddSpellIcon(scene, x, y, def, grid.cell);
    const nameLabel = spellSheetLabel(
      scene,
      layer,
      x,
      y + grid.cell / 2 + scaleUiY(3),
      poolLabelText(def),
      {
        size: scaleUiX(POOL_NAME_FONT_PX),
        color: poolSelectable ? PARCHMENT_CSS.ink2 : PARCHMENT_CSS.paper3,
        originX: 0.5,
        originY: 0,
      },
    );
    if (poolSelectable) {
      frame.setInteractive({ useHandCursor: true });
      frame.on("pointerdown", (p: Phaser.Input.Pointer) =>
        onPoolPointerDown(def.id, p),
      );
      icon?.setInteractive({ useHandCursor: true });
      icon?.on("pointerdown", (p: Phaser.Input.Pointer) =>
        onPoolPointerDown(def.id, p),
      );
    }
    chips.push({
      spellId: def.id,
      poolSelectable,
      frame,
      icon,
      nameLabel,
    });
    layer.add(frame);
    // Each cell samples the coarse pool tile at its own offset, so a row of
    // cells does not repeat the same splotches.
    const grain = addPaperGrain(
      scene,
      x - grid.cell / 2,
      y - grid.cell / 2,
      grid.cell,
      grid.cell,
      {
        variant: "pool",
        alpha: POOL_GRAIN_ALPHA,
        // Four offsets in a 2×2 rotation: varied cells, but only four bakes.
        offsetX: 9 + (index % 2) * 61,
        offsetY: 3 + (Math.floor(index / 2) % 2) * 47,
      },
    );
    if (grain) layer.add(grain);
    if (icon) layer.add(icon);
    layer.add(nameLabel.obj);
  });
  return chips;
}

/** Pool captions share a ~61px cell: full names, cut only when too long. */
function poolLabelText(def: SpellDefinition): string {
  return def.name.length > 11 ? `${def.name.slice(0, 10)}\u2026` : def.name;
}

function tryAddSpellIcon(
  scene: Phaser.Scene,
  x: number,
  y: number,
  def: SpellDefinition,
  cell: number,
): Phaser.GameObjects.Image | null {
  const key = spellIconTextureKey(def.id);
  if (!scene.textures?.exists?.(key)) return null;
  const pad = Math.round(cell * 0.1);
  const size = cell - pad;
  const icon = scene.add.image(x, y, key).setDisplaySize(size, size);
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  return icon;
}

/** Pool order: ready spells first, then alphabetical. */
export function townSpellPoolCatalog(): SpellDefinition[] {
  return [...getSpellCatalog()].sort((a, b) => {
    const aReady = isSpellPoolSelectable(a);
    const bReady = isSpellPoolSelectable(b);
    if (aReady !== bReady) return aReady ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
