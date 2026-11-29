/**
 * Vector shapes on the quad batch (WebGL only).
 *
 * Phaser 4 draws `Graphics` and `Shape` objects (rectangles, arcs…) through
 * `BatchHandlerTriFlat`, a different shader and batch from images, text and
 * nine-slices. Every switch between the two ends a batch, so a panel of framed
 * buttons or a row of enemy nameplates (text, HP-bar Graphics, text) costs a
 * draw call per switch (docs/PERF_AUDIT.md findings 2, 3, 6 and 7).
 *
 * This module routes those triangles into `BatchHandlerQuad` instead: each
 * triangle becomes a quad whose fourth corner repeats the third (a zero-area
 * second triangle), sampling the white texture with a multiply tint. The
 * vertex positions are the exact floats the flat handler would have used, and
 * white × tint is the flat colour, so the pixels do not change; only the batch
 * breaks go away.
 *
 * {@link installGraphicsReplayCache} also skips rebuilding a `Graphics`
 * object's triangles when neither its commands nor its transform changed since
 * the last frame (static panels), replaying the recorded batch calls instead.
 */
import type Phaser from "phaser";

export const TRI_AS_QUAD_NODE = "DgBatchHandlerTriAsQuad";

/** What `BatchHandlerTriFlat#batch` receives from FillPath / FillRect / StrokePath. */
export type TriBatchCall = (
  drawingContext: unknown,
  indexes: ArrayLike<number>,
  vertices: ArrayLike<number>,
  colors: ArrayLike<number>,
  lighting?: unknown,
) => void;

type QuadBatch = {
  batch(
    ctx: unknown,
    glTexture: unknown,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    x3: number,
    y3: number,
    texX: number,
    texY: number,
    texW: number,
    texH: number,
    tintMode: number,
    tintTL: number,
    tintBL: number,
    tintTR: number,
    tintBR: number,
    renderOptions: object,
  ): void;
};

/** Multiply tint (`Phaser.TintModes.MULTIPLY`). */
const TINT_MULTIPLY = 0;

/**
 * Render node with the `BatchHandlerTriFlat#batch` signature that feeds the
 * quad batch. `white` returns the white texture's GL texture and a UV inside
 * one of its texels (sampled exactly as 1.0).
 */
export function createTriAsQuadNode(
  quad: () => QuadBatch,
  white: () => { glTexture: unknown; u: number; v: number },
  flat: () => { batch: TriBatchCall },
): { name: string; batch: TriBatchCall; setDebug(on: boolean): void } {
  // Same options an untinted pixel-art image submits, so mixing never forces
  // a shader-option flush between a shape and its neighbouring images.
  const renderOptions = {
    multiTexturing: true,
    lighting: null,
    smoothPixelArt: false,
  };
  return {
    name: TRI_AS_QUAD_NODE,
    setDebug: () => undefined,
    batch(ctx, indexes, vertices, colors, lighting) {
      if (lighting) {
        // Lit shapes need the flat handler's normal-map path.
        flat().batch(ctx, indexes, vertices, colors, lighting);
        return;
      }
      const q = quad();
      const w = white();
      for (let i = 0; i + 2 < indexes.length; i += 3) {
        const a = indexes[i]!;
        const b = indexes[i + 1]!;
        const c = indexes[i + 2]!;
        const cx = vertices[c * 2]!;
        const cy = vertices[c * 2 + 1]!;
        const cc = colors[c]!;
        // Quad corners TL, BL, TR, BR = A, B, C, C: the strip's first
        // triangle (BL, TL, BR) is the source triangle, the second has no area.
        q.batch(
          ctx,
          w.glTexture,
          vertices[a * 2]!,
          vertices[a * 2 + 1]!,
          vertices[b * 2]!,
          vertices[b * 2 + 1]!,
          cx,
          cy,
          cx,
          cy,
          w.u,
          w.v,
          0,
          0,
          TINT_MULTIPLY,
          colors[a]!,
          colors[b]!,
          cc,
          cc,
          renderOptions,
        );
      }
    },
  };
}

type NodeManagerLike = {
  getNode(name: string): unknown;
  renderer: {
    game: {
      textures: {
        get(key: string): {
          source: { glTexture: unknown; width: number; height: number }[];
        };
      };
    };
  };
};

/**
 * Render-node constructor for the game config (`render.renderNodes`): Phaser
 * builds it lazily, with the WebGL renderer's node manager, the first time a
 * Graphics or Shape object asks for its submitter.
 */
export class TriAsQuadNode {
  readonly name = TRI_AS_QUAD_NODE;
  readonly batch: TriBatchCall;
  readonly setDebug: (on: boolean) => void;

  constructor(manager: NodeManagerLike) {
    const node = createTriAsQuadNode(
      () => manager.getNode("BatchHandlerQuad") as QuadBatch,
      () => {
        const src = manager.renderer.game.textures.get("__WHITE").source[0]!;
        // Centre of the first texel: NEAREST or LINEAR, always pure white.
        return {
          glTexture: src.glTexture,
          u: 0.5 / src.width,
          v: 0.5 / src.height,
        };
      },
      () => manager.getNode("BatchHandlerTriFlat") as { batch: TriBatchCall },
    );
    this.batch = node.batch;
    this.setDebug = node.setDebug;
  }
}

/** Spread into the game config's `render` block. */
export function quadBatchRenderNodes(): Record<string, unknown> {
  return { [TRI_AS_QUAD_NODE]: TriAsQuadNode };
}

type DefaultNodesMap = { set(role: string, node: string): unknown };

/**
 * Make {@link TriAsQuadNode} the default `Submitter` for Graphics and Shapes
 * (they share one defaults map). Call before the game is created, with
 * {@link quadBatchRenderNodes} in its config. The Canvas renderer has no
 * render nodes, so this only affects WebGL.
 */
export function useQuadSubmitterForShapes(phaser: typeof Phaser): void {
  const objects = phaser.GameObjects as unknown as Record<
    string,
    { prototype: { _defaultRenderNodesMap?: DefaultNodesMap } } | undefined
  >;
  for (const cls of ["Graphics", "Shape"]) {
    objects[cls]?.prototype._defaultRenderNodesMap?.set(
      "Submitter",
      TRI_AS_QUAD_NODE,
    );
  }
}

// ------------------------------------------------------------ replay cache

type Matrix = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

type GraphicsLike = {
  commandBuffer: number[];
  alpha: number;
  lighting?: unknown;
  pathDetailThreshold?: number;
  customRenderNodes: Record<string, unknown>;
  defaultRenderNodes: Record<string, unknown>;
  __dgReplay?: ReplayEntry | undefined;
};

type ReplayEntry = {
  commands: number[];
  matrix: number[];
  alpha: number;
  submitter: unknown;
  calls: [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>][];
};

type RenderFn = (
  renderer: unknown,
  src: GraphicsLike,
  drawingContext: {
    camera: { addToRenderList(o: unknown): void };
    useCanvas?: boolean;
  },
  parentMatrix?: unknown,
) => void;

function sameNumbers(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function hasCustomNodes(src: GraphicsLike): boolean {
  for (const k in src.customRenderNodes) {
    if (src.customRenderNodes[k]) return true;
  }
  return false;
}

/**
 * Wrap a Graphics WebGL render function so an unchanged object (same commands,
 * alpha, transform and submitter as last frame) replays the triangles it
 * submitted last time instead of rebuilding paths and re-running earcut.
 * Identical inputs give identical output, so this cannot change pixels.
 */
export function withReplayCache(
  render: RenderFn,
  calcMatrix: (
    src: GraphicsLike,
    camera: unknown,
    parentMatrix: unknown,
    ignoreCam: boolean,
  ) => Matrix,
): RenderFn {
  return function replayingRender(renderer, src, drawingContext, parentMatrix) {
    if (src.commandBuffer.length === 0 || src.lighting || hasCustomNodes(src)) {
      src.__dgReplay = undefined;
      render(renderer, src, drawingContext, parentMatrix);
      return;
    }
    const submitter = src.defaultRenderNodes.Submitter as {
      batch: TriBatchCall;
    };
    const m = calcMatrix(
      src,
      drawingContext.camera,
      parentMatrix,
      !drawingContext.useCanvas,
    );
    const matrix = [m.a, m.b, m.c, m.d, m.e, m.f, src.pathDetailThreshold ?? 0];
    const hit = src.__dgReplay;
    if (
      hit &&
      hit.submitter === submitter &&
      hit.alpha === src.alpha &&
      sameNumbers(hit.matrix, matrix) &&
      sameNumbers(hit.commands, src.commandBuffer)
    ) {
      drawingContext.camera.addToRenderList(src);
      for (const [idx, verts, cols] of hit.calls) {
        submitter.batch(drawingContext, idx, verts, cols);
      }
      return;
    }
    const calls: ReplayEntry["calls"] = [];
    src.customRenderNodes.Submitter = {
      batch: ((ctx, idx, verts, cols, lighting) => {
        calls.push([Array.from(idx), Array.from(verts), Array.from(cols)]);
        submitter.batch(ctx, idx, verts, cols, lighting);
      }) satisfies TriBatchCall,
    };
    try {
      render(renderer, src, drawingContext, parentMatrix);
    } finally {
      delete src.customRenderNodes.Submitter;
    }
    src.__dgReplay = {
      commands: src.commandBuffer.slice(),
      matrix,
      alpha: src.alpha,
      submitter,
      calls,
    };
  };
}

/** Install {@link withReplayCache} on `Phaser.GameObjects.Graphics`. */
export function installGraphicsReplayCache(phaser: typeof Phaser): boolean {
  const proto = phaser.GameObjects.Graphics.prototype as unknown as {
    renderWebGL?: RenderFn & { __dgReplay?: boolean };
  };
  const getCalc = (
    phaser.GameObjects as unknown as {
      GetCalcMatrix?: (...a: unknown[]) => { calc: Matrix };
    }
  ).GetCalcMatrix;
  const render = proto.renderWebGL;
  if (!render || !getCalc || render.__dgReplay) return false;
  const wrapped = withReplayCache(
    render,
    (src, cam, parent, ignore) => getCalc(src, cam, parent, ignore).calc,
  ) as RenderFn & { __dgReplay?: boolean };
  wrapped.__dgReplay = true;
  proto.renderWebGL = wrapped;
  return true;
}
