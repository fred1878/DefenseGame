import Phaser from "phaser";
import {
  WALL_BAND_TEXTURE,
  WALL_GATE_SETS,
  type WallGateSetKey,
} from "../../content/assets";
import { wallBandSegmentCount, wallGatePlacement } from "../../config/defense";

/**
 * The settlement wall used to be a flat grey rectangle. It is now a band of
 * stone wall segments drawn in 3/4 view — a lit top face over a cobble front
 * (CC0 orthogonal wall render by LukeMS) — so it reads as a thick wall the same
 * way the palisade and the other structures do, not as a wallpapered strip.
 *
 * Two segments from that same set are mixed along the band because one tile
 * repeated across the field shows its brick courses lining up every 32 px.
 *
 * Damage is carried by knocking courses off the top of a section, never by tint,
 * by swapping in art from another set or by squashing the segment:
 *
 * - `cracked` ({@link WALL_BAND_CRACKED_AT}): every fourth section loses its
 *   coping and a few courses, so a notch of sky shows above it.
 * - `critical` ({@link WALL_BAND_CRITICAL_AT}): every other section is down to a
 *   low stump, so the wall is mostly gaps.
 *
 * A broken section is drawn as three strips of its own texture, each cut to its
 * own depth ({@link wallBandTileCutColumns}), so its head steps down in a ragged
 * stair instead of a ruled line. The stair leans the other way from section to
 * section, so neighbouring breaks do not look stamped from one tile. Every tile
 * keeps its foot on the line enemies hit, and the bricks left standing stay at
 * 1:1 scale because the cut is a crop: the art is never squashed.
 *
 * Whole sections still draw one plain image, so the intact band has no seams and
 * costs no extra draws; the strips sit hidden until the wall cracks.
 */

/** HP fraction below which the band shows knocked-out sections. */
export const WALL_BAND_CRACKED_AT = 0.66;
/** HP fraction below which the band reads as close to falling. */
export const WALL_BAND_CRITICAL_AT = 0.33;

/** Source pixels in one wall segment (the art is 32×32). */
export const WALL_BAND_TILE_SOURCE_PX = 32;

/** A knocked-out section every this many tiles once the wall cracks. */
const CRACKED_STUB_STRIDE = 4;
const CRACKED_STUB_OFFSET = 2;
/** Every other tile is a stump once the wall is nearly down. */
const CRITICAL_STUB_STRIDE = 2;
const CRITICAL_STUB_OFFSET = 1;

/** Source pixels cut off the middle of a broken section, plus its wobble. */
const CRACKED_CUT_PX = 12;
const CRACKED_CUT_WOBBLE_PX = 4;
const CRITICAL_CUT_PX = 18;
const CRITICAL_CUT_WOBBLE_PX = 3;

/** Source pixels knocked off the top of every gate segment at each look. */
export const WALL_GATE_CRACKED_CUT_PX = 10;
export const WALL_GATE_CRITICAL_CUT_PX = 18;

/**
 * The strips a broken section is drawn as: `x` and `width` in source pixels,
 * cut from the segment's own texture. Three strips are the fewest that give the
 * head two steps — a ragged break — where a two-piece cut would only notch one
 * end.
 */
const CUT_STRIPS = [
  { x: 0, width: 11 },
  { x: 11, width: 10 },
  { x: 21, width: 11 },
] as const;

/**
 * How far each strip is cut above or below the section's middle depth: shallow
 * at one end to deepest at the other, so the head slides down in steps.
 */
const CUT_STRIP_SPREAD_PX = [-4, 0, 4];

/** Mix order: mostly the plain segment, with the second one slipped between. */
const SEGMENT_CYCLE = [
  WALL_BAND_TEXTURE.stone,
  WALL_BAND_TEXTURE.stoneB,
  WALL_BAND_TEXTURE.stone,
  WALL_BAND_TEXTURE.stone,
  WALL_BAND_TEXTURE.stoneB,
  WALL_BAND_TEXTURE.stoneB,
  WALL_BAND_TEXTURE.stone,
  WALL_BAND_TEXTURE.stoneB,
] as const;

export type WallBandLook = "solid" | "cracked" | "critical";

/** Which segment art a band tile of `index` is drawn with. */
export function wallBandTileTexture(index: number): string {
  /* v8 ignore next -- a non-negative index always lands inside the cycle */
  return SEGMENT_CYCLE[index % SEGMENT_CYCLE.length] ?? WALL_BAND_TEXTURE.stone;
}

/** Deterministic 0…1 wobble, so no two knocked-out sections cut to the same depth. */
function cutWobble(index: number): number {
  return ((index * 11) % 5) / 4;
}

/** Source pixels cut off the middle of one section at a look; `0` keeps it whole. */
function cutPeakPx(look: WallBandLook, index: number): number {
  if (
    look === "cracked" &&
    index % CRACKED_STUB_STRIDE === CRACKED_STUB_OFFSET
  ) {
    return (
      CRACKED_CUT_PX + Math.round(CRACKED_CUT_WOBBLE_PX * cutWobble(index))
    );
  }
  if (
    look === "critical" &&
    index % CRITICAL_STUB_STRIDE === CRITICAL_STUB_OFFSET
  ) {
    return (
      CRITICAL_CUT_PX + Math.round(CRITICAL_CUT_WOBBLE_PX * cutWobble(index))
    );
  }
  return 0;
}

/**
 * Source pixels cut off each strip of one section, left to right. A broken
 * section is not sliced level across its width: the strips step down from one
 * end to the other around its middle depth, and the end that is cut deepest
 * swaps from section to section, so the head reads as a jagged break rather than
 * a ruled line. An uncut section reports a zero for every strip.
 */
export function wallBandTileCutColumns(
  look: WallBandLook,
  index: number,
): number[] {
  const peak = cutPeakPx(look, index);
  if (peak <= 0) return CUT_STRIP_SPREAD_PX.map(() => 0);
  const offsets =
    cutWobble(index) >= 0.5
      ? [...CUT_STRIP_SPREAD_PX].reverse()
      : CUT_STRIP_SPREAD_PX;
  return offsets.map((offset) =>
    Phaser.Math.Clamp(peak + offset, 1, WALL_BAND_TILE_SOURCE_PX - 1),
  );
}

/** One band tile: the intact segment plus its cuttable strips. */
export type WallBandSection = {
  /** The whole segment, shown while every course at this section stands. */
  whole: Phaser.GameObjects.Image;
  /** Strips of the same segment, shown instead of `whole` once it is cut. */
  columns: Phaser.GameObjects.Image[];
};

export type WallGateSection = {
  /** The whole gate tile, shown while the gate is intact. */
  whole: Phaser.GameObjects.Image;
  /** Vertical strips of the same tile, shown when its head is broken. */
  columns: Phaser.GameObjects.Image[];
};

export type WallGate = {
  /** Left → right gate segments, each one wall tile wide. */
  sections: WallGateSection[];
  look: WallBandLook;
};

export type WallBand = {
  tiles: WallBandSection[];
  gate: WallGate | null;
  look: WallBandLook;
};

export type WallBandInput = {
  scene: Phaser.Scene;
  leftX: number;
  topY: number;
  width: number;
  tileSize: number;
  /** Optional gate set drawn across the middle of the band. */
  gate?: { setKey: WallGateSetKey; tilesWide?: number };
  /**
   * Draw depth for every band piece. `0` keeps the band under the bodies; a
   * south wall passes a depth above them, so a body at its foot is hidden.
   */
  depth?: number;
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void;
};

/** Which look a wall HP fraction (`1` untouched … `0` fallen) draws. */
export function wallBandLook(hpFraction: number): WallBandLook {
  const fraction = Number.isFinite(hpFraction)
    ? Phaser.Math.Clamp(hpFraction, 0, 1)
    : 1;
  if (fraction <= WALL_BAND_CRITICAL_AT) return "critical";
  if (fraction <= WALL_BAND_CRACKED_AT) return "cracked";
  return "solid";
}

/**
 * Draw one section at a look: either its whole image or its strips, each
 * cropped to its own depth.
 *
 * The pieces are sized and placed once, when the band is built, and a crop is
 * anchored to the frame, so a cut strip grows downwards from the frame's foot:
 * the tile stays put, keeps its 1:1 brick scale, and only its head drops.
 */
function laySection(
  section: WallBandSection,
  look: WallBandLook,
  index: number,
): void {
  const depths = wallBandTileCutColumns(look, index);
  const intact = depths.every((depth) => depth === 0);
  section.whole.setVisible(intact);
  section.columns.forEach((column, slot) => {
    const strip = CUT_STRIPS[slot]!;
    /* v8 ignore next -- every strip slot has a depth from wallBandTileCutColumns */
    const depth = depths[slot] ?? 0;
    column.setVisible(!intact);
    if (intact) return;
    column.setCrop(
      strip.x,
      depth,
      strip.width,
      WALL_BAND_TILE_SOURCE_PX - depth,
    );
  });
}

/**
 * Cut depth for one gate segment at a look: every segment loses its head as the
 * wall drops, with a small deterministic wobble so the four breaks do not line
 * up across the gate.
 */
export function wallGateCutPx(look: WallBandLook, index: number): number {
  if (look === "solid") return 0;
  const peak =
    look === "cracked" ? WALL_GATE_CRACKED_CUT_PX : WALL_GATE_CRITICAL_CUT_PX;
  return Phaser.Math.Clamp(
    peak + ((index * 3) % 5) - 2,
    1,
    WALL_BAND_TILE_SOURCE_PX - 1,
  );
}

/**
 * Cut depth per strip of one gate segment: the head steps down across the tile
 * so a broken gate ends in a ragged splinter line rather than a ruler cut. The
 * high end swaps by segment so neighbouring breaks do not share a silhouette.
 */
export function wallGateCutColumns(
  look: WallBandLook,
  index: number,
): number[] {
  const peak = wallGateCutPx(look, index);
  if (peak <= 0) return CUT_STRIPS.map(() => 0);
  const offsets =
    index % 2 === 0
      ? [...CUT_STRIP_SPREAD_PX]
      : [...CUT_STRIP_SPREAD_PX].reverse();
  return offsets.map((offset) =>
    Phaser.Math.Clamp(peak + offset, 1, WALL_BAND_TILE_SOURCE_PX - 1),
  );
}

function layGate(gate: WallGate, look: WallBandLook): void {
  /* v8 ignore next -- called only when the band moved off the look the gate holds */
  if (gate.look === look) return;
  gate.look = look;
  const intact = look === "solid";
  gate.sections.forEach((section, index) => {
    section.whole.setVisible(intact);
    const depths = wallGateCutColumns(look, index);
    section.columns.forEach((column, slot) => {
      column.setVisible(!intact);
      /* v8 ignore next -- layGate only runs for a broken look, never for solid */
      if (intact) return;
      const strip = CUT_STRIPS[slot]!;
      /* v8 ignore next -- every strip slot has a depth from wallGateCutColumns */
      const depth = depths[slot] ?? 0;
      column.setCrop(
        strip.x,
        depth,
        strip.width,
        WALL_BAND_TILE_SOURCE_PX - depth,
      );
    });
  });
}

/** Build the band as images per tile (the trimmed Phaser has no TileSprite). */
export function createWallBand(input: WallBandInput): WallBand {
  const { scene, leftX, topY, registerWorldDraw } = input;
  const tile = Math.max(1, Math.round(input.tileSize));
  const count = wallBandSegmentCount(input.width, tile);
  const scale = tile / WALL_BAND_TILE_SOURCE_PX;
  const depth = input.depth ?? 0;
  const tiles: WallBandSection[] = [];
  for (let i = 0; i < count; i++) {
    const centerX = leftX + tile * (i + 0.5);
    const key = wallBandTileTexture(i);
    // The segment's shading is asymmetric, so a plain repeat leaves a hard seam
    // every tile. Mirroring alternate copies joins light edge to light edge and
    // hides the repetition.
    const flipX = i % 2 === 1;
    const makePiece = () => {
      const piece = scene.add.image(centerX, topY + tile * 0.5, key);
      piece.setFlipX(flipX).setScale(scale).setDepth(depth);
      registerWorldDraw?.(piece);
      return piece;
    };

    const whole = makePiece();
    const columns = CUT_STRIPS.map(() => makePiece().setVisible(false));
    tiles.push({ whole, columns });
  }

  let gate: WallGate | null = null;
  if (input.gate) {
    const set = WALL_GATE_SETS[input.gate.setKey];
    // The gate's place comes from the shared layout, the one the damage span
    // also reads: the drawn gate and the gate that takes hits cannot drift.
    const placement = wallGatePlacement(count, input.gate.tilesWide ?? 4);
    const gateCount = placement.count;
    const start = placement.start;
    const sections: WallGateSection[] = [];
    for (let i = 0; i < gateCount; i++) {
      const key =
        i === 0 ? set.left : i === gateCount - 1 ? set.right : set.middle;
      const centerX = leftX + tile * (start + i + 0.5);
      const centerY = topY + tile * 0.5;
      const makePiece = () => {
        const piece = scene.add.image(centerX, centerY, key);
        piece.setScale(scale).setDepth(depth);
        registerWorldDraw?.(piece);
        return piece;
      };
      const whole = makePiece();
      const columns = CUT_STRIPS.map(() => makePiece().setVisible(false));
      sections.push({ whole, columns });
    }
    gate = { sections, look: "solid" };
  }

  return { tiles, gate, look: "solid" };
}

/** Knock courses off the band when the wall crosses a damage threshold. */
export function syncWallBandDamage(
  band: WallBand | null | undefined,
  hpFraction: number,
): void {
  if (!band) return;
  const look = wallBandLook(hpFraction);
  if (look === band.look) return;
  band.look = look;
  band.tiles.forEach((section, index) => {
    laySection(section, look, index);
  });
  if (band.gate) layGate(band.gate, look);
}
