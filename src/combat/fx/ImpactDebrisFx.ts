import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx } from "../../config/worldScale";

/**
 * Wall-hit impact: a bright flash at the contact point plus a burst of material
 * debris (wood splinters / stone chips), the wall-side counterpart of the
 * per-flavor `HitFlash` on enemy sprites. One flash → a 0.03–0.1 s core, one
 * burst of 5–6 pieces at 0.3–0.5 s, which is the layered timing a hit wants.
 *
 * Everything is pooled per scene: a crowded wall takes hits every second, and
 * a per-hit `scene.add` would hand the GC a steady stream of garbage.
 */
export type ImpactMaterial = "wood" | "stone";

/** Minimum gap between bursts; simultaneous attackers read as one clatter. */
const BURST_INTERVAL_MS = 40;
const MAX_DEBRIS_PER_KIND = 48;
const MAX_RINGS = 10;

/**
 * Solid warm disc, drawn with normal blending: an additive ring washed out
 * against the grey wall and read as a spell cast rather than a physical hit.
 */
const FLASH_RADIUS_PX: Record<ImpactMaterial, number> = {
  stone: 32,
  wood: 26,
};
const FLASH_FILL = 0xffcf94;
const FLASH_SCALE_START = 0.5;
const FLASH_SCALE_END = 1.25;
const FLASH_ALPHA = 0.72;
/** Impact flash lives inside the impact beat, not in the smoke tail. */
const FLASH_MS = 170;
/** White-hot core inside the disc; 90 ms, so the hit reads at a glance. */
const CORE_RADIUS_PX = 14;
const CORE_SCALE_END = 2.2;
const CORE_MS = 110;
const CORE_ALPHA = 0.95;

/**
 * Nudged into the field: the attack line is exactly where the enemy nameplates
 * sit, so a burst drawn at the contact point hid behind them.
 */
const IMPACT_OFFSET_Y = 10;

/** Debris flies away from the wall, into the field the enemies come from. */
const DEBRIS_BASE_ANGLE = Math.PI / 2;
const DEBRIS_SPREAD_RAD = Phaser.Math.DEG_TO_RAD * 80;
/** Radius from the impact point; far enough to leave the wall band. */
const DEBRIS_TRAVEL = { min: 40, max: 110 } as const;
/** Short enough that chips clear the 40 px wall band in the first beat. */
const DEBRIS_MS = { min: 320, max: 480 } as const;
/** Dark rim keeps chips from reading as the ground's pebble decor. */
const DEBRIS_STROKE = { width: 1, color: 0x241c14 } as const;

/** Spawn-in puff: a flat dust ring under the new enemy plus a few motes. */
const PUFF_RADIUS_PX = 34;
const PUFF_SCALE_END = 1.9;
/** Lighter than the ground: a dark disc read as a hole, not stirred dust. */
const PUFF_FILL = 0x9c8a70;
const PUFF_ALPHA = 0.5;
const PUFF_MS = 460;

type DebrisKind = ImpactMaterial | "dust" | "spark";

type DebrisLook = {
  colors: readonly number[];
  width: number;
  height: number;
  count: number;
};

const DEBRIS_LOOK: Record<DebrisKind, DebrisLook> = {
  wood: {
    colors: [0xc99458, 0xa87a45, 0x7a5230],
    width: 14,
    height: 5,
    count: 8,
  },
  stone: {
    colors: [0xe8e8ec, 0xc0c0c6, 0x9a9a9e],
    width: 12,
    height: 9,
    count: 9,
  },
  dust: {
    colors: [0x9a8a72, 0x776650],
    width: 7,
    height: 7,
    count: 6,
  },
  /** Hot streaks thrown off the hero by a melee hit; additive, no dark rim. */
  spark: {
    colors: [0xfff6c8, 0xffe070, 0xffc040],
    width: 22,
    height: 5,
    count: 8,
  },
};

type PiecePool = {
  all: Phaser.GameObjects.Rectangle[];
  free: Phaser.GameObjects.Rectangle[];
};

type ArcPool = {
  all: Phaser.GameObjects.Arc[];
  free: Phaser.GameObjects.Arc[];
};

type ImpactFxPool = {
  pieces: Record<DebrisKind, PiecePool>;
  discs: ArcPool;
  cores: ArcPool;
  rings: ArcPool;
  /** `-Infinity` so the first hit of a scene is never throttled. */
  lastBurstMs: number;
};

const scenePools = new WeakMap<Phaser.Scene, ImpactFxPool>();

function emptyPiecePool(): PiecePool {
  return { all: [], free: [] };
}

function emptyArcPool(): ArcPool {
  return { all: [], free: [] };
}

function poolFor(scene: Phaser.Scene): ImpactFxPool {
  let pool = scenePools.get(scene);
  if (!pool) {
    pool = {
      pieces: {
        wood: emptyPiecePool(),
        stone: emptyPiecePool(),
        dust: emptyPiecePool(),
        spark: emptyPiecePool(),
      },
      discs: emptyArcPool(),
      cores: emptyArcPool(),
      rings: emptyArcPool(),
      lastBurstMs: Number.NEGATIVE_INFINITY,
    };
    scenePools.set(scene, pool);
  }
  return pool;
}

function acquirePiece(
  scene: Phaser.Scene,
  kind: DebrisKind,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): Phaser.GameObjects.Rectangle | undefined {
  const pool = poolFor(scene);
  const pieces = pool.pieces[kind];
  const reused = pieces.free.pop();
  if (reused) {
    reused.setVisible(true).setActive(true);
    return reused;
  }
  if (pieces.all.length >= MAX_DEBRIS_PER_KIND) return undefined;
  const look = DEBRIS_LOOK[kind];
  const piece = scene.add
    .rectangle(0, 0, look.width, look.height, look.colors[0]!)
    .setDepth(DEFENSE_RENDER_DEPTH.impactFx);
  if (kind === "spark") piece.setBlendMode(Phaser.BlendModes.ADD);
  else piece.setStrokeStyle(DEBRIS_STROKE.width, DEBRIS_STROKE.color);
  registerWorldDraw?.(piece);
  pieces.all.push(piece);
  return piece;
}

function releasePiece(pool: ImpactFxPool, kind: DebrisKind, piece: unknown) {
  const target = piece as Phaser.GameObjects.Rectangle;
  target.setVisible(false).setActive(false);
  pool.pieces[kind].free.push(target);
}

function acquireArc(
  scene: Phaser.Scene,
  pool: ArcPool,
  radius: number,
  fill: number,
  alpha: number,
  depth: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): Phaser.GameObjects.Arc | undefined {
  const reused = pool.free.pop();
  if (reused) {
    // Pooled arcs keep their old radius; the caller may ask for another
    // material or map scale.
    reused.setRadius(radius);
    reused.setVisible(true).setActive(true);
    return reused;
  }
  if (pool.all.length >= MAX_RINGS) return undefined;
  const arc = scene.add.circle(0, 0, radius, fill, alpha).setDepth(depth);
  registerWorldDraw?.(arc);
  pool.all.push(arc);
  return arc;
}

function releaseArc(pool: ArcPool, arc: unknown): void {
  const target = arc as Phaser.GameObjects.Arc;
  target.setVisible(false).setActive(false);
  pool.free.push(target);
}

/**
 * Flash + debris where an enemy hits the settlement wall (`stone`) or a
 * structure (`wood`). Returns false when this call fell inside the throttle
 * window, so callers can tell a dropped burst from a drawn one.
 */
export function spawnWallImpactFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  material: ImpactMaterial,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): boolean {
  const pool = poolFor(scene);
  const now = scene.time?.now ?? 0;
  if (now - pool.lastBurstMs < BURST_INTERVAL_MS) return false;
  pool.lastBurstMs = now;

  const cy = y + worldDisplayPx(IMPACT_OFFSET_Y, scene.registry);
  spawnImpactFlash(scene, pool, x, cy, material, registerWorldDraw);
  spawnDebrisBurst(scene, pool, x, cy, material, registerWorldDraw);
  return true;
}

function spawnImpactFlash(
  scene: Phaser.Scene,
  pool: ImpactFxPool,
  x: number,
  y: number,
  material: ImpactMaterial,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const disc = acquireArc(
    scene,
    pool.discs,
    worldDisplayPx(FLASH_RADIUS_PX[material], scene.registry),
    FLASH_FILL,
    FLASH_ALPHA,
    DEFENSE_RENDER_DEPTH.impactFx,
    registerWorldDraw,
  );
  if (!disc) return;
  disc
    .setPosition(x, y)
    .setFillStyle(FLASH_FILL, FLASH_ALPHA)
    .setAlpha(FLASH_ALPHA)
    .setScale(FLASH_SCALE_START);
  scene.tweens.add({
    targets: disc,
    scale: FLASH_SCALE_END,
    alpha: 0,
    duration: FLASH_MS,
    ease: "Quad.easeOut",
    onComplete: () => releaseArc(pool.discs, disc),
  });
  // White-hot core inside the disc, so the frame of contact pops.
  const core = acquireArc(
    scene,
    pool.cores,
    worldDisplayPx(CORE_RADIUS_PX, scene.registry),
    0xfff4dc,
    CORE_ALPHA,
    DEFENSE_RENDER_DEPTH.impactFx,
    registerWorldDraw,
  );
  if (!core) return;
  core
    .setPosition(x, y)
    .setFillStyle(0xfff4dc, CORE_ALPHA)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setAlpha(CORE_ALPHA)
    .setScale(1);
  scene.tweens.add({
    targets: core,
    scale: CORE_SCALE_END,
    alpha: 0,
    duration: CORE_MS,
    ease: "Quad.easeOut",
    onComplete: () => releaseArc(pool.cores, core),
  });
}

function spawnDebrisBurst(
  scene: Phaser.Scene,
  pool: ImpactFxPool,
  x: number,
  y: number,
  kind: DebrisKind,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
  baseAngleRad = DEBRIS_BASE_ANGLE,
  spreadRad = DEBRIS_SPREAD_RAD,
): void {
  const look = DEBRIS_LOOK[kind];
  for (let i = 0; i < look.count; i++) {
    const piece = acquirePiece(scene, kind, registerWorldDraw);
    if (!piece) return;
    const angle =
      baseAngleRad + Phaser.Math.FloatBetween(-spreadRad / 2, spreadRad / 2);
    const travel = Phaser.Math.FloatBetween(
      worldDisplayPx(DEBRIS_TRAVEL.min, scene.registry),
      worldDisplayPx(DEBRIS_TRAVEL.max, scene.registry),
    );
    const actor = worldDisplayPx(1, scene.registry);
    piece
      .setPosition(x, y)
      .setFillStyle(look.colors[i % look.colors.length]!, 1)
      .setAlpha(1)
      .setScale(actor)
      .setRotation(Phaser.Math.FloatBetween(0, Math.PI));
    scene.tweens.add({
      targets: piece,
      x: x + Math.cos(angle) * travel,
      y: y + Math.sin(angle) * travel,
      angle: Phaser.Math.Between(-220, 220),
      scaleY: 0.4 * actor,
      alpha: 0,
      duration: Phaser.Math.Between(DEBRIS_MS.min, DEBRIS_MS.max),
      ease: "Quad.easeOut",
      onComplete: () => releasePiece(pool, kind, piece),
    });
  }
}

/** Hit sparks fan out this wide around the swing direction. */
const HIT_SPARK_SPREAD_RAD = (Math.PI / 180) * 70;
const HIT_SPARK_TRAVEL = { min: 34, max: 84 } as const;
// Grunt slash sped up 2x (fx 300 -> 150 ms): the hit burst is halved to match.
const HIT_SPARK_MS = { min: 90, max: 150 } as const;
const HIT_FLASH_FILL = 0xfff0b0;
const HIT_FLASH_SCALE_END = 1.9;
const HIT_FLASH_MS = 60;
const HIT_FLASH_ALPHA = 0.6;

/**
 * Where an enemy melee swing connects with the hero: a short white-hot flash
 * plus streaks thrown off along the swing direction, so the slash "lands".
 */
export function spawnPlayerMeleeHitFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  facingRad: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const pool = poolFor(scene);
  const core = acquireArc(
    scene,
    pool.cores,
    worldDisplayPx(CORE_RADIUS_PX, scene.registry),
    HIT_FLASH_FILL,
    CORE_ALPHA,
    DEFENSE_RENDER_DEPTH.impactFx,
    registerWorldDraw,
  );
  if (core) {
    core
      .setPosition(x, y)
      .setFillStyle(HIT_FLASH_FILL, CORE_ALPHA)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(HIT_FLASH_ALPHA)
      .setScale(0.5);
    scene.tweens.add({
      targets: core,
      scale: HIT_FLASH_SCALE_END,
      alpha: 0,
      duration: HIT_FLASH_MS,
      ease: "Quad.easeOut",
      onComplete: () => releaseArc(pool.cores, core),
    });
  }
  const look = DEBRIS_LOOK.spark;
  for (let i = 0; i < look.count; i++) {
    const piece = acquirePiece(scene, "spark", registerWorldDraw);
    if (!piece) return;
    const angle =
      facingRad +
      Phaser.Math.FloatBetween(
        -HIT_SPARK_SPREAD_RAD / 2,
        HIT_SPARK_SPREAD_RAD / 2,
      );
    const travel = Phaser.Math.FloatBetween(
      worldDisplayPx(HIT_SPARK_TRAVEL.min, scene.registry),
      worldDisplayPx(HIT_SPARK_TRAVEL.max, scene.registry),
    );
    const actor = worldDisplayPx(1, scene.registry);
    piece
      .setPosition(x, y)
      .setFillStyle(look.colors[i % look.colors.length]!, 1)
      .setAlpha(1)
      .setScale(actor)
      .setRotation(angle);
    scene.tweens.add({
      targets: piece,
      x: x + Math.cos(angle) * travel,
      y: y + Math.sin(angle) * travel,
      scaleX: 0.25 * actor,
      alpha: 0,
      duration: Phaser.Math.Between(HIT_SPARK_MS.min, HIT_SPARK_MS.max),
      // Linear: easing out would burn the alpha off in the first frames.
      ease: "Linear",
      onComplete: () => releasePiece(pool, "spark", piece),
    });
  }
}

/**
 * Dust ring + motes where a wave enemy steps onto the field. Enemies otherwise
 * pop into being at full alpha with nothing marking the spot.
 */
export function spawnEnemySpawnFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  const pool = poolFor(scene);
  const ring = acquireArc(
    scene,
    pool.rings,
    worldDisplayPx(PUFF_RADIUS_PX, scene.registry),
    PUFF_FILL,
    PUFF_ALPHA,
    DEFENSE_RENDER_DEPTH.enemy - 0.5,
    registerWorldDraw,
  );
  if (ring) {
    ring
      .setPosition(x, y)
      .setRadius(worldDisplayPx(PUFF_RADIUS_PX, scene.registry))
      .setFillStyle(PUFF_FILL, PUFF_ALPHA)
      .setAlpha(1)
      .setScale(0.55);
    scene.tweens.add({
      targets: ring,
      scale: PUFF_SCALE_END,
      alpha: 0,
      duration: PUFF_MS,
      ease: "Quad.easeOut",
      onComplete: () => releaseArc(pool.rings, ring),
    });
  }
  // Motes lift straight up and out, so the spawn reads as something rising
  // rather than another impact.
  spawnDebrisBurst(
    scene,
    pool,
    x,
    y,
    "dust",
    registerWorldDraw,
    -Math.PI / 2,
    Math.PI * 2,
  );
}

/** Destroy pooled impact objects on scene shutdown (the scene instance is reused). */
export function destroyImpactDebrisFx(scene: Phaser.Scene): void {
  const pool = scenePools.get(scene);
  if (!pool) return;
  for (const kind of ["wood", "stone", "dust", "spark"] as const) {
    for (const piece of pool.pieces[kind].all) piece.destroy();
  }
  for (const disc of pool.discs.all) disc.destroy();
  for (const ring of pool.rings.all) ring.destroy();
  for (const core of pool.cores.all) core.destroy();
  scenePools.delete(scene);
}
