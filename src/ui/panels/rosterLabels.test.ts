import type Phaser from "phaser";
import { afterEach, describe, expect, it } from "vitest";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";
import {
  placeRosterLabel,
  rosterLabel,
  setRosterLabelText,
} from "./rosterLabels";

const STYLE = { size: 15, color: "#f4ede1", originX: 0, originY: 0.5 };

function layer(scene: ReturnType<typeof fakeScene>) {
  return (
    scene.add as unknown as {
      container: (...args: unknown[]) => FakeGameObject;
    }
  ).container(0, 0) as unknown as Phaser.GameObjects.Container;
}

/** A loaded-face document so the shared atlas can bake. */
function installFakeDocument(): () => void {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  const ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    fillText: () => undefined,
    measureText: (s: string) => {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(ctx.font)?.[1] ?? 16);
      return {
        width: s.length * px * 0.55,
        fontBoundingBoxAscent: px * 0.8,
        fontBoundingBoxDescent: px * 0.2,
      };
    },
  };
  g.document = {
    fonts: { check: () => true, load: async () => [] },
    createElement: (tag: string) =>
      tag === "canvas" ? { width: 0, height: 0, getContext: () => ctx } : {},
  };
  return () => {
    if (before === undefined) delete g.document;
    else g.document = before;
  };
}

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

describe("rosterLabel", () => {
  it("draws plain text from the shared atlas when the scene can", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ bitmapFont: true });
      const root = layer(scene);
      const label = rosterLabel(asScene(scene), root, 4, 8, "Grunt", {
        ...STYLE,
        originX: 0.5,
      });
      expect(label.bitmap).toBe(true);
      expect(label.text).toBe("Grunt");
      expect((root as unknown as FakeGameObject).list).not.toContain(label.obj);
      expect(scene.textureBakes.length).toBeGreaterThan(0);
    } finally {
      restore();
    }
  });

  it("keeps a canvas Text for a glyph the atlas does not have", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ bitmapFont: true });
      const label = rosterLabel(asScene(scene), layer(scene), 0, 0, "☾", STYLE);
      expect(label.bitmap).toBe(false);
      expect((label.obj as unknown as FakeGameObject).args[2]).toBe("☾");
    } finally {
      restore();
    }
  });

  it("falls back to a canvas Text before the webfont has loaded", () => {
    const scene = fakeScene({ bitmapFont: true });
    const label = rosterLabel(asScene(scene), layer(scene), 1, 2, "Grunt", {
      ...STYLE,
      bold: true,
      title: true,
      letterSpacing: 1,
    });
    expect(label.bitmap).toBe(false);
    const text = label.obj as unknown as FakeGameObject;
    expect(text.args[2]).toBe("Grunt");
    expect(text.args[3]).toMatchObject({
      fontStyle: "bold",
      letterSpacing: 1,
    });
  });

  it("shrinks a fitted label once and skips an unchanged rewrite", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ bitmapFont: true });
      const obj = placeRosterLabel(
        asScene(scene),
        layer(scene),
        0,
        0,
        "Grunt",
        STYLE,
        { maxW: 400, minPx: 9, depth: 4 },
      );
      const bmp = obj as unknown as FakeGameObject;
      expect(bmp.kind).toBe("bitmapText");
      expect(bmp.last("setDepth")).toEqual([4]);
      const before = bmp.callsTo("setText").length;
      setRosterLabelText(obj, "Grunt");
      expect(bmp.callsTo("setText").length).toBe(before);
      setRosterLabelText(obj, "Veteran");
      expect(bmp.last("setText")).toEqual(["Veteran"]);
    } finally {
      restore();
    }
  });

  it("writes a label this module did not create", () => {
    const obj = { setText: (value: string) => value };
    const calls: string[] = [];
    obj.setText = (value) => {
      calls.push(value);
      return value;
    };
    setRosterLabelText(obj, "☐");
    expect(calls).toEqual(["☐"]);
  });
});
