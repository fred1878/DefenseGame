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

export type OverlayRootOptions = {
  /**
   * Town shop interior: keep the room art visible behind the shop chrome.
   */
  shopInterior?: boolean;
  /**
   * When set, the shop sheet lives below this line (legacy squeezed interiors).
   */
  shopBandTop?: number;
};

/** Mockup `.screen` gradient stops: warm near-black, darker below the turn. */
const BACKDROP = { top: 0x1b1511, mid: 0x0f0c0a, bottom: 0x0a0807 } as const;
const BACKDROP_TURN = 0.45;

/** Blend two 0xRRGGBB colours: `t` is 0 at `a`, 1 at `b`. */
function mixColor(a: number, b: number, t: number): number {
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t);
  return (
    (mix((a >> 16) & 0xff, (b >> 16) & 0xff) << 16) |
    (mix((a >> 8) & 0xff, (b >> 8) & 0xff) << 8) |
    mix(a & 0xff, b & 0xff)
  );
}

/**
 * Paint the backdrop over rows `y0..y1`, across the full width. A shop skin
 * paints its flat ground. The gradient turns at 45% of the screen height, so
 * a partial cover matches the full backdrop with no seam.
 */
export function paintBackdrop(
  g: Phaser.GameObjects.Graphics,
  y0: number,
  y1: number,
  skin?: ShopSkin,
): void {
  if (skin) {
    g.fillStyle(hexToInt(skin.ground), 1);
    g.fillRect(0, y0, GAME.width, y1 - y0);
    return;
  }
  const turn = GAME.height * BACKDROP_TURN;
  const colorAt = (y: number): number =>
    y <= turn
      ? mixColor(BACKDROP.top, BACKDROP.mid, y / turn)
      : mixColor(
          BACKDROP.mid,
          BACKDROP.bottom,
          (y - turn) / (GAME.height - turn),
        );
  const ends = [y0, ...(y0 < turn && turn < y1 ? [turn] : []), y1];
  for (let i = 0; i < ends.length - 1; i++) {
    const from = ends[i]!;
    const to = ends[i + 1]!;
    const top = colorAt(from);
    const bottom = colorAt(to);
    g.fillGradientStyle(top, top, bottom, bottom, 1);
    g.fillRect(0, from, GAME.width, to - from);
  }
}

/**
 * Full-screen container (depth 500) over the modal backdrop, holding the modal
 * lease for `token` (the Town gear panel by default). A shop passes its
 * material, which paints the ground and every plate the kit draws.
 */
export function createOverlayRoot(
  scene: Phaser.Scene,
  token: InputModalityToken = INPUT_MODALITY.townGear,
  skin?: ShopSkin,
  options?: OverlayRootOptions,
): OverlayRoot {
  const bandTop = options?.shopBandTop ?? 0;
  const interior = !!options?.shopInterior || bandTop > 0;
  const modal = openModalPanel(scene, {
    token,
    dimColor: 0x0c0a09,
    dimAlpha: interior ? 0 : 1,
    occludesWorld: !interior,
  });
  const root = modal.root;
  const lease = modal.lease;
  const grad = scene.add.graphics();
  if (interior) {
    if (bandTop > 0) root.setY(bandTop);
    paintInteriorWash(grad, GAME.height - bandTop, skin, bandTop === 0);
  } else {
    paintBackdrop(grad, 0, GAME.height, skin);
  }
  root.add(grad);
  return {
    root,
    kit: new DgKit(scene, root, skin, { screenSpaceTapCenter: interior }),
    lease,
    modal,
  };
}

/**
 * Interior shops keep the room visible: a light veil over the still, a backing
 * behind the stock heading, and a foot wash under the action bar.
 */
export function paintInteriorWash(
  g: Phaser.GameObjects.Graphics,
  paneH: number,
  skin?: ShopSkin,
  fullScreen = false,
): void {
  const ground = skin ? hexToInt(skin.ground) : BACKDROP.bottom;
  if (fullScreen) {
    // A light veil keeps the room readable while the shop plates sit on it.
    g.fillStyle(ground, 0.18);
    g.fillRect(0, 0, GAME.width, paneH);
    // Stock heading and the action bar sit on the art, so they get a backing.
    g.fillStyle(ground, 0.88);
    g.fillRect(0, 188, GAME.width, 26);
    g.fillStyle(ground, 0.72);
    g.fillRect(0, 1112, GAME.width, Math.max(0, paneH - 1112));
    return;
  }
  const headerH = Math.min(214, paneH);
  g.fillStyle(ground, 1);
  g.fillRect(0, 0, GAME.width, headerH);
  const gridBottom = Math.min(488, paneH);
  if (gridBottom > headerH) {
    g.fillStyle(ground, 0.22);
    g.fillRect(0, headerH, GAME.width, gridBottom - headerH);
  }
  const footTop = Math.min(620, paneH);
  if (paneH > footTop) {
    g.fillStyle(ground, 0.42);
    g.fillRect(0, footTop, GAME.width, paneH - footTop);
  }
}
