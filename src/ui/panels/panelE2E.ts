import type Phaser from "phaser";
import { interactiveObjectScreenRect } from "../touch/touchButton";

/** e2e tap targets: id → screen-space point. */
export type E2eTapTargets = Record<string, { x: number; y: number }>;

/** Minimal shape of a dg tap zone (see `gearPanel/dgPanelKit` `Tap`). */
type TapZone = {
  zone: { input?: { enabled: boolean } | null; visible: boolean };
  center(): { x: number; y: number };
};

/** Screen centre of an interactive container, or null when it has no rect. */
export function buttonTapPoint(
  container: Phaser.GameObjects.GameObject | null | undefined,
): { x: number; y: number } | null {
  if (!container) return null;
  const r = interactiveObjectScreenRect(container);
  return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
}

/** Record `id` → button centre when the container has an on-screen rect. */
export function addButtonTapTarget(
  out: E2eTapTargets,
  id: string,
  container: Phaser.GameObjects.GameObject | null | undefined,
): void {
  const p = buttonTapPoint(container);
  if (p) out[id] = p;
}

/**
 * Record `id` → tap-zone centre for a live dg `Tap`. `requireVisible` also
 * skips zones that are hidden, not just ones with input disabled (shop chrome).
 */
export function addTapTarget(
  out: E2eTapTargets,
  id: string,
  tap: TapZone | null | undefined,
  opts: { requireVisible?: boolean } = {},
): void {
  if (!tap || tap.zone.input?.enabled === false) return;
  if (opts.requireVisible && !tap.zone.visible) return;
  out[id] = tap.center();
}
