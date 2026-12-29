/**
 * Box faces, the header's purse coin, the level plate and the close mark: the
 * paints a kit's `box()` and header call.
 */
import type Phaser from "phaser";
import { hexToInt } from "../../theme/dgTheme";
import type { ShopSkin } from "../../theme/shopTheme";
import type { CardLabel } from "../cardLabelAtlas";
import type { Box, BoxStyle } from "./kitTypes";

/**
 * Keep a material header's coin just left of its gold figure: the figure is
 * right-aligned so a long purse grows leftwards instead of walking into the
 * close button, and the panels lay it out with `shrink` (sometimes `setText`),
 * so both re-place the coin.
 */
export function attachPurseCoin(
  label: CardLabel,
  coin: Phaser.GameObjects.Image | null,
  right: number,
): void {
  const place = (): void => {
    coin?.setX(right - label.width() - 9);
  };
  const setText = label.setText.bind(label);
  const shrink = label.shrink.bind(label);
  label.setText = (str: string) => {
    setText(str);
    place();
    return label;
  };
  label.shrink = (str: string, maxW: number, minPx?: number) => {
    shrink(str, maxW, minPx);
    place();
    return label;
  };
  place();
}

/**
 * A box's own face: fill, border, the action frame's bands and studs, its top
 * rule and its inner rim, all inside its rect.
 */
export function paintBoxFace(
  g: Phaser.GameObjects.Graphics,
  box: { x: number; y: number; w: number; h: number },
  s: BoxStyle,
): void {
  const r = s.radius ?? 10;
  if (s.drop) {
    // Outside the rect, so it never eats into the face or its frame.
    g.fillStyle(hexToInt(s.drop.color), s.drop.alpha ?? 1);
    g.fillRect(box.x, box.y + box.h, box.w, s.drop.height);
  }
  g.fillStyle(hexToInt(s.fill), s.fillAlpha ?? 1);
  g.fillRoundedRect(box.x, box.y, box.w, box.h, r);
  if (s.stroke) {
    const sw = s.strokeWidth ?? 1;
    g.lineStyle(sw, hexToInt(s.stroke), 1);
    g.strokeRoundedRect(
      box.x + sw / 2,
      box.y + sw / 2,
      box.w - sw,
      box.h - sw,
      Math.max(0, r - sw / 2),
    );
  }
  if (s.bands) paintFrameBands(g, box, s.bands, s.studs);
  if (s.bottomBand) {
    g.fillStyle(hexToInt(s.bottomBand.color), s.bottomBand.alpha ?? 1);
    g.fillRect(
      box.x,
      box.y + box.h - s.bottomBand.height,
      box.w,
      s.bottomBand.height,
    );
  }
  if (s.topRule) {
    g.fillStyle(hexToInt(s.topRule), 1);
    g.fillRect(box.x, box.y, box.w, 1);
  }
  if (!s.rim) return;
  paintBoxRim(g, box, s.rim, s.rimInset);
}

/** The shop slips' inner 1px rim, drawn inside the card border. */
export function paintBoxRim(
  g: Phaser.GameObjects.Graphics,
  box: { x: number; y: number; w: number; h: number },
  rim: string,
  rimInset = 2,
): void {
  g.lineStyle(1, hexToInt(rim), 1);
  g.strokeRect(
    box.x + rimInset + 0.5,
    box.y + rimInset + 0.5,
    box.w - rimInset * 2 - 1,
    box.h - rimInset * 2 - 1,
  );
}

/**
 * Paint a box's inset bands (outermost first) and their corner studs: the
 * mockup's struck-gold action frame, drawn over the face inside its rect.
 */
function paintFrameBands(
  g: Phaser.GameObjects.Graphics,
  box: { x: number; y: number; w: number; h: number },
  bands: readonly (readonly [string, number])[],
  studs?: { color: string; inset: number; size: number },
): void {
  let at = 0;
  for (const [ink, width] of bands) {
    g.fillStyle(hexToInt(ink), 1);
    g.fillRect(box.x + at, box.y + at, box.w - at * 2, width);
    g.fillRect(box.x + at, box.y + box.h - at - width, box.w - at * 2, width);
    g.fillRect(box.x + at, box.y + at, width, box.h - at * 2);
    g.fillRect(box.x + box.w - at - width, box.y + at, width, box.h - at * 2);
    at += width;
  }
  if (!studs) return;
  const { color, inset, size } = studs;
  g.fillStyle(hexToInt(color), 1);
  const far = (span: number) => span - inset - size;
  for (const [sx, sy] of [
    [inset, inset],
    [far(box.w), inset],
    [inset, far(box.h)],
    [far(box.w), far(box.h)],
  ] as const) {
    g.fillRect(box.x + sx, box.y + sy, size, size);
  }
}

/** The mockup's `.purse .ic`: the coin stays gold on either plate. */
export const PURSE_COIN = "#e8c877";

/** The mockup's `.close`: crimson enamel, darker edge, pale gilt and ink. */
export const CLOSE_FACE = "#9f1d2b";
export const CLOSE_EDGE = "#7a1f2b";
export const CLOSE_GILT = "#ff9c8a";
export const CLOSE_INK = "#ffe6d6";

/**
 * Paint the mockup's level-belt plate on an existing box: one hard step of light
 * across the top of the face, a 1px brass rim, the dark ring inside it and a pale
 * hairline under the rim. Repaints the box, so call it after `Button.set`.
 */
export function paintLevelPlate(box: Box, plate: ShopSkin["levelPlate"]): void {
  const g = box.g;
  const { x, y, w, h } = box;
  g.clear();
  g.fillStyle(hexToInt(plate.face), 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(hexToInt(plate.top), 1);
  g.fillRect(x, y, w, Math.max(2, Math.round(h * plate.step)));
  g.lineStyle(1, hexToInt(plate.edge), 1);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.lineStyle(1, hexToInt(plate.inner), 1);
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  g.fillStyle(0xffffff, 0.15);
  g.fillRect(x + 2, y + 2, Math.max(0, w - 4), 1);
}

/**
 * The mockup's close mark: a thin ring with a heavy × inside it. Drawn from
 * primitives because the panel icon sheet's `close` is a bare cross.
 */
export function drawCloseMark(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  cx: number,
  cy: number,
  size: number,
  ink: string,
): void {
  const g = scene.add.graphics({ x: 0, y: 0 });
  root.add(g);
  const color = hexToInt(ink);
  g.lineStyle(Math.max(1, size / 15), color, 1);
  g.strokeCircle(cx, cy, size * 0.33);
  g.lineStyle(Math.max(1, Math.round(size * 0.13)), color, 1);
  const arm = size * 0.2;
  g.lineBetween(cx - arm, cy - arm, cx + arm, cy + arm);
  g.lineBetween(cx - arm, cy + arm, cx + arm, cy - arm);
}

/** Every panel's header plate, and the belt row inside its foot. */
export const HEADER = { x: 16, y: 20, w: 508, h: 80 } as const;
/**
 * A belted header's plate grows up by this much: its foot keeps its place
 * above the tabs, and the belt row keeps 8px of air over and under its
 * controls. The foot's rule sits `BELT_RULE` above the row's top edge.
 */
export const BELT_GROWTH = 10;
export const BELT_RULE = 10;
export const BELT = { x: 32, y: 66, w: 476, h: 22 } as const;
