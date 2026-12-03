import type Phaser from "phaser";
import { GAME, TOWN_SPELL_SORT_PANEL } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../layout/uiTextStyle";
import { PARCHMENT, PARCHMENT_CSS } from "./spellBarParchment";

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
const NAME_FONT_PX = 13;

/**
 * Loadout page tabs above the bar. Plain rectangles + `pointerdown`, like the
 * school chips: the row is rebuilt on every switch and rename, and
 * `createTouchButton` only detaches its scene listeners on scene shutdown.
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
  const views: PageTabView[] = [];

  row.tabs.forEach((tab, index) => {
    const selected = index === row.active;
    const x = left + index * (width + gap);
    const frame = scene.add
      .rectangle(
        x,
        row.y,
        width,
        height,
        selected ? PARCHMENT.paperPanel : PARCHMENT.paper2,
        selected ? 1 : 0.62,
      )
      .setStrokeStyle(
        selected ? 2 : 1,
        selected ? PARCHMENT.wax : PARCHMENT.paper3,
      );
    const numeral = scene.add
      .text(
        x,
        tab.name ? row.y - height * 0.22 : row.y,
        tab.numeral,
        uiTextStyle(scene, {
          fontSize: `${scaleUiX(NUMERAL_FONT_PX)}px`,
          color: selected ? PARCHMENT_CSS.wax : PARCHMENT_CSS.ink3,
        }),
      )
      .setOrigin(0.5);
    frame.setInteractive({ useHandCursor: true });
    frame.on("pointerdown", () => row.onTap(index));
    layer.add([frame, numeral]);
    if (tab.name) {
      layer.add(
        scene.add
          .text(
            x,
            row.y + height * 0.08,
            tab.name,
            uiTextStyle(scene, {
              fontSize: `${scaleUiX(NAME_FONT_PX)}px`,
              color: selected ? PARCHMENT_CSS.waxBright : PARCHMENT_CSS.ink2,
            }),
          )
          .setOrigin(0.5, 0),
      );
    }
    views.push({ index, frame });
  });
  return views;
}
