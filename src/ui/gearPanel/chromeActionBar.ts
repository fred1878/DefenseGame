/**
 * The bottom action bar of the gear overlays, with one to three buttons.
 */
import type { Button, DgKit } from "./dgPanelKit";
import type { ActionView } from "./shopPanelView";

export type ActionBar = {
  buttons: Button[];
  /** Current action id per button (null = hidden). */
  ids: (ActionView["id"] | null)[];
  show(actions: ActionView[]): void;
};

/** Bar geometry: `n` buttons fill 16–524 with an 8 px gap (one spans it all). */
function actionSlots(n: number): { x: number; w: number }[] {
  const gap = 8;
  const w = Math.floor((508 - gap * (n - 1)) / n);
  return Array.from({ length: n }, (_, i) => ({ x: 16 + i * (w + gap), w }));
}

/** Bottom bar with up to `max` buttons; one action spans the full width. */
export function createActionBar(
  kit: DgKit,
  y: number,
  h: number,
  onAction: (id: ActionView["id"]) => void,
  max = 2,
): ActionBar {
  const slots = actionSlots(max);
  const bar: ActionBar = {
    buttons: [],
    ids: slots.map(() => null),
    show: (actions) => {
      // Re-space for the actions actually shown (1, 2 or 3 buttons).
      const shown = actionSlots(Math.max(1, Math.min(actions.length, max)));
      bar.buttons.forEach((b, i) => {
        const a = actions[i];
        bar.ids[i] = a?.id ?? null;
        if (!a) {
          b.set({ visible: false });
          return;
        }
        const slot = shown[i]!;
        b.set({
          visible: true,
          label: a.label,
          style: a.style,
          icon: a.icon,
          enabled: a.enabled,
          x: slot.x,
          w: slot.w,
        });
      });
    },
  };
  for (let i = 0; i < max; i++) {
    const slot = slots[i]!;
    bar.buttons.push(
      kit.button(slot.x, y, slot.w, h, "", "neutral", null, () => {
        const id = bar.ids[i];
        if (id) onAction(id);
      }),
    );
  }
  return bar;
}
