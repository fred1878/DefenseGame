import type { AllyRole } from "../core/data/normalizeAllies";
import type { EnemyInstance } from "./Enemy";
import {
  pickClosestEnemy,
  pickTankIntercept,
  type HealTarget,
  type RolePoint,
} from "./contractAllyRoles";

/** Supports sit this far behind the front, away from the threat bearing. */
export const CONTRACT_SUPPORT_ANCHOR_WU = 96;
/** Lateral spread so healer and trapper do not stack. */
export const CONTRACT_SUPPORT_LANE_SPREAD_WU = 36;
/** Enemy this close makes a support kite. */
export const CONTRACT_SUPPORT_RETREAT_WU = 112;
/** Cornered supports may swing only inside this radius. */
export const CONTRACT_SUPPORT_PANIC_MELEE_WU = 52;
/** Tanks stand this far toward the threat when nothing is in intercept yet. */
export const CONTRACT_TANK_LEAD_WU = 56;
/** Tanks peel an enemy this close to a support. */
export const CONTRACT_TANK_PEEL_WU = 150;
/** Trapper looks this far for a snare target. */
export const CONTRACT_TRAP_SNARE_RANGE_WU = 340;
/** Threat scan radius around the hero. */
export const CONTRACT_THREAT_SCAN_WU = 420;
/** Healer walks to a patient inside this multiple of heal range. */
export const CONTRACT_HEAL_CHASE_MUL = 2.2;

export type ThreatFieldSign = 1 | -1;

export type SquadAllyView = {
  id: string;
  role: AllyRole;
  x: number;
  y: number;
};

export type SquadBounds = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ContractAllyIntent =
  | { kind: "attack"; enemy: EnemyInstance }
  | {
      kind: "move";
      x: number;
      y: number;
      stopPx: number;
      goalId: string;
    }
  | { kind: "hold" };

function normalize(dx: number, dy: number): { x: number; y: number } | null {
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return null;
  return { x: dx / len, y: dy / len };
}

function dist(a: RolePoint, b: RolePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Pull `point` back onto the circle of `radiusPx` around `origin`. */
export function clampPointToRadius(
  point: RolePoint,
  origin: RolePoint,
  radiusPx: number,
): RolePoint {
  const d = dist(point, origin);
  if (d <= radiusPx || d < 1e-6) return point;
  const t = radiusPx / d;
  return {
    x: origin.x + (point.x - origin.x) * t,
    y: origin.y + (point.y - origin.y) * t,
  };
}

function livingEnemies(enemies: readonly EnemyInstance[]): EnemyInstance[] {
  return enemies.filter((enemy) => enemy.damageable.alive);
}

/**
 * Unit vector from the hero toward the weighted enemy cluster. Falls back to
 * the nearest living enemy, then to the open-field axis (`+1` south).
 */
export function estimateThreatDirection(
  hero: RolePoint,
  enemies: readonly EnemyInstance[],
  maxScanPx: number,
  fieldSign: ThreatFieldSign,
): { x: number; y: number } {
  let sumX = 0;
  let sumY = 0;
  let weight = 0;
  for (const enemy of enemies) {
    if (!enemy.damageable.alive) continue;
    const d = dist(hero, enemy.sprite);
    if (d > maxScanPx) continue;
    const w = 1 / (d + 8);
    sumX += enemy.sprite.x * w;
    sumY += enemy.sprite.y * w;
    weight += w;
  }
  if (weight > 0) {
    const dir = normalize(sumX / weight - hero.x, sumY / weight - hero.y);
    if (dir) return dir;
  }
  const nearest = pickClosestEnemy(hero, enemies, maxScanPx * 1.25);
  if (nearest) {
    const dir = normalize(nearest.sprite.x - hero.x, nearest.sprite.y - hero.y);
    if (dir) return dir;
  }
  return { x: 0, y: fieldSign };
}

export function tankAdvancePoint(
  hero: RolePoint,
  threatDir: { x: number; y: number },
  leadPx: number,
): RolePoint {
  return {
    x: hero.x + threatDir.x * leadPx,
    y: hero.y + threatDir.y * leadPx,
  };
}

export function supportAnchorPoint(
  front: RolePoint,
  threatDir: { x: number; y: number },
  anchorPx: number,
  lateralPx: number,
): RolePoint {
  const rearX = front.x - threatDir.x * anchorPx;
  const rearY = front.y - threatDir.y * anchorPx;
  return {
    x: rearX + -threatDir.y * lateralPx,
    y: rearY + threatDir.x * lateralPx,
  };
}

/** Stable lateral slot from ally id so supports do not overlap. */
export function lateralOffsetPx(allyId: string, spreadPx: number): number {
  let hash = 0;
  for (let i = 0; i < allyId.length; i++) {
    hash = (hash * 31 + allyId.charCodeAt(i)) | 0;
  }
  return ((hash % 3) - 1) * spreadPx;
}

/**
 * Front the supports form on: the hero, or a tank that has already stepped
 * further toward the threat.
 */
export function squadFrontPoint(
  hero: RolePoint,
  tanks: readonly SquadAllyView[],
  threatDir: { x: number; y: number },
): RolePoint {
  let best = hero;
  let bestProj = hero.x * threatDir.x + hero.y * threatDir.y;
  for (const tank of tanks) {
    const proj = tank.x * threatDir.x + tank.y * threatDir.y;
    if (proj > bestProj) {
      bestProj = proj;
      best = tank;
    }
  }
  return best;
}

function preferUnclaimed(
  pick: EnemyInstance | undefined,
  enemies: readonly EnemyInstance[],
  from: RolePoint,
  rangePx: number,
  claimed: ReadonlySet<string>,
): EnemyInstance | undefined {
  if (pick && !claimed.has(pick.id)) return pick;
  let best: EnemyInstance | undefined;
  let bestD = rangePx;
  for (const enemy of livingEnemies(enemies)) {
    if (claimed.has(enemy.id)) continue;
    const d = dist(from, enemy.sprite);
    if (d < bestD) {
      bestD = d;
      best = enemy;
    }
  }
  return best ?? pick;
}

/**
 * Tank target: peel a support, else intercept the enemy closest to the hero,
 * else engage the enemy closest to the tank. A second tank skips a claimed
 * enemy when another threat is free.
 */
export function pickTankSquadTarget(
  tank: RolePoint,
  hero: RolePoint,
  enemies: readonly EnemyInstance[],
  supports: readonly SquadAllyView[],
  interceptPx: number,
  peelPx: number,
  claimed: ReadonlySet<string>,
): EnemyInstance | undefined {
  let peel: EnemyInstance | undefined;
  let peelD = peelPx;
  for (const support of supports) {
    const threat = pickClosestEnemy(support, enemies, peelPx);
    if (!threat) continue;
    const d = dist(support, threat.sprite);
    if (d < peelD) {
      peelD = d;
      peel = threat;
    }
  }
  if (peel) return preferUnclaimed(peel, enemies, tank, interceptPx, claimed);

  const intercept = pickTankIntercept(hero, enemies, interceptPx);
  if (intercept) {
    return preferUnclaimed(intercept, enemies, hero, interceptPx, claimed);
  }
  return preferUnclaimed(
    pickClosestEnemy(tank, enemies, interceptPx),
    enemies,
    tank,
    interceptPx,
    claimed,
  );
}

/** Lowest HP ratio among living wounded bodies, or undefined. */
export function pickHealPatient(
  bodies: readonly HealTarget[],
): HealTarget | undefined {
  let best: HealTarget | undefined;
  let bestRatio = 1;
  for (const body of bodies) {
    if (!body.damageable.alive) continue;
    if (body.damageable.maxHp <= 0) continue;
    if (body.damageable.hp >= body.damageable.maxHp) continue;
    const ratio = body.damageable.hp / body.damageable.maxHp;
    if (ratio < bestRatio) {
      bestRatio = ratio;
      best = body;
    }
  }
  return best;
}

/**
 * Stand at heal standoff from the patient. Already inside range: stay put.
 */
export function healerPositionGoal(
  healer: RolePoint,
  patient: RolePoint,
  healPx: number,
): RolePoint {
  const d = dist(healer, patient);
  if (d <= healPx * 0.98) return healer;
  const standoff = healPx * 0.92;
  const dx = healer.x - patient.x;
  const dy = healer.y - patient.y;
  const len = Math.hypot(dx, dy);
  return {
    x: patient.x + (dx / len) * standoff,
    y: patient.y + (dy / len) * standoff,
  };
}

/**
 * Snare the enemy that is closest to the hero or a support, if that prey is
 * inside the trapper's drop range.
 */
export function pickSnarePrey(
  trapper: RolePoint,
  hero: RolePoint,
  supports: readonly SquadAllyView[],
  enemies: readonly EnemyInstance[],
  snareRangePx: number,
): EnemyInstance | undefined {
  let best: EnemyInstance | undefined;
  let bestThreat = Number.POSITIVE_INFINITY;
  for (const enemy of livingEnemies(enemies)) {
    if (dist(trapper, enemy.sprite) > snareRangePx) continue;
    let threat = dist(hero, enemy.sprite);
    for (const support of supports) {
      threat = Math.min(threat, dist(support, enemy.sprite));
    }
    if (threat < bestThreat) {
      bestThreat = threat;
      best = enemy;
    }
  }
  return best;
}

export function kiteGoal(
  ally: RolePoint,
  threat: RolePoint,
  rear: RolePoint,
  stepPx: number,
): RolePoint {
  const away = normalize(ally.x - threat.x, ally.y - threat.y) ?? {
    x: 0,
    y: -1,
  };
  return {
    x: ally.x + away.x * stepPx * 0.7 + (rear.x - ally.x) * 0.3,
    y: ally.y + away.y * stepPx * 0.7 + (rear.y - ally.y) * 0.3,
  };
}

function nearBoundsEdge(
  point: RolePoint,
  bounds: SquadBounds,
  marginPx: number,
): boolean {
  return (
    point.x - bounds.x <= marginPx ||
    point.y - bounds.y <= marginPx ||
    bounds.x + bounds.width - point.x <= marginPx ||
    bounds.y + bounds.height - point.y <= marginPx
  );
}

/** True when kiting cannot open space: field edge or retreat does not help. */
export function supportIsCornered(
  ally: RolePoint,
  threat: RolePoint,
  kite: RolePoint,
  bounds: SquadBounds,
  marginPx: number,
): boolean {
  if (nearBoundsEdge(ally, bounds, marginPx)) return true;
  return dist(kite, threat) <= dist(ally, threat) + 4;
}

export type SupportIntentInput = {
  ally: SquadAllyView;
  hero: RolePoint;
  enemies: readonly EnemyInstance[];
  threatDir: { x: number; y: number };
  tanks: readonly SquadAllyView[];
  bounds: SquadBounds;
  retreatPx: number;
  panicPx: number;
  anchorPx: number;
  lateralPx: number;
  healPx?: number;
  patient?: HealTarget;
  chaseHealPx?: number;
  /** Charge: keep the support front this close to the hero. */
  frontCapPx?: number;
};

function rearAnchor(input: SupportIntentInput): RolePoint {
  let front = squadFrontPoint(input.hero, input.tanks, input.threatDir);
  if (input.frontCapPx !== undefined) {
    front = clampPointToRadius(front, input.hero, input.frontCapPx);
  }
  return supportAnchorPoint(
    front,
    input.threatDir,
    input.anchorPx,
    input.lateralPx,
  );
}

/** Support brain: kite, then heal/trap positioning, then hold the rear. */
export function decideSupportIntent(
  input: SupportIntentInput,
): ContractAllyIntent {
  const allyPoint = { x: input.ally.x, y: input.ally.y };
  const rear = rearAnchor(input);
  const threat = pickClosestEnemy(allyPoint, input.enemies, input.retreatPx);
  if (threat) {
    const kite = kiteGoal(allyPoint, threat.sprite, rear, input.retreatPx);
    const panic = dist(allyPoint, threat.sprite) <= input.panicPx;
    if (
      panic &&
      supportIsCornered(allyPoint, threat.sprite, kite, input.bounds, 18)
    ) {
      return { kind: "attack", enemy: threat };
    }
    return {
      kind: "move",
      x: kite.x,
      y: kite.y,
      stopPx: 10,
      goalId: "hero",
    };
  }

  if (input.patient && input.healPx !== undefined) {
    const chase = input.chaseHealPx ?? input.healPx * CONTRACT_HEAL_CHASE_MUL;
    if (dist(allyPoint, input.patient) <= chase) {
      const goal = healerPositionGoal(allyPoint, input.patient, input.healPx);
      if (dist(allyPoint, goal) > 8) {
        return {
          kind: "move",
          x: goal.x,
          y: goal.y,
          stopPx: 8,
          goalId: "hero",
        };
      }
      return { kind: "hold" };
    }
  }

  return {
    kind: "move",
    x: rear.x,
    y: rear.y,
    stopPx: 16,
    goalId: "hero",
  };
}

export function decideTankIntent(
  tank: SquadAllyView,
  hero: RolePoint,
  target: EnemyInstance | undefined,
  threatDir: { x: number; y: number },
  leadPx: number,
  strikeStopPx: number,
): ContractAllyIntent {
  if (target) {
    return { kind: "attack", enemy: target };
  }
  const lead = tankAdvancePoint(hero, threatDir, leadPx);
  if (dist(tank, lead) <= 18) return { kind: "hold" };
  return {
    kind: "move",
    x: lead.x,
    y: lead.y,
    stopPx: strikeStopPx,
    goalId: "hero",
  };
}
