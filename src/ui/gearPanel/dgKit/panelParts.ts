/**
 * The kit's remaining small parts: the "‹ ›" pager and the section label pair.
 */
import type { CardLabel } from "../cardLabelAtlas";
import { DG_THEME } from "../../theme/dgTheme";
import type { KitPaint, Tap } from "./kitTypes";

/** "‹ ›" page buttons centred on `xPrev` / `xNext` at `y` (hidden for one page). */
export function createPager(
  kit: KitPaint,
  xPrev: number,
  xNext: number,
  y: number,
  onPage: (delta: number) => void,
): { prev: Tap; next: Tap; set(page: number, pages: number): void } {
  const part = (x: number, glyph: string, delta: number) => {
    const skin = kit.skin;
    const box = kit.box(
      x - 13,
      y - 10,
      26,
      20,
      skin
        ? {
            fill: skin.btnNeutral,
            stroke: skin.btnNeutralEdge,
            strokeWidth: 2,
            radius: 0,
          }
        : {
            fill: DG_THEME.buttonNeutral,
            stroke: DG_THEME.borderSteel,
            radius: 6,
            frame: "btn",
          },
    );
    const t = kit.label(x, y - 1, glyph, {
      size: 12,
      bold: true,
      color: skin?.accentHi ?? DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    });
    const tap = kit.tap(x - 20, y - 18, 40, 36, () => onPage(delta));
    return { box, t, tap };
  };
  const prev = part(xPrev, "‹", -1);
  const next = part(xNext, "›", 1);
  return {
    prev: prev.tap,
    next: next.tap,
    set: (page, pages) => {
      const paged = pages > 1;
      for (const [p, on] of [
        [prev, page > 0],
        [next, page < pages - 1],
      ] as const) {
        p.box.g.setVisible(paged).setAlpha(on ? 1 : 0.35);
        p.t.setVisible(paged).setAlpha(on ? 1 : 0.35);
        p.tap.setEnabled(paged && on);
      }
    },
  };
}

/**
 * Small uppercase gold section label + optional muted right text. `facePx`
 * lifts the pair for a screen whose body text runs larger.
 */
export function createSection(
  kit: KitPaint,
  y: number,
  facePx = 9,
): { left: CardLabel; right: CardLabel } {
  return {
    left: kit.label(16, y, "", {
      size: facePx,
      bold: true,
      color: kit.skin?.sectInk ?? DG_THEME.accentGold,
      originY: 0.5,
      letterSpacing: 1,
    }),
    right: kit.label(524, y, "", {
      size: facePx,
      color: kit.skin?.inkSoft ?? DG_THEME.textSecondary,
      originX: 1,
      originY: 0.5,
    }),
  };
}
