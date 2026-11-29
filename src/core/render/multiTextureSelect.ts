/**
 * Robust texture-unit selection in Phaser 4's multi-texture batch shader.
 *
 * The batch fragment shader picks a sampler with exact float compares on an
 * interpolated varying (`outTexDatum == float(INDEX)`). A varying that is the
 * same at all three vertices is not guaranteed to interpolate to exactly that
 * value: on SwiftShader (CI, software GL) and some GPUs, pixels of quads that
 * use texture unit 1+ in a large batch come back as 8.9999… and the shader
 * returns transparent black. That shows as bites missing from sprites, icons
 * and shapes once a batch holds enough textures (docs/PERF_AUDIT.md).
 *
 * Rounding to the nearest unit picks the same sampler the exact compare picks
 * whenever the compare works, so correct pixels are unchanged.
 */
import type Phaser from "phaser";

const EXACT_FIRST = "if (outTexDatum == 0.0)";
const ROUNDED_FIRST = "if (outTexDatum < 0.5)";
const EXACT_CASE = "else if (outTexDatum == float(INDEX))";
const ROUNDED_CASE = "else if (abs(outTexDatum - float(INDEX)) < 0.5)";

/** Rewrite the exact unit compares in a fragment shader source. */
export function roundTextureUnitSelect(fragmentSource: string): string {
  if (!fragmentSource.includes("outTexDatum ==")) return fragmentSource;
  return fragmentSource
    .split(EXACT_FIRST)
    .join(ROUNDED_FIRST)
    .split(EXACT_CASE)
    .join(ROUNDED_CASE);
}

type CreateProgram = (vertex: string, fragment: string) => unknown;

/** Patch `WebGLRenderer#createProgram` once; returns false if unavailable. */
export function installRoundedTextureUnitSelect(
  phaser: typeof Phaser,
): boolean {
  const proto = (
    phaser as unknown as {
      Renderer?: {
        WebGL?: {
          WebGLRenderer?: {
            prototype: { createProgram?: CreateProgram & { __dgRound?: true } };
          };
        };
      };
    }
  ).Renderer?.WebGL?.WebGLRenderer?.prototype;
  const original = proto?.createProgram;
  if (!proto || !original || original.__dgRound) return false;
  const patched: CreateProgram & { __dgRound?: true } = function (
    this: unknown,
    vertex,
    fragment,
  ) {
    return original.call(this, vertex, roundTextureUnitSelect(fragment));
  };
  patched.__dgRound = true;
  proto.createProgram = patched;
  return true;
}
