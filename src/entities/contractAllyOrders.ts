import type { AllySquadOrder } from "../core/save/allySquadOrder";
import type { EnemyInstance } from "./Enemy";
import type { HealTarget, RolePoint } from "./contractAllyRoles";
import {
  CONTRACT_SUPPORT_ANCHOR_WU,
  CONTRACT_TANK_LEAD_WU,
  CONTRACT_TANK_PEEL_WU,
} from "./contractAllySquadAi";

/** Hold leash around the posted spot, in world units. */
export const CONTRACT_HOLD_LEASH_WU = 220;
/** Charge lead: tanks step further toward the threat than Follow. */
export const CONTRACT_CHARGE_LEAD_WU = 112;
/** Charge intercept range multiplier on the tank kit. */
export const CONTRACT_CHARGE_INTERCEPT_MUL = 1.4;
/**
 * Charge targets and posts stay inside this radius of the hero so a tank
 * cannot chain from one distant enemy to the next.
 */
export const CONTRACT_CHARGE_HERO_LEASH_WU = 400;
/**
 * Charge support front cap: tanks may push to the hero leash, but Hale
 * forms behind a line she can still heal (heal range 176 WU).
 */
export const CONTRACT_CHARGE_SUPPORT_FRONT_WU = 200;
/** Regroup lead: tanks stay close to the hero. */
export const CONTRACT_REGROUP_LEAD_WU = 28;
/** Regroup intercept multiplier: only fight what is already close. */
export const CONTRACT_REGROUP_INTERCEPT_MUL = 0.45;
/** Supports cluster nearer the hero while regrouping. */
export const CONTRACT_REGROUP_ANCHOR_WU = 48;
/** Back: fight only enemies this close to the hero or that squad member. */
export const CONTRACT_REGROUP_THREAT_WU = 100;

export type SquadOrderTuning = {
  tankLeadWu: number;
  interceptMul: number;
  supportAnchorWu: number;
  /** Hold only: engage and stand inside this radius of the post. */
  leashWu: number | null;
  /** Charge only: targets and posts stay inside this radius of the hero. */
  heroLeashWu: number | null;
  /** Charge only: support front stays this close to the hero. */
  supportFrontCapWu: number | null;
  /** Tank peel radius; 0 skips peeling so Back can regroup. */
  peelWu: number;
  /** Back only: fight enemies this close to the hero or the tank. */
  regroupThreatWu: number | null;
};

/** Role-preserving modifiers layered on the existing squad AI. */
export function squadOrderTuning(order: AllySquadOrder): SquadOrderTuning {
  if (order === "hold") {
    return {
      tankLeadWu: CONTRACT_TANK_LEAD_WU,
      interceptMul: 1,
      supportAnchorWu: CONTRACT_SUPPORT_ANCHOR_WU,
      leashWu: CONTRACT_HOLD_LEASH_WU,
      heroLeashWu: null,
      supportFrontCapWu: null,
      peelWu: CONTRACT_TANK_PEEL_WU,
      regroupThreatWu: null,
    };
  }
  if (order === "charge") {
    return {
      tankLeadWu: CONTRACT_CHARGE_LEAD_WU,
      interceptMul: CONTRACT_CHARGE_INTERCEPT_MUL,
      supportAnchorWu: CONTRACT_SUPPORT_ANCHOR_WU,
      leashWu: null,
      heroLeashWu: CONTRACT_CHARGE_HERO_LEASH_WU,
      supportFrontCapWu: CONTRACT_CHARGE_SUPPORT_FRONT_WU,
      peelWu: CONTRACT_TANK_PEEL_WU,
      regroupThreatWu: null,
    };
  }
  if (order === "regroup") {
    return {
      tankLeadWu: CONTRACT_REGROUP_LEAD_WU,
      interceptMul: CONTRACT_REGROUP_INTERCEPT_MUL,
      supportAnchorWu: CONTRACT_REGROUP_ANCHOR_WU,
      leashWu: null,
      heroLeashWu: null,
      supportFrontCapWu: null,
      peelWu: 0,
      regroupThreatWu: CONTRACT_REGROUP_THREAT_WU,
    };
  }
  return {
    tankLeadWu: CONTRACT_TANK_LEAD_WU,
    interceptMul: 1,
    supportAnchorWu: CONTRACT_SUPPORT_ANCHOR_WU,
    leashWu: null,
    heroLeashWu: null,
    supportFrontCapWu: null,
    peelWu: CONTRACT_TANK_PEEL_WU,
    regroupThreatWu: null,
  };
}

/** Hold uses the posted spot; every other order stays on the hero. */
export function squadOrderAnchor(
  order: AllySquadOrder,
  hero: RolePoint,
  holdPost: RolePoint | null,
): RolePoint {
  if (order === "hold" && holdPost) return holdPost;
  return hero;
}

function dist(a: RolePoint, b: RolePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Living enemies the current order will fight. Hold drops anything outside
 * the leash of the post; other orders keep the full living list.
 */
export function enemiesForSquadOrder(
  enemies: readonly EnemyInstance[],
  anchor: RolePoint,
  leashPx: number | null,
): EnemyInstance[] {
  const living = enemies.filter((enemy) => enemy.damageable.alive);
  if (leashPx === null) return living;
  return living.filter((enemy) => dist(anchor, enemy.sprite) <= leashPx);
}

/** True when a Hold ally has been pulled outside the post leash. */
export function allyOutsideHoldLeash(
  ally: RolePoint,
  post: RolePoint,
  leashPx: number,
): boolean {
  return dist(ally, post) > leashPx;
}

/** True when a heal patient is too far from the Hold post to chase. */
export function patientOutsideHoldLeash(
  patient: RolePoint,
  post: RolePoint,
  leashPx: number,
): boolean {
  return dist(patient, post) > leashPx;
}

/** Living bodies Hale may chase while the squad is holding. */
export function healBodiesInsideLeash(
  bodies: readonly HealTarget[],
  post: RolePoint,
  leashPx: number,
): HealTarget[] {
  return bodies.filter((body) => !patientOutsideHoldLeash(body, post, leashPx));
}

/** Living enemies, optionally clipped to a radius of `origin`. */
export function livingEnemiesWithin(
  enemies: readonly EnemyInstance[],
  origin: RolePoint,
  radiusPx: number | null,
): EnemyInstance[] {
  const living = enemies.filter((enemy) => enemy.damageable.alive);
  if (radiusPx === null) return living;
  return living.filter((enemy) => dist(origin, enemy.sprite) <= radiusPx);
}

/**
 * Back: keep only enemies that threaten the hero or this squad member
 * directly, so tanks walk home instead of peeling distant fights.
 */
export function enemiesThreateningMember(
  enemies: readonly EnemyInstance[],
  hero: RolePoint,
  member: RolePoint,
  threatPx: number,
): EnemyInstance[] {
  return enemies.filter((enemy) => {
    if (!enemy.damageable.alive) return false;
    return (
      dist(hero, enemy.sprite) <= threatPx ||
      dist(member, enemy.sprite) <= threatPx
    );
  });
}
