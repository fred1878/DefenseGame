import type Phaser from "phaser";
import { GAME, TOWN_SPELL_SORT_PANEL } from "../../config";
import { PARCHMENT_SLICE, PARCHMENT_TEXTURE } from "../../content/parchment";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  PARCHMENT,
  PARCHMENT_CSS,
  SHEET_EDGE_TINT,
  addPaperGrain,
  addParchment,
  ageSheetEdgeBlanket,
  multiplyTint,
} from "./spellBarParchment";
import { spellSheetLabel } from "./spellBarLabels";

/** One loadout page tab: its numeral line and its (optional) name. */
export type SpellBarPageTab = {
  numeral: string;
  name: string;
};

export type SpellBarPageTabRow = {
  tabs: readonly SpellBarPageTab[];
  active: number;
  /** Tab row centre, in game coords. */
  y: number;
  /** Every tab press; the panel decides switch vs. rename (double tap). */
  onTap(index: number): void;
};

export type PageTabView = {
  index: number;
  frame: Phaser.GameObjects.Rectangle;
};

const NUMERAL_FONT_PX = 8;
const NAME_FONT_PX = 12;
/** Gap between the numeral line and the name, below the numeral. */
const NUMERAL_TO_NAME_PX = 11;
const TAB_PAD_X_PX = 5;
const TAB_PAD_Y_PX = 3;
/** Grain on the tab face: the paper look the flat face rectangles lack. */
const TAB_GRAIN_ALPHA = 0.7;
/**
 * The sheet's torn border in game px (`inset × scale`). The face is inset by
 * exactly this, so it meets the torn edge directly: no outline drawn inside it,
 * and no sliver of the stretched sheet middle between the two.
 */
const TAB_BORDER_PX =
  PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper].inset *
  PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper].scale;
/**
 * Selected tab shade: a per-channel multiplier that lands the sheet's paper tone
 * (`#e3d29a`) on `PARCHMENT.paper2`, so the torn edge darkens with the face
 * instead of leaving a bright outline around a darker inset.
 */
const TAB_SELECTED_TINT = 0xdccadc;

/** One tab's box, shared by its sheet, its face, its grain and its labels. */
type TabBox = {
  /** Tab centre. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Face inside the sheet's torn edge. */
  insetW: number;
  insetH: number;
  selected: boolean;
  index: number;
};

/**
 * Loadout page tabs above the bar, styled after `mockups/spell-bar-menu`: a
 * paper sheet with its torn edge showing around a grained face, the numeral set
 * in small letter-spaced type over the page name, and the active tab's face
 * darkened. Plain rectangles + `pointerdown`, like the school chips: the row is
 * rebuilt on every switch and rename, and `createTouchButton` only detaches its
 * scene listeners on scene shutdown.
 */
export function renderSpellBarPageTabs(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  row: SpellBarPageTabRow,
): PageTabView[] {
  layer.removeAll(true);
  const layout = TOWN_SPELL_SORT_PANEL;
  // Whole, even pixel sizes keep the face's edge on the sheet's border edge, so
  // no antialiased hairline shows between them.
  const even = (px: number) => Math.round(px) & ~1;
  const gap = Math.round(scaleUiX(layout.pageTabGapPx));
  const height = even(scaleUiY(layout.pageTabHeightPx));
  const width = even(
    (GAME.width -
      scaleUiX(layout.pageTabSideMarginPx) * 2 -
      (row.tabs.length - 1) * gap) /
      row.tabs.length,
  );
  const total = row.tabs.length * width + (row.tabs.length - 1) * gap;
  const left = GAME.width / 2 - total / 2 + width / 2;
  const insetW = width - TAB_BORDER_PX * 2;
  const insetH = height - TAB_BORDER_PX * 2;

  return row.tabs.map((tab, index) => {
    const selected = index === row.active;
    const box: TabBox = {
      x: Math.round(left + index * (width + gap)),
      y: Math.round(row.y),
      width,
      height,
      insetW,
      insetH,
      selected,
      index,
    };
    const view = drawTabFace(scene, layer, box, row.onTap);
    drawTabLabels(scene, layer, box, tab);
    return view;
  });
}

/** The sheet, the flat face with its ring, and the grain over that face. */
function drawTabFace(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  box: TabBox,
  onTap: SpellBarPageTabRow["onTap"],
): PageTabView {
  const { x, y, width, height, insetW, insetH, selected, index } = box;
  // Torn sheet behind the face: a paper piece is already scaled to fit. The
  // selected tab darkens this too, so the uneven torn edge shades with the face.
  const art = addParchment(
    scene,
    PARCHMENT_TEXTURE.paper,
    x - width / 2,
    y - height / 2,
    width,
    height,
  );
  if (art) {
    // The torn edge takes the page's aged tint, and the selected tab darkens it
    // so the uneven edge shades with its face instead of showing a bright ring.
    layer.add(art);
    // The tab face is translucent, so the wash shows through its middle: it
    // needs the blanket wash, not the band strips a page of opaque paper takes.
    layer.add(
      ageSheetEdgeBlanket(
        scene,
        art,
        x - width / 2,
        y - height / 2,
        width,
        height,
        TAB_BORDER_PX,
      ),
    );
    if (selected)
      art.setTint?.(multiplyTint(SHEET_EDGE_TINT, TAB_SELECTED_TINT));
  }
  const frame = scene.add.rectangle(
    x,
    y,
    insetW,
    insetH,
    selected ? PARCHMENT.paper2 : PARCHMENT.paperPanel,
    selected ? 1 : 0.92,
  );
  frame.setInteractive({ useHandCursor: true });
  frame.on("pointerdown", () => onTap(index));
  layer.add(frame);
  // Grain over the whole face, and offset per tab so the row does not repeat
  // one splotch pattern.
  const grain = addPaperGrain(
    scene,
    x - insetW / 2,
    y - insetH / 2,
    insetW,
    insetH,
    {
      variant: "tab",
      alpha: TAB_GRAIN_ALPHA,
      offsetX: 17 + index * 37,
      offsetY: 5 + index * 23,
      tint: selected ? TAB_SELECTED_TINT : undefined,
    },
  );
  if (grain) layer.add(grain);
  return { index, frame };
}

/** The numeral line and the page name, inside the tab's face padding. */
function drawTabLabels(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  box: TabBox,
  tab: SpellBarPageTab,
): void {
  const { x, y, insetW, insetH, selected } = box;
  const textLeft = x - insetW / 2 + scaleUiX(TAB_PAD_X_PX);
  const textTop = y - insetH / 2 + scaleUiY(TAB_PAD_Y_PX);
  const numeral = spellSheetLabel(
    scene,
    layer,
    textLeft,
    textTop,
    tab.numeral,
    {
      size: scaleUiX(NUMERAL_FONT_PX),
      color: selected ? PARCHMENT_CSS.ink2 : PARCHMENT_CSS.ink3,
      originX: 0,
      originY: 0,
      letterSpacing: scaleUiX(1.5),
    },
  );
  layer.add(numeral.obj);
  if (!tab.name) return;
  layer.add(
    scene.add
      .text(
        textLeft,
        textTop + scaleUiY(NUMERAL_TO_NAME_PX),
        tab.name,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(NAME_FONT_PX)}px`,
          fontStyle: "bold",
          color: selected ? PARCHMENT_CSS.ink : PARCHMENT_CSS.ink2,
          wordWrap: {
            width: insetW - scaleUiX(TAB_PAD_X_PX * 2),
            useAdvancedWrap: true,
          },
        }),
      )
      .setOrigin(0, 0),
  );
}
