import type Phaser from "phaser";
import { GAME, TOWN_SPELL_SORT_PANEL } from "../../config";
import { PARCHMENT_TEXTURE } from "../../content/parchment";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PARCHMENT, PARCHMENT_CSS, addParchment } from "./spellBarParchment";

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
/** Torn paper edge around the flat tab face, like the mockup's border-image. */
const TAB_EDGE_PX = 6;
const TAB_PAD_X_PX = 5;
const TAB_PAD_Y_PX = 3;

/**
 * Loadout page tabs above the bar, styled after `mockups/spell-bar-menu`: a
 * paper face with the sheet's torn edge showing around it, the numeral set in
 * small letter-spaced type over the page name, and a wax ring on the active
 * tab. Plain rectangles + `pointerdown`, like the school chips: the row is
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
  const gap = scaleUiX(layout.pageTabGapPx);
  const height = scaleUiY(layout.pageTabHeightPx);
  const width = Math.floor(
    (GAME.width -
      scaleUiX(layout.pageTabSideMarginPx) * 2 -
      (row.tabs.length - 1) * gap) /
      row.tabs.length,
  );
  const total = row.tabs.length * width + (row.tabs.length - 1) * gap;
  const left = GAME.width / 2 - total / 2 + width / 2;
  const edge = scaleUiX(TAB_EDGE_PX);
  const insetW = width - edge * 2;
  const insetH = height - scaleUiY(TAB_EDGE_PX) * 2;
  const views: PageTabView[] = [];

  row.tabs.forEach((tab, index) => {
    const selected = index === row.active;
    const x = left + index * (width + gap);
    // Torn sheet behind the face: a paper piece is already scaled to fit.
    const art = addParchment(
      scene,
      PARCHMENT_TEXTURE.paper,
      x - width / 2,
      row.y - height / 2,
      width,
      height,
    );
    if (art) layer.add(art);
    const frame = scene.add
      .rectangle(
        x,
        row.y,
        insetW,
        insetH,
        selected ? PARCHMENT.paperPanel : PARCHMENT.paper2,
        selected ? 1 : 0.92,
      )
      .setStrokeStyle(
        selected ? scaleUiX(3) : 1,
        selected ? PARCHMENT.wax : PARCHMENT.paper3,
        selected ? 0.6 : 1,
      );
    frame.setInteractive({ useHandCursor: true });
    frame.on("pointerdown", () => row.onTap(index));

    const textLeft = x - insetW / 2 + scaleUiX(TAB_PAD_X_PX);
    const textTop = row.y - insetH / 2 + scaleUiY(TAB_PAD_Y_PX);
    const numeral = scene.add
      .text(
        textLeft,
        textTop,
        tab.numeral,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(NUMERAL_FONT_PX)}px`,
          color: selected ? PARCHMENT_CSS.wax : PARCHMENT_CSS.ink2,
        }),
      )
      .setOrigin(0, 0)
      .setLetterSpacing(scaleUiX(1.5));
    layer.add([frame, numeral]);
    if (tab.name) {
      layer.add(
        scene.add
          .text(
            textLeft,
            textTop + scaleUiY(NUMERAL_TO_NAME_PX),
            tab.name,
            uiTextStyle(scene, {
              fontSize: `${scaleUiX(NAME_FONT_PX)}px`,
              fontStyle: "bold",
              color: selected ? PARCHMENT_CSS.waxBright : PARCHMENT_CSS.ink2,
              wordWrap: {
                width: insetW - scaleUiX(TAB_PAD_X_PX * 2),
                useAdvancedWrap: true,
              },
            }),
          )
          .setOrigin(0, 0),
      );
    }
    views.push({ index, frame });
  });
  return views;
}
