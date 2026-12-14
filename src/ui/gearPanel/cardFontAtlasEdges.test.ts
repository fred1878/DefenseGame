import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { cardFontKey, createCardLabel } from "./cardLabelAtlas";
import { DgKit } from "./dgPanelKit";
import { ensureCardLabelFont } from "./labelAtlas/cardFontAtlas";

const NAME = { size: 15, bold: true, color: "#93c5fd" } as const;
const TITLE = { size: 16, title: true, color: "#ffffff" } as const;

function makeKit() {
  const scene = fakeScene({ bitmapFont: true });
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, kit };
}

type Ctx = {
  font: string;
  fillStyle: string;
  textBaseline: string;
  fillText: () => void;
  measureText: (s: string) => {
    width: number;
    fontBoundingBoxAscent?: number;
    fontBoundingBoxDescent?: number;
  };
};

/** A 2D context that measures one em per glyph, or zero for a space. */
function makeCtx(zeroSpace = false): Ctx {
  const px = (font: string) =>
    Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
  const ctx: Ctx = {
    font: "",
    fillStyle: "",
    textBaseline: "",
    fillText: () => undefined,
    measureText: (s: string) => ({
      width: (zeroSpace && s === " " ? 0 : [...s].length) * px(ctx.font),
      fontBoundingBoxAscent: 0,
      fontBoundingBoxDescent: 0,
    }),
  };
  return ctx;
}

/** A document whose canvas hands out `context(nth)` for each created canvas. */
function installDocument(
  options: {
    ready?: boolean;
    fonts?: Record<string, unknown>;
    faces?: ReadonlyArray<{ family: string; status: string }>;
    context?: (nth: number) => Ctx | null;
  } = {},
) {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  let made = 0;
  g.document = {
    fonts: options.fonts ?? {
      check: () => options.ready ?? true,
      load: () => Promise.resolve([]),
      ...(options.faces
        ? {
            [Symbol.iterator]: function* () {
              yield* options.faces!;
            },
          }
        : {}),
    },
    createElement: () => {
      const nth = made++;
      return {
        width: 0,
        height: 0,
        getContext: () => (options.context ? options.context(nth) : makeCtx()),
      };
    },
  };
  return {
    restore: () => {
      if (before === undefined) delete g.document;
      else g.document = before;
    },
  };
}

function registerFont(
  scene: ReturnType<typeof fakeScene>,
  key: string,
  data: unknown,
) {
  (scene.cache as unknown as { bitmapFont?: unknown }).bitmapFont = {
    exists: (k: string) => k === key,
    get: (k: string) => (k === key ? { data } : undefined),
    add: () => undefined,
  };
}

describe("cardFontAtlas guards", () => {
  it("skips a registered face the shorthand does not declare", () => {
    const doc = installDocument({
      ready: false,
      faces: [
        { family: '"DG Digits"', status: "loaded" },
        { family: '"Pixelify Sans"', status: "loaded" },
        { family: "Other Face", status: "error" },
      ],
    });
    try {
      const { kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(true);
    } finally {
      doc.restore();
    }
  });

  it("measures a glyph the atlas has no advance for as zero", () => {
    const { scene, kit } = makeKit();
    registerFont(scene, cardFontKey(NAME), { size: 30, chars: { 83: {} } });
    const label = createCardLabel(kit, 0, 0, "S", NAME);
    expect(label.bitmap).toBe(true);
    expect(label.width()).toBe(0);
  });

  it("bakes straight away when the font set has no check or load", () => {
    const doc = installDocument({ fonts: {} });
    try {
      const { kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(true);
    } finally {
      doc.restore();
    }
  });

  it("asks for a loading face once", () => {
    const doc = installDocument({
      ready: false,
      faces: [
        { family: '"DG Digits"', status: "loaded" },
        { family: '"Pixelify Sans"', status: "loading" },
      ],
    });
    try {
      const { kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
    } finally {
      doc.restore();
    }
  });

  it("keeps a glyph the atlas does not carry on a canvas Text", () => {
    const { kit } = makeKit();
    expect(createCardLabel(kit, 0, 0, "Ω", NAME).bitmap).toBe(false);
  });

  it("bakes the title face at its own size and font", () => {
    const doc = installDocument();
    try {
      const { scene, kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "Sword", TITLE).bitmap).toBe(true);
      expect(scene.textureBakes).toEqual([cardFontKey(TITLE)]);
    } finally {
      doc.restore();
    }
  });

  it("returns null when the scene cannot draw bitmap text", () => {
    const doc = installDocument();
    try {
      const scene = { add: {}, textures: {} } as unknown as Phaser.Scene;
      expect(ensureCardLabelFont(scene, NAME)).toBeNull();
    } finally {
      doc.restore();
    }
  });

  it("returns null when the scene cannot add a canvas texture", () => {
    const doc = installDocument();
    try {
      const scene = {
        add: { bitmapText: () => undefined },
        textures: {},
      } as unknown as Phaser.Scene;
      expect(ensureCardLabelFont(scene, NAME)).toBeNull();
    } finally {
      doc.restore();
    }
  });

  it("returns null when the probe canvas has no 2D context", () => {
    const doc = installDocument({ context: () => null });
    try {
      const { kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
    } finally {
      doc.restore();
    }
  });

  it("returns null when the texture cannot be added", () => {
    const doc = installDocument();
    try {
      const { scene, kit } = makeKit();
      (scene.textures as unknown as { addCanvas: () => null }).addCanvas = () =>
        null;
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
    } finally {
      doc.restore();
    }
  });

  it("returns null when the drawing canvas has no 2D context", () => {
    const doc = installDocument({
      context: (nth) => (nth === 0 ? makeCtx() : null),
    });
    try {
      const { kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "Sword", NAME).bitmap).toBe(false);
    } finally {
      doc.restore();
    }
  });

  it("skips a zero-width glyph when it adds the frames", () => {
    const doc = installDocument({ context: () => makeCtx(true) });
    try {
      const { kit } = makeKit();
      expect(createCardLabel(kit, 0, 0, "A B", NAME).bitmap).toBe(true);
    } finally {
      doc.restore();
    }
  });
});
