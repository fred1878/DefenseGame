import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import { worldDisplayPx } from "../../config/worldScale";
import { prefersReducedMotion } from "../../core/render/hitFeelSettings";
import type {
  StructureDebrisKind,
  StructureDestroyStyle,
} from "../../structures/structureTypes";

/**
 * Material hit debris and destruction bursts for structures. Small pixel
 * rectangles, pooled per scene and capped per structure and globally, drawn
 * in the impact layer above the structures. Motion uses tweens, which the
 * hit-stop freeze pauses along with the other gameplay tweens.
 */

/** Live pieces across all structures. */
export const STRUCTURE_FX_MAX_PIECES = 72;
/** Live hit-debris pieces from one structure. */
export const STRUCTURE_FX_MAX_PER_STRUCTURE = 8;
/** A structure sprays hit debris at most this often (ms). */
export const STRUCTURE_FX_HIT_INTERVAL_MS = 90;

const DARK_RIM = { width: 1, color: 0x241c14 } as const;

type Look = {
  colors: readonly number[];
  /** Size in px at the default 2x scale: width, height. */
  w: number;
  h: number;
  additive?: boolean;
  rim?: boolean;
};

const LOOKS = {
  chip: { colors: [0xc8c8ce, 0xa6a6ab, 0xdcdce0], w: 6, h: 5, rim: true },
  dust: { colors: [0xb3aca0, 0x9a9286], w: 7, h: 7 },
  splinter: { colors: [0xd9b27a, 0xc99458, 0xe6c898], w: 9, h: 3, rim: true },
  spark: { colors: [0xfff6c8, 0xffe070, 0xffffff], w: 6, h: 3, additive: true },
  flake: { colors: [0xc8ccd4, 0x9aa0aa], w: 5, h: 4, rim: true },
  rubble: { colors: [0x9a9a9e, 0x7c7c80, 0xb9b9bf], w: 8, h: 6, rim: true },
  plank: { colors: [0xa87a45, 0x8a6238, 0xc99458], w: 16, h: 4, rim: true },
  shard: { colors: [0xc99458, 0xd9b27a, 0x7a5230], w: 8, h: 3, rim: true },
  plate: { colors: [0x9aa0aa, 0xc8ccd4, 0x6e747e], w: 9, h: 6, rim: true },
} as const satisfies Record<string, Look>;

type LookId = keyof typeof LOOKS;

type Piece = Phaser.GameObjects.Rectangle & { owner: string | null };

type Pool = {
  all: Piece[];
  free: Piece[];
  liveByOwner: Map<string, number>;
  lastHitMs: Map<string, number>;
};

const pools = new WeakMap<Phaser.Scene, Pool>();

function poolFor(scene: Phaser.Scene): Pool {
  let pool = pools.get(scene);
  if (!pool) {
    pool = { all: [], free: [], liveByOwner: new Map(), lastHitMs: new Map() };
    pools.set(scene, pool);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      destroyStructureMaterialFx(scene),
    );
  }
  return pool;
}

function acquire(
  scene: Phaser.Scene,
  pool: Pool,
  owner: string | undefined,
  registerWorld?: (go: Phaser.GameObjects.GameObject) => void,
): Piece | undefined {
  if (pool.all.length - pool.free.length >= STRUCTURE_FX_MAX_PIECES) {
    return undefined;
  }
  if (owner !== undefined) {
    const live = pool.liveByOwner.get(owner) ?? 0;
    if (live >= STRUCTURE_FX_MAX_PER_STRUCTURE) return undefined;
    pool.liveByOwner.set(owner, live + 1);
  }
  let piece = pool.free.pop();
  if (!piece) {
    piece = scene.add
      .rectangle(0, 0, 4, 4, 0xffffff)
      .setDepth(DEFENSE_RENDER_DEPTH.impactFx) as Piece;
    registerWorld?.(piece);
    pool.all.push(piece);
  }
  piece.owner = owner ?? null;
  piece.setVisible(true).setActive(true);
  return piece;
}

function release(pool: Pool, piece: Piece): void {
  const owner = piece.owner;
  if (owner !== null) {
    const live = pool.liveByOwner.get(owner)! - 1;
    if (live <= 0) pool.liveByOwner.delete(owner);
    else pool.liveByOwner.set(owner, live);
  }
  piece.setVisible(false).setActive(false);
  pool.free.push(piece);
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

type Motion = {
  /** Travel distance range, px at default scale. */
  travel: readonly [number, number];
  /** Extra downward drift at the end, px at default scale. */
  fall: readonly [number, number];
  ms: readonly [number, number];
  spin: number;
  /** Direction range in radians (screen: +y down). */
  angle: readonly [number, number];
};

function launch(
  scene: Phaser.Scene,
  pool: Pool,
  piece: Piece,
  lookId: LookId,
  x: number,
  y: number,
  m: Motion,
): void {
  const look: Look = LOOKS[lookId];
  const unit = worldDisplayPx(1, scene.registry);
  const angle = Phaser.Math.FloatBetween(m.angle[0], m.angle[1]);
  const travel = Phaser.Math.FloatBetween(m.travel[0], m.travel[1]) * unit;
  const fall = Phaser.Math.FloatBetween(m.fall[0], m.fall[1]) * unit;
  piece
    .setPosition(x, y)
    .setSize(look.w * unit, look.h * unit)
    .setFillStyle(pick(look.colors), 1)
    .setBlendMode(
      "additive" in look && look.additive
        ? Phaser.BlendModes.ADD
        : Phaser.BlendModes.NORMAL,
    )
    .setAlpha("additive" in look && look.additive ? 1 : 0.95)
    .setRotation(look.w === look.h ? 0 : Phaser.Math.FloatBetween(0, Math.PI))
    .setScale(1);
  if ("rim" in look && look.rim) {
    piece.setStrokeStyle(DARK_RIM.width, DARK_RIM.color);
  } else {
    piece.setStrokeStyle();
  }
  scene.tweens.add({
    targets: piece,
    x: x + Math.cos(angle) * travel,
    y: y + Math.sin(angle) * travel + fall,
    rotation: piece.rotation + Phaser.Math.FloatBetween(-m.spin, m.spin),
    alpha: 0,
    duration: Phaser.Math.Between(m.ms[0], m.ms[1]),
    ease: "Quad.easeOut",
    onComplete: () => release(pool, piece),
  });
}

const UP_FAN: readonly [number, number] = [-Math.PI * 0.9, -Math.PI * 0.1];
const ALL_AROUND: readonly [number, number] = [0, Math.PI * 2];

type BurstSpec = { look: LookId; count: number; motion: Motion };

const HIT_BURSTS: Record<StructureDebrisKind, readonly BurstSpec[]> = {
  chips: [
    {
      look: "chip",
      count: 3,
      motion: {
        travel: [18, 36],
        fall: [6, 12],
        ms: [1000, 1300],
        spin: 2,
        angle: UP_FAN,
      },
    },
    {
      look: "dust",
      count: 2,
      motion: {
        travel: [8, 18],
        fall: [-6, -2],
        ms: [1000, 1300],
        spin: 0,
        angle: UP_FAN,
      },
    },
  ],
  splinters: [
    {
      look: "splinter",
      count: 4,
      motion: {
        travel: [20, 40],
        fall: [6, 12],
        ms: [1000, 1300],
        spin: 3,
        angle: UP_FAN,
      },
    },
  ],
  sparks: [
    {
      look: "spark",
      count: 4,
      motion: {
        travel: [18, 38],
        fall: [4, 10],
        ms: [800, 1100],
        spin: 0,
        angle: UP_FAN,
      },
    },
    {
      look: "flake",
      count: 1,
      motion: {
        travel: [10, 20],
        fall: [8, 14],
        ms: [1000, 1300],
        spin: 3,
        angle: UP_FAN,
      },
    },
  ],
};

const DESTROY_BURSTS: Record<
  Exclude<StructureDestroyStyle, "none">,
  readonly BurstSpec[]
> = {
  rubble: [
    {
      look: "rubble",
      count: 9,
      motion: {
        travel: [14, 40],
        fall: [14, 26],
        ms: [480, 700],
        spin: 3,
        angle: UP_FAN,
      },
    },
    {
      look: "dust",
      count: 6,
      motion: {
        travel: [10, 30],
        fall: [-12, -4],
        ms: [600, 900],
        spin: 0,
        angle: ALL_AROUND,
      },
    },
  ],
  planks: [
    {
      look: "plank",
      count: 6,
      motion: {
        travel: [22, 52],
        fall: [16, 30],
        ms: [520, 760],
        spin: 5,
        angle: UP_FAN,
      },
    },
    {
      look: "splinter",
      count: 4,
      motion: {
        travel: [12, 30],
        fall: [8, 16],
        ms: [360, 520],
        spin: 3,
        angle: UP_FAN,
      },
    },
  ],
  splinters: [
    {
      look: "shard",
      count: 9,
      motion: {
        travel: [16, 42],
        fall: [12, 24],
        ms: [460, 680],
        spin: 5,
        angle: ALL_AROUND,
      },
    },
    {
      look: "splinter",
      count: 4,
      motion: {
        travel: [10, 26],
        fall: [6, 14],
        ms: [360, 520],
        spin: 3,
        angle: ALL_AROUND,
      },
    },
  ],
  plates: [
    {
      look: "plate",
      count: 7,
      motion: {
        travel: [16, 44],
        fall: [14, 26],
        ms: [500, 720],
        spin: 4,
        angle: UP_FAN,
      },
    },
    {
      look: "spark",
      count: 5,
      motion: {
        travel: [14, 34],
        fall: [4, 10],
        ms: [160, 280],
        spin: 0,
        angle: UP_FAN,
      },
    },
  ],
};

function emit(
  scene: Phaser.Scene,
  owner: string | undefined,
  x: number,
  y: number,
  specs: readonly BurstSpec[],
  reduced: boolean,
  registerWorld?: (go: Phaser.GameObjects.GameObject) => void,
): number {
  const pool = poolFor(scene);
  let spawned = 0;
  for (const spec of specs) {
    const count = reduced ? Math.min(1, spec.count) : spec.count;
    for (let i = 0; i < count; i++) {
      const piece = acquire(scene, pool, owner, registerWorld);
      if (!piece) return spawned;
      const motion = reduced
        ? { ...spec.motion, travel: [2, 6] as const, spin: 0 }
        : spec.motion;
      launch(scene, pool, piece, spec.look, x, y, motion);
      spawned++;
    }
  }
  return spawned;
}

/**
 * A few small pieces knocked off a structure by a hit. Returns the number of
 * pieces spawned (0 when throttled or capped).
 */
export function spawnStructureHitDebris(
  scene: Phaser.Scene,
  uid: string,
  x: number,
  y: number,
  debris: StructureDebrisKind,
  registerWorld?: (go: Phaser.GameObjects.GameObject) => void,
): number {
  const pool = poolFor(scene);
  const now = scene.time?.now ?? 0;
  const last = pool.lastHitMs.get(uid);
  if (last !== undefined && now - last < STRUCTURE_FX_HIT_INTERVAL_MS) return 0;
  pool.lastHitMs.set(uid, now);
  return emit(
    scene,
    uid,
    x,
    y,
    HIT_BURSTS[debris],
    prefersReducedMotion(),
    registerWorld,
  );
}

/** Breaking-apart burst where a structure was destroyed. "none" draws nothing. */
export function spawnStructureDestroyFx(
  scene: Phaser.Scene,
  x: number,
  y: number,
  style: StructureDestroyStyle,
  registerWorld?: (go: Phaser.GameObjects.GameObject) => void,
): number {
  if (style === "none") return 0;
  return emit(
    scene,
    undefined,
    x,
    y,
    DESTROY_BURSTS[style],
    prefersReducedMotion(),
    registerWorld,
  );
}

/** Live piece count (tests and captures). */
export function structureMaterialFxLiveCount(scene: Phaser.Scene): number {
  const pool = pools.get(scene);
  return pool ? pool.all.length - pool.free.length : 0;
}

/** Destroy pooled pieces on scene shutdown (the scene instance is reused). */
export function destroyStructureMaterialFx(scene: Phaser.Scene): void {
  const pool = pools.get(scene);
  if (!pool) return;
  for (const piece of pool.all) piece.destroy();
  pools.delete(scene);
}
