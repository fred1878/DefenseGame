import Phaser from "phaser";
import {
  GAME,
  SPELL_BAR,
  TOWN_SPELL_SORT_BAR,
  TOWN_SPELL_SORT_PANEL,
} from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import { PARCHMENT_SLICE, PARCHMENT_TEXTURE } from "../../content/parchment";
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
import { renderSpellCard, type SpellCardRender } from "./SpellBarSortSpellCard";
import { PARCHMENT, PARCHMENT_CSS, addPaperBox } from "./spellBarParchment";

export type SlotView = {
  frame: Phaser.GameObjects.Rectangle;
  /** Parchment corner art over the frame, swapped with the selection. */
  frameArt: Phaser.GameObjects.GameObject | null;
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
};

// Eight columns keep the pool three rows tall now the card sits above it.
const POOL_COLUMNS = 8;
/** Never give the pool more than four rows, however short the card is. */
const POOL_MAX_ROWS = 4;
const SLOT_NAME_FONT_PX = 10;
const POOL_NAME_FONT_PX = 7;
const POOL_LABEL_BELOW_ICON_Y = 16;
/** School chips sit between the card and the pool header. */
const CHIP_SIDE_MARGIN_PX = 10;
const CHIP_HEIGHT_PX = 22;
const CHIP_GAP_PX = 3;
const CHIP_TO_POOL_HEADER_PX = 16;
const CARD_SIDE_MARGIN_PX = 8;
/** Paper around the bar grid: inner gap only, the slots do not move. */
const BAR_PLATE_SIDE_PAD_PX = 22;
const BAR_PLATE_TOP_PAD_PX = 30;
const BAR_PLATE_BOTTOM_PAD_PX = 16;

export type SpellBarSortPanelHandlers = {
  onSlotTap(slotIndex: number): void;
  onSlotLongPress(slotIndex: number): void;
  onPoolPointerDown(spellId: SpellId, pointer: Phaser.Input.Pointer): void;
  onSchoolFilter(filter: SpellPoolFilter): void;
  onPageTap(index: number): void;
  /** Pool pagination: +1 / -1 page; the panel owns which page is showing. */
  onPoolPage(delta: number): void;
  onClearAll(): void;
  onDone(): void;
};

export type SpellBarSortPanelUi = {
  slotViews: SlotView[];
  pageTabs: PageTabView[];
  clearAllBtn: ReturnType<typeof createTouchButton>;
  doneBtn: ReturnType<typeof createTouchButton>;
  /** Rebuilds the chips, pool and count for `filter` (and `page`); returns them. */
  renderPool(filter: SpellPoolFilter, page?: number): PoolChip[];
  /** Chips currently drawn: a card-height change can resize the pool page. */
  poolChips(): PoolChip[];
  /** Page of the pool the chips show (0-based). */
  poolPage(): number;
  /** Rebuilds the loadout tabs; returns the new tab views. */
  renderPageTabs(pages: readonly SpellBarPage[], active: number): PageTabView[];
  /** Rebuilds the selected slot's card; may re-lay the pool under it. */
  renderCard(card: SpellCardRender): void;
  /** Which slot the parchment frame marks as selected. */
  setSelectedSlot(slotIndex: number): void;
};

/**
 * Builds the spell sort overlay contents (parchment page, loadout tabs, 4×2 bar,
 * the selected slot's card, school chips, the paginated spell pool and the
 * Clear all / Done footer) into `root`, in the original creation order.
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

  // --- parchment page ------------------------------------------------------
  const pageWidth = GAME.width;
  root.add(
    scene.add
      .rectangle(0, 0, pageWidth, GAME.height, PARCHMENT.paper, 1)
      .setOrigin(0, 0),
  );
  root.add(
    scene.add
      .rectangle(0, 0, pageWidth, GAME.height, PARCHMENT.paperPanel, 0.35)
      .setOrigin(0, 0),
  );

  const title = scene.add
    .text(
      GAME.width / 2,
      scaleUiY(panelLayout.titleY),
      "Spell bar",
      uiTextStyle(scene, {
        fontSize: `${scaleUiX(24)}px`,
        color: PARCHMENT_CSS.ink,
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

  // --- bar grid on its own parchment panel ---------------------------------
  const barGrid = TOWN_SPELL_SORT_BAR;
  const barCell = barGrid.slotSizePx;
  const barGap = barGrid.slotGapPx;
  const barRowGap = barGrid.rowGapPx;
  const gridTop = scaleUiY(panelLayout.barGridTopY);
  const gridW =
    barGrid.columnCount * barCell + (barGrid.columnCount - 1) * barGap;
  const gridLeft = GAME.width / 2 - gridW / 2 + barCell / 2;
  const barRows =
    barGrid.rowCount > 0
      ? barGrid.rowCount
      : Math.ceil(SPELL_BAR.slotCount / barGrid.columnCount);
  const barTop = gridTop - barCell / 2;
  const barBottom =
    gridTop + (barRows - 1) * (barCell + barRowGap) + barCell / 2;

  // The plate is padding around the untouched slot grid: widening it only
  // grows the paper, never the icons.
  const plateW = gridW + scaleUiX(BAR_PLATE_SIDE_PAD_PX * 2);
  const plateTop = barTop - scaleUiY(BAR_PLATE_TOP_PAD_PX);
  const plateBottomY = barBottom + scaleUiY(BAR_PLATE_BOTTOM_PAD_PX);
  for (const part of addPaperBox(
    scene,
    GAME.width / 2 - plateW / 2,
    plateTop,
    plateW,
    plateBottomY - plateTop,
  )) {
    root.add(part);
  }

  for (let i = 0; i < SPELL_BAR.slotCount; i++) {
    const col = i % barGrid.columnCount;
    const row = Math.floor(i / barGrid.columnCount);
    const x = gridLeft + col * (barCell + barGap);
    const y = gridTop + row * (barCell + barRowGap);
    const frame = scene.add
      .rectangle(x, y, barCell, barCell, PARCHMENT.paperPanel, 1)
      .setStrokeStyle(1, PARCHMENT.paper3);
    frame.setInteractive({ useHandCursor: true });

    const autoBorder = scene.add
      .rectangle(x, y, barCell, barCell)
      .setStrokeStyle(barGrid.autoCastBorderWidthPx, PARCHMENT.waxBright, 1)
      .setFillStyle(0x000000, 0)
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
        colors: { rest: PARCHMENT.paperPanel, pressed: PARCHMENT.paper2 },
      },
    );

    const frameArt = addSlotFrame(scene, x, y, barCell, false);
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
          color: PARCHMENT_CSS.ink2,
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
          color: PARCHMENT_CSS.paper3,
        }),
      )
      .setOrigin(0.5);

    slotViews.push({
      frame,
      frameArt,
      icon,
      nameLabel,
      indexLabel,
      autoBorder,
    });
    // Auto-cast ring drawn above the icon so it is not covered.
    root.add([frame]);
    if (frameArt) root.add(frameArt);
    root.add([icon, nameLabel, indexLabel, autoBorder]);
  }

  // --- the selected slot's card, and everything that follows its height ----
  const cardLayer = scene.add.container(0, 0);
  root.add(cardLayer);
  // Measured from the paper, so the roomier plate does not crowd the card.
  const cardTop = plateBottomY + scaleUiY(panelLayout.cardTopGapY);
  let cardHeight = 0;

  const chipLayer = scene.add.container(0, 0);
  root.add(chipLayer);
  const headerLayer = scene.add.container(0, 0);
  root.add(headerLayer);
  const poolLayer = scene.add.container(0, 0);
  root.add(poolLayer);

  const chipTopY = (): number =>
    cardTop + cardHeight + scaleUiY(panelLayout.cardToChipsGapY);
  /** Chips are centred on their layer row, hence the half height. */
  const chipY = (): number => chipTopY() + scaleUiY(CHIP_HEIGHT_PX) / 2;
  const headerY = (): number =>
    chipTopY() + scaleUiY(CHIP_HEIGHT_PX) + scaleUiY(CHIP_TO_POOL_HEADER_PX);
  const poolTopY = (): number =>
    headerY() + scaleUiY(panelLayout.poolHeaderToGridGapY);

  const catalog = townSpellPoolCatalog();
  const poolCell = scaleUiX(44);
  const poolGap = scaleUiX(4);
  const poolGrid: SpellPoolGrid = {
    columns: POOL_COLUMNS,
    cell: poolCell,
    gap: poolGap,
    rowStride: poolCell + scaleUiY(POOL_LABEL_BELOW_ICON_Y),
    left:
      GAME.width / 2 -
      (POOL_COLUMNS * poolCell + (POOL_COLUMNS - 1) * poolGap) / 2 +
      poolCell / 2,
  };

  // --- footer --------------------------------------------------------------
  const footerBtnW = scaleUiX(panelLayout.footerButtonWidthPx);
  const footerBtnH = scaleUiY(40);
  const footerGap = scaleUiX(panelLayout.footerButtonGapPx);
  const footerRowW = footerBtnW * 2 + footerGap;
  const footerBtnY =
    GAME.height - scaleUiY(panelLayout.doneBelowPoolGapY) - footerBtnH / 2;
  const clearAllX = GAME.width / 2 - footerRowW / 2 + footerBtnW / 2;
  const doneX = GAME.width / 2 + footerRowW / 2 - footerBtnW / 2;

  const clearAllBtn = parchmentButton(
    scene,
    root,
    clearAllX,
    footerBtnY,
    footerBtnW,
    footerBtnH,
    "Clear all",
    () => handlers.onClearAll(),
    PARCHMENT.paper2,
  );
  const doneBtn = parchmentButton(
    scene,
    root,
    doneX,
    footerBtnY,
    footerBtnW,
    footerBtnH,
    "Done",
    () => handlers.onDone(),
    PARCHMENT.wax,
  );

  // --- pool -----------------------------------------------------------------
  let drawnChips: PoolChip[] = [];
  let currentFilter: SpellPoolFilter = "all";
  let currentPage = 0;
  let currentCapacity = 0;

  const poolBottomLimit = (): number =>
    footerBtnY - footerBtnH / 2 - scaleUiY(10);

  const rowsThatFit = (): number => {
    const available = poolBottomLimit() - poolTopY();
    const rows = Math.floor((available + poolGap) / poolGrid.rowStride);
    return Math.max(1, Math.min(POOL_MAX_ROWS, rows));
  };

  const renderPool = (filter: SpellPoolFilter, page = 0): PoolChip[] => {
    currentFilter = filter;
    const spells = filterSpellsByPoolSchool(catalog, filter);
    const rows = rowsThatFit();
    const capacity = rows * POOL_COLUMNS;
    const pages = Math.max(1, Math.ceil(spells.length / capacity));
    currentPage = Math.min(Math.max(0, page), pages - 1);
    currentCapacity = capacity;

    chipLayer.y = chipY();
    headerLayer.y = headerY();
    poolLayer.y = poolTopY();
    renderSpellPoolSchoolChips(scene, chipLayer, {
      catalog,
      filter,
      y: 0,
      onSelect: (next) => handlers.onSchoolFilter(next),
    });
    renderPoolHeader(scene, headerLayer, {
      count: spells.length,
      page: currentPage,
      pages,
      onPage: (delta) => handlers.onPoolPage(delta),
    });
    const start = currentPage * capacity;
    drawnChips = renderSpellPoolGrid(
      scene,
      poolLayer,
      spells.slice(start, start + capacity),
      handlers.onPoolPointerDown,
      poolGrid,
    );
    return drawnChips;
  };

  const renderCard = (card: SpellCardRender): void => {
    cardHeight = renderSpellCard(scene, cardLayer, cardTop, card);
    const fits = rowsThatFit() * POOL_COLUMNS;
    if (fits !== currentCapacity) {
      // A taller card takes a pool row away: redraw the page it can hold.
      renderPool(currentFilter, currentPage);
    } else {
      chipLayer.y = chipY();
      headerLayer.y = headerY();
      poolLayer.y = poolTopY();
    }
  };

  const setSelectedSlot = (slotIndex: number): void => {
    slotViews.forEach((view, index) => {
      const selected = index === slotIndex;
      view.frame.setStrokeStyle(
        selected ? 2 : 1,
        selected ? PARCHMENT.wax : PARCHMENT.paper3,
      );
      if (view.frameArt) {
        updateSlotFrame(scene, view.frameArt, selected);
      }
    });
  };

  renderPool("all");
  setSelectedSlot(0);

  return {
    slotViews,
    pageTabs,
    clearAllBtn,
    doneBtn,
    renderPool,
    poolChips: () => drawnChips,
    poolPage: () => currentPage,
    renderPageTabs,
    renderCard,
    setSelectedSlot,
  };
}

/** Parchment corner art for a bar slot; null when the texture is missing. */
function addSlotFrame(
  scene: Phaser.Scene,
  x: number,
  y: number,
  cell: number,
  selected: boolean,
): Phaser.GameObjects.GameObject | null {
  const key = selected
    ? PARCHMENT_TEXTURE.slotSelected
    : PARCHMENT_TEXTURE.slot;
  if (!scene.textures?.exists?.(key) || !scene.add?.nineslice) return null;
  const { inset } = PARCHMENT_SLICE[key];
  const ns = scene.add
    .nineslice(
      x - cell / 2,
      y - cell / 2,
      key,
      undefined,
      cell,
      cell,
      inset,
      inset,
      inset,
      inset,
    )
    .setOrigin(0, 0);
  return ns;
}

function updateSlotFrame(
  scene: Phaser.Scene,
  art: Phaser.GameObjects.GameObject,
  selected: boolean,
): void {
  const ns = art as Phaser.GameObjects.NineSlice;
  if (typeof ns.setTexture !== "function") return;
  const key = selected
    ? PARCHMENT_TEXTURE.slotSelected
    : PARCHMENT_TEXTURE.slot;
  if (scene.textures?.exists?.(key)) ns.setTexture(key);
}

type PoolHeaderRow = {
  count: number;
  page: number;
  pages: number;
  onPage(delta: number): void;
};

/** "Known spells (23) · 1/2", with page arrows when the pool runs long. */
function renderPoolHeader(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  row: PoolHeaderRow,
): void {
  layer.removeAll(true);
  const label =
    row.pages > 1
      ? `Known spells (${row.count}) · ${row.page + 1}/${row.pages}`
      : `Known spells (${row.count})`;
  layer.add(
    scene.add
      .text(
        GAME.width / 2,
        0,
        label,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(13)}px`,
          color: PARCHMENT_CSS.ink3,
        }),
      )
      .setOrigin(0.5),
  );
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
function parchmentButton(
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
    scene.add
      .text(
        0,
        0,
        label,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(13)}px`,
          color:
            fill === PARCHMENT.wax
              ? PARCHMENT_CSS.paperPanel
              : PARCHMENT_CSS.ink,
        }),
      )
      .setOrigin(0.5),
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
        selected ? PARCHMENT.paperPanel : PARCHMENT.paper2,
        selected ? 1 : 0.6,
      )
      .setStrokeStyle(1, selected ? PARCHMENT.wax : PARCHMENT.paper3);
    const text = scene.add
      .text(
        x,
        y,
        label,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(9)}px`,
          color: selected ? PARCHMENT_CSS.wax : PARCHMENT_CSS.ink2,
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
    const nameLabel = scene.add
      .text(
        x,
        y + grid.cell / 2 + scaleUiY(3),
        poolLabelText(def),
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(POOL_NAME_FONT_PX)}px`,
          color: poolSelectable ? PARCHMENT_CSS.ink2 : PARCHMENT_CSS.paper3,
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
function townSpellPoolCatalog(): SpellDefinition[] {
  return [...getSpellCatalog()].sort((a, b) => {
    const aReady = isSpellPoolSelectable(a);
    const bReady = isSpellPoolSelectable(b);
    if (aReady !== bReady) return aReady ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
