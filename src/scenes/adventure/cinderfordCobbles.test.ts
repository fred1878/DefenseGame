import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildCobbleQuilt,
  cobbleMasks,
  isCinderfordTileset,
  varyCinderfordCobbles,
} from "./cinderfordCobbles";

const TILE = 32;

function sheet(
  fill: (x: number, y: number) => [number, number, number, number],
) {
  const width = 128;
  const height = 128;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = fill(x, y);
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = a;
    }
  }
  return { width, height, data };
}

function stubSheet(
  pixels:
    | { width: number; height: number; data: Uint8ClampedArray }
    | "throw"
    | "no-read"
    | null,
) {
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => {
        if (pixels === null) return null;
        if (pixels === "no-read") return { drawImage: () => undefined };
        return {
          drawImage: () => undefined,
          getImageData: () => {
            if (pixels === "throw") throw new Error("tainted");
            return pixels;
          },
        };
      },
    }),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("cinderford cobbles", () => {
  it("recognises only the cinderford rooftop tileset", () => {
    expect(isCinderfordTileset(undefined)).toBe(false);
    expect(isCinderfordTileset("assets/adventure/tilesets/grass.webp")).toBe(
      false,
    );
    expect(
      isCinderfordTileset("assets/adventure/tilesets/cinderford_rooftops.webp"),
    ).toBe(true);
  });

  it("marks bright stones and dilates them by one pixel", () => {
    const pixels = sheet((x, y) => {
      if (x < TILE && y < TILE && x === 4 && y === 4) return [80, 80, 80, 255];
      if (x < TILE && y < TILE && x === 0 && y === 0) return [90, 90, 90, 255];
      return [10, 10, 10, 255];
    });
    const masks = cobbleMasks(pixels);
    expect(masks).toHaveLength(16);
    const tile0 = masks[0]!;
    expect(tile0[4 * TILE + 4]).toBe(1);
    expect(tile0[4 * TILE + 5]).toBe(1);
    expect(tile0[3 * TILE + 4]).toBe(1);
    expect(tile0[10 * TILE + 10]).toBe(0);
    expect(tile0[0]).toBe(1);
    expect(tile0[1]).toBe(1);
    expect(masks[15]!.every((v) => v === 0)).toBe(true);
  });

  it("builds a deterministic wrapping quilt from tile 0", () => {
    const pixels = sheet((x, y) => [40 + (x % 30), 50 + (y % 20), 60, 255]);
    const a = buildCobbleQuilt(pixels);
    const b = buildCobbleQuilt(pixels);
    expect(a.length).toBe(256 * 256 * 4);
    expect(Array.from(a.slice(0, 32))).toEqual(Array.from(b.slice(0, 32)));
    let opaque = 0;
    for (let i = 3; i < a.length; i += 4) if (a[i] === 255) opaque++;
    expect(opaque).toBe(256 * 256);
  });

  it("leaves the ground alone when the canvas or sheet cannot be read", () => {
    const src = { width: 128, height: 128 } as unknown as CanvasImageSource;
    expect(varyCinderfordCobbles({}, src, [[0]])).toBe(false);
    expect(
      varyCinderfordCobbles(
        {
          getImageData: () => ({
            data: new Uint8ClampedArray(),
            width: 1,
            height: 1,
          }),
        },
        src,
        [[0]],
      ),
    ).toBe(false);

    vi.stubGlobal("document", undefined);
    const writer = {
      getImageData: () => ({
        data: new Uint8ClampedArray(32 * 32 * 4),
        width: 32,
        height: 32,
      }),
      putImageData: () => undefined,
    };
    expect(varyCinderfordCobbles(writer, src, [[0]])).toBe(false);

    stubSheet(null);
    expect(varyCinderfordCobbles(writer, src, [[0]])).toBe(false);
    stubSheet("no-read");
    expect(varyCinderfordCobbles(writer, src, [[0]])).toBe(false);
    stubSheet("throw");
    expect(varyCinderfordCobbles(writer, src, [[0]])).toBe(false);

    const pixels = sheet(() => [80, 80, 80, 255]);
    stubSheet(pixels);
    expect(
      varyCinderfordCobbles(
        writer,
        { width: 16, height: 16 } as unknown as CanvasImageSource,
        [[0]],
      ),
    ).toBe(false);
    expect(varyCinderfordCobbles(writer, {} as CanvasImageSource, [[0]])).toBe(
      false,
    );
    expect(
      varyCinderfordCobbles(
        writer,
        { width: 128 } as unknown as CanvasImageSource,
        [[0]],
      ),
    ).toBe(false);
    expect(varyCinderfordCobbles(writer, src, [])).toBe(false);
    expect(varyCinderfordCobbles(writer, src, [[]])).toBe(false);

    const throwing = {
      getImageData: () => {
        throw new Error("nope");
      },
      putImageData: () => undefined,
    };
    expect(varyCinderfordCobbles(throwing, src, [[0]])).toBe(false);
  });

  it("replaces cobble pixels, keeps dark kerbs and roof interiors, and wraps offsets", () => {
    const pixels = sheet((x, y) => {
      const lx = x % TILE;
      const ly = y % TILE;
      if (lx < 2 || ly < 2) return [8, 8, 8, 255];
      return [70 + (lx % 7), 72, 68, 255];
    });
    stubSheet(pixels);
    const cols = 2;
    const rows = 2;
    const data = new Uint8ClampedArray(cols * TILE * rows * TILE * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 8;
      data[i + 1] = 8;
      data[i + 2] = 8;
      data[i + 3] = 255;
    }
    let wrote = false;
    const writer = {
      getImageData: () => ({ data, width: cols * TILE, height: rows * TILE }),
      putImageData: () => {
        wrote = true;
      },
    };
    const src = { width: 128, height: 128 } as unknown as CanvasImageSource;
    const ok = varyCinderfordCobbles(
      writer,
      src,
      [
        [0, 15],
        [3, 0],
      ],
      -5,
      300,
    );
    expect(ok).toBe(true);
    expect(wrote).toBe(true);

    const quilt = buildCobbleQuilt(pixels);
    const masks = cobbleMasks(pixels);
    const sample = (wx: number, wy: number) => {
      const di = (wy * cols * TILE + wx) * 4;
      return [data[di], data[di + 1], data[di + 2]];
    };
    // Dark corner of tile 0 stays the original kerb colour.
    expect(sample(0, 0)).toEqual([8, 8, 8]);
    // A bright interior pixel of tile 0 is replaced by the quilt.
    const wx = 8;
    const wy = 8;
    expect(masks[0]![wy * TILE + wx]).toBe(1);
    const qx = (((wx - 5) % 256) + 256) % 256;
    const qy = (((wy + 300) % 256) + 256) % 256;
    const qi = (qy * 256 + qx) * 4;
    expect(sample(wx, wy)).toEqual([quilt[qi], quilt[qi + 1], quilt[qi + 2]]);
    // Frame 15 tile is untouched.
    expect(sample(TILE + 8, 8)).toEqual([8, 8, 8]);
  });
});
