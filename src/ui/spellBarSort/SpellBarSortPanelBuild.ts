import Phaser from "phaser";
import {
  GAME,
  SPELL_BAR,
  TOWN_SPELL_SORT_BAR,
  TOWN_SPELL_SORT_PANEL,
} from "../../config";
import { spellIconTextureKey } from "../../content/assets";
import {
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
  type ParchmentTexture,
} from "../../content/parchment";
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
import {
  PARCHMENT,
  PARCHMENT_CSS,
  addPaperBox,
  addPaperGrain,
  addParchmentDeskSheet,
} from "./spellBarParchment";
import { spellSheetLabel, type SpellSheetLabel } from "./spellBarLabels";

export type SlotView = {
  frame: Phaser.GameObjects.Rectangle;
  /** Parchment corner art over the frame, swapped with the selection. */
  frameArt: Phaser.GameObjects.GameObject | null;
  icon: Phaser.GameObjects.Image;
  /** Light paper tag under the name, so it reads over any icon. */
  nameStrip: Phaser.GameObjects.Rectangle;
  nameLabel: SpellSheetLabel;
  indexLabel: SpellSheetLabel;
  /** Gilt parchment frame over the icon, or a flat stroke when that art is missing. */
  autoBorder: Phaser.GameObjects.Rectangle | Phaser.GameObjects.NineSlice;
};

export type PoolChip = {
  spellId: SpellId;
  poolSelectable: boolean;
  frame: Phaser.GameObjects.Rectangle;
  icon: Phaser.GameObjects.Image | null;
  nameLabel: SpellSheetLabel;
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
/** Rows the pool is always laid out for; the card takes the height above them. */
const POOL_ROWS = 3;
const SLOT_NAME_FONT_PX = 10;
/** Clear space between the slot name and the frame's bottom border. */
const SLOT_NAME_BOTTOM_PAD_PX = 3;
/** Paper tag behind the slot name: horizontal and vertical overhang. */
const SLOT_NAME_STRIP_PAD_X_PX = 3;
const SLOT_NAME_STRIP_PAD_Y_PX = 1;
const POOL_NAME_FONT_PX = 7;
const POOL_LABEL_BELOW_ICON_Y = 16;
/** Clear space between the pool's last row and the footer buttons. */
const POOL_TO_FOOTER_GAP_Y = 10;
/**
 * Content margin, in 844-tall design units: wide enough to clear the sheet's
 * desk strip and torn edge (`PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX`), so
 * no chip, tab or card sits on the page border.
 */
const PANEL_SIDE_MARGIN_PX = 15;
/** School chips sit between the card and the pool header. */
const CHIP_HEIGHT_PX = 22;
const CHIP_GAP_PX = 3;
/** Room for the pool header's page arrows on the right of the sheet. */
const CARD_SIDE_MARGIN_PX = 15;
/** Paper around the bar grid: inner gap only, the slots do not move. */
const BAR_PLATE_SIDE_PAD_PX = 24;
const BAR_PLATE_TOP_PAD_PX = 24;
const BAR_PLATE_BOTTOM_PAD_PX = 24;
/** Page grain: the sheet's whole surface carries the paper's fibre. */
const PAGE_GRAIN_ALPHA = 0.75;
/** Chip grain: the school pills get their own finer tile, over the page. */
const CHIP_GRAIN_ALPHA = 0.55;
/** Pool-cell grain: coarser tile, so 44 px cells still read as paper. */
const POOL_GRAIN_ALPHA = 0.6;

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

export type SpellBarSortPanelUi = {
  slotViews: SlotView[];
  pageTabs: PageTabView[];
  clearAllBtn: ReturnType<typeof createTouchButton>;
  doneBtn: ReturnType<typeof createTouchButton>;
  /** Rebuilds the chips, pool and count for `filter` (and `page`); returns them. */
  renderPool(filter: SpellPoolFilter, page?: number): PoolChip[];
  /** Chips currently drawn. */
  poolChips(): PoolChip[];
  /** Centre of the school chips, in panel space: fixed, the card cannot move it. */
  chipCenterY(): number;
  /** Top of the pool grid, in panel space: fixed, the card cannot move it. */
  poolTopY(): number;
  /** Page of the pool the chips show (0-based). */
  poolPage(): number;
  /** Rebuilds the loadout tabs; returns the new tab views. */
  renderPageTabs(pages: readonly SpellBarPage[], active: number): PageTabView[];
  /** Rebuilds the selected slot's card inside its reserved band. */
  renderCard(card: SpellCardRender): void;
  /** Which slot the parchment frame marks as selected. */
  setSelectedSlot(slotIndex: number): void;
  /** Which slots show the gilt auto-cast frame. */
  setAutoCastFlags(flags: readonly boolean[]): void;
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

  // --- the page, as a parchment sheet lying on a desk ----------------------
  for (const part of addParchmentDeskSheet(scene, GAME.width, GAME.height, {
    alpha: PAGE_GRAIN_ALPHA,
  })) {
    root.add(part);
  }

  // The first label of the open, and the largest: it bakes the shared atlas
  // every smaller label on the sheet then draws from.
  const title = spellSheetLabel(
    scene,
    root,
    GAME.width / 2,
    scaleUiY(panelLayout.titleY),
    "Spell bar",
    {
      size: scaleUiX(24),
      color: PARCHMENT_CSS.ink,
      originX: 0.5,
      originY: 0.5,
    },
  );
  root.add(title.obj);

  const pageTabLayer = scene.add.container(0, 0);
  root.add(pageTabLayer);
  const renderPageTabs = (
    pages: readonly SpellBarPage[],
    active: number,
  ): PageTabView[] =>
    renderSpellBarPageTabs(scene, pageTabLayer, {
      tabs: pages.map((page, index) => ({
        numeral: `Page ${SPELL_BAR_PAGE_NUMERALS[index] ?? index + 1}`,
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
    // Lighter sheet than the page: the bar reads as its own paper on top.
    PARCHMENT_TEXTURE.paperLight,
    { variant: "light", offsetX: 37, offsetY: 13 },
  )) {
    root.add(part);
  }

  let autoOn = autoCastFlagsForSlots(slots, autoCastSpellIds);
  for (let i = 0; i < SPELL_BAR.slotCount; i++) {
    const col = i % barGrid.columnCount;
    const row = Math.floor(i / barGrid.columnCount);
    const x = gridLeft + col * (barCell + barGap);
    const y = gridTop + row * (barCell + barRowGap);
    const frame = scene.add
      .rectangle(x, y, barCell, barCell, PARCHMENT.paperPanel, 1)
      .setStrokeStyle(1, PARCHMENT.paper3);
    frame.setInteractive({ useHandCursor: true });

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
    frame.on("pointerdown", (pointer: Phaser.Input.Pointer) =>
      handlers.onSlotPointerDown(slotIndex, pointer),
    );

    // Slot 0 is the selection the panel opens on.
    const auto = autoOn[i] === true;
    const frameArt = addSlotFrame(scene, x, y, barCell, i === 0);
    // Over the icon: the slot frame sits under the art, so a recolor would not show.
    const autoBorder = addAutoCastFrame(scene, x, y, barCell, auto);
    const icon = scene.add
      .image(x, y, "spell_icon_fire_bolt")
      .setVisible(false);
    // Sits on the icon like the mockup's slot label, but bottom-anchored inside
    // the frame so a long name never crosses the slot's border.
    const nameLabel = spellSheetLabel(
      scene,
      root,
      x,
      y + barCell / 2 - scaleUiY(SLOT_NAME_BOTTOM_PAD_PX),
      "",
      {
        size: scaleUiX(SLOT_NAME_FONT_PX),
        color: PARCHMENT_CSS.ink2,
        originX: 0.5,
        originY: 1,
      },
    );
    // A light tag under the name: the slots sit on artwork, so the name needs
    // its own paper to read against whatever icon is behind it.
    const nameStrip = scene.add
      .rectangle(
        nameLabel.x,
        nameLabel.y,
        scaleUiX(10),
        nameLabel.height() + scaleUiY(SLOT_NAME_STRIP_PAD_Y_PX * 2),
        PARCHMENT.paperLight,
        0.96,
      )
      .setOrigin(0.5, 1)
      .setStrokeStyle(1, PARCHMENT.paper3, 0.45)
      .setVisible(false);
    const indexLabel = spellSheetLabel(scene, root, x, y, `${i + 1}`, {
      size: scaleUiX(22),
      color: PARCHMENT_CSS.paper3,
      originX: 0.5,
      originY: 0.5,
    });

    slotViews.push({
      frame,
      frameArt,
      icon,
      nameStrip,
      nameLabel,
      indexLabel,
      autoBorder,
    });
    root.add([frame]);
    if (frameArt) root.add(frameArt);
    root.add([icon, autoBorder, nameStrip, nameLabel.obj, indexLabel.obj]);
  }

  // --- the selected slot's card, in the band the chips and pool hang from --
  const cardLayer = scene.add.container(0, 0);
  root.add(cardLayer);
  // Measured from the paper, so the roomier plate does not crowd the card.
  const cardTop = plateBottomY + scaleUiY(panelLayout.cardTopGapY);

  const catalog = townSpellPoolCatalog();
  const poolGap = scaleUiX(4);
  // Cells are sized to the content box, so the pool can never run onto the
  // sheet's torn edge however wide the side margins get.
  const poolSide = scaleUiX(PANEL_SIDE_MARGIN_PX);
  const poolCell = Math.floor(
    (GAME.width - poolSide * 2 - (POOL_COLUMNS - 1) * poolGap) / POOL_COLUMNS,
  );
  const poolGrid: SpellPoolGrid = {
    columns: POOL_COLUMNS,
    cell: poolCell,
    gap: poolGap,
    rowStride: poolCell + scaleUiY(POOL_LABEL_BELOW_ICON_Y),
    left: poolSide + poolCell / 2,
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
  /** Lowest the pool may draw: the footer buttons, less a clear gap. */
  const poolBottomLimit =
    footerBtnY - footerBtnH / 2 - scaleUiY(POOL_TO_FOOTER_GAP_Y);

  /** Card top to pool top: the chips row and the pool's header, all fixed. */
  const cardTopToPoolTopY =
    scaleUiY(panelLayout.cardToChipsGapY) +
    scaleUiY(CHIP_HEIGHT_PX) +
    scaleUiY(panelLayout.chipToPoolHeaderGapY) +
    scaleUiY(panelLayout.poolHeaderToGridGapY);
  /** The pool's rows plus the gaps between them, which is what it claims. */
  const poolGridHeight = POOL_ROWS * poolGrid.rowStride - poolGap;
  /**
   * Room the card gets whatever it draws. The pool claims its rows first and
   * the card takes what is left above them: a card that grows a stat row or a
   * build box shrinks inside the band instead of pushing the chips and the pool
   * down, and the band never has to be re-measured against the tallest card in
   * the catalog. Past the band the card drops what does not fit.
   */
  const cardBand = Math.max(
    scaleUiY(panelLayout.cardBandMinHeightPx),
    poolBottomLimit - poolGridHeight - cardTop - cardTopToPoolTopY,
  );

  const chipLayer = scene.add.container(0, 0);
  root.add(chipLayer);
  const headerLayer = scene.add.container(0, 0);
  root.add(headerLayer);
  const poolLayer = scene.add.container(0, 0);
  root.add(poolLayer);

  const chipTopY = (): number =>
    cardTop + cardBand + scaleUiY(panelLayout.cardToChipsGapY);
  /** Chips are centred on their layer row, hence the half height. */
  const chipY = (): number => chipTopY() + scaleUiY(CHIP_HEIGHT_PX) / 2;
  const headerY = (): number =>
    chipTopY() +
    scaleUiY(CHIP_HEIGHT_PX) +
    scaleUiY(panelLayout.chipToPoolHeaderGapY);
  const poolTopY = (): number =>
    headerY() + scaleUiY(panelLayout.poolHeaderToGridGapY);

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
  let currentPage = 0;

  /**
   * Rows the pool can lay out. The band paid for `POOL_ROWS`; a panel too short
   * for them fits fewer rather than running the pool into the footer.
   */
  const rowsThatFit = (): number =>
    Math.max(
      1,
      Math.min(
        POOL_ROWS,
        Math.floor(
          (poolBottomLimit - poolTopY() + poolGap) / poolGrid.rowStride,
        ),
      ),
    );

  const renderPool = (filter: SpellPoolFilter, page = 0): PoolChip[] => {
    const spells = filterSpellsByPoolSchool(catalog, filter);
    const rows = rowsThatFit();
    const capacity = rows * POOL_COLUMNS;
    const pages = Math.max(1, Math.ceil(spells.length / capacity));
    currentPage = Math.min(Math.max(0, page), pages - 1);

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
    // Clamped to the band: a taller card trims its own build box instead of
    // moving the chips and the pool under it.
    renderSpellCard(scene, cardLayer, cardTop, card, cardBand);
  };

  let selectedIndex = 0;
  const paintSlotFrames = (): void => {
    slotViews.forEach((view, index) => {
      const selected = index === selectedIndex;
      const auto = autoOn[index] === true;
      if (view.frameArt) {
        // The wax frame is the selection. Auto-cast is its own gilt frame,
        // drawn over the icon, so this art stays the idle or selected frame.
        updateSlotFrame(scene, view.frameArt, selected);
      } else {
        view.frame.setStrokeStyle(
          selected ? 2 : 1,
          selected ? PARCHMENT.wax : PARCHMENT.paper3,
        );
      }
      view.autoBorder.setVisible(auto);
    });
  };

  const setSelectedSlot = (slotIndex: number): void => {
    selectedIndex = slotIndex;
    paintSlotFrames();
  };

  const setAutoCastFlags = (flags: readonly boolean[]): void => {
    autoOn = flags.slice();
    paintSlotFrames();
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
    chipCenterY: chipY,
    poolTopY,
    setSelectedSlot,
    setAutoCastFlags,
  };
}

/**
 * Fits a slot's paper tag to its name and hides it while the slot is empty, so
 * the name always sits on paper instead of on whatever icon is behind it.
 */
export function fitSlotNameStrip(view: SlotView, name: string): void {
  const { nameLabel, nameStrip } = view;
  if (!nameLabel.visible || !name.trim()) {
    nameStrip.setVisible(false);
    return;
  }
  const padX = scaleUiX(SLOT_NAME_STRIP_PAD_X_PX);
  const padY = scaleUiY(SLOT_NAME_STRIP_PAD_Y_PX);
  nameStrip
    .setDisplaySize(
      Math.min(
        view.frame.width - scaleUiX(6),
        Math.ceil(nameLabel.width() || 0) + padX * 2,
      ),
      Math.ceil(nameLabel.height() || 0) + padY * 2,
    )
    .setPosition(nameLabel.x, nameLabel.y + padY)
    .setVisible(true);
}

/**
 * The auto-cast border: the slot's own corner frame, gilt, with a clear
 * centre so it draws over the icon. A flat stroke stands in when the texture
 * or nine-slice is missing.
 */
function addAutoCastFrame(
  scene: Phaser.Scene,
  x: number,
  y: number,
  cell: number,
  visible: boolean,
): Phaser.GameObjects.Rectangle | Phaser.GameObjects.NineSlice {
  const key = PARCHMENT_TEXTURE.slotAuto;
  if (scene.textures?.exists?.(key) && scene.add?.nineslice) {
    const { inset } = PARCHMENT_SLICE[key];
    return scene.add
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
      .setOrigin(0, 0)
      .setVisible(visible);
  }
  return addAutoCastFallback(scene, x, y, cell, visible);
}

function addAutoCastFallback(
  scene: Phaser.Scene,
  x: number,
  y: number,
  cell: number,
  visible: boolean,
): Phaser.GameObjects.Rectangle {
  const inset = 4;
  return scene.add
    .rectangle(x, y, cell - inset * 2, cell - inset * 2)
    .setStrokeStyle(scaleUiX(2), PARCHMENT.brass, 1)
    .setFillStyle(0x000000, 0)
    .setVisible(visible);
}

/** Parchment corner art for a bar slot; null when the texture is missing. */
function addSlotFrame(
  scene: Phaser.Scene,
  x: number,
  y: number,
  cell: number,
  selected: boolean,
): Phaser.GameObjects.GameObject | null {
  const key = slotFrameKey(selected);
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

function slotFrameKey(selected: boolean): ParchmentTexture {
  return selected ? PARCHMENT_TEXTURE.slotSelected : PARCHMENT_TEXTURE.slot;
}

function updateSlotFrame(
  scene: Phaser.Scene,
  art: Phaser.GameObjects.GameObject,
  selected: boolean,
): void {
  const ns = art as Phaser.GameObjects.NineSlice;
  if (typeof ns.setTexture !== "function") return;
  const key = slotFrameKey(selected);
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
function townSpellPoolCatalog(): SpellDefinition[] {
  return [...getSpellCatalog()].sort((a, b) => {
    const aReady = isSpellPoolSelectable(a);
    const bReady = isSpellPoolSelectable(b);
    if (aReady !== bReady) return aReady ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
