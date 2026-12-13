/**
 * Shop slip selection gold: drawn above the compare band so it rings the foot.
 */
import type Phaser from "phaser";
import type { ShopSkin } from "../theme/shopTheme";
import type { CardLabel } from "./cardLabelAtlas";
import { CARD_H, CARD_W } from "./cardGeometry";
import { paintBoxRim } from "./dgKit/boxPaint";
import type { Box, DgKit } from "./dgPanelKit";

/** Lazily built parts the rim must stack above when visible. */
export type CardSelRimLayer = {
  bandBox: Box | null;
  bandVs: CardLabel | null;
  bandLead: CardLabel | null;
  bandChanges: CardLabel[];
  tagBoxes: Box[];
  tagLabels: CardLabel[];
};

/** A slip's selection ring graphics and its paint entry point. */
export type CardSelRim = {
  g: Phaser.GameObjects.Graphics;
  paint(selected: boolean, on: boolean): void;
};

/** Build the rim once per card; `layers` is read when painting a selection. */
export function createCardSelRim(
  kit: DgKit,
  skin: ShopSkin,
  x: number,
  y: number,
  anchor: Phaser.GameObjects.GameObject,
  layers: () => CardSelRimLayer,
): CardSelRim {
  const g = kit.scene.add.graphics({ x: 0, y: 0 });
  kit.root.add(g);
  g.setVisible(false);

  const place = (): void => {
    let idx = kit.root.getIndex(anchor);
    const bump = (
      obj: Phaser.GameObjects.GameObject | null | undefined,
    ): void => {
      if (!obj || !("visible" in obj) || !obj.visible) return;
      const at = kit.root.getIndex(obj);
      if (at >= 0) idx = Math.max(idx, at);
    };
    const layer = layers();
    bump(layer.bandBox?.g);
    bump(layer.bandVs?.obj);
    bump(layer.bandLead?.obj);
    for (const t of layer.bandChanges) bump(t.obj);
    for (const b of layer.tagBoxes) bump(b.g);
    for (const t of layer.tagLabels) bump(t.obj);
    kit.root.moveTo(g, idx + 1);
  };

  return {
    g,
    paint: (selected, on) => {
      g.clear();
      if (!on || !selected) {
        g.setVisible(false);
        return;
      }
      g.setVisible(true);
      paintBoxRim(g, { x, y, w: CARD_W, h: CARD_H }, skin.sel, 3);
      place();
    },
  };
}
