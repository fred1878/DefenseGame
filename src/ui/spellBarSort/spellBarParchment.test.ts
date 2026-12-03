import { describe, expect, it, vi } from "vitest";
import { PARCHMENT_SLICE, PARCHMENT_TEXTURE } from "../../content/parchment";
import { asScene, fakeGameObject } from "../../test/fakeScene";
import {
  PARCHMENT,
  addPaperBox,
  addPaperRule,
  addParchment,
} from "./spellBarParchment";

/** Scene with just the pieces the paper helpers touch. */
function paperScene(
  options: { textures?: boolean; nineslice?: boolean; renderer?: number } = {},
) {
  const ns = fakeGameObject("nineslice");
  const nineslice = vi.fn(() => ns);
  const scene = {
    game: { renderer: { type: options.renderer ?? 2 } },
    textures: {
      exists: () => options.textures !== false,
      get: () => ({ setFilter: () => undefined }),
    },
    add: {
      ...(options.nineslice === false ? {} : { nineslice }),
      rectangle: (x: number, y: number, w: number, h: number, c: number) =>
        fakeGameObject("rectangle", [x, y, w, h, c]),
    },
  };
  return {
    scene: asScene(scene as unknown as Parameters<typeof asScene>[0]),
    ns,
    nineslice,
  };
}

describe("addParchment", () => {
  it("stretches the piece to the box at its slice scale", () => {
    const { scene, ns, nineslice } = paperScene();
    const art = addParchment(scene, PARCHMENT_TEXTURE.paper, 10, 20, 200, 90);
    expect(art).toBe(ns);
    const { inset, scale } = PARCHMENT_SLICE[PARCHMENT_TEXTURE.paper];
    expect(nineslice).toHaveBeenCalledWith(
      10,
      20,
      PARCHMENT_TEXTURE.paper,
      undefined,
      200 / scale,
      90 / scale,
      inset,
      inset,
      inset,
      inset,
    );
    expect(ns.last("setOrigin")).toEqual([0, 0]);
    expect(ns.last("setScale")).toEqual([scale]);
  });

  it("returns null when the art is missing", () => {
    const { scene } = paperScene({ textures: false });
    expect(
      addParchment(scene, PARCHMENT_TEXTURE.slot, 0, 0, 40, 40),
    ).toBeNull();
  });

  it("returns null without a nine-slice factory", () => {
    const { scene } = paperScene({ nineslice: false });
    expect(
      addParchment(scene, PARCHMENT_TEXTURE.paper, 0, 0, 40, 40),
    ).toBeNull();
  });

  it("returns null on the Canvas renderer, where NineSlice cannot draw", () => {
    const { scene } = paperScene({ renderer: 1 });
    expect(
      addParchment(scene, PARCHMENT_TEXTURE.paper, 0, 0, 40, 40),
    ).toBeNull();
  });
});

describe("addPaperBox", () => {
  it("lays a flat backing under the art", () => {
    const { scene } = paperScene();
    const parts = addPaperBox(scene, 0, 0, 100, 50, PARCHMENT_TEXTURE.paper);
    expect(parts).toHaveLength(2);
    const backing = parts[0] as unknown as {
      kind: string;
      args: number[];
    };
    expect(backing.kind).toBe("rectangle");
    expect(backing.args[4]).toBe(PARCHMENT.paperPanel);
  });

  it("backs a slot frame in the darker paper tone", () => {
    const { scene } = paperScene();
    const parts = addPaperBox(
      scene,
      0,
      0,
      40,
      40,
      PARCHMENT_TEXTURE.slotSelected,
    );
    const backing = parts[0] as unknown as { args: number[] };
    expect(backing.args[4]).toBe(PARCHMENT.paper2);
  });

  it("draws the backing alone without the art", () => {
    const { scene } = paperScene({ textures: false });
    const parts = addPaperBox(scene, 0, 0, 100, 50, PARCHMENT_TEXTURE.paper);
    expect(parts).toHaveLength(1);
  });
});

describe("addPaperRule", () => {
  it("draws a one-pixel rule in the paper tone", () => {
    const { scene } = paperScene();
    const rule = addPaperRule(scene, 0, 10, 120, 0.4);
    expect(rule.args[2]).toBe(120);
    expect(rule.args[4]).toBe(PARCHMENT.paper3);
  });
});
