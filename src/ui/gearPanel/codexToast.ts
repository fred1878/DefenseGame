/** A short-lived toast for new codex entries and other one-line gear notices. */
import type { DgKit } from "./dgPanelKit";
import { DG_THEME } from "../theme/dgTheme";

/** How long a toast stays on screen before it hides itself. */
export const CODEX_TOAST_MS = 2600;

export type CodexToast = {
  show(message: string): void;
  destroy(): void;
};

/** Build a hidden toast on `kit`'s root; `show` reveals it and hides it again. */
export function createCodexToast(
  kit: DgKit,
  box: { x: number; y: number; w: number; h: number },
): CodexToast {
  const { x, y, w, h } = box;
  const bg = kit.box(x, y, w, h, {
    fill: DG_THEME.bgSelected,
    stroke: DG_THEME.accentGold,
    strokeWidth: 1.5,
    radius: 8,
  });
  const label = kit.label(x + w / 2, y + h / 2, "", {
    size: 16,
    bold: true,
    color: DG_THEME.accentGoldBright,
    originX: 0.5,
    originY: 0.5,
  });
  const setVisible = (on: boolean): void => {
    bg.g.setVisible(on);
    label.obj.setVisible(on);
  };
  setVisible(false);
  let timer: { remove(dispatch?: boolean): unknown } | null = null;
  return {
    show(message: string): void {
      label.fit(message, w - 16);
      setVisible(true);
      timer?.remove(false);
      timer = kit.scene.time.delayedCall(CODEX_TOAST_MS, () => {
        timer = null;
        setVisible(false);
      });
    },
    destroy(): void {
      timer?.remove(false);
      timer = null;
      bg.g.destroy();
      label.obj.destroy();
    },
  };
}
