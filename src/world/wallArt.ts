import type Phaser from "phaser";
import {
  structureBodyTexture,
  wallConnectTexture,
} from "../content/structureAssets";
import type { StructureTypeId } from "../structures/structureTypes";
import {
  isWallTileType,
  type WallCore,
  type WallVariantPass,
  WALL_LINK,
  WALL_LINK_HORIZONTAL,
  WALL_LINK_VERTICAL,
  wallVariantPasses,
} from "../structures/wallConnections";

/**
 * Connected palisade art, baked at runtime from the tier's own sprite.
 *
 * The base sprites (`palisade_l2` / `wall` L2 castle wall, `wall_low` stone fence) are one
 * horizontal segment per tile with a margin of transparent ground at both ends,
 * so two of them side by side do not touch. A linked tile is composited
 * from up to two orientations of that same sprite (see
 * `src/structures/wallConnections.ts` for the masks and the passes):
 *
 * - a wall that runs left-right is the sprite, spread across the whole width
 *   of the tile so a run of them meets with no ground showing between;
 * - a wall that runs up-down is the sprite's top face — the coping — turned a
 *   quarter turn, narrower than a whole segment so it reads as a wall seen from
 *   above rather than a block lying on its side;
 * - where a run turns, each wall is cut to the half it runs into, so the tile is
 *   an L (or the leg of a T) instead of a plus; the horizontal wall's cut
 *   reaches half the vertical wall's width past the middle, so the corner closes
 *   on the leg's far edge.
 *
 * Nothing is stretched from one tile into the next: each segment paints its own
 * tile — the horizontal wall edge to edge, the vertical one its own thickness —
 * so a run reads as the tile it is, drawn on.
 *
 * Every variant is baked once per scene and cached under its texture key, and
 * only for masks that actually occur in the layout. A scene that cannot make a
 * canvas (a headless test, a cold open) keeps the plain sprite.
 */

/** The slice of the 2D context this needs (headless test scenes stub it). */
type PaintContext = {
  imageSmoothingEnabled?: boolean;
  clearRect?: (x: number, y: number, w: number, h: number) => void;
  drawImage?: (...args: never[]) => void;
  getImageData?: (
    x: number,
    y: number,
    w: number,
    h: number,
  ) => { data: ArrayLike<number> };
  save?: () => void;
  restore?: () => void;
  translate?: (x: number, y: number) => void;
  scale?: (x: number, y: number) => void;
  rotate?: (angle: number) => void;
  beginPath?: () => void;
  rect?: (x: number, y: number, w: number, h: number) => void;
  clip?: () => void;
};

/** Alpha above which a pixel counts as art (palette sprites use binary alpha). */
const OPAQUE_ALPHA = 8;

/**
 * Opaque art box of a tile's sprite in source pixels, or null when the pixels
 * cannot be read (a stubbed context, a tainted canvas).
 */
export function opaqueBounds(
  ctx: PaintContext,
  width: number,
  height: number,
): WallCore | null {
  if (typeof ctx.getImageData !== "function") return null;
  try {
    const { data } = ctx.getImageData(0, 0, width, height);
    return artBox(data, width, height);
  } catch {
    return null;
  }
}

/** The box the opaque pixels of `data` fall in, or null when there are none. */
function artBox(
  data: ArrayLike<number>,
  width: number,
  height: number,
): WallCore | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if ((data[(y * width + x) * 4 + 3] ?? 0) <= OPAQUE_ALPHA) continue;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** `drawImage(image, dx, dy)` on a stubbed or real 2D context. */
function drawAt(
  ctx: PaintContext,
): ((image: CanvasImageSource, dx: number, dy: number) => void) | null {
  const draw = ctx.drawImage?.bind(ctx) as unknown as
    | ((image: CanvasImageSource, dx: number, dy: number) => void)
    | undefined;
  return draw ?? null;
}

/** A blank canvas of the tile's size, or null when the page cannot make one. */
type Scratch = (width: number, height: number) => HTMLCanvasElement | null;

/**
 * Share of the sprite's height that is the wall's top face. A wall seen from
 * above is its coping, not its whole front: turning the whole block lays the
 * face (and its windows) on its side, which reads as a fallen wall. The top
 * band alone turns into a wall running the other way.
 */
const WALL_TOP_SHARE = 0.45;

/**
 * Share of a tile's height given to the bit of the wall's own face where the
 * vertical wall stops: the cap you see where a wall coming down the screen ends,
 * at the bottom of a run or at the elbow of an L or a T. Every other segment of
 * the run is coping all the way to the tile edge, so the top face stretches over
 * the joint to the segment above instead of dashing.
 */
const WALL_FACE_SHARE = 0.3;

/**
 * Width of a turned wall, as a share of the wall's own thickness. The top face
 * as painted is shallower than the block is thick, so it is spread to this much
 * — thinner than an upright segment, which is how a wall looks from above.
 */
const WALL_VERTICAL_WIDTH_SHARE = 0.7;

/**
 * Lengths of the two bands a turned wall is made of, in tile pixels: the top
 * face, and — only where the wall stops — the bit of side face that caps it.
 * Together they are the tile's height, so the top face covers the joint.
 */
export function verticalWallBands(
  height: number,
  faceBelow: boolean,
): { coping: number; face: number } {
  const face = faceBelow
    ? Math.max(1, Math.round(height * WALL_FACE_SHARE))
    : 0;
  return { coping: Math.max(1, height - face), face };
}

/**
 * Whether the vertical part of this tile ends on the wall's face: the bottom of
 * a run, or the leg of a corner or T that is cut at the elbow. A wall that
 * carries straight on past the tile is coping the whole way, so its top face
 * covers the joint instead.
 */
export function verticalEndsOnFace(mask: number): boolean {
  const horizontal = mask & WALL_LINK_HORIZONTAL;
  const vertical = mask & WALL_LINK_VERTICAL;
  if (vertical === 0) return false;
  if ((mask & WALL_LINK.south) === 0) return true;
  return horizontal !== 0 && vertical !== WALL_LINK_VERTICAL;
}

/** Width a wall drawn up the screen is given, from the wall's own thickness. */
export function verticalWallWidth(core: WallCore): number {
  return Math.max(
    2,
    Math.round(Math.min(core.w, core.h) * WALL_VERTICAL_WIDTH_SHARE),
  );
}

/**
 * The wall as seen running up the screen, inside the tile: its top face turned a
 * quarter turn, and — where the run ends at the bottom — the bit of the wall's
 * side face drawn directly below it, the same horizontal sprite turned the same
 * way. A segment with a segment under it is coping to the tile's bottom edge, so
 * the top face covers the connecting space and stacked sections read as one
 * wall; only the last one shows a face.
 *
 * Each band keeps its own pixels: it samples as much of the sprite's length as
 * it is long on screen, so nothing is squashed. Returns the tile-sized canvas, or
 * null when the page cannot make one (the headless path) — the caller then falls
 * back to the upright sprite.
 */
function turnedWallTop(
  scratch: Scratch,
  source: CanvasImageSource,
  core: WallCore,
  width: number,
  height: number,
  faceBelow: boolean,
): CanvasImageSource | null {
  const canvas = scratch(width, height);
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx || typeof ctx.drawImage !== "function") return null;
  ctx.imageSmoothingEnabled = false;

  const thickness = verticalWallWidth(core);
  const { coping: copingLength, face: faceLength } = verticalWallBands(
    height,
    faceBelow,
  );
  const copingDepth = Math.max(1, Math.round(core.h * WALL_TOP_SHARE));
  const faceDepth = Math.max(1, core.h - copingDepth);

  /** One band of the wall, turned to run down the screen from `top`. */
  const band = (
    sourceY: number,
    sourceDepth: number,
    length: number,
    top: number,
  ): void => {
    const sourceWidth = Math.max(1, Math.round((core.w * length) / height));
    ctx.save?.();
    ctx.translate?.(width / 2, top + length / 2);
    ctx.rotate?.(Math.PI / 2);
    ctx.drawImage?.(
      source,
      core.x,
      sourceY,
      sourceWidth,
      sourceDepth,
      -length / 2,
      -thickness / 2,
      length,
      thickness,
    );
    ctx.restore?.();
  };

  band(core.y, copingDepth, copingLength, 0);
  if (faceLength > 0) {
    band(core.y + copingDepth, faceDepth, faceLength, copingLength);
  }

  return canvas;
}

/** Draw one orientation, cut to its half of the tile at a turn. */
function drawPass(
  ctx: PaintContext,
  pass: WallVariantPass,
  paint: () => void,
): void {
  const clip = pass.clip;
  const canClip =
    clip !== null &&
    typeof ctx.save === "function" &&
    typeof ctx.restore === "function" &&
    typeof ctx.beginPath === "function" &&
    typeof ctx.rect === "function" &&
    typeof ctx.clip === "function";
  if (!clip || !canClip) {
    paint();
    return;
  }
  ctx.save?.();
  ctx.beginPath?.();
  ctx.rect?.(clip.x, clip.y, clip.w, clip.h);
  ctx.clip?.();
  paint();
  ctx.restore?.();
}

/** Paint one connected variant: each orientation of the wall in turn. */
function paintVariant(
  ctx: PaintContext,
  source: CanvasImageSource,
  scratch: Scratch,
  width: number,
  height: number,
  mask: number,
): void {
  const draw = drawAt(ctx);
  if (!draw) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect?.(0, 0, width, height);
  draw(source, 0, 0);
  const core = opaqueBounds(ctx, width, height);
  if (!core) return;
  ctx.clearRect?.(0, 0, width, height);
  const tile = { w: width, h: height };
  // Where the vertical wall stops — the bottom of a run, or the leg of a
  // corner or T — it ends on the wall's face; where it carries on, it is coping
  // stretched over the joint to the next segment.
  const turned = turnedWallTop(
    scratch,
    source,
    core,
    width,
    height,
    verticalEndsOnFace(mask),
  );
  const passes = wallVariantPasses(mask, tile, verticalWallWidth(core));
  const canSpread =
    typeof ctx.save === "function" &&
    typeof ctx.restore === "function" &&
    typeof ctx.translate === "function" &&
    typeof ctx.scale === "function";
  for (const pass of passes) {
    const vertical = pass.orientation === "vertical";
    const image = vertical ? (turned ?? source) : source;
    drawPass(ctx, pass, () => {
      if (vertical || !canSpread) {
        draw(image, 0, 0);
        return;
      }
      // The horizontal wall spans the tile: scale its art box out to the tile's
      // full width, so a run of segments touches instead of showing ground.
      ctx.save?.();
      ctx.scale?.(width / core.w, 1);
      ctx.translate?.(-core.x, 0);
      draw(image, 0, 0);
      ctx.restore?.();
    });
  }
}

/** Hand a painted canvas to the scene, painted first so it uploads once. */
function bake(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  source: CanvasImageSource,
  mask: number,
): boolean {
  const scratch: Scratch = (w, h) => {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx && typeof ctx.drawImage === "function") {
      paintVariant(ctx, source, scratch, width, height, mask);
      if (scene.textures.addCanvas(key, canvas)) return true;
    }
  }
  if (typeof scene.textures.createCanvas !== "function") return false;
  const texture = scene.textures.createCanvas(key, width, height);
  const ctx = texture?.getContext();
  if (!texture || !ctx) return false;
  paintVariant(ctx, source, scratch, width, height, mask);
  texture.refresh();
  return true;
}

/**
 * Make sure the connected variant of a wall tile exists in the scene and return
 * its texture key, or null when there is none (the palisade L1, no neighbours, a
 * type that is not a wall, or a scene that cannot bake a canvas — the caller
 * then draws the plain sprite).
 */
export function ensureWallTexture(
  scene: Phaser.Scene,
  typeId: StructureTypeId,
  level: number,
  mask: number,
): string | null {
  if (!isWallTileType(typeId)) return null;
  const key = wallConnectTexture(typeId, level, mask);
  if (!key) return null;
  if (scene.textures.exists(key)) return key;
  // The type's plain segment: the connected variants are baked from its art.
  const base = structureBodyTexture(typeId, level);
  if (!scene.textures.exists(base)) return null;
  const image = scene.textures.get(base).getSourceImage() as unknown as
    | (CanvasImageSource & { width?: number; height?: number })
    | undefined;
  const width = Math.round(Number(image?.width));
  const height = Math.round(Number(image?.height));
  if (!image || !(width > 0) || !(height > 0)) return null;
  return bake(scene, key, width, height, image, mask) ? key : null;
}
