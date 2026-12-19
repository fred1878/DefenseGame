/** Shared harness for the town shop / inventory overlay panel tests. */
import { vi } from "vitest";
import type { SaveGame } from "../core/save/saveTypes";
import { asScene, fakeScene } from "./fakeScene";

type Panel = {
  e2eTapTargets(): Record<string, { x: number; y: number }>;
  destroy(): void;
};

export function openPanel<P extends Panel>(
  start: SaveGame,
  make: (
    scene: Phaser.Scene,
    getSave: () => SaveGame,
    onChange: (s: SaveGame) => void,
    onDismiss: () => void,
  ) => P,
  textures: string[] = ["ui_icons_24", "ui_icons_48", "ui_atk_circle"],
) {
  const scene = fakeScene({ textures });
  let save = start;
  const onChange = vi.fn((next: SaveGame) => {
    save = next;
  });
  const onDismiss = vi.fn();
  const panel = make(asScene(scene), () => save, onChange, onDismiss);
  const ids = () => Object.keys(panel.e2eTapTargets()).sort();
  /** The hit zone behind an e2e id (fails loudly when missing). */
  const zone = (id: string) => {
    const at = panel.e2eTapTargets()[id];
    if (!at) throw new Error(`no tap target ${id}: ${ids().join(", ")}`);
    const found = scene
      .made("rectangle")
      .filter(
        (z) =>
          z.x === at.x &&
          z.y === at.y &&
          (z.input as { enabled?: boolean } | undefined)?.enabled !== false,
      )
      .at(-1);
    if (!found) throw new Error(`no zone behind ${id}`);
    return found;
  };
  /** Tap the hit zone behind an e2e id. */
  const tap = (id: string) => zone(id).emit("pointerup");
  /** Press and hold an e2e id: its pointerdown, then the timer it set. */
  const hold = (id: string) => {
    const target = zone(id);
    const from = scene.delayed.length;
    target.emit("pointerdown");
    for (const d of scene.delayed.slice(from)) d.fn(...d.args);
    target.emit("pointerup");
  };
  const texts = () =>
    scene
      .made("text")
      .filter((t) => t.visible !== false && !t.destroyed)
      .map(
        (t) =>
          (t.last("setText")?.[0] as string | undefined) ??
          String(t.args[2] ?? ""),
      );
  return {
    scene,
    panel,
    zone,
    tap,
    hold,
    ids,
    texts,
    onChange,
    onDismiss,
    save: () => save,
  };
}
