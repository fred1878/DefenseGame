import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import {
  installRoundedTextureUnitSelect,
  roundTextureUnitSelect,
} from "./multiTextureSelect";

const PHASER_GET_TEXTURE = [
  "vec4 getTexture (vec2 texCoord)",
  "{",
  "    if (outTexDatum == 0.0) return texture2D(uMainSampler[0], texCoord);",
  "    #define ELSE_TEX_CASE(INDEX) else if (outTexDatum == float(INDEX)) return texture2D(uMainSampler[INDEX], texCoord);",
  "ELSE_TEX_CASE(1)",
  "    else return vec4(0.0, 0.0, 0.0, 0.0);",
  "}",
].join("\n");

describe("roundTextureUnitSelect", () => {
  it("replaces Phaser's exact float compares with nearest-unit tests", () => {
    const out = roundTextureUnitSelect(PHASER_GET_TEXTURE);
    expect(out).not.toContain("outTexDatum ==");
    expect(out).toContain(
      "if (outTexDatum < 0.5) return texture2D(uMainSampler[0]",
    );
    expect(out).toContain(
      "else if (abs(outTexDatum - float(INDEX)) < 0.5) return texture2D(uMainSampler[INDEX]",
    );
  });

  it("leaves other shaders untouched", () => {
    const src = "void main() { gl_FragColor = vec4(1.0); }";
    expect(roundTextureUnitSelect(src)).toBe(src);
  });
});

describe("installRoundedTextureUnitSelect", () => {
  it("rewrites fragment sources passed to createProgram, once", () => {
    const createProgram = vi.fn((_v: string, f: string) => f);
    const proto = { createProgram };
    const phaser = {
      Renderer: { WebGL: { WebGLRenderer: { prototype: proto } } },
    } as unknown as typeof Phaser;
    expect(installRoundedTextureUnitSelect(phaser)).toBe(true);
    expect(installRoundedTextureUnitSelect(phaser)).toBe(false);
    const renderer = { id: 1 };
    const out = (
      proto.createProgram as unknown as (v: string, f: string) => string
    ).call(renderer, "vs", PHASER_GET_TEXTURE);
    expect(out).toContain("outTexDatum < 0.5");
    expect(createProgram).toHaveBeenCalledWith("vs", out);
    expect(createProgram.mock.contexts[0]).toBe(renderer);
  });

  it("is a no-op without the WebGL renderer", () => {
    expect(installRoundedTextureUnitSelect({} as typeof Phaser)).toBe(false);
  });
});
