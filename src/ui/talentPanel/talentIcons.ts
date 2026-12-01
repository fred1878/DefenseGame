import Phaser from "phaser";
import icons from "../../../scripts/data/talent-icons.json";

/**
 * Talent tree art: white silhouettes from game-icons.net (CC BY 3.0, credited
 * in `CREDITS.md`), packed one 48 px frame per talent in
 * `public/assets/talent/talent-icons-48.png`. This is the talents' own set,
 * chosen for each talent's name — not the line icons the gear and shop panels
 * share, so a talent never reads as another screen's button.
 *
 * Frame order is `scripts/data/talent-icons.json` (rebuild with
 * `node scripts/assets/build-talent-icons.mjs`); the game tints each frame.
 */
export const TALENT_ICON_NAMES: readonly string[] = icons.map(
  (icon) => icon.slug,
);

/** Drawn when a tree or node names an icon the strip does not carry. */
export const TALENT_ICON_FALLBACK = "crossed-swords";

export const TALENT_ICON_ROOT = "assets/talent";
export const TALENT_ICON_SHEET = {
  key: "talent_icons_48",
  file: "talent-icons-48.png",
  size: 48,
} as const;

/** Queue the talent strip with the rest of the town's UI art. */
export function queueTalentIcons(loader: Phaser.Loader.LoaderPlugin): void {
  loader.image(
    TALENT_ICON_SHEET.key,
    `${TALENT_ICON_ROOT}/${TALENT_ICON_SHEET.file}`,
  );
}

/**
 * Texture key + frame for `name`, adding every frame on first use (smooth
 * filtering: the strip is drawn smaller than its 48 px cell). Null until the
 * strip has loaded, so the panel can skip the icon and repaint on arrival.
 */
export function talentIconFrame(
  scene: Phaser.Scene,
  name: string,
): { key: string; frame: string } | null {
  const { key, size } = TALENT_ICON_SHEET;
  if (!scene.textures?.exists?.(key)) return null;
  const tex = scene.textures.get(key);
  if (!tex.has(name)) {
    TALENT_ICON_NAMES.forEach((icon, i) => {
      if (!tex.has(icon)) tex.add(icon, 0, i * size, 0, size, size);
    });
    tex.setFilter(Phaser.Textures.FilterMode.LINEAR);
  }
  const frame = TALENT_ICON_NAMES.includes(name) ? name : TALENT_ICON_FALLBACK;
  return { key, frame };
}
