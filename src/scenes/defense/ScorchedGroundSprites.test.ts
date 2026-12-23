import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  SCORCHED_GROUND_EMBER_KEY,
  scorchedCellKey,
  scorchedGroundEmberPlacement,
  scorchedGroundTilePlacement,
} from "../../content/scorchedGroundAssets";
import {
  SCORCHED_GROUND_DEPTH,
  ScorchedGroundSprites,
} from "./ScorchedGroundSprites";

function makeSprites(opts: { roadCells?: Set<string> } = {}) {
  const scene = fakeScene();
  const register = vi.fn();
  const sprites = new ScorchedGroundSprites({
    scene: asScene(scene),
    cols: 4,
    scorchedRows: [1, 2, 3, 4],
    roadCells:
      opts.roadCells ??
      new Set([1, 2, 3, 4].map((row) => scorchedCellKey(2, row))),
    originX: -128,
    originY: -128,
    step: 64,
    registerWorldDraw: register,
  });
  return { scene, sprites, register };
}

function tileAt(scene: ReturnType<typeof fakeScene>, col: number, row: number) {
  const index = (row - 1) * 4 + col;
  return scene
    .made("image")
    .find(
      (image) => image.last("setName")?.[0] === `scorchedGroundTile_${index}`,
    )!;
}

describe("ScorchedGroundSprites", () => {
  it("draws floor or road tiles, fringed on the outer rows and varied inside", () => {
    const { scene, register } = makeSprites();
    const tiles = scene
      .made("image")
      .filter((image) =>
        String(image.last("setName")?.[0]).startsWith("scorchedGroundTile_"),
      );
    expect(tiles).toHaveLength(16);
    expect(tiles[0]!.last("setName")).toEqual(["scorchedGroundTile_0"]);

    // Top edge row (row 1): cell (0, 1) is grass, cell (2, 1) is road.
    const topGrass = tileAt(scene, 0, 1);
    expect(topGrass.x).toBe(-128 + 32);
    expect(topGrass.y).toBe(-128 + 1.5 * 64);
    const topPlacement = scorchedGroundTilePlacement(0, 1, false, "top");
    expect(topGrass.args[2]).toBe(topPlacement.key);
    expect(String(topGrass.args[2])).toMatch(
      /^scorched_ground_tile_0[01]_edge$/,
    );
    expect(topGrass.last("setDisplaySize")).toEqual([64, 64]);
    expect(topGrass.last("setDepth")).toEqual([SCORCHED_GROUND_DEPTH]);
    const topRoad = tileAt(scene, 2, 1);
    expect(topRoad.x).toBe(-128 + 2.5 * 64);
    expect(String(topRoad.args[2])).toMatch(
      /^scorched_ground_tile_0[23]_edge$/,
    );

    // Bottom edge row (row 4): the fringe faces down (180° turn).
    const bottom = tileAt(scene, 1, 4);
    const bottomPlacement = scorchedGroundTilePlacement(1, 4, false, "bottom");
    expect(bottom.args[2]).toBe(bottomPlacement.key);
    expect(String(bottom.args[2])).toMatch(/^scorched_ground_tile_0[01]_edge$/);
    expect(bottomPlacement.angle).toBe(180);
    expect(bottom.last("setAngle")).toEqual([180]);

    // Inner rows (2 and 3) use the opaque tiles, rotated and mirrored.
    const orientations = new Set<string>();
    for (const row of [2, 3]) {
      for (let col = 0; col < 4; col++) {
        const tile = tileAt(scene, col, row);
        const expected = scorchedGroundTilePlacement(
          col,
          row,
          col === 2,
          "none",
        );
        expect(tile.args[2]).toBe(expected.key);
        expect(String(tile.args[2])).not.toContain("_edge");
        const angle = (tile.last("setAngle")?.[0] as number | undefined) ?? 0;
        const flipX = tile.last("setFlipX") !== undefined;
        const flipY = tile.last("setFlipY") !== undefined;
        expect(angle).toBe(expected.angle);
        expect(flipX).toBe(expected.flipX);
        expect(flipY).toBe(expected.flipY);
        orientations.add(`${angle},${flipX},${flipY}`);
      }
    }
    // Across eight inner cells, tiles do not all share one orientation.
    expect(orientations.size).toBeGreaterThan(2);

    // Every tile and ember is registered as a world draw.
    expect(register).toHaveBeenCalledTimes(32);
  });

  it("draws one ember overlay sprite per scorched cell on top of the tiles", () => {
    const { scene } = makeSprites();
    const embers = scene
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("scorchedGroundEmber_"),
      );
    expect(embers).toHaveLength(16);
    const firstPlacement = scorchedGroundEmberPlacement(0, 1);
    expect(embers[0]!.args[2]).toBe(SCORCHED_GROUND_EMBER_KEY);
    expect(embers[0]!.args[3]).toBe(firstPlacement.phase);
    expect(embers[0]!.last("setDepth")).toEqual([SCORCHED_GROUND_DEPTH]);
    expect(embers[0]!.last("setDisplaySize")).toEqual([64, 64]);
    const created = scene.created.map((o) => o.last("setName")?.[0]);
    expect(created.indexOf("scorchedGroundTile_0")).toBeLessThan(
      created.indexOf("scorchedGroundEmber_0"),
    );
    // Ember placement varies per cell: turns, flips and start frames differ.
    const variants = new Set<string>();
    for (const ember of embers) {
      variants.add(
        JSON.stringify([
          ember.args[3],
          ember.last("setAngle") ?? 0,
          ember.last("setFlipX") !== undefined,
          ember.last("setFlipY") !== undefined,
        ]),
      );
    }
    expect(variants.size).toBeGreaterThan(2);
  });

  it("loops the ember overlay on 4 frames at 4 fps with per-cell phase", () => {
    const { scene, sprites } = makeSprites();
    const ember = scene
      .made("sprite")
      .find((s) => s.last("setName")?.[0] === "scorchedGroundEmber_0")!;
    const phase = scorchedGroundEmberPlacement(0, 1).phase;
    sprites.tick(1000 / 4 - 1);
    expect(ember.last("setFrame")).toBeUndefined();
    sprites.tick(1);
    expect(ember.last("setFrame")).toEqual([(1 + phase) % 4]);
    for (let i = 2; i <= 4; i++) {
      sprites.tick(1000 / 4);
      expect(ember.last("setFrame")).toEqual([(i + phase) % 4]);
    }
  });

  it("dims the tiles and stops the embers while the wall is down", () => {
    const { scene, sprites } = makeSprites();
    const tile = scene
      .made("image")
      .find((t) => t.last("setName")?.[0] === "scorchedGroundTile_0")!;
    const ember = scene
      .made("sprite")
      .find((s) => s.last("setName")?.[0] === "scorchedGroundEmber_0")!;
    // Calling setBroken(false) on a standing wall changes nothing.
    sprites.setBroken(false);
    expect(tile.last("setTint")).toBeUndefined();
    expect(ember.last("setVisible")).toBeUndefined();
    sprites.tick(1000 / 4);
    const frameBefore = ember.last("setFrame");
    expect(frameBefore).toBeDefined();

    sprites.setBroken(true);
    expect(tile.last("setTint")).toEqual([0x6b6b6b]);
    expect(ember.last("setVisible")).toEqual([false]);
    sprites.tick(250);
    sprites.tick(250);
    expect(ember.last("setFrame")).toEqual(frameBefore);
    // A second broken call is a no-op.
    const tintCalls = tile.callsTo("setTint").length;
    sprites.setBroken(true);
    expect(tile.callsTo("setTint")).toHaveLength(tintCalls);

    sprites.setBroken(false);
    expect(tile.last("clearTint")).toBeDefined();
    expect(ember.last("setVisible")).toEqual([true]);
    expect(ember.last("setFrame")).toEqual(frameBefore);
  });
});
