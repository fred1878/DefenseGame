import type Phaser from "phaser";
import type { ScreenRect } from "../ui/layout/screenLayout";

/** Data key on a scrolled list: debug outlines of its children stay inside. */
export const TOUCH_DEBUG_CLIP_KEY = "touchDebugClip";

export type TouchDebugClip = {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
};

export function writeTouchDebugClip(
  go: Phaser.GameObjects.GameObject,
  clip: TouchDebugClip,
): void {
  const setData = (go as { setData?: (key: string, value: unknown) => void })
    .setData;
  if (typeof setData === "function")
    setData.call(go, TOUCH_DEBUG_CLIP_KEY, clip);
}

export function readTouchDebugClip(
  go: Phaser.GameObjects.GameObject,
): TouchDebugClip | null {
  const getData = (go as { getData?: (key: string) => unknown }).getData;
  if (typeof getData !== "function") return null;
  const value = getData.call(go, TOUCH_DEBUG_CLIP_KEY);
  if (!value || typeof value !== "object") return null;
  const clip = value as Partial<TouchDebugClip>;
  if (typeof clip.top !== "number" || typeof clip.bottom !== "number") {
    return null;
  }
  return clip as TouchDebugClip;
}

/** Keep the part of `rect` that still lies inside `clip`. */
export function clipScreenRect(
  rect: ScreenRect,
  clip: TouchDebugClip,
): ScreenRect | null {
  const left = clip.left ?? Number.NEGATIVE_INFINITY;
  const right = clip.right ?? Number.POSITIVE_INFINITY;
  const x = Math.max(rect.x, left);
  const y = Math.max(rect.y, clip.top);
  const width = Math.min(rect.x + rect.width, right) - x;
  const height = Math.min(rect.y + rect.height, clip.bottom) - y;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}
