/**
 * The bar slot's parchment: corner art, the auto-cast marks and
 * the paper strip behind the slot name.
 */
import type Phaser from "phaser";
import {
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
  type ParchmentTexture,
} from "../../content/parchment";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { PARCHMENT } from "./spellBarParchment";
import type { SpellSheetLabel } from "./spellBarLabels";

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

/** Paper tag behind the slot name: horizontal and vertical overhang. */
const SLOT_NAME_STRIP_PAD_X_PX = 3;

export const SLOT_NAME_STRIP_PAD_Y_PX = 1;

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
export function addAutoCastFrame(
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
export function addSlotFrame(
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

export function updateSlotFrame(
  scene: Phaser.Scene,
  art: Phaser.GameObjects.GameObject,
  selected: boolean,
): void {
  const ns = art as Phaser.GameObjects.NineSlice;
  if (typeof ns.setTexture !== "function") return;
  const key = slotFrameKey(selected);
  if (scene.textures?.exists?.(key)) ns.setTexture(key);
}
