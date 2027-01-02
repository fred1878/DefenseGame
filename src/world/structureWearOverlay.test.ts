import type Phaser from "phaser";
import { beforeEach, describe, expect, it } from "vitest";
import {
  structuresFixture,
  useStructuresFixture,
} from "../test/structuresFixture";
import { setStructuresConfig } from "../structures/structuresConfig";
import type { StructureArt } from "./structureArt";
import {
  ensureWearOverlayTexture,
  SPIKE_WARNING_ANGLE,
  SPIKE_WARNING_TINT,
  StructureWearViews,
  WEAR_TINT,
  type WearSubject,
} from "./structureWearOverlay";

useStructuresFixture();

type FakeImage = {
  x: number;
  y: number;
  depth: number;
  alpha: number;
  visible: boolean;
  angle: number;
  tint: number | null;
  displayWidth: number;
  displayHeight: number;
  flipX: boolean;
  destroyed: boolean;
  texture: { key: string; has: (f: string | number) => boolean };
  frame: { name: string | number };
  setTint(c: number): FakeImage;
  clearTint(): FakeImage;
  setAngle(a: number): FakeImage;
  setFrame(f: string | number): FakeImage;
  setPosition(x: number, y: number): FakeImage;
  setDisplaySize(w: number, h: number): FakeImage;
  setDepth(d: number): FakeImage;
  setAlpha(a: number): FakeImage;
  setVisible(v: boolean): FakeImage;
  setFlipX(v: boolean): FakeImage;
  destroy(): void;
};

function fakeImage(
  key: string,
  frames: Array<string | number> = [],
): FakeImage {
  const img: FakeImage = {
    x: 0,
    y: 0,
    depth: 5,
    alpha: 1,
    visible: true,
    angle: 0,
    tint: null,
    displayWidth: 64,
    displayHeight: 64,
    flipX: false,
    destroyed: false,
    texture: { key, has: (f) => frames.includes(f) },
    frame: { name: frames[0] ?? "__BASE" },
    setTint(c) {
      this.tint = c;
      return this;
    },
    clearTint() {
      this.tint = null;
      return this;
    },
    setAngle(a) {
      this.angle = a;
      return this;
    },
    setFrame(f) {
      this.frame.name = f;
      return this;
    },
    setPosition(x, y) {
      this.x = x;
      this.y = y;
      return this;
    },
    setDisplaySize(w, h) {
      this.displayWidth = w;
      this.displayHeight = h;
      return this;
    },
    setDepth(d) {
      this.depth = d;
      return this;
    },
    setAlpha(a) {
      this.alpha = a;
      return this;
    },
    setVisible(v) {
      this.visible = v;
      return this;
    },
    setFlipX(v) {
      this.flipX = v;
      return this;
    },
    destroy() {
      this.destroyed = true;
    },
  };
  return img;
}

/** Fake canvas 2d context over a pixel buffer, with a body alpha pattern. */
function fakeCanvasTexture(width: number, height: number, withCtx = true) {
  const data = new Uint8ClampedArray(width * height * 4);
  const added: Array<string | number> = [];
  const ctx = {
    imageSmoothingEnabled: true,
    drawImage() {
      for (let i = 0; i < width * height; i++) {
        data[i * 4] = 80;
        data[i * 4 + 3] = i % 64 < 8 ? 0 : 255;
      }
    },
    getImageData() {
      return { data };
    },
    putImageData() {},
  };
  return {
    data,
    added,
    tex: {
      getContext: () => (withCtx ? ctx : null),
      refresh() {},
      add(name: string | number) {
        added.push(name);
      },
    },
  };
}

function fakeScene(opts: {
  canvas?: boolean;
  frames?: string[];
  source?: { width: number; height: number } | null;
  ctx?: boolean;
  createNull?: boolean;
}) {
  const keys = new Set<string>(["structure_palisade_l1"]);
  const created: string[] = [];
  const removed: string[] = [];
  const overlays: FakeImage[] = [];
  const canvases: ReturnType<typeof fakeCanvasTexture>[] = [];
  const frames = opts.frames ?? [];
  const textures: Record<string, unknown> = {
    exists: (k: string) => keys.has(k),
    get: () => ({
      frames: Object.fromEntries(
        frames.map((f, i) => [
          f,
          { cutX: 0, cutY: i * 64, cutWidth: 64, cutHeight: 64 },
        ]),
      ),
      getFrameNames: () => frames,
      getSourceImage: () =>
        opts.source === undefined ? { width: 64, height: 64 } : opts.source,
    }),
    remove: (k: string) => {
      keys.delete(k);
      removed.push(k);
    },
  };
  if (opts.canvas !== false) {
    textures.createCanvas = (k: string, w: number, h: number) => {
      created.push(k);
      if (opts.createNull) return null;
      keys.add(k);
      const c = fakeCanvasTexture(w, h, opts.ctx !== false);
      canvases.push(c);
      return c.tex;
    };
  }
  const scene = {
    textures,
    add: {
      image: (_x: number, _y: number, key: string) => {
        const img = fakeImage(key, frames);
        overlays.push(img);
        return img;
      },
    },
  } as unknown as Phaser.Scene;
  return { scene, created, removed, overlays, canvases };
}

const solid = (
  uid: string,
  hp: number,
  extra: Partial<WearSubject> = {},
): WearSubject => ({
  uid,
  typeId: "palisade",
  hp,
  hpMax: 100,
  solid: true,
  alive: true,
  ...extra,
});

describe("ensureWearOverlayTexture", () => {
  it("bakes once per body and stage, masked to the body alpha", () => {
    const f = fakeScene({});
    const key = ensureWearOverlayTexture(
      f.scene,
      "structure_palisade_l1",
      2,
      "wood",
    );
    expect(key).toBe("structure_wear_wood_2_structure_palisade_l1");
    expect(
      ensureWearOverlayTexture(f.scene, "structure_palisade_l1", 2, "wood"),
    ).toBe(key);
    expect(f.created).toHaveLength(1);
    const { data } = f.canvases[0]!;
    let marks = 0;
    for (let i = 0; i < 64 * 64; i++) {
      if (i % 64 < 8) expect(data[i * 4 + 3]).toBe(0);
      else if (data[i * 4 + 3]! > 0) marks++;
    }
    expect(marks).toBeGreaterThan(0);
  });

  it("copies the body sheet's frames onto the overlay", () => {
    const f = fakeScene({
      frames: ["0", "1"],
      source: { width: 64, height: 128 },
    });
    ensureWearOverlayTexture(f.scene, "structure_palisade_l1", 3, "wood");
    expect(f.canvases[0]!.added).toEqual(["0", "1"]);
  });

  it("returns null when it cannot bake", () => {
    expect(
      ensureWearOverlayTexture(fakeScene({}).scene, "missing", 1, "stone"),
    ).toBeNull();
    expect(
      ensureWearOverlayTexture(
        fakeScene({ canvas: false }).scene,
        "structure_palisade_l1",
        1,
        "stone",
      ),
    ).toBeNull();
    expect(
      ensureWearOverlayTexture(
        fakeScene({ source: null }).scene,
        "structure_palisade_l1",
        1,
        "stone",
      ),
    ).toBeNull();
    expect(
      ensureWearOverlayTexture(
        fakeScene({ source: { width: 0, height: 0 } }).scene,
        "structure_palisade_l1",
        1,
        "stone",
      ),
    ).toBeNull();
    expect(
      ensureWearOverlayTexture(
        fakeScene({ createNull: true }).scene,
        "structure_palisade_l1",
        1,
        "stone",
      ),
    ).toBeNull();
    const noCtx = fakeScene({ ctx: false });
    expect(
      ensureWearOverlayTexture(
        noCtx.scene,
        "structure_palisade_l1",
        1,
        "stone",
      ),
    ).toBeNull();
    expect(noCtx.removed).toEqual([
      "structure_wear_stone_1_structure_palisade_l1",
    ]);
  });
});

describe("StructureWearViews", () => {
  let f: ReturnType<typeof fakeScene>;
  let world: unknown[];
  beforeEach(() => {
    f = fakeScene({});
    world = [];
  });
  const views = () =>
    new StructureWearViews(f.scene, (go) => {
      world.push(go);
    });

  it("adds an overlay and tint per stage, and removes them when repaired", () => {
    const body = fakeImage("structure_palisade_l1");
    const v = views();
    const art = () => body as unknown as StructureArt;
    v.sync([solid("a", 100)], art);
    expect(f.overlays).toHaveLength(0);
    expect(body.tint).toBeNull();

    v.sync([solid("a", 70)], art);
    expect(f.overlays).toHaveLength(1);
    expect(world).toHaveLength(1);
    expect(f.overlays[0]!.texture.key).toBe(
      "structure_wear_stone_1_structure_palisade_l1",
    );
    expect(body.tint).toBe(WEAR_TINT[1]);

    v.sync([solid("a", 20)], art);
    expect(f.overlays[0]!.destroyed).toBe(true);
    expect(f.overlays[1]!.texture.key).toBe(
      "structure_wear_stone_3_structure_palisade_l1",
    );
    expect(body.tint).toBe(WEAR_TINT[3]);

    // Same stage: no new overlay.
    v.sync([solid("a", 10)], art);
    expect(f.overlays).toHaveLength(2);

    v.sync([solid("a", 100)], art);
    expect(f.overlays[1]!.destroyed).toBe(true);
  });

  it("follows the body's position, depth, alpha and visibility", () => {
    const body = fakeImage("structure_palisade_l1");
    const v = views();
    v.sync([solid("a", 40)], () => body as unknown as StructureArt);
    body.x = 30;
    body.y = 40;
    body.depth = 7;
    body.alpha = 0.45;
    body.visible = false;
    v.sync([solid("a", 40)], () => body as unknown as StructureArt);
    const o = f.overlays[0]!;
    expect([o.x, o.y, o.depth, o.alpha, o.visible]).toEqual([
      30,
      40,
      7.01,
      0.45,
      false,
    ]);
    body.x = 50;
    v.followFrames();
    expect(o.x).toBe(50);
  });

  it("leaves a flashing body's tint alone", () => {
    const body = fakeImage("structure_palisade_l1");
    body.setTint(0xffb0a0);
    views().sync(
      [solid("a", 40)],
      () => body as unknown as StructureArt,
      () => true,
    );
    expect(body.tint).toBe(0xffb0a0);
  });

  it("draws no wear on ruins, traps or missing art", () => {
    const body = fakeImage("structure_palisade_l1");
    const v = views();
    v.sync(
      [
        solid("a", 10, { alive: false }),
        solid("t", 0, { typeId: "tar_pit", solid: false }),
        solid("gone", 10),
      ],
      (uid) => (uid === "gone" ? undefined : (body as unknown as StructureArt)),
    );
    expect(f.overlays).toHaveLength(0);
  });

  it("tints without an overlay when the scene cannot bake", () => {
    f = fakeScene({ canvas: false });
    const body = fakeImage("structure_palisade_l1");
    views().sync([solid("a", 40)], () => body as unknown as StructureArt);
    expect(f.overlays).toHaveLength(0);
    expect(body.tint).toBe(WEAR_TINT[2]);
  });

  it("warns a spike whose anchor is crumbling and clears it after repair", () => {
    const spike = fakeImage("structure_spike_trap");
    const wall = fakeImage("structure_palisade_l1");
    const v = views();
    const art = (uid: string) =>
      (uid === "s" ? spike : wall) as unknown as StructureArt;
    const spikeSubject: WearSubject = {
      uid: "s",
      typeId: "spike_trap",
      hp: 0,
      hpMax: 0,
      solid: false,
      alive: true,
      anchorUid: "a",
    };
    v.sync([solid("a", 100), spikeSubject], art);
    expect(spike.angle).toBe(0);
    v.sync([solid("a", 20), spikeSubject], art);
    expect(spike.angle).toBe(SPIKE_WARNING_ANGLE);
    expect(spike.tint).toBe(SPIKE_WARNING_TINT);
    spike.clearTint();
    v.sync([solid("a", 100), spikeSubject], art);
    expect(spike.angle).toBe(0);
    expect(spike.tint).toBeNull();
  });

  it("handles bodies without optional methods and unchanged spike hints", () => {
    const plain = fakeImage("structure_palisade_l1") as unknown as Record<
      string,
      unknown
    >;
    delete plain.setAngle;
    delete plain.flipX;
    delete plain.frame;
    const v = views();
    const spike: WearSubject = {
      uid: "s",
      typeId: "spike_trap",
      hp: 0,
      hpMax: 0,
      solid: false,
      alive: true,
      anchorUid: "a",
    };
    const art = () => plain as unknown as StructureArt;
    v.sync([solid("a", 40)], art);
    v.sync([solid("a", 40)], art);
    v.sync([solid("a", 20), spike], art);
    v.sync([solid("a", 20), spike], art);
    v.sync([spike], art);
    expect(f.overlays.length).toBeGreaterThan(0);
  });

  it("copies a changed body frame onto the overlay", () => {
    f = fakeScene({ frames: ["0", "1"] });
    const body = fakeImage("structure_palisade_l1", ["0", "1"]);
    const v = views();
    v.sync([solid("a", 40)], () => body as unknown as StructureArt);
    body.setFrame("1");
    v.followFrames();
    expect(f.overlays[0]!.frame.name).toBe("1");
    body.flipX = true;
    v.followFrames();
    expect(f.overlays[0]!.flipX).toBe(true);
  });

  it("leaves a flashing spike's tint alone", () => {
    const spike = fakeImage("structure_spike_trap");
    const wall = fakeImage("structure_palisade_l1");
    spike.setTint(0xffb0a0);
    views().sync(
      [
        solid("a", 20),
        {
          uid: "s",
          typeId: "spike_trap",
          hp: 0,
          hpMax: 0,
          solid: false,
          alive: true,
          anchorUid: "a",
        },
      ],
      (uid) => (uid === "s" ? spike : wall) as unknown as StructureArt,
      (uid) => uid === "s",
    );
    expect(spike.tint).toBe(0xffb0a0);
    expect(spike.angle).toBe(SPIKE_WARNING_ANGLE);
  });

  it("only darkens a powder keg as it wears, and its spike still warns", () => {
    const keg = fakeImage("structure_palisade_l1");
    const spike = fakeImage("structure_spike_trap");
    const wall = fakeImage("structure_palisade_l1");
    const v = views();
    const art = (uid: string) =>
      (uid === "s"
        ? spike
        : uid === "k"
          ? keg
          : wall) as unknown as StructureArt;
    const mounted: WearSubject = {
      uid: "s",
      typeId: "spike_trap",
      hp: 0,
      hpMax: 0,
      solid: false,
      alive: true,
      anchorUid: "k",
    };
    for (const [hp, tint] of [
      [100, null],
      [70, WEAR_TINT[1]],
      [40, WEAR_TINT[2]],
    ] as const) {
      keg.clearTint();
      v.sync([solid("k", hp, { typeId: "powder_keg" }), mounted], art);
      expect(keg.tint).toBe(tint);
      expect(spike.angle).toBe(0);
    }
    expect(f.overlays).toEqual([]);
    expect(f.created).toEqual([]);
    keg.setTint(0xffb0a0);
    v.sync(
      [solid("k", 20, { typeId: "powder_keg" }), mounted],
      art,
      (uid) => uid === "k",
    );
    expect(keg.tint).toBe(0xffb0a0);
    expect(spike.angle).toBe(SPIKE_WARNING_ANGLE);
    expect(spike.tint).toBe(SPIKE_WARNING_TINT);

    keg.clearTint();
    v.sync([solid("k", 20, { typeId: "powder_keg" }), mounted], art);
    expect(keg.tint).toBe(WEAR_TINT[3]);
    expect(f.overlays).toEqual([]);
    expect(f.created).toEqual([]);

    v.sync(
      [solid("k", 100, { typeId: "powder_keg" }), solid("a", 20), mounted],
      art,
    );
    expect(spike.angle).toBe(0);
    expect(spike.tint).toBeNull();
    expect(wall.tint).toBe(WEAR_TINT[3]);
  });

  it("bakes one overlay per material for the same body texture", () => {
    const body = fakeImage("structure_palisade_l1");
    const v = views();
    const art = () => body as unknown as StructureArt;
    v.sync([solid("a", 40)], art);
    expect(f.overlays[0]!.texture.key).toBe(
      "structure_wear_stone_2_structure_palisade_l1",
    );
    setStructuresConfig(
      structuresFixture({ types: { palisade: { wearMaterial: "wood" } } }),
    );
    v.sync([solid("a", 40)], art);
    expect(f.overlays[0]!.destroyed).toBe(true);
    expect(f.overlays[1]!.texture.key).toBe(
      "structure_wear_wood_2_structure_palisade_l1",
    );
    setStructuresConfig(
      structuresFixture({ types: { palisade: { wearMaterial: "tint" } } }),
    );
    v.sync([solid("a", 40)], art);
    expect(f.overlays[1]!.destroyed).toBe(true);
    expect(f.overlays).toHaveLength(2);
    expect(body.tint).toBe(WEAR_TINT[2]);
  });

  it("destroys overlays of removed structures and on destroy", () => {
    const body = fakeImage("structure_palisade_l1");
    const v = views();
    v.sync(
      [solid("a", 40), solid("b", 40)],
      () => body as unknown as StructureArt,
    );
    v.sync([solid("b", 40)], () => body as unknown as StructureArt);
    expect(f.overlays[0]!.destroyed).toBe(true);
    expect(f.overlays[1]!.destroyed).toBe(false);
    v.destroy();
    expect(f.overlays[1]!.destroyed).toBe(true);
    v.followFrames();
  });
});
