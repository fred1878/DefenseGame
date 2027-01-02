/**
 * Break up the repeating cobble on Cinderford block maps.
 *
 * The street ground is Wang tile 0 of cinderford_rooftops, stamped every 32px,
 * and the same cobble continues into the edge tiles around building blocks.
 * After the tiles are baked, cobble pixels (stones and the mortar between them,
 * but not the dark kerb or the roof interior) are replaced with a larger
 * quilted cobble texture built from that same tile, so the 32px repeat is gone.
 * Only maps whose tileset is cinderford_rooftops are touched.
 */

const TILE = 32;
const QUILT = 256;

type Ctx = {
  getImageData?: (
    x: number,
    y: number,
    w: number,
    h: number,
  ) => { data: Uint8ClampedArray; width: number; height: number };
  putImageData?: (image: unknown, x: number, y: number) => void;
};

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function sheetPixels(
  src: CanvasImageSource,
): { width: number; height: number; data: Uint8ClampedArray } | null {
  if (typeof document === "undefined") return null;
  const size = src as { width?: number; height?: number };
  const width = size.width ?? 0;
  const height = size.height ?? 0;
  if (width < TILE * 4 || height < TILE * 4) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", {
    willReadFrequently: true,
  }) as unknown as Ctx | null;
  if (!ctx || typeof ctx.getImageData !== "function") return null;
  try {
    (
      ctx as unknown as {
        drawImage: (s: CanvasImageSource, x: number, y: number) => void;
      }
    ).drawImage(src, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  } catch {
    return null;
  }
}

function brightMask(
  sheet: { width: number; data: Uint8ClampedArray },
  ox: number,
  oy: number,
): Uint8Array {
  const bright = new Uint8Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = ((oy + y) * sheet.width + ox + x) * 4;
      bright[y * TILE + x] =
        luma(sheet.data[i]!, sheet.data[i + 1]!, sheet.data[i + 2]!) > 42
          ? 1
          : 0;
    }
  }
  return bright;
}

function dilateMask(bright: Uint8Array): Uint8Array {
  const dil = new Uint8Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if (!bright[y * TILE + x]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny >= 0 && ny < TILE && nx >= 0 && nx < TILE)
            dil[ny * TILE + nx] = 1;
        }
      }
    }
  }
  return dil;
}

/** Cobble mask for each of the 16 Wang frames: bright stones dilated by 1px. */
export function cobbleMasks(sheet: {
  width: number;
  data: Uint8ClampedArray;
}): Uint8Array[] {
  const masks: Uint8Array[] = [];
  for (let frame = 0; frame < 16; frame++) {
    const ox = (frame % 4) * TILE;
    const oy = Math.floor(frame / 4) * TILE;
    masks.push(dilateMask(brightMask(sheet, ox, oy)));
  }
  return masks;
}

function hash32(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

/** Quilt tile 0 into a QUILT×QUILT texture that wraps, using large patches. */
export function buildCobbleQuilt(sheet: {
  width: number;
  data: Uint8ClampedArray;
}): Uint8ClampedArray {
  const out = new Uint8ClampedArray(QUILT * QUILT * 4);
  const filled = new Uint8Array(QUILT * QUILT);
  const ps = 26;
  const step = 14;
  let n = 0;
  for (let oy = -ps; oy < QUILT; oy += step) {
    for (let ox = -ps; ox < QUILT; ox += step) {
      n++;
      const h = hash32(n * 7919 + 11);
      const sx = h % TILE;
      const sy = (h >>> 8) % TILE;
      for (let py = 0; py < ps; py++) {
        for (let px = 0; px < ps; px++) {
          const x = (((ox + px) % QUILT) + QUILT) % QUILT;
          const y = (((oy + py) % QUILT) + QUILT) % QUILT;
          const u = (sx + px) % TILE;
          const v = (sy + py) % TILE;
          const si = (v * sheet.width + u) * 4;
          const di = (y * QUILT + x) * 4;
          const nearCentre =
            Math.abs(px - ps / 2) + Math.abs(py - ps / 2) < ps * 0.42;
          if (!filled[y * QUILT + x] || nearCentre) {
            out[di] = sheet.data[si]!;
            out[di + 1] = sheet.data[si + 1]!;
            out[di + 2] = sheet.data[si + 2]!;
            out[di + 3] = 255;
            filled[y * QUILT + x] = 1;
          }
        }
      }
    }
  }
  return out;
}

export function isCinderfordTileset(tilesetPath: string | undefined): boolean {
  return !!tilesetPath && tilesetPath.endsWith("/cinderford_rooftops.webp");
}

function paintQuiltedCobbles(
  image: { data: Uint8ClampedArray; width: number },
  grid: readonly (readonly number[])[],
  masks: Uint8Array[],
  quilt: Uint8ClampedArray,
  offsetX: number,
  offsetY: number,
): void {
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r]!;
    for (let c = 0; c < row.length; c++) {
      paintTile(image, row[c]!, c, r, masks, quilt, offsetX, offsetY);
    }
  }
}

function paintTile(
  image: { data: Uint8ClampedArray; width: number },
  frame: number,
  c: number,
  r: number,
  masks: Uint8Array[],
  quilt: Uint8ClampedArray,
  offsetX: number,
  offsetY: number,
): void {
  if (frame === 15) return;
  const mask = masks[frame]!;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if (!mask[y * TILE + x]) continue;
      copyQuiltPixel(
        image,
        quilt,
        c * TILE + x,
        r * TILE + y,
        offsetX,
        offsetY,
      );
    }
  }
}

function copyQuiltPixel(
  image: { data: Uint8ClampedArray; width: number },
  quilt: Uint8ClampedArray,
  wx: number,
  wy: number,
  offsetX: number,
  offsetY: number,
): void {
  const qx = (((wx + offsetX) % QUILT) + QUILT) % QUILT;
  const qy = (((wy + offsetY) % QUILT) + QUILT) % QUILT;
  const qi = (qy * QUILT + qx) * 4;
  const di = (wy * image.width + wx) * 4;
  image.data[di] = quilt[qi]!;
  image.data[di + 1] = quilt[qi + 1]!;
  image.data[di + 2] = quilt[qi + 2]!;
}

function readGround(
  writer: Ctx,
  width: number,
  height: number,
): { data: Uint8ClampedArray; width: number; height: number } | null {
  try {
    return writer.getImageData!(0, 0, width, height);
  } catch {
    return null;
  }
}

/**
 * Replace cobble pixels in a baked block-map ground with the quilt.
 * grid is the Wang frame per tile. offsetX/offsetY shift world coords when the
 * canvas is a padded verge.
 */
export function varyCinderfordCobbles(
  ctx: unknown,
  src: CanvasImageSource,
  grid: readonly (readonly number[])[],
  offsetX = 0,
  offsetY = 0,
): boolean {
  const writer = ctx as Ctx;
  if (
    typeof writer.getImageData !== "function" ||
    typeof writer.putImageData !== "function"
  )
    return false;
  const sheet = sheetPixels(src);
  if (!sheet) return false;
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (!rows || !cols) return false;
  const image = readGround(writer, cols * TILE, rows * TILE);
  if (!image) return false;
  paintQuiltedCobbles(
    image,
    grid,
    cobbleMasks(sheet),
    buildCobbleQuilt(sheet),
    offsetX,
    offsetY,
  );
  writer.putImageData(image, 0, 0);
  return true;
}
