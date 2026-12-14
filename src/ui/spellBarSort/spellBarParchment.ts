import type Phaser from "phaser";
import {
  PARCHMENT_GRAIN,
  PARCHMENT_GRAIN_CACHE_LIMIT,
  PARCHMENT_GRAIN_SCALE,
  PARCHMENT_SLICE,
  PARCHMENT_TEXTURE,
  type ParchmentGrain,
  type ParchmentTexture,
} from "../../content/parchment";

/** Grain opacity: light enough that the ink and the spell icons still read. */
const PAPER_GRAIN_ALPHA = 0.7;

/**
 * The spell-bar mockup's aged-paper palette: every Arne16 tone pulled toward
 * sepia vellum. `PARCHMENT` holds Phaser ints, `PARCHMENT_CSS` the same colours
 * as strings for text styles.
 */
const PARCHMENT_HEX = {
  /** Page tone; every paper panel sits on this so torn notches do not show. */
  paper: "#dfcdab",
  /** Panel fill: the tone the parchment art is baked against. */
  paperPanel: "#e3d29a",
  /** Lighter sheet: the bar plate and the spell card, over the page tone. */
  paperLight: "#f3e8c9",
  /** Secondary paper: inactive tabs, chips, slot frames, buttons. */
  paper2: "#c4a685",
  /** Rules and hairlines. */
  paper3: "#a58871",
  /** Desk the page lies on: dark walnut around the sheet's torn edge. */
  desk: "#47382a",
  ink: "#332a2b",
  ink2: "#463a37",
  ink3: "#6a5a52",
  /** Sealing wax: totals, selection, the Clear action. */
  wax: "#6b3f3f",
  /** Gilt ink on the auto-cast slot frame. */
  brass: "#b0843e",
  waxBright: "#7d3b3d",
  gold: "#5a443c",
  frost: "#3b5b78",
  arcane: "#5b4a5e",
  positive: "#3f5b48",
  fire: "#7d3b3d",
  lightning: "#6a5630",
  water: "#3c6172",
  physical: "#55595e",
  /** Empty-cell dash. */
  dash: "#7d6c5c",
} as const;

export type ParchmentColor = keyof typeof PARCHMENT_HEX;

export const PARCHMENT_CSS: Readonly<Record<ParchmentColor, string>> =
  PARCHMENT_HEX;

export const PARCHMENT: Readonly<Record<ParchmentColor, number>> =
  Object.fromEntries(
    Object.entries(PARCHMENT_HEX).map(([k, v]) => [
      k,
      Number.parseInt(v.slice(1), 16),
    ]),
  ) as Record<ParchmentColor, number>;

/** Phaser.CANVAS: NineSlice is WebGL only (its canvas renderer is a no-op). */
const CANVAS_RENDERER = 1;

/**
 * Stretch a parchment piece to `w × h` at `x, y` (top-left), 9-slice style.
 * Returns null without the texture or on the Canvas renderer, so callers draw
 * their flat-paper fallback instead of an invisible frame.
 */
export function addParchment(
  scene: Phaser.Scene,
  which: ParchmentTexture,
  x: number,
  y: number,
  w: number,
  h: number,
): Phaser.GameObjects.NineSlice | null {
  if (
    !scene.add?.nineslice ||
    scene.game?.renderer?.type === CANVAS_RENDERER ||
    !scene.textures?.exists?.(which)
  ) {
    return null;
  }
  const { inset, scale } = PARCHMENT_SLICE[which];
  return scene.add
    .nineslice(
      x,
      y,
      which,
      undefined,
      Math.max(inset * 2 + 1, w / scale),
      Math.max(inset * 2 + 1, h / scale),
      inset,
      inset,
      inset,
      inset,
    )
    .setOrigin(0, 0)
    .setScale(scale);
}

/** How a surface samples the grain tiles. */
export type PaperGrainOptions = {
  /** Which tile: paper for sheets, chip/pool/tab for their own surfaces. */
  variant?: ParchmentGrain;
  alpha?: number;
  /**
   * Tile-space offset in game px: surfaces that share a variant still land on
   * different splotches when their offsets differ.
   */
  offsetX?: number;
  offsetY?: number;
  /** Multiplied into the grain, so it shades with the surface it covers. */
  tint?: number | undefined;
};

/** Baked grain keys per scene, oldest first, so the cache can be capped. */
const grainBakesByScene = new WeakMap<Phaser.Scene, string[]>();

/**
 * Parchment grain over `w × h` at `x, y` (top-left). The 9-slice sheet's
 * middle stretches into one flat tone, so the surface's fibre is stamped from
 * a grain tile at a whole-pixel scale (`PARCHMENT_GRAIN_SCALE`), which reads as
 * pixel art rather than a photo. Returns null without the art, so older builds
 * and the Canvas renderer keep their flat paper.
 */
export function addPaperGrain(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  options: PaperGrainOptions = {},
): Phaser.GameObjects.Image | null {
  const {
    variant = "paper",
    alpha = PAPER_GRAIN_ALPHA,
    offsetX = 0,
    offsetY = 0,
    tint,
  } = options;
  const width = Math.round(w);
  const height = Math.round(h);
  if (width <= 0 || height <= 0) return null;
  const key = paperGrainTexture(
    scene,
    variant,
    width,
    height,
    offsetX,
    offsetY,
  );
  if (!key) return null;
  const image = scene.add
    .image(Math.round(x), Math.round(y), key)
    .setOrigin(0, 0)
    .setAlpha(alpha);
  if (tint !== undefined) image.setTint?.(tint);
  return image;
}

/**
 * Bakes (or reuses) one surface's grain. The custom Phaser bundle has no
 * `TileSprite`, so the tile is stamped into a canvas texture — one per variant,
 * size and offset — and drawn as a single image.
 */
function paperGrainTexture(
  scene: Phaser.Scene,
  variant: ParchmentGrain,
  width: number,
  height: number,
  offsetX: number,
  offsetY: number,
): string | null {
  const tileKey = PARCHMENT_GRAIN[variant].key;
  const key = `ui_parch_grain_${variant}_${width}x${height}_${offsetX}_${offsetY}`;
  if (scene.textures?.exists?.(key)) return key;
  if (!scene.textures?.exists?.(tileKey)) return null;
  const source = scene.textures.get?.(tileKey)?.getSourceImage?.() as
    | CanvasImageSource
    | undefined;
  const tileW = Math.round(
    (source as { width?: number } | undefined)?.width ?? 0,
  );
  const tileH = Math.round(
    (source as { height?: number } | undefined)?.height ?? 0,
  );
  if (!source || tileW <= 0 || tileH <= 0) return null;
  const texture = scene.textures?.createCanvas?.(key, width, height) as
    | (Phaser.Textures.CanvasTexture & { refresh(): void })
    | null
    | undefined;
  const ctx = texture?.getContext?.() as CanvasRenderingContext2D | undefined;
  if (!texture || !ctx) return null;
  const stepX = tileW * PARCHMENT_GRAIN_SCALE;
  const stepY = tileH * PARCHMENT_GRAIN_SCALE;
  // `0 - n` keeps an unoffset surface at exactly +0 rather than -0.
  const startX = 0 - wrapOffset(offsetX, stepX);
  const startY = 0 - wrapOffset(offsetY, stepY);
  ctx.imageSmoothingEnabled = false;
  for (let ty = startY; ty < height; ty += stepY) {
    for (let tx = startX; tx < width; tx += stepX) {
      ctx.drawImage(source, tx, ty, stepX, stepY);
    }
  }
  texture.refresh();
  trackGrainBake(scene, key);
  return key;
}

/** Wrap an offset into one tile step, so any offset lands inside the tiles. */
function wrapOffset(value: number, step: number): number {
  return ((value % step) + step) % step;
}

/** Records a bake and drops the oldest bakes once the cache is over its cap. */
function trackGrainBake(scene: Phaser.Scene, key: string): void {
  const bakes = grainBakesByScene.get(scene) ?? [];
  bakes.push(key);
  grainBakesByScene.set(scene, bakes);
  while (bakes.length > PARCHMENT_GRAIN_CACHE_LIMIT) {
    const oldest = bakes.shift();
    // The loop only runs while the list is over its cap, so a shift returns
    // a key.
    /* v8 ignore next -- the loop condition keeps the list non-empty */
    if (!oldest) return;
    if (isTextureInUse(scene, oldest)) {
      // Still on screen: keep it, and leave the next bake to try again.
      bakes.push(oldest);
      return;
    }
    scene.textures.remove?.(oldest);
  }
}

/** Whether any display object still draws with `key`, so eviction is safe. */
function isTextureInUse(scene: Phaser.Scene, key: string): boolean {
  const seen = new Set<unknown>();
  const usesTexture = (obj: unknown): boolean => {
    if (!obj || typeof obj !== "object" || seen.has(obj)) return false;
    seen.add(obj);
    if ((obj as { texture?: { key?: string } }).texture?.key === key) {
      return true;
    }
    const kids = (obj as { list?: unknown[] }).list;
    return Array.isArray(kids) ? kids.some(usesTexture) : false;
  };
  const children = scene.children?.list ?? [];
  return children.some(usesTexture);
}

/**
 * Torn edge shared by every sheet on the page. The 9-slice art's border is a
 * pale grey band (`#9d9991`), which reads as an un-aged outline once a sheet
 * lies on the tan page, so the art is tinted into the aged palette and the band
 * just inside its torn line is washed in — the page's own edge gets exactly the
 * same treatment, so every surface on the page is framed in one colour.
 */
export const SHEET_EDGE_TINT = 0xc0a088;
/** Worn rim inside the torn line, in game px, and the strength of its wash. */
const SHEET_EDGE_RIM_PX = 5;
const SHEET_EDGE_RIM_ALPHA = 0.8;

/** Inset of the wash's inner edge from the sheet's edge, in game px. */
const rimInset = (edge: number): number =>
  Math.max(0, edge - SHEET_EDGE_RIM_PX);

/** Channel-wise product of two tints, for Phaser's single-tint API. */
export function multiplyTint(a: number, b: number): number {
  let out = 0;
  for (let shift = 0; shift < 24; shift += 8) {
    const channel = (((a >>> shift) & 0xff) * ((b >>> shift) & 0xff)) / 255;
    out |= (Math.round(channel) & 0xff) << shift;
  }
  return out >>> 0;
}

/**
 * Ages a sheet's torn edge: tints `art` into the aged palette and returns the
 * rim wash that darkens the band just inside its torn line. The caller adds the
 * art, then this wash, then its own fill over the art's middle.
 *
 * The wash is one `Graphics` with a strip per side, not a rect over the whole
 * surface. Only the 5 px band between the torn line and the caller's fill
 * shows, so a blanket translucent quad would fill every pixel of the sheet on
 * every frame just to paint that band: at phone DPR a full-screen sheet is
 * 1620 × 3600 px.
 */
export function ageSheetEdge(
  scene: Phaser.Scene,
  art: Phaser.GameObjects.NineSlice,
  x: number,
  y: number,
  w: number,
  h: number,
  edge: number,
): Phaser.GameObjects.Graphics {
  art.setTint?.(SHEET_EDGE_TINT);
  const rim = rimInset(edge);
  const band = edge - rim;
  const innerW = w - rim * 2;
  const innerH = h - rim * 2;
  const wash = scene.add.graphics();
  // Nothing to wash: no band, or the inner area has already collapsed.
  if (band <= 0 || innerW <= 0 || innerH <= 0) return wash;
  wash.fillStyle(PARCHMENT.paper2, SHEET_EDGE_RIM_ALPHA);
  wash.fillRect(x + rim, y + rim, innerW, band);
  wash.fillRect(x + rim, y + rim + innerH - band, innerW, band);
  // The sides stop at the top and bottom strips, so no corner is washed twice.
  const side = innerH - band * 2;
  if (side > 0) {
    wash.fillRect(x + rim, y + rim + band, band, side);
    wash.fillRect(x + rim + innerW - band, y + rim + band, band, side);
  }
  return wash;
}

/**
 * The plain whole-surface edge wash. A surface that is itself translucent (a
 * page tab's face) shows the wash through its middle, so it needs the wash over
 * the whole surface, not the band strips {@link ageSheetEdge} draws: those are
 * for opaque sheets, where the middle is covered and only the band shows.
 */
export function ageSheetEdgeBlanket(
  scene: Phaser.Scene,
  art: Phaser.GameObjects.NineSlice,
  x: number,
  y: number,
  w: number,
  h: number,
  edge: number,
): Phaser.GameObjects.Rectangle {
  art.setTint?.(SHEET_EDGE_TINT);
  const rim = rimInset(edge);
  return scene.add
    .rectangle(
      x + rim,
      y + rim,
      w - rim * 2,
      h - rim * 2,
      PARCHMENT.paper2,
      SHEET_EDGE_RIM_ALPHA,
    )
    .setOrigin(0, 0);
}

/** Backing tone per sheet: what shows through the border's torn notches. */
const BACKING_TONE: Record<ParchmentTexture, ParchmentColor> = {
  [PARCHMENT_TEXTURE.paper]: "paperPanel",
  [PARCHMENT_TEXTURE.paperLight]: "paperLight",
  [PARCHMENT_TEXTURE.slot]: "paper2",
  [PARCHMENT_TEXTURE.slotSelected]: "paper2",
  [PARCHMENT_TEXTURE.slotAuto]: "paper2",
};

/**
 * Parchment surface at `x, y` (top-left) with a flat backing under the art: the
 * paper border has transparent torn notches, so anything lighter behind it
 * would show through as un-aged page. Returns the box the caller sized.
 */
export function addPaperBox(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  which: ParchmentTexture = PARCHMENT_TEXTURE.paper,
  grainOptions: PaperGrainOptions = {},
): Phaser.GameObjects.GameObject[] {
  const tone = PARCHMENT[BACKING_TONE[which]];
  const parts: Phaser.GameObjects.GameObject[] = [
    scene.add.rectangle(x, y, w, h, tone, 1).setOrigin(0, 0),
  ];
  const { inset, scale } = PARCHMENT_SLICE[which];
  const edge = inset * scale;
  const innerW = w - edge * 2;
  const innerH = h - edge * 2;
  // Sheet art with its torn edge aged like the page's, then the sheet's own
  // tone back over the art's (now tinted) middle, then grain over that. Without
  // the tone fill the surface inside the edge would read as the tinted art
  // rather than as the paper the surface is meant to be.
  const art = addParchment(scene, which, x, y, w, h);
  if (art) {
    parts.push(art, ageSheetEdge(scene, art, x, y, w, h, edge));
    if (innerW > 0 && innerH > 0) {
      parts.push(
        scene.add
          .rectangle(x + edge, y + edge, innerW, innerH, tone, 1)
          .setOrigin(0, 0),
      );
    }
  }
  const grain = addPaperGrain(
    scene,
    x + edge,
    y + edge,
    innerW,
    innerH,
    grainOptions,
  );
  if (grain) parts.push(grain);
  return parts;
}

/** Torn edge of the paper sheet in game px: the 9-slice border it draws. */
export const PAPER_SHEET_EDGE_PX =
  PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper].inset *
  PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper].scale;

/** Desk strip left around the sheet, in game px. */
export const PAGE_SHEET_MARGIN_PX = 10;

/** How far the sheet's shadow falls onto the desk, in game px. */
const PAGE_SHEET_SHADOW_PX = 4;

/**
 * The page as one sheet of parchment lying on a desk: the dark desk strip
 * around the viewport, the sheet's shadow on it, the torn edge with its worn
 * rim, and the grained page inside that edge. Content has to stay inside
 * `PAGE_SHEET_MARGIN_PX + PAPER_SHEET_EDGE_PX` so nothing sits on the border.
 * Returns the parts in draw order; the desk alone if the page is too small to
 * hold a sheet, so a tiny surface still gets a sane background.
 */
export function addParchmentDeskSheet(
  scene: Phaser.Scene,
  width: number,
  height: number,
  grain: PaperGrainOptions = {},
): Phaser.GameObjects.GameObject[] {
  const margin = PAGE_SHEET_MARGIN_PX;
  const sheetX = margin;
  const sheetY = margin;
  const sheetW = Math.round(width - margin * 2);
  const sheetH = Math.round(height - margin * 2);
  const edge = PAPER_SHEET_EDGE_PX;
  if (sheetW <= edge * 2 || sheetH <= edge * 2) {
    return [
      scene.add
        .rectangle(0, 0, width, height, PARCHMENT.desk, 1)
        .setOrigin(0, 0),
    ];
  }

  // The desk is four strips around the sheet, not one viewport-sized quad: the
  // sheet covers the middle, so a full fill would paint every pixel of the page
  // a second time before the page itself is drawn.
  const desk = scene.add.graphics();
  desk.fillStyle(PARCHMENT.desk, 1);
  desk.fillRect(0, 0, width, margin);
  desk.fillRect(0, height - margin, width, margin);
  desk.fillRect(0, margin, margin, height - margin * 2);
  desk.fillRect(width - margin, margin, margin, height - margin * 2);
  const parts: Phaser.GameObjects.GameObject[] = [desk];

  // The shadow the sheet casts, then a flat backing under the art: the torn
  // notches are transparent, so the desk would otherwise show through them.
  // Only the 4 px past the sheet's right and bottom edges show, so the shadow
  // is two strips; a sheet-sized quad would be hidden under the backing. The
  // right strip stops where the bottom one starts, so the corner is shaded
  // once, like the one rect it replaces.
  const shadow = scene.add.graphics();
  shadow.fillStyle(PARCHMENT.ink, 0.45);
  shadow.fillRect(
    sheetX + sheetW,
    sheetY + PAGE_SHEET_SHADOW_PX,
    PAGE_SHEET_SHADOW_PX,
    sheetH - PAGE_SHEET_SHADOW_PX,
  );
  shadow.fillRect(
    sheetX + PAGE_SHEET_SHADOW_PX,
    sheetY + sheetH,
    sheetW,
    PAGE_SHEET_SHADOW_PX,
  );
  parts.push(
    shadow,
    scene.add
      .rectangle(sheetX, sheetY, sheetW, sheetH, PARCHMENT.paperPanel, 1)
      .setOrigin(0, 0),
  );
  const art = addParchment(
    scene,
    PARCHMENT_TEXTURE.paper,
    sheetX,
    sheetY,
    sheetW,
    sheetH,
  );
  if (art) {
    parts.push(art);
    // One wash over the whole border: the page below covers its middle, so only
    // the band between the torn line and the page shows, leaving that line dark
    // against the desk.
    parts.push(ageSheetEdge(scene, art, sheetX, sheetY, sheetW, sheetH, edge));
  }

  // Page tone over the art's flat middle, inset by exactly its torn edge: no
  // bright sliver of the sheet's own tone shows between the two.
  const innerX = sheetX + edge;
  const innerY = sheetY + edge;
  const innerW = sheetW - edge * 2;
  const innerH = sheetH - edge * 2;
  parts.push(
    scene.add
      .rectangle(innerX, innerY, innerW, innerH, PARCHMENT.paper, 1)
      .setOrigin(0, 0),
  );
  const pageGrain = addPaperGrain(scene, innerX, innerY, innerW, innerH, grain);
  if (pageGrain) parts.push(pageGrain);
  return parts;
}

/** Rule line between table rows, in the parchment palette. */
export function addPaperRule(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  alpha = 0.35,
): Phaser.GameObjects.Rectangle {
  return scene.add
    .rectangle(x, y, w, 1, PARCHMENT.paper3, alpha)
    .setOrigin(0, 0.5);
}
