/**
 * The modal root every gear overlay builds on: the dim backdrop and its kit.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  INPUT_MODALITY,
  type InputModalityToken,
} from "../../input/inputModality";
import {
  openModalPanel,
  type ModalInputLease,
  type ModalPanel,
} from "../../input/modalBackdrop";
import { hexToInt } from "../theme/dgTheme";
import type { ShopSkin } from "../theme/shopTheme";
import { DgKit } from "./dgPanelKit";

export type OverlayRoot = {
  root: Phaser.GameObjects.Container;
  kit: DgKit;
  lease: ModalInputLease;
  /** The modal shell: `suspend`/`resume` for a panel kept alive between opens. */
  modal: ModalPanel;
};

/**
 * Full-screen container (depth 500) over the modal backdrop, holding the modal
 * lease for `token` (the Town gear panel by default). A shop passes its
 * material, which paints the ground and every plate the kit draws.
 */
export function createOverlayRoot(
  scene: Phaser.Scene,
  token: InputModalityToken = INPUT_MODALITY.townGear,
  skin?: ShopSkin,
): OverlayRoot {
  const modal = openModalPanel(scene, {
    token,
    dimColor: 0x0c0a09,
    dimAlpha: 1,
    // The gradient below is opaque and full-screen.
    occludesWorld: true,
  });
  const root = modal.root;
  const lease = modal.lease;
  const grad = scene.add.graphics();
  if (skin) {
    // A material ground is flat: the mockup's pixel pass dropped the vignettes.
    grad.fillStyle(hexToInt(skin.ground), 1);
    grad.fillRect(0, 0, GAME.width, GAME.height);
  } else {
    // Mockup `.screen` background: warm near-black vertical gradient.
    grad.fillGradientStyle(0x1b1511, 0x1b1511, 0x0f0c0a, 0x0f0c0a, 1);
    grad.fillRect(0, 0, GAME.width, GAME.height * 0.45);
    grad.fillGradientStyle(0x0f0c0a, 0x0f0c0a, 0x0a0807, 0x0a0807, 1);
    grad.fillRect(0, GAME.height * 0.45, GAME.width, GAME.height * 0.55);
  }
  root.add(grad);
  return { root, kit: new DgKit(scene, root, skin), lease, modal };
}
