import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import {
  TRI_AS_QUAD_NODE,
  createTriAsQuadNode,
  TriAsQuadNode,
  installGraphicsReplayCache,
  quadBatchRenderNodes,
  useQuadSubmitterForShapes,
  withReplayCache,
} from "./graphicsQuadBatch";

function quadSpy() {
  return { batch: vi.fn() };
}

describe("createTriAsQuadNode", () => {
  const white = () => ({ glTexture: "WHITE", u: 0.125, v: 0.125 });

  it("turns each triangle into a quad whose 4th corner repeats the 3rd", () => {
    const quad = quadSpy();
    const flat = { batch: vi.fn() };
    const node = createTriAsQuadNode(
      () => quad,
      white,
      () => flat,
    );
    expect(node.name).toBe(TRI_AS_QUAD_NODE);
    node.setDebug(true);
    // Two triangles of a rectangle: 0-1-2 and 2-1-3.
    const verts = [0, 0, 0, 10, 20, 0, 20, 10];
    const cols = [0xff0000ff, 0xff00ff00, 0xffff0000, 0x80ffffff];
    node.batch("ctx", [0, 1, 2, 2, 1, 3], verts, cols, null);
    expect(flat.batch).not.toHaveBeenCalled();
    expect(quad.batch).toHaveBeenCalledTimes(2);
    const [first, second] = quad.batch.mock.calls;
    expect(first?.slice(0, 20)).toEqual([
      "ctx",
      "WHITE",
      0,
      0,
      0,
      10,
      20,
      0,
      20,
      0,
      0.125,
      0.125,
      0,
      0,
      0,
      0xff0000ff,
      0xff00ff00,
      0xffff0000,
      0xffff0000,
      { multiTexturing: true, lighting: null, smoothPixelArt: false },
    ]);
    expect(second?.slice(2, 10)).toEqual([20, 0, 0, 10, 20, 10, 20, 10]);
    expect(second?.slice(15, 19)).toEqual([
      0xffff0000, 0xff00ff00, 0x80ffffff, 0x80ffffff,
    ]);
    // Same options object every time (no needless option churn).
    expect(first?.[19]).toBe(second?.[19]);
  });

  it("ignores a trailing partial triangle", () => {
    const quad = quadSpy();
    const node = createTriAsQuadNode(
      () => quad,
      white,
      () => ({ batch: vi.fn() }),
    );
    node.batch("ctx", [0, 1], [0, 0, 1, 1], [1, 1]);
    expect(quad.batch).not.toHaveBeenCalled();
  });

  it("hands lit shapes to the flat handler", () => {
    const quad = quadSpy();
    const flat = { batch: vi.fn() };
    const node = createTriAsQuadNode(
      () => quad,
      white,
      () => flat,
    );
    const lighting = { normal: 1 };
    node.batch("ctx", [0, 1, 2], [0, 0, 1, 0, 0, 1], [1, 2, 3], lighting);
    expect(quad.batch).not.toHaveBeenCalled();
    expect(flat.batch).toHaveBeenCalledWith(
      "ctx",
      [0, 1, 2],
      [0, 0, 1, 0, 0, 1],
      [1, 2, 3],
      lighting,
    );
  });
});

function fakePhaser() {
  const graphicsMap = new Map<string, string>();
  const shapeMap = new Map<string, string>();
  return {
    graphicsMap,
    shapeMap,
    phaser: {
      GameObjects: {
        Graphics: { prototype: { _defaultRenderNodesMap: graphicsMap } },
        Shape: { prototype: { _defaultRenderNodesMap: shapeMap } },
      },
    } as unknown as typeof Phaser,
  };
}

describe("useQuadSubmitterForShapes", () => {
  it("points the Graphics and Shape default submitter at the quad node", () => {
    const { phaser, graphicsMap, shapeMap } = fakePhaser();
    useQuadSubmitterForShapes(phaser);
    expect(graphicsMap.get("Submitter")).toBe(TRI_AS_QUAD_NODE);
    expect(shapeMap.get("Submitter")).toBe(TRI_AS_QUAD_NODE);
  });

  it("tolerates a build without Shape", () => {
    const map = new Map<string, string>();
    useQuadSubmitterForShapes({
      GameObjects: { Graphics: { prototype: { _defaultRenderNodesMap: map } } },
    } as unknown as typeof Phaser);
    expect(map.get("Submitter")).toBe(TRI_AS_QUAD_NODE);
  });
});

describe("TriAsQuadNode", () => {
  it("is offered to the game config under its node name", () => {
    expect(quadBatchRenderNodes()).toEqual({
      [TRI_AS_QUAD_NODE]: TriAsQuadNode,
    });
  });

  it("feeds the manager's quad batch with the white texture", () => {
    const quad = quadSpy();
    const flat = { batch: vi.fn() };
    const nodes: Record<string, unknown> = {
      BatchHandlerQuad: quad,
      BatchHandlerTriFlat: flat,
    };
    const manager = {
      getNode: (n: string) => nodes[n],
      renderer: {
        game: {
          textures: {
            get: (key: string) => ({
              source: [{ glTexture: `GL${key}`, width: 4, height: 2 }],
            }),
          },
        },
      },
    };
    const node = new TriAsQuadNode(manager);
    expect(node.name).toBe(TRI_AS_QUAD_NODE);
    node.setDebug(false);
    node.batch("ctx", [0, 1, 2], [0, 0, 1, 0, 0, 1], [7, 8, 9]);
    const call = quad.batch.mock.calls[0];
    expect(call?.[1]).toBe("GL__WHITE");
    expect(call?.slice(10, 12)).toEqual([0.125, 0.25]);
    node.batch("ctx", [0, 1, 2], [0, 0, 1, 0, 0, 1], [7, 8, 9], { on: 1 });
    expect(flat.batch).toHaveBeenCalledOnce();
  });
});

type Src = {
  commandBuffer: number[];
  alpha: number;
  lighting?: unknown;
  pathDetailThreshold?: number;
  customRenderNodes: Record<string, unknown>;
  defaultRenderNodes: Record<string, unknown>;
};

function setup() {
  const submitter = { batch: vi.fn() };
  const src: Src = {
    commandBuffer: [3, 0xff, 1, 0, 0, 10, 10],
    alpha: 1,
    customRenderNodes: {},
    defaultRenderNodes: { Submitter: submitter },
  };
  // Fake Phaser renderer: tessellates commands into one triangle via
  // whichever submitter is active, like GraphicsWebGLRenderer.
  const render = vi.fn(
    (
      _r: unknown,
      s: Src,
      ctx: { camera: { addToRenderList(o: unknown): void } },
    ) => {
      ctx.camera.addToRenderList(s);
      const sub = (s.customRenderNodes.Submitter ||
        s.defaultRenderNodes.Submitter) as {
        batch: (...a: unknown[]) => void;
      };
      const v = new Float32Array([0, 0, s.commandBuffer[5]!, 0, 0, 1]);
      sub.batch(ctx, [0, 1, 2], v, [s.alpha, s.alpha, s.alpha], s.lighting);
    },
  );
  const matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  const calc = vi.fn(() => matrix);
  const camera = { addToRenderList: vi.fn() };
  const ctx = { camera, useCanvas: false };
  const wrapped = withReplayCache(render as never, calc);
  const draw = () => wrapped(null, src as never, ctx);
  return { submitter, src, render, matrix, calc, camera, ctx, draw };
}

describe("withReplayCache", () => {
  it("replays recorded triangles while commands and transform are unchanged", () => {
    const t = setup();
    t.draw();
    expect(t.render).toHaveBeenCalledOnce();
    expect(t.submitter.batch).toHaveBeenCalledOnce();
    expect(t.src.customRenderNodes.Submitter).toBeUndefined();
    t.draw();
    t.draw();
    expect(t.render).toHaveBeenCalledOnce();
    expect(t.submitter.batch).toHaveBeenCalledTimes(3);
    expect(t.camera.addToRenderList).toHaveBeenCalledTimes(3);
    const [first, , third] = t.submitter.batch.mock.calls;
    expect(third?.slice(0, 4)).toEqual([
      t.ctx,
      [0, 1, 2],
      [0, 0, 10, 0, 0, 1],
      [1, 1, 1],
    ]);
    expect(Array.from(first?.[2] as Float32Array)).toEqual([0, 0, 10, 0, 0, 1]);
  });

  it("rebuilds when commands, alpha, transform, detail or submitter change", () => {
    const t = setup();
    t.draw();
    t.src.commandBuffer = [3, 0xff, 1, 0, 0, 20, 10];
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(2);
    t.src.commandBuffer.push(9);
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(3);
    t.src.alpha = 0.5;
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(4);
    t.matrix.e = 3;
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(5);
    t.src.pathDetailThreshold = 2;
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(6);
    t.src.defaultRenderNodes.Submitter = { batch: vi.fn() };
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(7);
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(7);
  });

  it("bypasses the cache for empty, lit or custom-node graphics", () => {
    const t = setup();
    t.src.lighting = true;
    t.draw();
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(2);
    t.src.lighting = undefined;
    const custom = { batch: vi.fn() };
    t.src.customRenderNodes.Submitter = custom;
    t.draw();
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(4);
    expect(custom.batch).toHaveBeenCalledTimes(2);
    t.src.customRenderNodes = { FillPath: undefined };
    t.src.commandBuffer = [];
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(5);
    t.src.commandBuffer = [3, 0xff, 1, 0, 0, 10, 10];
    t.draw();
    t.draw();
    expect(t.render).toHaveBeenCalledTimes(6);
  });

  it("drops the custom submitter even if rendering throws", () => {
    const t = setup();
    t.render.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    expect(() => t.draw()).toThrow("boom");
    expect(t.src.customRenderNodes.Submitter).toBeUndefined();
  });
});

describe("installGraphicsReplayCache", () => {
  it("wraps Graphics#renderWebGL once", () => {
    const original = vi.fn();
    const proto: { renderWebGL?: unknown } = { renderWebGL: original };
    const getCalc = vi.fn(() => ({
      calc: { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 },
    }));
    const phaser = {
      GameObjects: { Graphics: { prototype: proto }, GetCalcMatrix: getCalc },
    } as unknown as typeof Phaser;
    expect(installGraphicsReplayCache(phaser)).toBe(true);
    expect(proto.renderWebGL).not.toBe(original);
    expect(installGraphicsReplayCache(phaser)).toBe(false);
    const src = {
      commandBuffer: [1],
      alpha: 1,
      customRenderNodes: {},
      defaultRenderNodes: { Submitter: { batch: vi.fn() } },
    };
    (proto.renderWebGL as (...a: unknown[]) => void)(null, src, {
      camera: { addToRenderList: vi.fn() },
    });
    expect(getCalc).toHaveBeenCalledWith(
      src,
      expect.anything(),
      undefined,
      true,
    );
    expect(original).toHaveBeenCalledOnce();
  });

  it("skips when the build has no Graphics renderer or GetCalcMatrix", () => {
    const phaser = {
      GameObjects: { Graphics: { prototype: {} } },
    } as unknown as typeof Phaser;
    expect(installGraphicsReplayCache(phaser)).toBe(false);
  });
});
