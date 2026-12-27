import { GAME } from "../config/game";
import type Phaser from "phaser";
import type { InputModalityToken } from "./inputModality";
import { popInputModality, pushInputModality } from "./inputModality";

export type ModalInputLease = {
  readonly token: InputModalityToken;
  release: () => void;
};

/** Push a modal token and return a lease; call `release` when the overlay closes. */
export function acquireModalInput(
  scene: Phaser.Scene,
  token: InputModalityToken,
): ModalInputLease {
  pushInputModality(scene, token);
  let released = false;
  return {
    token,
    release: () => {
      if (released) return;
      released = true;
      popInputModality(scene, token.id);
    },
  };
}

/**
 * Full-screen dim behind modal UI. Visual only — {@link acquireModalInput} plus the
 * host scene's base-layer disable blocks town/defense chrome. An interactive dim with
 * `stopPropagation` prevented child buttons and list viewports from receiving taps.
 */
export function bindModalDimBackdrop(_dim: Phaser.GameObjects.Rectangle): void {
  /* visual dim only */
}

export type ModalPanelOptions = {
  token: InputModalityToken;
  /** Container depth (default 500). */
  depth?: number;
  /** Full-screen dim colour and alpha (default black at 0.72). */
  dimColor?: number;
  dimAlpha?: number;
  /**
   * The panel (with its dim) paints an opaque full-screen backdrop, so nothing
   * under it can show: skip rendering the scene's lower-depth objects while it
   * is open (restored when the root is destroyed). The dim stays: on Canvas a
   * gradient fill is not guaranteed opaque, the dim is.
   */
  occludesWorld?: boolean;
};

export type ModalPanel = {
  root: Phaser.GameObjects.Container;
  dim: Phaser.GameObjects.Rectangle;
  /** Current lease; a suspended panel holds none. */
  readonly lease: ModalInputLease;
  readonly suspended: boolean;
  /** Release the modal input lease and destroy the root container (idempotent). */
  close: () => void;
  /**
   * Hide the panel but keep everything built: release the input lease, restore
   * the world occlusion and hide the root. `resume()` brings it back without
   * rebuilding, which is what a reopened shop menu needs.
   */
  suspend: () => void;
  /** Show a suspended panel again: fresh lease, world occluded again. */
  resume: () => void;
};

/**
 * Standard modal shell: screen-fixed root container, full-screen dim as its first
 * child, and a modal input lease. Panels build their content into `root`.
 */
export function openModalPanel(
  scene: Phaser.Scene,
  opts: ModalPanelOptions,
): ModalPanel {
  const lease = acquireModalInput(scene, opts.token);
  const root = scene.add
    .container(0, 0)
    .setDepth(opts.depth ?? 500)
    .setScrollFactor(0);
  const { width, height } = GAME;
  const dim = scene.add.rectangle(
    width / 2,
    height / 2,
    width,
    height,
    opts.dimColor ?? 0x000000,
    opts.dimAlpha ?? 0.72,
  );
  bindModalDimBackdrop(dim);
  root.add(dim);
  let modalLease = lease;
  let occluded: (() => void) | null = opts.occludesWorld
    ? occludeBelow(scene, root)
    : null;
  const releaseOcclusion = () => {
    occluded?.();
    occluded = null;
  };
  const applyOcclusion = () => {
    if (opts.occludesWorld && !occluded) occluded = occludeBelow(scene, root);
  };
  root.once("destroy", releaseOcclusion);
  let closed = false;
  let isSuspended = false;
  /** Undo of the input the panel held while hidden, run when it resumes. */
  let releaseHeldInput: (() => void) | null = null;
  const panel: ModalPanel = {
    root,
    dim,
    get lease() {
      return modalLease;
    },
    get suspended() {
      return isSuspended;
    },
    suspend: () => {
      if (closed || isSuspended) return;
      isSuspended = true;
      releaseOcclusion();
      modalLease.release();
      releaseHeldInput = holdInputIn(root);
      root.setVisible?.(false);
      root.setActive?.(false);
    },
    resume: () => {
      if (closed || !isSuspended) return;
      isSuspended = false;
      modalLease = acquireModalInput(scene, opts.token);
      releaseHeldInput?.();
      releaseHeldInput = null;
      root.setVisible?.(true);
      root.setActive?.(true);
      applyOcclusion();
    },
    close: () => {
      if (closed) return;
      closed = true;
      modalLease.release();
      if (root.active) root.destroy();
    },
  };
  return panel;
}

type InputNode = Phaser.GameObjects.GameObject & {
  input?: { enabled: boolean } | null;
  list?: Phaser.GameObjects.GameObject[];
};

type LiveInputNode = InputNode & { input: { enabled: boolean } };

/** Turn off every enabled hit target under `root`. Returns the ones to restore. */
function disableLiveInput(
  root: Phaser.GameObjects.GameObject,
): LiveInputNode[] {
  const held: LiveInputNode[] = [];
  const visit = (go: InputNode | null | undefined): void => {
    if (!go) return;
    const input = go.input;
    if (input?.enabled) {
      input.enabled = false;
      held.push(go as LiveInputNode);
    }
    for (const child of go.list ?? []) visit(child as InputNode);
  };
  visit(root as InputNode);
  return held;
}

function restoreLiveInput(held: readonly LiveInputNode[]): void {
  for (const go of held) {
    const input = go.input;
    if (input) input.enabled = true;
  }
}

/**
 * Turn off every live hit target under `root`, leaving it drawn, and return the
 * undo. A suspended panel, or an overlay that covers a panel but still shows it
 * (a translucent dim, a framed sheet), must not leave the covered zones
 * answering taps: the touch-debug overlay outlines exactly what Phaser could
 * hit. The undo restores only the zones it found live.
 */
export function holdInputIn(root: Phaser.GameObjects.GameObject): () => void {
  const held = disableLiveInput(root);
  return () => restoreLiveInput(held);
}

type Occludable = {
  depth: number;
  cameraFilter: number;
  active?: boolean;
};

/**
 * Hide every top-level object of `scene` below `cover`'s depth from all of the
 * scene's cameras (via `cameraFilter`, which game code does not otherwise use
 * in these scenes, so `visible` stays untouched). Returns the undo.
 */
export function occludeBelow(
  scene: Phaser.Scene,
  cover: { depth: number },
): () => void {
  let mask = 0;
  for (const cam of scene.cameras?.cameras ?? []) mask |= cam.id;
  const hidden: [Occludable, number][] = [];
  const list = (scene.children?.list ?? []) as unknown as Occludable[];
  for (const o of list) {
    if (o === (cover as unknown) || o.depth >= cover.depth) continue;
    const added = mask & ~o.cameraFilter;
    if (!added) continue;
    o.cameraFilter |= added;
    hidden.push([o, added]);
  }
  let undone = false;
  return () => {
    if (undone) return;
    undone = true;
    for (const [o, added] of hidden) o.cameraFilter &= ~added;
  };
}
