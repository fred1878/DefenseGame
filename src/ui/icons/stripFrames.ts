import Phaser from "phaser";

/** One horizontal icon strip: texture key, file name and square cell size. */
export type IconStrip = { key: string; file: string; size: number };

/**
 * Texture key + frame for one cell of `strip`, adding every frame in `names` on
 * first use (smooth filtering: these strips are drawn smaller than their cells
 * and the game defaults to NEAREST). Null until the strip has loaded, so
 * callers can skip the icon and repaint when it arrives.
 */
export function stripFrame<T extends string>(
  scene: Phaser.Scene,
  strip: IconStrip,
  names: readonly T[],
  icon: T,
): { key: string; frame: T } | null {
  const { key, size } = strip;
  if (!scene.textures?.exists?.(key)) return null;
  const tex = scene.textures.get(key);
  if (!tex.has(icon)) {
    names.forEach((name, i) => {
      if (!tex.has(name)) tex.add(name, 0, i * size, 0, size, size);
    });
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
  return { key, frame: icon };
}
