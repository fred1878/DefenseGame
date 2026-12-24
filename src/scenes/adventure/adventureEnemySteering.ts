import type { DefenseObstacleRect } from "../../config/defense";

export type SteeringPoint = { x: number; y: number };

export type SteeringCircleBody = SteeringPoint & { radius: number };

export type SteeringBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type AdventureSteerInput = {
  from: SteeringPoint;
  to: SteeringPoint;
  radius: number;
  speed: number;
  bounds: SteeringBounds;
  obstacles?: readonly DefenseObstacleRect[] | undefined;
  peers?: readonly SteeringCircleBody[] | undefined;
};

type Velocity = { vx: number; vy: number };

/** Extra clearance kept around props and peers while steering. */
const OBSTACLE_MARGIN_PX = 18;
const PEER_MARGIN_PX = 10;
const BOUNDS_MARGIN_PX = 14;

/**
 * Chase velocity for one Adventure enemy: head for the target, slide around
 * nearby props instead of pushing into them, keep a gap from other bodies and
 * stay off the map edge. Replaces the old straight-line chase, which leaned on
 * physics collisions and let bodies stick on props and each other.
 */
export function steerAdventureEnemy(input: AdventureSteerInput): Velocity {
  const { from, to, radius, speed, bounds } = input;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.001) return { vx: 0, vy: 0 };
  const dir = { x: dx / dist, y: dy / dist };
  const velocity: Velocity = { vx: dir.x, vy: dir.y };
  addObstacleSteering(velocity, from, dir, radius, input.obstacles);
  addPeerSteering(velocity, from, dir, radius, input.peers);
  addBoundsSteering(velocity, from, radius, bounds);
  const len = Math.hypot(velocity.vx, velocity.vy);
  const scale = speed / Math.max(len, 0.001);
  return { vx: velocity.vx * scale, vy: velocity.vy * scale };
}

function addObstacleSteering(
  velocity: Velocity,
  from: SteeringPoint,
  dir: SteeringPoint,
  radius: number,
  obstacles: readonly DefenseObstacleRect[] | undefined,
): void {
  for (const rect of obstacles ?? []) {
    const contact = obstacleContact(from, rect, radius);
    if (!contact) continue;
    const { ax, ay, strength } = contact;
    velocity.vx += ax * strength * 2;
    velocity.vy += ay * strength * 2;
    if (ax * dir.x + ay * dir.y >= 0) continue;
    const tangent = slideTangent(dir, ax, ay);
    velocity.vx += tangent.x * strength * 1.5;
    velocity.vy += tangent.y * strength * 1.5;
  }
}

type ObstacleContact = { ax: number; ay: number; strength: number };

function obstacleContact(
  from: SteeringPoint,
  rect: DefenseObstacleRect,
  radius: number,
): ObstacleContact | null {
  const hw = rect.w / 2;
  const hh = rect.h / 2;
  const nx = clamp(from.x, rect.x - hw, rect.x + hw);
  const ny = clamp(from.y, rect.y - hh, rect.y + hh);
  let ax = from.x - nx;
  let ay = from.y - ny;
  let d = Math.hypot(ax, ay);
  const reach = radius + OBSTACLE_MARGIN_PX;
  if (d >= reach) return null;
  if (d < 0.001) {
    // Center is inside the prop: leave through the nearest face.
    const face = nearestFace(from, rect);
    ax = face.ax;
    ay = face.ay;
    d = 0;
  } else {
    ax /= d;
    ay /= d;
  }
  return { ax, ay, strength: 1 - d / reach };
}

function nearestFace(
  from: SteeringPoint,
  rect: DefenseObstacleRect,
): { ax: number; ay: number } {
  const hw = rect.w / 2;
  const hh = rect.h / 2;
  const left = from.x - (rect.x - hw);
  const right = rect.x + hw - from.x;
  const top = from.y - (rect.y - hh);
  const bottom = rect.y + hh - from.y;
  const exit = Math.min(left, right, top, bottom);
  if (exit === left) return { ax: -1, ay: 0 };
  if (exit === right) return { ax: 1, ay: 0 };
  if (exit === top) return { ax: 0, ay: -1 };
  return { ax: 0, ay: 1 };
}

/** Slide along the prop face toward the target; a head-on hit picks a side. */
function slideTangent(
  dir: SteeringPoint,
  ax: number,
  ay: number,
): SteeringPoint {
  const along = ax * dir.x + ay * dir.y;
  const tx = dir.x - ax * along;
  const ty = dir.y - ay * along;
  const len = Math.hypot(tx, ty);
  if (len < 0.001) return { x: -ay, y: ax };
  return { x: tx / len, y: ty / len };
}

function addPeerSteering(
  velocity: Velocity,
  from: SteeringPoint,
  dir: SteeringPoint,
  radius: number,
  peers: readonly SteeringCircleBody[] | undefined,
): void {
  for (const peer of peers ?? []) {
    const dx = from.x - peer.x;
    const dy = from.y - peer.y;
    const min = radius + peer.radius + PEER_MARGIN_PX;
    const d = Math.hypot(dx, dy);
    if (d >= min) continue;
    const coincident = d < 0.001;
    const nx = coincident ? -dir.y : dx / d;
    const ny = coincident ? dir.x : dy / d;
    const strength = (min - d) / min;
    velocity.vx += nx * strength;
    velocity.vy += ny * strength;
  }
}

function addBoundsSteering(
  velocity: Velocity,
  from: SteeringPoint,
  radius: number,
  bounds: SteeringBounds,
): void {
  const margin = radius + BOUNDS_MARGIN_PX;
  if (from.x - bounds.minX < margin) velocity.vx += 1;
  if (bounds.maxX - from.x < margin) velocity.vx -= 1;
  if (from.y - bounds.minY < margin) velocity.vy += 1;
  if (bounds.maxY - from.y < margin) velocity.vy -= 1;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}
