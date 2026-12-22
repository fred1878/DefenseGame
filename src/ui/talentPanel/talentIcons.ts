import type Phaser from "phaser";
import { bustAssetUrl } from "../../buildId";
import { stripFrame } from "../icons/stripFrames";

/**
 * Talent tree art: white silhouettes from game-icons.net (CC BY 3.0, credited
 * in `CREDITS.md`), packed one 48 px frame per talent in
 * `public/assets/talent/talent-icons-48.png`. This is the talents' own set,
 * chosen for each talent's name — not the line icons the gear and shop panels
 * share, so a talent never reads as another screen's button.
 *
 * Frame order is this list. `scripts/data/talent-icons.json` holds the same
 * order with each icon's author (rebuild with
 * `node scripts/assets/build-talent-icons.mjs`); a test keeps the two
 * together. The game tints each frame.
 */
export const TALENT_ICON_NAMES = [
  "sword-slice",
  "footprint",
  "armoured-shell",
  "warhammer",
  "bleeding-wound",
  "bloody-sword",
  "sword-spin",
  "dervish-swords",
  "sword-clash",
  "crossed-swords",
  "barbute",
  "hammer-drop",
  "spinning-blades",
  "shield-reflect",
  "blood",
  "battle-axe",
  "life-support",
  "visored-helm",
  "small-fire",
  "hand-grip",
  "explosive-materials",
  "static",
  "battery-pack",
  "skull-crack",
  "unlit-bomb",
  "flame",
  "fireball",
  "scissors",
  "dynamite",
  "chain-lightning",
  "shatter",
  "tripwire",
  "implosion",
  "mushroom-cloud",
  "explosion-rays",
  "gear-hammer",
  "skeletal-hand",
  "crossed-bones",
  "skull-mask",
  "snowflake-2",
  "bone-knife",
  "skull-shield",
  "gift-of-knowledge",
  "candle-flame",
  "candles",
  "crowned-skull",
  "lotus-flower",
  "raise-skeleton",
  "ribcage",
  "chained-heart",
  "magic-swirl",
  "triple-skulls",
  "crown-of-thorns",
  "joint",
  "hourglass",
  "stopwatch",
  "sands-of-time",
  "empty-hourglass",
  "pocket-watch",
  "time-synchronization",
  "alarm-clock",
  "backward-time",
  "time-trap",
  "pendulum-swing",
  "boot-prints",
  "windy-stripes",
  "extra-time",
  "temporary-shield",
  "time-bomb",
  "player-time",
  "anticlockwise-rotation",
  "clockwork",
  "duration",
  "dice-six-faces-six",
  "coinflip",
  "clover",
  "dice-target",
  "dice-six-faces-five",
  "charm",
  "bullseye",
  "inverted-dice-1",
  "firework-rocket",
  "dice-fire",
  "card-play",
  "bowie-knife",
  "all-for-one",
  "card-pickup",
  "life-in-the-balance",
  "card-draw",
  "crowned-heart",
  "heart-necklace",
  "spade-skull",
  "armadillo",
  "heart-plus",
  "heart-wings",
  "sharped-teeth-skull",
  "meat",
  "steeltoe-boots",
  "bracers",
  "spartan",
  "templar-shield",
  "riot-shield",
  "tree-growth",
  "crenulated-shield",
  "all-seeing-eye",
  "rock",
  "mailed-fist",
  "half-dead",
  "heart-stake",
  "spears",
  "crosshair",
  "beast-eye",
  "arrowhead",
  "high-shot",
  "frozen-arrow",
  "broadhead-arrow",
  "eye-target",
  "smash-arrows",
  "striking-arrows",
  "headshot",
  "spark-spirit",
  "evil-hand",
] as const;
export type TalentIconName = (typeof TALENT_ICON_NAMES)[number];

/** Drawn when a tree or node names an icon the strip does not carry. */
export const TALENT_ICON_FALLBACK = "crossed-swords" satisfies TalentIconName;

const NAMES: ReadonlySet<string> = new Set(TALENT_ICON_NAMES);

/** True for a name the strip carries, narrowing a data string to its type. */
export function isTalentIcon(name: string): name is TalentIconName {
  return NAMES.has(name);
}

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
    bustAssetUrl(`${TALENT_ICON_ROOT}/${TALENT_ICON_SHEET.file}`),
  );
}

/**
 * Texture key + frame for `name`, slicing that cell on first use (smooth
 * filtering: the strip is drawn smaller than its 48 px cell). Null until the
 * strip has loaded, so the panel can skip the icon and repaint on arrival.
 */
export function talentIconFrame(
  scene: Phaser.Scene,
  name: string,
): { key: string; frame: TalentIconName } | null {
  return stripFrame(
    scene,
    TALENT_ICON_SHEET,
    TALENT_ICON_NAMES,
    isTalentIcon(name) ? name : TALENT_ICON_FALLBACK,
  );
}
