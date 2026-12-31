import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx } from "../../config/worldScale";

/**
 * Permanent ground scars where an enemy area attack landed.
 *
 * One Graphics object per run holds every scar, so a night with hundreds of
 * volleys still costs one object. Past `MAX_BATTLEFIELD_DECALS` the oldest scar
 * is dropped and the bounded set is redrawn once, so the field cannot grow
 * without limit. A new Defense run starts clean: `destroyBattlefieldDecals`
 * runs on scene shutdown.
 */

/** How many decals one night keeps before the oldest is dropped. */
export const MAX_BATTLEFIELD_DECALS = 48;

/** Decal radius as a share of the blast radius that made it. */
const DECAL_RADIUS_SHARE = 0.3;

/** Soot: warm brown-black, so the scar sits in the dirt palette. */
const ASH_BROWN = 0x1f1008;

/** Charred core: darker still, and the densest part of the scar. */
const CORE_CHAR = 0x120b06;

/** Crack lines, lighter than the core so they read on the char. */
const CRACK_ASH = 0x5c4130;

/** Crack tint a small scar leans toward: it needs more light to read. */
const CRACK_LIGHT = 0x9a7050;

/** Short cracks scattered over the core; no pattern. */
const CRACKS = 6;
/** Soot tongues that break up the outline. */
const TONGUES = 4;
const ASH_FLECKS = 9;
/** Vertices of one filled blob: enough to look ragged, not spiky. */
const BLOB_VERTICES = 12;
const TWO_PI = Math.PI * 2;

type BattlefieldDecal = {
  x: number;
  y: number;
  radiusPx: number;
  seed: number;
};

type SceneDecals = {
  gfx: Phaser.GameObjects.Graphics;
  decals: BattlefieldDecal[];
};

const sceneDecals = new WeakMap<Phaser.Scene, SceneDecals>();

function decalField(scene: Phaser.Scene): SceneDecals {
  const existing = sceneDecals.get(scene);
  if (existing) return existing;
  const gfx = scene.add.graphics();
  gfx.setDepth(DEFENSE_RENDER_DEPTH.groundDecal);
  const field: SceneDecals = { gfx, decals: [] };
  sceneDecals.set(scene, field);
  return field;
}

/**
 * Stamp one permanent scar for a landed area attack. `blastRadiusPx` is the
 * radius the attack hurt, and sets the scar size.
 */
export function stampBattlefieldDecal(
  scene: Phaser.Scene,
  x: number,
  y: number,
  blastRadiusPx: number,
): void {
  if (!(blastRadiusPx > 0)) return;
  const field = decalField(scene);
  const decal: BattlefieldDecal = {
    x,
    y,
    radiusPx: Math.max(
      worldDisplayPx(5, scene.registry),
      blastRadiusPx * DECAL_RADIUS_SHARE,
    ),
    seed: decalSeed(x, y, field.decals.length),
  };
  field.decals.push(decal);
  if (field.decals.length <= MAX_BATTLEFIELD_DECALS) {
    drawDecal(field.gfx, decal);
    return;
  }
  // At the cap: forget the oldest scar and redraw the bounded set once.
  field.decals.shift();
  field.gfx.clear();
  for (const kept of field.decals) drawDecal(field.gfx, kept);
}

/** Drop every decal of this run (night over, scene shutdown). */
export function destroyBattlefieldDecals(scene: Phaser.Scene): void {
  const field = sceneDecals.get(scene);
  if (!field) return;
  field.decals.length = 0;
  sceneDecals.delete(scene);
  if (field.gfx.scene) {
    field.gfx.clear();
    field.gfx.destroy();
  }
}

/**
 * A burn scar, not a hole: an uneven soot blob, a darker charred core over it,
 * short scattered cracks and a few flung flecks. One fixed soot tone: a tint
 * from the attack palette turned grey-violet on the cold kits. Nothing is
 * stroked, so there is no clean outline to read as a ring.
 */
function drawDecal(
  gfx: Phaser.GameObjects.Graphics,
  decal: BattlefieldDecal,
): void {
  const rand = mulberry32(decal.seed);
  const { x, y, radiusPx: r } = decal;
  const actor = worldDisplayPx(1, gfx.scene.registry);

  // Opaque enough to stay a burnt patch on green grass, not a grey haze.
  gfx.fillStyle(ASH_BROWN, 0.36);
  fillBlob(gfx, x, y, r, rand);
  // Tongues of soot flung past the blob edge, so the outline stays ragged.
  for (let i = 0; i < TONGUES; i++) {
    const angle = rand() * TWO_PI;
    const dist = r * (0.72 + rand() * 0.3);
    gfx.fillCircle(
      x + Math.cos(angle) * dist,
      y + Math.sin(angle) * dist,
      r * (0.16 + rand() * 0.18),
    );
  }

  // A small scar keeps a larger share in char, so the cracks sit on burnt ground.
  const small = 1 - clamp01((r / actor - 20) / 40);
  gfx.fillStyle(CORE_CHAR, 0.6);
  fillBlob(gfx, x, y, r * (0.62 + small * 0.08), rand);

  // Cracks start anywhere in the core, at any angle, and bend on the way out.
  // A small scar gets slightly brighter cracks, but they stay short: a long
  // bright line on a small patch reads as a spider leg, not a crack.
  gfx.lineStyle(
    2 * actor,
    mixColor(CRACK_ASH, CRACK_LIGHT, small * 0.6),
    0.45 + small * 0.1,
  );
  for (let i = 0; i < CRACKS; i++) {
    const long = i === 0;
    const angle = rand() * TWO_PI;
    const start = long ? r * (0.12 + rand() * 0.12) : r * (0.2 + rand() * 0.4);
    const length = long
      ? r * (0.28 + rand() * 0.15)
      : r * (0.12 + rand() * 0.22 + small * 0.08);
    const bend = (rand() - 0.5) * 0.9;
    const x0 = x + Math.cos(angle) * start;
    const y0 = y + Math.sin(angle) * start;
    gfx.lineBetween(
      x0,
      y0,
      x0 + Math.cos(angle + bend) * length,
      y0 + Math.sin(angle + bend) * length,
    );
  }

  gfx.fillStyle(ASH_BROWN, 0.28);
  for (let i = 0; i < ASH_FLECKS; i++) {
    const angle = rand() * TWO_PI;
    const dist = r * (0.85 + rand() * 0.5);
    gfx.fillCircle(
      x + Math.cos(angle) * dist,
      y + Math.sin(angle) * dist,
      (1 + rand() * 1.6) * actor,
    );
  }
}

/** Filled polygon with jittered radii: a scar has no clean outline. */
function fillBlob(
  gfx: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  radiusPx: number,
  rand: () => number,
): void {
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < BLOB_VERTICES; i++) {
    const angle = (TWO_PI * i) / BLOB_VERTICES + (rand() - 0.5) * 0.25;
    const radius = radiusPx * (0.72 + rand() * 0.34);
    points.push(
      new Phaser.Math.Vector2(
        x + Math.cos(angle) * radius,
        y + Math.sin(angle) * radius,
      ),
    );
  }
  gfx.fillPoints(points, true);
}

/** Clamp to 0..1. */
function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Blend two 0xRRGGBB colours; `t` 0 keeps `base`, 1 gives `other`. */
function mixColor(base: number, other: number, t: number): number {
  const mix = (shift: number): number => {
    const a = (base >> shift) & 0xff;
    const b = (other >> shift) & 0xff;
    return Math.round(a + (b - a) * t) & 0xff;
  };
  return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

/** Stable seed per stamp, so one scar draws the same way on every redraw. */
function decalSeed(x: number, y: number, index: number): number {
  let h =
    Math.imul(Math.round(x), 374761393) ^
    Math.imul(Math.round(y), 668265263) ^
    Math.imul(index + 1, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Small deterministic PRNG (mulberry32): same seed, same scar. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
