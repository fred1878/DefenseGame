import { spellSheetLabel } from "./spellBarLabels";
import type Phaser from "phaser";
import {
  GAME,
  SPELL_BAR,
  TOWN_SPELL_SORT_BAR,
  TOWN_SPELL_SORT_PANEL,
} from "../../config";
import { PARCHMENT_TEXTURE } from "../../content/parchment";
import { autoCastFlagsForSlots } from "../../content/spellBarAutoCast";
import {
  filterSpellsByPoolSchool,
  type SpellPoolFilter,
} from "../../content/spellPoolSchools";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import {
  SPELL_BAR_PAGE_NUMERALS,
  type SpellBarPage,
  type SpellBarPages,
} from "../../content/spellBarPages";
import {
  bindTapOrLongPress,
  type createTouchButton,
} from "../touch/touchButton";
import {
  renderSpellBarPageTabs,
  type PageTabView,
} from "./SpellBarSortPageTabs";
import { renderSpellCard, type SpellCardRender } from "./SpellBarSortSpellCard";
import {
  PARCHMENT,
  PARCHMENT_CSS,
  addPaperBox,
  addParchmentDeskSheet,
} from "./spellBarParchment";
import {
  CHIP_HEIGHT_PX,
  PANEL_SIDE_MARGIN_PX,
  renderPoolHeader,
  parchmentButton,
  renderSpellPoolSchoolChips,
  renderSpellPoolGrid,
  townSpellPoolCatalog,
  type PoolChip,
  type SpellPoolGrid,
  type SpellBarSortPanelHandlers,
} from "./spellBarPoolParts";
import {
  SLOT_NAME_STRIP_PAD_Y_PX,
  addAutoCastFrame,
  addSlotFrame,
  updateSlotFrame,
  type SlotView,
} from "./spellBarSlotFrames";

export type { SlotView } from "./spellBarSlotFrames";

const POOL_COLUMNS = 8;

/** Rows the pool is always laid out for; the card takes the height above them. */
const POOL_ROWS = 3;

const SLOT_NAME_FONT_PX = 10;

/** Clear space between the slot name and the frame's bottom border. */
const SLOT_NAME_BOTTOM_PAD_PX = 3;

const POOL_LABEL_BELOW_ICON_Y = 16;

/** Clear space between the pool's last row and the footer buttons. */
const POOL_TO_FOOTER_GAP_Y = 10;

/** Paper around the bar grid: inner gap only, the slots do not move. */
const BAR_PLATE_SIDE_PAD_PX = 24;

const BAR_PLATE_TOP_PAD_PX = 24;

const BAR_PLATE_BOTTOM_PAD_PX = 24;

/** Page grain: the sheet's whole surface carries the paper's fibre. */
const PAGE_GRAIN_ALPHA = 0.75;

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

export {
  SLOT_NAME_STRIP_PAD_Y_PX,
  fitSlotNameStrip,
  addAutoCastFrame,
  addSlotFrame,
  updateSlotFrame,
} from "./spellBarSlotFrames";
export {
  CHIP_HEIGHT_PX,
  PANEL_SIDE_MARGIN_PX,
  renderPoolHeader,
  parchmentButton,
  renderSpellPoolSchoolChips,
  renderSpellPoolGrid,
  townSpellPoolCatalog,
} from "./spellBarPoolParts";
export type {
  PoolChip,
  SpellPoolGrid,
  SpellBarSortPanelHandlers,
  SpellPoolChipRow,
} from "./spellBarPoolParts";
