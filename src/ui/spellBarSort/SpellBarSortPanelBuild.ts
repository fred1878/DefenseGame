import Phaser from "phaser";
import { PALETTE, PALETTE_CSS } from "../theme/uiPalette";
import {
  GAME,
  SPELL_BAR,
  TOWN_SPELL_SORT_BAR,
  TOWN_SPELL_SORT_PANEL,
} from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import { autoCastFlagsForSlots } from "../../content/spellBarAutoCast";
import { isSpellPoolSelectable } from "../../content/spellPoolReadiness";
import {
  filterSpellsByPoolSchool,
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
import {
  SPELL_BAR_PAGE_NUMERALS,
  type SpellBarPage,
  type SpellBarPages,
} from "../../content/spellBarPages";
import { bindTapOrLongPress, createTouchButton } from "../touch/touchButton";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  renderSpellBarPageTabs,
  type PageTabView,
} from "./SpellBarSortPageTabs";
import {
  renderSpellCard,
  SPELL_CARD_LAYOUT,
  type SpellCardRender,
} from "./SpellBarSortSpellCard";

export type SlotView = {
  frame: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image;
  nameLabel: Phaser.GameObjects.Text;
  indexLabel: Phaser.GameObjects.Text;
  autoBorder: Phaser.GameObjects.Rectangle;
};

export type PoolChip = {
  spellId: SpellId;
  poolSelectable: boolean;
  frame: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image | null;
  nameLabel: Phaser.GameObjects.Text;
};

/** Where the pool grid starts and how it steps, so a filter change can re-lay it out. */
type SpellPoolGrid = {
  columns: number;
  cell: number;
  gap: number;
  rowStride: number;
  left: number;
  top: number;
};

// Eight columns keep the pool three rows tall now the card sits above it.
const POOL_COLUMNS = 8;
const SLOT_NAME_FONT_PX = 10;
const POOL_NAME_FONT_PX = 7;
const POOL_LABEL_BELOW_ICON_Y = 22;
/** School chips sit between the bar grid and the pool header. */
const CHIP_SIDE_MARGIN_PX = 18;
const CHIP_HEIGHT_PX = 26;
const CHIP_GAP_PX = 3;
const CHIP_ROW_BELOW_BAR_PX = 18;
const CHIP_TO_POOL_HEADER_PX = 26;

export type SpellBarSortPanelHandlers = {
  onSlotTap(slotIndex: number): void;
  onSlotLongPress(slotIndex: number): void;
  onPoolPointerDown(spellId: SpellId, pointer: Phaser.Input.Pointer): void;
  onSchoolFilter(filter: SpellPoolFilter): void;
  onPageTap(index: number): void;
  onClearAll(): void;
  onDone(): void;
};

export type SpellBarSortPanelUi = {
  slotViews: SlotView[];
  poolChips: PoolChip[];
  pageTabs: PageTabView[];
  clearAllBtn: ReturnType<typeof createTouchButton>;
  doneBtn: ReturnType<typeof createTouchButton>;
  /** Rebuilds the chips, pool and count for `filter`; returns the new pool chips. */
  renderPool(filter: SpellPoolFilter): PoolChip[];
  /** Rebuilds the loadout tabs; returns the new tab views. */
  renderPageTabs(pages: readonly SpellBarPage[], active: number): PageTabView[];
  /** Rebuilds the selected slot's card (stats, gear and talent sources). */
  renderCard(card: SpellCardRender): void;
};

/**
 * Builds the spell sort overlay contents (title, hint, 4×2 bar, school chips,
 * spell pool, Clear all / Done) into `root`, in the original creation order.
 */
export function buildSpellBarSortPanelUi(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  bar: SpellBarPages,
  handlers: SpellBarSortPanelHandlers,
): SpellBarSortPanelUi {
  const slotViews: SlotView[] = [];
  const panelLayout = TOWN_SPELL_SORT_PANEL;
  const slots = bar.pages[bar.activePage]!.slots;
  const autoCastSpellIds = bar.pages[bar.activePage]!.autoCastSpellIds;
  const title = scene.add
    .text(
      GAME.width / 2,
      scaleUiY(panelLayout.titleY),
      "Spell bar",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(24)}px`,
        color: PALETTE_CSS.zinc100,
      }),
    )
    .setOrigin(0.5);
  root.add(title);

  const pageTabLayer = scene.add.container(0, 0);
  root.add(pageTabLayer);
  const renderPageTabs = (
    pages: readonly SpellBarPage[],
    active: number,
  ): PageTabView[] =>
    renderSpellBarPageTabs(scene, pageTabLayer, {
      tabs: pages.map((page, index) => ({
        numeral: SPELL_BAR_PAGE_NUMERALS[index] ?? String(index + 1),
        name: page.name,
      })),
      active,
      y: scaleUiY(panelLayout.pageTabsY),
      onTap: (index) => handlers.onPageTap(index),
    });
  const pageTabs = renderPageTabs(bar.pages, bar.activePage);

  const hint = scene.add
    .text(
      GAME.width / 2,
      scaleUiY(panelLayout.hintY),
      "4×2 night bar — 8 slots, same order as defense. Labels name each spell. Tap or drag bright pool icons on; tap again to remove. Dim = already on bar; faded = coming soon. Long-press a filled slot for auto-cast (yellow ring).",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(13)}px`,
        color: PALETTE_CSS.zinc400,
        align: "center",
        wordWrap: { width: GAME.width - scaleUiX(36) },
      }),
    )
    .setOrigin(0.5, 0);
  root.add(hint);

  const barGrid = TOWN_SPELL_SORT_BAR;
  const barCell = barGrid.slotSizePx;
  const barGap = barGrid.slotGapPx;
  const barRowGap = barGrid.rowGapPx;
  const gridTop = scaleUiY(panelLayout.barGridTopY);
  const gridW =
    barGrid.columnCount * barCell + (barGrid.columnCount - 1) * barGap;
  const gridLeft = GAME.width / 2 - gridW / 2 + barCell / 2;

  for (let i = 0; i < SPELL_BAR.slotCount; i++) {
    const col = i % barGrid.columnCount;
    const row = Math.floor(i / barGrid.columnCount);
    const x = gridLeft + col * (barCell + barGap);
    const y = gridTop + row * (barCell + barRowGap);
    const frame = scene.add
      .rectangle(x, y, barCell, barCell, PALETTE.indigo950, 0.92)
      .setStrokeStyle(2, PALETTE.indigo500);
    frame.setInteractive({ useHandCursor: true });

    const autoBorder = scene.add
      .rectangle(x, y, barCell, barCell)
      .setStrokeStyle(
        barGrid.autoCastBorderWidthPx,
        barGrid.autoCastBorderColor,
        1,
      )
      .setFillStyle(PALETTE.black, 0)
      .setVisible(autoCastFlagsForSlots(slots, autoCastSpellIds)[i] ?? false);

    const slotIndex = i;
    bindTapOrLongPress(
      scene,
      frame,
      {
        onTap: () => handlers.onSlotTap(slotIndex),
        onLongPress: () => handlers.onSlotLongPress(slotIndex),
        longPressMs: barGrid.longPressMs,
      },
      {
        bg: frame,
        colors: { rest: PALETTE.indigo950, pressed: 0x2e2b5b },
      },
    );

    const icon = scene.add
      .image(x, y, "spell_icon_fire_bolt")
      .setVisible(false);
    const nameLabel = scene.add
      .text(
        x,
        y + barCell * 0.36,
        "",
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(SLOT_NAME_FONT_PX)}px`,
          color: PALETTE_CSS.zinc200,
        }),
      )
      .setOrigin(0.5, 0);
    const indexLabel = scene.add
      .text(
        x,
        y,
        `${i + 1}`,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(22)}px`,
          color: PALETTE_CSS.indigo500,
        }),
      )
      .setOrigin(0.5);

    slotViews.push({ frame, icon, nameLabel, indexLabel, autoBorder });
    // Auto-cast ring drawn above the icon so it is not covered.
    root.add([frame, icon, nameLabel, indexLabel, autoBorder]);
  }

  const barRows =
    barGrid.rowCount > 0
      ? barGrid.rowCount
      : Math.ceil(SPELL_BAR.slotCount / barGrid.columnCount);
  const barBottom = gridTop + barRows * barCell + (barRows - 1) * barRowGap;
  // The selected-slot card sits between the bar and the school chips, so the
  // pool and footer below it move down by the card's fixed height.
  const cardLayer = scene.add.container(0, 0);
  root.add(cardLayer);
  const cardTop = barBottom + scaleUiY(panelLayout.cardTopGapY);
  const renderCard = (card: SpellCardRender): void =>
    renderSpellCard(scene, cardLayer, cardTop, card);
  const chipRowY =
    cardTop +
    scaleUiY(SPELL_CARD_LAYOUT.height) +
    scaleUiY(CHIP_ROW_BELOW_BAR_PX);
  const poolHeaderY =
    chipRowY + scaleUiY(CHIP_HEIGHT_PX) + scaleUiY(CHIP_TO_POOL_HEADER_PX);

  const chipLayer = scene.add.container(0, 0);
  root.add(chipLayer);
  const poolHeader = scene.add
    .text(
      GAME.width / 2,
      poolHeaderY,
      "",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(16)}px`,
        color: PALETTE_CSS.zinc300,
      }),
    )
    .setOrigin(0.5);
  root.add(poolHeader);
  const poolLayer = scene.add.container(0, 0);
  root.add(poolLayer);

  const catalog = townSpellPoolCatalog();
  const poolCell = scaleUiX(44);
  const poolGap = scaleUiX(4);
  const poolTop = poolHeaderY + scaleUiY(panelLayout.poolHeaderToGridGapY);
  const poolGrid: SpellPoolGrid = {
    columns: POOL_COLUMNS,
    cell: poolCell,
    gap: poolGap,
    rowStride: poolCell + scaleUiY(POOL_LABEL_BELOW_ICON_Y),
    left:
      GAME.width / 2 -
      (POOL_COLUMNS * poolCell + (POOL_COLUMNS - 1) * poolGap) / 2 +
      poolCell / 2,
    top: poolTop,
  };

  const renderPool = (filter: SpellPoolFilter): PoolChip[] => {
    renderSpellPoolSchoolChips(scene, chipLayer, {
      catalog,
      filter,
      y: chipRowY,
      onSelect: (next) => handlers.onSchoolFilter(next),
    });
    const spells = filterSpellsByPoolSchool(catalog, filter);
    poolHeader.setText(poolLabel(spells.length));
    return renderSpellPoolGrid(
      scene,
      poolLayer,
      spells,
      handlers.onPoolPointerDown,
      poolGrid,
    );
  };
  const poolChips = renderPool("all");

  // Footer height follows the whole catalog so a school filter does not move it.
  const poolRows = Math.ceil(catalog.length / POOL_COLUMNS);
  const footerY =
    poolTop +
    poolRows * poolGrid.rowStride +
    scaleUiY(panelLayout.doneBelowPoolGapY);
  const footerBtnY = Math.min(footerY, GAME.height - scaleUiY(56));
  const footerBtnW = scaleUiX(panelLayout.footerButtonWidthPx);
  const footerBtnH = scaleUiY(44);
  const footerGap = scaleUiX(panelLayout.footerButtonGapPx);
  const footerRowW = footerBtnW * 2 + footerGap;
  const clearAllX = GAME.width / 2 - footerRowW / 2 + footerBtnW / 2;
  const doneX = GAME.width / 2 + footerRowW / 2 - footerBtnW / 2;

  const clearAllBtn = createTouchButton(
    scene,
    clearAllX,
    footerBtnY,
    "Clear all",
    () => handlers.onClearAll(),
    {
      width: footerBtnW,
      height: footerBtnH,
      depth: 510,
      fontSize: `${scaleUiX(14)}px`,
      fillColor: PALETTE.zinc600,
      strokeColor: PALETTE.zinc400,
    },
  );
  const doneBtn = createTouchButton(
    scene,
    doneX,
    footerBtnY,
    "Done",
    () => handlers.onDone(),
    { width: footerBtnW, height: footerBtnH, depth: 510 },
  );
  root.add(clearAllBtn.container);
  root.add(doneBtn.container);

  return {
    slotViews,
    poolChips,
    pageTabs,
    clearAllBtn,
    doneBtn,
    renderPool,
    renderPageTabs,
    renderCard,
  };
}

function poolLabel(count: number): string {
  return `Spell pool (${count})`;
}

/** Pool order: ready spells first, then alphabetical. */
function townSpellPoolCatalog(): SpellDefinition[] {
  return [...getSpellCatalog()].sort((a, b) => {
    const aReady = isSpellPoolSelectable(a);
    const bReady = isSpellPoolSelectable(b);
    if (aReady !== bReady) return aReady ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export type SpellPoolChipRow = {
  catalog: readonly SpellDefinition[];
  filter: SpellPoolFilter;
  /** Chip row centre, in game coords. */
  y: number;
  onSelect(filter: SpellPoolFilter): void;
};

/** School chips above the pool; the active one is filled in. */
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
      scaleUiX(CHIP_SIDE_MARGIN_PX) * 2 -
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
        selected ? PALETTE.indigo500 : PALETTE.indigo950,
        selected ? 1 : 0.9,
      )
      .setStrokeStyle(1, selected ? PALETTE.indigo400 : PALETTE.indigo500);
    const text = scene.add
      .text(
        x,
        y,
        label,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(9)}px`,
          color: selected ? PALETTE_CSS.zinc100 : PALETTE_CSS.zinc300,
        }),
      )
      .setOrigin(0.5);
    pill.setInteractive({ useHandCursor: true });
    pill.on("pointerdown", () => row.onSelect(option));
    layer.add([pill, text]);
  });
}

/** Fills `layer` with the given spells, in `grid` order. */
function renderSpellPoolGrid(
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
    const y = grid.top + Math.floor(index / grid.columns) * grid.rowStride;
    const poolSelectable = isSpellPoolSelectable(def);
    const frame = scene.add
      .rectangle(
        x,
        y,
        grid.cell,
        grid.cell,
        poolSelectable ? PALETTE.indigo900 : PALETTE.zinc800,
        poolSelectable ? 1 : 0.85,
      )
      .setStrokeStyle(2, poolSelectable ? PALETTE.indigo400 : PALETTE.zinc600);
    const icon = tryAddSpellIcon(scene, x, y, def, grid.cell);
    const nameLabel = scene.add
      .text(
        x,
        y + grid.cell / 2 + scaleUiY(4),
        poolLabelText(def),
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(POOL_NAME_FONT_PX)}px`,
          color: poolSelectable ? PALETTE_CSS.zinc200 : PALETTE_CSS.zinc500,
        }),
      )
      .setOrigin(0.5, 0);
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
    if (icon) layer.add(icon);
    layer.add(nameLabel);
  });
  return chips;
}

/** Pool captions share a ~67px cell, so long names are cut with an ellipsis. */
function poolLabelText(def: SpellDefinition): string {
  const label = def.shortLabel || def.name;
  return label.length > 7 ? `${label.slice(0, 6)}\u2026` : label;
}

function tryAddSpellIcon(
  scene: Phaser.Scene,
  x: number,
  y: number,
  def: SpellDefinition,
  cell: number,
): Phaser.GameObjects.Image | null {
  const key = spellIconTextureKey(def.id);
  if (!scene.textures.exists(key)) return null;
  const pad = Math.round(cell * 0.1);
  const size = cell - pad;
  const icon = scene.add.image(x, y, key).setDisplaySize(size, size);
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  return icon;
}
