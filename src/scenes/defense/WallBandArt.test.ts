import { describe, expect, it, vi } from "vitest";
import { WALL_BAND_TEXTURE, WALL_GATE_SETS } from "../../content/assets";
import {
  applyDefenseMapLayout,
  defenseFieldTiles,
  defenseGateSpan,
  defenseObstaclePlacements,
  defenseWallBandLayout,
} from "../../config/defense";
import type { WallBand } from "./WallBandArt";
import {
  WALL_BAND_CRACKED_AT,
  WALL_BAND_CRITICAL_AT,
  WALL_BAND_TILE_SOURCE_PX,
  WALL_GATE_CRACKED_CUT_PX,
  WALL_GATE_CRITICAL_CUT_PX,
  createWallBand,
  syncWallBandDamage,
  wallBandLook,
  wallBandTileCutColumns,
  wallBandTileTexture,
  wallGateCutColumns,
  wallGateCutPx,
} from "./WallBandArt";

type Crop = { x: number; y: number; width: number; height: number };

type ImageStub = {
  texture: { key: string };
  x: number;
  y: number;
  scale: number;
  flipX: boolean;
  visible: boolean;
  depth: number;
  crop: Crop | null;
  setCrop: (
    x?: number,
    y?: number,
    width?: number,
    height?: number,
  ) => ImageStub;
  setDepth: (depth: number) => ImageStub;
  setScale: (scale: number) => ImageStub;
  setFlipX: (flip: boolean) => ImageStub;
  setVisible: (visible: boolean) => ImageStub;
};

function imageStub(key: string, x: number, y: number): ImageStub {
  const image: ImageStub = {
    texture: { key },
    x,
    y,
    scale: 1,
    flipX: false,
    visible: true,
    depth: 0,
    crop: null,
    setCrop: (cropX, cropY, width, height) => {
      image.crop =
        cropX === undefined
          ? null
          : { x: cropX, y: cropY ?? 0, width: width ?? 0, height: height ?? 0 };
      return image;
    },
    setScale: (scale) => {
      image.scale = scale;
      return image;
    },
    setFlipX: (flip) => {
      image.flipX = flip;
      return image;
    },
    setDepth: (depth) => {
      image.depth = depth;
      return image;
    },
    setVisible: (visible) => {
      image.visible = visible;
      return image;
    },
  };
  return image;
}

function fakeScene() {
  const made: ImageStub[] = [];
  const scene = {
    add: {
      image: (x: number, y: number, key: string) => {
        const image = imageStub(key, x, y);
        made.push(image);
        return image;
      },
    },
  };
  return { made, scene };
}

/** The band's sections as the stubs the fake scene handed out. */
function stubSections(
  band: WallBand,
): { whole: ImageStub; columns: ImageStub[] }[] {
  return band.tiles as unknown as {
    whole: ImageStub;
    columns: ImageStub[];
  }[];
}

/** Images a section actually draws: the whole segment, or its cut strips. */
function drawn(tile: { whole: ImageStub; columns: ImageStub[] }): ImageStub[] {
  return tile.columns.some((column) => column.visible)
    ? tile.columns.filter((column) => column.visible)
    : [tile.whole];
}

/** Visible world height a piece draws: its crop rows at its scale. */
function visibleHeight(piece: ImageStub): number {
  const rows = piece.crop ? piece.crop.height : WALL_BAND_TILE_SOURCE_PX;
  return rows * piece.scale;
}

describe("wallBandLook", () => {
  it("steps from solid to cracked to critical as the wall drops", () => {
    expect(wallBandLook(1)).toBe("solid");
    expect(wallBandLook(WALL_BAND_CRACKED_AT + 0.01)).toBe("solid");
    expect(wallBandLook(WALL_BAND_CRACKED_AT)).toBe("cracked");
    expect(wallBandLook(WALL_BAND_CRITICAL_AT + 0.01)).toBe("cracked");
    expect(wallBandLook(WALL_BAND_CRITICAL_AT)).toBe("critical");
    expect(wallBandLook(0)).toBe("critical");
  });

  it("falls back to solid for a missing ceiling", () => {
    expect(wallBandLook(Number.NaN)).toBe("solid");
  });
});

describe("wallBandTileTexture", () => {
  it("mixes both segments so one tile does not repeat across the field", () => {
    const seam = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(wallBandTileTexture);
    expect(new Set(seam)).toEqual(
      new Set([WALL_BAND_TEXTURE.stone, WALL_BAND_TEXTURE.stoneB]),
    );
  });

  it("puts the second segment between runs of the plain one", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(wallBandTileTexture)).toEqual([
      WALL_BAND_TEXTURE.stone,
      WALL_BAND_TEXTURE.stoneB,
      WALL_BAND_TEXTURE.stone,
      WALL_BAND_TEXTURE.stone,
      WALL_BAND_TEXTURE.stoneB,
      WALL_BAND_TEXTURE.stoneB,
      WALL_BAND_TEXTURE.stone,
      WALL_BAND_TEXTURE.stoneB,
    ]);
  });
});

describe("wallBandTileCutColumns", () => {
  it("leaves every strip of a whole section level", () => {
    expect(wallBandTileCutColumns("solid", 7)).toEqual([0, 0, 0]);
  });

  it("cuts only the stub sections of each look", () => {
    for (const index of [0, 1, 3]) {
      expect(wallBandTileCutColumns("cracked", index)).toEqual([0, 0, 0]);
    }
    expect(Math.max(...wallBandTileCutColumns("cracked", 2))).toBeGreaterThan(
      0,
    );
    expect(Math.max(...wallBandTileCutColumns("cracked", 6))).toBeGreaterThan(
      0,
    );
    // Critical breaks every other section: a different set from cracked.
    expect(wallBandTileCutColumns("critical", 0)).toEqual([0, 0, 0]);
    expect(wallBandTileCutColumns("critical", 2)).toEqual([0, 0, 0]);
    expect(Math.max(...wallBandTileCutColumns("critical", 1))).toBeGreaterThan(
      0,
    );
  });

  it("steps the head down across a section instead of ruling it level", () => {
    for (const index of [2, 6, 10, 14]) {
      const columns = wallBandTileCutColumns("cracked", index);
      expect(columns).toHaveLength(3);
      expect(
        Math.max(...columns) - Math.min(...columns),
      ).toBeGreaterThanOrEqual(6);
      for (const depth of columns) {
        expect(depth).toBeGreaterThan(0);
        expect(depth).toBeLessThan(WALL_BAND_TILE_SOURCE_PX);
      }
    }
  });

  it("leans neighbouring notches the other way", () => {
    const left = wallBandTileCutColumns("cracked", 2);
    const right = wallBandTileCutColumns("cracked", 6);
    expect(left[0]).toBeGreaterThan(left[2] ?? 0);
    expect(right[0]).toBeLessThan(right[2] ?? 0);
  });

  it("cuts stumps deeper than cracks", () => {
    expect(wallBandTileCutColumns("critical", 1)[1]).toBeGreaterThan(
      wallBandTileCutColumns("cracked", 2)[1] ?? 0,
    );
  });
});

describe("createWallBand", () => {
  it("covers the width with full-height tiles at 1:1 art scale", () => {
    const { made, scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: -200,
      topY: -700,
      width: 200,
      tileSize: 40,
    });
    expect(band.tiles).toHaveLength(5);
    // One whole segment plus three strips per tile, hidden until damage.
    expect(made).toHaveLength(20);
    for (const tile of stubSections(band)) {
      expect(tile.columns).toHaveLength(3);
      expect(tile.whole.visible).toBe(true);
      expect(tile.whole.scale).toBe(40 / WALL_BAND_TILE_SOURCE_PX);
      expect(tile.whole.crop).toBeNull();
      expect(tile.whole.y).toBe(-680);
      expect(visibleHeight(tile.whole)).toBe(40);
      for (const column of tile.columns) expect(column.visible).toBe(false);
    }
  });

  it("draws alternate segments and mirrors alternate tiles", () => {
    const { made, scene } = fakeScene();
    createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 200,
      tileSize: 40,
    });
    expect(made.map((t) => t.texture.key)).toEqual(
      [0, 1, 2, 3, 4].flatMap((i) => new Array(4).fill(wallBandTileTexture(i))),
    );
    expect(made.map((t) => t.flipX)).toEqual(
      [false, true, false, true, false].flatMap((flip) =>
        new Array(4).fill(flip),
      ),
    );
  });

  it("registers every piece for the world layer", () => {
    const { made, scene } = fakeScene();
    const register = vi.fn();
    createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 100,
      tileSize: 40,
      registerWorldDraw: register,
    });
    expect(register).toHaveBeenCalledTimes(12);
    for (const piece of made) expect(register).toHaveBeenCalledWith(piece);
  });

  it("draws every stone and gate piece at the depth it is given", () => {
    const front = fakeScene();
    createWallBand({
      scene: front.scene as never,
      leftX: -300,
      topY: 0,
      width: 600,
      tileSize: 60,
      gate: { setKey: "wall_gate_night", tilesWide: 4 },
      depth: 13,
    });
    expect(front.made.length).toBeGreaterThan(0);
    for (const piece of front.made) expect(piece.depth).toBe(13);

    // No depth: the band stays on the default layer, under the bodies.
    const plain = fakeScene();
    createWallBand({
      scene: plain.scene as never,
      leftX: 0,
      topY: 0,
      width: 100,
      tileSize: 40,
    });
    for (const piece of plain.made) expect(piece.depth).toBe(0);
  });

  it("rounds a fractional tile height instead of drawing slivers", () => {
    const { made, scene } = fakeScene();
    createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 100,
      tileSize: 39.6,
    });
    expect(made[0]!.scale).toBe(40 / WALL_BAND_TILE_SOURCE_PX);
  });
});

describe("wall band gate", () => {
  function gateBand() {
    const { made, scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: -300,
      topY: 0,
      width: 600,
      tileSize: 60,
      gate: { setKey: "wall_gate_night", tilesWide: 4 },
    });
    return { made, scene, band, sections: stubSections(band) };
  }

  it("spans four middle wall tiles as left / middle / middle / right", () => {
    const { band } = gateBand();
    expect(band.gate?.sections).toHaveLength(4);
    const set = WALL_GATE_SETS.wall_gate_night;
    expect(band.gate!.sections.map((s) => s.whole.texture.key)).toEqual([
      set.left,
      set.middle,
      set.middle,
      set.right,
    ]);
  });

  it("centres the gate on the band and starts intact", () => {
    const { band } = gateBand();
    const wholes = band.gate!.sections.map((s) => s.whole);
    // 10 band tiles: the four gate tiles start at index 3.
    expect(wholes.map((image) => image.x)).toEqual([-90, -30, 30, 90]);
    expect(wholes.map((image) => image.y)).toEqual([30, 30, 30, 30]);
    expect(wholes.map((image) => image.scale)).toEqual([
      60 / WALL_BAND_TILE_SOURCE_PX,
      60 / WALL_BAND_TILE_SOURCE_PX,
      60 / WALL_BAND_TILE_SOURCE_PX,
      60 / WALL_BAND_TILE_SOURCE_PX,
    ]);
    expect(wholes.every((image) => image.visible)).toBe(true);
    expect(
      band.gate!.sections.every((s) => s.columns.every((c) => !c.visible)),
    ).toBe(true);
  });

  it("knocks the gate's head off in ragged strips as the wall drops", () => {
    const { band } = gateBand();
    const sections = band.gate!.sections as unknown as {
      whole: ImageStub;
      columns: ImageStub[];
    }[];

    syncWallBandDamage(band, 0.5);
    expect(band.gate?.look).toBe("cracked");
    for (const [index, section] of sections.entries()) {
      expect(section.whole.visible).toBe(false);
      expect(section.columns.every((column) => column.visible)).toBe(true);
      expect(section.columns.map((column) => column.crop!.y)).toEqual(
        wallGateCutColumns("cracked", index),
      );
      for (const column of section.columns) {
        expect(column.crop!.height).toBe(
          WALL_BAND_TILE_SOURCE_PX - column.crop!.y,
        );
      }
    }

    syncWallBandDamage(band, 0.1);
    expect(band.gate?.look).toBe("critical");
    for (const [index, section] of sections.entries()) {
      expect(section.columns.map((column) => column.crop!.y)).toEqual(
        wallGateCutColumns("critical", index),
      );
      expect(
        Math.max(...wallGateCutColumns("critical", index)),
      ).toBeGreaterThan(Math.max(...wallGateCutColumns("cracked", index)));
    }
  });

  it("draws four gate tiles when the caller gives no width", () => {
    const { made, scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: -300,
      topY: 0,
      width: 600,
      tileSize: 60,
      gate: { setKey: "wall_gate_night" },
    });
    expect(band.gate?.sections).toHaveLength(4);
    expect(made.length).toBeGreaterThan(10 * 4);
  });

  it("gives each gate tile a ragged, not level, break", () => {
    for (const index of [0, 1, 2, 3]) {
      const depths = wallGateCutColumns("critical", index);
      expect(Math.max(...depths)).toBeGreaterThan(Math.min(...depths));
    }
  });

  it("reads the same damage thresholds as the wall", () => {
    expect(wallGateCutPx("solid", 0)).toBe(0);
    expect(wallGateCutColumns("solid", 3)).toEqual([0, 0, 0]);
    expect(wallGateCutPx("cracked", 0)).toBeGreaterThan(0);
    expect(wallGateCutPx("cracked", 0)).toBeLessThanOrEqual(
      WALL_GATE_CRACKED_CUT_PX + 2,
    );
    expect(wallGateCutPx("critical", 0)).toBeGreaterThanOrEqual(
      WALL_GATE_CRITICAL_CUT_PX - 2,
    );
    expect(WALL_BAND_CRACKED_AT).toBeGreaterThan(WALL_BAND_CRITICAL_AT);
  });
});

describe("syncWallBandDamage", () => {
  it("cuts sections down only when the band drops a step", () => {
    const { scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 200,
      tileSize: 40,
    });
    const tiles = stubSections(band);

    syncWallBandDamage(band, 0.9);
    expect(tiles[0]!.whole.visible).toBe(true);

    syncWallBandDamage(band, 0.5);
    expect(band.look).toBe("cracked");
    // One section in four breaks, the rest keep every course.
    expect(tiles[0]!.whole.visible).toBe(true);
    expect(tiles[0]!.columns.some((c) => c.visible)).toBe(false);
    expect(drawn(tiles[2]!)).toHaveLength(3);
    // Feet stay on the band bottom, so a broken section drops its head only.
    for (const tile of tiles) {
      for (const piece of drawn(tile)) {
        expect(piece.y).toBe(20);
        expect(piece.x).toBe(tile.whole.x);
      }
    }
  });

  it("shows the whole segment again when a section stands in the next look", () => {
    const { scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 200,
      tileSize: 40,
    });
    const tiles = stubSections(band);

    // Index 2 is a stub when cracked and stands whole when critical.
    syncWallBandDamage(band, 0.5);
    expect(tiles[2]!.columns.some((c) => c.visible)).toBe(true);
    syncWallBandDamage(band, 0.1);
    expect(tiles[2]!.whole.visible).toBe(true);
    expect(tiles[2]!.whole.crop).toBeNull();
    expect(tiles[2]!.columns.some((c) => c.visible)).toBe(false);
    expect(drawn(tiles[1]!)).toHaveLength(3);
  });

  it("breaks the top edge into uneven steps across a section", () => {
    const { scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 200,
      tileSize: 40,
    });
    syncWallBandDamage(band, 0.5);

    const pieces = drawn(stubSections(band)[2]!);
    const depths = pieces.map((piece) => piece.crop!.y);
    expect(new Set(depths).size).toBeGreaterThan(1);
    // Every strip is a slice of the segment at its own offset and width.
    expect(pieces.map((piece) => piece.crop!.x)).toEqual([0, 11, 21]);
    expect(pieces.map((piece) => piece.crop!.width)).toEqual([11, 10, 11]);
    for (const piece of pieces) {
      expect(piece.crop!.height).toBe(WALL_BAND_TILE_SOURCE_PX - piece.crop!.y);
    }
  });

  it("keeps the standing bricks at their full size when a section is cut", () => {
    const { scene } = fakeScene();
    const band = createWallBand({
      scene: scene as never,
      leftX: 0,
      topY: 0,
      width: 200,
      tileSize: 40,
    });
    syncWallBandDamage(band, 0.1);
    const tiles = stubSections(band);
    // Same scale as the intact sections: the art is not squashed to fit.
    expect(tiles[1]!.whole.scale).toBe(40 / WALL_BAND_TILE_SOURCE_PX);
    for (const piece of drawn(tiles[1]!)) {
      expect(piece.scale).toBe(40 / WALL_BAND_TILE_SOURCE_PX);
      expect(visibleHeight(piece)).toBeLessThan(40);
    }
    expect(tiles[0]!.whole.scale).toBe(40 / WALL_BAND_TILE_SOURCE_PX);
  });

  it("is a no-op without a band (endless runs)", () => {
    expect(() => syncWallBandDamage(null, 0.5)).not.toThrow();
    expect(() => syncWallBandDamage(undefined, 0.5)).not.toThrow();
  });
});

describe("wall band / gate span parity", () => {
  it("draws the gate exactly over the span that takes wall damage", () => {
    const field = { ...defenseFieldTiles() };
    const obstacles = defenseObstaclePlacements().map((p) => ({ ...p }));
    try {
      applyDefenseMapLayout({ cols: 15, rows: 18 }, [], {
        layers: [],
        gate: { textureKey: "wall_gate_night", tilesWide: 4 },
      });
      const layout = defenseWallBandLayout();
      const span = defenseGateSpan();
      const { made, scene } = fakeScene();
      const band = createWallBand({
        scene: scene as never,
        leftX: layout.leftX,
        topY: layout.topY,
        width: layout.width,
        tileSize: layout.tileSize,
        gate: { setKey: "wall_gate_night", tilesWide: 4 },
      });
      const gateSections = band.gate!.sections as unknown as {
        whole: ImageStub;
      }[];
      const half = layout.tileSize / 2;
      expect(gateSections[0]!.whole.x - half).toBeCloseTo(span.leftX);
      expect(gateSections[gateSections.length - 1]!.whole.x + half).toBeCloseTo(
        span.rightX,
      );
      expect(span.widthPx).toBe(layout.tileSize * 4);
      expect(made.length).toBeGreaterThan(0);
    } finally {
      applyDefenseMapLayout(field, obstacles);
    }
  });
});
