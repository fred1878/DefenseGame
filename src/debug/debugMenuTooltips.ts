/** Debug menu ⓘ tooltip copy (DefenseUIbot `debug-menu-tooltips.md`, v2). */
export type DebugTooltip = {
  intro: string;
  options?: Array<{ name: string; text: string }>;
  footnote: string;
};

export const DEBUG_TOOLTIPS: Record<string, DebugTooltip> = {
  sfx: {
    intro:
      "Volume of every sound effect, as a percentage of each clip's own level. 0 mutes them.",
    footnote: "Applies instantly. Lasts this session only.",
  },
  music: {
    intro:
      "Volume of the looping screen music, as a percentage of its base level. 0 mutes it.",
    footnote: "Applies instantly. Saved on this device.",
  },
  filter: {
    intro: "How pixel art is smoothed when scaled up.",
    options: [
      { name: "Nearest", text: "sharp, blocky pixels (default)." },
      { name: "Linear", text: "smooth everything; softer, blurrier." },
      { name: "Hybrid", text: "sharp art, smooth spell effects." },
    ],
    footnote: "No performance cost. Restarts the night.",
  },
  cam: {
    intro:
      "Snaps the camera to whole pixels as it follows you. On stops ground tiles shimmering; off scrolls more smoothly but can shimmer.",
    footnote: "No performance cost. Applies instantly.",
  },
  renderer: {
    intro:
      "Snaps every sprite to whole pixels. On keeps pixel art crisp while moving; off moves more smoothly but art can wobble or blur.",
    footnote: "No performance cost. Applies instantly.",
  },
  autoround: {
    intro:
      "Rounds the game canvas size to whole pixels when it fits the window. On avoids a slightly blurry canvas at odd window sizes.",
    footnote: "No performance cost. Applies instantly.",
  },
  world: {
    intro:
      "Size of the world art and its collision boxes (1×, 2×, 3×; default 2×). Bigger shows chunkier art but less of the map.",
    footnote: "Restarts the night. Lasts this session only.",
  },
  fullscreen: {
    intro:
      "Switches the browser to fullscreen. Not available on iOS, where it shows N/A.",
    footnote: "No performance cost.",
  },
  zerocd: {
    intro:
      "Your spell bar ignores cooldowns: spells are always ready and casts do not start a timer.",
    footnote: "Defense only. Saved with this run.",
  },
  noaggro: {
    intro:
      "Enemies keep sieging the wall and ignore you: no chase, no chase memory, and no melee swings on the player.",
    footnote: "Defense only. Saved with this run.",
  },
  infwall: {
    intro:
      "Enemy hits still play wall impact effects, but the night's wall HP bar does not drop.",
    footnote:
      "Defense only. Saved with this run. The buildings you place are a separate switch.",
  },
  infstruct: {
    intro:
      "Anything you place on the field keeps its HP: palisades, turrets, kegs and the rest. Enemy swings and blasts cannot break them.",
    footnote:
      "Defense only. Saved with this run. The night's wall is a separate switch.",
  },
  sandbox: {
    intro:
      "Turns on infinite gold, zero spell cooldown, ignore player aggro, infinite wall and building HP, and 100% SFX for stream or repro nights.",
    footnote: "Saved with this run. Does not change overlays or graphics.",
  },
};
