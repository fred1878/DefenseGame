/**
 * Geometry of a shop slip: the 246x130 card's rows, faces and tag tones.
 * The numbers sit apart from the drawing so a row can move on its own.
 */
export const CARD_W = 246;
export const CARD_H = 130;

/** Inner padding of a slip, and the tile it holds at its top-left. */
export const PAD = 8;
export const TILE = 54;
/** Left edge of the slip's text column (right of the tile) and its right edge. */
export const TEXT_X = PAD + TILE + PAD;
export const TEXT_R = CARD_W - 9;
/** Rows of the slip, top to bottom. */
export const NAME_Y = 6;
/** Single-line title: meta and stats sit higher so the spare name row fits a stat line. */
export const META_Y = 26;
export const STAT_Y = 41;
export const STAT_PITCH = 15;
export const FLAG_Y = 80;
/**
 * A two-line name (the mockup's `.card.n2`): it sits a pixel higher in the
 * smaller face, and the rows under it tighten so the slip keeps its six rows
 * and the compare band stays at the foot.
 */
export const NAME_TALL_Y = 4;
export const META_TALL_Y = 35;
export const STAT_TALL_Y = 51;
export const FLAG_TALL_Y = 82;
/**
 * Face of the name on one line, and of a name that needs two. The slips were
 * set at 12/10 with 9–10 px for the meta, stat and band rows, which reads as
 * microprint on a phone; every face on the slip is a step larger now, and the
 * rows under it are spaced (and the slip taller) to hold it.
 */
export const NAME_PX = 14;
export const NAME_TALL_PX = 12;
/** Compare band height and its foot row inside the slip. */
export const BAND_H = 24;
/**
 * Leave a strip of `cardFace` above the band and inside the inner rim — the
 * same inset the selection gold uses — so the darker row never meets the border.
 */
export const BAND_RIM_INSET = 3;
export const BAND_FACE_GAP = 2;
export const BAND_Y = CARD_H - BAND_RIM_INSET - BAND_FACE_GAP - BAND_H;
/** Middle of the compare band: its lead and its changes share this line. */
export const BAND_MID = BAND_Y + BAND_H / 2;
/** Gap between two changes in the band. */
export const BAND_GAP = 8;
/** Least room a lone, trimmed change is worth showing in the band. */
export const BAND_LONE_MIN = 48;
/** Tag row: two lozenges, the count the mockup's slips carry. */
export const TAGS = 2;
/** Tag lozenge height and label size — bumped from 13/9 so chips read on a phone. */
export const FLAG_H = 17;
export const FLAG_FONT = 11;
/** Horizontal pad inside a tag chip, each side. */
export const FLAG_PAD_X = 6;
/** A stat line's separator run: a dim dot with the space around it. */
export const SEPARATOR = /^[\s·]+$/;

/** Tag faces: the mockup's flat pixel lozenges, by what the tag says. */
export const FLAG_TONE: Record<string, { face: string; ink: string }> = {
  gold: { face: "#8a6a2a", ink: "#fbe7b6" },
  violet: { face: "#553a78", ink: "#e8ddff" },
  rose: { face: "#8a2b23", ink: "#ffe3d9" },
  orange: { face: "#95501a", ink: "#ffe6c9" },
  blue: { face: "#2c5286", ink: "#e2efff" },
};
